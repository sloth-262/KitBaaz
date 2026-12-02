// The payment safety net. Server-only.
//
// A payment normally reaches the Sheet when the customer comes back from
// SSLCommerz (/api/pay/success) or when SSLCommerz calls /api/pay/ipn. If both
// are lost (browser closed, network trouble, IPN not retried), the money is
// paid but the order still says Pre-order.
//
// So every payment attempt is remembered in KV when it starts, and a cron job
// (src/worker.ts, every 15 minutes) asks SSLCommerz about each open attempt.
// A completed payment is recorded the normal way (recordPayment: checked with
// SSLCommerz's validation API, then sent to the Sheet, which treats a payment
// it already has as a repeat). An attempt is forgotten once it is recorded or
// once it clearly went nowhere.

import { findPayments, sslcommerzConfigured } from './sslcommerz';
import { recordPayment } from './online-payment';
import { openAttempts, forgetAttempt } from './payment-attempts';

const MINUTE = 60_000;
// Leave fresh attempts alone: the customer is probably still on the payment page.
const SETTLE_MS = 5 * MINUTE;
// Nothing paid after 2 hours: the customer gave up (SSLCommerz sessions expire
// well before that). A payment still "pending" at the bank is kept for a day.
const GIVE_UP_MS = 2 * 60 * MINUTE;
const KEEP_MS = 24 * 60 * MINUTE;
// Each attempt needs up to 3 outside calls (query, validation, Sheet); this
// stays inside the Workers limit of 50 per run. The rest wait for the next run.
const PER_RUN = 12;

export type SweepReport = {
  open: number;
  checked: number;
  recorded: string[]; // tran_ids sent to the Sheet (confirmed or flagged there)
  dropped: number;
  errors: string[];
};

export async function sweepPayments(now = Date.now()): Promise<SweepReport> {
  const report: SweepReport = { open: 0, checked: 0, recorded: [], dropped: 0, errors: [] };
  if (!sslcommerzConfigured()) return report;

  const attempts = await openAttempts();
  report.open = attempts.length;
  const due = attempts
    .filter((a) => now - a.startedAt >= SETTLE_MS)
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(0, PER_RUN);

  for (const a of due) {
    const age = now - a.startedAt;
    try {
      report.checked++;
      const found = await findPayments(a.tranId);
      const paid = found.find((p) => p.status === 'VALID' || p.status === 'VALIDATED');
      if (paid) {
        const result = await recordPayment(paid.valId);
        // recordPayment forgets the attempt once the Sheet has it. If the Sheet
        // was unreachable, the attempt stays and is tried again next run.
        if (result.ok) report.recorded.push(a.tranId);
        else report.errors.push(`${a.tranId}: ${result.reason}`);
        continue;
      }
      const pending = found.some((p) => p.status === 'PENDING');
      if (age > KEEP_MS || (!pending && age > GIVE_UP_MS)) {
        await forgetAttempt(a.tranId);
        report.dropped++;
      }
    } catch (err) {
      report.errors.push(`${a.tranId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return report;
}
