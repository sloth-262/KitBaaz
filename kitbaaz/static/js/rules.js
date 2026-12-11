// Order rules for instant error messages in the browser. The server has the
// same rules in kitbaaz/order.py and checks everything again: change both together.

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const BN_TO_EN = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };

export const toBnDigits = (value) => String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);

// 4500 -> "৳ ৪,৫০০"
export const formatTk = (amount) => `৳ ${toBnDigits(Math.round(amount).toLocaleString('en-IN'))}`;

export const toEnDigits = (s) => s.replace(/[০-৯]/g, (d) => BN_TO_EN[d]);

// online = SSLCommerz (confirmed automatically); the others are sent by hand and checked by Shakil.
export const PAYMENT_METHODS = ['online', 'bkash', 'nagad', 'rocket', 'qr', 'bank'];
export const MAX_QUANTITY = 5;

// Accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX, with spaces or dashes,
// in English or Bangla digits. Returns 01XXXXXXXXX, or null if invalid.
export function normalizePhone(raw) {
  let digits = toEnDigits(raw).replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('880')) digits = '0' + digits.slice(3);
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Reads raw form values, returns cleaned input and Bangla error messages.
export function validateOrder(raw, orderableKits) {
  const errors = {};

  const name = clean(raw.name, 80);
  if (name.length < 2) errors.name = 'আপনার নাম লিখুন।';

  const phoneRaw = clean(raw.phone, 30);
  const phone = normalizePhone(phoneRaw);
  if (!phone) errors.phone = 'সঠিক মোবাইল নম্বর লিখুন, যেমন ০১৭১২৩৪৫৬৭৮।';

  const district = clean(raw.district, 40);
  if (district.length < 2) errors.district = 'জেলার নাম লিখুন।';

  const address = clean(raw.address, 300);
  if (address.length < 10) errors.address = 'পূর্ণ ঠিকানা লিখুন (বাসা, রোড, এলাকা)।';

  const kit = clean(raw.kit, 40);
  if (!orderableKits.includes(kit)) errors.kit = 'একটি কিট বেছে নিন।';

  const quantity = Number(toEnDigits(String(raw.quantity ?? '')));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    errors.quantity = `পরিমাণ ১ থেকে ${toBnDigits(MAX_QUANTITY)}-এর মধ্যে হতে হবে।`;
  }

  const payment = clean(raw.payment, 10);
  if (!PAYMENT_METHODS.includes(payment)) errors.payment = 'অগ্রিম পেমেন্টের মাধ্যম বেছে নিন।';

  const note = clean(raw.note, 300);

  return { input: { name, phone: phone ?? phoneRaw, district, address, kit, quantity, payment, note }, errors };
}

export function orderTotals(unitPrice, quantity, advancePercent) {
  const total = unitPrice * quantity;
  const advance = Math.ceil((total * advancePercent) / 100);
  return { total, advance, balance: total - advance };
}

/* ---------------- payment claims (thank-you page) ---------------- */

// bKash, Nagad and Rocket transaction IDs are letters and digits, e.g. 9K3L2M1N0P.
const normalizeTrxId = (raw) => toEnDigits(raw).replace(/[\s\-]/g, '').toUpperCase();

// Bank references can contain dashes or slashes; keep them, drop spaces.
const normalizeBankRef = (raw) => toEnDigits(raw).replace(/\s/g, '').toUpperCase();

// Rocket account numbers are the mobile number plus one check digit (12 digits).
function normalizeRocket(raw) {
  const digits = toEnDigits(raw).replace(/[\s\-().]/g, '');
  return /^01[3-9]\d{9}$/.test(digits) ? digits : normalizePhone(raw);
}

export function validatePaymentClaim(raw) {
  const errors = {};
  const method = clean(raw.method, 10);
  const base = { orderId: clean(raw.orderId, 30).toUpperCase(), key: clean(raw.key, 40).toLowerCase() };

  // Bank transfers and Bangla QR payments (made from any bank or wallet app)
  // have IDs in many formats, and the sender is described in words.
  if (method === 'bank' || method === 'qr') {
    const qr = method === 'qr';
    const trxId = normalizeBankRef(clean(raw.trxId, 40));
    if (!/^[A-Z0-9][A-Z0-9/-]{3,29}$/.test(trxId)) {
      errors.trxId = qr
        ? 'পেমেন্টের পর অ্যাপে বা SMS-এ যে ট্রানজেকশন আইডি পেয়েছেন, সেটি লিখুন।'
        : 'ব্যাংকের রসিদ বা অ্যাপে থাকা ট্রানজেকশন / রেফারেন্স নম্বর লিখুন।';
    }
    const paidFrom = clean(raw.paidFrom, 80);
    if (paidFrom.length < 3 || /^[=+\-@]/.test(paidFrom)) {
      errors.paidFrom = qr
        ? 'কোন অ্যাপ থেকে আর কোন নম্বর বা অ্যাকাউন্ট থেকে পাঠিয়েছেন, লিখুন।'
        : 'যার অ্যাকাউন্ট থেকে পাঠিয়েছেন তার নাম আর ব্যাংকের নাম লিখুন।';
    }
    return { input: { ...base, trxId, paidFrom }, errors };
  }

  const trxId = normalizeTrxId(clean(raw.trxId, 40));
  if (!/^[A-Z0-9]{6,20}$/.test(trxId)) errors.trxId = 'সঠিক TrxID লিখুন (পেমেন্টের SMS-এ পাবেন)।';
  const paidFromRaw = clean(raw.paidFrom, 30);
  const paidFrom = method === 'rocket' ? normalizeRocket(paidFromRaw) : normalizePhone(paidFromRaw);
  if (!paidFrom) errors.paidFrom = 'যে নম্বর থেকে টাকা পাঠিয়েছেন, সেটি লিখুন।';
  return { input: { ...base, trxId, paidFrom: paidFrom ?? paidFromRaw }, errors };
}
