// "Pay now" on the thank-you page: starts an SSLCommerz payment for the
// order's advance and sends the customer to SSLCommerz's payment page.

import type { APIRoute } from 'astro';
import { ORDER_ID_PATTERN } from '../../../lib/order';
import { claimKeyMatches } from '../../../lib/claim-key';
import { postToSheet, linkSecret } from '../../../lib/sheet';
import { sslcommerzConfigured, startPayment, newTranId, MIN_PAYMENT, type PaymentOrder } from '../../../lib/sslcommerz';
import { readForm } from '../../../lib/online-payment';
import { rememberAttempt } from '../../../lib/payment-attempts';

export const prerender = false;

export const POST: APIRoute = async ({ request, url, redirect }) => {
  const form = await readForm(request);
  const orderId = String(form.orderId ?? '').toUpperCase();
  const key = String(form.key ?? '').toLowerCase();
  // Where to come back to: the same thank-you page, with a result added.
  const back = (state: string) => {
    const q = new URLSearchParams(form.back && form.back.startsWith('?') ? form.back.slice(1) : '');
    q.set('paystate', state);
    return redirect(`/thanks/?${q}`, 303);
  };

  if (!sslcommerzConfigured()) return back('off');
  if (!ORDER_ID_PATTERN.test(orderId) || !(await claimKeyMatches(linkSecret(), orderId, key))) return back('bad_link');

  let order: (PaymentOrder & { status: string }) | null = null;
  try {
    const reply = await postToSheet({ action: 'paymentOrder', orderId });
    if (reply.ok) order = reply.order as PaymentOrder & { status: string };
  } catch (err) {
    console.error('Could not read the order for payment', err);
    return back('error');
  }
  if (!order) return back('bad_link');
  if (order.status !== 'Pre-order') return back(order.status === 'Cancelled' ? 'cancelled_order' : 'already_paid');
  if (!(order.advanceDue >= MIN_PAYMENT)) return back('error');

  // The customer comes back to these with a form POST from SSLCommerz. The
  // link details ride along so the thank-you page can be shown again.
  const thanks = new URLSearchParams(form.back && form.back.startsWith('?') ? form.back.slice(1) : '');
  const cb = (path: string) => `${url.origin}/api/pay/${path}?${thanks}`;
  const tranId = newTranId(orderId);
  try {
    const page = await startPayment(order, tranId, {
      success: cb('success'),
      fail: cb('fail'),
      cancel: cb('cancel'),
      ipn: `${url.origin}/api/pay/ipn`,
    });
    // For the safety net (payment-sweep.ts), in case both SSLCommerz callbacks get lost.
    await rememberAttempt(tranId, orderId).catch((err) => console.error('Could not remember payment attempt', err));
    return redirect(page, 303);
  } catch (err) {
    console.error('SSLCommerz start failed', orderId, err);
    return back('error');
  }
};
