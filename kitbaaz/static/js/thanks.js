// The thank-you page (templates/thanks.html). The order's details are in the
// page address, which the customer can keep and open again later.
import { formatTk, toBnDigits, validatePaymentClaim } from './rules.js';
import { parseBanglaQr, qrForPayment } from './bangla-qr.js';

const root = document.querySelector('#thanks');
const page = JSON.parse(root.dataset.page ?? '{}'); // { payments, kits, whatsapp }
const p = new URLSearchParams(location.search);
const id = p.get('id');
const money = (key) => {
  const n = Number(p.get(key));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const total = money('total');
const advance = money('advance');
const set = (sel, text) => (document.querySelector(sel).textContent = text);

if (id && /^[A-Z0-9-]{4,30}$/.test(id)) {
  set('#order-id', id);
  const kit = page.kits[p.get('kit') ?? ''];
  const qty = Number(p.get('qty'));
  if (kit) set('#order-kit', Number.isInteger(qty) && qty > 0 ? `${kit} · ${toBnDigits(qty)}টি` : kit);
  document.querySelector('#order-box').hidden = false;

  if (total && advance && advance <= total) {
    set('#amt-total', formatTk(total));
    set('#amt-advance', formatTk(advance));
    set('#amt-balance', formatTk(total - advance));
    document.querySelector('#amounts').hidden = false;
  }

  const method = p.get('pay') ?? '';
  const pay = page.payments[method];
  if (pay && method !== 'online') showPaymentDetails(method, pay);

  const wa = document.querySelector('#wa-link');
  if (wa && page.whatsapp) {
    wa.href = `https://wa.me/${page.whatsapp}?text=${encodeURIComponent(`আমার অর্ডার নম্বর ${id}।`)}`;
  }

  const key = p.get('k');
  const validKey = key && /^[0-9a-f]{12}$/.test(key) ? key : null;
  if (method === 'online') setUpOnline(id, validKey);
  else if (validKey) setUpClaim(id, validKey, method);
}

// Where to send the advance. The numbers and bank details are kept in the
// Sheet and fetched here; if that fails, the customer is told we will call.
async function showPaymentDetails(method, pay) {
  const fallback = `আপনি ${pay.labelBn} বেছে নিয়েছেন। পেমেন্টের নম্বর আমরা ফোন করে জানিয়ে দেব।`;
  const amount = advance ? `${formatTk(advance)} ` : '';
  set('#pay-how', 'পেমেন্টের তথ্য আনা হচ্ছে…');
  let info = null;
  try {
    const res = await fetch('/api/payment-info', { headers: { accept: 'application/json' } });
    const data = await res.json();
    if (data.ok) info = data.payments;
  } catch {
    // network problem: fall back below
  }

  if (method === 'qr') {
    const { qr } = parseBanglaQr(info?.qr?.payload);
    if (!qr || !advance || !id) return set('#pay-how', fallback);
    set('#pay-how', `নিচের বাংলা QR-এ ${amount}পে করুন। যেকোনো ব্যাংক বা মোবাইল ব্যাংকিং অ্যাপ দিয়ে পে করা যাবে।`);
    await showQr(qrForPayment(qr, advance, id), qr.merchantName, id);
    return;
  }

  if (method === 'bank') {
    const b = info?.bank;
    if (!b?.bankName || !(b.accountNumber || b.cardNumber)) return set('#pay-how', fallback);
    set('#pay-how', `নিচের ব্যাংক অ্যাকাউন্টে ${amount}পাঠান:`);
    const dl = document.querySelector('#bank-details');
    const rows = [
      ['ব্যাংক', b.bankName],
      ['অ্যাকাউন্টের নাম', b.accountName],
      ['অ্যাকাউন্ট নম্বর', b.accountNumber],
      ['কার্ড নম্বর', b.cardNumber],
      ['শাখা', b.branch],
      ['রাউটিং নম্বর', b.routing],
    ];
    for (const [label, value] of rows) {
      if (!value) continue;
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      dl.append(dt, dd);
    }
    dl.hidden = false;
    return;
  }

  const number = info?.[method]?.number;
  if (!number) return set('#pay-how', fallback);
  set('#pay-how', `${pay.labelBn} নম্বর ${number}-এ ${amount}${pay.howBn ? pay.howBn + ' ' : ''}করুন।`);
}

// Online payment (SSLCommerz): a "Pay now" button, and what happened if the
// customer has just come back from SSLCommerz (?paystate=...).
function setUpOnline(orderId, key) {
  document.querySelector('#pay-ref').hidden = true;
  const box = document.querySelector('#paynow');
  const form = document.querySelector('#pay-form');
  const state = p.get('paystate') ?? '';
  const retry = 'এখন অনলাইনে পেমেন্ট শুরু করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা WhatsApp-এ জানান।';
  const states = {
    // [message, can pay again]
    failed: ['পেমেন্ট সম্পন্ন হয়নি, টাকা কাটা হয়নি। আবার চেষ্টা করুন বা অন্য মাধ্যম বেছে নিন।', true],
    cancelled: ['পেমেন্ট বাতিল করেছেন। প্রস্তুত হলে আবার চেষ্টা করুন।', true],
    check: ['পেমেন্টের তথ্য পেয়েছি। আমরা মিলিয়ে দেখে শীঘ্রই আপনাকে জানাব, আবার পে করবেন না।', false],
    already_paid: ['এই অর্ডারের অগ্রিম আগেই পাওয়া গেছে। ট্র্যাকিং আইডি আপনাকে পাঠানো হয়েছে।', false],
    cancelled_order: ['এই অর্ডারটি বাতিল করা হয়েছে। প্রশ্ন থাকলে আমাদের জানান।', false],
    bad_link: [retry, false],
    error: [retry, true],
    off: [retry, false],
  };
  const [message, canPay] = states[state] ?? ['', true];
  const alertBox = document.querySelector('#pay-state');
  alertBox.textContent = message;
  alertBox.hidden = !message;

  if (!key) {
    set('#pay-how', 'অনলাইনে পেমেন্টের লিংক আমরা WhatsApp-এ পাঠিয়ে দেব।');
    form.hidden = true;
  } else {
    set('#pay-how', advance ? `এখন অগ্রিম ${formatTk(advance)} অনলাইনে পে করুন।` : 'এখন অগ্রিম অনলাইনে পে করুন।');
    const back = new URLSearchParams(location.search);
    back.delete('paystate');
    form.orderId.value = orderId;
    form.key.value = key;
    form.back.value = `?${back}`;
    const button = document.querySelector('#pay-btn');
    if (advance) button.textContent = `${formatTk(advance)} পেমেন্ট করুন`;
    form.hidden = !canPay;
    form.addEventListener('submit', () => {
      button.disabled = true;
      button.textContent = 'পেমেন্ট পাতা খোলা হচ্ছে…';
    });
  }
  document.querySelector('#pay-note').hidden = !canPay;
  box.hidden = false;
}

// Draws the payment QR on the page and makes a PNG of it for "save image":
// most customers are on their phone and pay by picking the image from the
// gallery inside their banking app.
async function showQr(payload, merchantName, orderId) {
  const { encode } = await import('../vendor/uqr.js');
  const { data, size } = encode(payload, { ecc: 'M', border: 4 });
  let path = '';
  data.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x} ${y}h1v1h-1z`)));
  document.querySelector('#qr-code').innerHTML =
    `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;

  const scale = 12;
  const label = 56;
  const canvas = document.createElement('canvas');
  canvas.width = size * scale;
  canvas.height = size * scale + label;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  data.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect(x * scale, y * scale, scale, scale)));
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${orderId} · Tk ${advance}`, canvas.width / 2, size * scale + 20);

  const save = document.querySelector('#qr-save');
  save.href = canvas.toDataURL('image/png');
  save.download = `KitBaaz-${orderId}-QR.png`;
  if (merchantName) set('#qr-name', `প্রাপক: ${merchantName}`);
  set('#qr-amount', formatTk(advance));
  document.querySelector('#qr-box').hidden = false;
}

// "Paid already? Enter the TrxID" box. A bank's message has no phone number
// in it, so bank transfers ask for the reference number and the sender's
// name and bank instead.
function setUpClaim(orderId, key, method) {
  const box = document.querySelector('#claim');
  const form = document.querySelector('#claim-form');
  const done = document.querySelector('#claim-done');
  const alertBox = document.querySelector('#claim-alert');
  const submit = document.querySelector('#claim-submit');
  form.orderId.value = orderId;
  form.key.value = key;
  form.elements.namedItem('method').value = method; // form.method is the HTTP method
  const bank = method === 'bank';
  const submitText = bank ? 'তথ্য জমা দিন' : 'TrxID জমা দিন';
  if (bank) {
    set('#claim-title', 'টাকা পাঠিয়েছেন? ট্রানজেকশনের তথ্য দিন');
    set(
      '#claim-intro',
      'ব্যাংক অ্যাপ বা জমার রসিদে একটি ট্রানজেকশন / রেফারেন্স নম্বর থাকে। সেটি আর যার অ্যাকাউন্ট থেকে পাঠিয়েছেন তার নাম ও ব্যাংকের নাম দিন, আমরা ব্যাংক স্টেটমেন্টে মিলিয়ে দেখে অর্ডার নিশ্চিত করব। রসিদের ছবি থাকলে WhatsApp-এ পাঠাতে পারেন।',
    );
    set('#trxId-label', 'ট্রানজেকশন / রেফারেন্স নম্বর');
    set('#paidFrom-label', 'যার অ্যাকাউন্ট থেকে পাঠিয়েছেন (নাম ও ব্যাংক)');
    set('#claim-done-title', 'ধন্যবাদ! তথ্য পেয়েছি।');
    form.trxId.placeholder = 'রসিদ বা ব্যাংক অ্যাপে পাবেন';
    form.paidFrom.type = 'text';
    form.paidFrom.inputMode = 'text';
    form.paidFrom.maxLength = 80;
    form.paidFrom.placeholder = 'যেমন: রহিম উদ্দিন, ডাচ-বাংলা ব্যাংক';
    submit.textContent = submitText;
  } else if (method === 'qr') {
    set(
      '#claim-intro',
      'পেমেন্ট শেষ হলে অ্যাপে বা SMS-এ একটি ট্রানজেকশন আইডি পাবেন। সেটি আর কোন অ্যাপ ও নম্বর থেকে পে করেছেন তা দিন, আমরা মিলিয়ে দেখে অর্ডার নিশ্চিত করব।',
    );
    set('#trxId-label', 'ট্রানজেকশন আইডি');
    set('#paidFrom-label', 'কোন অ্যাপ ও নম্বর / অ্যাকাউন্ট থেকে পে করেছেন');
    form.trxId.placeholder = 'অ্যাপে বা SMS-এ পাবেন';
    form.paidFrom.type = 'text';
    form.paidFrom.inputMode = 'text';
    form.paidFrom.maxLength = 80;
    form.paidFrom.placeholder = 'যেমন: বিকাশ 01712345678';
  } else if (method === 'rocket') {
    set('#paidFrom-label', 'যে রকেট নম্বর থেকে টাকা পাঠিয়েছেন');
    form.paidFrom.placeholder = '01XXXXXXXXXX';
  }
  box.hidden = false;

  const showAlert = (msg) => {
    alertBox.textContent = msg ?? '';
    alertBox.hidden = !msg;
  };
  const showErrors = (errors) => {
    let first = null;
    for (const field of ['trxId', 'paidFrom']) {
      const msg = errors[field];
      const el = document.querySelector(`#claim-err-${field}`);
      const input = form.elements.namedItem(field);
      el.textContent = msg ?? '';
      el.hidden = !msg;
      input.toggleAttribute('aria-invalid', Boolean(msg));
      if (msg) input.setAttribute('aria-describedby', el.id);
      if (msg && !first) first = input;
    }
    first?.focus();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showAlert(null);
    const data = Object.fromEntries(new FormData(form));
    const { errors } = validatePaymentClaim(data);
    showErrors(errors);
    if (Object.keys(errors).length > 0) return;

    submit.disabled = true;
    submit.textContent = 'জমা হচ্ছে…';
    try {
      const res = await fetch('/api/payment', {
        method: 'POST',
        body: new FormData(form),
        headers: { accept: 'application/json' },
      });
      const result = await res.json();
      if (result.ok) {
        form.hidden = true;
        done.hidden = false;
      } else {
        if (result.fieldErrors) showErrors(result.fieldErrors);
        showAlert(result.message ?? 'তথ্যটি জমা দেওয়া যায়নি। আবার চেষ্টা করুন।');
      }
    } catch {
      showAlert('ইন্টারনেট সংযোগে সমস্যা। সংযোগ দেখে আবার চেষ্টা করুন।');
    }
    submit.disabled = false;
    submit.textContent = submitText;
  });

  document.querySelector('#claim-again').addEventListener('click', () => {
    done.hidden = true;
    form.hidden = false;
    form.trxId.focus();
  });
}
