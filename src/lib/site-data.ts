// What the public site shows: the kits (database, src/lib/kits.ts), and their
// prices, the payment details and the shop settings (Google Sheet). Server-only.
//
// The Sheet is slow (1–3 s) and has daily limits, so the last copy of all this is
// kept in memory and in Cloudflare KV (SITE_CACHE). A copy older than FRESH_MS is
// still served at once while a fresh one is fetched in the background, so a price
// changed in the Sheet shows on the site within a few minutes. Changes made on
// the admin page are fetched at once (refreshSiteData).

import { env, waitUntil } from 'cloudflare:workers';
import { postToSheet, sheetConfigured } from './sheet';
import { readKits } from './kits';
import type { Product } from '../data/products';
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

export type SiteData = { kits: Product[]; prices: Prices; payments: PaymentInfo | null; shop: Shop };

const KEY = 'site-data-v2';
// 3 minutes keeps KV writes under the free plan's 1,000 a day even with steady traffic.
const FRESH_MS = 3 * 60 * 1000;
const RETRY_MS = 60 * 1000; // after a read that could not get everything
const READ_MS = 30 * 1000; // longer than a read takes

// at: when the read started. complete: false = the Sheet or the database could
// not be read, so that part is from an older copy, or missing.
type Entry = { at: number; complete: boolean; data: SiteData };
let memory: Entry | null = null;
let lastRead = 0; // when this server last started a read

const EMPTY: SiteData = { kits: [], prices: {}, payments: null, shop: site.defaults };

const fresh = (e: Entry) => Date.now() - e.at < (e.complete ? FRESH_MS : RETRY_MS);

export async function getSiteData(): Promise<SiteData> {
  if (memory && fresh(memory)) return memory.data;

  const stored = await readKv();
  if (stored && (!memory || stored.at > memory.at)) memory = stored;
  // Nothing stored yet (first visit after a deploy): wait for the Sheet once.
  if (!memory) return (await refresh()).data;
  // One visitor at a time fetches the new copy.
  if (!fresh(memory) && Date.now() - lastRead > READ_MS) waitUntil(refresh());
  return memory.data;
}

// The kits customers see. The admin page reads the database itself.
export const getKits = async () => (await getSiteData()).kits.filter((k) => k.active);

export const getPrices = async () => (await getSiteData()).prices;

// Contact details and pre-order terms, for every page that shows them.
export const getShop = async () => (await getSiteData()).shop;

// Call after a change on the admin page, so the site shows it soon.
export const refreshSiteData = () => waitUntil(refresh());

// Sent to the Sheet so it can add a Prices row for any kit it does not list yet.
export const kitList = (kits: Product[]) => kits.map((k) => ({ code: k.code, name: k.name }));

// The ways to pay the advance that the site offers right now. Shakil turns
// them on and off in the Sheet's Settings tab:
// - online: while SSLCommerz is set up
// - bkash, nagad, rocket: while that wallet's number is filled in
// - qr: while the "Bangla QR text" is a valid Bangla QR (and site.banglaQr is on)
// - bank: while "Bank account number" is filled in
// Without the Sheet's details (not reachable, no copy yet, local development),
// or with none filled in, the wallets and bank are offered as before and the
// thank-you page says "we will call you with the number", so orders never stop.
export async function availablePayments(): Promise<PaymentMethod[]> {
  const { payments } = await getSiteData();
  const filled = (v: string | null | undefined) => typeof v === 'string' && v.trim() !== '';
  const offered = PAYMENT_METHODS.filter((m) => {
    if (m === 'online') return sslcommerzConfigured();
    if (m === 'qr') return site.banglaQr && parseBanglaQr(payments?.qr?.payload).qr !== null;
    if (!payments) return true;
    return m === 'bank' ? filled(payments.bank?.accountNumber) : filled(payments[m]?.number);
  });
  return offered.length ? offered : PAYMENT_METHODS.filter((m) => m !== 'online' && m !== 'qr');
}

// Reads everything again. Never fails: what cannot be read is kept from the last copy.
async function refresh(): Promise<Entry> {
  const at = Date.now();
  lastRead = at;
  let complete = true;
  const failed = (what: string) => (err: unknown) => {
    console.error(`Could not read ${what}`, err);
    complete = false;
    return null;
  };
  const kits = await readKits().catch(failed('the kits. In local development, run "npm run db:local" once'));
  const sheet = sheetConfigured() // not in local development without a Sheet
    ? await readSheet(kits ?? memory?.data.kits ?? []).catch(failed('prices and settings from the Sheet'))
    : null;

  // A read that started later may have finished first: that one is newer.
  if (memory && memory.at > at) return memory;
  memory = { at, complete, data: { ...(memory?.data ?? EMPTY), ...sheet, ...(kits && { kits }) } };
  if (complete) await env.SITE_CACHE.put(KEY, JSON.stringify(memory)).catch((err) => console.error('KV write failed', err));
  return memory;
}

async function readSheet(kits: Product[]): Promise<Omit<SiteData, 'kits'>> {
  const reply = await postToSheet({
    action: 'siteData',
    kits: kitList(kits),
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
  return { payments: parsePayments(reply.payments), prices: parsePrices(reply.prices), shop: parseShop(reply.settings) };
}

async function readKv(): Promise<Entry | null> {
  try {
    const e = await env.SITE_CACHE.get<Entry>(KEY, 'json');
    if (!e || typeof e.at !== 'number' || !e.data) return null;
    // Copies stored before kits had more photos.
    const kits = e.data.kits.map((k) => ({ ...k, morePhotos: k.morePhotos ?? [] }));
    return { ...e, data: { ...e.data, kits } };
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
