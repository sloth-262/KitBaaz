// What the website reads from the Google Sheet: kit prices (Prices tab),
// payment details and shop settings (Settings tab). Server-only.
//
// The Sheet is slow (1–3 s) and has daily limits, so the last copy is kept in
// memory and in Cloudflare KV (SITE_CACHE). A copy older than FRESH_MS is still
// served at once while a fresh one is fetched in the background, so a price
// changed in the Sheet shows on the site within a few minutes. Changes made on
// the admin page are fetched at once (refreshSiteData).

import { env, waitUntil } from 'cloudflare:workers';
import { postToSheet, sheetConfigured } from './sheet';
import { products } from '../data/products';
import { parseBanglaQr } from './bangla-qr';
import { normalizePhone, PAYMENT_METHODS, type PaymentMethod } from './order';
import { site, type Shop } from '../data/site';
import { sslcommerzConfigured } from './sslcommerz';

export type WalletInfo = { number: string | null };
export type BankInfo = {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  branch: string | null;
  routing: string | null;
  cardNumber: string | null;
};
// qr.payload: the text of Shakil's Bangla QR (src/lib/bangla-qr.ts). Missing in
// copies cached before Bangla QR was added.
export type QrInfo = { payload: string | null };
export type PaymentInfo = { bkash: WalletInfo; nagad: WalletInfo; rocket: WalletInfo; qr?: QrInfo; bank: BankInfo };
export type Prices = Record<string, number>; // kit code -> price in Tk

// shop is missing in copies cached before it was added.
export type SiteData = { payments: PaymentInfo | null; prices: Prices; shop?: Shop };

const KEY = 'site-data-v1';
// 3 minutes keeps KV writes under the free plan's 1,000 a day even with steady traffic.
const FRESH_MS = 3 * 60 * 1000;
const RETRY_MS = 60 * 1000; // after a failed read with nothing stored

type Entry = { at: number; data: SiteData };
let memory: Entry | null = null;
let refreshing: Promise<Entry | null> | null = null;

const EMPTY: SiteData = { payments: null, prices: {} };

export async function getSiteData(): Promise<SiteData> {
  if (!sheetConfigured()) return EMPTY; // local development without a Sheet
  if (memory && fresh(memory)) return memory.data;

  const stored = await readKv();
  if (stored && (!memory || stored.at > memory.at)) memory = stored;
  if (memory) {
    if (!fresh(memory)) waitUntil(refresh().then(() => undefined));
    return memory.data;
  }
  // Nothing stored yet (first visit after a deploy): wait for the Sheet once.
  return (await refresh())?.data ?? EMPTY;
}

export const getPrices = async () => (await getSiteData()).prices;

// Contact details and pre-order terms, for every page that shows them.
export const getShop = async (): Promise<Shop> => (await getSiteData()).shop ?? site.defaults;

// Call after changing the Sheet from the admin page, so the site shows it soon.
// A read that was already under way may have missed the change, so it is
// waited for and a new one started.
export function refreshSiteData(): void {
  if (!sheetConfigured()) return;
  waitUntil((refreshing ?? Promise.resolve(null)).then(() => refresh()).then(() => undefined));
}

// Sent to the Sheet so it can add a Prices row for any kit it does not list yet.
export const kitList = () => products.filter((p) => p.active).map((p) => ({ code: p.code, name: p.name }));

// The ways to pay the advance that the site offers right now. Shakil turns
// them on and off in the Sheet's Settings tab:
// - online: while SSLCommerz is set up
// - bkash, nagad, rocket: while that wallet's number is filled in
// - qr: while the "Bangla QR text" is a valid Bangla QR
// - bank: while "Bank account number" is filled in
// Without the Sheet's details (not reachable, no copy yet, local development),
// or with none filled in, the wallets and bank are offered as before and the
// thank-you page says "we will call you with the number", so orders never stop.
export async function availablePayments(): Promise<PaymentMethod[]> {
  const { payments } = await getSiteData();
  const filled = (v: string | null | undefined) => typeof v === 'string' && v.trim() !== '';
  const offered = PAYMENT_METHODS.filter((m) => {
    if (m === 'online') return sslcommerzConfigured();
    if (m === 'qr') return parseBanglaQr(payments?.qr?.payload).qr !== null;
    if (!payments) return true;
    return m === 'bank' ? filled(payments.bank?.accountNumber) : filled(payments[m]?.number);
  });
  return offered.length ? offered : PAYMENT_METHODS.filter((m) => m !== 'online' && m !== 'qr');
}

const fresh = (e: Entry) => Date.now() - e.at < FRESH_MS;

function refresh(): Promise<Entry | null> {
  refreshing ??= (async () => {
    try {
      const reply = await postToSheet({
        action: 'siteData',
        kits: kitList(),
        // Fills in the Settings rows the Sheet does not have yet (SITE_SETTINGS in Code.gs).
        settings: {
          'WhatsApp number': normalizePhone(site.defaults.whatsapp ?? '') ?? '',
          'Phone number': site.defaults.phone ?? '',
          'Messenger username': site.defaults.messengerUsername ?? '',
          'Contact email': site.defaults.email ?? '',
          'Pre-orders open': site.defaults.preorderOpen ? 'Yes' : 'No',
        },
      });
      if (!reply.ok) throw new Error(`Sheet rejected siteData: ${reply.error}`);
      const entry: Entry = {
        at: Date.now(),
        data: { payments: parsePayments(reply.payments), prices: parsePrices(reply.prices), shop: parseShop(reply.settings) },
      };
      memory = entry;
      await env.SITE_CACHE.put(KEY, JSON.stringify(entry)).catch((err) => console.error('KV write failed', err));
      return entry;
    } catch (err) {
      console.error('Could not read prices and payment details from the Sheet', err);
      // Keep the last good copy. With none, remember the failure for RETRY_MS so
      // every page does not wait for the Sheet again.
      memory ??= { at: Date.now() - FRESH_MS + RETRY_MS, data: EMPTY };
      return memory;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function readKv(): Promise<Entry | null> {
  try {
    const e = await env.SITE_CACHE.get<Entry>(KEY, 'json');
    return e && typeof e.at === 'number' && e.data ? e : null;
  } catch (err) {
    console.error('KV read failed', err);
    return null;
  }
}

function parsePrices(raw: unknown): Prices {
  const out: Prices = {};
  if (raw && typeof raw === 'object') {
    for (const [code, v] of Object.entries(raw)) {
      if (Number.isInteger(v) && (v as number) > 0) out[code.toUpperCase()] = v as number;
    }
  }
  return out;
}

// Anything the Sheet has wrong falls back to the default (numbers) or is left
// out (contacts), so a typing mistake cannot break a page or an order. A contact
// the Sheet has no row for yet keeps the default.
function parseShop(raw: unknown): Shop {
  const d = site.defaults;
  if (!raw || typeof raw !== 'object') return d; // the Sheet's script is older than the website
  const s = raw as Record<string, unknown>;
  const text = (v: unknown, ok: RegExp, missing: string | null) =>
    v === undefined ? missing : typeof v === 'string' && ok.test(v) ? v : null;
  const whole = (v: unknown, min: number, max: number) => {
    const n = Number(v ?? NaN);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const mobile = typeof s.whatsapp === 'string' ? normalizePhone(s.whatsapp) : null;
  const min = whole(s.daysMin, 1, 120);
  const max = whole(s.daysMax, 1, 120);
  return {
    whatsapp: s.whatsapp === undefined ? d.whatsapp : mobile ? `88${mobile}` : null,
    phone: text(s.phone, /^0\d{7,11}$/, d.phone),
    messengerUsername: text(s.messenger, /^[A-Za-z0-9.]{3,50}$/, d.messengerUsername),
    facebookUrl: text(s.facebook, /^https:\/\/([a-z]+\.)?(facebook|fb)\.com\/\S+$/i, d.facebookUrl),
    email: text(s.email, /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/, d.email),
    preorderOpen: typeof s.preorderOpen === 'boolean' ? s.preorderOpen : d.preorderOpen,
    advancePercent: whole(s.advancePercent, 10, 90) ?? d.advancePercent,
    deliveryDays: min !== null && max !== null && min <= max ? { min, max } : d.deliveryDays,
  };
}

const parsePayments = (raw: unknown): PaymentInfo | null =>
  raw && typeof raw === 'object' && 'bank' in raw ? (raw as PaymentInfo) : null;
