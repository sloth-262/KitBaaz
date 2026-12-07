// Prices and settings for the admin page: read from and changed in the Google
// Sheet through the Apps Script (ADMIN_ACTIONS_ in apps-script/Code.gs). Server-only.

import { postToSheet } from './sheet';
import { sheetError } from './admin-orders';
import { checkPassword } from './admin-auth';
import { kitList, refreshSiteData } from './site-data';
import { normalizePhone, toEnDigits } from './order';
import { site } from '../data/site';
import type { Product } from '../data/products';

export type SaveResult =
  | { ok: true; changed: number }
  | { ok: false; message: string; fields: Record<string, string> };

const failed = (message: string, fields: Record<string, string> = {}): SaveResult => ({ ok: false, message, fields });
const CHANGED = 'এই পাতা খোলার পর তথ্য বদলে গেছে, তাই কিছুই সেভ হয়নি। নতুন তথ্য দেখে আবার করুন।';
const INVALID = 'কিছু তথ্য ঠিক নেই, তাই কিছুই সেভ হয়নি। লাল লেখাগুলো দেখুন।';
const BUSY = 'শিট এখন ব্যস্ত। এক মিনিট পরে আবার চেষ্টা করুন।';

/* ---------------- prices ---------------- */

// What is typed in the Prices tab, by kit code. '' = price coming soon.
export async function loadPrices(kits: Product[]): Promise<Record<string, string>> {
  const reply = await postToSheet({ action: 'adminPrices', kits: kitList(kits) });
  if (!reply.ok || !reply.prices) throw sheetError(reply.error);
  return reply.prices as Record<string, string>;
}

// The form has price-CODE (typed) and was-CODE (what the page showed) for every
// kit. Only the changed ones are sent.
export async function savePrices(form: FormData, kits: Product[]): Promise<SaveResult> {
  const changes = kits.flatMap(({ code }) => {
    const typed = form.get(`price-${code}`);
    const from = form.get(`was-${code}`);
    if (typeof typed !== 'string' || typeof from !== 'string') return [];
    const to = toEnDigits(typed).replace(/[,\s৳]/g, '');
    return to === from.trim() ? [] : [{ code, from: from.trim(), to }];
  });
  if (!changes.length) return { ok: true, changed: 0 };
  const reply = await postToSheet({ action: 'adminSavePrices', changes });
  if (reply.ok) {
    refreshSiteData();
    return { ok: true, changed: changes.length };
  }
  const codes = Array.isArray(reply.fields) ? (reply.fields as string[]) : [];
  if (reply.error === 'invalid') {
    return failed(INVALID, Object.fromEntries(codes.map((c) => [c, 'পূর্ণ সংখ্যায় দাম লিখুন, যেমন 4500।'])));
  }
  if (reply.error === 'changed') return failed(CHANGED);
  if (reply.error === 'busy') return failed(BUSY);
  throw sheetError(reply.error);
}

/* ---------------- settings ---------------- */

type SettingField = {
  key: string;
  label: string;
  hint?: string;
  error: string;
  kind?: 'number' | 'tel' | 'text' | 'long';
  options?: { value: string; label: string }[];
};
type SettingGroup = { id: string; title: string; lead?: string; needsPassword?: boolean; fields: SettingField[] };

const DAYS_ERROR = '১ থেকে ১২০-এর মধ্যে লিখুন; সর্বোচ্চ দিন সর্বনিম্নের চেয়ে কম হবে না।';
const MOBILE_ERROR = 'সঠিক মোবাইল নম্বর লিখুন, যেমন 01712345678।';

// The same keys as ADMIN_SETTINGS_ in Code.gs, which checks every value again.
export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'preorder',
    title: 'প্রি-অর্ডার',
    lead: 'নতুন অর্ডারে খাটবে। আগের অর্ডারের টাকার হিসাব বদলাবে না।',
    fields: [
      {
        key: 'preorderOpen',
        label: 'নতুন অর্ডার নেওয়া',
        error: 'তালিকা থেকে বেছে নিন।',
        options: [
          { value: 'Yes', label: 'চালু' },
          { value: 'No', label: 'বন্ধ (ওয়েবসাইট নতুন অর্ডার নেবে না)' },
        ],
      },
      { key: 'advancePercent', label: 'অগ্রিম (%)', kind: 'number', error: '১০ থেকে ৯০-এর মধ্যে লিখুন।' },
      { key: 'daysMin', label: 'ডেলিভারি, সর্বনিম্ন দিন', kind: 'number', error: DAYS_ERROR },
      { key: 'daysMax', label: 'ডেলিভারি, সর্বোচ্চ দিন', kind: 'number', error: DAYS_ERROR },
    ],
  },
  {
    id: 'contact',
    title: 'যোগাযোগ',
    lead: 'ওয়েবসাইটে গ্রাহকেরা এগুলো দেখেন। কোনোটি না থাকলে খালি রাখুন।',
    fields: [
      { key: 'whatsapp', label: 'WhatsApp নম্বর', kind: 'tel', error: MOBILE_ERROR },
      { key: 'phone', label: 'ফোন নম্বর', kind: 'tel', error: 'সঠিক ফোন নম্বর লিখুন।' },
      { key: 'messenger', label: 'Messenger ইউজারনেম', hint: 'm.me/-এর পরের অংশ', error: 'শুধু ইংরেজি অক্ষর, সংখ্যা আর ডট (.)।' },
      { key: 'facebook', label: 'Facebook পেজের লিংক', hint: 'রিভিউ চাওয়ার মেসেজেও যায়', error: 'https://www.facebook.com/ দিয়ে শুরু হওয়া লিংক দিন।' },
      { key: 'email', label: 'ইমেইল', error: 'সঠিক ইমেইল লিখুন।' },
    ],
  },
  {
    id: 'payment',
    title: 'অগ্রিম নেওয়ার নম্বর ও অ্যাকাউন্ট',
    lead: 'গ্রাহকেরা এখানে টাকা পাঠান, তাই সেভ করার আগে প্রতিটি সংখ্যা মিলিয়ে দেখুন। কোনো নম্বর খালি রাখলে ওয়েবসাইটে সেই মাধ্যমটি দেখাবে না।',
    needsPassword: true,
    fields: [
      { key: 'bkash', label: 'বিকাশ নম্বর', kind: 'tel', error: MOBILE_ERROR },
      { key: 'nagad', label: 'নগদ নম্বর', kind: 'tel', error: MOBILE_ERROR },
      { key: 'rocket', label: 'রকেট নম্বর', kind: 'tel', hint: '১২ সংখ্যা: মোবাইল নম্বর + ১ সংখ্যা', error: 'সঠিক রকেট নম্বর লিখুন (১১ বা ১২ সংখ্যা)।' },
      { key: 'bankName', label: 'ব্যাংকের নাম', error: '১০০ অক্ষরের মধ্যে লিখুন।' },
      { key: 'accountName', label: 'অ্যাকাউন্টের নাম', error: '১০০ অক্ষরের মধ্যে লিখুন।' },
      { key: 'accountNumber', label: 'অ্যাকাউন্ট নম্বর', kind: 'number', error: 'শুধু সংখ্যা লিখুন।' },
      { key: 'branch', label: 'শাখা', error: '১০০ অক্ষরের মধ্যে লিখুন।' },
      { key: 'routing', label: 'রাউটিং নম্বর', kind: 'number', error: 'রাউটিং নম্বর ৯ সংখ্যার।' },
      { key: 'cardNumber', label: 'কার্ড নম্বর (ঐচ্ছিক)', kind: 'number', hint: 'ওয়েবসাইটে সবাই দেখতে পাবেন', error: 'সঠিক কার্ড নম্বর লিখুন।' },
      ...(site.banglaQr
        ? [
            {
              key: 'qr',
              label: 'বাংলা QR-এর লেখা',
              kind: 'long' as const,
              hint: 'আপনার বাংলা QR Google Lens দিয়ে স্ক্যান করে পুরো লেখাটি বসান (000201 দিয়ে শুরু)।',
              error: 'এটি সঠিক বাংলা QR নয়, বা কিছু অক্ষর বাদ পড়েছে। পুরো লেখাটি আবার কপি করুন।',
            },
          ]
        : []),
    ],
  },
  {
    id: 'alerts',
    title: 'অ্যালার্ট ইমেইল',
    lead: 'নতুন অর্ডার, পেমেন্ট আর প্রতিদিনের কাজের ইমেইল এখানে আসে।',
    needsPassword: true,
    fields: [{ key: 'alertEmail', label: 'ইমেইল', hint: 'একাধিক হলে কমা দিন (সর্বোচ্চ ৫টি)', error: 'সঠিক ইমেইল লিখুন।' }],
  },
  {
    id: 'courier',
    title: 'কুরিয়ার',
    fields: [
      {
        key: 'defaultCourier',
        label: 'সাধারণত যে কুরিয়ার',
        error: 'তালিকা থেকে বেছে নিন।',
        options: ['Steadfast', 'Pathao', 'RedX'].map((c) => ({ value: c, label: c })),
      },
      { key: 'parcelWeight', label: 'এক কিটের ওজন, প্যাকেটসহ (কেজি)', kind: 'number', error: 'ওজন কেজিতে লিখুন, যেমন 1 বা 1.5।' },
    ],
  },
];

export async function loadSettings(): Promise<{ values: Record<string, string>; rev: string }> {
  const reply = await postToSheet({ action: 'adminSettings' });
  if (!reply.ok || !reply.values || typeof reply.rev !== 'string') throw sheetError(reply.error);
  return { values: reply.values as Record<string, string>, rev: reply.rev };
}

// Saves one group. Only that group's fields are read from the form, so a group
// that needs the password cannot be changed through one that does not.
export async function saveSettings(form: FormData, by: string): Promise<SaveResult> {
  const group = SETTING_GROUPS.find((g) => g.id === form.get('group'));
  if (!group) return failed('ফর্মটি পড়া যায়নি। আবার চেষ্টা করুন।');
  if (group.needsPassword) {
    const check = await checkPassword(String(form.get('password') ?? ''));
    if (check === 'locked') return failed('অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।');
    if (check === 'wrong') return failed('কিছুই সেভ হয়নি।', { password: 'অ্যাডমিন পাসওয়ার্ড ঠিক নয়।' });
  }
  const changes: Record<string, string> = {};
  for (const f of group.fields) {
    const raw = form.get(f.key);
    if (typeof raw === 'string') changes[f.key] = cleanSetting(f, raw);
  }
  const reply = await postToSheet({ action: 'adminSaveSettings', rev: String(form.get('rev') ?? ''), changes, by }, 40_000);
  if (reply.ok) {
    refreshSiteData();
    return { ok: true, changed: Array.isArray(reply.changed) ? reply.changed.length : 0 };
  }
  if (reply.error === 'invalid') {
    const keys = Array.isArray(reply.fields) ? (reply.fields as string[]) : [];
    return failed(INVALID, Object.fromEntries(group.fields.filter((f) => keys.includes(f.key)).map((f) => [f.key, f.error])));
  }
  if (reply.error === 'changed') return failed(CHANGED);
  if (reply.error === 'busy') return failed(BUSY);
  throw sheetError(reply.error);
}

function cleanSetting(f: SettingField, raw: string): string {
  const text = raw.trim();
  if (f.kind === 'tel') return normalizePhone(text) ?? toEnDigits(text).replace(/[\s\-()]/g, '');
  if (f.kind === 'number') return toEnDigits(text);
  if (f.kind === 'long') return text.replace(/[\r\n\t]/g, '');
  // A pasted link instead of the username.
  if (f.key === 'messenger') return text.replace(/^(https?:\/\/)?(www\.)?(m\.me|facebook\.com)\//i, '').replace(/\/$/, '');
  return text;
}
