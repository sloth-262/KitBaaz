// SSLCommerz sends the customer here (form POST) when the payment failed.
// Nothing is recorded: the customer can try again from the thank-you page.

import { backToThanks } from '../../../lib/online-payment';

export const prerender = false;
export const POST = backToThanks('failed');
export const GET = backToThanks('failed');
