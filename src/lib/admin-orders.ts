// Orders for the admin page: read from and changed in the Google Sheet through
// the Apps Script (ADMIN_ACTIONS_ in apps-script/Code.gs). Server-only.

import { postToSheet } from './sheet';
import { normalizePhone, toEnDigits } from './order';

export const STATUSES = [
  { id: 'Pre-order', label: 'প্রি-অর্ডার' },
  { id: 'Advance received', label: 'অগ্রিম পাওয়া গেছে' },
  { id: 'Ordered from supplier', label: 'ACEBOTT-এ অর্ডার করা' },
  { id: 'In transit', label: 'বাংলাদেশের পথে' },
  { id: 'Customs', label: 'কাস্টমসে' },
  { id: 'Out for delivery', label: 'কুরিয়ারে' },
  { id: 'Delivered', label: 'পৌঁছে গেছে' },
  { id: 'Review asked', label: 'রিভিউ চাওয়া হয়েছে' },
  { id: 'Cancelled', label: 'বাতিল' },
] as const;
export const statusLabel = (id: string) => STATUSES.find((s) => s.id === id)?.label ?? id;

// The same list as the daily summary email (waitingFor_ in Code.gs).
export const TASKS = [
  { id: 'check', label: 'পেমেন্ট যাচাই করুন', hint: 'বিকাশ / নগদ / রকেট / ব্যাংক অ্যাপে টাকা মিলিয়ে দেখুন।' },
  { id: 'order', label: 'ACEBOTT থেকে অর্ডার করুন', hint: 'অগ্রিম পাওয়া গেছে, কিট এখনো অর্ডার করা হয়নি।' },
  { id: 'shipping', label: 'শিপিং ট্র্যাকিং নম্বর লিখুন', hint: 'ACEBOTT-এ অর্ডারের ৩ দিন পরেও নম্বর নেই।' },
  { id: 'customs', label: 'কাস্টমসে আছে', hint: 'ছাড় পেলে কুরিয়ার বুক করুন।' },
  { id: 'slow', label: 'অনেক দিন ধরে কুরিয়ারে', hint: 'কুরিয়ারের সাথে কথা বলুন।' },
  { id: 'unpaid', label: 'অগ্রিম আসেনি', hint: 'গ্রাহককে মনে করিয়ে দিন, অথবা অর্ডার বাতিল করুন।' },
  { id: 'review', label: 'রিভিউ চাওয়ার সময়', hint: 'WhatsApp-এ রিভিউ চেয়ে মেসেজ পাঠান।' },
] as const;

export const COURIERS = ['Steadfast', 'Pathao', 'RedX'] as const;

export type OrderRow = {
  id: string;
  date: string | null;
  customer: string;
  phone: string;
  kit: string;
  quantity: number;
  price: number;
  advanceDue: number;
  advancePaid: number;
  payment: string;
  trxId: string;
  trackingId: string;
  status: string;
  source: string;
  days: number;
  tasks: string[];
};

export const FIELDS = [
  'customer', 'phone', 'address', 'quantity', 'price', 'advanceDue', 'advancePaid', 'notes',
  'supplierOrder', 'shipTracking', 'courier', 'courierId', 'eta', 'status',
] as const;
export type Field = (typeof FIELDS)[number];

export type OrderDetail = {
  id: string;
  rev: string; // sent back with every change; see adminRev_ in Code.gs
  values: Record<Field, string>;
  date: string | null;
  deliveredAt: string | null;
  kit: string;
  balance: number;
  payment: string;
  trxId: string;
  paidFrom: string;
  claimedAt: string | null;
  trackingId: string;
  source: string;
  history: string[];
  message: string;
  whatsapp: string | null;
  defaultCourier: string;
  rowUrl: string;
  days: number;
  tasks: string[];
};

const FIELD_ERRORS: Record<Field, string> = {
  customer: 'নাম লিখুন (৮০ অক্ষরের মধ্যে)।',
  phone: 'সঠিক মোবাইল নম্বর লিখুন, যেমন 01712345678।',
  address: 'ঠিকানা লিখুন (৪০০ অক্ষরের মধ্যে)।',
  quantity: 'পরিমাণ ১ বা তার বেশি হতে হবে।',
  price: 'মোট দাম পূর্ণ সংখ্যায় লিখুন।',
  advanceDue: 'অগ্রিম পূর্ণ সংখ্যায় লিখুন, মোট দামের বেশি নয়।',
  advancePaid: 'টাকার পরিমাণ পূর্ণ সংখ্যায় লিখুন, মোট দামের বেশি নয়।',
  notes: 'নোট অনেক বড় হয়ে গেছে।',
  supplierOrder: 'নম্বরটি অনেক বড়।',
  shipTracking: 'নম্বরটি অনেক বড়।',
  courier: 'তালিকা থেকে কুরিয়ার বেছে নিন।',
  courierId: 'নম্বরটি অনেক বড়।',
  eta: 'সঠিক তারিখ দিন।',
  status: 'তালিকা থেকে স্ট্যাটাস বেছে নিন।',
};

export type Result = { ok: true } | { ok: false; message: string; fields: Partial<Record<Field, string>> };

export async function listOrders(): Promise<OrderRow[]> {
  const reply = await postToSheet({ action: 'adminOrders' });
  if (!reply.ok || !Array.isArray(reply.orders)) throw sheetError(reply.error);
  return reply.orders as OrderRow[];
}

export async function getOrder(orderId: string): Promise<OrderDetail | null> {
  const reply = await postToSheet({ action: 'adminOrder', orderId });
  if (reply.error === 'not_found') return null;
  if (!reply.ok || !reply.order) throw sheetError(reply.error);
  return reply.order as OrderDetail;
}

// Saves the fields that are in the form; the Sheet skips those that did not change.
export async function updateOrder(orderId: string, form: FormData): Promise<Result> {
  const changes: Partial<Record<Field, string>> = {};
  for (const field of FIELDS) {
    const raw = form.get(field);
    if (typeof raw === 'string') changes[field] = cleanField(field, raw);
  }
  return result(await postToSheet({ action: 'adminUpdate', orderId, rev: String(form.get('rev') ?? ''), changes }));
}

export async function bookCourier(orderId: string, form: FormData): Promise<Result> {
  if (form.get('confirm') !== 'yes') {
    return { ok: false, message: 'বুক করার আগে "মিলিয়ে দেখেছি" ঘরে টিক দিন।', fields: {} };
  }
  const courier = String(form.get('courier') ?? '');
  // Longer wait: the Sheet asks the courier before it answers.
  return result(await postToSheet({ action: 'adminBook', orderId, rev: String(form.get('rev') ?? ''), courier }, 60_000));
}

function cleanField(field: Field, raw: string): string {
  const text = raw.replace(/\r\n/g, '\n').trim();
  if (field === 'phone') return normalizePhone(text) ?? text;
  if (['quantity', 'price', 'advanceDue', 'advancePaid'].includes(field)) return toEnDigits(text).replace(/[,\s৳]/g, '');
  return text;
}

function result(reply: Awaited<ReturnType<typeof postToSheet>>): Result {
  if (reply.ok) return { ok: true };
  const fields: Partial<Record<Field, string>> = {};
  if (Array.isArray(reply.fields)) for (const f of reply.fields as Field[]) fields[f] = FIELD_ERRORS[f];
  const detail = typeof reply.detail === 'string' && reply.detail ? ` (${reply.detail})` : '';
  const messages: Record<string, string> = {
    invalid: 'কিছু তথ্য ঠিক নেই। কিছুই সেভ হয়নি।',
    changed: 'এই পাতা খোলার পর অর্ডারটি বদলে গেছে, তাই সেভ করা হয়নি। নতুন তথ্য দেখে আবার করুন।',
    busy: 'শিট এখন ব্যস্ত। এক মিনিট পরে আবার চেষ্টা করুন।',
    not_ready: `এই অর্ডার এখন বুক করা যাবে না${detail}।`,
    courier_refused: `কুরিয়ার বুকিং নেয়নি${detail}।`,
  };
  const message = messages[String(reply.error)];
  if (!message) throw sheetError(reply.error);
  return { ok: false, message, fields };
}

// The old Apps Script does not know the admin actions and answers as if it got a
// broken order.
export class OldScriptError extends Error {}
export const sheetError = (error: unknown) =>
  error === 'missing_order' ? new OldScriptError('Apps Script is not updated') : new Error(`Sheet refused: ${error}`);

export const loadProblem = (err: unknown) =>
  err instanceof OldScriptError
    ? 'Google Sheet-এর স্ক্রিপ্ট পুরোনো। নতুন Code.gs বসিয়ে আবার Deploy করুন (apps-script/README.md)।'
    : 'Google Sheet থেকে তথ্য আনা যায়নি। একটু পরে পাতাটি রিফ্রেশ করুন।';

/* ---------------- dates ---------------- */

export const bnDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(iso)) : '';
export const bnDateTime = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' }).format(new Date(iso))
    : '';
