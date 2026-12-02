// The Worker's entry point: Astro answers every request, and every 15 minutes
// (triggers in wrangler.jsonc) the payment safety net looks for online
// payments that never reached the Sheet (src/lib/payment-sweep.ts).

import { handle } from '@astrojs/cloudflare/handler';
import { sweepPayments } from './lib/payment-sweep';

type Ctx = { waitUntil(promise: Promise<unknown>): void };

export default {
  fetch: handle,
  async scheduled(_controller: unknown, _env: unknown, ctx: Ctx) {
    ctx.waitUntil(
      sweepPayments().then(
        (r) => {
          if (r.checked || r.errors.length) console.log('Payment safety net', JSON.stringify(r));
          if (r.errors.length) console.error('Payment safety net errors', r.errors);
        },
        (err) => console.error('Payment safety net failed', err),
      ),
    );
  },
};
