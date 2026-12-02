// Shop policies shown on /about, /terms, /refund and /privacy.
//
// TODO(Shakil): the wording and numbers are proposals until Shakil confirms
// them. While `confirmed` is false the pages show a "draft" notice, stay out of
// Google and are not linked from the footer, so they can be deployed and sent
// to him to read. Once he agrees, set `confirmed: true`, update `updated`, and
// deploy.
export const policy = {
  confirmed: false,
  updated: '2026-12-02', // date the wording last changed (YYYY-MM-DD)

  // Shown on /about when set.
  address: null as string | null, // business address, e.g. 'বাসা ১২, রোড ৫, ধানমন্ডি, ঢাকা'
  tradeLicence: null as string | null, // trade licence number

  // Refund and cancellation (/refund).
  lateGraceDays: 7, // days past the latest promised delivery day before the customer may cancel for a full refund
  damageReportHours: 48, // time after delivery to report a damaged, wrong or incomplete kit
  refundWorkingDays: 10, // refunds are sent within this many working days
};

export const policyPages = [
  { href: '/about/', label: 'আমাদের সম্পর্কে' },
  { href: '/terms/', label: 'শর্তাবলি' },
  { href: '/refund/', label: 'ফেরত ও বাতিল নীতি' },
  { href: '/privacy/', label: 'গোপনীয়তা নীতি' },
];

export const policyDateBn = () =>
  new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' }).format(
    new Date(`${policy.updated}T12:00:00+06:00`),
  );
