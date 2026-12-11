# KitBaaz

Bangla pre-order website for ACEBOTT STEM and robotics kits in Bangladesh.

Built with [Flask](https://flask.palletsprojects.com) (Python 3.11+). Orders, prices and settings live in a Google
Sheet (`apps-script/`); kits, photos and a small cache live in one SQLite database file.

## Commands

Once, on a new computer:

```
python -m venv .venv
.venv\Scripts\activate            # Windows; on Linux or macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
copy .env.example .env            # then fill it in, see below
flask --app kitbaaz migrate
```

| Command | What it does |
|---|---|
| `flask --app kitbaaz migrate` | Make or update the database (`instance/kitbaaz.db`). Run again when `migrations/` has new files |
| `flask --app kitbaaz run --debug` | The site on your computer, at http://127.0.0.1:5000 |
| `python -m pytest` | Test the website |
| `flask --app kitbaaz fetch-photos` | Copy the kit photos this database is missing from the old Cloudflare site |
| `flask --app kitbaaz import-photos FILE` | Load kit photos from a Cloudflare KV export |
| `flask --app kitbaaz sweep-payments` | Run the online payment safety net once (it also runs by itself, see below) |
| `npm run fake-sheet` | Pretend Sheet with sample orders, to try the admin page locally (needs Node.js) |
| `npm run test:apps-script` | Test the order sheet script (needs Node.js) |

`--debug` also turns on development mode: test prices, a `KB-DEV-XXXX` order ID when no Sheet is set up, and admin
sign-in with the password only.

## Where things are

| What | File |
|---|---|
| Contact details, advance %, delivery days, pre-orders on/off | Admin page > সেটিংস (Google Sheet, Settings tab). `kitbaaz/site.py` has the first-time values |
| Kits: text, photos, shown or hidden | Admin page > কিট (database: `kitbaaz/kits.py`, `kitbaaz/photos.py`) |
| Series names, kit rules, test price | `kitbaaz/catalog.py` |
| Prices, payment details | Admin page > কিট and সেটিংস (Google Sheet, Prices and Settings tabs), read by `kitbaaz/site_data.py` |
| Public pages (home, kit pages, order form, thank-you, tracking, policies) | `kitbaaz/views_public.py`, `kitbaaz/templates/` |
| Order and payment handlers (server) | `kitbaaz/views_api.py` |
| Admin page | `kitbaaz/views_admin.py`, `kitbaaz/templates/admin/`, and `kitbaaz/admin_*.py` for login, orders, prices and settings, kits |
| Talking to the Google Sheet | `kitbaaz/sheet.py` |
| Order rules (phone check, totals) | `kitbaaz/order.py`, and the same rules for the browser in `kitbaaz/static/js/rules.js` |
| Bangla QR | `kitbaaz/bangla_qr.py` (checks the QR text), `kitbaaz/static/js/bangla-qr.js` (makes each order's QR) |
| Order tracking | `kitbaaz/track.py` |
| Shared layout | `kitbaaz/templates/base.html`, `kitbaaz/templates/partials/macros.html` |
| Colours, fonts and base styles | `kitbaaz/static/css/` |
| Checks on every request (cross-site forms, admin sign-in) | `kitbaaz/__init__.py` |
| Order sheet script + setup guide | `apps-script/` |

## Settings and secrets

Copy `.env.example` to `.env` for local development. On the live server, set the same names as environment
variables, or in a `.env` file next to `wsgi.py`. `.env` is never committed.

Without `ORDER_WEBHOOK_URL`, local test orders get a `KB-DEV-XXXX` ID and are not saved anywhere.

## Running it on Render

The live site runs on [Render](https://render.com), set up by `render.yaml`. Every push to `main` deploys it.

- **Plan:** a paid web service (starter) with a 1 GB disk at `/var/data`. The database (`/var/data/kitbaaz.db`) holds
  the kits and their photos, and only a disk keeps it between deploys. Free Render services have no disk and sleep.
- **On start**, `flask --app kitbaaz migrate` runs, then gunicorn. Health check: `/healthz`.
- **Secrets** are in the service's **Environment** page. Changing one restarts the site.
- **Back up the database** now and then: in the service's **Shell**, run
  `sqlite3 /var/data/kitbaaz.db ".backup /var/data/backup.db"`, or use Render's disk snapshots (kept for 7 days).
- **Logs** (including "Payment safety net") are on the service's **Logs** page.

### Setting it up the first time

1. In Render: **New > Blueprint**, connect the GitHub repository, and pick `main`. Render reads `render.yaml`.
2. Fill in the secrets it asks for. `ORDER_WEBHOOK_URL`, `ORDER_WEBHOOK_SECRET` and the three `SSLCOMMERZ_` values are
   the same as on Cloudflare (and in your local `.dev.vars`). `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are on the
   Google Cloud **Clients** page. `ADMIN_PASSWORD` is the admin password.
3. Once the first deploy is live, open the service's **Shell** and run once:
   `flask --app kitbaaz fetch-photos`. It copies the kit photos from the old Cloudflare site, which must still be up.
   (The kits themselves come with the code, in `migrations/0005_live_kits.sql`.)
4. In Google Cloud, **Clients > (the web client) > Authorized redirect URIs**, add
   `https://<the Render address>/admin/auth/callback`. Then sign in at `/admin` to check.
5. Try an order. If SSLCommerz is set up, its callbacks follow the new address by themselves.
6. When the custom domain is ready: add it under the service's **Settings > Custom Domains**, and add its
   `/admin/auth/callback` in Google Cloud too.

### Other hosts

Anything that runs Python 3.11+ works: `pip install -r requirements.txt`, set the secrets and `DATABASE_PATH` (on storage
that survives restarts), run `flask --app kitbaaz migrate`, then `gunicorn wsgi:app`. The site trusts the host's
`X-Forwarded-*` headers; set `TRUST_PROXY=0` if nothing is in front of it. Hosts that put the site to sleep also stop
the payment safety net; use a scheduler there (see below).

### Admin page (/admin)

Shakil manages orders at `/admin`: what is waiting today, search, the next step for each order, the
WhatsApp message, courier booking and all details. Orders stay in the Google Sheet; the admin page
reads and changes them there, so both can be used.

**কিট** changes kit prices and **সেটিংস** the pre-order switch, advance %, delivery days, contact details,
payment numbers, alert email and courier. These are kept in the Sheet too, and show on the website within a few
minutes. Changing payment numbers or the alert email asks for the admin password again, and the old values and the
new ones are emailed to the old and new alert email and to the Sheet's owner. (Changes typed directly in the Sheet
are not emailed.)

Signing in takes two steps: Google, with an email listed in `ADMIN_EMAILS` (`kitbaaz/admin_auth.py`),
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
   `https://<the site's address>/admin/auth/callback`, for every address the site is reached at.
4. Set the three secrets on the server and restart the site.

After 5 wrong passwords, sign-in is closed for 15 minutes. Signing in lasts 7 days.

Locally, `ADMIN_PASSWORD` alone is enough. **If `.env` has the live Sheet's address, the local admin page
changes real orders.** To practise, run `npm run fake-sheet` and use the address and secret shown in `.env.example`.

### Kits and photos

Kits are added, changed, hidden and deleted at `/admin/kits/`. A kit has one main photo, shown on cards, and up to 7
more on its own page. Their text and photos are in the database (`kits` and `photos` tables), and their prices in the
Google Sheet, matched by model code. The public pages use a copy kept in memory and in the database
(`kitbaaz/site_data.py`), so they stay fast and keep working if the Sheet is down.

`migrations/` has the tables and the first 43 kits. Those files run once: changing them later does nothing. To
change a table, add a new numbered file.

- Save a copy: see "Running it on Render" above. Photos are in the database too.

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
secrets on the server, and pay with the test card `4111 1111 1111 1111` (expiry and CVV are shown in
SSLCommerz's docs) or mobile banking OTP `111111`. SSLCommerz's server cannot reach your own computer,
so test the full flow on the deployed site.

Files: `kitbaaz/sslcommerz.py` (talks to SSLCommerz), `kitbaaz/payments.py`, the `/api/pay/` routes in
`kitbaaz/views_api.py` (start, success, fail, cancel, ipn) and `kitbaaz/__init__.py` (refuses cross-site
form posts, except SSLCommerz's callbacks).

Payments that need a person (marked risky by SSLCommerz, less than the advance due, or for an order
that is already paid or cancelled) are saved with a note but not confirmed, and the alert email starts with ⚠️.

**Safety net.** If the customer closes the browser after paying and SSLCommerz's IPN is also lost,
the payment would never reach the Sheet. So every payment attempt is remembered in the database
(`kv` table, keys `pay:<tran_id>`), and every 15 minutes the site asks SSLCommerz about each open
attempt older than 5 minutes. A completed payment is recorded the normal way (verified, then sent to
the Sheet, which ignores payments it already has), so a late one is confirmed with the usual ✅ email.
Attempts are forgotten once recorded, after 2 hours with nothing paid, or after 24 hours if still pending.
It runs inside the site (a lock in the database lets one server process run it at a time) and shows in
the logs as "Payment safety net". On a host that sleeps, set `PAYMENT_SAFETY_NET=off` and have its
scheduler run `flask --app kitbaaz sweep-payments` every 15 minutes instead.

### Bangla QR

Switched off for now at Shakil's request: `banglaQr` in `kitbaaz/site.py` is `False`, so customers are not offered
it and the admin page has no field for it. To bring it back, set it to `True`, deploy, and fill in the QR text at
/admin > সেটিংস.

### Policy pages

`/about/`, `/terms/`, `/refund/` and `/privacy/` (Bangla). Payment gateways and customers expect
them. The refund numbers, business address and trade licence are in `POLICY` in `kitbaaz/site.py`. Until
Shakil confirms the wording, `confirmed` is `False`: the pages show a "draft" notice, are
kept out of Google, and are not linked from the footer. Set it to `True` and deploy once he agrees.

## Rules

- Kit photos: ACEBOTT's product photos may be used (Shakil confirmed their permission, December 2026). Not photos from customer reviews, nor videos or slides.
- The site never holds money. Online payments are paid to Shakil's SSLCommerz store, and Bangla QR and send-money payments go straight to his accounts.
