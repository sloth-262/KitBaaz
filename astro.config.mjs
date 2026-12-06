// @ts-check
import { defineConfig, envField } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';

// https://astro.build/config
export default defineConfig({
  adapter: cloudflare(),
  env: {
    // Secrets live in Cloudflare (npx wrangler secret put NAME) and, for local
    // development, in .dev.vars. See .dev.vars.example.
    schema: {
      // Google Apps Script web app that writes orders into the Sheet.
      ORDER_WEBHOOK_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      ORDER_WEBHOOK_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Cloudflare Turnstile spam check. Leave both unset to switch it off.
      TURNSTILE_SECRET_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      PUBLIC_TURNSTILE_SITE_KEY: envField.string({ context: 'client', access: 'public', optional: true }),
      // SSLCommerz online payment. Leave unset to switch it off.
      SSLCOMMERZ_STORE_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      SSLCOMMERZ_STORE_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      // "true" while using a sandbox store from developer.sslcommerz.com.
      SSLCOMMERZ_SANDBOX: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Admin page (/admin): Google sign-in, then this password. Without all three it stays closed.
      GOOGLE_CLIENT_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_CLIENT_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  // SSLCommerz sends the customer back with a form POST from its own site,
  // which Astro's built-in check would refuse. src/middleware.ts does the
  // same check for every other route.
  security: { checkOrigin: false },
});