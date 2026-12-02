// Verifies an SSLCommerz payment and records it in the Sheet. Used by the
// customer's return (/api/pay/success) and by SSLCommerz's own call
// (/api/pay/ipn): whichever comes first confirms the order, and the Sheet
// treats the second as a repeat. Server-only.

import type { APIRoute } from 'astro';
import { verifyPayment, type VerifiedPayment } from './sslcommerz';
import { postToSheet } from './sheet';
import { forgetAttempt } from './payment-attempts';

export type RecordResult =
  | { ok: true; payment: VerifiedPayment; confirmed: boolean; trackingId: string | null }
  | { ok: false; reason: 'not_paid' | 'sheet' };

export async function recordPayment(valId: string): Promise<RecordResult> {
  const payment = await verifyPayment(valId);
  if (!payment) return { ok: false, reason: 'not_paid' };
  const reply = await postToSheet({ action: 'onlinePaid', payment });
  if (!reply.ok) {
    console.error('Sheet did not record the online payment', payment, reply.error);
    return { ok: false, reason: 'sheet' };
  }
  // The Sheet has it now: the safety net no longer needs to look for it.
  await forgetAttempt(payment.tranId).catch((err) => console.error('Could not forget payment attempt', err));
  return {
    ok: true,
    payment,
    confirmed: Boolean(reply.confirmed),
    trackingId: typeof reply.trackingId === 'string' ? reply.trackingId : null,
  };
}

// Reads the POSTed form (SSLCommerz sends application/x-www-form-urlencoded).
export async function readForm(request: Request): Promise<Record<string, string>> {
  try {
    const form = await request.formData();
    return Object.fromEntries([...form].map(([k, v]) => [k, String(v)]));
  } catch {
    return {};
  }
}

// Sends the customer back to their thank-you page (its details are in the
// callback URL's query string) with a result for the page to show.
export const backToThanks =
  (state: string): APIRoute =>
  ({ url, redirect }) => {
    const thanks = new URLSearchParams(url.search);
    thanks.set('paystate', state);
    return redirect(`/thanks/?${thanks}`, 303);
  };
