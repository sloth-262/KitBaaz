// The kit catalogue's shape and rules. The kits themselves are in the database
// (src/lib/kits.ts), where Shakil edits them at /admin/kits/. Prices are in the
// Google Sheet's Prices tab.

import { site } from './site';

export type Series = 'explorer' | 'microbit' | 'inventor' | 'maker' | 'education';
export type Kind = 'kit' | 'expansion' | 'accessory'; // expansion / accessory = needs another kit

export type Product = {
  code: string; // supplier model code, e.g. QE001. Never changes: prices and orders use it
  slug: string; // the code in lower case, used in the page address: /kits/<slug>
  name: string; // English name
  nameBn: string; // Bangla name shown on the site
  series: Series;
  kind: Kind;
  requiresBn: string | null; // what the customer also needs, for expansions and accessories
  summaryBn: string;
  ageMin: number | null; // null = not stated by the supplier
  photo: string | null; // id of the uploaded photo (src/lib/photos.ts); null = placeholder
  morePhotos: string[]; // ids of more photos, for the kit page; only used when there is a main photo
  inTheBoxBn: string[]; // empty = not confirmed yet
  learnBn: string[]; // what people do and learn with this kit; empty = section hidden
  specsBn: string[]; // board, coding, tutorial facts; empty = section hidden
  active: boolean; // false hides the kit from the site
};

export const SERIES: { id: Series; nameBn: string; leadBn: string }[] = [
  {
    id: 'explorer',
    nameBn: 'এক্সপ্লোরার সিরিজ',
    leadBn: 'গল্পের মতো মিশনে শেখা: স্মার্ট কার, স্মার্ট হোম, খামার আর আবহাওয়া স্টেশন।',
  },
  { id: 'microbit', nameBn: 'micro:bit কিট', leadBn: 'micro:bit বোর্ড দিয়ে কোডিংয়ের সহজ শুরু।' },
  {
    id: 'inventor',
    nameBn: 'ইনভেন্টর সিরিজ',
    leadBn: 'রোবট বানিয়ে চালানো: মাকড়সা রোবট, হাঁটা রোবট, রোবট আর্ম আর AI রোবট।',
  },
  {
    id: 'maker',
    nameBn: 'মেকার সিরিজ',
    leadBn: 'ইলেকট্রনিক্স ও প্রোগ্রামিংয়ের মজবুত ভিত্তি গড়ার কিট।',
  },
  {
    id: 'education',
    nameBn: 'স্কুলের জন্য এডুকেশন সিরিজ',
    leadBn: 'ক্লাসে পড়ানোর জন্য: টেক্সটবুক আর টিচিং স্লাইডসহ ধাপে ধাপে পাঠ।',
  },
];

export const KINDS: { id: Kind; nameBn: string }[] = [
  { id: 'kit', nameBn: 'কিট' },
  { id: 'expansion', nameBn: 'এক্সপ্যানশন প্যাক' },
  { id: 'accessory', nameBn: 'অ্যাকসেসরি' },
];

export const inSeries = (kits: Product[], series: Series) => kits.filter((k) => k.series === series);

// This kit may use the test price while it has no price of its own, so the order
// form can be tried end to end: always during local development (npm run dev),
// and on the live site while site.testPrices is true.
export const TEST_PRICE = 4500;
export const TEST_PRICE_KIT = 'QE001';

const testPricesOn = () => import.meta.env.DEV || site.testPrices;

export type OrderableProduct = Product & { price: number; testPrice: boolean };

// Prices from the Sheet's Prices tab (kit code -> Tk); see src/lib/site-data.ts.
export type PriceList = Record<string, number>;

// The kit with the price a customer pays, or null while it cannot be ordered.
export function withPrice(kit: Product, prices: PriceList): OrderableProduct | null {
  const price = prices[kit.code];
  if (price) return { ...kit, price, testPrice: false };
  if (kit.code === TEST_PRICE_KIT && testPricesOn()) return { ...kit, price: TEST_PRICE, testPrice: true };
  return null;
}

export const orderableProducts = (kits: Product[], prices: PriceList): OrderableProduct[] =>
  kits.flatMap((k) => withPrice(k, prices) ?? []);

export const advanceAmount = (price: number, percent: number) =>
  Math.ceil((price * percent) / 100);
