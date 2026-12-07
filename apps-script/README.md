# KitBaaz order sheet (Google Apps Script)

`Code.gs` turns the **KitBaaz Orders** Google Sheet into the order system:

- receives orders from the website and adds a row with an order ID like `KB-261126-001`
- writes a Bangla customer message draft and a "WhatsApp-এ পাঠান" link for every order
- refreshes the draft when the Status changes (and fills Advance paid / Delivery date)
- emails a new-order alert (plus Telegram and the agent webhook, if set up)
- records the TrxID a customer enters on the thank-you page, and alerts you to check it
- keeps a Summary tab: orders per status, advance collected, kits to order

Do every step while signed in to the **KitBaaz Google account**, so the sheet,
script and alert emails all belong to KitBaaz.

## 1. Add the script

1. Open the **KitBaaz Orders** sheet.
2. **Extensions > Apps Script**.
3. Name the project **KitBaaz Orders** (top left).
4. Delete everything in `Code.gs`, paste the contents of [`Code.gs`](Code.gs), and press **Save** (Ctrl+S).
5. **Project Settings** (gear icon) > tick **Show "appsscript.json" manifest file in editor**.
   Back in the editor, open `appsscript.json`, replace it with [`appsscript.json`](appsscript.json), and save.

## 2. Set up the sheet

1. Go back to the sheet and **reload the page**. A **KitBaaz** menu appears after a few seconds.
2. **KitBaaz > Set up sheet**.
3. Google asks for permission. Choose the KitBaaz account, then
   **Advanced > Go to KitBaaz Orders (unsafe) > Allow**. "Unsafe" only means Google has not
   reviewed this private script; it is your own code.
4. Run **KitBaaz > Set up sheet** again if it stopped at the permission step.
5. A popup shows `ORDER_WEBHOOK_SECRET = ...`. Copy it somewhere safe (the password manager).
   You can show it again any time with **KitBaaz > Show website secret**.

You now have four tabs: **Orders**, **Summary**, **Settings**, **Prices**.

## 3. Fill in Settings

Use the admin page on the website (**/admin > সেটিংস**), which checks what you type. Or fill in the **Value**
column of the **Settings** tab yourself:

| Setting | Example |
|---|---|
| Alert email | already set to the KitBaaz email; add more with commas |
| bKash number | `01XXXXXXXXX` |
| Nagad number | `01XXXXXXXXX` |
| Rocket number | `01XXXXXXXXXX` (12 digits: the mobile number plus one digit) |
| Bank name | `Dutch-Bangla Bank (DBBL)` |
| Bank account name | name on the account |
| Bank account number | |
| Bank branch | |
| Bank routing number | needed for transfers from other banks |
| Bank card number | optional |
| Bangla QR text | the text inside your Bangla QR, see below |
| Facebook page | `https://www.facebook.com/...` |
| Advance percent | `50` (10 to 90) |
| Delivery days min, Delivery days max | `10` and `14` |
| WhatsApp number, Phone number | `01XXXXXXXXX` |
| Messenger username | the part after `m.me/` |
| Contact email | shown on the website |
| Pre-orders open | `Yes`, or `No` to stop taking new orders |

The website adds the last five rows by itself, with the values it already shows, the first time it reads the Sheet.
An empty contact is not shown on the website. A new advance percent applies to new orders only.

**These settings also choose the ways to pay on the order form.** bKash, Nagad and Rocket are
offered only while their number is filled in, bank transfer only while **Bank account number**
is, and Bangla QR only while **Bangla QR text** is valid. To stop offering one, clear its cell; to offer
it again, fill it back in. Online payment is offered whenever SSLCommerz is set up on the website.
If none of these is filled in, the form offers bKash, Nagad, Rocket and bank transfer anyway, so
orders never stop, and the thank-you page says "we will call you with the number".

Orders already placed with a method you turn off keep it. Their message draft shows `[নম্বর লিখুন]`
("write the number") where the number was, so it is obvious; tell those customers how to pay instead.

This is the only place payment details are kept. The message drafts use them, and the website's
thank-you page and order form read them from here (the site keeps a copy for up to 5 minutes, so
a change shows on the site within 5 minutes).
A bank is shown on the site once **Bank name** and an account or card number are filled in.

## 4. Try it inside the sheet

**KitBaaz > Send a test order**. A `TEST` row appears in Orders, and an alert email arrives.
Change its **Status** to `Advance received` and watch the draft message change.
Delete the test row afterwards.

## 5. Publish it as a web app

1. In the Apps Script editor: **Deploy > New deployment**.
2. Gear icon > **Web app**.
3. Description: `KitBaaz orders`. **Execute as: Me**. **Who has access: Anyone**.
4. **Deploy**, then copy the **Web app URL** (it ends in `/exec`).

"Anyone" is needed so the website can reach it. It only accepts orders that carry the secret.

## 6. Connect the website

**On your computer** (for `npm run dev`): copy `.dev.vars.example` to `.dev.vars` and set

```
ORDER_WEBHOOK_URL=https://script.google.com/macros/s/.../exec
ORDER_WEBHOOK_SECRET=<the secret from step 2>
```

Restart `npm run dev`, open http://localhost:4321/order and place an order.
It should appear in the sheet within a few seconds, with an alert email.
(Kits without a price use a Tk 4,500 test price, locally and on the live site while `testPrices` is on in `src/data/site.ts`. Those orders show `website-test` in Source.)

**On Cloudflare** (the live site):

```
npx wrangler secret put ORDER_WEBHOOK_URL
npx wrangler secret put ORDER_WEBHOOK_SECRET
```

## Changing the script later

1. Paste the new `Code.gs` and save.
2. **Deploy > Manage deployments > pencil icon > Version: New version > Deploy**.
   The URL stays the same. Without this step the website keeps using the old version.
3. In the sheet: **KitBaaz > Set up sheet**. This adds any new columns at the end and
   refreshes formats and the Summary tab. Existing orders are not touched.

## Changing kit prices

Use the admin page on the website (**/admin > কিট**), or the **Prices** tab. It has one row per kit. The website adds a row for every kit it
sells the first time it reads the Sheet, so you only fill in **Price (Tk)**.

- Type the full price in taka, e.g. `4500`. The website works out the advance.
- Empty price = the kit shows "দাম শীঘ্রই জানানো হবে" and a WhatsApp button instead of pre-order.
- Changes show on the website within about 5 minutes.
- **KitBaaz > Check prices** lists which kits have a price and any cell it cannot read.
- Do not change the codes in column A.

### Bangla QR

**Switched off for now** (`banglaQr` in `src/data/site.ts`): the website does not offer it, even with the setting filled in.

With Bangla QR, a customer can pay the advance from **any** bank or mobile banking app (bKash,
Nagad, Rocket, DBBL, City and others) by scanning one QR. You get a Bangla QR from your bank or from
a bKash / Nagad **merchant** account. It has to be in the business's name, not a developer's.

1. Scan your Bangla QR with a QR reader (Google Lens, or the phone camera) and copy the **text**
   it shows. It starts with `000201`.
2. Paste it into **Bangla QR text** in the Settings tab.
3. Run **KitBaaz > Check payment details**. The Bangla QR line must show ✓ with your business name.
   If it says some characters are missing, copy the whole text again.

Within 5 minutes the order form offers **বাংলা QR**. After ordering, the thank-you page shows a
QR with that order's advance amount and order number already filled in, plus a button to save it
as an image. The customer opens the image from the gallery in their app. To switch Bangla QR off,
empty the setting.

The website still never confirms a payment. Check it in the account where Bangla QR payments
arrive, as with the other methods.

## Confirming advance payments

**Online payments (SSLCommerz) confirm themselves.** When a customer pays online, the website
checks the payment with SSLCommerz. The sheet then:
- sets **Status** to `Advance received`
- fills in **Advance paid**
- creates the **Tracking ID**
- saves SSLCommerz's transaction ID in **TrxID**
- sends you a "✅ অনলাইন পেমেন্ট" email with the WhatsApp draft

You only send the draft. A payment the sheet is unsure about is saved with a note starting
"যাচাই করুন" and a "⚠️" email, but the status is left alone: check it in the SSLCommerz merchant
panel. That happens when SSLCommerz marks it risky, when it is less than the advance due, or when
the order was already paid or cancelled. If a cancelled order was paid, refund it from the SSLCommerz panel.

**Every other method** (bKash / Nagad / Rocket Send Money, Bangla QR, bank) you confirm yourself,
in that app or your bank statement:

1. After paying, the customer can enter their **TrxID** and the number they paid from on the
   thank-you page. For a **bank transfer** a bank's message has no phone number, so the page asks
   instead for the bank's **reference number** (saved in the TrxID column) and **the sender's
   name and bank** (saved in Paid from). A **Bangla QR** payment works the same way: the
   transaction ID from the customer's app, and which app and number they paid from. Match those and the amount in your bank app or statement. It lands in the **TrxID**, **Paid from** and **Payment claimed at** columns,
   which turn **bright yellow** while the status is still `Pre-order`, and you get a
   "পেমেন্ট দাবি" email. The Summary tab counts these under "Payments to check".
2. Open the bKash / Nagad / Rocket app (or bank statement) and find that TrxID. Check the **amount** matches **Advance due**.
3. If it matches: set **Status** to `Advance received` (fix **Advance paid** if the amount differs),
   then send the updated draft with **WhatsApp-এ পাঠান**. The yellow goes away.
4. If it does not match, or there is no such TrxID: leave the status, and call the customer.

Customers who do not use the box can send the TrxID on WhatsApp; type it into the **TrxID** column yourself.

## Tracking an order

Customers see where their kit is at `/track` on the website, using a **Tracking ID**.

1. When you set **Status** to `Advance received`, the sheet fills in a **Tracking ID** (like `H5RT-J8F9`).
   The WhatsApp draft now includes it and a link to the tracking page. Send it as usual.
2. Order the kit on the ACEBOTT website yourself. Write their order number in **ACEBOTT order no.**
   (only for you; customers don't see it) and set Status to `Ordered from supplier`.
3. When ACEBOTT ships, paste their shipping tracking number into **Shipping tracking no.** and set
   Status to `In transit`. The tracking page links it to 17TRACK, which shows where the package is.
4. `Customs` when it reaches Bangladesh. With a 17TRACK key, Automatic updates does this for you
   (see below). Then book home delivery (see **Booking the courier** below),
   or book in the courier's app and fill in **Courier** and **Courier tracking ID** yourself. The
   page links to the courier's own live tracking.
5. `Delivered` when it arrives.

Every status change is written to **Status history** with the date. The tracking page shows those
dates. Do not edit that column.

**Estimated delivery** on the tracking page is the advance date + **Delivery days min–max** from
Settings. If you know better (for example customs is slow), type a date into **Estimated delivery**
and the page shows that date instead.

The tracking page shows the kit, the steps, the dates, the tracking numbers and the balance still
to pay. It never shows the customer's name, phone number or address. Changes reach the page within a minute.

## Booking the courier

When a kit is ready to go to the customer:

1. In the Orders tab, set **Courier** (Steadfast, Pathao or RedX) on the row, or leave it empty
   to use **Default courier** from Settings.
2. Select the row(s) and run **KitBaaz > Book courier for selected rows**.
3. Check the list it shows (customer, courier, amount to collect) and press **Yes**.
   This creates real parcels with the courier.

For each row booked, the sheet:
- fills in **Courier** and **Courier tracking ID**
- sets Status to `Out for delivery`
- updates the WhatsApp draft with the courier and the tracking link. Send it.

The amount to collect (COD) is **Price − Advance paid**. Rows that are still `Pre-order`, already
booked or delivered are skipped, with the reason shown. So is a row whose **Phone** is not a
Bangladesh mobile number. A number that lost its first 0 when typed into the sheet (`1712345678`)
is fine: the 0 is put back.

Each courier needs its merchant API keys, from that courier's merchant panel, in **Script properties**:

| Courier | Script properties |
|---|---|
| Steadfast | `STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY` |
| Pathao | `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `PATHAO_USERNAME` (login email), `PATHAO_PASSWORD`, `PATHAO_STORE_ID` |
| RedX | `REDX_API_TOKEN` |

Notes:
- For a trial run, set `PATHAO_SANDBOX` or `REDX_SANDBOX` to `true` to book in that courier's test system.
- Pathao and RedX work out the area from the address. If one refuses an address, book that parcel
  in its app and type the Courier and Courier tracking ID in yourself.
- Steadfast's tracking code opens Steadfast's tracking page. Steadfast also texts the customer its own tracking link.

## Daily summary email

Once a day, an email to the **Alert email** in Settings lists what is waiting, with how many days
each order has waited:

| Section | Which orders |
|---|---|
| 💰 Payments to check | Pre-order with a TrxID, or an online payment flagged "যাচাই করুন" in the last 3 days |
| 🛒 Order from ACEBOTT | Advance received, with the total per kit |
| 📦 Add the shipping tracking number | Ordered from supplier 3+ days ago, no Shipping tracking no. |
| 🛃 In customs | Customs |
| 🚚 Long with the courier | Out for delivery for 4+ days |
| 📞 Advance not paid | Pre-order with no TrxID, 2+ days old |
| ⭐ Time to ask for a review | Delivered 3+ days ago |

It ends with yesterday's new orders and advance confirmed. On days with nothing waiting, no email is sent.
If Telegram is set up, a short version goes there too.

- **Turn it on:** KitBaaz > **Turn on daily summary email**. Google asks for permission once (to run on a schedule).
- **Time:** the **Daily summary hour** setting (0–23, Dhaka time, default 9). After changing it, turn it on again.
- **See it now:** KitBaaz > **Send daily summary now** (sends even when there is nothing to do).
- **Turn it off:** KitBaaz > **Turn off daily summary email**.

## Automatic updates

Every 2 hours the script moves orders forward by itself:

- **ACEBOTT's shipping email → In transit.** It searches Shakil's Gmail with the **ACEBOTT email
  search** setting (default `from:acebott newer_than:30d`). It looks for rows that are **Ordered from
  supplier**, have an **ACEBOTT order no.** and have no **Shipping tracking no.** If an email names one
  of those order numbers and has exactly one tracking number, the script does three things to every
  row with that ACEBOTT order no.: it writes in the tracking number, sets **In transit** and updates
  the message draft. An email it can't read for sure (no tracking number, or more than one) is
  reported once and changes nothing.
- **Shipment reaches Bangladesh → Customs.** For rows that are **In transit** with a **Shipping
  tracking no.** and no courier yet, it asks 17TRACK where that number is. Only the number (and the
  country, BD) goes to 17TRACK, never the customer. When 17TRACK says the box has arrived at the
  destination port, is in customs, or is past it, every row with that number gets **Customs** and a
  new message draft. Also reported once, with "যাচাই করুন" in Notes:
  customs asking for papers or duty, a lost, delayed, returned or failed shipment, or 17TRACK no longer
  tracking it. When 17TRACK says the box was delivered (to you), you get a reminder to book the courier.
  This needs `TRACK17_API_KEY` (below). Without it, set `Customs` yourself.
- **Courier says delivered → Delivered.** For rows that are **Out for delivery** with a Courier and a
  Courier tracking ID, it asks Steadfast, Pathao or RedX for the parcel's status, using the same keys
  as booking. A delivered parcel gets **Delivered** and a Delivery date. A returned, cancelled or partly
  delivered parcel is not changed: it gets "যাচাই করুন" in Notes and is reported once.

You get an email (and a Telegram message, if set up) only when something changed or needs a look.
Customer messages are never sent: send the new drafts from the sheet as usual.

- **Turn it on:** KitBaaz > **Turn on automatic updates**. Google asks for permission once. Google
  words the Gmail permission broadly ("read, compose, send and permanently delete"), because Apps
  Script has no read-only option for this. The script only searches with the **ACEBOTT email search**
  setting and reads what that finds. It never sends, deletes, labels or changes any email; alerts
  still go out the usual way.
- **Try it now:** KitBaaz > **Check shipments and couriers now** shows what it did.
- **Turn it off:** KitBaaz > **Turn off automatic updates**.
- **ACEBOTT emails not found?** Open one of their shipping emails in Gmail, check who it's from,
  and change **ACEBOTT email search** to match (for example `from:shop@acebott.com newer_than:30d`).
- **Typing the ACEBOTT order no.** Type it as it appears in their email. The `#` sign doesn't matter.
- **17TRACK key:** make a free account at [api.17track.net](https://api.17track.net), copy the
  **Security Key** from Settings, and add it as Script property `TRACK17_API_KEY`. A new account gets
  200 free tracking numbers, once. Each shipment from ACEBOTT uses one, however many kits are in the
  box, and checking it again is free. If 17TRACK can't tell which carrier a number belongs to, you
  get an email: set `Customs` yourself for that one.

## Optional: Telegram alerts

1. In Telegram, message **@BotFather**, send `/newbot`, and follow the steps. Copy the **token**.
2. Send any message to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and find `"chat":{"id": ...}`.
4. Apps Script editor > **Project Settings > Script properties > Add**:
   `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

## Script properties

| Property | Set by | Purpose |
|---|---|---|
| `WEBHOOK_SECRET` | Set up sheet | Shared secret with the website |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | you (optional) | Telegram alerts |
| `AGENT_WEBHOOK_URL`, `AGENT_WEBHOOK_SECRET` | you (Day 5) | `order.created` and `payment.claimed` events for the agent |
| Courier keys (see Booking the courier) | Shakil | Book courier, and the Delivered check in Automatic updates |
| `TRACK17_API_KEY` | Shakil (optional) | 17TRACK Security Key: sets Customs in Automatic updates |
| `TRACK17_REGISTERED` | the script | Shipping numbers already given to 17TRACK, so none is paid for twice. Do not edit. |
| `PATHAO_TOKEN`, `PATHAO_TOKEN_UNTIL` | the script | Pathao login, renewed every few days. Do not edit. |
| `AUTO_REPORTED` | the script | Problems Automatic updates has already emailed about, so each is sent once. Do not edit. |
| `seq_YYMMDD` | the script | Order number counter per day. Do not edit. |

## Rules for the Orders tab

- Do not rename the column headers. Columns can be moved, and new columns can be added at the end.
- Change **Status** with the dropdown. Setting `Advance received` fills **Advance paid** with the
  advance due (edit it if the customer paid a different amount). Setting `Delivered` fills **Delivery date**.
- **Balance** is a formula (Price - Advance paid). Do not type over it.
- Messages are drafts. Read them before tapping **WhatsApp-এ পাঠান**.
- Do not change a **Tracking ID** after the customer has it: their link would stop working.

## Tests

`npm run test:apps-script` runs `Code.gs` against an in-memory imitation of Google Sheets.
