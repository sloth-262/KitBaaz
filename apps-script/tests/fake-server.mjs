// A pretend Google Sheet for local development: runs the real Code.gs in memory
// with sample orders, so the admin page can be tried without touching the live
// Sheet. No emails, no couriers; everything is forgotten when it stops.
//
//   npm run fake-sheet
//
// and in .dev.vars:
//   ORDER_WEBHOOK_URL=http://localhost:8799
//   ORDER_WEBHOOK_SECRET=fake-sheet-secret

import { createServer } from 'node:http';
import { makeEnv } from './fake-google.mjs';

const PORT = 8799;
const SECRET = 'fake-sheet-secret';
const DAY = 24 * 60 * 60 * 1000;

const env = makeEnv();
env.ctx.setupSheet();
env.props.set('WEBHOOK_SECRET', SECRET);
env.props.set('STEADFAST_API_KEY', 'fake');
env.props.set('STEADFAST_SECRET_KEY', 'fake');
env.fetchReply = (url) =>
  url.includes('packzy')
    ? { code: 200, body: { status: 200, consignment: { consignment_id: 1, tracking_code: `FAKE${Date.now() % 1e6}` } } }
    : { code: 200, body: {} };

const post = (text) => env.ctx.doPost({ postData: { contents: text } }).content;
const orders = env.ss.getSheetByName('Orders');
const cols = env.ctx.cols_(orders);

// [name, status, days in that status, other cells]
const SAMPLES = [
  ['রহিম উদ্দিন', 'Review asked', 9, { advancePaid: 2250 }],
  ['সুমাইয়া আক্তার', 'Delivered', 4, { advancePaid: 2250, courier: 'Steadfast', courierId: 'SF1001' }],
  ['করিম হোসেন', 'Out for delivery', 5, { advancePaid: 2250, courier: 'Pathao', courierId: 'PT2002' }],
  ['নাসরিন জাহান', 'Customs', 2, { advancePaid: 2250, shipTracking: 'LP00123456789CN' }],
  ['তানভীর আহমেদ', 'In transit', 3, { advancePaid: 2250, shipTracking: 'LP00987654321CN' }],
  ['মিতু রহমান', 'Ordered from supplier', 4, { advancePaid: 2250, supplierOrder: 'ACE-5521' }],
  ['আরিফ চৌধুরী', 'Advance received', 1, { advancePaid: 2250 }],
  ['ফারহানা ইসলাম', 'Pre-order', 3, {}],
  ['জাহিদ হাসান', 'Pre-order', 0, { trxId: '9K3L2M1N0P', paidFrom: '01710000009', claimedAt: new Date() }],
  ['লাবণ্য দাস', 'Cancelled', 6, {}],
];
SAMPLES.forEach(([name, status, days, cells], i) => {
  const reply = JSON.parse(
    post(
      JSON.stringify({
        secret: SECRET,
        order: {
          source: 'website-test', name, phone: `0171000000${i}`, district: 'ঢাকা', address: `বাসা ${i + 1}, রোড ৫, ধানমন্ডি`,
          kit: 'QE001', kitNameBn: 'স্মার্ট হোম কিট', quantity: 1, total: 4500, advance: 2250, payment: 'bkash', note: '',
        },
      }),
    ),
  );
  if (!reply.ok) throw new Error(`Sample order failed: ${reply.error}`);
  const row = orders.getLastRow();
  const since = new Date(Date.now() - days * DAY);
  orders.set(row, cols.date, since);
  for (const [key, value] of Object.entries(cells)) orders.set(row, cols[key], value);
  if (status !== 'Pre-order') {
    orders.set(row, cols.history, `${env.ctx.dayText_(since)} ${status}`);
    env.ctx.setStatusByScript_(orders, cols, row, status, env.ctx.readSettings_());
  }
});

createServer((req, res) => {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    const reply = post(body);
    let action = '?';
    try {
      action = JSON.parse(body).action ?? 'new order';
    } catch {}
    console.log(action, reply.slice(0, 120));
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(reply);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Fake Sheet with ${SAMPLES.length} sample orders: http://localhost:${PORT}`));
