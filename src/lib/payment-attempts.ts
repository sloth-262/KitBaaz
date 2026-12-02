// Open SSLCommerz payment attempts, kept in KV (SITE_CACHE) for the payment
// safety net (payment-sweep.ts). Server-only.

import { env } from 'cloudflare:workers';

const PREFIX = 'pay:';

type Attempt = { orderId: string; startedAt: number };

export async function rememberAttempt(tranId: string, orderId: string): Promise<void> {
  const meta: Attempt = { orderId, startedAt: Date.now() };
  // Expires by itself in 3 days, in case it is never cleaned up.
  await env.SITE_CACHE.put(PREFIX + tranId, '', { expirationTtl: 3 * 24 * 60 * 60, metadata: meta });
}

export async function forgetAttempt(tranId: string): Promise<void> {
  await env.SITE_CACHE.delete(PREFIX + tranId);
}

export async function openAttempts(): Promise<{ tranId: string; orderId: string; startedAt: number }[]> {
  const { keys } = await env.SITE_CACHE.list<Attempt>({ prefix: PREFIX });
  return keys.map((k) => ({
    tranId: k.name.slice(PREFIX.length),
    orderId: String(k.metadata?.orderId ?? ''),
    startedAt: Number(k.metadata?.startedAt) || 0,
  }));
}
