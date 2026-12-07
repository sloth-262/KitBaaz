// Adding, changing and deleting kits on the admin page. Server-only.

import { waitUntil } from 'cloudflare:workers';
import { KINDS, SERIES } from '../data/products';
import { deleteKit, insertKit, toLines, updateKit, type KitInput, type StoredKit } from './kits';
import { MORE_PHOTOS, morePhotosFromForm, photoFromForm, retirePhoto, storePhoto } from './photos';
import { refreshSiteData } from './site-data';
import { toEnDigits } from './order';
import { toBnDigits } from './bn';

export type KitErrors = Partial<Record<keyof KitInput, string>>;
export type KitResult = { ok: true } | { ok: false; message: string; errors: KitErrors };

const failed = (message: string, errors: KitErrors = {}): KitResult => ({ ok: false, message, errors });
const CHANGED = 'এই পাতা খোলার পর কিটটি বদলে গেছে, তাই কিছুই সেভ হয়নি। নতুন তথ্য দেখে আবার করুন।';

// How much text fits on the site. The form shows the same limits.
export const LIMITS = { name: 160, nameBn: 120, summaryBn: 400, requiresBn: 300, line: 200, lines: 40 };

// A new kit's code, as typed on the form.
export const typedCode = (form: FormData) => toEnDigits(String(form.get('code') ?? '')).trim().toUpperCase();

// Reads the form (src/components/KitForm.astro), all but the photo.
function kitFromForm(form: FormData, code: string): { kit: KitInput; errors: KitErrors } {
  const errors: KitErrors = {};
  const raw = (key: string) => String(form.get(key) ?? '').replace(/\r\n?/g, '\n');
  const text = (key: 'name' | 'nameBn' | 'summaryBn' | 'requiresBn', min: number, message: string) => {
    const v = raw(key).replace(/\s+/g, ' ').trim();
    if (v.length < min || v.length > LIMITS[key]) errors[key] = message;
    return v;
  };
  // Names are also written in the Google Sheet, which runs text like "=..." as a formula.
  const name = (key: 'name' | 'nameBn', message: string) => {
    const v = text(key, 2, message);
    if (/^[=+\-@']/.test(v)) errors[key] = 'নামের শুরুতে অক্ষর বা সংখ্যা দিন, চিহ্ন নয়।';
    return v;
  };
  const list = (key: 'learnBn' | 'specsBn' | 'inTheBoxBn') => {
    const items = toLines(raw(key)).map((line) => line.replace(/\s+/g, ' '));
    if (items.length > LIMITS.lines || items.some((i) => i.length > LIMITS.line)) {
      errors[key] = 'প্রতি লাইনে একটি করে লিখুন। সর্বোচ্চ ৪০ লাইন, প্রতি লাইন ২০০ অক্ষরের মধ্যে।';
    }
    return items;
  };

  // The Sheet accepts the same codes (readPrices_ in Code.gs).
  if (!/^[A-Z0-9][A-Z0-9-]{1,10}[A-Z0-9]$/.test(code)) {
    errors.code = 'ACEBOTT-এর মডেল কোড লিখুন, যেমন QE001 (৩ থেকে ১২টি ইংরেজি অক্ষর বা সংখ্যা)।';
  }
  const series = SERIES.find((s) => s.id === raw('series'))?.id;
  if (!series) errors.series = 'তালিকা থেকে সিরিজ বেছে নিন।';
  const kind = KINDS.find((k) => k.id === raw('kind'))?.id;
  if (!kind) errors.kind = 'তালিকা থেকে ধরন বেছে নিন।';
  const age = toEnDigits(raw('ageMin')).trim();
  if (age && !(/^\d{1,2}$/.test(age) && Number(age) >= 3 && Number(age) <= 18)) {
    errors.ageMin = '৩ থেকে ১৮-এর মধ্যে লিখুন, অথবা খালি রাখুন।';
  }

  return {
    errors,
    kit: {
      code,
      nameBn: name('nameBn', 'বাংলা নাম লিখুন (১২০ অক্ষরের মধ্যে)।'),
      name: name('name', 'ইংরেজি নাম লিখুন (১৬০ অক্ষরের মধ্যে)।'),
      series: series ?? SERIES[0].id,
      kind: kind ?? 'kit',
      summaryBn: text('summaryBn', 10, 'এক-দুই বাক্যে কিটটির কথা লিখুন (৪০০ অক্ষরের মধ্যে)।'),
      requiresBn: text('requiresBn', 0, '৩০০ অক্ষরের মধ্যে লিখুন।') || null,
      ageMin: age ? Number(age) : null,
      learnBn: list('learnBn'),
      specsBn: list('specsBn'),
      inTheBoxBn: list('inTheBoxBn'),
      active: raw('active') !== 'no',
      photo: null, // set in saveKit, like morePhotos
      morePhotos: [],
    },
  };
}

// before: the kit as it is in the database now, or null to add a new one.
export async function saveKit(form: FormData, before: StoredKit | null): Promise<KitResult> {
  const { kit, errors } = kitFromForm(form, before?.code ?? typedCode(form));
  const upload = await photoFromForm(form);
  if (upload === 'bad') errors.photo = 'ছবিটি নেওয়া যায়নি। আবার বেছে নিন।';
  const added = await morePhotosFromForm(form);
  const remove = form.getAll('removeMore');
  const kept = (before?.morePhotos ?? []).filter((id) => !remove.includes(id));
  if (added === 'bad') errors.morePhotos = 'ছবিগুলো নেওয়া যায়নি। আবার বেছে নিন।';
  else if (added === 'many' || kept.length + added.length > MORE_PHOTOS) errors.morePhotos = `সর্বোচ্চ ${toBnDigits(MORE_PHOTOS)}টি ছবি রাখা যায়।`;
  if (upload === 'bad' || typeof added === 'string' || Object.keys(errors).length) {
    const again = (upload && upload !== 'bad') || added.length ? ' ছবিও আবার বেছে নিতে হবে।' : '';
    return failed(`কিছু তথ্য ঠিক নেই, তাই কিছুই সেভ হয়নি। লাল লেখাগুলো দেখুন।${again}`, errors);
  }

  const old = before ? allPhotos(before) : [];
  const main = upload ? await storePhoto(upload) : form.get('removePhoto') === 'yes' ? null : (before?.photo ?? null);
  const more = [...kept];
  for (const photo of added) more.push(await storePhoto(photo));
  // Without a main photo, the first of the others takes its place.
  const [first = null, ...rest] = [...new Set(main ? [main, ...more] : more)];
  kit.photo = first;
  kit.morePhotos = rest;
  let saved = false;
  try {
    saved = before ? await updateKit(kit, Number(form.get('version'))) : await insertKit(kit);
  } finally {
    // The photos that are not needed: the old ones, or the new ones if nothing was saved.
    const now = allPhotos(kit);
    dropPhotos(saved ? old.filter((id) => !now.includes(id)) : now.filter((id) => !old.includes(id)));
  }
  if (!saved) return before ? failed(CHANGED) : failed('কিছুই সেভ হয়নি।', { code: `${kit.code} কোডের কিট আগে থেকেই আছে।` });
  refreshSiteData();
  return { ok: true };
}

export async function removeKit(form: FormData, kit: StoredKit): Promise<KitResult> {
  if (form.get('confirm') !== 'yes') return failed('মুছে ফেলার আগে ঘরটিতে টিক দিন।');
  if (!(await deleteKit(kit.code, Number(form.get('version'))))) return failed(CHANGED);
  dropPhotos(allPhotos(kit));
  refreshSiteData();
  return { ok: true };
}

const allPhotos = (kit: KitInput) => [...(kit.photo ? [kit.photo] : []), ...kit.morePhotos];

const dropPhotos = (ids: string[]) => {
  for (const id of ids) waitUntil(retirePhoto(id).catch((err) => console.error('Photo not removed', id, err)));
};
