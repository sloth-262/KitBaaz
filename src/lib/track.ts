// Order tracking for the customer's tracking page (/track). Server-only.
//
// The Tracking ID is made by the Sheet when Shakil confirms the advance
// (Status "Advance received"), and sent to the customer in the WhatsApp draft.
// The Sheet answers with the order's status, dates and tracking numbers only:
// never the name, phone or address.

import { postToSheet, sheetConfigured } from './sheet';

export type Courier = 'Steadfast' | 'Pathao' | 'RedX';

export type TrackedOrder = {
  orderId: string;
  trackingId: string;
  kit: string;
  quantity: number;
  status: string;
  history: { status: string; date: string }[];
  price: number;
  advancePaid: number;
  balance: number;
  eta: { from: string; to: string; typed: boolean } | null;
  deliveredAt: string | null;
  shipTracking: string | null;
  courier: Courier | null;
  courierId: string | null;
};

// "h5rt j8f9", "H5RT-J8F9" -> "H5RTJ8F9". null if it cannot be a Tracking ID.
export function normalizeTrackingId(raw: string | null | undefined): string | null {
  const id = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-HJKMNP-Z2-9]{8}$/.test(id) ? id : null;
}

export const formatTrackingId = (id: string) => `${id.slice(0, 4)}-${id.slice(4)}`;

// The Sheet takes 1-3 s, so answers are kept for a minute. A customer who
// refreshes sees changes within a minute; every other visit is instant.
const CACHE_MS = 60 * 1000;
const cache = new Map<string, { at: number; order: TrackedOrder | null }>();

export async function getTracking(id: string): Promise<TrackedOrder | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.order;

  if (!sheetConfigured() && import.meta.env.DEV) return id === 'DEMQ2PXK' ? demoOrder() : null;

  const reply = await postToSheet({ action: 'track', trackingId: id });
  let order: TrackedOrder | null = null;
  if (reply.ok) order = reply.order as TrackedOrder;
  else if (reply.error !== 'not_found') throw new Error(`Sheet rejected track: ${reply.error}`);

  if (cache.size > 500) cache.clear();
  cache.set(id, { at: Date.now(), order });
  return order;
}

// Local development without a Sheet: /track/?t=DEMQ2PXK shows this.
function demoOrder(): TrackedOrder {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
  return {
    orderId: 'KB-DEV-0001',
    trackingId: 'DEMQ-2PXK',
    kit: 'স্মার্ট হোম কিট (QE001)',
    quantity: 1,
    status: 'Customs',
    history: [
      { status: 'Advance received', date: day(-9) },
      { status: 'Ordered from supplier', date: day(-8) },
      { status: 'In transit', date: day(-5) },
      { status: 'Customs', date: day(-1) },
    ],
    price: 4500,
    advancePaid: 2250,
    balance: 2250,
    eta: { from: day(1), to: day(5), typed: false },
    deliveredAt: null,
    shipTracking: 'YT2433100012345',
    courier: null,
    courierId: null,
  };
}
