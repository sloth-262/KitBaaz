/**
 * KitBaaz order sheet (Google Apps Script, attached to the "KitBaaz Orders" sheet).
 *
 * - doPost: receives orders from the website (/api/order) and adds a row.
 * - onEdit: when Status or Advance paid changes, refreshes the customer message draft.
 * - Admin page (/admin on the website): reads and changes orders, prices and settings through doPost too.
 * - KitBaaz menu: set up the sheet, send a test order, show the website secret.
 * - Daily summary email (time trigger): what is waiting for Shakil each day.
 * - Automatic updates (time trigger): shipping numbers from ACEBOTT's emails,
 *   "Delivered" from the couriers.
 *
 * Source of truth is the KitBaaz repo (apps-script/Code.gs). Paste changes from there.
 */

const TZ = 'Asia/Dhaka';

const STATUSES = [
  'Pre-order',
  'Advance received',
  'Ordered from supplier',
  'In transit',
  'Customs',
  'Out for delivery',
  'Delivered',
  'Review asked',
  'Cancelled',
];

// [key, header, width]. Headers are matched by name, so columns can be moved,
// but headers must not be renamed.
const COLUMNS = [
  ['id', 'Order ID', 130],
  ['date', 'Date', 130],
  ['customer', 'Customer', 150],
  ['phone', 'Phone', 115],
  ['address', 'Address', 260],
  ['kit', 'Kit', 170],
  ['quantity', 'Quantity', 75],
  ['price', 'Price', 90],
  ['advancePaid', 'Advance paid', 105],
  ['balance', 'Balance', 90],
  ['status', 'Status', 160],
  ['deliveryDate', 'Delivery date', 110],
  ['notes', 'Notes', 200],
  ['advanceDue', 'Advance due', 100],
  ['payment', 'Payment method', 120],
  ['message', 'Customer message (draft)', 340],
  ['whatsapp', 'Send on WhatsApp', 140],
  ['source', 'Source', 80],
  // Filled in by the customer on the thank-you page. Shakil checks them in the
  // bKash / Nagad / Rocket app or bank statement before setting Status to
  // "Advance received". For bank transfers, TrxID holds the bank reference
  // number and Paid from holds the sender's name and bank.
  ['trxId', 'TrxID', 120],
  ['paidFrom', 'Paid from', 115],
  ['claimedAt', 'Payment claimed at', 140],
  // Tracking (the customer's tracking page, /track). Tracking ID is made when
  // the status first becomes "Advance received". Shakil fills in the rest as
  // the kit moves; Courier and Courier tracking ID are also filled in by
  // KitBaaz > Book courier. Estimated delivery: leave empty to use the advance
  // date + Delivery days, or type a date to show that instead.
  ['trackingId', 'Tracking ID', 110],
  ['supplierOrder', 'ACEBOTT order no.', 130],
  ['shipTracking', 'Shipping tracking no.', 150],
  ['courier', 'Courier', 100],
  ['courierId', 'Courier tracking ID', 150],
  ['eta', 'Estimated delivery', 110],
  ['history', 'Status history', 280],
];

// Statuses after the advance is confirmed: these get a Tracking ID.
const TRACKED_STATUSES = [
  'Advance received',
  'Ordered from supplier',
  'In transit',
  'Customs',
  'Out for delivery',
  'Delivered',
  'Review asked',
];
const COURIERS = ['Steadfast', 'Pathao', 'RedX'];

const PAYMENT_LABELS = {
  online: 'অনলাইন পেমেন্ট',
  bkash: 'বিকাশ',
  nagad: 'নগদ',
  rocket: 'রকেট',
  qr: 'বাংলা QR',
  bank: 'ব্যাংক ট্রান্সফার',
};
const ONLINE_LABEL = PAYMENT_LABELS.online;
const WALLET_SETTING = { bkash: 'bKash number', nagad: 'Nagad number', rocket: 'Rocket number' };
// [key sent to the website, setting name, Bangla label in messages]
const BANK_FIELDS = [
  ['bankName', 'Bank name', 'ব্যাংক'],
  ['accountName', 'Bank account name', 'অ্যাকাউন্টের নাম'],
  ['accountNumber', 'Bank account number', 'অ্যাকাউন্ট নম্বর'],
  ['branch', 'Bank branch', 'শাখা'],
  ['routing', 'Bank routing number', 'রাউটিং নম্বর'],
  ['cardNumber', 'Bank card number', 'কার্ড নম্বর'],
];
const BANK_LABEL = PAYMENT_LABELS.bank;
const QR_LABEL = PAYMENT_LABELS.qr;
const QR_SETTING = 'Bangla QR text';

const SETTINGS = [
  ['Business name', 'KitBaaz', 'Shown at the end of customer messages'],
  ['Alert email', '', 'Where new-order emails go. Separate several with commas.'],
  ['Advance percent', 50, 'Used by the website and in messages. From 10 to 90.'],
  ['Delivery days min', 10, 'Used by the website and in messages'],
  ['Delivery days max', 14, ''],
  // Payment details: the only place they are kept. The website's thank-you
  // page and the customer message drafts both read them from here.
  ['bKash number', '', 'Where customers send the advance, e.g. 01XXXXXXXXX'],
  ['Nagad number', '', ''],
  ['Rocket number', '', 'Rocket account number (12 digits: mobile number + 1 digit)'],
  ['Bank name', '', 'e.g. Dutch-Bangla Bank (DBBL)'],
  ['Bank account name', '', 'Name on the account'],
  ['Bank account number', '', ''],
  ['Bank branch', '', ''],
  ['Bank routing number', '', 'Needed for transfers from other banks'],
  ['Bank card number', '', 'Optional: card number for card transfers'],
  [
    'Bangla QR text',
    '',
    'Scan your Bangla QR (from your bank or bKash/Nagad merchant account) with a QR reader such as Google Lens, ' +
      'copy the text (it starts with 000201) and paste it here. Then run KitBaaz > Check payment details.',
  ],
  ['Facebook page', '', 'Link used in review request messages'],
  ['Website address', 'https://kitbaaz.kitbaaz.workers.dev', 'Used for tracking links in customer messages. Change it when the domain is ready.'],
  ['Default courier', 'Steadfast', 'KitBaaz > Book courier uses this when a row has no Courier: Steadfast, Pathao or RedX'],
  ['Parcel weight (kg)', '1', 'Weight of one kit box with packing, sent to the courier'],
  ['Daily summary hour', '9', 'Hour (0-23, Dhaka time) of the daily summary email. Turn it on in KitBaaz > Turn on daily summary email.'],
  [
    'ACEBOTT email search',
    'from:acebott newer_than:30d',
    'Gmail search that finds ACEBOTT shipping emails (same words as the Gmail search box). Used by KitBaaz > Turn on automatic updates.',
  ],
];

// Settings the website used to keep in its code. It sends its own values with
// siteData, and any row that is missing is added with that value, so nothing
// on the site changes until someone edits the row. [name, help]
const SITE_SETTINGS = [
  ['WhatsApp number', 'Shown on the website, e.g. 01XXXXXXXXX. Empty = no WhatsApp buttons.'],
  ['Phone number', 'Shown on the website. Empty = "coming soon".'],
  ['Messenger username', 'The part after m.me/'],
  ['Contact email', 'Shown on the website'],
  ['Pre-orders open', 'Yes or No. No = the website takes no new orders.'],
];

const SHEETS = { orders: 'Orders', summary: 'Summary', settings: 'Settings', prices: 'Prices' };

// Prices tab: one row per kit. The website adds a row for every kit it sells,
// so Shakil only types the price. Empty price = "price coming soon" on the site.
const PRICE_HEADERS = ['Code', 'Kit', 'Price (Tk)', 'Notes'];
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* Website webhook                                                    */
/* ------------------------------------------------------------------ */

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_json' });
  }

  const secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
  if (!secret || body.secret !== secret) return json_({ ok: false, error: 'forbidden' });

  if (body.action === 'payment') return handlePaymentClaim_(body.payment);
  if (body.action === 'track') return json_(trackOrder_(body.trackingId));
  if (body.action === 'paymentOrder') return json_(paymentOrder_(body.orderId));
  if (body.action === 'onlinePaid') return handleOnlinePaid_(body.payment);
  if (body.action === 'paymentInfo') return json_({ ok: true, payments: paymentInfo_(readSettings_()) });
  if (body.action === 'siteData') {
    // Everything the website reads from the Sheet, in one call: payment details, kit prices and shop settings.
    addSiteSettings_(body.settings);
    const s = readSettings_();
    return json_({ ok: true, payments: paymentInfo_(s), prices: readPrices_(body.kits), settings: siteSettings_(s) });
  }

  if (Object.prototype.hasOwnProperty.call(ADMIN_ACTIONS_, body.action)) return handleAdmin_(body);

  const problem = checkOrder_(body.order);
  if (problem) return json_({ ok: false, error: problem });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  let saved;
  try {
    saved = saveOrder_(body.order);
  } catch (err) {
    console.error('saveOrder_ failed', err);
    return json_({ ok: false, error: 'save_failed' });
  } finally {
    lock.releaseLock();
  }

  if (!saved.duplicate) notifyNewOrder_(saved.row);
  return json_({ ok: true, orderId: saved.row.id, duplicate: saved.duplicate });
}

function doGet() {
  return json_({ ok: true, service: 'KitBaaz orders' });
}

/* ------------------------------------------------------------------ */
/* Payment claims (customer says "I paid, here is the TrxID")         */
/* The status is never changed here: Shakil confirms in his app.      */
/* ------------------------------------------------------------------ */

function handlePaymentClaim_(p) {
  if (!p || !/^KB-[A-Z0-9-]{4,20}$/.test(String(p.orderId || ''))) return json_({ ok: false, error: 'bad_order_id' });
  // Loose checks here; savePaymentClaim_ applies the rules for the order's payment method.
  if (!/^[A-Z0-9][A-Z0-9/-]{3,29}$/.test(String(p.trxId || ''))) return json_({ ok: false, error: 'bad_trx_id' });
  const from = str_(p.paidFrom);
  if (from.length < 3 || from.length > 80 || /^[=+\-@]/.test(from)) return json_({ ok: false, error: 'bad_phone' });
  p = { orderId: p.orderId, trxId: String(p.trxId), paidFrom: from };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  let result;
  try {
    result = savePaymentClaim_(p);
  } catch (err) {
    console.error('savePaymentClaim_ failed', err);
    return json_({ ok: false, error: 'save_failed' });
  } finally {
    lock.releaseLock();
  }
  if (result.error) return json_({ ok: false, error: result.error });
  if (!result.repeat) notifyPaymentClaim_(result.row);
  return json_({ ok: true, repeat: result.repeat });
}

function savePaymentClaim_(p) {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return { error: 'not_found' };
  const ids = sheet.getRange(2, cols.id, last - 1, 1).getValues();
  const index = ids.findIndex(([id]) => id === p.orderId);
  if (index < 0) return { error: 'not_found' };
  const rowNum = index + 2;

  const values = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0];
  const get = (key) => values[cols[key] - 1];
  if (get('status') === 'Cancelled') return { error: 'cancelled' };
  const claimProblem = checkClaimFor_(String(get('payment')), p);
  if (claimProblem) return { error: claimProblem };

  const previous = String(get('trxId') || '');
  const repeat = previous === p.trxId && String(get('paidFrom')) === p.paidFrom;
  if (!repeat) {
    format_(sheet.getRange(rowNum, cols.paidFrom), '@');
    sheet.getRange(rowNum, cols.trxId).setValue(p.trxId);
    sheet.getRange(rowNum, cols.paidFrom).setValue(p.paidFrom);
    sheet.getRange(rowNum, cols.claimedAt).setValue(new Date());
    if (previous) {
      const notes = String(get('notes') || '');
      sheet.getRange(rowNum, cols.notes).setValue(`${notes ? notes + ' | ' : ''}আগের TrxID: ${previous}`);
    }
  }
  return {
    repeat: repeat,
    row: {
      rowNum: rowNum,
      id: p.orderId,
      customer: get('customer'),
      phone: String(get('phone')),
      advanceDue: get('advanceDue'),
      payment: get('payment'),
      status: get('status'),
      trxId: p.trxId,
      paidFrom: p.paidFrom,
      previousTrxId: previous && previous !== p.trxId ? previous : '',
    },
  };
}

// Mobile wallets: TrxID of letters and digits, paid from a mobile number
// (Rocket account numbers are the mobile number plus one digit).
// Bank and Bangla QR: any reference number, paid from "name, bank" or "app, number".
function checkClaimFor_(label, p) {
  if (label === BANK_LABEL || label === QR_LABEL) return null;
  if (!/^[A-Z0-9]{6,20}$/.test(p.trxId)) return 'bad_trx_id';
  const phone = label === PAYMENT_LABELS.rocket ? /^01[3-9]\d{8,9}$/ : /^01[3-9]\d{8}$/;
  if (!phone.test(p.paidFrom)) return 'bad_phone';
  return null;
}

function notifyPaymentClaim_(row) {
  const url = rowUrl_(row.rowNum);
  const bank = row.payment === BANK_LABEL;
  const qr = row.payment === QR_LABEL;
  // Rocket account = mobile number + 1 digit, so compare the first 11 digits.
  const otherNumber =
    !bank && !qr && row.paidFrom.slice(0, 11) !== row.phone ? ` (অর্ডারের নম্বর ${row.phone} থেকে আলাদা)` : '';
  const check = bank
    ? 'ব্যাংক অ্যাপ বা স্টেটমেন্টে টাকার পরিমাণ, নাম আর রেফারেন্স মিলিয়ে দেখুন।'
    : qr
      ? 'যে অ্যাকাউন্টে বাংলা QR-এর টাকা আসে (ব্যাংক বা মার্চেন্ট অ্যাপ), সেখানে টাকার পরিমাণ আর ট্রানজেকশন আইডি মিলিয়ে দেখুন।'
      : `${row.payment} অ্যাপে TrxID মিলিয়ে দেখুন।`;
  const text =
    `অর্ডার নম্বর: ${row.id}\n` +
    `নাম: ${row.customer}\n` +
    `মাধ্যম: ${row.payment}\n` +
    `${bank ? 'রেফারেন্স নম্বর' : 'TrxID'}: ${row.trxId}\n` +
    `${bank ? 'যার অ্যাকাউন্ট থেকে' : qr ? 'যে অ্যাপ / অ্যাকাউন্ট থেকে' : 'যে নম্বর থেকে'}: ${row.paidFrom}${otherNumber}\n` +
    `অগ্রিম হওয়ার কথা: ${tk_(row.advanceDue)}` +
    (row.previousTrxId ? `\nআগের TrxID: ${row.previousTrxId}` : '') +
    `\n\n${check} ঠিক থাকলে Status দিন "Advance received"।`;

  sendAlertEmail_(`পেমেন্ট দাবি ${row.id}: TrxID ${row.trxId}`, `গ্রাহক জানিয়েছেন তিনি অগ্রিম পাঠিয়েছেন।\n\n${text}\n\nশিটে দেখুন: ${url}`);
  sendTelegram_(`💰 পেমেন্ট দাবি (যাচাই করুন)\n\n${text}\n\nশিট: ${url}`);
  sendAgentEvent_({
    event: 'payment.claimed',
    payment: {
      orderId: row.id,
      trxId: row.trxId,
      paidFrom: row.paidFrom,
      orderPhone: row.phone,
      method: row.payment,
      advanceDue: row.advanceDue,
      status: row.status,
      previousTrxId: row.previousTrxId,
    },
    note: 'Not verified. A person must check the TrxID in the payment app before changing the status.',
    sheetUrl: url,
  });
}

function checkOrder_(o) {
  if (!o || typeof o !== 'object') return 'missing_order';
  if (!str_(o.name)) return 'missing_name';
  if (!/^01[3-9]\d{8}$/.test(String(o.phone || ''))) return 'bad_phone';
  if (!str_(o.address)) return 'missing_address';
  if (!str_(o.kit)) return 'missing_kit';
  if (!isPositiveInt_(o.quantity)) return 'bad_quantity';
  if (!isPositiveInt_(o.total) || !isPositiveInt_(o.advance)) return 'bad_amount';
  if (!PAYMENT_LABELS[o.payment]) return 'bad_payment';
  return null;
}

/* ------------------------------------------------------------------ */
/* Saving orders                                                      */
/* ------------------------------------------------------------------ */

function saveOrder_(o) {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const now = new Date();
  const kit = o.kitNameBn ? `${o.kitNameBn} (${o.kit})` : String(o.kit);

  const dup = findDuplicate_(sheet, cols, o.phone, kit, Number(o.quantity), now);
  if (dup) return { duplicate: true, row: dup };

  const district = str_(o.district);
  const row = {
    id: nextOrderId_(now),
    date: now,
    customer: safeText_(o.name),
    phone: String(o.phone),
    address: safeText_(district ? `${str_(o.address)}, ${district}` : o.address),
    kit: kit,
    quantity: Number(o.quantity),
    price: Number(o.total),
    advancePaid: '',
    status: 'Pre-order',
    deliveryDate: '',
    notes: str_(o.note) ? `গ্রাহক: ${str_(o.note)}` : '',
    advanceDue: Number(o.advance),
    payment: PAYMENT_LABELS[o.payment],
    source: str_(o.source) || 'website',
  };
  row.balance = row.price;

  const rowNum = sheet.getLastRow() + 1;
  if (rowNum > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 500); // keeps formats and dropdowns
  writeRow_(sheet, cols, rowNum, row);
  row.rowNum = rowNum;
  refreshMessage_(sheet, cols, rowNum, readSettings_());
  row.message = sheet.getRange(rowNum, cols.message).getValue();
  return { duplicate: false, row: row };
}

function writeRow_(sheet, cols, rowNum, row) {
  const width = sheet.getLastColumn();
  const values = new Array(width).fill('');
  COLUMNS.forEach(([key]) => {
    if (key in row && key !== 'balance') values[cols[key] - 1] = row[key];
  });
  format_(sheet.getRange(rowNum, cols.phone), '@');
  sheet.getRange(rowNum, 1, 1, width).setValues([values]);
  // Balance = Price - Advance paid, as a formula so manual edits stay correct.
  sheet
    .getRange(rowNum, cols.balance)
    .setFormulaR1C1(`=IF(RC[${cols.price - cols.balance}]="","",RC[${cols.price - cols.balance}]-N(RC[${cols.advancePaid - cols.balance}]))`);
}

function findDuplicate_(sheet, cols, phone, kit, quantity, now) {
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const first = Math.max(2, last - 29);
  const rows = sheet.getRange(first, 1, last - first + 1, sheet.getLastColumn()).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const date = r[cols.date - 1];
    if (!(date instanceof Date) || now - date > DUPLICATE_WINDOW_MS) continue;
    if (String(r[cols.phone - 1]) === phone && r[cols.kit - 1] === kit && Number(r[cols.quantity - 1]) === quantity) {
      return { id: r[cols.id - 1], rowNum: first + i };
    }
  }
  return null;
}

function nextOrderId_(now) {
  const props = PropertiesService.getScriptProperties();
  const day = Utilities.formatDate(now, TZ, 'yyMMdd');
  const key = `seq_${day}`;
  const n = Number(props.getProperty(key) || 0) + 1;
  props.setProperty(key, String(n));
  return `KB-${day}-${String(n).padStart(3, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Status changes                                                     */
/* ------------------------------------------------------------------ */

function onEdit(e) {
  const sheet = e.range.getSheet();
  if (sheet.getName() !== SHEETS.orders) return;
  const cols = cols_(sheet);
  const firstCol = e.range.getColumn();
  const lastCol = firstCol + e.range.getNumColumns() - 1;
  const touches = (c) => c >= firstCol && c <= lastCol;
  const watched = ['status', 'advancePaid', 'trackingId', 'shipTracking', 'courier', 'courierId', 'eta'];
  if (!watched.some((k) => touches(cols[k]))) return;

  const settings = readSettings_();
  const start = Math.max(2, e.range.getRow());
  const end = e.range.getRow() + e.range.getNumRows() - 1;
  for (let r = start; r <= end; r++) {
    const status = sheet.getRange(r, cols.status).getValue();
    if (touches(cols.status)) {
      if (status === 'Advance received' && sheet.getRange(r, cols.advancePaid).getValue() === '') {
        sheet.getRange(r, cols.advancePaid).setValue(sheet.getRange(r, cols.advanceDue).getValue());
      }
      if (status === 'Delivered' && sheet.getRange(r, cols.deliveryDate).getValue() === '') {
        sheet.getRange(r, cols.deliveryDate).setValue(new Date());
      }
      if (sheet.getRange(r, cols.id).getValue()) statusChanged_(sheet, cols, r, status);
    }
    refreshMessage_(sheet, cols, r, settings);
  }
}

// Notes the change in Status history and, once the advance is in, makes sure
// the order has a Tracking ID.
function statusChanged_(sheet, cols, rowNum, status) {
  const history = sheet.getRange(rowNum, cols.history);
  const old = String(history.getValue() || '');
  const lastLine = old.split('\n').pop() || '';
  if (status && !lastLine.endsWith(` ${status}`)) {
    history.setValue((old ? old + '\n' : '') + `${dayText_(new Date())} ${status}`);
  }
  if (TRACKED_STATUSES.indexOf(status) >= 0 && !sheet.getRange(rowNum, cols.trackingId).getValue()) {
    sheet.getRange(rowNum, cols.trackingId).setValue(newTrackingId_(sheet, cols));
  }
}

// 8 characters without look-alikes (no 0/O, 1/I/L), shown as XXXX-XXXX.
// About 850 billion possibilities, so they cannot be guessed.
const TRACKING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newTrackingId_(sheet, cols) {
  const last = sheet.getLastRow();
  const taken = last < 2 ? [] : sheet.getRange(2, cols.trackingId, last - 1, 1).getValues().map(([v]) => String(v));
  for (;;) {
    const hex = Utilities.getUuid().replace(/-/g, '');
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += TRACKING_ALPHABET[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % TRACKING_ALPHABET.length];
    }
    const id = `${code.slice(0, 4)}-${code.slice(4)}`;
    if (taken.indexOf(id) < 0) return id;
  }
}

function normalizeTrackingId_(v) {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// dd/MM/yyyy in Dhaka time.
function dayText_(d) {
  return Utilities.formatDate(d, TZ, 'dd/MM/yyyy');
}

// "02/12/2026" -> that day at noon Dhaka time, or null.
function parseDay_(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text).trim());
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00+06:00`) : null;
}

function trackingLink_(s, trackingId) {
  const base = String(s['Website address'] || '').replace(/\/+$/, '');
  return base && trackingId ? `${base}/track/?t=${normalizeTrackingId_(trackingId)}` : '';
}

/* ------------------------------------------------------------------ */
/* Online payment (SSLCommerz). The website checks every payment with  */
/* SSLCommerz's validation API before it sends onlinePaid, so a paid   */
/* order is confirmed here without anyone checking a TrxID.            */
/* ------------------------------------------------------------------ */

// What the website needs to start a payment: the amount comes from here,
// never from the browser.
function paymentOrder_(orderId) {
  const found = findOrderRow_(orderId);
  if (!found) return { ok: false, error: 'not_found' };
  const get = found.get;
  return {
    ok: true,
    order: {
      id: String(get('id')),
      status: String(get('status')),
      advanceDue: Number(get('advanceDue')) || 0,
      advancePaid: Number(get('advancePaid')) || 0,
      price: Number(get('price')) || 0,
      customer: str_(get('customer')),
      phone: String(get('phone')),
      address: str_(get('address')),
      kit: str_(get('kit')),
      quantity: Number(get('quantity')) || 1,
      trackingId: str_(get('trackingId')) || null,
    },
  };
}

function findOrderRow_(orderId) {
  if (!/^KB-[A-Z0-9-]{4,20}$/.test(String(orderId || ''))) return null;
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const index = sheet.getRange(2, cols.id, last - 1, 1).getValues().findIndex(([id]) => id === orderId);
  if (index < 0) return null;
  const rowNum = index + 2;
  const values = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0];
  return { sheet: sheet, cols: cols, rowNum: rowNum, get: (key) => values[cols[key] - 1] };
}

// p: { orderId, tranId, valId, amount, bankTranId, cardType, risky }
function handleOnlinePaid_(p) {
  if (!p || !/^[A-Za-z0-9-]{6,30}$/.test(String(p.tranId || '')) || !(Number(p.amount) > 0)) {
    return json_({ ok: false, error: 'bad_payment' });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  let result;
  try {
    result = saveOnlinePayment_(p);
  } catch (err) {
    console.error('saveOnlinePayment_ failed', err);
    return json_({ ok: false, error: 'save_failed' });
  } finally {
    lock.releaseLock();
  }
  if (result.error) return json_({ ok: false, error: result.error });
  if (!result.repeat) notifyOnlinePayment_(result);
  return json_({ ok: true, repeat: result.repeat, confirmed: result.confirmed, trackingId: result.trackingId });
}

function saveOnlinePayment_(p) {
  const found = findOrderRow_(p.orderId);
  if (!found) return { error: 'not_found' };
  const { sheet, cols, rowNum, get } = found;
  const tranId = String(p.tranId);
  // SSLCommerz tells both the customer's browser and the IPN: the second one is a repeat.
  if (String(get('trxId')) === tranId) {
    return { repeat: true, confirmed: get('status') !== 'Pre-order', trackingId: str_(get('trackingId')) || null };
  }

  const amount = Math.round(Number(p.amount));
  const status = String(get('status'));
  const due = Number(get('advanceDue')) || 0;
  const notes = String(get('notes') || '');
  const extra = [`SSLCommerz val_id ${str_(p.valId)}`, p.bankTranId ? `bank ${str_(p.bankTranId)}` : ''].filter(Boolean).join(', ');

  format_(sheet.getRange(rowNum, cols.trxId), '@').setValue(tranId);
  format_(sheet.getRange(rowNum, cols.paidFrom), '@').setValue(`Online: ${str_(p.cardType) || 'SSLCommerz'}`.slice(0, 80));
  sheet.getRange(rowNum, cols.claimedAt).setValue(new Date());

  // Confirm only a normal payment for an order still waiting for its advance.
  // Anything else is saved and flagged for Shakil.
  let problem = '';
  if (status === 'Cancelled') problem = 'অর্ডারটি বাতিল ছিল: টাকা ফেরত দিতে হবে';
  else if (status !== 'Pre-order') problem = `স্ট্যাটাস আগেই ${status} ছিল: দুবার পেমেন্ট হয়েছে কিনা দেখুন`;
  else if (p.risky) problem = 'SSLCommerz এটিকে ঝুঁকিপূর্ণ বলেছে: SSLCommerz প্যানেলে দেখে তবে নিশ্চিত করুন';
  else if (amount < due) problem = `অগ্রিম ${tk_(due)} হওয়ার কথা, এসেছে ${tk_(amount)}`;

  sheet.getRange(rowNum, cols.notes).setValue(
    `${notes ? notes + ' | ' : ''}অনলাইন পেমেন্ট ${tk_(amount)} (${extra})${problem ? ' | যাচাই করুন: ' + problem : ''}`,
  );

  let confirmed = false;
  if (!problem) {
    sheet.getRange(rowNum, cols.advancePaid).setValue(amount);
    sheet.getRange(rowNum, cols.status).setValue('Advance received');
    statusChanged_(sheet, cols, rowNum, 'Advance received');
    confirmed = true;
  }
  refreshMessage_(sheet, cols, rowNum, readSettings_());
  const trackingId = str_(sheet.getRange(rowNum, cols.trackingId).getValue()) || null;
  return {
    repeat: false,
    confirmed: confirmed,
    problem: problem,
    trackingId: trackingId,
    rowNum: rowNum,
    id: p.orderId,
    customer: str_(get('customer')),
    phone: String(get('phone')),
    amount: amount,
    tranId: tranId,
    cardType: str_(p.cardType),
    message: sheet.getRange(rowNum, cols.message).getValue(),
  };
}

function notifyOnlinePayment_(r) {
  const url = rowUrl_(r.rowNum);
  const wa = r.message ? waLink_(r.phone, r.message) : '';
  const text =
    `অর্ডার নম্বর: ${r.id}\n` +
    `নাম: ${r.customer}\n` +
    `পেমেন্ট: ${tk_(r.amount)} (${r.cardType || 'SSLCommerz'})\n` +
    `SSLCommerz tran_id: ${r.tranId}` +
    (r.confirmed ? `\nট্র্যাকিং আইডি: ${r.trackingId}` : `\n\nযাচাই করুন: ${r.problem}`);
  const head = r.confirmed ? 'অনলাইন পেমেন্ট পাওয়া গেছে, অর্ডার নিশ্চিত' : 'অনলাইন পেমেন্ট এসেছে, যাচাই দরকার';
  sendAlertEmail_(
    `${r.confirmed ? '✅' : '⚠️'} ${head}: ${r.id}`,
    `${head}।\n\n${text}\n\n` +
      (r.confirmed ? `গ্রাহককে পাঠানোর মেসেজ (খসড়া):\n----------\n${r.message}\n----------\n\nWhatsApp-এ পাঠাতে: ${wa}\n\n` : '') +
      `শিটে দেখুন: ${url}`,
  );
  sendTelegram_(`${r.confirmed ? '✅' : '⚠️'} ${head}\n\n${text}\n\nশিট: ${url}`);
  sendAgentEvent_({
    event: r.confirmed ? 'payment.confirmed' : 'payment.needs_check',
    payment: { orderId: r.id, amount: r.amount, method: r.cardType, tranId: r.tranId, trackingId: r.trackingId, problem: r.problem || null },
    note: r.confirmed ? 'Verified with SSLCommerz. Status set to Advance received.' : 'Paid online but not confirmed: a person must check.',
    customerMessageDraft: r.confirmed ? r.message : null,
    whatsappLink: r.confirmed ? wa : null,
    sheetUrl: url,
  });
}

/* ------------------------------------------------------------------ */
/* Admin page (/admin on the website). The website checks who is       */
/* signed in; here the website secret has already been checked.        */
/* ------------------------------------------------------------------ */

const ADMIN_ACTIONS_ = {
  adminOrders: { run: () => adminOrders_() },
  adminOrder: { run: (body) => adminOrder_(body.orderId) },
  adminUpdate: { run: (body) => adminUpdate_(body), writes: true },
  adminBook: { run: (body) => adminBook_(body), writes: true },
  adminPrices: { run: (body) => adminPrices_(body.kits) },
  adminSavePrices: { run: (body) => adminSavePrices_(body.changes), writes: true },
  adminSettings: { run: () => adminSettings_() },
  adminSaveSettings: { run: (body) => adminSaveSettings_(body), writes: true },
};

function handleAdmin_(body) {
  const action = ADMIN_ACTIONS_[body.action];
  const lock = action.writes ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(15000)) return json_({ ok: false, error: 'busy' });
  try {
    const reply = action.run(body);
    if (lock) SpreadsheetApp.flush(); // saved before the next change may start
    return json_(reply);
  } catch (err) {
    console.error(`${body.action} failed`, err);
    return json_({ ok: false, error: 'failed' });
  } finally {
    if (lock) lock.releaseLock();
  }
}

// Every order, newest first, with only what the lists show.
function adminOrders_() {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const now = new Date();
  const orders = [];
  rows.forEach((values) => {
    const get = (key) => values[cols[key] - 1];
    if (!str_(get('id'))) return;
    const waiting = waitingFor_(get, now);
    orders.push({
      id: str_(get('id')),
      date: isDate_(get('date')) ? get('date').toISOString() : null,
      customer: str_(get('customer')),
      phone: phone_(get('phone')) || str_(get('phone')),
      kit: str_(get('kit')),
      quantity: Number(get('quantity')) || 1,
      price: Number(get('price')) || 0,
      advanceDue: Number(get('advanceDue')) || 0,
      advancePaid: Number(get('advancePaid')) || 0,
      payment: str_(get('payment')),
      trxId: str_(get('trxId')),
      trackingId: str_(get('trackingId')),
      status: str_(get('status')),
      source: str_(get('source')),
      days: waiting.days,
      tasks: waiting.tasks,
    });
  });
  return { ok: true, orders: orders.reverse() };
}

// What the admin page can change on an order. Returns the cleaned value to put
// in the cell, or undefined if the typed value is not allowed.
const adminText_ = (max) => (v) => (str_(v).length <= max ? safeText_(v) : undefined);
const adminNeeded_ = (max) => (v) => (str_(v) ? adminText_(max)(v) : undefined);
const adminWhole_ = (min) => (v) => (/^\d{1,8}$/.test(str_(v)) && Number(v) >= min ? Number(v) : undefined);
const ADMIN_FIELDS_ = {
  customer: adminNeeded_(80),
  phone: (v) => phone_(v) || undefined,
  address: adminNeeded_(400),
  quantity: adminWhole_(1),
  price: adminWhole_(1),
  advanceDue: adminWhole_(0),
  advancePaid: (v) => (str_(v) === '' ? '' : adminWhole_(0)(v)),
  notes: adminText_(2000),
  supplierOrder: adminText_(60),
  shipTracking: adminText_(60),
  courier: (v) => (str_(v) === '' || COURIERS.indexOf(v) >= 0 ? str_(v) : undefined),
  courierId: adminText_(60),
  eta: (v) => {
    if (str_(v) === '') return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str_(v));
    const day = m ? parseDay_(`${m[3]}/${m[2]}/${m[1]}`) : null;
    return day && !isNaN(day.getTime()) ? day : undefined;
  },
  status: (v) => (STATUSES.indexOf(v) >= 0 ? v : undefined),
};
// Kept as typed, so Sheets does not turn them into numbers and drop zeros.
const ADMIN_TEXT_CELLS_ = ['phone', 'supplierOrder', 'shipTracking', 'courierId'];

// The editable values the way the admin form shows them (all strings).
function adminValues_(get) {
  const out = {};
  Object.keys(ADMIN_FIELDS_).forEach((key) => {
    const v = get(key);
    if (key === 'phone') out[key] = phone_(v) || str_(v);
    else if (key === 'eta') out[key] = isDate_(v) ? dayText_(v).split('/').reverse().join('-') : '';
    else out[key] = str_(v);
  });
  return out;
}

// Changes when anything the admin acts on changes. The page sends back the one
// it was showing, so an old page (or a second tap) cannot overwrite newer
// changes from the Sheet, a payment or the automatic updates.
function adminRev_(get) {
  return hash_(JSON.stringify([adminValues_(get), str_(get('trxId')), str_(get('paidFrom'))]));
}

function hash_(text) {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + text.charCodeAt(i)) >>> 0;
  }
  return `${h1.toString(16)}-${h2.toString(16)}`;
}

function adminOrder_(orderId) {
  const found = findOrderRow_(orderId);
  if (!found) return { ok: false, error: 'not_found' };
  const get = found.get;
  const waiting = waitingFor_(get, new Date());
  const price = Number(get('price')) || 0;
  const message = str_(get('message'));
  return {
    ok: true,
    order: {
      id: str_(get('id')),
      rev: adminRev_(get),
      values: adminValues_(get),
      date: isDate_(get('date')) ? get('date').toISOString() : null,
      deliveredAt: isDate_(get('deliveryDate')) ? get('deliveryDate').toISOString() : null,
      kit: str_(get('kit')),
      balance: Math.max(0, price - (Number(get('advancePaid')) || 0)), // what the courier collects
      payment: str_(get('payment')),
      trxId: str_(get('trxId')),
      paidFrom: str_(get('paidFrom')),
      claimedAt: isDate_(get('claimedAt')) ? get('claimedAt').toISOString() : null,
      trackingId: str_(get('trackingId')),
      source: str_(get('source')),
      history: String(get('history') || '').split('\n').filter(Boolean),
      message: message,
      whatsapp: message ? waLink_(get('phone'), message) : null,
      defaultCourier: str_(get('courier')) || str_(readSettings_()['Default courier']),
      rowUrl: rowUrl_(found.rowNum),
      days: waiting.days,
      tasks: waiting.tasks,
    },
  };
}

// body: { orderId, rev, changes: { field: typed value } }
function adminUpdate_(body) {
  const found = findOrderRow_(body.orderId);
  if (!found) return { ok: false, error: 'not_found' };
  const { sheet, cols, rowNum, get } = found;
  if (body.rev !== adminRev_(get)) return { ok: false, error: 'changed' };

  const now = adminValues_(get);
  const typed = body.changes || {};
  const write = {};
  const bad = [];
  Object.keys(ADMIN_FIELDS_).forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(typed, key) || str_(typed[key]) === now[key]) return;
    const value = ADMIN_FIELDS_[key](typed[key]);
    if (value === undefined) bad.push(key);
    else write[key] = value;
  });
  const after = (key) => Number(key in write ? write[key] : get(key)) || 0;
  if (!bad.length && 'advanceDue' in write && after('advanceDue') > after('price')) bad.push('advanceDue');
  if (!bad.length && 'advancePaid' in write && after('advancePaid') > after('price')) bad.push('advancePaid');
  if (bad.length) return { ok: false, error: 'invalid', fields: bad };

  Object.keys(write).forEach((key) => {
    if (key === 'status') return;
    const cell = sheet.getRange(rowNum, cols[key]);
    if (ADMIN_TEXT_CELLS_.indexOf(key) >= 0) format_(cell, '@');
    cell.setValue(write[key]);
  });
  // Last, so the new message draft has the other changes in it.
  if (write.status) setStatusByScript_(sheet, cols, rowNum, write.status, readSettings_());
  else if (Object.keys(write).length) refreshMessage_(sheet, cols, rowNum, readSettings_());
  return { ok: true, changed: Object.keys(write) };
}

// body: { orderId, rev, courier }. Creates a real parcel with the courier.
function adminBook_(body) {
  const found = findOrderRow_(body.orderId);
  if (!found) return { ok: false, error: 'not_found' };
  if (body.rev !== adminRev_(found.get)) return { ok: false, error: 'changed' };
  if (COURIERS.indexOf(body.courier) < 0) return { ok: false, error: 'invalid', fields: ['courier'] };
  const plan = planBooking_([found.rowNum], body.courier);
  if (!plan.ready.length) return { ok: false, error: 'not_ready', detail: plan.skipped[0] || '' };
  const result = bookParcel_(found.sheet, found.cols, readSettings_(), plan.ready[0]);
  if (!result.id) return { ok: false, error: 'courier_refused', detail: str_(result.error) };
  return { ok: true, courierId: String(result.id) };
}

/* ---- Admin page: prices ---- */

// { CODE: what is typed in the Prices tab }, as text. Adds rows for new kits.
function adminPrices_(kits) {
  readPrices_(kits);
  const prices = {};
  priceRows_().forEach((r) => (prices[r.code] = r.text));
  return { ok: true, prices: prices };
}

function priceRows_() {
  const sheet = pricesSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet
    .getRange(2, 1, last - 1, 3)
    .getValues()
    .map(([code, , price], i) => {
      const n = parsePrice_(price);
      return { rowNum: i + 2, code: str_(code).toUpperCase(), text: n ? String(n) : str_(price) };
    })
    .filter((r) => r.code);
}

// changes: [{ code, from, to }]. from = the price the page was showing, to = a
// whole number, or '' for "price coming soon". All are saved, or none.
function adminSavePrices_(changes) {
  if (!Array.isArray(changes)) return { ok: false, error: 'invalid', fields: [] };
  const rows = {};
  priceRows_().forEach((r) => (rows[r.code] = r)); // a code listed twice: the last one counts, as on the website
  const bad = changes.filter((c) => c.to !== '' && !/^[1-9]\d{0,6}$/.test(String(c.to))).map((c) => c.code);
  if (bad.length) return { ok: false, error: 'invalid', fields: bad };
  const moved = changes.filter((c) => !rows[c.code] || rows[c.code].text !== str_(c.from)).map((c) => c.code);
  if (moved.length) return { ok: false, error: 'changed', fields: moved };
  const sheet = pricesSheet_();
  changes.forEach((c) => {
    const cell = sheet.getRange(rows[c.code].rowNum, 3);
    if (c.to === '') cell.clearContent();
    else cell.setValue(Number(c.to));
  });
  return { ok: true, changed: changes.length };
}

/* ---- Admin page: settings ---- */

const optional_ = (check) => (v) => (str_(v) === '' ? '' : check(str_(v)));
const pattern_ = (re) => (v) => (re.test(v) ? v : undefined);
const between_ = (min, max) => (v) => (/^\d{1,3}$/.test(str_(v)) && Number(v) >= min && Number(v) <= max ? str_(v) : undefined);
const EMAIL_ = /^[^\s@,;<>"'=]+@[^\s@,;<>"']+\.[A-Za-z]{2,}$/;

// key: [name in the Settings tab, check]. A check returns the value to save, or
// undefined if it is not allowed.
const ADMIN_SETTINGS_ = {
  preorderOpen: ['Pre-orders open', pattern_(/^(Yes|No)$/)],
  advancePercent: ['Advance percent', between_(10, 90)],
  daysMin: ['Delivery days min', between_(1, 120)],
  daysMax: ['Delivery days max', between_(1, 120)],
  whatsapp: ['WhatsApp number', optional_((v) => phone_(v) || undefined)],
  phone: ['Phone number', optional_((v) => phone_(v) || pattern_(/^0\d{7,11}$/)(v))],
  messenger: ['Messenger username', optional_(pattern_(/^[A-Za-z0-9.]{3,50}$/))],
  facebook: ['Facebook page', optional_(pattern_(/^https:\/\/([a-z]+\.)?(facebook|fb)\.com\/[^\s"'<>]{1,150}$/i))],
  email: ['Contact email', optional_(pattern_(EMAIL_))],
  bkash: ['bKash number', optional_((v) => phone_(v) || undefined)],
  nagad: ['Nagad number', optional_((v) => phone_(v) || undefined)],
  rocket: ['Rocket number', optional_(pattern_(/^01[3-9]\d{8,9}$/))],
  bankName: ['Bank name', adminText_(100)],
  accountName: ['Bank account name', adminText_(100)],
  accountNumber: ['Bank account number', optional_(pattern_(/^\d[\d -]{4,28}\d$/))],
  branch: ['Bank branch', adminText_(100)],
  routing: ['Bank routing number', optional_(pattern_(/^\d{9}$/))],
  cardNumber: ['Bank card number', optional_(pattern_(/^\d[\d ]{10,21}\d$/))],
  qr: [
    QR_SETTING,
    optional_((v) => {
      const qr = parseQr_(v);
      const taka = qr && (!qr.fields['53'] || qr.fields['53'] === '050');
      return qr && qr.crcOk && qr.fields['58'] === 'BD' && taka ? v : undefined;
    }),
  ],
  alertEmail: [
    'Alert email',
    (v) => {
      const list = str_(v).split(',').map((e) => e.trim()).filter(Boolean);
      return list.length >= 1 && list.length <= 5 && list.every((e) => EMAIL_.test(e)) ? list.join(', ') : undefined;
    },
  ],
  defaultCourier: ['Default courier', (v) => (COURIERS.indexOf(v) >= 0 ? v : undefined)],
  parcelWeight: ['Parcel weight (kg)', (v) => (/^\d{1,2}(\.\d{1,2})?$/.test(str_(v)) && Number(v) > 0 ? str_(v) : undefined)],
};
// Where customers' money goes, and who is told about it: every change is emailed.
const WATCHED_SETTINGS_ = [
  'bkash', 'nagad', 'rocket', 'bankName', 'accountName', 'accountNumber', 'branch', 'routing', 'cardNumber', 'qr', 'alertEmail',
];

function adminSettingValues_() {
  const s = readSettings_();
  const out = {};
  Object.keys(ADMIN_SETTINGS_).forEach((key) => {
    const v = str_(s[ADMIN_SETTINGS_[key][0]]);
    if (key === 'preorderOpen') out[key] = isOpen_(v) ? 'Yes' : 'No';
    else if (key === 'qr') out[key] = v.replace(/[\r\n\t]/g, '');
    else if (['whatsapp', 'phone', 'bkash', 'nagad'].indexOf(key) >= 0) out[key] = phone_(v) || v;
    else out[key] = v;
  });
  return out;
}

function adminSettings_() {
  const values = adminSettingValues_();
  return { ok: true, values: values, rev: hash_(JSON.stringify(values)) };
}

// body: { rev, changes: { key: typed value }, by: who is signed in }
function adminSaveSettings_(body) {
  const now = adminSettingValues_();
  if (body.rev !== hash_(JSON.stringify(now))) return { ok: false, error: 'changed' };
  const typed = body.changes || {};
  const write = {};
  const bad = [];
  Object.keys(ADMIN_SETTINGS_).forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(typed, key) || str_(typed[key]) === now[key]) return;
    const value = ADMIN_SETTINGS_[key][1](typed[key]);
    if (value === undefined) bad.push(key);
    else if (str_(value) !== now[key]) write[key] = value;
  });
  const after = (key) => Number(key in write ? write[key] : now[key]);
  if (!bad.length && ('daysMin' in write || 'daysMax' in write) && after('daysMin') > after('daysMax')) bad.push('daysMax');
  if (bad.length) return { ok: false, error: 'invalid', fields: bad };

  Object.keys(write).forEach((key) => writeSetting_(ADMIN_SETTINGS_[key][0], write[key]));
  const watched = Object.keys(write).filter((key) => WATCHED_SETTINGS_.indexOf(key) >= 0);
  if (watched.length) {
    try {
      notifySettings_(watched, now, write, str_(body.by));
    } catch (err) {
      console.error('Settings alert failed', err); // the change itself is saved, so still answer ok
    }
  }
  return { ok: true, changed: Object.keys(write) };
}

// Text, so numbers keep their leading 0. Adds the row if it is missing.
function writeSetting_(name, value, help) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.settings);
  if (!sheet) throw new Error('Settings tab not found. Run KitBaaz > Set up sheet first.');
  const names = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), 1).getValues().map(([k]) => str_(k));
  const found = names.lastIndexOf(name); // listed twice: the last one counts, as in readSettings_
  const rowNum = found > 0 ? found + 1 : sheet.getLastRow() + 1;
  if (found <= 0) sheet.getRange(rowNum, 1, 1, 3).setValues([[name, '', help || '']]);
  format_(sheet.getRange(rowNum, 2), '@').setValue(value);
}

// Goes to the old and the new Alert email and to the owner of the Sheet, so
// nobody can change where the money goes and hide the email about it.
function notifySettings_(keys, before, after, by) {
  const lines = keys.map((key) => `• ${ADMIN_SETTINGS_[key][0]}: ${before[key] || '(খালি)'} → ${str_(after[key]) || '(খালি)'}`);
  const brand = readSettings_()['Business name'] || 'KitBaaz';
  const subject = `⚠️ ${brand}: পেমেন্ট বা অ্যালার্টের তথ্য বদলানো হয়েছে`;
  const body =
    `অ্যাডমিন পাতা থেকে এই তথ্যগুলো বদলানো হয়েছে${by ? ` (${by})` : ''}:\n\n${lines.join('\n')}\n\n` +
    'আপনি নিজে বদলে থাকলে কিছু করতে হবে না। না বদলে থাকলে এখনই অ্যাডমিন পাতায় ঢুকে তথ্য ঠিক করুন, আর Google ও অ্যাডমিন পাসওয়ার্ড বদলান।';
  const to = [before.alertEmail, str_(after.alertEmail), Session.getEffectiveUser().getEmail()]
    .join(',').split(',').map((e) => e.trim()).filter((e, i, all) => e && all.indexOf(e) === i);
  to.forEach((address) => {
    try {
      MailApp.sendEmail({ to: address, subject: subject, body: body });
    } catch (err) {
      console.error('Settings email failed', err);
    }
  });
  sendTelegram_(`${subject}\n\n${body}`);
}

/* ------------------------------------------------------------------ */
/* Tracking page (the website asks with a Tracking ID)                */
/* Only what the customer needs: no name, phone or address.           */
/* ------------------------------------------------------------------ */

function trackOrder_(rawId) {
  const wanted = normalizeTrackingId_(rawId);
  if (wanted.length !== 8) return { ok: false, error: 'not_found' };
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const last = sheet.getLastRow();
  if (last < 2) return { ok: false, error: 'not_found' };
  const ids = sheet.getRange(2, cols.trackingId, last - 1, 1).getValues();
  const index = ids.findIndex(([v]) => normalizeTrackingId_(v) === wanted);
  if (index < 0) return { ok: false, error: 'not_found' };
  const values = sheet.getRange(index + 2, 1, 1, sheet.getLastColumn()).getValues()[0];
  const get = (key) => values[cols[key] - 1];

  const history = String(get('history') || '')
    .split('\n')
    .map((line) => {
      const day = parseDay_(line.slice(0, 10));
      return day ? { status: line.slice(11).trim(), date: day.toISOString() } : null;
    })
    .filter(Boolean);

  const status = String(get('status'));
  const price = Number(get('price')) || 0;
  const paid = Number(get('advancePaid')) || 0;
  const delivered = isDate_(get('deliveryDate')) ? get('deliveryDate') : null;
  const courier = str_(get('courier'));

  return {
    ok: true,
    order: {
      orderId: String(get('id')),
      trackingId: String(get('trackingId')),
      kit: String(get('kit')),
      quantity: Number(get('quantity')) || 1,
      status: status,
      history: history,
      price: price,
      advancePaid: paid,
      balance: Math.max(0, price - paid),
      eta: status === 'Cancelled' || delivered ? null : estimate_(get, history, readSettings_()),
      deliveredAt: delivered ? delivered.toISOString() : null,
      shipTracking: str_(get('shipTracking')) || null,
      courier: COURIERS.indexOf(courier) >= 0 ? courier : null,
      courierId: str_(get('courierId')) || null,
    },
  };
}

// Estimated delivery: the date Shakil typed, or the advance date + Delivery days.
// { from, to, typed } as ISO dates. null once the window is over (the page then
// says "we will let you know").
function estimate_(get, history, s) {
  const typed = get('eta');
  if (isDate_(typed)) return { from: typed.toISOString(), to: typed.toISOString(), typed: true };
  const advance = history.find((h) => h.status === 'Advance received');
  const start = advance ? new Date(advance.date) : isDate_(get('date')) ? get('date') : null;
  if (!start) return null;
  const day = 24 * 60 * 60 * 1000;
  const from = new Date(start.getTime() + (Number(s['Delivery days min']) || 10) * day);
  const to = new Date(start.getTime() + (Number(s['Delivery days max']) || 14) * day);
  if (to.getTime() < Date.now() - day) return null;
  return { from: from.toISOString(), to: to.toISOString(), typed: false };
}

function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

// Rewrites the message draft and WhatsApp link for the row's current status.
function refreshMessage_(sheet, cols, rowNum, settings) {
  const values = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn()).getValues()[0];
  const o = {};
  COLUMNS.forEach(([key]) => (o[key] = values[cols[key] - 1]));
  if (!o.id) return;
  const text = buildMessage_(o, settings);
  sheet.getRange(rowNum, cols.message).setValue(text);
  const link = text ? waLink_(o.phone, text) : null;
  const cell = sheet.getRange(rowNum, cols.whatsapp);
  if (link) {
    cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText('WhatsApp-এ পাঠান').setLinkUrl(link).build());
  } else {
    cell.clearContent();
  }
}

/* ------------------------------------------------------------------ */
/* Customer messages (Bangla). Edit wording here.                     */
/* ------------------------------------------------------------------ */

function buildMessage_(o, s) {
  const name = str_(o.customer);
  const brand = s['Business name'] || 'KitBaaz';
  const sign = `\n\n— ${brand}`;
  const hi = `আসসালামু আলাইকুম ${name},\n`;
  const days = `${bn_(s['Delivery days min'] || 10)}–${bn_(s['Delivery days max'] || 14)}`;
  const id = o.id;
  const paid = Number(o.advancePaid) || 0;
  const balance = Math.max(0, (Number(o.price) || 0) - paid);
  // This order's own percent: the setting may have changed since it was placed.
  const percent = Number(o.price) > 0 ? Math.round((100 * Number(o.advanceDue)) / Number(o.price)) : s['Advance percent'] || 50;
  // Tracking ID and link, on every message once the advance is in.
  const link = trackingLink_(s, o.trackingId);
  const track = o.trackingId
    ? `\n\nট্র্যাকিং আইডি: ${o.trackingId}` + (link ? `\nঅর্ডার কোথায় আছে দেখুন: ${link}` : '')
    : '';
  const courier = o.courier && o.courierId ? `\nকুরিয়ার: ${o.courier}, ট্র্যাকিং নম্বর ${o.courierId}` : '';

  switch (o.status) {
    case 'Pre-order':
      return (
        hi +
        `${brand}-এ প্রি-অর্ডারের জন্য ধন্যবাদ!\n\n` +
        `অর্ডার নম্বর: ${id}\n` +
        `কিট: ${o.kit} × ${bn_(o.quantity)}টি\n` +
        `মোট দাম: ${tk_(o.price)}\n` +
        `অগ্রিম (${bn_(percent)}%): ${tk_(o.advanceDue)}\n\n` +
        paymentLine_(o, s) +
        `\nঅগ্রিম পাওয়ার পর ${days} দিনের মধ্যে কিট আপনার ঠিকানায় পৌঁছাবে।` +
        sign
      );
    case 'Advance received':
      return (
        hi +
        `আপনার অগ্রিম ${tk_(paid || o.advanceDue)} পেয়েছি। অর্ডার ${id} নিশ্চিত হয়েছে।\n` +
        `${days} দিনের মধ্যে কিট পৌঁছে যাবে। প্রতিটি ধাপে আপনাকে জানাব।` +
        track +
        sign
      );
    case 'Ordered from supplier':
      return hi + `অর্ডার ${id}: আপনার কিটটি সরবরাহকারীর কাছে অর্ডার করা হয়েছে। পরের আপডেট শীঘ্রই জানাব।` + track + sign;
    case 'In transit':
      return hi + `অর্ডার ${id}: আপনার কিটটি বাংলাদেশের পথে রওনা হয়েছে।` + track + sign;
    case 'Customs':
      return hi + `অর্ডার ${id}: আপনার কিটটি এখন কাস্টমসে আছে। ছাড় পেলেই ডেলিভারির ব্যবস্থা করা হবে।` + track + sign;
    case 'Out for delivery':
      return (
        hi +
        `অর্ডার ${id}: আপনার কিটটি কুরিয়ারে পাঠানো হয়েছে, শীঘ্রই আপনার ঠিকানায় পৌঁছাবে।` +
        courier +
        (balance > 0 ? `\nবাকি টাকা ${tk_(balance)} ডেলিভারির সময় কুরিয়ারকে দেবেন।` : '') +
        track +
        sign
      );
    case 'Delivered':
      return hi + `অর্ডার ${id}: আপনার কিটটি পৌঁছে গেছে। ${brand}-এর সাথে থাকার জন্য ধন্যবাদ! কোনো প্রশ্ন থাকলে জানাবেন।` + sign;
    case 'Review asked':
      return (
        hi +
        `কিটটি কেমন লাগছে? আপনার একটি ছোট্ট রিভিউ আমাদের অনেক সাহায্য করবে।` +
        (s['Facebook page'] ? `\nরিভিউ দিতে পারেন এখানে: ${s['Facebook page']}` : '') +
        sign
      );
    case 'Cancelled':
      return hi + `অর্ডার ${id} বাতিল করা হয়েছে। কোনো প্রশ্ন থাকলে আমাদের জানাবেন।` + sign;
    default:
      return '';
  }
}

/* ------------------------------------------------------------------ */
/* Kit prices (Prices tab)                                            */
/* ------------------------------------------------------------------ */

function pricesSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEETS.prices);
  if (!sheet) {
    sheet = ss.insertSheet(SHEETS.prices);
    formatPricesSheet_(sheet);
  }
  return sheet;
}

function formatPricesSheet_(sheet) {
  sheet.getRange(1, 1, 1, PRICE_HEADERS.length).setValues([PRICE_HEADERS]).setFontWeight('bold').setBackground('#e6f4f3');
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 80).setColumnWidth(2, 380).setColumnWidth(3, 110).setColumnWidth(4, 260);
  const rows = Math.max(1, sheet.getMaxRows() - 1);
  format_(sheet.getRange(2, 1, rows, 1), '@');
  validate_(format_(sheet.getRange(2, 3, rows, 1), '#,##0'),
    SpreadsheetApp.newDataValidation()
      .requireNumberGreaterThan(0)
      .setAllowInvalid(false)
      .setHelpText('The full price in taka, e.g. 4500. Leave empty for "price coming soon".')
      .build(),
  );
}

// "4,500", "৪৫০০", "Tk 4500" -> 4500. Anything else -> null.
function parsePrice_(v) {
  if (typeof v === 'number') return v > 0 ? Math.round(v) : null;
  const en = String(v || '').replace(/[০-৯]/g, (d) => String(BN_DIGITS_.indexOf(d)));
  const digits = en.replace(/tk|৳|taka|,|\s/gi, '');
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  const n = Math.round(Number(digits));
  return n > 0 ? n : null;
}

// Returns { CODE: price } for kits with a valid price. `kits` ([{code, name}],
// sent by the website) adds a row for any kit the tab does not list yet.
function readPrices_(kits) {
  const sheet = pricesSheet_();
  const last = sheet.getLastRow();
  const rows = last >= 2 ? sheet.getRange(2, 1, last - 1, 3).getValues() : [];
  const known = {};
  rows.forEach(([code]) => (known[String(code).trim().toUpperCase()] = true));

  const missing = (Array.isArray(kits) ? kits : [])
    .filter((k) => k && /^[A-Z0-9-]{3,12}$/.test(String(k.code)) && !known[String(k.code)])
    .map((k) => [String(k.code), str_(k.name).slice(0, 120), '', '']);
  if (missing.length) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(10000)) {
      try {
        const start = sheet.getLastRow() + 1;
        format_(sheet.getRange(start, 1, missing.length, 1), '@');
        sheet.getRange(start, 1, missing.length, PRICE_HEADERS.length).setValues(missing);
      } finally {
        lock.releaseLock();
      }
    }
  }

  const prices = {};
  rows.forEach(([code, , price]) => {
    const p = parsePrice_(price);
    if (p) prices[String(code).trim().toUpperCase()] = p;
  });
  return prices;
}

// "No", "off", "closed", "না", "বন্ধ" or an unticked box close pre-orders; anything else is open.
function isOpen_(v) {
  return !/^(no|n|off|false|0|close|closed|না|বন্ধ)$/i.test(str_(v));
}

// Contact details and pre-order terms for the website, which checks them again.
// Empty cell = null: the website shows nothing. No such row = undefined, which is
// left out of the reply: the website then uses its own value.
function siteSettings_(s) {
  const val = (name, read) => (name in s ? (read ? read(s[name]) : str_(s[name])) || null : undefined);
  return {
    whatsapp: val('WhatsApp number', phone_),
    phone: val('Phone number', (v) => phone_(v) || str_(v)),
    messenger: val('Messenger username'),
    facebook: val('Facebook page'),
    email: val('Contact email'),
    preorderOpen: 'Pre-orders open' in s ? isOpen_(s['Pre-orders open']) : undefined,
    advancePercent: val('Advance percent'),
    daysMin: val('Delivery days min'),
    daysMax: val('Delivery days max'),
  };
}

// given: { setting name: the website's own value }. Adds the rows that are missing.
function addSiteSettings_(given) {
  if (!given || typeof given !== 'object') return;
  const missing = () => {
    const s = readSettings_();
    return SITE_SETTINGS.filter(([name]) => !(name in s) && name in given);
  };
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.settings) || !missing().length) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return; // the next call adds them
  try {
    missing().forEach(([name, help]) => writeSetting_(name, safeText_(given[name]).slice(0, 200), help));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

// Payment details for the website's thank-you page. Empty settings are null,
// and the page then says "we will call you with the number".
function paymentInfo_(s) {
  const val = (name) => (s[name] === '' || s[name] == null ? null : String(s[name]));
  const out = {};
  Object.keys(WALLET_SETTING).forEach((key) => (out[key] = { number: val(WALLET_SETTING[key]) }));
  out.bank = {};
  BANK_FIELDS.forEach(([key, name]) => (out.bank[key] = val(name)));
  // Line breaks from copy-paste are removed (names inside can have spaces); the website checks the rest.
  const qr = val(QR_SETTING);
  out.qr = { payload: qr ? qr.replace(/[\r\n\t]/g, '').trim() : null };
  return out;
}

function paymentLine_(o, s) {
  const label = o.payment;
  const amount = tk_(o.advanceDue);
  if (label === BANK_LABEL) {
    const lines = BANK_FIELDS.filter(([, name]) => s[name]).map(([, name, bn]) => `${bn}: ${s[name]}`);
    const details = lines.length ? lines.join('\n') : '[ব্যাংকের তথ্য লিখুন]';
    return `এই ব্যাংক অ্যাকাউন্টে ${amount} পাঠান:\n${details}\nরেফারেন্সে অর্ডার নম্বর ${o.id} লিখুন।\n`;
  }
  if (label === ONLINE_LABEL) {
    return (
      `অগ্রিম ${amount} এখনো পাওয়া যায়নি। ওয়েবসাইটের ধন্যবাদ পাতায় "পেমেন্ট করুন" বোতামে চাপ দিয়ে বিকাশ, নগদ, রকেট বা কার্ডে পে করতে পারেন। ` +
      `সমস্যা হলে এই মেসেজের উত্তরে জানান।\n`
    );
  }
  if (label === QR_LABEL) {
    return (
      `অর্ডারের পর ওয়েবসাইটে যে বাংলা QR দেখানো হয়েছে, সেটি বিকাশ, নগদ, রকেট বা যেকোনো ব্যাংক অ্যাপ দিয়ে স্ক্যান করে ${amount} পে করুন। ` +
      `QR-টি না পেলে এই মেসেজের উত্তরে জানান, আমরা পাঠিয়ে দেব।\n`
    );
  }
  const method = Object.keys(PAYMENT_LABELS).find((k) => PAYMENT_LABELS[k] === label);
  const number = s[WALLET_SETTING[method]] || '[নম্বর লিখুন]';
  return `${label} নম্বর ${number}-এ ${amount} Send Money করুন এবং রেফারেন্সে অর্ডার নম্বর ${o.id} লিখুন।\n`;
}

/* ------------------------------------------------------------------ */
/* Alerts                                                             */
/* ------------------------------------------------------------------ */

function notifyNewOrder_(row) {
  const url = rowUrl_(row.rowNum);
  const wa = row.message ? waLink_(row.phone, row.message) : '';
  const summary =
    `অর্ডার নম্বর: ${row.id}\n` +
    `নাম: ${row.customer}\n` +
    `ফোন: ${row.phone}\n` +
    `ঠিকানা: ${row.address}\n` +
    `কিট: ${row.kit} × ${bn_(row.quantity)}টি\n` +
    `মোট দাম: ${tk_(row.price)}\n` +
    `অগ্রিম: ${tk_(row.advanceDue)} (${row.payment})` +
    (row.notes ? `\nনোট: ${row.notes}` : '');

  sendAlertEmail_(
    `নতুন প্রি-অর্ডার ${row.id}: ${row.customer}, ${row.kit} × ${bn_(row.quantity)}টি`,
    `নতুন প্রি-অর্ডার এসেছে।\n\n${summary}\n\n` +
      `গ্রাহককে পাঠানোর মেসেজ (খসড়া, পাঠানোর আগে দেখে নিন):\n` +
      `----------\n${row.message}\n----------\n\n` +
      `WhatsApp-এ পাঠাতে: ${wa}\n\nশিটে দেখুন: ${url}`,
  );

  let text = `🆕 নতুন প্রি-অর্ডার\n\n${summary}\n\nশিট: ${url}`;
  if (wa && text.length + wa.length < 3900) text += `\n\nWhatsApp-এ পাঠান: ${wa}`;
  sendTelegram_(text);

  sendAgentEvent_({
    event: 'order.created',
    order: {
      id: row.id,
      date: row.date.toISOString(),
      customer: row.customer,
      phone: row.phone,
      address: row.address,
      kit: row.kit,
      quantity: row.quantity,
      price: row.price,
      advanceDue: row.advanceDue,
      paymentMethod: row.payment,
      status: row.status,
      notes: row.notes,
    },
    customerMessageDraft: row.message,
    whatsappLink: wa,
    sheetUrl: url,
  });
}

function sendAlertEmail_(subject, body) {
  const settings = readSettings_();
  const to = String(settings['Alert email'] || Session.getEffectiveUser().getEmail() || '').trim();
  if (!to) return;
  try {
    MailApp.sendEmail({ to: to, subject: subject, body: body });
  } catch (err) {
    console.error('Alert email failed', err);
  }
}

function sendTelegram_(text) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TELEGRAM_BOT_TOKEN');
  const chatId = props.getProperty('TELEGRAM_CHAT_ID');
  if (!token || !chatId) return;
  try {
    UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'post',
      payload: { chat_id: chatId, text: text, disable_web_page_preview: 'true' },
      muteHttpExceptions: true,
    });
  } catch (err) {
    console.error('Telegram alert failed', err);
  }
}

function sendAgentEvent_(payload) {
  const props = PropertiesService.getScriptProperties();
  const agentUrl = props.getProperty('AGENT_WEBHOOK_URL');
  if (!agentUrl) return;
  try {
    UrlFetchApp.fetch(agentUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-KitBaaz-Secret': props.getProperty('AGENT_WEBHOOK_SECRET') || '' },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
  } catch (err) {
    console.error('Agent webhook failed', err);
  }
}

function rowUrl_(rowNum) {
  return `${SpreadsheetApp.getActiveSpreadsheet().getUrl()}#gid=${ordersSheet_().getSheetId()}&range=A${rowNum}`;
}

/* ------------------------------------------------------------------ */
/* Menu and setup                                                     */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KitBaaz')
    .addItem('Set up sheet', 'setupSheet')
    .addItem('Send a test order', 'sendTestOrder')
    .addItem('Refresh message for selected rows', 'refreshSelectedMessages')
    .addItem('Check payment details', 'checkPaymentDetails')
    .addItem('Check prices', 'checkPrices')
    .addItem('Book courier for selected rows', 'bookCourier')
    .addSeparator()
    .addItem('Send daily summary now', 'sendDailySummaryNow')
    .addItem('Turn on daily summary email', 'turnOnDailySummary')
    .addItem('Turn off daily summary email', 'turnOffDailySummary')
    .addSeparator()
    .addItem('Check shipments and couriers now', 'runAutoUpdatesNow')
    .addItem('Turn on automatic updates', 'turnOnAutoUpdates')
    .addItem('Turn off automatic updates', 'turnOffAutoUpdates')
    .addSeparator()
    .addItem('Show website secret', 'showWebhookSecret')
    .addToUi();
}

function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);

  // Orders
  const orders = ss.getSheetByName(SHEETS.orders) || ss.insertSheet(SHEETS.orders, 0);
  if (orders.getLastRow() === 0) {
    orders.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS.map((c) => c[1])]);
  } else {
    // Sheet made by an older version of this script: add any new columns at the end.
    const headers = orders.getRange(1, 1, 1, orders.getLastColumn()).getValues()[0];
    COLUMNS.filter(([, h]) => headers.indexOf(h) < 0).forEach(([, h]) => {
      orders.getRange(1, orders.getLastColumn() + 1).setValue(h);
    });
  }
  const cols = cols_(orders);
  orders.setFrozenRows(1);
  orders.getRange(1, 1, 1, orders.getLastColumn()).setFontWeight('bold').setBackground('#e6f4f3').setWrap(true);
  COLUMNS.forEach(([key, , width]) => orders.setColumnWidth(cols[key], width));
  const rows = orders.getMaxRows() - 1;
  const col = (key) => orders.getRange(2, cols[key], rows, 1);
  format_(col('date'), 'dd/mm/yyyy hh:mm');
  format_(col('deliveryDate'), 'dd/mm/yyyy');
  format_(col('phone'), '@');
  format_(col('paidFrom'), '@');
  format_(col('trxId'), '@');
  format_(col('claimedAt'), 'dd/mm/yyyy hh:mm');
  ['trackingId', 'supplierOrder', 'shipTracking', 'courierId', 'history'].forEach((k) => format_(col(k), '@'));
  format_(col('eta'), 'dd/mm/yyyy');
  ['price', 'advancePaid', 'balance', 'advanceDue'].forEach((k) => format_(col(k), '#,##0'));
  // One line per order: long text is cut off in the cell (click it to read all of it).
  orders.getRange(2, 1, rows, orders.getLastColumn())
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP)
    .setVerticalAlignment('middle');
  if (orders.getLastRow() > 1) orders.setRowHeightsForced(2, orders.getLastRow() - 1, 24);
  validate_(col('status'),
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build(),
  );
  validate_(col('deliveryDate'), SpreadsheetApp.newDataValidation().requireDate().build());
  validate_(col('eta'), SpreadsheetApp.newDataValidation().requireDate().build());
  validate_(col('courier'),
    SpreadsheetApp.newDataValidation().requireValueInList(COURIERS, true).setAllowInvalid(false).build(),
  );

  const colors = {
    'Pre-order': '#fff3e0',
    'Advance received': '#e3f2fd',
    'Ordered from supplier': '#ede7f6',
    'In transit': '#e0f7fa',
    'Customs': '#fff8e1',
    'Out for delivery': '#e8f5e9',
    'Delivered': '#c8e6c9',
    'Review asked': '#f1f8e9',
    'Cancelled': '#eeeeee',
  };
  // Bright yellow: the customer says they paid, but the status is still Pre-order.
  const L = (key) => colLetter_(cols[key]);
  const claimToCheck = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND($${L('trxId')}2<>"",$${L('status')}2="Pre-order")`)
    .setBackground('#ffeb3b')
    .setBold(true)
    .setRanges([col('trxId'), col('paidFrom'), col('claimedAt')])
    .build();
  orders.setConditionalFormatRules(
    [claimToCheck].concat(
      STATUSES.map((s) =>
        SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s).setBackground(colors[s]).setRanges([col('status')]).build(),
      ),
    ),
  );

  // Settings
  const settings = ss.getSheetByName(SHEETS.settings) || ss.insertSheet(SHEETS.settings);
  if (settings.getLastRow() === 0) {
    settings.getRange(1, 1, 1, 3).setValues([['Setting', 'Value', 'Help']]).setFontWeight('bold').setBackground('#e6f4f3');
    const owner = Session.getEffectiveUser().getEmail();
    settings
      .getRange(2, 1, SETTINGS.length, 3)
      .setValues(SETTINGS.map(([k, v, h]) => [k, k === 'Alert email' ? owner : v, h]));
    format_(settings.getRange(2, 2, SETTINGS.length, 1), '@');
    settings.setColumnWidth(1, 170).setColumnWidth(2, 260).setColumnWidth(3, 360);
    settings.setFrozenRows(1);
  } else {
    // Settings made by an older version of this script: add any new settings at the end.
    const keys = settings.getRange(1, 1, settings.getLastRow(), 1).getValues().map(([k]) => k);
    SETTINGS.filter(([k]) => keys.indexOf(k) < 0).forEach((s) => {
      const r = settings.getLastRow() + 1;
      format_(settings.getRange(r, 2), '@');
      settings.getRange(r, 1, 1, 3).setValues([s]);
    });
  }

  // Prices (the website fills in the kit rows the first time it asks)
  formatPricesSheet_(pricesSheet_());

  // Summary
  const summary = ss.getSheetByName(SHEETS.summary) || ss.insertSheet(SHEETS.summary, 1);
  buildSummary_(summary, cols);

  // Remove the empty default sheet.
  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  const secret = ensureWebhookSecret_();
  ss.setActiveSheet(orders);
  alert_(
    'KitBaaz sheet is ready.\n\n' +
      'Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone), ' +
      'then put the web app URL and this secret into Cloudflare:\n\n' +
      `ORDER_WEBHOOK_SECRET = ${secret}`,
  );
}

function buildSummary_(summary, cols) {
  summary.clear();
  const L = (key) => colLetter_(cols[key]);
  const ref = (key) => `Orders!${L(key)}2:${L(key)}`;
  const status = ref('status');

  summary.getRange('A1').setValue('KitBaaz summary').setFontSize(14).setFontWeight('bold');
  summary.getRange('A3:C3').setValues([['Status', 'Orders', 'Kits']]);
  STATUSES.forEach((s, i) => {
    const r = 4 + i;
    summary.getRange(r, 1, 1, 3).setFormulas([[`="${s}"`, `=COUNTIF(${status},A${r})`, `=SUMIF(${status},A${r},${ref('quantity')})`]]);
  });
  const totalRow = 4 + STATUSES.length;
  summary.getRange(totalRow, 1, 1, 3).setFormulas([['="All orders"', `=COUNTA(${ref('id')})`, `=SUM(${ref('quantity')})`]]);

  const m = totalRow + 2;
  summary.getRange(m, 1, 1, 2).setValues([['Money', 'Tk']]);
  const active = `${status},"<>Cancelled",${status},"<>"`;
  const money = [
    ['Order value (not cancelled)', `=SUMIFS(${ref('price')},${active})`],
    ['Advance collected', `=SUMIFS(${ref('advancePaid')},${active})`],
    ['Advance still to come (Pre-order)', `=SUMIFS(${ref('advanceDue')},${status},"Pre-order")`],
    ['Payments to check (TrxID given, still Pre-order)', `=COUNTIFS(${ref('trxId')},"<>",${status},"Pre-order")`],
    [
      'Balance to collect (not delivered)',
      `=SUMIFS(${ref('balance')},${active},${status},"<>Pre-order",${status},"<>Delivered",${status},"<>Review asked")`,
    ],
  ];
  summary.getRange(m + 1, 1, money.length, 2).setFormulas(money.map(([label, f]) => [`="${label}"`, f]));
  format_(summary.getRange(m + 1, 2, money.length, 1), '#,##0');

  const k = m + money.length + 2;
  summary.getRange(k, 1).setValue('Kits to order from supplier (status: Advance received)');
  summary
    .getRange(k + 1, 1)
    .setFormula(
      `=IFERROR(QUERY({${ref('kit')},${ref('quantity')},${status}},"select Col1, sum(Col2) where Col3 = 'Advance received' group by Col1 label Col1 'Kit', sum(Col2) 'Kits to order'",0),"None right now")`,
    );

  [3, m, k].forEach((r) => summary.getRange(r, 1, 1, 3).setFontWeight('bold').setBackground('#e6f4f3'));
  summary.setColumnWidth(1, 300).setColumnWidth(2, 110).setColumnWidth(3, 110);
}

function sendTestOrder() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let saved;
  try {
    saved = saveOrder_({
      name: 'TEST রহিম উদ্দিন',
      phone: '01712345678',
      district: 'ঢাকা',
      address: 'বাসা ১২, রোড ৫, ধানমন্ডি',
      kit: 'QE001',
      kitNameBn: 'স্মার্ট হোম কিট',
      quantity: 1,
      total: 4500,
      advance: 2250,
      payment: 'bkash',
      note: 'This is a test order. Delete this row.',
      source: 'test',
    });
  } finally {
    lock.releaseLock();
  }
  if (!saved.duplicate) notifyNewOrder_(saved.row);
  alert_(`Test order ${saved.row.id} added${saved.duplicate ? ' (duplicate, not added again)' : ''}. Delete the row when done.`);
}

function refreshSelectedMessages() {
  const sheet = SpreadsheetApp.getActiveSheet();
  if (sheet.getName() !== SHEETS.orders) return alert_('Open the Orders tab and select some rows first.');
  const range = sheet.getActiveRange();
  const cols = cols_(sheet);
  const settings = readSettings_();
  for (let r = Math.max(2, range.getRow()); r < range.getRow() + range.getNumRows(); r++) {
    refreshMessage_(sheet, cols, r, settings);
  }
}

// Shows what the website will show for each payment setting, and what to fix.
function checkPaymentDetails() {
  alert_(paymentDetailsReport_());
}

function paymentDetailsReport_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.settings);
  if (!sheet || sheet.getLastRow() < 2) return 'There is no Settings tab yet. Run KitBaaz > Set up sheet first.';
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  const names = Object.keys(WALLET_SETTING).map((k) => WALLET_SETTING[k]).concat(BANK_FIELDS.map(([, n]) => n));
  const lines = names.map((name) => {
    const i = rows.findIndex(([k]) => String(k).trim() === name);
    if (i < 0) {
      const near = rows.findIndex(([k]) => String(k).trim().toLowerCase() === name.toLowerCase());
      return near >= 0
        ? `✗ ${name}: row ${near + 2} is spelled "${rows[near][0]}". Change column A to exactly "${name}".`
        : `✗ ${name}: no such row. Run KitBaaz > Set up sheet to add it.`;
    }
    const value = rows[i][1];
    return value === '' || value == null
      ? `– ${name}: empty (row ${i + 2}, column B). The website says "we will call you".`
      : `✓ ${name}: ${value}`;
  });
  lines.push(qrReport_(rows));
  const old = rows.findIndex(([k]) => String(k).trim() === 'Bank details');
  if (old >= 0 && rows[old][1] !== '') {
    lines.push(`\n"Bank details" (row ${old + 2}) is no longer used. Move its parts into the Bank rows above, then delete it.`);
  }
  return `Payment details the website will show:\n\n${lines.join('\n')}`;
}

// The Bangla QR line of Check payment details. The website offers Bangla QR
// only when this says ✓; its own check is in kitbaaz/bangla_qr.py.
function qrReport_(rows) {
  const i = rows.findIndex(([k]) => String(k).trim() === QR_SETTING);
  if (i < 0) return `✗ ${QR_SETTING}: no such row. Run KitBaaz > Set up sheet to add it.`;
  const text = String(rows[i][1] == null ? '' : rows[i][1]).replace(/[\r\n\t]/g, '').trim();
  if (!text) return `– ${QR_SETTING}: empty (row ${i + 2}). The website does not offer Bangla QR.`;
  const qr = parseQr_(text);
  const where = `(row ${i + 2}). The website does not offer Bangla QR until this is fixed.`;
  if (!qr) return `✗ ${QR_SETTING}: this is not QR payment text; it should start with 000201 ${where}`;
  if (!qr.crcOk) return `✗ ${QR_SETTING}: some characters are missing or changed. Copy the whole text again ${where}`;
  if (qr.fields['58'] !== 'BD') return `✗ ${QR_SETTING}: this QR is not for Bangladesh ${where}`;
  return `✓ ${QR_SETTING}: pays to ${qr.fields['59'] || '(no name in QR)'}${qr.fields['60'] ? ', ' + qr.fields['60'] : ''}`;
}

// Reads EMV QR text: { fields: { id: value }, crcOk }, or null if it is not QR text.
function parseQr_(text) {
  const fields = {};
  let i = 0;
  while (i < text.length) {
    const id = text.slice(i, i + 2);
    const lenText = text.slice(i + 2, i + 4);
    if (!/^\d\d$/.test(id) || !/^\d\d$/.test(lenText)) return null;
    const value = text.slice(i + 4, i + 4 + Number(lenText));
    if (value.length !== Number(lenText)) return null;
    fields[id] = value;
    i += 4 + value.length;
  }
  if (fields['00'] !== '01' || !/^63[0-9]{2}[0-9A-Fa-f]{4}$/.test(text.slice(-8))) return null;
  return { fields: fields, crcOk: crc16_(text.slice(0, -4)) === text.slice(-4).toUpperCase() };
}

// CRC-16/CCITT-FALSE over the UTF-8 bytes of text, as 4 hex digits.
function crc16_(text) {
  const bytes = unescape(encodeURIComponent(text));
  let crc = 0xffff;
  for (let b = 0; b < bytes.length; b++) {
    crc ^= bytes.charCodeAt(b) << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return ('000' + crc.toString(16).toUpperCase()).slice(-4);
}

/* ------------------------------------------------------------------ */
/* Daily summary email (KitBaaz > Turn on daily summary email)        */
/* Once a day: what is waiting for Shakil, oldest first. Sent only    */
/* when something needs doing.                                        */
/* ------------------------------------------------------------------ */

const SUMMARY_HANDLER = 'sendDailySummary';
const DAY_MS = 24 * 60 * 60 * 1000;

// Run by the daily trigger.
function sendDailySummary() {
  const summary = dailySummary_(new Date());
  if (summary.count) deliverSummary_(summary);
}

// Menu: send it now, even when there is nothing to do, to see what it looks like.
function sendDailySummaryNow() {
  const summary = dailySummary_(new Date());
  deliverSummary_(summary);
  alert_(`Daily summary sent (${summary.count} things to do).`);
}

function turnOnDailySummary() {
  removeSummaryTriggers_();
  const hour = summaryHour_(readSettings_());
  ScriptApp.newTrigger(SUMMARY_HANDLER).timeBased().atHour(hour).everyDays(1).inTimezone(TZ).create();
  alert_(
    `Daily summary email is on: every day at about ${hour}:00 (Dhaka time), to the Alert email in Settings.\n\n` +
      'It is sent only on days when something needs doing. Change the hour in Settings, then turn it on again.',
  );
}

function turnOffDailySummary() {
  const n = removeSummaryTriggers_();
  alert_(n ? 'Daily summary email is off.' : 'Daily summary email was not on.');
}

function removeSummaryTriggers_() {
  const mine = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === SUMMARY_HANDLER);
  mine.forEach((t) => ScriptApp.deleteTrigger(t));
  return mine.length;
}

function summaryHour_(s) {
  const h = Number(s['Daily summary hour']);
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 9;
}

// When the row's current status started: its last line in Status history,
// else the order date.
function statusSince_(get) {
  const status = String(get('status'));
  const lines = String(get('history') || '').split('\n').reverse();
  for (const line of lines) {
    if (line.slice(11).trim() === status) {
      const d = parseDay_(line.slice(0, 10));
      if (d) return d;
    }
  }
  return isDate_(get('date')) ? get('date') : null;
}

// Calendar days between two moments in Dhaka (yesterday = 1, whatever the hour).
function daysBetween_(from, to) {
  const noon = (d) => parseDay_(dayText_(d)).getTime();
  return Math.max(0, Math.round((noon(to) - noon(from)) / DAY_MS));
}

// What a row is waiting for, used by the daily summary and the admin page.
// days = how long it has had its current status.
function waitingFor_(get, now) {
  const status = String(get('status'));
  const since = statusSince_(get);
  const days = since ? daysBetween_(since, now) : 0;
  const claimed = get('claimedAt');
  const recentClaim = isDate_(claimed) && now.getTime() - claimed.getTime() < 3 * DAY_MS;
  const tasks = [];
  if (status === 'Pre-order' && str_(get('trxId'))) tasks.push('check');
  else if (status !== 'Pre-order' && recentClaim && String(get('notes') || '').indexOf('যাচাই করুন') >= 0) tasks.push('check');
  else if (status === 'Pre-order' && days >= 2) tasks.push('unpaid');
  if (status === 'Advance received') tasks.push('order');
  if (status === 'Ordered from supplier' && !str_(get('shipTracking')) && days >= 3) tasks.push('shipping');
  if (status === 'Customs') tasks.push('customs');
  if (status === 'Out for delivery' && days >= 4) tasks.push('slow');
  if (status === 'Delivered' && days >= 3) tasks.push('review');
  return { days: days, tasks: tasks };
}

// { subject, body, telegram, count }. count = things waiting for Shakil.
function dailySummary_(now) {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const yesterday = dayText_(new Date(now.getTime() - DAY_MS));

  const checks = [];
  const toOrder = [];
  const kitTotals = {};
  const noShipping = [];
  const customs = [];
  const slowDelivery = [];
  const reviews = [];
  const unpaid = [];
  let newOrders = 0;
  let advanceIn = 0;

  rows.forEach((values, i) => {
    const get = (key) => values[cols[key] - 1];
    const id = str_(get('id'));
    if (!id) return;
    const status = String(get('status'));
    const { days, tasks } = waitingFor_(get, now);
    const has = (task) => tasks.indexOf(task) >= 0;
    const age = days ? ` (${bn_(days)} দিন)` : ' (আজ)';
    const who = `${id} ${str_(get('customer'))}`;
    const kit = `${str_(get('kit'))} × ${bn_(Number(get('quantity')) || 1)}টি`;

    if (isDate_(get('date')) && dayText_(get('date')) === yesterday) newOrders++;
    if (String(get('history') || '').split('\n').indexOf(`${yesterday} Advance received`) >= 0) {
      advanceIn += Number(get('advancePaid')) || 0;
    }

    if (has('check') && status === 'Pre-order') {
      checks.push(`• ${who}: ${get('payment')}, TrxID ${get('trxId')}, অগ্রিম ${tk_(get('advanceDue'))}${age}`);
    } else if (has('check')) {
      checks.push(`• ${who}: অনলাইন পেমেন্ট, Notes দেখুন (${status})`);
    } else if (has('unpaid')) {
      unpaid.push(`• ${who}, ${phoneText_(get('phone'))}: অগ্রিম ${tk_(get('advanceDue'))} আসেনি${age}`);
    }

    if (has('order')) {
      toOrder.push(`• ${who}: ${kit}${age}`);
      const name = str_(get('kit'));
      kitTotals[name] = (kitTotals[name] || 0) + (Number(get('quantity')) || 1);
    }
    if (has('shipping')) {
      noShipping.push(`• ${who}${str_(get('supplierOrder')) ? `, ACEBOTT ${get('supplierOrder')}` : ''}${age}`);
    }
    if (has('customs')) customs.push(`• ${who}: ${kit}${age}`);
    if (has('slow')) {
      slowDelivery.push(`• ${who}: ${str_(get('courier')) || 'কুরিয়ার'} ${str_(get('courierId'))}${age}`);
    }
    if (has('review')) reviews.push(`• ${who}${age}`);
  });

  const totals = Object.keys(kitTotals).map((k) => `  ${k}: ${bn_(kitTotals[k])}টি`);
  const sections = [
    ['💰 পেমেন্ট যাচাই করুন', checks, 'অ্যাপ বা SSLCommerz প্যানেলে মিলিয়ে Status দিন "Advance received"।', 'পেমেন্ট যাচাই'],
    [
      '🛒 ACEBOTT থেকে অর্ডার করুন',
      toOrder,
      `মোট:\n${totals.join('\n')}\nঅর্ডারের পর ACEBOTT order no. লিখে Status দিন "Ordered from supplier"।`,
      'কিট অর্ডার',
    ],
    ['📦 শিপিং ট্র্যাকিং নম্বর লিখুন', noShipping, 'ACEBOTT পাঠালে Shipping tracking no. লিখে Status দিন "In transit"।', 'ট্র্যাকিং নম্বর'],
    ['🛃 কাস্টমসে আছে', customs, 'ছাড় পেলে সারি বেছে KitBaaz > Book courier চালান।', 'কাস্টমসে'],
    ['🚚 অনেক দিন ধরে কুরিয়ারে', slowDelivery, 'কুরিয়ারের সাথে কথা বলুন; পৌঁছালে Status দিন "Delivered"।', 'কুরিয়ারে দেরি'],
    ['📞 অগ্রিম আসেনি', unpaid, 'গ্রাহককে মনে করিয়ে দিন, অথবা Status দিন "Cancelled"।', 'অগ্রিম বাকি'],
    ['⭐ রিভিউ চাওয়ার সময়', reviews, 'Status দিন "Review asked", তারপর WhatsApp মেসেজটি পাঠান।', 'রিভিউ'],
  ].filter(([, lines]) => lines.length);

  const count = sections.reduce((n, [, lines]) => n + lines.length, 0);
  const url = SpreadsheetApp.getActiveSpreadsheet().getUrl();
  const yesterdayLine = `গতকাল: নতুন অর্ডার ${bn_(newOrders)}টি, অগ্রিম নিশ্চিত ${tk_(advanceIn)}`;
  const brand = readSettings_()['Business name'] || 'KitBaaz';

  const body = count
    ? `আজকের কাজ (${bn_(count)}টি)\n\n` +
      sections.map(([head, lines, hint]) => `${head} (${bn_(lines.length)})\n${lines.join('\n')}\n${hint}`).join('\n\n') +
      `\n\n${yesterdayLine}\n\nশিট: ${url}`
    : `আজ কোনো কাজ বাকি নেই।\n\n${yesterdayLine}\n\nশিট: ${url}`;
  const subject = count
    ? `${brand} আজকের কাজ: ${sections.map(([, lines, , short]) => `${short} ${bn_(lines.length)}`).join(', ')}`
    : `${brand}: আজ কোনো কাজ বাকি নেই`;
  const telegram = count
    ? `📋 ${subject}\n\n${sections.map(([head, lines]) => `${head}: ${bn_(lines.length)}`).join('\n')}\n\n${yesterdayLine}\n\nশিট: ${url}`
    : `📋 ${subject}\n\n${yesterdayLine}`;
  return { subject: subject, body: body, telegram: telegram, count: count };
}

function deliverSummary_(summary) {
  sendAlertEmail_(summary.subject, summary.body);
  sendTelegram_(summary.telegram);
}

// 01712345678 -> 01712-345678, easier to read when calling.
function phoneText_(v) {
  const p = String(v || '');
  return /^01\d{9}$/.test(p) ? `${p.slice(0, 5)}-${p.slice(5)}` : p;
}

/* ------------------------------------------------------------------ */
/* Automatic updates (KitBaaz > Turn on automatic updates)            */
/* Every 2 hours:                                                     */
/* - ACEBOTT's shipping emails (Gmail): fills Shipping tracking no.   */
/*   and sets "In transit" for every row with that ACEBOTT order no.  */
/* - Couriers: sets "Delivered" when the courier says so; flags       */
/*   returned, cancelled and partly delivered parcels.                */
/* Customer messages are still drafts for Shakil to send.             */
/* ------------------------------------------------------------------ */

const AUTO_HANDLER = 'runAutoUpdates';
const AUTO_EVERY_HOURS = 2;
const AUTO_MAX_COURIER_CHECKS = 40; // per run, to stay well inside Apps Script's time limit

// Run by the trigger: emails Shakil only when something changed or needs a look.
function runAutoUpdates() {
  const report = autoUpdates_();
  if (report.lines.length) deliverAutoReport_(report);
}

// Menu: run now and show what happened.
function runAutoUpdatesNow() {
  const report = autoUpdates_();
  alert_(report.lines.length ? report.lines.join('\n\n') : 'Nothing new from ACEBOTT emails, 17TRACK or the couriers.');
}

function turnOnAutoUpdates() {
  removeAutoTriggers_();
  ScriptApp.newTrigger(AUTO_HANDLER).timeBased().everyHours(AUTO_EVERY_HOURS).create();
  alert_(
    `Automatic updates are on: every ${AUTO_EVERY_HOURS} hours, KitBaaz reads ACEBOTT's shipping emails, asks ` +
      '17TRACK whether shipments have reached Bangladesh, and asks the couriers about parcels that are Out for delivery. You get an email when something changes.\n\n' +
      'Customer messages are not sent: send the new drafts from the sheet.',
  );
}

function turnOffAutoUpdates() {
  const n = removeAutoTriggers_();
  alert_(n ? 'Automatic updates are off.' : 'Automatic updates were not on.');
}

function removeAutoTriggers_() {
  const mine = ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === AUTO_HANDLER);
  mine.forEach((t) => ScriptApp.deleteTrigger(t));
  return mine.length;
}

// { lines, changed }. lines: one per change or problem, in Bangla, for Shakil.
function autoUpdates_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) return { lines: [], changed: 0 };
  try {
    const sheet = ordersSheet_();
    const cols = cols_(sheet);
    const settings = readSettings_();
    const seen = seenProblems_();
    const out = { lines: [], changed: 0 };
    [shippingFromEmails_, customsFromTracking_, deliveriesFromCouriers_].forEach((step) => {
      try {
        step(sheet, cols, settings, seen, out);
      } catch (err) {
        console.error('Automatic update failed', step.name, err);
        seen.once(`error:${step.name}:${err && err.message}`, () =>
          out.lines.push(`⚠️ স্বয়ংক্রিয় আপডেটে সমস্যা: ${String(err && err.message ? err.message : err).slice(0, 300)}`),
        );
      }
    });
    seen.save();
    return out;
  } finally {
    lock.releaseLock();
  }
}

// Problems are reported once, not every 2 hours. Remembers the last 300.
function seenProblems_() {
  const props = PropertiesService.getScriptProperties();
  let keys = [];
  try {
    keys = JSON.parse(props.getProperty('AUTO_REPORTED') || '[]');
  } catch (err) {
    keys = [];
  }
  return {
    once: (key, fn) => {
      if (keys.indexOf(key) >= 0) return;
      keys.push(key);
      fn();
    },
    save: () => props.setProperty('AUTO_REPORTED', JSON.stringify(keys.slice(-300))),
  };
}

function deliverAutoReport_(report) {
  const brand = readSettings_()['Business name'] || 'KitBaaz';
  const url = SpreadsheetApp.getActiveSpreadsheet().getUrl();
  const drafts = report.changed ? '\n\nনতুন WhatsApp মেসেজের খসড়া তৈরি হয়েছে; শিট থেকে গ্রাহককে পাঠান।' : '';
  const problems = report.lines.filter((l) => l.indexOf('⚠️') === 0).length;
  const subject =
    `${brand} আপডেট: ` +
    [report.changed ? `${bn_(report.changed)}টি অর্ডার এগিয়েছে` : '', problems ? `${bn_(problems)}টি দেখুন` : '']
      .filter(Boolean)
      .join(', ');
  const body = `${report.lines.join('\n\n')}${drafts}\n\nশিট: ${url}`;
  sendAlertEmail_(problems ? `⚠️ ${subject}` : subject, body);
  sendTelegram_(`🔄 ${subject}\n\n${body}`);
}

// Sets a row's status the way a person editing the Status cell would
// (onEdit does not run for changes made by the script).
function setStatusByScript_(sheet, cols, rowNum, status, settings) {
  sheet.getRange(rowNum, cols.status).setValue(status);
  if (status === 'Advance received' && sheet.getRange(rowNum, cols.advancePaid).getValue() === '') {
    sheet.getRange(rowNum, cols.advancePaid).setValue(sheet.getRange(rowNum, cols.advanceDue).getValue());
  }
  if (status === 'Delivered' && sheet.getRange(rowNum, cols.deliveryDate).getValue() === '') {
    sheet.getRange(rowNum, cols.deliveryDate).setValue(new Date());
  }
  statusChanged_(sheet, cols, rowNum, status);
  refreshMessage_(sheet, cols, rowNum, settings);
}

/* ---- ACEBOTT shipping emails ---- */

// Rows "Ordered from supplier" with an ACEBOTT order no. and no Shipping
// tracking no., grouped by order no. (one ACEBOTT order can hold several kits).
function waitingForShipping_(sheet, cols) {
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const byOrder = {};
  rows.forEach((values, i) => {
    const get = (key) => values[cols[key] - 1];
    const order = supplierOrderKey_(get('supplierOrder'));
    if (!str_(get('id')) || get('status') !== 'Ordered from supplier' || !order || str_(get('shipTracking'))) return;
    (byOrder[order] = byOrder[order] || []).push({ rowNum: i + 2, id: str_(get('id')) });
  });
  return byOrder;
}

// "#AB-1234 " -> "AB-1234". Shorter than 4 characters could match anything, so it is ignored.
function supplierOrderKey_(v) {
  const key = str_(v).toUpperCase().replace(/^#/, '').trim();
  return key.replace(/[^A-Z0-9]/g, '').length >= 4 ? key : '';
}

function shippingFromEmails_(sheet, cols, settings, seen, out) {
  const waiting = waitingForShipping_(sheet, cols);
  const query = str_(settings['ACEBOTT email search']);
  if (!query || !Object.keys(waiting).length) return;

  GmailApp.search(query, 0, 50).forEach((thread) => {
    thread.getMessages().forEach((message) => {
      const text = emailText_(message);
      Object.keys(waiting).forEach((order) => {
        if (!mentions_(text, order)) return;
        const rows = waiting[order];
        const numbers = trackingNumbers_(text, Object.keys(waiting).concat(order));
        const ids = rows.map((r) => r.id).join(', ');
        if (numbers.length !== 1) {
          seen.once(`mail:${message.getId()}:${order}`, () =>
            out.lines.push(
              `⚠️ ${ids}: ACEBOTT ${order}-এর ইমেইলে শিপিং ট্র্যাকিং নম্বর ঠিক বোঝা যায়নি ` +
                `(${numbers.length ? `পাওয়া গেছে ${numbers.join(', ')}` : 'কোনো নম্বর নেই'})। ` +
                `ইমেইল "${message.getSubject()}" দেখে Shipping tracking no. লিখে Status দিন "In transit"।`,
            ),
          );
          return;
        }
        rows.forEach((r) => {
          format_(sheet.getRange(r.rowNum, cols.shipTracking), '@').setValue(numbers[0]);
          setStatusByScript_(sheet, cols, r.rowNum, 'In transit', settings);
        });
        out.changed += rows.length;
        out.lines.push(`✅ ${ids}: ACEBOTT ${order} পাঠিয়েছে, শিপিং ট্র্যাকিং নম্বর ${numbers[0]}। Status "In transit" করা হয়েছে।`);
        delete waiting[order];
      });
    });
  });
}

// Subject, text and the links of an email, upper-cased.
function emailText_(message) {
  const html = String(message.getBody() || '');
  const links = [];
  html.replace(/href\s*=\s*["']([^"']+)["']/gi, (m, href) => links.push(href.replace(/&amp;/g, '&')));
  const plain = String(message.getPlainBody() || '') || html.replace(/<[^>]+>/g, ' ');
  return `${message.getSubject()}\n${plain}\n${links.join('\n')}`.toUpperCase();
}

// The order no. on its own, not inside a longer number ("1234" is not in "51234").
function mentions_(text, order) {
  const escaped = order.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Z0-9])#?${escaped}([^A-Z0-9]|$)`).test(text);
}

// Tracking numbers written after "Tracking number" or inside a tracking link.
// 8-30 letters and digits, with at least one digit. Order numbers are left out.
function trackingNumbers_(text, exclude) {
  const skip = exclude.map((o) => o.replace(/[^A-Z0-9]/g, ''));
  const found = [];
  const add = (raw) => {
    const t = String(raw).toUpperCase();
    if (t.length < 8 || t.length > 30 || !/\d/.test(t) || skip.indexOf(t) >= 0 || found.indexOf(t) >= 0) return;
    found.push(t);
  };
  const patterns = [
    /TRACKING\s*(?:NUMBER|NO\.?|NUM|CODE|ID|#)?\s*(?:IS|:|#)?\s*([A-Z0-9]{8,30})(?![A-Z0-9])/g,
    /[?&#](?:TRACKING_?NUMBERS?|TRACKING_?NO|TRACKING_?ID|TRACKNUM|TRACKNO|TRACKING|NUMS?)=([A-Z0-9]{8,30})(?![A-Z0-9])/g,
    /\/TRACK(?:ING)?\/([A-Z0-9]{8,30})(?![A-Z0-9])/g,
  ];
  patterns.forEach((re) => text.replace(re, (m, t) => add(t)));
  return found;
}

/* ---- Shipping tracking (17TRACK) -> Customs ---- */
/* Only the shipping tracking number (and "BD") goes to 17TRACK, never the  */
/* customer. A number is registered once (1 of 17TRACK's quota); reading    */
/* its status again is free.                                                */

const TRACK17_BASE = 'https://api.17track.net/track/v2.4';
// Sub-statuses that mean the box is at Bangladesh's port or customs.
const TRACK17_AT_CUSTOMS_ = [
  'InTransit_Arrival',
  'InTransit_CustomsProcessing',
  'InTransit_CustomsReleased',
  'InTransit_CustomsRequiringInformation',
];
// Main statuses that come after customs: the box is in Bangladesh.
const TRACK17_PAST_CUSTOMS_ = ['AvailableForPickup', 'OutForDelivery', 'Delivered', 'DeliveryFailure'];
// A person has to look: customs wants papers or duty, the parcel is stuck, lost, returned or no longer tracked.
const TRACK17_PROBLEMS_ = ['Exception', 'DeliveryFailure', 'Expired'];
const TRACK17_BATCH = 40; // 17TRACK takes at most 40 numbers per call

// Rows In transit or Customs, with a Shipping tracking no. and no courier booked yet,
// grouped by that number (one ACEBOTT box can hold several customers' kits).
function waitingForCustoms_(sheet, cols) {
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const byNumber = {};
  rows.forEach((values, i) => {
    const get = (key) => values[cols[key] - 1];
    const status = get('status');
    const number = str_(get('shipTracking')).toUpperCase().replace(/\s+/g, '');
    if (!str_(get('id')) || (status !== 'In transit' && status !== 'Customs') || !number || str_(get('courierId'))) return;
    (byNumber[number] = byNumber[number] || []).push({ rowNum: i + 2, id: str_(get('id')), status: status });
  });
  return byNumber;
}

function customsFromTracking_(sheet, cols, settings, seen, out) {
  const waiting = waitingForCustoms_(sheet, cols);
  const numbers = Object.keys(waiting);
  if (!numbers.length) return;
  const key = prop_('TRACK17_API_KEY');
  if (!key) {
    seen.once('track17:no-key', () =>
      out.lines.push(
        '⚠️ শিপমেন্ট বাংলাদেশে পৌঁছালে নিজে থেকে Status "Customs" করতে Script properties-এ TRACK17_API_KEY দিন ' +
          '(17TRACK API থেকে)। ততদিন Status নিজে বদলান।',
      ),
    );
    return;
  }
  const ids = (number) => waiting[number].map((r) => r.id).join(', ');

  // Register numbers 17TRACK has not been given yet. "Already registered" counts as done.
  const props = PropertiesService.getScriptProperties();
  let registered = [];
  try {
    registered = JSON.parse(props.getProperty('TRACK17_REGISTERED') || '[]');
  } catch (err) {
    registered = [];
  }
  const fresh = numbers.filter((n) => registered.indexOf(n) < 0);
  for (let i = 0; i < fresh.length; i += TRACK17_BATCH) {
    const data = track17_(key, 'register', fresh.slice(i, i + TRACK17_BATCH).map((n) => ({ number: n, destination_country: 'BD' })));
    (data.accepted || []).forEach((a) => registered.push(String(a.number).toUpperCase()));
    (data.rejected || []).forEach((r) => {
      const n = String(r.number).toUpperCase();
      if (r.error && Number(r.error.code) === -18019901) return registered.push(n); // already registered
      if (!waiting[n]) return;
      const why = r.error ? `${r.error.message} (${r.error.code})` : 'unknown';
      seen.once(`track17:rejected:${n}:${r.error && r.error.code}`, () =>
        out.lines.push(`⚠️ ${ids(n)}: 17TRACK শিপমেন্ট ${n} নিতে পারেনি: ${why}। Status "Customs" নিজে দিন।`),
      );
    });
  }
  props.setProperty('TRACK17_REGISTERED', JSON.stringify(registered.slice(-300)));

  const known = numbers.filter((n) => registered.indexOf(n) >= 0);
  for (let i = 0; i < known.length; i += TRACK17_BATCH) {
    const data = track17_(key, 'gettrackinfo', known.slice(i, i + TRACK17_BATCH).map((n) => ({ number: n })));
    // Rejected here mostly means "no tracking info yet" (-18019909): wait for the next run.
    (data.accepted || []).forEach((a) => {
      const n = String(a.number).toUpperCase();
      if (waiting[n]) customsStep_(sheet, cols, settings, seen, out, n, waiting[n], shipmentState_(a.track_info));
    });
  }
}

// What 17TRACK knows about one number: { status, sub, atCustoms }.
function shipmentState_(info) {
  const latest = (info && info.latest_status) || {};
  const status = str_(latest.status);
  const sub = str_(latest.sub_status);
  const providers = (info && info.tracking && info.tracking.providers) || [];
  // The latest event can be a later step ("InTransit_Other" after customs), so earlier events count too.
  const passedCustoms = providers.some((p) =>
    (p.events || []).some((e) => TRACK17_AT_CUSTOMS_.indexOf(str_(e.sub_status)) >= 0),
  );
  const atCustoms = TRACK17_AT_CUSTOMS_.indexOf(sub) >= 0 || TRACK17_PAST_CUSTOMS_.indexOf(status) >= 0 || passedCustoms;
  return { status: status, sub: sub, atCustoms: atCustoms };
}

function customsStep_(sheet, cols, settings, seen, out, number, rows, state) {
  const ids = rows.map((r) => r.id).join(', ');
  const said = state.sub || state.status;

  if (state.atCustoms) {
    const moving = rows.filter((r) => r.status === 'In transit');
    moving.forEach((r) => setStatusByScript_(sheet, cols, r.rowNum, 'Customs', settings));
    if (moving.length) {
      out.changed += moving.length;
      out.lines.push(
        `✅ ${moving.map((r) => r.id).join(', ')}: শিপমেন্ট ${number} বাংলাদেশে পৌঁছেছে (17TRACK: ${said})। Status "Customs" করা হয়েছে।`,
      );
    }
  }

  const needsInfo = state.sub === 'InTransit_CustomsRequiringInformation';
  if (needsInfo || TRACK17_PROBLEMS_.indexOf(state.status) >= 0) {
    seen.once(`track17:${number}:${said}`, () => {
      const flag = `যাচাই করুন: শিপমেন্ট "${said}"`;
      rows.forEach((r) => {
        const notes = sheet.getRange(r.rowNum, cols.notes);
        if (String(notes.getValue()).indexOf(flag) < 0) notes.setValue(str_(notes.getValue()) ? `${notes.getValue()} | ${flag}` : flag);
      });
      out.lines.push(
        needsInfo
          ? `⚠️ ${ids}: কাস্টমস শিপমেন্ট ${number}-এর জন্য কাগজপত্র বা তথ্য চাইছে (17TRACK: ${said})। ক্যারিয়ার বা কাস্টমসের সাথে যোগাযোগ করুন।`
          : `⚠️ ${ids}: শিপমেন্ট ${number}-এ সমস্যা (17TRACK: ${said})। 17TRACK-এ দেখে ক্যারিয়ারের সাথে কথা বলুন।`,
      );
    });
  } else if (state.status === 'Delivered') {
    seen.once(`track17:delivered:${number}`, () =>
      out.lines.push(
        `📦 ${ids}: 17TRACK বলছে শিপমেন্ট ${number} ডেলিভারি হয়েছে। বাক্স হাতে পেলে রো-গুলো সিলেক্ট করে KitBaaz > Book courier দিন।`,
      ),
    );
  }
}

// One 17TRACK call. Returns its data ({ accepted, rejected }); throws if the whole call failed.
function track17_(key, endpoint, items) {
  const res = callJson_('post', `${TRACK17_BASE}/${endpoint}`, { '17token': key }, items);
  if (res.code === 200 && res.body && Number(res.body.code) === 0 && res.body.data) return res.body.data;
  const d = res.body && res.body.data;
  const err = d && d.errors && d.errors[0];
  throw new Error(`17TRACK ${endpoint}: ${err ? `${err.message} (${err.code})` : apiError_(res)}`);
}

/* ---- Couriers ---- */

function deliveriesFromCouriers_(sheet, cols, settings, seen, out) {
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  let checks = 0;
  rows.forEach((values, i) => {
    const get = (key) => values[cols[key] - 1];
    const courier = str_(get('courier'));
    const parcel = str_(get('courierId'));
    if (get('status') !== 'Out for delivery' || !parcel || !COURIER_STATUS_[courier]) return;
    if (checks++ >= AUTO_MAX_COURIER_CHECKS) return;
    const rowNum = i + 2;
    const who = `${str_(get('id'))} ${str_(get('customer'))}`;

    let state;
    try {
      state = COURIER_STATUS_[courier](parcel);
    } catch (err) {
      state = { error: String(err && err.message ? err.message : err) };
    }
    if (state.error) {
      console.error('Courier status failed', courier, parcel, state.error);
      seen.once(`courier-error:${courier}:${state.error}`, () =>
        out.lines.push(`⚠️ ${courier} থেকে পার্সেলের অবস্থা জানা যায়নি (${who}): ${state.error.slice(0, 200)}`),
      );
      return;
    }

    const kind = courierStateKind_(state.status);
    if (kind === 'delivered') {
      setStatusByScript_(sheet, cols, rowNum, 'Delivered', settings);
      out.changed++;
      out.lines.push(`✅ ${who}: ${courier} বলছে কিট পৌঁছে গেছে। Status "Delivered" করা হয়েছে।`);
    } else if (kind === 'problem') {
      seen.once(`courier:${courier}:${parcel}:${state.status}`, () => {
        const notes = sheet.getRange(rowNum, cols.notes);
        const flag = `যাচাই করুন: ${courier} বলছে "${state.status}"`;
        if (String(notes.getValue()).indexOf(flag) < 0) notes.setValue(str_(notes.getValue()) ? `${notes.getValue()} | ${flag}` : flag);
        out.lines.push(
          `⚠️ ${who}: ${courier} পার্সেলের অবস্থা বলছে "${state.status}" (${parcel})। কুরিয়ারের সাথে কথা বলে Status ঠিক করুন।`,
        );
      });
    }
  });
}

// Couriers spell statuses differently ("Partial_Delivery", "PARTIAL_DELIVERY",
// "partial-delivery"), so they are compared lower-case with _ for space and -.
const COURIER_DELIVERED_ = ['delivered'];
const COURIER_PROBLEMS_ = [
  // Steadfast (Packzy delivery_status)
  'partial_delivered', 'partial_delivered_approval_pending', 'cancelled', 'cancelled_approval_pending', 'exceptional', 'unknown',
  // Pathao (order_status_slug)
  'partial_delivery', 'pickup_cancelled', 'return', 'return_id_created', 'return_in_transit', 'returned_to_merchant', 'paid_return', 'exchange',
  // RedX (parcel.status)
  'agent_returning', 'returned',
];

function courierStatusKey_(status) {
  return String(status || '').trim().toLowerCase().replace(/[\s_-]+/g, '_');
}

// 'delivered', 'problem' (returned, cancelled, partly delivered: a person decides) or 'moving'.
function courierStateKind_(status) {
  const key = courierStatusKey_(status);
  if (COURIER_DELIVERED_.indexOf(key) >= 0) return 'delivered';
  if (COURIER_PROBLEMS_.indexOf(key) >= 0) return 'problem';
  return 'moving';
}

// One parcel's status from its courier: { status } or { error }.
// The ID is the one saved in Courier tracking ID when booking.
const COURIER_STATUS_ = {
  // Packzy answers status lookups from a 60-second cache. "delivered_approval_pending"
  // (rider says delivered, Steadfast not yet approved) waits for "delivered".
  Steadfast: (id) => {
    const key = prop_('STEADFAST_API_KEY');
    const secret = prop_('STEADFAST_SECRET_KEY');
    if (!key || !secret) return { error: 'set STEADFAST_API_KEY and STEADFAST_SECRET_KEY in Script properties' };
    const res = getJson_(`https://portal.packzy.com/api/v1/status_by_trackingcode/${encodeURIComponent(id)}`, {
      'Api-Key': key,
      'Secret-Key': secret,
    });
    if (res.body && Number(res.body.status) === 200 && res.body.delivery_status) return { status: String(res.body.delivery_status) };
    return { error: apiError_(res) };
  },

  Pathao: (id) => {
    const url = `${pathaoBase_()}/aladdin/api/v1/orders/${encodeURIComponent(id)}/info`;
    let res = getJson_(url, { Authorization: `Bearer ${pathaoToken_(false)}` });
    if (res.code === 401) res = getJson_(url, { Authorization: `Bearer ${pathaoToken_(true)}` });
    const d = res.body && res.body.data;
    if (res.code === 200 && d && (d.order_status_slug || d.order_status)) return { status: String(d.order_status_slug || d.order_status) };
    return { error: apiError_(res) };
  },

  // A partly delivered RedX parcel says so in delivery_type, not in status.
  RedX: (id) => {
    const token = prop_('REDX_API_TOKEN');
    if (!token) return { error: 'set REDX_API_TOKEN in Script properties' };
    const base = prop_('REDX_SANDBOX') === 'true' ? 'https://sandbox.redx.com.bd/v1.0.0-beta' : 'https://openapi.redx.com.bd/v1.0.0-beta';
    const res = getJson_(`${base}/parcel/info/${encodeURIComponent(id)}`, { 'API-ACCESS-TOKEN': `Bearer ${token}` });
    const p = res.body && res.body.parcel;
    if (res.code >= 200 && res.code < 300 && p && p.status) {
      const type = courierStatusKey_(p.delivery_type);
      return { status: type.indexOf('partial') === 0 ? String(p.delivery_type) : String(p.status) };
    }
    return { error: apiError_(res) };
  },
};

function getJson_(url, headers) {
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: Object.assign({ Accept: 'application/json' }, headers),
    muteHttpExceptions: true,
  });
  let parsed = null;
  try {
    parsed = JSON.parse(res.getContentText());
  } catch (err) {
    parsed = null;
  }
  return { code: res.getResponseCode(), body: parsed, text: res.getContentText() };
}

/* ------------------------------------------------------------------ */
/* Courier booking (KitBaaz > Book courier for selected rows)         */
/* Sends name, phone, address and the balance to collect (COD) to     */
/* Steadfast, Pathao or RedX. Keys are Script properties, see README. */
/* ------------------------------------------------------------------ */

function bookCourier() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  if (sheet.getName() !== SHEETS.orders) return alert_('Open the Orders tab and select the rows to send first.');
  const range = sheet.getActiveRange();
  const rows = [];
  for (let r = Math.max(2, range.getRow()); r < range.getRow() + range.getNumRows(); r++) rows.push(r);
  const plan = planBooking_(rows);
  if (!plan.ready.length) return alert_(plan.skipped.join('\n') || 'Nothing to book.');

  const lines = plan.ready.map((b) => `${b.id}: ${b.customer}, ${b.courier}, collect Tk ${b.cod}`);
  const answer = ui.alert(
    'Book courier?',
    `${lines.join('\n')}${plan.skipped.length ? `\n\nSkipped:\n${plan.skipped.join('\n')}` : ''}\n\n` +
      'This creates real parcels with the courier.',
    ui.ButtonSet.YES_NO,
  );
  if (answer !== ui.Button.YES) return;
  const lock = LockService.getScriptLock(); // the admin page can book too
  if (!lock.tryLock(20000)) return alert_('The sheet is busy. Try again in a minute.');
  let results;
  try {
    results = bookRows_(plan.ready);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  alert_(results.join('\n'));
}

// Which selected rows can be booked, and why the others cannot.
// chosenCourier (admin page) is used instead of the row's Courier.
function planBooking_(rowNums, chosenCourier) {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const s = readSettings_();
  const ready = [];
  const skipped = [];
  rowNums.forEach((r) => {
    const values = sheet.getRange(r, 1, 1, sheet.getLastColumn()).getValues()[0];
    const get = (key) => values[cols[key] - 1];
    const id = str_(get('id'));
    if (!id) return;
    const status = String(get('status'));
    if (TRACKED_STATUSES.indexOf(status) < 0 || status === 'Delivered' || status === 'Review asked') {
      return skipped.push(`${id}: status is ${status || 'empty'}`);
    }
    if (str_(get('courierId'))) return skipped.push(`${id}: already booked (${get('courier')} ${get('courierId')})`);
    const courier = chosenCourier || str_(get('courier')) || str_(s['Default courier']);
    if (COURIERS.indexOf(courier) < 0) return skipped.push(`${id}: Courier must be Steadfast, Pathao or RedX`);
    const phone = phone_(get('phone'));
    if (!phone) return skipped.push(`${id}: Phone "${str_(get('phone'))}" is not a Bangladesh mobile number (01XXXXXXXXX)`);
    const price = Number(get('price')) || 0;
    ready.push({
      rowNum: r,
      id: id,
      customer: str_(get('customer')),
      phone: phone,
      address: str_(get('address')),
      quantity: Number(get('quantity')) || 1,
      kit: str_(get('kit')),
      courier: courier,
      cod: Math.max(0, price - (Number(get('advancePaid')) || 0)),
      price: price,
      weight: Number(s['Parcel weight (kg)']) || 1,
    });
  });
  return { ready: ready, skipped: skipped };
}

// Books each parcel, saves Courier + Courier tracking ID, sets Out for delivery.
// Returns one result line per row.
function bookRows_(bookings) {
  const sheet = ordersSheet_();
  const cols = cols_(sheet);
  const settings = readSettings_();
  return bookings.map((b) => {
    const result = bookParcel_(sheet, cols, settings, b);
    return result.id
      ? `✓ ${b.id}: ${b.courier} ${result.id}. Status set to Out for delivery; send the new draft.`
      : `✗ ${b.id}: ${b.courier} refused: ${result.error}`;
  });
}

// Books one parcel. Returns { id } or { error }. Call it with the script lock
// held: the check for an earlier booking is what stops a second parcel.
function bookParcel_(sheet, cols, settings, b) {
  if (str_(sheet.getRange(b.rowNum, cols.id).getValue()) !== b.id) return { error: 'the row moved, try again' };
  if (str_(sheet.getRange(b.rowNum, cols.courierId).getValue())) return { error: 'already booked' };
  let result;
  try {
    result = COURIER_API_[b.courier](b);
  } catch (err) {
    console.error('Courier booking failed', b.id, err);
    result = { error: String(err && err.message ? err.message : err) };
  }
  if (!result.id) return { error: result.error };
  sheet.getRange(b.rowNum, cols.courier).setValue(b.courier);
  format_(sheet.getRange(b.rowNum, cols.courierId), '@').setValue(result.id);
  setStatusByScript_(sheet, cols, b.rowNum, 'Out for delivery', settings);
  return { id: result.id };
}

const COURIER_API_ = {
  // Steadfast (Packzy). Errors come back as HTTP 200 with status 400 in the body.
  // invoice must be unique, so booking the same order twice is refused, not doubled.
  Steadfast: (b) => {
    const key = prop_('STEADFAST_API_KEY');
    const secret = prop_('STEADFAST_SECRET_KEY');
    if (!key || !secret) return { error: 'set STEADFAST_API_KEY and STEADFAST_SECRET_KEY in Script properties' };
    const res = callJson_('post', 'https://portal.packzy.com/api/v1/create_order', { 'Api-Key': key, 'Secret-Key': secret }, {
      invoice: b.id,
      recipient_name: b.customer.slice(0, 100),
      recipient_phone: b.phone,
      recipient_address: b.address.slice(0, 490),
      cod_amount: b.cod,
      item_description: `${b.kit} x ${b.quantity}`.slice(0, 200),
      note: `KitBaaz order ${b.id}`,
    });
    const c = res.body && res.body.consignment;
    if (res.body && Number(res.body.status) === 200 && c && c.tracking_code) return { id: String(c.tracking_code) };
    return { error: apiError_(res) };
  },

  // Pathao: city / zone are worked out from the address, so they are not sent.
  Pathao: (b) => {
    const store = prop_('PATHAO_STORE_ID');
    if (!store) return { error: 'set PATHAO_STORE_ID in Script properties' };
    const body = {
      store_id: Number(store),
      merchant_order_id: b.id,
      recipient_name: b.customer.slice(0, 100),
      recipient_phone: b.phone,
      recipient_address: b.address.slice(0, 220),
      delivery_type: 48, // normal delivery
      item_type: 2, // parcel
      item_quantity: b.quantity,
      item_weight: Math.min(10, Math.max(0.5, b.weight * b.quantity)),
      amount_to_collect: b.cod,
      item_description: `${b.kit}`.slice(0, 200),
    };
    let res = callJson_('post', `${pathaoBase_()}/aladdin/api/v1/orders`, { Authorization: `Bearer ${pathaoToken_(false)}` }, body);
    if (res.code === 401) {
      res = callJson_('post', `${pathaoBase_()}/aladdin/api/v1/orders`, { Authorization: `Bearer ${pathaoToken_(true)}` }, body);
    }
    const d = res.body && res.body.data;
    if (res.code === 200 && d && d.consignment_id) return { id: String(d.consignment_id) };
    return { error: apiError_(res) };
  },

  // RedX: delivery area is left out (worked out from the address). If RedX
  // refuses without it, book that parcel in the RedX app instead.
  RedX: (b) => {
    const token = prop_('REDX_API_TOKEN');
    if (!token) return { error: 'set REDX_API_TOKEN in Script properties' };
    const base = prop_('REDX_SANDBOX') === 'true' ? 'https://sandbox.redx.com.bd/v1.0.0-beta' : 'https://openapi.redx.com.bd/v1.0.0-beta';
    const res = callJson_('post', `${base}/parcel`, { 'API-ACCESS-TOKEN': `Bearer ${token}` }, {
      customer_name: b.customer,
      customer_phone: b.phone,
      customer_address: b.address,
      merchant_invoice_id: b.id,
      cash_collection_amount: String(b.cod),
      parcel_weight: String(Math.round(b.weight * b.quantity * 1000)), // grams
      value: String(b.price),
      instruction: `KitBaaz order ${b.id}`,
    });
    if (res.code >= 200 && res.code < 300 && res.body && res.body.tracking_id) return { id: String(res.body.tracking_id) };
    return { error: apiError_(res) };
  },
};

function pathaoBase_() {
  return prop_('PATHAO_SANDBOX') === 'true' ? 'https://courier-api-sandbox.pathao.com' : 'https://api-hermes.pathao.com';
}

// Pathao access tokens last 5 days; one is kept in Script properties and
// renewed a day early (or at once, after a 401).
function pathaoToken_(force) {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty('PATHAO_TOKEN');
  const until = Number(props.getProperty('PATHAO_TOKEN_UNTIL') || 0);
  if (!force && saved && Date.now() < until) return saved;
  const need = ['PATHAO_CLIENT_ID', 'PATHAO_CLIENT_SECRET', 'PATHAO_USERNAME', 'PATHAO_PASSWORD'];
  const missing = need.filter((k) => !prop_(k));
  if (missing.length) throw new Error(`set ${missing.join(', ')} in Script properties`);
  const res = callJson_('post', `${pathaoBase_()}/aladdin/api/v1/issue-token`, {}, {
    client_id: prop_('PATHAO_CLIENT_ID'),
    client_secret: prop_('PATHAO_CLIENT_SECRET'),
    grant_type: 'password',
    username: prop_('PATHAO_USERNAME'),
    password: prop_('PATHAO_PASSWORD'),
  });
  const token = res.body && res.body.access_token;
  if (!token) throw new Error(`Pathao login failed: ${apiError_(res)}`);
  const seconds = Number(res.body.expires_in) || 432000;
  props.setProperty('PATHAO_TOKEN', token);
  props.setProperty('PATHAO_TOKEN_UNTIL', String(Date.now() + Math.max(60, seconds - 86400) * 1000));
  return token;
}

function callJson_(method, url, headers, body) {
  const res = UrlFetchApp.fetch(url, {
    method: method,
    contentType: 'application/json',
    headers: Object.assign({ Accept: 'application/json' }, headers),
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  let parsed = null;
  try {
    parsed = JSON.parse(res.getContentText());
  } catch (err) {
    parsed = null;
  }
  return { code: res.getResponseCode(), body: parsed, text: res.getContentText() };
}

// The courier's own error words, shortened, for the result box.
function apiError_(res) {
  const b = res.body;
  if (b && b.errors) return `${b.message || 'invalid'}: ${JSON.stringify(b.errors).slice(0, 300)}`;
  if (b && (b.message || b.error)) return String(b.message || b.error).slice(0, 300);
  return `HTTP ${res.code} ${String(res.text || '').slice(0, 200)}`;
}

function prop_(name) {
  return str_(PropertiesService.getScriptProperties().getProperty(name));
}

// Lists which kits have a price the website can use, and which cells it cannot read.
function checkPrices() {
  alert_(pricesReport_());
}

function pricesReport_() {
  const sheet = pricesSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return 'The Prices tab has no kits yet. Open the website once and they will appear within a few minutes.';
  const rows = sheet.getRange(2, 1, last - 1, 3).getValues();
  const priced = [];
  const empty = [];
  const bad = [];
  rows.forEach(([code, , price], i) => {
    if (!code) return;
    if (price === '' || price == null) empty.push(code);
    else if (parsePrice_(price)) priced.push(`${code}: Tk ${parsePrice_(price)}`);
    else bad.push(`${code} (row ${i + 2}): "${price}" is not a number`);
  });
  return (
    `On the website (${priced.length}):\n${priced.join('\n') || 'none yet'}\n\n` +
    (bad.length ? `Cannot read, fix these (${bad.length}):\n${bad.join('\n')}\n\n` : '') +
    `"Price coming soon" (${empty.length}): ${empty.join(', ') || 'none'}\n\n` +
    'Changes show on the website within about 5 minutes.'
  );
}

function showWebhookSecret() {
  alert_(`ORDER_WEBHOOK_SECRET = ${ensureWebhookSecret_()}`);
}

function ensureWebhookSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('WEBHOOK_SECRET');
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('WEBHOOK_SECRET', secret);
  }
  return secret;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

// Google Sheets tables ("Format as table") decide the format and dropdowns of
// their typed columns themselves and refuse to have them set by a script.
// Those columns are left as the table has them; any other error still stops.
// Sheets sends changes later, so flush() makes a refusal happen here, inside the try.
function tableSafe_(fn) {
  try {
    fn();
    SpreadsheetApp.flush();
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (!/typed column|table|dropdown/i.test(msg)) throw err;
    console.log(`Skipped (sheet table): ${msg}`);
  }
}

function format_(range, format) {
  tableSafe_(() => range.setNumberFormat(format));
  return range;
}

function validate_(range, rule) {
  tableSafe_(() => range.setDataValidation(rule));
  return range;
}

function ordersSheet_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.orders);
  if (!sheet) throw new Error('Orders tab not found. Run KitBaaz > Set up sheet first.');
  return sheet;
}

function cols_(sheet) {
  const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
  const map = {};
  COLUMNS.forEach(([key, header]) => {
    const i = headers.indexOf(header);
    if (i < 0) throw new Error(`Orders tab is missing the "${header}" column.`);
    map[key] = i + 1;
  });
  return map;
}

function readSettings_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.settings);
  const out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 2)
    .getValues()
    .forEach(([k, v]) => {
      if (k) out[String(k).trim()] = typeof v === 'string' ? v.trim() : v;
    });
  return out;
}

function waLink_(phone, text) {
  const mobile = phone_(phone);
  const digits = String(phone).replace(/\D/g, '');
  const intl = mobile ? `88${mobile}` : digits.startsWith('0') ? `88${digits}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

const BN_DIGITS_ = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function bn_(v) {
  return String(v).replace(/[0-9]/g, (d) => BN_DIGITS_[Number(d)]);
}

// 123456 -> "৳ ১,২৩,৪৫৬" (Bangladeshi grouping)
function tk_(amount) {
  const n = Math.round(Number(amount) || 0);
  const s = String(Math.abs(n));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `৳ ${n < 0 ? '-' : ''}${bn_(rest ? `${rest},${last3}` : last3)}`;
}

function colLetter_(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function str_(v) {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
}

// Text typed by someone else, safe to put in a cell: Sheets would run "=..." (and
// "+...", "-...", "@...") as a formula. A space in front keeps it as text; str_ drops
// the space again when the cell is read.
function safeText_(v) {
  const s = str_(v);
  return /^[=+\-@']/.test(s) ? ` ${s}` : s;
}

// A Bangladesh mobile number as 01XXXXXXXXX, or '' if it is not one. Same rules as the
// website, plus the leading 0 Sheets drops when a number is typed into a plain cell
// (01712345678 -> 1712345678).
function phone_(v) {
  let digits = str_(v)
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS_.indexOf(d)))
    .replace(/[\s\-().]/g, '');
  if (digits.charAt(0) === '+') digits = digits.slice(1);
  if (digits.indexOf('880') === 0) digits = `0${digits.slice(3)}`;
  if (/^1[3-9]\d{8}$/.test(digits)) digits = `0${digits}`;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : '';
}

function isPositiveInt_(v) {
  return Number.isInteger(Number(v)) && Number(v) > 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function alert_(msg) {
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (err) {
    console.log(msg); // run from the script editor: shown in the execution log
  }
}
