// SSLCommerz online payment (bKash, Nagad, Rocket, cards, internet banking).
// Server-only.
//
// 1. /api/pay/start asks SSLCommerz for a payment page for the order's advance
//    (the amount comes from the Sheet, never from the browser) and sends the
//    customer there.
// 2. SSLCommerz sends the customer back to /api/pay/success|fail|cancel, and
//    separately calls /api/pay/ipn from its server.
// 3. Success and IPN both look the payment up with SSLCommerz's validation API
//    using the store password, so a forged callback cannot confirm an order.
//    Only then is the Sheet told (action onlinePaid), which confirms the order.

import { SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD, SSLCOMMERZ_SANDBOX } from 'astro:env/server';
import { site } from '../data/site';

export const sslcommerzConfigured = () => Boolean(SSLCOMMERZ_STORE_ID && SSLCOMMERZ_STORE_PASSWORD);

const host = () =>
  SSLCOMMERZ_SANDBOX === 'true' ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com';

// tran_id = order ID + 4 random characters, a new one for every attempt, so
// a customer can try again after a failed payment.
export function newTranId(orderId: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${orderId}-${[...bytes].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')}`;
}

export function orderIdFromTranId(tranId: string): string | null {
  const m = /^(KB-[A-Z0-9-]{4,20})-[A-Z2-9]{4}$/.exec(tranId);
  return m ? m[1] : null;
}

export type PaymentOrder = {
  id: string;
  advanceDue: number;
  customer: string;
  phone: string;
  address: string;
  kit: string;
  quantity: number;
};

// Starts a payment. Returns the SSLCommerz page to send the customer to.
// SSLCommerz takes payments from ৳10 to ৳5,00,000.
export const MIN_PAYMENT = 10;

export async function startPayment(
  order: PaymentOrder,
  tranId: string,
  urls: { success: string; fail: string; cancel: string; ipn: string },
): Promise<string> {
  const district = order.address.split(',').pop()?.trim() || 'Dhaka';
  const form = new URLSearchParams({
    store_id: SSLCOMMERZ_STORE_ID!,
    store_passwd: SSLCOMMERZ_STORE_PASSWORD!,
    total_amount: order.advanceDue.toFixed(2),
    currency: 'BDT',
    tran_id: tranId,
    success_url: urls.success,
    fail_url: urls.fail,
    cancel_url: urls.cancel,
    ipn_url: urls.ipn,
    // The order form does not ask for an email, but SSLCommerz requires one,
    // so the shop's own email (site.ts) is sent: SSLCommerz's receipt then
    // goes to the shop. example.com (reserved, never delivered) until it is set.
    cus_name: order.customer.slice(0, 50),
    cus_email: site.email ?? 'no-reply@example.com',
    cus_add1: order.address.slice(0, 50),
    cus_city: district.slice(0, 50),
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: order.phone,
    shipping_method: 'NO',
    num_of_item: String(order.quantity),
    product_name: order.kit.slice(0, 100),
    product_category: 'STEM kit',
    product_profile: 'physical-goods',
    emi_option: '0',
    value_a: order.id,
  });

  const res = await fetch(`${host()}/gwprocess/v4/api.php`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => null)) as { status?: string; GatewayPageURL?: string; failedreason?: string } | null;
  if (data?.status !== 'SUCCESS' || !data.GatewayPageURL) {
    throw new Error(`SSLCommerz did not start the payment: ${data?.failedreason ?? `HTTP ${res.status}`}`);
  }
  return data.GatewayPageURL;
}

export type VerifiedPayment = {
  orderId: string;
  tranId: string;
  valId: string;
  amount: number;
  bankTranId: string;
  cardType: string;
  risky: boolean;
};

// Asks SSLCommerz whether val_id is a real, completed payment to this store.
// Returns null when it is not (failed, cancelled, unknown, or not in Taka).
export async function verifyPayment(valId: string): Promise<VerifiedPayment | null> {
  if (!sslcommerzConfigured() || !/^[A-Za-z0-9_-]{6,80}$/.test(valId)) return null;
  const q = new URLSearchParams({
    val_id: valId,
    store_id: SSLCOMMERZ_STORE_ID!,
    store_passwd: SSLCOMMERZ_STORE_PASSWORD!,
    v: '1',
    format: 'json',
  });
  const res = await fetch(`${host()}/validator/api/validationserverAPI.php?${q}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`SSLCommerz validation HTTP ${res.status}`);
  const v = (await res.json()) as Record<string, string | undefined>;

  // VALID = first check, VALIDATED = already checked before (IPN + browser both ask).
  if (v.status !== 'VALID' && v.status !== 'VALIDATED') return null;
  const tranId = String(v.tran_id ?? '');
  const orderId = orderIdFromTranId(tranId);
  if (!orderId) return null;
  // We always charge in Taka: amount is then the Taka paid (before SSLCommerz's fee).
  if (v.currency !== 'BDT') return null;
  const amount = Number(v.amount);
  if (!(amount > 0)) return null;
  return {
    orderId,
    tranId,
    valId,
    amount,
    bankTranId: String(v.bank_tran_id ?? ''),
    cardType: String(v.card_type ?? ''),
    risky: v.risk_level === '1',
  };
}

export type FoundPayment = { valId: string; status: string };

// Asks SSLCommerz for every payment made with this tran_id (the safety net,
// payment-sweep.ts). Statuses include VALID, VALIDATED, PENDING, FAILED,
// CANCELLED. An unknown tran_id gives an empty list.
export async function findPayments(tranId: string): Promise<FoundPayment[]> {
  if (!sslcommerzConfigured()) return [];
  const q = new URLSearchParams({
    tran_id: tranId,
    store_id: SSLCOMMERZ_STORE_ID!,
    store_passwd: SSLCOMMERZ_STORE_PASSWORD!,
    format: 'json',
  });
  const res = await fetch(`${host()}/validator/api/merchantTransIDvalidationAPI.php?${q}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`SSLCommerz transaction query HTTP ${res.status}`);
  const data = (await res.json()) as { APIConnect?: string; element?: { val_id?: string; status?: string }[] };
  if (data.APIConnect !== 'DONE') throw new Error(`SSLCommerz transaction query: ${data.APIConnect ?? 'no answer'}`);
  return (Array.isArray(data.element) ? data.element : [])
    .filter((e) => e && e.val_id)
    .map((e) => ({ valId: String(e.val_id), status: String(e.status ?? '').toUpperCase() }));
}
