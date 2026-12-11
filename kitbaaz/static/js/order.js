// The pre-order form (templates/order.html): live totals, instant error
// messages, and sending without leaving the page.
import { validateOrder, orderTotals, formatTk } from './rules.js';

const SERVER_ERRORS = {
  bad_request: 'ফর্মটি পড়া যায়নি। আবার চেষ্টা করুন।',
  invalid: 'কিছু তথ্য ঠিক নেই। আবার দেখে জমা দিন।',
  spam: 'যাচাই করা যায়নি। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।',
  closed: 'প্রি-অর্ডার এখন বন্ধ আছে, তাই অর্ডারটি নেওয়া হয়নি।',
  unavailable: 'এই মুহূর্তে অর্ডার নেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা আমাদের ফোন করুন।',
  server: 'অর্ডারটি জমা দেওয়া যায়নি। একটু পরে আবার চেষ্টা করুন, অথবা আমাদের ফোন করুন।',
};
const NETWORK_ERROR = 'ইন্টারনেট সংযোগে সমস্যা। সংযোগ দেখে আবার চেষ্টা করুন।';

const form = document.querySelector('#order-form');
const alertBox = document.querySelector('#form-alert');

if (form && alertBox) {
  const kits = JSON.parse(form.dataset.kits ?? '[]');
  const advancePercent = Number(form.dataset.advance);
  const submit = form.querySelector('#submit');
  const kitSelect = form.querySelector('#kit');
  const qtySelect = form.querySelector('#quantity');
  const params = new URLSearchParams(location.search);

  const showAlert = (msg) => {
    alertBox.textContent = msg ?? '';
    alertBox.hidden = !msg;
    if (msg) alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Pre-select the kit from /order/?kit=qe001, and show errors from a no-JS post.
  const wanted = params.get('kit');
  if (wanted && kits.some((k) => k.slug === wanted)) kitSelect.value = wanted;
  const serverError = params.get('error');
  if (serverError) showAlert(SERVER_ERRORS[serverError] ?? SERVER_ERRORS.server);

  const updateSummary = () => {
    const kit = kits.find((k) => k.slug === kitSelect.value);
    if (!kit) return;
    const t = orderTotals(kit.price, Number(qtySelect.value), advancePercent);
    document.querySelector('#sum-total').textContent = formatTk(t.total);
    document.querySelector('#sum-advance').textContent = formatTk(t.advance);
    document.querySelector('#sum-balance').textContent = formatTk(t.balance);
  };
  kitSelect.addEventListener('change', updateSummary);
  qtySelect.addEventListener('change', updateSummary);
  updateSummary();

  const showErrors = (errors) => {
    let firstInvalid = null;
    form.querySelectorAll('.field__error').forEach((el) => {
      const field = el.id.replace('err-', '');
      const msg = errors[field];
      el.textContent = msg ?? '';
      el.hidden = !msg;
      const input = form.querySelector(`[name="${field}"]`);
      if (input) {
        input.toggleAttribute('aria-invalid', Boolean(msg));
        if (msg) input.setAttribute('aria-describedby', el.id);
        if (msg && !firstInvalid) firstInvalid = input;
      }
    });
    firstInvalid?.focus();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showAlert(null);

    const data = Object.fromEntries(new FormData(form));
    const { errors } = validateOrder(
      data,
      kits.map((k) => k.slug),
    );
    showErrors(errors);
    if (Object.keys(errors).length > 0) return;

    submit.disabled = true;
    submit.textContent = 'জমা হচ্ছে…';
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { accept: 'application/json' },
      });
      const result = await res.json();
      if (result.ok) {
        location.assign(result.redirect);
        return;
      }
      if (result.fieldErrors) showErrors(result.fieldErrors);
      showAlert(result.message ?? SERVER_ERRORS.server);
    } catch {
      showAlert(NETWORK_ERROR);
    }
    submit.disabled = false;
    submit.textContent = 'প্রি-অর্ডার জমা দিন';
    window.turnstile?.reset();
  });
}
