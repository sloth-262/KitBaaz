// SSLCommerz's server tells us about a payment here (IPN), even when the
// customer closes the browser before coming back. Answers 200 once the
// payment is handled; anything else makes SSLCommerz try again later.

import type { APIRoute } from 'astro';
import { recordPayment, readForm } from '../../../lib/online-payment';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const form = await readForm(request);
  // Failed / cancelled / expired payments need nothing from us.
  if (form.status !== 'VALID' || !form.val_id) return new Response('ignored', { status: 200 });
  try {
    const result = await recordPayment(form.val_id);
    if (!result.ok && result.reason === 'sheet') return new Response('retry later', { status: 503 });
    return new Response('ok', { status: 200 });
  } catch (err) {
    console.error('IPN failed', err);
    return new Response('retry later', { status: 503 });
  }
};
