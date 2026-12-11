// Runs apps-script/Code.gs against a small in-memory imitation of Google Sheets.
// Run with: npm run test:apps-script
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake-google.mjs';

const order = (over = {}) => ({
  createdAt: new Date().toISOString(),
  source: 'website',
  name: 'রহিম উদ্দিন',
  phone: '01712345678',
  district: 'ঢাকা',
  address: 'বাসা ১২, রোড ৫, ধানমন্ডি',
  kit: 'QE001',
  kitName: 'ACEBOTT Smart Home Kit',
  kitNameBn: 'স্মার্ট হোম কিট',
  quantity: 2,
  unitPrice: 4500,
  total: 9000,
  advance: 4500,
  balance: 4500,
  payment: 'bkash',
  note: '',
  ...over,
});

function post(env, body) {
  const res = env.ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  return JSON.parse(res.content);
}

function setUp() {
  const env = makeEnv();
  env.ctx.setupSheet();
  const secret = env.props.get('WEBHOOK_SECRET');
  const orders = env.ss.getSheetByName('Orders');
  const cols = env.ctx.cols_(orders);
  const cell = (row, key) => orders.get(row, cols[key]);
  return Object.assign(env, { secret, orders, cols, cell }); // same object, so tests can set env.fetchReply
}

const today = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: '2-digit', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return `${p.year}${p.month}${p.day}`;
};

// Dates made inside the sandbox are not `instanceof Date` out here.
const isDate = (v) => Object.prototype.toString.call(v) === '[object Date]';

/* ---------------- tests ---------------- */

test('setup creates the tabs, headers and a website secret', () => {
  const { ss, secret, orders, run } = setUp();
  assert.deepEqual(ss.getSheets().map((s) => s.name).sort(), ['Orders', 'Prices', 'Settings', 'Summary']);
  assert.equal(JSON.stringify(orders.data[0]), JSON.stringify(run('COLUMNS').map((c) => c[1])));
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.equal(ss.getSheetByName('Settings').get(3, 2), 'owner@example.com'); // Alert email defaults to the owner
});

test('setup can run twice without wiping orders', () => {
  const env = setUp();
  post(env, { secret: env.secret, order: order() });
  env.ctx.setupSheet();
  assert.equal(env.orders.getLastRow(), 2);
  assert.equal(env.props.get('WEBHOOK_SECRET'), env.secret);
});

test('works when the Orders tab is a Google Sheets table with typed columns', () => {
  const env = setUp();
  env.orders.typedCols = new Set(Object.values(env.cols)); // every column typed
  env.ctx.setupSheet(); // used to stop with "You can't set the number format of cells in a typed column"
  assert.deepEqual(env.orders.pending, []); // no refusal left to surface after the try
  const res = post(env, { secret: env.secret, order: order() });
  assert.equal(res.ok, true);
  assert.equal(env.cell(2, 'phone'), '01712345678');
  assert.deepEqual(env.orders.pending, []);
});

test('other formatting errors still stop the script', () => {
  const env = setUp();
  const range = { setNumberFormat: () => { throw new Error('Service error: Spreadsheets'); } };
  assert.throws(() => env.ctx.format_(range, '@'), /Service error/);
});

test('rejects a wrong secret or a broken order', () => {
  const env = setUp();
  assert.deepEqual(post(env, { secret: 'nope', order: order() }), { ok: false, error: 'forbidden' });
  assert.equal(post(env, { secret: env.secret, order: order({ phone: '12345' }) }).error, 'bad_phone');
  assert.equal(post(env, { secret: env.secret, order: order({ quantity: 0 }) }).error, 'bad_quantity');
  assert.equal(post(env, { secret: env.secret, order: order({ payment: 'paypal' }) }).error, 'bad_payment');
  assert.equal(JSON.parse(env.ctx.doPost({}).content).error, 'bad_json');
  assert.equal(env.orders.getLastRow(), 1);
  assert.equal(env.mails.length, 0);
});

test('saves a website order with all columns, a draft and a WhatsApp link', () => {
  const env = setUp();
  const res = post(env, { secret: env.secret, order: order({ note: 'বিকেলে ফোন করবেন' }) });
  assert.equal(res.ok, true);
  assert.equal(res.orderId, `KB-${today()}-001`);

  const { cell, orders, cols } = env;
  assert.equal(cell(2, 'id'), res.orderId);
  assert.ok(isDate(cell(2, 'date')));
  assert.equal(cell(2, 'customer'), 'রহিম উদ্দিন');
  assert.equal(cell(2, 'phone'), '01712345678');
  assert.equal(orders.formats.get(`2,${cols.phone}`), '@'); // keeps the leading 0
  assert.equal(cell(2, 'address'), 'বাসা ১২, রোড ৫, ধানমন্ডি, ঢাকা');
  assert.equal(cell(2, 'kit'), 'স্মার্ট হোম কিট (QE001)');
  assert.equal(cell(2, 'quantity'), 2);
  assert.equal(cell(2, 'price'), 9000);
  assert.equal(cell(2, 'advancePaid'), '');
  assert.equal(cell(2, 'status'), 'Pre-order');
  assert.equal(cell(2, 'advanceDue'), 4500);
  assert.equal(cell(2, 'payment'), 'বিকাশ');
  assert.equal(cell(2, 'notes'), 'গ্রাহক: বিকেলে ফোন করবেন');
  assert.equal(cell(2, 'source'), 'website');
  // Balance formula points at Price and Advance paid on the same row
  assert.equal(orders.formulas.get(`2,${cols.balance}`), '=IF(RC[-2]="","",RC[-2]-N(RC[-1]))');

  const msg = cell(2, 'message');
  assert.match(msg, /আসসালামু আলাইকুম রহিম উদ্দিন/);
  assert.match(msg, new RegExp(res.orderId));
  assert.match(msg, /মোট দাম: ৳ ৯,০০০/);
  assert.match(msg, /অগ্রিম \(৫০%\): ৳ ৪,৫০০/);
  assert.match(msg, /বিকাশ নম্বর \[নম্বর লিখুন\]-এ/); // no bKash number in Settings yet: placeholder
  assert.match(msg, /১০–১৪ দিনের মধ্যে/);

  const link = orders.links.get(`2,${cols.whatsapp}`);
  assert.equal(link.text, 'WhatsApp-এ পাঠান');
  assert.ok(link.url.startsWith('https://wa.me/8801712345678?text='));
  assert.equal(decodeURIComponent(link.url.split('text=')[1]), msg);
});

test('sends one alert email with the draft, and no Telegram or agent call unless set up', () => {
  const env = setUp();
  const res = post(env, { secret: env.secret, order: order() });
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'owner@example.com');
  assert.match(env.mails[0].subject, new RegExp(res.orderId));
  assert.match(env.mails[0].body, /গ্রাহককে পাঠানোর মেসেজ/);
  assert.match(env.mails[0].body, /range=A2/);
  assert.equal(env.fetches.length, 0);
});

test('uses Settings for payment numbers', () => {
  const env = setUp();
  const settings = env.ss.getSheetByName('Settings');
  const row = settings.data.findIndex((r) => r[0] === 'bKash number') + 1;
  settings.set(row, 2, '01811111111');
  post(env, { secret: env.secret, order: order() });
  assert.match(env.cell(2, 'message'), /বিকাশ নম্বর 01811111111-এ ৳ ৪,৫০০ Send Money করুন/);
});

const setSetting = (env, name, value) => {
  const settings = env.ss.getSheetByName('Settings');
  settings.set(settings.data.findIndex((r) => r[0] === name) + 1, 2, value);
};

test('bank orders list the bank settings in the message draft', () => {
  const env = setUp();
  setSetting(env, 'Bank name', 'Dutch-Bangla Bank (DBBL)');
  setSetting(env, 'Bank account number', '178105005792');
  post(env, { secret: env.secret, order: order({ payment: 'bank' }) });
  const msg = env.cell(2, 'message');
  assert.match(msg, /ব্যাংক: Dutch-Bangla Bank \(DBBL\)\nঅ্যাকাউন্ট নম্বর: 178105005792\n/);
  assert.doesNotMatch(msg, /শাখা|লিখুন\]/); // empty settings are left out
});

test('Check payment details explains what is missing or misspelled', () => {
  const env = setUp();
  setSetting(env, 'bKash number', '01402329251');
  const settings = env.ss.getSheetByName('Settings');
  const rocketRow = settings.data.findIndex((r) => r[0] === 'Rocket number') + 1;
  settings.set(rocketRow, 1, 'Rocket Number'); // wrong capital N
  const report = env.run('paymentDetailsReport_()');
  assert.match(report, /✓ bKash number: 01402329251/);
  assert.match(report, /– Nagad number: empty/);
  assert.match(report, /✗ Rocket number: row \d+ is spelled "Rocket Number"/);
});

test('the website can read the payment details from Settings', () => {
  const env = setUp();
  setSetting(env, 'Rocket number', '014023292511');
  setSetting(env, 'Bank card number', '012102550204');
  const res = post(env, { secret: env.secret, action: 'paymentInfo' });
  assert.equal(res.ok, true);
  assert.deepEqual({ ...res.payments.rocket }, { number: '014023292511' });
  assert.equal(res.payments.bkash.number, null);
  assert.equal(res.payments.bank.cardNumber, '012102550204');
  assert.equal(res.payments.bank.bankName, null);
  assert.equal(post(env, { secret: 'wrong', action: 'paymentInfo' }).error, 'forbidden');
});

test('a double submit returns the same order ID and adds nothing', () => {
  const env = setUp();
  const a = post(env, { secret: env.secret, order: order() });
  const b = post(env, { secret: env.secret, order: order() });
  assert.equal(b.ok, true);
  assert.equal(b.duplicate, true);
  assert.equal(b.orderId, a.orderId);
  assert.equal(env.orders.getLastRow(), 2);
  assert.equal(env.mails.length, 1);
});

test('order IDs count up within the day', () => {
  const env = setUp();
  const ids = ['01711111111', '01722222222', '01733333333'].map(
    (phone) => post(env, { secret: env.secret, order: order({ phone }) }).orderId,
  );
  assert.deepEqual(ids, [1, 2, 3].map((n) => `KB-${today()}-00${n}`));
});

test('grows the sheet past its row limit', () => {
  const env = setUp();
  env.orders.maxRows = 2;
  post(env, { secret: env.secret, order: order({ phone: '01711111111' }) });
  post(env, { secret: env.secret, order: order({ phone: '01722222222' }) });
  assert.equal(env.orders.getLastRow(), 3);
});

test('status change refreshes the draft and fills Advance paid / Delivery date', () => {
  const env = setUp();
  const { orders, cols, cell } = env;
  const { orderId } = post(env, { secret: env.secret, order: order() });
  const edit = (key, value) => {
    orders.set(2, cols[key], value);
    env.ctx.onEdit({ range: orders.getRange(2, cols[key]) });
  };

  edit('status', 'Advance received');
  assert.equal(cell(2, 'advancePaid'), 4500);
  assert.match(cell(2, 'message'), /আপনার অগ্রিম ৳ ৪,৫০০ পেয়েছি। অর্ডার .* নিশ্চিত হয়েছে/);

  edit('advancePaid', 4000);
  assert.match(cell(2, 'message'), /৳ ৪,০০০ পেয়েছি/);

  edit('status', 'Out for delivery');
  assert.match(cell(2, 'message'), /বাকি টাকা ৳ ৫,০০০ ডেলিভারির সময়/);

  edit('status', 'Delivered');
  assert.ok(isDate(cell(2, 'deliveryDate')));
  assert.match(cell(2, 'message'), new RegExp(`${orderId}: আপনার কিটটি পৌঁছে গেছে`));

  const url = orders.links.get(`2,${cols.whatsapp}`).url;
  assert.equal(decodeURIComponent(url.split('text=')[1]), cell(2, 'message'));
});

test('edits on other tabs or columns are ignored', () => {
  const env = setUp();
  post(env, { secret: env.secret, order: order() });
  const before = env.cell(2, 'message');
  env.orders.set(2, env.cols.notes, 'called once');
  env.ctx.onEdit({ range: env.orders.getRange(2, env.cols.notes) });
  env.ctx.onEdit({ range: env.ss.getSheetByName('Settings').getRange(2, 2) });
  assert.equal(env.cell(2, 'message'), before);
});

test('every status has a Bangla message that names the order', () => {
  const { run, ctx } = makeEnv();
  for (const status of run('STATUSES')) {
    const msg = ctx.buildMessage_(
      { id: 'KB-261126-001', customer: 'রহিম', status, kit: 'স্মার্ট হোম কিট (QE001)', quantity: 1, price: 4500, advanceDue: 2250, advancePaid: 2250, payment: 'নগদ' },
      {},
    );
    assert.ok(msg.length > 20, status);
    assert.ok(status === 'Review asked' || msg.includes('KB-261126-001'), status);
  }
});

test('money is shown in Bangla digits with Bangladeshi grouping', () => {
  const { ctx } = makeEnv();
  assert.equal(ctx.tk_(4500), '৳ ৪,৫০০');
  assert.equal(ctx.tk_(450), '৳ ৪৫০');
  assert.equal(ctx.tk_(123456), '৳ ১,২৩,৪৫৬');
  assert.equal(ctx.tk_(1234567), '৳ ১২,৩৪,৫৬৭');
});

test('summary formulas point at the right Orders columns', () => {
  const { ss } = setUp();
  const f = [...ss.getSheetByName('Summary').formulas.values()].join('\n');
  assert.match(f, /COUNTIF\(Orders!K2:K,A4\)/); // Status is column K
  assert.match(f, /SUMIF\(Orders!K2:K,A4,Orders!G2:G\)/); // Quantity is column G
  assert.match(f, /SUMIFS\(Orders!I2:I,/); // Advance paid is column I
  assert.match(f, /QUERY\(\{Orders!F2:F,Orders!G2:G,Orders!K2:K\}/);
});

test('Telegram and agent webhook fire when configured', () => {
  const env = setUp();
  env.props.set('TELEGRAM_BOT_TOKEN', 'TOKEN');
  env.props.set('TELEGRAM_CHAT_ID', '123');
  env.props.set('AGENT_WEBHOOK_URL', 'https://agent.example/hook');
  env.props.set('AGENT_WEBHOOK_SECRET', 'agent-secret');
  const { orderId } = post(env, { secret: env.secret, order: order() });
  assert.equal(env.fetches.length, 2);
  const [tg, agent] = env.fetches;
  assert.equal(tg.url, 'https://api.telegram.org/botTOKEN/sendMessage');
  assert.equal(tg.opts.payload.chat_id, '123');
  assert.match(tg.opts.payload.text, new RegExp(orderId));
  assert.equal(agent.url, 'https://agent.example/hook');
  assert.equal(agent.opts.headers['X-KitBaaz-Secret'], 'agent-secret');
  const payload = JSON.parse(agent.opts.payload);
  assert.equal(payload.event, 'order.created');
  assert.equal(payload.order.id, orderId);
  assert.equal(payload.order.status, 'Pre-order');
  assert.match(payload.customerMessageDraft, /প্রি-অর্ডারের জন্য ধন্যবাদ/);
});

test('a failing alert does not lose the order', () => {
  const env = setUp();
  env.ctx.MailApp.sendEmail = () => { throw new Error('quota'); };
  const res = post(env, { secret: env.secret, order: order() });
  assert.equal(res.ok, true);
  assert.equal(env.orders.getLastRow(), 2);
  assert.ok(env.logs.some((l) => l.startsWith('ERROR Alert email failed')));
});

test('menu test order works', () => {
  const env = setUp();
  env.ctx.sendTestOrder();
  assert.equal(env.cell(2, 'source'), 'test');
  assert.match(env.cell(2, 'customer'), /^TEST/);
  assert.ok(env.logs.some((l) => l.includes('Test order KB-')));
});

/* ---------------- payment claims ---------------- */

const claim = (env, payment) => post(env, { secret: env.secret, action: 'payment', payment });

test('a payment claim fills TrxID and Paid from, alerts, and leaves the status alone', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order() });
  env.mails.length = 0;
  const res = claim(env, { orderId, trxId: '9K3L2M1N0P', paidFrom: '01911111111' });
  assert.deepEqual({ ...res }, { ok: true, repeat: false });
  assert.equal(env.cell(2, 'trxId'), '9K3L2M1N0P');
  assert.equal(env.cell(2, 'paidFrom'), '01911111111');
  assert.ok(isDate(env.cell(2, 'claimedAt')));
  assert.equal(env.cell(2, 'status'), 'Pre-order');
  assert.equal(env.cell(2, 'advancePaid'), '');
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /পেমেন্ট দাবি .*9K3L2M1N0P/);
  assert.match(env.mails[0].body, /অর্ডারের নম্বর 01712345678 থেকে আলাদা/); // paid from another number
});

test('sending the same claim twice alerts once; a new TrxID keeps the old one in Notes', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order() });
  env.mails.length = 0;
  claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '01712345678' });
  assert.equal(claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '01712345678' }).repeat, true);
  assert.equal(env.mails.length, 1);
  claim(env, { orderId, trxId: 'CCC333DDD4', paidFrom: '01712345678' });
  assert.equal(env.cell(2, 'trxId'), 'CCC333DDD4');
  assert.match(env.cell(2, 'notes'), /আগের TrxID: AAA111BBB2/);
  assert.equal(env.mails.length, 2);
});

test('payment claims are checked', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order() });
  assert.equal(claim(env, { orderId: 'KB-000000-999', trxId: 'AAA111BBB2', paidFrom: '01712345678' }).error, 'not_found');
  assert.equal(claim(env, { orderId, trxId: 'x', paidFrom: '01712345678' }).error, 'bad_trx_id');
  assert.equal(claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '123' }).error, 'bad_phone');
  assert.equal(claim(env, { orderId: 'drop table', trxId: 'AAA111BBB2', paidFrom: '01712345678' }).error, 'bad_order_id');
  assert.equal(post(env, { secret: 'wrong', action: 'payment', payment: { orderId } }).error, 'forbidden');
  env.orders.set(2, env.cols.status, 'Cancelled');
  assert.equal(claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '01712345678' }).error, 'cancelled');
});

test('Rocket orders accept a 12-digit Rocket account number', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'rocket' }) });
  assert.equal(env.cell(2, 'payment'), 'রকেট');
  env.mails.length = 0;
  assert.equal(claim(env, { orderId, trxId: '1234567890', paidFrom: '017123456781' }).ok, true);
  assert.equal(env.cell(2, 'paidFrom'), '017123456781');
  assert.doesNotMatch(env.mails[0].body, /আলাদা/); // same mobile number as the order
});

test('bank orders take a reference number and the sender name and bank', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'bank' }) });
  env.mails.length = 0;
  const res = claim(env, { orderId, trxId: 'FT2611/0042-A', paidFrom: '  রহিম উদ্দিন, ডাচ-বাংলা ব্যাংক ' });
  assert.equal(res.ok, true);
  assert.equal(env.cell(2, 'trxId'), 'FT2611/0042-A');
  assert.equal(env.cell(2, 'paidFrom'), 'রহিম উদ্দিন, ডাচ-বাংলা ব্যাংক');
  assert.match(env.mails[0].body, /রেফারেন্স নম্বর: FT2611\/0042-A/);
  assert.match(env.mails[0].body, /যার অ্যাকাউন্ট থেকে: রহিম উদ্দিন/);
  assert.doesNotMatch(env.mails[0].body, /আলাদা/);
  assert.equal(claim(env, { orderId, trxId: 'FT1', paidFrom: '=HYPERLINK("x")' }).error, 'bad_trx_id');
  assert.equal(claim(env, { orderId, trxId: 'FT2611', paidFrom: '=HYPERLINK("x")' }).error, 'bad_phone');
});

test('wallet orders still need a TrxID and a mobile number', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order() }); // bKash
  assert.equal(claim(env, { orderId, trxId: 'FT2611/0042', paidFrom: '01712345678' }).error, 'bad_trx_id');
  assert.equal(claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: 'রহিম, ডাচ-বাংলা' }).error, 'bad_phone');
  assert.equal(claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '017123456781' }).error, 'bad_phone'); // 12 digits only for Rocket
});

test('the agent gets a payment.claimed event marked as not verified', () => {
  const env = setUp();
  env.props.set('AGENT_WEBHOOK_URL', 'https://agent.example/hook');
  const { orderId } = post(env, { secret: env.secret, order: order() });
  env.fetches.length = 0;
  claim(env, { orderId, trxId: 'AAA111BBB2', paidFrom: '01712345678' });
  const payload = JSON.parse(env.fetches[0].opts.payload);
  assert.equal(payload.event, 'payment.claimed');
  assert.equal(payload.payment.trxId, 'AAA111BBB2');
  assert.match(payload.note, /Not verified/);
});

test('set up adds new columns to a sheet made by an older version, keeping orders', () => {
  const env = makeEnv();
  const old = env.ss.insertSheet('Orders', 0);
  const oldHeaders = env.run('COLUMNS').slice(0, 18).map((c) => c[1]);
  old.getRange(1, 1, 1, oldHeaders.length).setValues([oldHeaders]);
  old.getRange(2, 1, 1, 2).setValues([['KB-261126-001', new Date()]]);
  env.ctx.setupSheet();
  const headers = old.data[0];
  assert.equal(headers.length, env.run('COLUMNS').length);
  assert.deepEqual(headers.slice(18, 21), ['TrxID', 'Paid from', 'Payment claimed at']);
  assert.equal(headers[headers.length - 1], 'Status history');
  assert.equal(old.get(2, 1), 'KB-261126-001');
});

test('summary counts payments waiting to be checked', () => {
  const { ss } = setUp();
  const f = [...ss.getSheetByName('Summary').formulas.values()].join('\n');
  assert.match(f, /COUNTIFS\(Orders!S2:S,"<>",Orders!K2:K,"Pre-order"\)/);
});

/* ---------------- prices ---------------- */

const siteData = (env, kits) => post(env, { secret: env.secret, action: 'siteData', kits });
const KITS = [
  { code: 'QE001', name: 'ACEBOTT Smart Home Kit' },
  { code: 'QD001', name: 'ACEBOTT ESP32 Smart Car Starter Kit' },
];

test('the website adds a Prices row for each kit, once', () => {
  const env = setUp();
  const res = siteData(env, KITS);
  assert.equal(res.ok, true);
  assert.deepEqual({ ...res.prices }, {});
  const prices = env.ss.getSheetByName('Prices');
  assert.deepEqual(prices.data[0], ['Code', 'Kit', 'Price (Tk)', 'Notes']);
  assert.deepEqual(prices.data.slice(1).map((r) => r[0]), ['QE001', 'QD001']);
  siteData(env, KITS);
  assert.equal(prices.getLastRow(), 3); // not added again
  assert.ok(res.payments.bkash); // payment details come in the same call
});

test('prices typed in the Prices tab reach the website', () => {
  const env = setUp();
  siteData(env, KITS);
  const prices = env.ss.getSheetByName('Prices');
  prices.set(2, 3, 5200); // QE001, a number cell
  prices.set(3, 3, '৯,৫০০'); // QD001 typed as Bangla text
  assert.deepEqual({ ...siteData(env, KITS).prices }, { QE001: 5200, QD001: 9500 });
});

test('unreadable or zero prices are left out and reported by Check prices', () => {
  const env = setUp();
  siteData(env, KITS);
  const prices = env.ss.getSheetByName('Prices');
  prices.set(2, 3, 'ask');
  prices.set(3, 3, 0);
  assert.deepEqual({ ...siteData(env, KITS).prices }, {});
  const report = env.run('pricesReport_()');
  assert.match(report, /QE001 \(row 2\): "ask" is not a number/);
  assert.match(report, /On the website \(0\)/);
});

test('bad kit codes from the website are not added', () => {
  const env = setUp();
  siteData(env, [{ code: '=HYPERLINK("x")', name: 'x' }, { code: 'QE001', name: 'ok' }]);
  assert.deepEqual(env.ss.getSheetByName('Prices').data.slice(1).map((r) => r[0]), ['QE001']);
});

/* ---------------- Bangla QR ---------------- */

// A static Bangla QR as a bank would issue it (made-up account), with a valid CRC.
const QR_BODY =
  '000201010211' +
  '26310013bd.gov.bb.bqr01101234567890' +
  '52045999530305058' + '02BD' + '5912KITBAAZ SHOP' + '6005DHAKA' + '62060702T1' + '6304';

test('Bangla QR: the Sheet and the website compute the same checksum', async () => {
  const { crc16, parseBanglaQr, qrForPayment } = await import('../../kitbaaz/static/js/bangla-qr.js');
  const env = setUp();
  assert.equal(crc16('123456789'), '29B1'); // CRC-16/CCITT-FALSE check value
  assert.equal(env.run(`crc16_(${JSON.stringify(QR_BODY)})`), crc16(QR_BODY));

  const text = QR_BODY + crc16(QR_BODY);
  const { qr } = parseBanglaQr(text);
  assert.equal(qr.merchantName, 'KITBAAZ SHOP');
  const pay = qrForPayment(qr, 2250, 'KB-261202-001');
  assert.match(pay, /^000201010212/); // dynamic
  assert.match(pay, /54042250/);
  assert.match(pay, /6240011[3]KB-261202-0010513KB-261202-0010702T1/); // keeps the terminal label
  assert.equal(parseBanglaQr(pay).problem, null);
  assert.equal(env.run(`parseQr_(${JSON.stringify(pay)}).crcOk`), true);
  assert.equal(parseBanglaQr(text.slice(0, -1) + (text.endsWith('0') ? '1' : '0')).problem, 'bad_checksum');
});

test('Bangla QR: Check payment details reports the QR, and the website gets its text', () => {
  const env = setUp();
  assert.match(env.run('paymentDetailsReport_()'), /– Bangla QR text: empty/);
  const text = QR_BODY + env.run(`crc16_(${JSON.stringify(QR_BODY)})`);
  setSetting(env, 'Bangla QR text', `\n${text.slice(0, 40)}\n${text.slice(40)} `); // pasted with line breaks
  assert.match(env.run('paymentDetailsReport_()'), /✓ Bangla QR text: pays to KITBAAZ SHOP, DHAKA/);
  assert.equal(post(env, { secret: env.secret, action: 'paymentInfo' }).payments.qr.payload, text);

  setSetting(env, 'Bangla QR text', text.replace('DHAKA', 'DHAKX'));
  assert.match(env.run('paymentDetailsReport_()'), /✗ Bangla QR text: some characters are missing/);
  setSetting(env, 'Bangla QR text', 'https://example.com');
  assert.match(env.run('paymentDetailsReport_()'), /✗ Bangla QR text: this is not QR payment text/);
});

test('Bangla QR orders: message draft points to the QR, claims take any app and ID', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'qr' }) });
  assert.equal(env.cell(2, 'payment'), 'বাংলা QR');
  assert.match(env.cell(2, 'message'), /বাংলা QR.*স্ক্যান করে ৳ ৪,৫০০ পে করুন/);
  env.mails.length = 0;
  assert.equal(claim(env, { orderId, trxId: 'BQR-2612/77', paidFrom: 'City Bank app, 1234' }).ok, true);
  assert.equal(env.cell(2, 'paidFrom'), 'City Bank app, 1234');
  assert.match(env.mails[0].body, /যে অ্যাপ \/ অ্যাকাউন্ট থেকে: City Bank app, 1234\n/);
  assert.doesNotMatch(env.mails[0].body, /আলাদা/);
});

/* ---------------- tracking ---------------- */

const editCell = (env, key, value, row = 2) => {
  env.orders.set(row, env.cols[key], value);
  env.ctx.onEdit({ range: env.orders.getRange(row, env.cols[key]) });
};
const track = (env, trackingId) => post(env, { secret: env.secret, action: 'track', trackingId });

test('tracking: an ID is made when the advance is confirmed, and the draft links to it', () => {
  const env = setUp();
  post(env, { secret: env.secret, order: order() });
  assert.equal(env.cell(2, 'trackingId'), ''); // not before the advance
  assert.equal(track(env, 'ABCD-EFGH').error, 'not_found');

  editCell(env, 'status', 'Advance received');
  const id = env.cell(2, 'trackingId');
  assert.match(id, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  const msg = env.cell(2, 'message');
  assert.match(msg, new RegExp(`ট্র্যাকিং আইডি: ${id}`));
  assert.match(msg, new RegExp(`https://kitbaaz.kitbaaz.workers.dev/track/[?]t=${id.replace('-', '')}`));

  editCell(env, 'status', 'In transit');
  assert.equal(env.cell(2, 'trackingId'), id); // kept
  assert.match(env.cell(2, 'history'), /^\d\d\/\d\d\/\d{4} Advance received\n\d\d\/\d\d\/\d{4} In transit$/);
});

test('tracking: the website gets the status, dates and tracking numbers, but no personal details', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order() });
  editCell(env, 'status', 'Advance received');
  editCell(env, 'status', 'In transit');
  editCell(env, 'shipTracking', 'YT2433100012345');
  const id = env.cell(2, 'trackingId');

  const res = track(env, ` ${id.toLowerCase().replace('-', ' ')} `); // typed loosely
  assert.equal(res.ok, true);
  const o = res.order;
  assert.equal(o.orderId, orderId);
  assert.equal(o.status, 'In transit');
  assert.deepEqual(o.history.map((h) => h.status), ['Advance received', 'In transit']);
  assert.equal(o.shipTracking, 'YT2433100012345');
  assert.equal(o.balance, 4500);
  assert.equal(o.eta.typed, false);
  const days = (Date.parse(o.eta.to) - Date.parse(o.history[0].date)) / 86400000;
  assert.equal(days, 14);
  const text = JSON.stringify(res);
  assert.doesNotMatch(text, /রহিম|01712345678|ধানমন্ডি/);

  const eta = new Date('2026-12-20T12:00:00+06:00');
  editCell(env, 'eta', eta);
  assert.deepEqual({ ...track(env, id).order.eta }, { from: eta.toISOString(), to: eta.toISOString(), typed: true });

  editCell(env, 'status', 'Cancelled');
  assert.equal(track(env, id).order.eta, null);
});

/* ---------------- courier booking ---------------- */

// An order whose advance is in, ready for home delivery.
function readyToShip(env, over = {}) {
  const { orderId } = post(env, { secret: env.secret, order: order(over) });
  const row = env.orders.getLastRow();
  editCell(env, 'status', 'Advance received', row);
  editCell(env, 'status', 'Customs', row);
  return orderId;
}
const book = (env, rows = [2]) => env.run(`bookRows_(planBooking_(${JSON.stringify(rows)}).ready)`);

test('booking: Steadfast gets the customer, address and the balance as COD', () => {
  const env = setUp();
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  const orderId = readyToShip(env);
  env.fetches.length = 0;
  env.fetchReply = () => ({ code: 200, body: { status: 200, consignment: { consignment_id: 131822154, tracking_code: '7DB724A65D4' } } });

  const [line] = book(env);
  assert.match(line, /^✓ .* Steadfast 7DB724A65D4/);
  const call = env.fetches[0];
  assert.equal(call.url, 'https://portal.packzy.com/api/v1/create_order');
  assert.equal(call.opts.headers['Api-Key'], 'k');
  const sent = JSON.parse(call.opts.payload);
  assert.equal(sent.invoice, orderId);
  assert.equal(sent.recipient_phone, '01712345678');
  assert.equal(sent.cod_amount, 4500); // 9000 - 4500 advance
  assert.match(sent.recipient_address, /ধানমন্ডি, ঢাকা$/);

  assert.equal(env.cell(2, 'courier'), 'Steadfast');
  assert.equal(env.cell(2, 'courierId'), '7DB724A65D4');
  assert.equal(env.cell(2, 'status'), 'Out for delivery');
  assert.match(env.cell(2, 'message'), /কুরিয়ার: Steadfast, ট্র্যাকিং নম্বর 7DB724A65D4/);
  assert.match(env.cell(2, 'history'), /Out for delivery$/);
  assert.equal(track(env, env.cell(2, 'trackingId')).order.courierId, '7DB724A65D4');

  env.fetches.length = 0;
  assert.equal(book(env).length, 0); // already booked: skipped, nothing sent
  assert.equal(env.fetches.length, 0);
});

test('booking: rows that are not ready are skipped with a reason', () => {
  const env = setUp();
  post(env, { secret: env.secret, order: order() }); // still Pre-order
  const plan = env.run('planBooking_([2])');
  assert.equal(plan.ready.length, 0);
  assert.match(plan.skipped[0], /status is Pre-order/);
});

test('booking: a refusal or missing keys leave the row unchanged', () => {
  const env = setUp();
  readyToShip(env);
  assert.match(book(env)[0], /✗ .*STEADFAST_API_KEY/);
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  env.fetchReply = () => ({ code: 200, body: { status: 400, errors: { recipient_phone: ['invalid'] } } });
  assert.match(book(env)[0], /✗ .*recipient_phone/);
  assert.equal(env.cell(2, 'courierId'), '');
  assert.equal(env.cell(2, 'status'), 'Customs');
});

test('booking: Pathao logs in once, keeps the token, and needs no city or zone', () => {
  const env = setUp();
  ['PATHAO_CLIENT_ID', 'PATHAO_CLIENT_SECRET', 'PATHAO_USERNAME', 'PATHAO_PASSWORD'].forEach((k) => env.props.set(k, 'x'));
  env.props.set('PATHAO_STORE_ID', '1234');
  readyToShip(env, { phone: '01811111111' });
  readyToShip(env, { phone: '01822222222' });
  editCell(env, 'courier', 'Pathao', 2);
  editCell(env, 'courier', 'Pathao', 3);
  env.fetches.length = 0;
  let n = 0;
  env.fetchReply = (url) =>
    url.endsWith('/issue-token')
      ? { code: 200, body: { access_token: 'tok', expires_in: 432000 } }
      : { code: 200, body: { code: 200, data: { consignment_id: `DL1212${++n}` } } };

  const lines = book(env, [2, 3]);
  assert.ok(lines.every((l) => l.startsWith('✓')), lines.join('\n'));
  assert.equal(env.fetches.filter((f) => f.url.endsWith('/issue-token')).length, 1);
  const sent = JSON.parse(env.fetches[1].opts.payload);
  assert.equal(env.fetches[1].opts.headers.Authorization, 'Bearer tok');
  assert.equal(sent.store_id, 1234);
  assert.equal(sent.delivery_type, 48);
  assert.equal(sent.item_type, 2);
  assert.equal(sent.amount_to_collect, 4500);
  assert.ok(!('recipient_city' in sent) && !('recipient_zone' in sent));
  assert.equal(env.cell(3, 'courierId'), 'DL12122');
});

test('booking: RedX sends the token header and saves its tracking_id', () => {
  const env = setUp();
  env.props.set('REDX_API_TOKEN', 'jwt');
  setSetting(env, 'Default courier', 'RedX');
  readyToShip(env);
  env.fetches.length = 0;
  env.fetchReply = () => ({ code: 201, body: { tracking_id: '20A312THJDJ8' } });
  assert.match(book(env)[0], /^✓ .* RedX 20A312THJDJ8/);
  assert.equal(env.fetches[0].url, 'https://openapi.redx.com.bd/v1.0.0-beta/parcel');
  assert.equal(env.fetches[0].opts.headers['API-ACCESS-TOKEN'], 'Bearer jwt');
  const sent = JSON.parse(env.fetches[0].opts.payload);
  assert.equal(sent.cash_collection_amount, '4500');
  assert.equal(sent.parcel_weight, '2000'); // 2 kits x 1 kg, in grams
});

test('phone numbers typed by hand are read like the website reads them', () => {
  const { ctx } = setUp();
  assert.equal(ctx.phone_(1712345678), '01712345678'); // Sheets dropped the 0
  assert.equal(ctx.phone_('1712345678'), '01712345678');
  assert.equal(ctx.phone_('+880 1712-345678'), '01712345678');
  assert.equal(ctx.phone_('8801712345678'), '01712345678');
  assert.equal(ctx.phone_('০১৭১২৩৪৫৬৭৮'), '01712345678');
  assert.equal(ctx.phone_(' 01712 345 678 '), '01712345678');
  assert.equal(ctx.phone_('01212345678'), ''); // not a mobile prefix
  assert.equal(ctx.phone_('0171234567'), ''); // too short
  assert.equal(ctx.phone_(''), '');
  assert.equal(ctx.waLink_(1712345678, 'hi'), 'https://wa.me/8801712345678?text=hi');
});

test('booking: a phone that lost its 0 is sent whole; one that is not a mobile number is skipped', () => {
  const env = setUp();
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  readyToShip(env);
  readyToShip(env, { phone: '01822222222' });
  env.orders.set(2, env.cols.phone, 1712345678); // as if typed into the Sheet by hand
  env.orders.set(3, env.cols.phone, '0171234');
  env.fetches.length = 0;
  env.fetchReply = () => ({ code: 200, body: { status: 200, consignment: { tracking_code: 'SF1' } } });

  const plan = env.run('planBooking_([2, 3])');
  assert.equal(plan.ready.length, 1);
  assert.match(plan.skipped[0], /Phone "0171234" is not a Bangladesh mobile number/);
  assert.match(book(env, [2, 3])[0], /^✓/);
  assert.equal(JSON.parse(env.fetches[0].opts.payload).recipient_phone, '01712345678');
  assert.equal(env.cell(3, 'courierId'), '');
});

/* ---------------- online payment (SSLCommerz) ---------------- */

const paid = (env, payment) => post(env, { secret: env.secret, action: 'onlinePaid', payment });
const onlinePayment = (orderId, over = {}) => ({
  orderId,
  tranId: `${orderId}-AB3C`,
  valId: '2612021234abcd',
  amount: 4500,
  bankTranId: 'BK9X12',
  cardType: 'BKASH-BKash',
  risky: false,
  ...over,
});

test('online: the website reads the amount to charge from the Sheet', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'online' }) });
  const res = post(env, { secret: env.secret, action: 'paymentOrder', orderId });
  assert.equal(res.order.advanceDue, 4500);
  assert.equal(res.order.status, 'Pre-order');
  assert.equal(res.order.phone, '01712345678');
  assert.equal(post(env, { secret: env.secret, action: 'paymentOrder', orderId: 'KB-000000-999' }).error, 'not_found');
  assert.match(env.cell(2, 'message'), /"পেমেন্ট করুন" বোতামে/);
});

test('online: a verified payment confirms the order, makes a tracking ID and alerts once', () => {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'online' }) });
  env.mails.length = 0;
  const res = paid(env, onlinePayment(orderId));
  assert.equal(res.ok, true);
  assert.equal(res.confirmed, true);
  assert.equal(env.cell(2, 'status'), 'Advance received');
  assert.equal(env.cell(2, 'advancePaid'), 4500);
  assert.equal(res.trackingId, env.cell(2, 'trackingId'));
  assert.match(res.trackingId, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(env.cell(2, 'trxId'), `${orderId}-AB3C`);
  assert.equal(env.cell(2, 'paidFrom'), 'Online: BKASH-BKash');
  assert.match(env.cell(2, 'notes'), /val_id 2612021234abcd, bank BK9X12/);
  assert.match(env.cell(2, 'message'), /আপনার অগ্রিম ৳ ৪,৫০০ পেয়েছি.*\n.*\n\nট্র্যাকিং আইডি/);
  assert.match(env.cell(2, 'history'), /Advance received$/);
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /অর্ডার নিশ্চিত/);

  // The browser return and the IPN both report it: the second is a repeat.
  const again = paid(env, onlinePayment(orderId));
  assert.equal(again.repeat, true);
  assert.equal(again.trackingId, res.trackingId);
  assert.equal(env.mails.length, 1);
});

test('online: risky, short or late payments are saved but left for Shakil to check', () => {
  const cases = [
    [{ risky: true }, 'Pre-order', /ঝুঁকিপূর্ণ/],
    [{ amount: 4000 }, 'Pre-order', /৳ ৪,৫০০ হওয়ার কথা, এসেছে ৳ ৪,০০০/],
  ];
  for (const [over, status, note] of cases) {
    const env = setUp();
    const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'online' }) });
    env.mails.length = 0;
    const res = paid(env, onlinePayment(orderId, over));
    assert.equal(res.confirmed, false);
    assert.equal(env.cell(2, 'status'), status);
    assert.equal(env.cell(2, 'trackingId'), '');
    assert.match(env.cell(2, 'notes'), note);
    assert.match(env.mails[0].subject, /^⚠️/);
  }

  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order({ payment: 'online' }) });
  editCell(env, 'status', 'Cancelled');
  const res = paid(env, onlinePayment(orderId));
  assert.equal(res.confirmed, false);
  assert.equal(env.cell(2, 'status'), 'Cancelled');
  assert.match(env.cell(2, 'notes'), /টাকা ফেরত/);
  assert.equal(paid(env, { orderId, tranId: 'x', amount: 1 }).error, 'bad_payment');
});

/* ---------------- daily summary ---------------- */

const DAY = 24 * 60 * 60 * 1000;
const dhakaDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

// Adds an order and sets its row to the given status, as if it had been there `days` days.
function orderAt(env, n, status, days, extra = {}) {
  post(env, { secret: env.secret, order: order({ phone: `017100000${String(n).padStart(2, '0')}` }) });
  const row = env.orders.getLastRow();
  const then = new Date(Date.now() - days * DAY);
  env.orders.set(row, env.cols.status, status);
  env.orders.set(row, env.cols.date, then);
  env.orders.set(row, env.cols.history, `${dhakaDay(then)} ${status}`);
  for (const [key, value] of Object.entries(extra)) env.orders.set(row, env.cols[key], value);
  return env.cell(row, 'id');
}

test('daily summary lists what is waiting, by kind, with the oldest days', () => {
  const env = setUp();
  const claim = orderAt(env, 1, 'Pre-order', 0, { trxId: 'BKX12345', claimedAt: new Date() });
  const unpaid = orderAt(env, 2, 'Pre-order', 3);
  const toOrder = orderAt(env, 3, 'Advance received', 1, { advancePaid: 4500 });
  const noShip = orderAt(env, 4, 'Ordered from supplier', 4);
  const slow = orderAt(env, 5, 'Out for delivery', 5, { courier: 'Steadfast', courierId: 'SF123' });
  const review = orderAt(env, 6, 'Delivered', 4);
  const customs = orderAt(env, 7, 'Customs', 2);
  const quiet = [
    orderAt(env, 8, 'In transit', 1),
    orderAt(env, 9, 'Pre-order', 1), // unpaid, but only 1 day
    orderAt(env, 10, 'Ordered from supplier', 4, { shipTracking: 'LP00123' }),
    orderAt(env, 11, 'Delivered', 1),
    orderAt(env, 12, 'Review asked', 10),
  ];

  const s = env.ctx.dailySummary_(new Date());
  assert.equal(s.count, 7);
  const section = (head) => s.body.split('\n\n').find((part) => part.startsWith(head)) ?? '';
  assert.match(section('💰'), new RegExp(`${claim}.*TrxID BKX12345`));
  assert.match(section('📞'), new RegExp(`${unpaid}.*01710-000002.*[(]৩ দিন[)]`));
  assert.match(section('🛒'), new RegExp(`${toOrder}.*স্মার্ট হোম কিট [(]QE001[)] × ২টি [(]১ দিন[)]`));
  assert.match(section('🛒'), /মোট:\n  স্মার্ট হোম কিট \(QE001\): ২টি/);
  assert.match(section('📦'), new RegExp(noShip));
  assert.match(section('🚚'), new RegExp(`${slow}.*: Steadfast SF123 [(]৫ দিন[)]`));
  assert.match(section('⭐'), new RegExp(review));
  assert.match(section('🛃'), new RegExp(customs));
  for (const id of quiet) assert.doesNotMatch(s.body, new RegExp(id));
  assert.match(s.body, /গতকাল: নতুন অর্ডার .টি, অগ্রিম নিশ্চিত ৳ ৪,৫০০/);
  assert.match(s.subject, /^KitBaaz আজকের কাজ: পেমেন্ট যাচাই ১, কিট অর্ডার ১/);
});

test('daily summary is sent only when something is waiting; "send now" always sends', () => {
  const env = setUp();
  orderAt(env, 1, 'In transit', 1);
  env.mails.length = 0;
  env.ctx.sendDailySummary();
  assert.equal(env.mails.length, 0);
  env.ctx.sendDailySummaryNow();
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /আজ কোনো কাজ বাকি নেই/);

  orderAt(env, 2, 'Advance received', 0);
  env.mails.length = 0;
  env.ctx.sendDailySummary();
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].body, /ACEBOTT থেকে অর্ডার করুন \(১\)/);
});

test('daily summary trigger: on at the Settings hour, once; off removes it', () => {
  const env = setUp();
  const settings = env.ss.getSheetByName('Settings');
  const row = settings.data.findIndex((r) => r[0] === 'Daily summary hour') + 1;
  settings.set(row, 2, '8');
  env.ctx.turnOnDailySummary();
  env.ctx.turnOnDailySummary(); // turning on again does not add a second one
  assert.equal(env.triggers.length, 1);
  assert.deepEqual({ ...env.triggers[0], getHandlerFunction: undefined }, { fn: 'sendDailySummary', hour: 8, everyDays: 1, tz: 'Asia/Dhaka', getHandlerFunction: undefined });
  env.ctx.turnOffDailySummary();
  assert.equal(env.triggers.length, 0);
});

/* ---------------- automatic updates ---------------- */

test('ACEBOTT email: one shipping number fills every row of that ACEBOTT order and sets In transit', () => {
  const env = setUp();
  const a = orderAt(env, 1, 'Ordered from supplier', 3, { supplierOrder: '#AB10234' });
  const b = orderAt(env, 2, 'Ordered from supplier', 3, { supplierOrder: 'AB10234' });
  const other = orderAt(env, 3, 'Ordered from supplier', 3, { supplierOrder: 'AB10999' });
  env.inbox.push(
    { id: 'm0', subject: 'Big sale this week!', plain: 'New kits AB10234X and more' }, // not the order on its own
    {
      id: 'm1',
      subject: 'Your order #AB10234 has shipped',
      plain: 'Hi, order #AB10234 is on the way.\nTracking number:\n  YT2433100012345\nThanks',
      html: '<a href="https://t.17track.net/en#nums=YT2433100012345">Track</a>',
    },
  );
  env.mails.length = 0;
  env.ctx.runAutoUpdates();

  for (const id of [a, b]) {
    const row = env.orders.data.findIndex((r) => r[env.cols.id - 1] === id) + 1;
    assert.equal(env.cell(row, 'shipTracking'), 'YT2433100012345');
    assert.equal(env.cell(row, 'status'), 'In transit');
    assert.match(env.cell(row, 'history'), /In transit$/);
    assert.match(env.cell(row, 'message'), /বাংলাদেশের পথে/);
  }
  const otherRow = env.orders.data.findIndex((r) => r[env.cols.id - 1] === other) + 1;
  assert.equal(env.cell(otherRow, 'status'), 'Ordered from supplier');
  assert.deepEqual(env.searches, ['from:acebott newer_than:30d']);
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /২টি অর্ডার এগিয়েছে/);
  assert.match(env.mails[0].body, new RegExp(`${a}, ${b}: ACEBOTT AB10234 .*YT2433100012345`));

  env.mails.length = 0;
  env.ctx.runAutoUpdates(); // nothing left to do: no second email
  assert.equal(env.mails.length, 0);
});

test('ACEBOTT email: no tracking number, or two, is reported once and changes nothing', () => {
  const env = setUp();
  const id = orderAt(env, 1, 'Ordered from supplier', 3, { supplierOrder: 'AB20001' });
  env.inbox.push({ id: 'm1', subject: 'Order AB20001 shipped', plain: 'Tracking number: LP00123456789CN, Tracking number: LP00987654321CN' });
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.cell(2, 'status'), 'Ordered from supplier');
  assert.equal(env.cell(2, 'shipTracking'), '');
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /^⚠️/);
  assert.match(env.mails[0].body, new RegExp(`${id}: ACEBOTT AB20001.*LP00123456789CN, LP00987654321CN`));
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.mails.length, 0); // not again every 2 hours
});

test('tracking numbers: found after the label or in links; order numbers and plain words are not', () => {
  const { ctx } = setUp();
  const find = (text, exclude = []) => [...ctx.trackingNumbers_(text.toUpperCase(), exclude)];
  assert.deepEqual(find('Tracking No.: SF1234567890'), ['SF1234567890']);
  assert.deepEqual(find('Your tracking number is 4PX3000123456789CN.'), ['4PX3000123456789CN']);
  assert.deepEqual(find('https://www.17track.net/en/track?nums=UJ123456789CN'), ['UJ123456789CN']);
  assert.deepEqual(find('https://parcelsapp.com/en/tracking/LP0012345678'), ['LP0012345678']);
  assert.deepEqual(find('View tracking information below'), []);
  assert.deepEqual(find('tracking: AB10234567', ['AB10234567']), []);
});

test('automatic updates trigger: every 2 hours, once; off removes it', () => {
  const env = setUp();
  env.ctx.turnOnDailySummary();
  env.ctx.turnOnAutoUpdates();
  env.ctx.turnOnAutoUpdates();
  const auto = env.triggers.filter((t) => t.fn === 'runAutoUpdates');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].everyHours, 2);
  env.ctx.turnOffAutoUpdates();
  assert.deepEqual(env.triggers.map((t) => t.fn), ['sendDailySummary']); // the daily email stays on
});

test('couriers: a delivered parcel becomes Delivered; a returned one is flagged once; others wait', () => {
  const env = setUp();
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  env.props.set('REDX_API_TOKEN', 't');
  const done = orderAt(env, 1, 'Out for delivery', 2, { courier: 'Steadfast', courierId: 'SFDONE1' });
  const pending = orderAt(env, 2, 'Out for delivery', 2, { courier: 'Steadfast', courierId: 'SFAPPROVE' });
  const back = orderAt(env, 3, 'Out for delivery', 2, { courier: 'RedX', courierId: 'RXBACK', notes: 'call first' });
  const partial = orderAt(env, 4, 'Out for delivery', 2, { courier: 'RedX', courierId: 'RXPART' });
  orderAt(env, 5, 'In transit', 2, { courier: 'Steadfast', courierId: 'SFNOTYET' }); // not with the courier yet
  env.fetchReply = (url) => {
    if (url.endsWith('/status_by_trackingcode/SFDONE1')) return { code: 200, body: { status: 200, delivery_status: 'delivered' } };
    if (url.endsWith('/status_by_trackingcode/SFAPPROVE')) return { code: 200, body: { status: 200, delivery_status: 'delivered_approval_pending' } };
    if (url.endsWith('/parcel/info/RXBACK')) return { code: 200, body: { parcel: { status: 'agent-returning', delivery_type: 'regular' } } };
    if (url.endsWith('/parcel/info/RXPART')) return { code: 200, body: { parcel: { status: 'delivered', delivery_type: 'partial-delivery' } } };
    return { code: 500, body: 'unexpected' };
  };
  env.mails.length = 0;
  env.ctx.runAutoUpdates();

  const rowOf = (id) => env.orders.data.findIndex((r) => r[env.cols.id - 1] === id) + 1;
  assert.equal(env.cell(rowOf(done), 'status'), 'Delivered');
  assert.ok(isDate(env.cell(rowOf(done), 'deliveryDate')));
  assert.match(env.cell(rowOf(done), 'message'), /পৌঁছে গেছে/);
  assert.equal(env.cell(rowOf(pending), 'status'), 'Out for delivery');
  assert.equal(env.cell(rowOf(back), 'status'), 'Out for delivery');
  assert.equal(env.cell(rowOf(back), 'notes'), 'call first | যাচাই করুন: RedX বলছে "agent-returning"');
  assert.equal(env.cell(rowOf(partial), 'status'), 'Out for delivery');
  assert.match(env.cell(rowOf(partial), 'notes'), /partial-delivery/);
  assert.equal(env.fetches.filter((f) => /SFNOTYET/.test(f.url)).length, 0);
  assert.equal(env.fetches.find((f) => /RXBACK/.test(f.url)).opts.headers['API-ACCESS-TOKEN'], 'Bearer t');
  assert.equal(env.fetches.find((f) => /SFDONE1/.test(f.url)).opts.method, 'get');

  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /^⚠️ KitBaaz আপডেট: ১টি অর্ডার এগিয়েছে, ২টি দেখুন$/);
  assert.match(env.mails[0].body, new RegExp(`${done}.*Steadfast বলছে কিট পৌঁছে গেছে`));

  env.mails.length = 0;
  env.ctx.runAutoUpdates(); // same statuses again: nothing new to say
  assert.equal(env.mails.length, 0);
  assert.equal((env.cell(rowOf(back), 'notes').match(/যাচাই করুন/g) || []).length, 1);
});

test('couriers: Pathao status uses the saved token; missing keys are reported once, not every run', () => {
  const env = setUp();
  env.props.set('PATHAO_TOKEN', 'tok');
  env.props.set('PATHAO_TOKEN_UNTIL', String(Date.now() + DAY));
  const p = orderAt(env, 1, 'Out for delivery', 1, { courier: 'Pathao', courierId: 'DL123' });
  orderAt(env, 2, 'Out for delivery', 1, { courier: 'Steadfast', courierId: 'SF1' }); // no Steadfast keys
  env.fetchReply = (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer tok');
    return { code: 200, body: { code: 200, data: { consignment_id: 'DL123', order_status: 'Delivered', order_status_slug: 'Delivered' } } };
  };
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.cell(2, 'status'), 'Delivered');
  assert.match(env.fetches[0].url, /\/aladdin\/api\/v1\/orders\/DL123\/info$/);
  assert.match(env.mails[0].body, /Steadfast থেকে পার্সেলের অবস্থা জানা যায়নি.*STEADFAST_API_KEY/);
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.mails.length, 0);
});

test('courier statuses are matched whatever the spelling', () => {
  const { ctx } = setUp();
  assert.equal(ctx.courierStateKind_('PARTIAL_DELIVERY'), 'problem');
  assert.equal(ctx.courierStateKind_('Partial Delivery'), 'problem');
  assert.equal(ctx.courierStateKind_('Returned_to_Merchant'), 'problem');
  assert.equal(ctx.courierStateKind_('Delivered'), 'delivered');
  assert.equal(ctx.courierStateKind_('delivered_approval_pending'), 'moving');
  assert.equal(ctx.courierStateKind_('On_Hold'), 'moving');
  assert.equal(ctx.courierStateKind_('agent-hold'), 'moving');
});

/* ---------------- 17TRACK: shipment reaches Bangladesh -> Customs ---------------- */

// Answers like 17TRACK: register accepts everything; gettrackinfo gives each number the state in `states`
// ({ status, sub, events: [sub_status, ...] }), or "no tracking info yet" when it has none.
function track17Reply(states) {
  return (url, opts) => {
    const items = JSON.parse(opts.payload);
    if (url.endsWith('/register')) return { code: 200, body: { code: 0, data: { accepted: items.map((i) => ({ number: i.number })), rejected: [] } } };
    const accepted = [];
    const rejected = [];
    for (const { number } of items) {
      const s = states[number];
      if (!s) { rejected.push({ number, error: { code: -18019909, message: 'No tracking info at the moment.' } }); continue; }
      accepted.push({
        number,
        track_info: {
          latest_status: { status: s.status, sub_status: s.sub },
          tracking: { providers: [{ events: (s.events || []).map((sub_status) => ({ sub_status })) }] },
        },
      });
    }
    return { code: 200, body: { code: 0, data: { accepted, rejected } } };
  };
}
const calls17 = (env, endpoint) => env.fetches.filter((f) => f.url === `https://api.17track.net/track/v2.4/${endpoint}`);

test('17TRACK: a shipment in customs moves every row with that number to Customs, once', () => {
  const env = setUp();
  env.props.set('TRACK17_API_KEY', 'k17');
  const a = orderAt(env, 1, 'In transit', 4, { shipTracking: 'LP00123456789CN' });
  const b = orderAt(env, 2, 'In transit', 4, { shipTracking: 'lp00123456789cn ' }); // same box, typed loosely
  const c = orderAt(env, 3, 'In transit', 1, { shipTracking: 'YT2433100012345' }); // still on its way
  const d = orderAt(env, 4, 'In transit', 1, { shipTracking: 'UJ123456789CN' }); // no info yet
  env.fetchReply = track17Reply({
    LP00123456789CN: { status: 'InTransit', sub: 'InTransit_CustomsProcessing' },
    YT2433100012345: { status: 'InTransit', sub: 'InTransit_Departure', events: ['InTransit_PickedUp', 'InTransit_Departure'] },
  });
  env.mails.length = 0;
  env.ctx.runAutoUpdates();

  const rowOf = (id) => env.orders.data.findIndex((r) => r[env.cols.id - 1] === id) + 1;
  for (const id of [a, b]) {
    assert.equal(env.cell(rowOf(id), 'status'), 'Customs');
    assert.match(env.cell(rowOf(id), 'history'), /Customs$/);
  }
  assert.equal(env.cell(rowOf(c), 'status'), 'In transit');
  assert.equal(env.cell(rowOf(d), 'status'), 'In transit');

  const [reg] = calls17(env, 'register');
  assert.equal(reg.opts.headers['17token'], 'k17');
  assert.deepEqual(JSON.parse(reg.opts.payload), [
    { number: 'LP00123456789CN', destination_country: 'BD' },
    { number: 'YT2433100012345', destination_country: 'BD' },
    { number: 'UJ123456789CN', destination_country: 'BD' },
  ]); // one number per box; nothing about the customer
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /২টি অর্ডার এগিয়েছে/);
  assert.match(env.mails[0].body, new RegExp(`${a}, ${b}: শিপমেন্ট LP00123456789CN বাংলাদেশে পৌঁছেছে`));

  env.fetches.length = 0;
  env.mails.length = 0;
  env.ctx.runAutoUpdates(); // nothing new: no email, and numbers are not registered (paid for) again
  assert.equal(env.mails.length, 0);
  assert.equal(calls17(env, 'register').length, 0);
  assert.equal(calls17(env, 'gettrackinfo').length, 1);
});

test('17TRACK: a later step counts, and so does customs seen earlier in the events', () => {
  const env = setUp();
  env.props.set('TRACK17_API_KEY', 'k17');
  orderAt(env, 1, 'In transit', 6, { shipTracking: 'DHL1234567890' });
  orderAt(env, 2, 'In transit', 6, { shipTracking: 'SF1234567890' });
  env.fetchReply = track17Reply({
    DHL1234567890: { status: 'OutForDelivery', sub: 'OutForDelivery_Other' },
    SF1234567890: { status: 'InTransit', sub: 'InTransit_Other', events: ['InTransit_Arrival', 'InTransit_Other'] },
  });
  env.ctx.runAutoUpdates();
  assert.equal(env.cell(2, 'status'), 'Customs');
  assert.equal(env.cell(3, 'status'), 'Customs');
});

test('17TRACK: customs asking for papers, a lost box, and a delivered box are each reported once', () => {
  const env = setUp();
  env.props.set('TRACK17_API_KEY', 'k17');
  const papers = orderAt(env, 1, 'In transit', 5, { shipTracking: 'PAPERS12345' });
  const lost = orderAt(env, 2, 'Customs', 9, { shipTracking: 'LOST1234567', notes: 'big box' });
  const arrived = orderAt(env, 3, 'Customs', 3, { shipTracking: 'HOME1234567' });
  orderAt(env, 4, 'Customs', 3, { shipTracking: 'BOOKED12345', courier: 'Pathao', courierId: 'DL1' }); // already with the courier
  env.fetchReply = track17Reply({
    PAPERS12345: { status: 'InTransit', sub: 'InTransit_CustomsRequiringInformation' },
    LOST1234567: { status: 'Exception', sub: 'Exception_Lost' },
    HOME1234567: { status: 'Delivered', sub: 'Delivered_Other' },
  });
  env.mails.length = 0;
  env.ctx.runAutoUpdates();

  assert.equal(env.cell(2, 'status'), 'Customs'); // it is at customs, and needs a look
  assert.equal(env.cell(2, 'notes'), 'যাচাই করুন: শিপমেন্ট "InTransit_CustomsRequiringInformation"');
  assert.equal(env.cell(3, 'status'), 'Customs');
  assert.equal(env.cell(3, 'notes'), 'big box | যাচাই করুন: শিপমেন্ট "Exception_Lost"');
  assert.equal(env.cell(4, 'notes'), '');
  assert.ok(!calls17(env, 'register').some((f) => /BOOKED/.test(f.opts.payload)));

  const body = env.mails[0].body;
  assert.match(env.mails[0].subject, /^⚠️ .*২টি দেখুন/);
  assert.match(body, new RegExp(`${papers}: কাস্টমস শিপমেন্ট PAPERS12345-এর জন্য কাগজপত্র`));
  assert.match(body, new RegExp(`${lost}: শিপমেন্ট LOST1234567-এ সমস্যা`));
  assert.match(body, new RegExp(`📦 ${arrived}: 17TRACK বলছে শিপমেন্ট HOME1234567 ডেলিভারি হয়েছে`));

  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.mails.length, 0);
  assert.equal((env.cell(3, 'notes').match(/যাচাই করুন/g) || []).length, 1);
});

test('17TRACK: no key, or a number it refuses, is reported once and changes nothing', () => {
  const env = setUp();
  const id = orderAt(env, 1, 'In transit', 2, { shipTracking: 'ODD12345678' });
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.fetches.length, 0);
  assert.match(env.mails[0].body, /TRACK17_API_KEY/);
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.mails.length, 0);

  env.props.set('TRACK17_API_KEY', 'k17');
  env.fetchReply = (url) =>
    url.endsWith('/register')
      ? { code: 200, body: { code: 0, data: { accepted: [], rejected: [{ number: 'ODD12345678', error: { code: -18019903, message: 'Carrier cannot be detected.' } }] } } }
      : { code: 200, body: { code: 0, data: { accepted: [], rejected: [] } } };
  env.ctx.runAutoUpdates();
  assert.equal(env.cell(2, 'status'), 'In transit');
  assert.match(env.mails[0].body, new RegExp(`${id}: 17TRACK শিপমেন্ট ODD12345678 নিতে পারেনি: Carrier cannot be detected.`));
  assert.equal(calls17(env, 'gettrackinfo').length, 0); // not registered, so not asked
  env.mails.length = 0;
  env.ctx.runAutoUpdates();
  assert.equal(env.mails.length, 0);

  env.fetchReply = () => ({ code: 401, body: { code: -18010001, data: { errors: [{ code: -18010001, message: 'Invalid security key.' }] } } });
  env.ctx.runAutoUpdates();
  assert.match(env.mails[0].body, /17TRACK register: Invalid security key/);
});

/* ---------------- admin page ---------------- */

const admin = (env, action, body = {}) => post(env, { secret: env.secret, action, ...body });
const adminGet = (env, orderId) => admin(env, 'adminOrder', { orderId }).order;
function adminOrderReady(over) {
  const env = setUp();
  const { orderId } = post(env, { secret: env.secret, order: order(over) });
  return { env, orderId };
}

test('admin: needs the website secret', () => {
  const { env, orderId } = adminOrderReady();
  for (const action of ['adminOrders', 'adminOrder', 'adminUpdate', 'adminBook']) {
    assert.deepEqual(post(env, { secret: 'nope', action, orderId }), { ok: false, error: 'forbidden' });
  }
});

test('admin: lists orders newest first, with what each one waits for', () => {
  const env = setUp();
  const first = orderAt(env, 1, 'Pre-order', 0, { trxId: 'BKX12345', claimedAt: new Date() });
  const second = orderAt(env, 2, 'Customs', 2);
  const { orders } = admin(env, 'adminOrders');
  assert.deepEqual(orders.map((o) => o.id), [second, first]);
  assert.deepEqual(orders.map((o) => o.tasks), [['customs'], ['check']]);
  assert.equal(orders[0].days, 2);
  assert.equal(orders[0].address, undefined); // the list does not carry addresses
});

test('admin: confirming the advance does what editing the Status cell does', () => {
  const { env, orderId } = adminOrderReady();
  const before = adminGet(env, orderId);
  const res = admin(env, 'adminUpdate', { orderId, rev: before.rev, changes: { status: 'Advance received' } });
  assert.deepEqual(res, { ok: true, changed: ['status'] });
  assert.equal(env.cell(2, 'advancePaid'), 4500);
  const after = adminGet(env, orderId);
  assert.match(after.trackingId, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.match(after.history.at(-1), /Advance received$/);
  assert.match(after.message, /আপনার অগ্রিম ৳ ৪,৫০০ পেয়েছি/);
  assert.ok(after.whatsapp.startsWith('https://wa.me/8801712345678?text='));
  assert.equal(after.balance, 4500);
});

test('admin: a typed advance amount is kept', () => {
  const { env, orderId } = adminOrderReady();
  const { rev } = adminGet(env, orderId);
  admin(env, 'adminUpdate', { orderId, rev, changes: { advancePaid: '5000', status: 'Advance received' } });
  assert.equal(env.cell(2, 'advancePaid'), 5000);
  assert.equal(adminGet(env, orderId).balance, 4000);
});

test('admin: an old page cannot overwrite newer changes', () => {
  const { env, orderId } = adminOrderReady();
  const { rev } = adminGet(env, orderId);
  env.orders.set(2, env.cols.notes, 'written in the Sheet');
  assert.equal(admin(env, 'adminUpdate', { orderId, rev, changes: { notes: 'old page' } }).error, 'changed');
  assert.equal(admin(env, 'adminBook', { orderId, rev, courier: 'Steadfast' }).error, 'changed');
  assert.equal(env.cell(2, 'notes'), 'written in the Sheet');
});

test('admin: wrong values are refused and nothing is saved', () => {
  const { env, orderId } = adminOrderReady();
  const { rev } = adminGet(env, orderId);
  const bad = { status: 'Lost', phone: '123', customer: ' ', quantity: '0', price: '-5', advancePaid: '1.5', courier: 'DHL', eta: '2026-99-99' };
  const res = admin(env, 'adminUpdate', { orderId, rev, changes: { ...bad, notes: 'fine' } });
  assert.equal(res.error, 'invalid');
  assert.deepEqual(res.fields.sort(), Object.keys(bad).sort());
  assert.equal(env.cell(2, 'notes'), '');
  assert.deepEqual(admin(env, 'adminUpdate', { orderId, rev, changes: { advancePaid: '9001' } }).fields, ['advancePaid']);
  // Columns that are not on the list cannot be changed.
  assert.deepEqual(admin(env, 'adminUpdate', { orderId, rev, changes: { id: 'KB-X', trackingId: 'AAAA' } }).changed, []);
  assert.equal(env.cell(2, 'id'), orderId);
});

test('admin: edits reach the row; the date and text numbers survive a round trip', () => {
  const { env, orderId } = adminOrderReady();
  const { rev } = adminGet(env, orderId);
  const changes = { phone: '+880 1812-345678', eta: '2026-12-20', shipTracking: '00123', notes: 'দুই\nলাইন' };
  assert.equal(admin(env, 'adminUpdate', { orderId, rev, changes }).ok, true);
  assert.equal(env.cell(2, 'phone'), '01812345678');
  assert.ok(isDate(env.cell(2, 'eta')));
  assert.equal(env.orders.formats.get(`2,${env.cols.shipTracking}`), '@');
  const { values, rev: rev2 } = adminGet(env, orderId);
  assert.equal(values.eta, '2026-12-20');
  assert.equal(values.notes, 'দুই\nলাইন');
  // Saving the same form again changes nothing.
  assert.deepEqual(admin(env, 'adminUpdate', { orderId, rev: rev2, changes: values }).changed, []);
});

test('text that looks like a formula is stored as text, from customers and from the admin page', () => {
  const { env, orderId } = adminOrderReady({ name: '=IMPORTDATA("https://example.com")', address: '+1+1 road, long address' });
  assert.equal(env.cell(2, 'customer'), ' =IMPORTDATA("https://example.com")');
  assert.ok(env.cell(2, 'address').startsWith(' +1+1'));
  const { rev } = adminGet(env, orderId);
  admin(env, 'adminUpdate', { orderId, rev, changes: { notes: '=1+1' } });
  assert.equal(env.cell(2, 'notes'), ' =1+1');
  assert.equal(adminGet(env, orderId).values.notes, '=1+1');
});

test('admin: booking creates one parcel, even if sent twice', () => {
  const env = setUp();
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  const orderId = readyToShip(env);
  env.fetches.length = 0;
  env.fetchReply = () => ({ code: 200, body: { status: 200, consignment: { consignment_id: 1, tracking_code: 'SF1' } } });
  const { rev } = adminGet(env, orderId);
  assert.deepEqual(admin(env, 'adminBook', { orderId, rev, courier: 'Steadfast' }), { ok: true, courierId: 'SF1' });
  assert.equal(admin(env, 'adminBook', { orderId, rev, courier: 'Steadfast' }).error, 'changed'); // second tap
  const again = adminGet(env, orderId);
  assert.equal(admin(env, 'adminBook', { orderId, rev: again.rev, courier: 'Steadfast' }).error, 'not_ready');
  assert.equal(env.fetches.length, 1);
  assert.equal(again.values.status, 'Out for delivery');
});

test('admin: a refused or unready booking leaves the order alone and says why', () => {
  const env = setUp();
  const orderId = readyToShip(env);
  const { rev } = adminGet(env, orderId);
  const res = admin(env, 'adminBook', { orderId, rev, courier: 'Steadfast' });
  assert.equal(res.error, 'courier_refused');
  assert.match(res.detail, /STEADFAST_API_KEY/);
  assert.equal(env.cell(2, 'status'), 'Customs');
  assert.equal(admin(env, 'adminBook', { orderId, rev, courier: 'DHL' }).error, 'invalid');
});

test('booking from the menu: a row booked meanwhile is not booked again', () => {
  const env = setUp();
  env.props.set('STEADFAST_API_KEY', 'k');
  env.props.set('STEADFAST_SECRET_KEY', 's');
  readyToShip(env);
  env.run('this.plan = planBooking_([2])'); // the "Book courier?" question is open...
  env.orders.set(2, env.cols.courierId, 'SF-ADMIN'); // ...and the admin page books it
  env.fetches.length = 0;
  assert.match(env.run('bookRows_(plan.ready)')[0], /^✗ .*already booked/);
  assert.equal(env.fetches.length, 0);
});

/* ---------------- admin page: prices and settings ---------------- */

const SITE_OWN = { 'WhatsApp number': '01712345678', 'Phone number': '', 'Messenger username': '', 'Contact email': 'shop@example.com', 'Pre-orders open': 'Yes' };
const siteCall = (env, settings = SITE_OWN) => post(env, { secret: env.secret, action: 'siteData', kits: KITS, settings });
const saveSettings = (env, changes, rev = admin(env, 'adminSettings').rev) =>
  admin(env, 'adminSaveSettings', { rev, changes, by: 'kitbaaz@gmail.com' });
const settingRow = (env, name) => env.ss.getSheetByName('Settings').data.filter((r) => r[0] === name);

test('site settings: missing rows are added with the website\'s values, once, and then the Sheet decides', () => {
  const env = setUp();
  const first = siteCall(env);
  assert.deepEqual({ ...first.settings }, {
    whatsapp: '01712345678', phone: null, messenger: null, facebook: null, email: 'shop@example.com',
    preorderOpen: true, advancePercent: '50', daysMin: '10', daysMax: '14',
  });
  saveSettings(env, { whatsapp: '', preorderOpen: 'No' });
  const second = siteCall(env); // the website still sends its own number: not used any more
  assert.equal(second.settings.whatsapp, null);
  assert.equal(second.settings.preorderOpen, false);
  assert.equal(settingRow(env, 'WhatsApp number').length, 1);
  env.ctx.setupSheet();
  assert.equal(siteCall(env).settings.whatsapp, null);
});

test('site settings: the website cannot add other rows, or formulas', () => {
  const env = setUp();
  siteCall(env, { ...SITE_OWN, 'bKash number': '01999999999', Extra: 'x', 'Contact email': '=1+1' });
  assert.equal(settingRow(env, 'bKash number')[0][1], '');
  assert.equal(settingRow(env, 'Extra').length, 0);
  assert.equal(settingRow(env, 'Contact email')[0][1], ' =1+1');
});

test('pre-orders open: understands what people type', () => {
  const env = setUp();
  for (const v of ['No', 'no', 'বন্ধ', 'না', 'FALSE', 'closed', 'off']) assert.equal(env.ctx.isOpen_(v), false, v);
  for (const v of ['Yes', '', 'হ্যাঁ', 'TRUE']) assert.equal(env.ctx.isOpen_(v), true, v);
});

test('admin settings: need the website secret', () => {
  const env = setUp();
  for (const action of ['adminPrices', 'adminSavePrices', 'adminSettings', 'adminSaveSettings']) {
    assert.equal(post(env, { secret: 'nope', action }).error, 'forbidden');
  }
});

test('admin settings: a payment number is saved as text, reaches the website and is emailed to everyone', () => {
  const env = setUp();
  saveSettings(env, { alertEmail: 'shakil@example.com' });
  env.mails.length = 0;
  assert.deepEqual(saveSettings(env, { bkash: '+880 1812-345678', alertEmail: 'new@example.com' }).changed.sort(), ['alertEmail', 'bkash']);
  assert.equal(siteCall(env).payments.bkash.number, '01812345678');
  assert.deepEqual(env.mails.map((m) => m.to).sort(), ['new@example.com', 'owner@example.com', 'shakil@example.com']);
  assert.match(env.mails[0].body, /bKash number: \(খালি\) → 01812345678/);
  assert.match(env.mails[0].body, /kitbaaz@gmail\.com/);
});

test('admin settings: ordinary changes send no email; saving the same values changes nothing', () => {
  const env = setUp();
  siteCall(env);
  env.mails.length = 0;
  assert.deepEqual(saveSettings(env, { advancePercent: '40', daysMax: '20' }).changed.sort(), ['advancePercent', 'daysMax']);
  assert.equal(env.mails.length, 0);
  assert.deepEqual(saveSettings(env, admin(env, 'adminSettings').values).changed, []);
});

test('admin settings: wrong values are refused and nothing is saved', () => {
  const env = setUp();
  siteCall(env);
  const bad = {
    preorderOpen: 'maybe', advancePercent: '0', daysMin: 'x', whatsapp: '123', messenger: 'a b', facebook: 'javascript:alert(1)', email: 'x',
    bkash: '0171234567', rocket: '12', accountNumber: 'abc', routing: '12345', qr: 'https://example.com', alertEmail: '', defaultCourier: 'DHL', parcelWeight: '0',
  };
  const before = JSON.stringify(env.ss.getSheetByName('Settings').data);
  const res = saveSettings(env, { ...bad, bankName: 'DBBL' });
  assert.equal(res.error, 'invalid');
  assert.deepEqual(res.fields.sort(), Object.keys(bad).sort());
  assert.deepEqual(saveSettings(env, { daysMin: '30' }).fields, ['daysMax']); // longer than the maximum
  assert.equal(JSON.stringify(env.ss.getSheetByName('Settings').data), before);
});

test('admin settings: a valid Bangla QR is accepted, a damaged one is not', () => {
  const env = setUp();
  const good = QR_BODY + env.ctx.crc16_(QR_BODY);
  assert.deepEqual(saveSettings(env, { qr: good }).changed, ['qr']);
  assert.deepEqual(saveSettings(env, { qr: good.replace('DHAKA', 'DHAKB') }).fields, ['qr']);
});

test('admin settings: an old page cannot overwrite a newer change', () => {
  const env = setUp();
  const { rev } = admin(env, 'adminSettings');
  saveSettings(env, { nagad: '01712345678' });
  assert.equal(saveSettings(env, { nagad: '01812345678' }, rev).error, 'changed');
});

test('admin prices: saved all together or not at all, and the website gets them', () => {
  const env = setUp();
  assert.deepEqual({ ...admin(env, 'adminPrices', { kits: KITS }).prices }, { QE001: '', QD001: '' });
  const save = (changes) => admin(env, 'adminSavePrices', { changes });
  assert.deepEqual(save([{ code: 'QE001', from: '', to: '5200' }, { code: 'QD001', from: '', to: '9500' }]), { ok: true, changed: 2 });
  assert.deepEqual({ ...siteCall(env).prices }, { QE001: 5200, QD001: 9500 });
  for (const to of ['0', '-5', '12.5', 'ask', '99999999', '=1']) {
    assert.deepEqual(save([{ code: 'QE001', from: '5200', to: '1' }, { code: 'QD001', from: '9500', to }]).fields, ['QD001'], to);
  }
  assert.deepEqual(save([{ code: 'QE001', from: '4000', to: '6000' }]), { ok: false, error: 'changed', fields: ['QE001'] });
  assert.equal(save([{ code: 'NOPE1', from: '', to: '6000' }]).error, 'changed');
  assert.deepEqual({ ...siteCall(env).prices }, { QE001: 5200, QD001: 9500 });
  save([{ code: 'QD001', from: '9500', to: '' }]); // back to "price coming soon"
  assert.deepEqual({ ...siteCall(env).prices }, { QE001: 5200 });
});

test('an order keeps its own advance percent in its message after the setting changes', () => {
  const env = setUp();
  post(env, { secret: env.secret, order: order() }); // 9000, advance 4500
  saveSettings(env, { advancePercent: '30' });
  env.ctx.refreshMessage_(env.orders, env.cols, 2, env.ctx.readSettings_());
  assert.match(env.cell(2, 'message'), /অগ্রিম \(৫০%\): ৳ ৪,৫০০/);
});

test('site settings: a row that is not there yet is left out, so the website keeps its own value', () => {
  const env = setUp();
  const { settings } = post(env, { secret: env.secret, action: 'siteData', kits: [] }); // a website that sends no settings
  for (const key of ['whatsapp', 'phone', 'messenger', 'email', 'preorderOpen']) assert.equal(key in settings, false, key);
  assert.equal(settings.facebook, null); // this row exists and is empty
  assert.equal(settings.advancePercent, '50');
});

test('admin settings: the change is saved and confirmed even if the alert email cannot be sent', () => {
  const env = setUp();
  const { rev } = admin(env, 'adminSettings');
  env.ctx.MailApp.sendEmail = () => { throw new Error('Service invoked too many times for one day: email.'); };
  env.ctx.Session.getEffectiveUser = () => { throw new Error('no permission'); };
  assert.deepEqual(saveSettings(env, { bkash: '01712345678' }, rev), { ok: true, changed: ['bkash'] });
  assert.equal(admin(env, 'adminSettings').values.bkash, '01712345678');
});
