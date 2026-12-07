# KitBaaz

Bangla pre-order website for ACEBOTT STEM and robotics kits in Bangladesh.

Built with [Astro](https://astro.build) and deployed to Cloudflare Workers.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run db:local` | Make or update the local copy of the kit database. Run it once before `npm run dev`, and again when `migrations/` has new files |
| `npm run dev` | Start the local site at http://localhost:4321 |
| `npm run build` | Build the site into `dist/` |
| `npm run check` | Type-check the project |
| `npm run fake-sheet` | Pretend Sheet with sample orders, to try the admin page locally |
| `npm run test:apps-script` | Test the order sheet script |
| `npm run deploy` | Build, update the live database if `migrations/` has new files, and publish to Cloudflare (needs `npx wrangler login` first) |

## Where things are

| What | File |
|---|---|
| Contact details, advance %, delivery days, pre-orders on/off | Admin page > সেটিংস (Google Sheet, Settings tab). `src/data/site.ts` has the first-time values |
| Kits: text, photos, shown or hidden | Admin page > কিট (database and photo storage: `src/lib/kits.ts`, `src/lib/photos.ts`) |
| Series names, kit rules, test price | `src/data/products.ts` |
| Prices, payment details | Admin page > কিট and সেটিংস (Google Sheet, Prices and Settings tabs), read by `src/lib/site-data.ts` |
| Landing page | `src/pages/index.astro` |
| Kit pages | `src/pages/kits/[slug].astro` |
| Pre-order form | `src/pages/order.astro` |
| Thank-you page | `src/pages/thanks.astro` |
| Order handler (server) | `src/pages/api/order.ts` |
| Payment TrxID handler (server) | `src/pages/api/payment.ts` |
| Talking to the Google Sheet | `src/lib/sheet.ts` |
| Order rules (phone check, totals) | `src/lib/order.ts` |
| Bangla QR (reads Shakil's QR, adds amount and order number) | `src/lib/bangla-qr.ts` |
| Order tracking page | `src/pages/track.astro`, `src/lib/track.ts`, `src/lib/couriers.ts` |
| Admin page | `src/pages/admin/`, and `src/lib/admin-*.ts` for login, orders, prices and settings, kits |
| Order sheet script + setup guide | `apps-script/` |
| Shared layout, fonts | `src/layouts/Base.astro` |
| Colours and base styles | `src/styles/global.css` |

## Settings and secrets

Copy `.dev.vars.example` to `.dev.vars` for local development. On Cloudflare, set each value with `npx wrangler secret put NAME`.

Without `ORDER_WEBHOOK_URL`, local test orders get a `KB-DEV-XXXX` ID and are not saved anywhere.

### Admin page (/admin)

Shakil manages orders at `/admin`: what is waiting today, search, the next step for each order, the
WhatsApp message, courier booking and all details. Orders stay in the Google Sheet; the admin page
reads and changes them there, so both can be used.

**কিট** changes kit prices and **সেটিংস** the pre-order switch, advance %, delivery days, contact details,
payment numbers, alert email and courier. These are kept in the Sheet too, and show on the website within a few
minutes. Changing payment numbers or the alert email asks for the admin password again, and the old values and the
new ones are emailed to the old and new alert email and to the Sheet's owner. (Changes typed directly in the Sheet
are not emailed.)

Signing in takes two steps: Google, with an email listed in `ADMIN_EMAILS` (`src/lib/admin-auth.ts`),
then the admin password. The live site keeps `/admin` closed until all three secrets are set:

| Secret | Value |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google Cloud, see below |
| `ADMIN_PASSWORD` | the admin password. Changing it signs everyone out |

To set it up, signed in to the KitBaaz Google account:

1. Update the Sheet's script first: paste the new `apps-script/Code.gs`, save, then
   **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**. The web app address stays the same.
2. At https://console.cloud.google.com create a project called KitBaaz. Open **Google Auth Platform**, set it up
   (app name KitBaaz, audience **External**) and add the KitBaaz email under **Audience > Test users**.
3. **Clients > Create client > Web application**. Under **Authorized redirect URIs** add
   `https://kitbaaz.kitbaaz.workers.dev/admin/auth/callback`. Add the same address on the new domain when it is ready.
4. Set the three secrets with `npx wrangler secret put NAME`, then `npm run deploy`.

After 5 wrong passwords, sign-in is closed for 15 minutes. Signing in lasts 7 days.

Locally, `ADMIN_PASSWORD` alone is enough. **If `.dev.vars` has the live Sheet's address, the local admin page
changes real orders.** To practise, run `npm run fake-sheet` and use the address and secret shown in `.dev.vars.example`.

### Kits and photos

Kits are added, changed, hidden and deleted at `/admin/kits/`. A kit has one main photo, shown on cards, and up to 7
more on its own page. Their text is in a Cloudflare D1 database called `kitbaaz` (binding `DB`), their photos in
Cloudflare KV (binding `KIT_PHOTOS`), and their prices in the Google Sheet, matched by model code. All of it fits in
Cloudflare's free plan. The public pages use a copy kept in KV (`src/lib/site-data.ts`), so they stay fast and keep
working if the Sheet or the database is down.

`migrations/` has the table and the first 43 kits. Those files run once: changing them later does nothing. To
change the table, add a new file (`npx wrangler d1 migrations create kitbaaz <name>`).

- Undo a mistake: D1 can go back to any minute of the last 7 days, see `npx wrangler d1 time-travel --help`.
- Save a copy: `npx wrangler d1 export kitbaaz --remote --output kits.sql`. Photos are not in it.

Use only photos KitBaaz took itself or has written permission for, ACEBOTT's included.

### Online payment (SSLCommerz)

Customers pay the advance on SSLCommerz's page (bKash, Nagad, Rocket, cards, internet banking).
The site checks every payment with SSLCommerz's validation API, then the Sheet sets the order to
`Advance received` and makes its tracking ID. No one has to check a TrxID. The option appears on the
order form only while these are set:

| Secret | Value |
|---|---|
| `SSLCOMMERZ_STORE_ID` | store ID from SSLCommerz |
| `SSLCOMMERZ_STORE_PASSWORD` | store password (API password, not the panel login) |
| `SSLCOMMERZ_SANDBOX` | `true` for a sandbox store; remove for the live store |

To test: register a sandbox store at https://sandbox-gw.sslcommerz.com/register, set the three
secrets on Cloudflare (`npx wrangler secret put NAME`), deploy, and pay with the test card
`4111 1111 1111 1111` (expiry and CVV are shown in SSLCommerz's docs) or mobile banking OTP `111111`.
SSLCommerz's server cannot reach `localhost`, so test the full flow on the deployed site.

Files: `src/lib/sslcommerz.ts` (talks to SSLCommerz), `src/lib/online-payment.ts`, `src/pages/api/pay/`
(start, success, fail, cancel, ipn) and `src/middleware.ts` (refuses cross-site form posts, except
SSLCommerz's callbacks).

Payments that need a person (marked risky by SSLCommerz, less than the advance due, or for an order
that is already paid or cancelled) are saved with a note but not confirmed, and the alert email starts with ⚠️.

**Safety net.** If the customer closes the browser after paying and SSLCommerz's IPN is also lost,
the payment would never reach the Sheet. So every payment attempt is remembered in KV
(`SITE_CACHE`, keys `pay:<tran_id>`), and every 15 minutes a cron trigger (`src/worker.ts`,
`triggers` in `wrangler.jsonc`) asks SSLCommerz about each open attempt older than 5 minutes. A
completed payment is recorded the normal way (verified, then sent to the Sheet, which ignores
payments it already has), so a late one is confirmed with the usual ✅ email. Attempts are
forgotten once recorded, after 2 hours with nothing paid, or after 24 hours if still pending.
Files: `src/lib/payment-attempts.ts`, `src/lib/payment-sweep.ts`. Runs show in the Worker's logs as
"Payment safety net". To run it locally: open `http://localhost:4321/cdn-cgi/handler/scheduled`.

### Bangla QR

Switched off for now at Shakil's request: `banglaQr` in `src/data/site.ts` is `false`, so customers are not offered it and
the admin page has no field for it. To bring it back, set it to `true`, deploy, and fill in the QR text at /admin > সেটিংস.

### Policy pages

`/about/`, `/terms/`, `/refund/` and `/privacy/` (Bangla). Payment gateways and customers expect
them. The refund numbers, business address and trade licence are in `src/data/policy.ts`. Until
Shakil confirms the wording, `policy.confirmed` is `false`: the pages show a "draft" notice, are
kept out of Google, and are not linked from the footer. Set it to `true` and deploy once he agrees.

## Rules

- Kit photos: ACEBOTT's product photos may be used (Shakil confirmed their permission, December 2026). Not photos from customer reviews, nor videos or slides.
- The site never holds money. Online payments are paid to Shakil's SSLCommerz store, and Bangla QR and send-money payments go straight to his accounts.
