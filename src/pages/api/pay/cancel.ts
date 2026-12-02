// SSLCommerz sends the customer here (form POST) when they cancel the payment.

import { backToThanks } from '../../../lib/online-payment';

export const prerender = false;
export const POST = backToThanks('cancelled');
export const GET = backToThanks('cancelled');
