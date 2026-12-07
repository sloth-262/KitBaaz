// Business-wide settings.

// Contact details and pre-order terms. Shakil changes them at /admin/settings/
// (kept in the Sheet's Settings tab); pages read them with getShop() in
// src/lib/site-data.ts. null = not known yet, and the site shows "শীঘ্রই".
export type Shop = {
  whatsapp: string | null; // international format without +, e.g. '8801XXXXXXXXX'
  phone: string | null; // e.g. '01XXXXXXXXX'
  messengerUsername: string | null; // the part after m.me/
  facebookUrl: string | null;
  email: string | null;
  preorderOpen: boolean; // false: no pre-order buttons, and the server refuses orders
  advancePercent: number;
  deliveryDays: { min: number; max: number };
};

export const site = {
  name: 'KitBaaz',
  tagline: 'সবার জন্য রোবোটিক্স',

  email: 'kitbaaz@gmail.com', // the shop's own address, sent to SSLCommerz

  // Used only to fill in the Sheet the first time, and if the Sheet has never
  // been reachable. Change the real values at /admin/settings/.
  // TODO: replace the WhatsApp number (a test number) with Shakil's here too.
  defaults: {
    whatsapp: '8801402329251',
    phone: null,
    messengerUsername: null,
    facebookUrl: null,
    email: 'kitbaaz@gmail.com',
    preorderOpen: true,
    advancePercent: 50,
    deliveryDays: { min: 10, max: 14 },
  } as Shop,

  // Ways to pay the advance. The numbers and bank details are NOT here: they
  // are kept only in the Sheet's Settings tab, and the thank-you page reads
  // them from there (/api/payment-info, src/lib/site-data.ts). Kit prices work
  // the same way, from the Sheet's Prices tab.
  payments: {
    // Offered only while SSLCommerz is set up (availablePayments).
    online: { labelBn: 'অনলাইনে পেমেন্ট', howBn: 'বিকাশ, নগদ, রকেট, কার্ড বা ইন্টারনেট ব্যাংকিং' },
    bkash: { labelBn: 'বিকাশ', howBn: 'Send Money' },
    nagad: { labelBn: 'নগদ', howBn: 'Send Money' },
    rocket: { labelBn: 'রকেট', howBn: 'Send Money' },
    // Offered only while banglaQr (below) is true and a valid "Bangla QR text" is
    // in the Sheet (availablePayments).
    qr: { labelBn: 'বাংলা QR', howBn: 'যেকোনো ব্যাংক বা মোবাইল অ্যাপ দিয়ে স্ক্যান' },
    bank: { labelBn: 'ব্যাংক ট্রান্সফার', howBn: '' },
  },

  // Shakil does not want Bangla QR for now. false: not offered to customers, not in
  // the terms, and no field for it at /admin/settings/. true brings all of it back.
  banglaQr: false,

  // While true, kits without a price use the test price (products.ts, TEST_PRICE)
  // on the live site too, with a "test price, don't send money" notice, and their
  // orders are marked "website-test" in the Sheet's Source column.
  // TODO: set to false once Shakil confirms the real prices.
  testPrices: true,
};

export const paymentLabelsBn = (methods: readonly (keyof typeof site.payments)[]) =>
  methods.map((m) => site.payments[m].labelBn);

export const whatsappLink = (shop: Shop, text?: string) =>
  shop.whatsapp
    ? `https://wa.me/${shop.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`
    : null;

export const messengerLink = (shop: Shop) =>
  shop.messengerUsername ? `https://m.me/${shop.messengerUsername}` : null;
