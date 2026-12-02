// SSLCommerz sends the customer here (form POST) after a successful payment.
// The payment is checked with SSLCommerz before anything is believed; then the
// customer goes to their tracking page, or back to the thank-you page if the
// Sheet still has to look at it.

import type { APIRoute } from 'astro';
import { recordPayment, readForm } from '../../../lib/online-payment';

export const prerender = false;

export const POST: APIRoute = async ({ request, url, redirect }) => {
  const form = await readForm(request);
  const thanks = new URLSearchParams(url.search);
  const back = (state: string) => {
    thanks.set('paystate', state);
    return redirect(`/thanks/?${thanks}`, 303);
  };

  try {
    const result = await recordPayment(String(form.val_id ?? ''));
    if (!result.ok) return back(result.reason === 'not_paid' ? 'failed' : 'check');
    if (result.confirmed && result.trackingId) {
      return redirect(`/track/?t=${encodeURIComponent(result.trackingId)}&paid=1`, 303);
    }
    return back('check'); // paid, but Shakil has to look at it (amount, risk, status)
  } catch (err) {
    console.error('Payment success callback failed', err);
    return back('check');
  }
};

// Someone opening the link again later: nothing to verify, show the order page.
export const GET: APIRoute = ({ url, redirect }) => redirect(`/thanks/${url.search}`, 303);
