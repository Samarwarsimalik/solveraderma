# SolveraDerma

A standalone React/Vite storefront, account area and administration workspace, served by a Node/Express API with MongoDB/Mongoose. The shop and journal share a Tiptap editor. Media is stored in MongoDB and served from immutable image URLs. The app needs a MongoDB replica set and has no Docker, Redis or separate worker dependency.

## Windows setup

Install Node.js 22.12+ and open the project folder in PowerShell.

```powershell
npm ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Paste the generated value into `OTP_SECRET` in `.env`. In Atlas, create a database user, allow your PC's public IP in Network Access, and put the Atlas connection string in `MONGO_URI`. Use a dedicated database such as `harbor_dev` in the URI. This is a new application schema. Avoid pointing it at the existing Studio Store database. Atlas provides the replica-set transactions required for checkout; a standalone `mongod` does not.

Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` with at least 12 characters. For local evaluation only, use `DEMO_NOTIFICATIONS=true` to display verification codes in the UI when testing. Then run:

```powershell
npm run seed
npm run build
npm start
```

Open [http://localhost:4000](http://localhost:4000) and sign in with the administrator. The seed adds sample products, a journal article, one delivered sample order, delivery rules and `WELCOME10`. It will not overwrite an existing admin password. For a fresh database without samples run `npm run seed -- --admin-only`, then add catalog, shipping zone and tax settings through the workspace. Clear the bootstrap credentials from environment configuration after the account exists.

For hot reload, use `npm run dev` in one terminal and `npm run client` in another. Open [http://localhost:5173](http://localhost:5173). In the default local configuration Stripe return URLs land on the built Express site at port 4000, so use the single-origin built URL for provider acceptance tests.

## Provider configuration

| Provider | Configuration |
| --- | --- |
| MongoDB Atlas | `MONGO_URI` with a replica-set connection, dedicated database, a database user and appropriately scoped network access. |
| Stripe | `STRIPE_SECRET_KEY` with a sandbox key; optionally set `STRIPE_WEBHOOK_SECRET` for signed events. |
| SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. Port 465 uses implicit TLS. With port 587 an upgrade to TLS is required. |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`. Use a messaging-enabled sender approved for the target destination. COD phone numbers use E.164. Enable COD both in Store settings and in the matching delivery zone. |
| Maps | The default display uses OpenStreetMap tiles. Set `MAP_TILE_URL` and `MAP_TILE_ATTRIBUTION` to your chosen provider. For address lookup set `REVERSE_GEOCODE_URL` to an HTTPS Nominatim-compatible endpoint and `REVERSE_GEOCODE_KEY` if it accepts a key query parameter. Use a provider suitable for live traffic. The lookup runs only after a signed-in customer confirms the pin. Manual entry works without lookup. |
| Image storage | No extra key is needed. MongoDB stores persistent JPG, PNG and WebP image blobs and metadata with a 5 MB upload limit. Size the database for the gallery and include media in backups. |

### Stripe sandbox

Optional: forward signed snapshot events to `/api/webhooks/stripe`. For local forwarding:

```powershell
stripe listen --events checkout.session.completed,checkout.session.expired,refund.created,refund.updated,refund.failed --forward-to http://localhost:4000/api/webhooks/stripe
```

Save the listener's signing secret in `STRIPE_WEBHOOK_SECRET` and restart. For hosted staging use the signing secret of the hosted HTTPS endpoint. The Checkout page charges the final reviewed order total as one Stripe line; the app shows line items, discount, tax and delivery separately. A browser redirect never sets paid status. Signed events and server reconciliation validate the Stripe amount and currency. The admin refund action supports full order refunds after cancellation approval or received return. COD refunds can be paid via RazorpayX to the customer’s saved bank/UPI destination, or recorded using an already-completed external transfer reference.

## Use the app

- **Catalog** — A product is only public when Active. Manage collections, categories, per-variant SKU/price/compare-at price/stock, alt text, features, specifications, FAQs and related products. Inventory edits fail safely if the stock or product version changed during checkout.
- **Shared editor** — Use Visual for headings, paragraphs, formatting, links, lists, quotes, tables and code. Use HTML to edit or paste markup, then validate and return to Visual. Upload images in the media picker; click an inline image to replace it or change width, alignment, caption and alt text. Gallery order, featured images and social images are separate. Draft backup autosaves to MongoDB for 30 days; an autosave cannot publish a product or article. Supported markup is sanitized server-side. Layout-specific arbitrary styles and embeds are discarded.
- **Checkout** — Guests can save a bag; sign-in merges the guest bag into the account. Confirm the delivery pin, complete or edit your address, then review a server quote before payment. Zone matching uses the longest matching postcode prefix. The site stores the confirmed coordinates only with the order and, when selected, in the address book.
- **Account** — Edit profile and addresses, change or reset your password, use the wishlist, track orders and download PDF order invoices. Confirmed invoice PDFs include a price breakdown and payment state. They are commercial order records; local statutory tax invoice requirements depend on the seller and jurisdiction.
- **Workspace** — Admins manage all resources. Staff manage order fulfillment and see order metrics without authoring content, changing roles or issuing refunds. Editors manage articles and media. Admin controls enforce product publication and order transitions on the server. The activity panel shows product/stock/status changes. Customer requests are available subject to fulfillment state and return eligibility; this version handles full-order returns and refunds.
- **Journal** — Set scheduled time in the editor's local time zone. The public API and sitemap use the stored UTC instant, so visibility changes with the clock even with no dashboard or background worker open.

## Deploy

Build with `npm ci && npm run build`, start with `node server/index.js`, and inject secrets through the hosting provider. Set `NODE_ENV=production`, a real HTTPS `APP_ORIGIN`, and an Atlas network allow list for the host. Production disables development notification codes; HTTPS is required but payment webhook secrets are optional. The web process runs periodic email and payment reconciliation; use an always-running service for reliable delivery. The PDF, SMS, maps and Stripe services need separate provider acceptance checks before serving real customers. Configure real shipping/tax policy values in the workspace.

## Verification

```powershell
npm run build
npm test
```

To run replica-set integration tests, supply a **disposable MongoDB test server URI**. The suite creates a uniquely named database and drops that database when finished. Stripe and reverse geocoding use a local mock, and verification codes use explicit development mode. Port 4100 must be free.

```powershell
$env:MONGO_TEST_URI = "mongodb://127.0.0.1:27018/?replicaSet=rs0"
npm test
```

For Chromium UI coverage:

```powershell
npx playwright-core install chromium
$env:RUN_BROWSER_TEST = "1"
npm test
```

For a locally installed browser use `CHROMIUM_EXECUTABLE` to supply the executable path. Optional UI checks exercise the normal admin editor, media upload, Visual/HTML round trip, storefront rendering, browser geolocation and manual delivery fallback. See `VERIFICATION.md` for results from the delivery environment.

Photographs are development sample imagery from Unsplash. Replace sample item imagery before selling your own inventory.

## Retail refresh — new features

The storefront has a distinct SolveraDerma visual identity, with a searchable header, separate category and collection browsing pages, configurable carousel banners, journal and new-arrival cards. Existing checkout, COD verification, order management and Stripe payment logic remain in place.

### Configure the storefront

1. Sign in with the administrator and go to **Workspace → Store settings**.
2. Enter category names and collection names separately; choose a tile image and a dedicated page banner for each. Upload homepage carousel banners with a title, description and internal link (such as `/shop?category=Lighting`).
3. Set the actual company email, WhatsApp number including country code, and complete Instagram, Facebook and YouTube HTTPS URLs. The header/footer/help pages expose the configured links. WhatsApp is a click-to-chat integration, not the WhatsApp Business messaging API.
4. Fill the Help, FAQ, Terms, Privacy, Shipping and Returns text fields with approved business policies. Unconfigured policies are clearly marked as unavailable; they are not invented legal terms.
5. Set delivery zones, coupon rules, tax and payment providers before accepting real orders.
6. Replace development sample photos with accurate product photography.

### Product management

- Create, edit, archive and remove products. Removing a product referenced by an existing order archives it to preserve order history.
- Schedule products by selecting **scheduled** and a local publication date/time. A running server activates due products in its periodic maintenance loop (normally within 10 seconds). Blogs retain their scheduled publishing mechanism.
- Upload gallery JPG/PNG/WebP images (5 MB each); gallery alt text is optional but recommended for accessibility and SEO. Add up to six MP4/WebM clips (10 MB each) or direct HTTPS video URLs. YouTube page URLs are not playable video-file URLs; use direct files for gallery videos and set the YouTube channel in social settings.
- CSV import: open **Workspace → Products**, download the template, fill rows in UTF-8 CSV and select the file. Up to 200 products per batch. Required headers: `title,category,price,sku,stock`; price and compare are rupees, not paise. Default status is draft. Separate multiple image/video URLs and tags with `|`. For scheduled publication supply an ISO date/time including timezone in `publishat`. Use real HTTPS image URLs or the store's uploaded media paths. Import creates one standard variant per row; edit additional variants in the product editor. Duplicate slugs fail rather than overwrite inventory. The on-screen report identifies individual failures. This is the project's own import format, not Shopify Matrixify.
- Product announcements go to verified customers who opted into product updates on registration or from **My account → Notifications**. Welcome/verification and transactional order messages are separate. SMTP configuration is mandatory for actual delivery.

### Customer dashboard

Customers can upload a private profile image (2 MB), edit their name, country-code phone, birthday, and gender, manage addresses, view orders and invoices, set product email preferences, change passwords and access support. Verified email remains read-only to avoid insecure address changes. Profile images are served only to the current authenticated owner.

### Windows browser smoke test

Run the Vite preview server in one terminal after building:
```powershell
npx vite preview --host 127.0.0.1 --port 4173
```
In another terminal set `TEST_FRONTEND=http://127.0.0.1:4173` and `CHROMIUM_EXECUTABLE` to an installed Chrome/Chromium executable, then run `node test/refresh-browser.mjs`. This uses a mock API to exercise responsive UI, not live payments or database persistence.

The store defaults to INR and an India-oriented shipping workflow inherited from the original. Stripe card Checkout, Razorpay payments and COD with verified account sign-in (optional SMS/email OTP) are supported. The availability of payment methods, SMTP messages and address lookup depends on your configured providers. No real credentials are included.

## SolveraDerma admin redesign

The brand name is **SolveraDerma**, with the supplied tagline **Advance Skincare Solution**. The store, account and admin headers, email/SMS templates, Stripe order description, invoice and document metadata use the new identity. Existing database collections, session/cart keys and existing catalog records remain compatible. Development sample product content and photos are retained from the earlier project as placeholders; replace these with your actual skincare catalog and images before going live.

### Separate admin modules

The workspace has a responsive light sidebar with individual pages for categories, collections, coupons, tax, delivery, homepage banners, support/social and policy settings. The old `/admin/settings` now provides links to every section. Save each section independently; the server validates the section and updates only the fields it owns, rather than overwriting other modules. Saving refreshes the storefront configuration.

The overview uses actual MongoDB order data, not mock data, during normal operation. It shows four KPI cards, a 30-calendar-day UTC gross sales chart, a daily order count chart, order fulfillment distribution, best sellers, recent orders and low-stock alerts. Gross sales include collected payments before refunds; net collected subtracts orders marked refunded. Both use the existing INR order totals. Empty days appear as zero rather than being omitted.

### Upgrade an existing installation

Keep your existing `.env` and MongoDB URI. Extract the new release, copy the previous environment file into its project directory, run `npm ci`, `npm run build` and `npm start`. Do not run the sample seed against an existing catalog just to upgrade branding. Existing product data, customer records and saved store configuration are not rewritten. Any previously queued email content retains its original subject until sent; new messages use SolveraDerma.

## Order tracking, delivery and India UPI checkout

- In **My account → Orders** and **Workspace → Orders**, search with the full 24-character order ID or the eight-character reference shown in the list. Customer results remain limited to their own account. Each detail view shows the actual order creation time and each recorded status-change time in IST; older records are not assigned invented timestamps.
- In **Workspace → Delivery**, set the earliest and latest calendar-day delivery estimates for each postcode-prefix zone. The longest matching prefix wins. The range is calculated in IST from order confirmation, saved on that order, and displayed to the customer after placing an order. For an unpaid order it is tentative; confirmed online payment recalculates it from payment confirmation. Existing zones without a configured range and older orders without a saved estimate display no estimate. Holidays and courier delays are not calculated automatically.
- Product cards show available stock. When all variants sell out, the discount badge changes to **Coming soon** and purchase controls are disabled. Journal cards and individual articles display the featured image and publication date.
- **Workspace → Help & policies** provides rich-text editors for help, FAQ answers and legal/business policy bodies. Configure support email, phone, business address and hours in **Contact & social**. Customer messages are stored in the **Support inbox** and an email is queued to the configured support address. The existing rich product/blog editors and new rich short descriptions, excerpts, banner descriptions and taxonomy descriptions use sanitized HTML. Basic titles, IDs, SEO metadata and numeric fields intentionally remain ordinary inputs.
- Homepage banner images display at their natural width/aspect ratio without forced cropping.

### Enable UPI, Google Pay and Paytm via Razorpay

1. Configure your own Razorpay merchant account and enable the applicable UPI payment methods. The hosted payment page presents supported UPI apps and options depending on merchant eligibility, device and region. The store does not implement separate direct Google Pay or Paytm APIs.
2. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in your server-only `.env`. Use matching test-mode or live-mode credentials. Keep the existing Stripe and COD configuration if desired. A webhook secret is optional; UPI checkout is displayed when both API keys are configured.
3. Set `APP_ORIGIN` to your publicly reachable HTTPS storefront URL. For optional faster event delivery, in the Razorpay dashboard create a webhook at `https://YOUR-DOMAIN/api/webhooks/razorpay` with the same webhook secret. Subscribe to `payment_link.paid`, `payment_link.expired` and `payment_link.cancelled`.
4. The server creates a unique payment link for the order and checks the amount, currency, reference, captured payment and (when configured) webhook signature before confirming an online payment. Returning from the hosted page alone never marks an order as paid. The order screen can refresh payment status; reconciliation checks all pending orders, including those not yet expired.
5. For Razorpay and Stripe, choose the full refund action after a cancelled order or a received return. Razorpay's optional refund reference field may be left blank to initiate an idempotent provider refund, or supplied to verify an already-processed full refund. COD refunds support RazorpayX payouts or an already-completed external transfer reference.

Run a complete test-mode purchase, failed-payment, expiry, refund, SMTP and (if configured) webhook test on your deployment before going live. This release has no live merchant credentials or courier API connection.

## Webhooks optional — Stripe and Razorpay

Both online payment methods work without a webhook signing secret by using authenticated provider APIs. The checkout return page requests a server refresh immediately, and repeats every 15 seconds while it is awaiting payment. The background worker checks active/expired pending orders even if the browser closes, and periodically reconciles Stripe refunds. It processes up to eight pending orders per enabled provider each cycle, with a 30-second retry spacing per order; latency depends on backlog and provider health. An always-running backend is needed for background verification. No browser-supplied success status is trusted. Keep signed webhooks enabled in production when convenient for faster event delivery and redundancy; neither path confirms payments solely from the redirect.

For no-webhook development use only:
```env
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
```
Fill the API keys for the providers you use. Leave webhook secrets blank to disable the respective signed endpoint. Public HTTPS is still required in production; if the payment provider rejects a localhost return URL, use a test deployment on HTTPS and set APP_ORIGIN accordingly.

## Google Sign-In

1. Open https://console.cloud.google.com/, choose/create a project, configure the Google Auth Platform consent screen and create an OAuth client of type **Web application**. If the app is in testing mode, add your Google account as a test user.
2. Add the exact authorized redirect URI: `http://localhost:4000/api/auth/google/callback` for local builds, and `https://YOUR-DOMAIN/api/auth/google/callback` for production. Match APP_ORIGIN exactly. For the best local test experience, use the built app on port 4000.
3. Copy the client ID and secret into the server-only `.env`, then restart:
```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```
The sign-in and registration screens display **Continue with Google** only when both credentials are configured. New accounts receive a verified customer account and the normal welcome email through the SMTP outbox. Existing password accounts must sign in first and use **My account → My details → Connect Google** with the same verified email; the store does not silently link an existing account by email. Staff/admin/editor accounts continue to use their existing sign-in. Google-only users can set a password later using the usual email password recovery. Google does not provide date of birth or phone to this app; complete them in the existing profile settings.

OAuth uses the server authorization-code flow with PKCE, browser-bound single-use expiring state, nonce and signed ID token validation (issuer, audience, expiration and verified email). The Google subject ID is unique; no Google access or refresh tokens are stored. Google-only registration does not opt users into product marketing. Test actual Google login with your own OAuth consent configuration before launch.

## Payment method selection and refunds

Checkout displays card, UPI, Google Pay, Paytm and cash on delivery together after the reviewed address/total. The quote includes the server-approved choices; unconfigured gateways, disallowed COD zones and online zero-total options are disabled with a reason. Enable COD in Workspace → Delivery and in the applicable postcode zone. COD defaults to verified account sign-in without extra SMS. Set COD_VERIFICATION_MODE=sms or email for optional additional order verification. Stripe is preferred for cards, with Razorpay as fallback when Stripe is not configured. Google Pay and Paytm are separate Razorpay UPI preferences. The provider-hosted checkout prefills UPI; on a compatible mobile device, select the installed app to launch it. A direct app launch cannot be guaranteed from the website, and availability depends on merchant account and device. Configure preferred UPI apps in the Razorpay dashboard. Do not use an unverified direct UPI URI. Provider return URLs bring the customer back to the order detail and the server verifies status, even without webhooks.

Orders display confirmed payment method, gateway, timestamp, transaction reference and refund reference. Razorpay methods come from the captured payment response, not the user's selected option: when the provider only returns UPI, the app name is not guessed from a VPA. Stripe card wallet/network are stored only if verified using the PaymentIntent and charge details. Older Razorpay records with a transaction reference can be enriched using Verify payment method in the customer order detail. No card number or UPI address is saved as payment details.

Return flow: customer requests a return within the configured eligibility window, staff/admin approves, staff/admin marks item received, and admin issues full refund. Stripe and Razorpay send the refund to the original payment method through the provider and update the order when the provider verifies the refund. Razorpay requests use a deterministic per-attempt idempotency key, with status polling and a review path for uncertain older requests. Customer sees the return, refund status and reference; a provider-confirmed refund may take additional time to credit. COD supports automatic RazorpayX payouts or verified manual refund recording, as described below. No refund is automatically sent merely when a customer requests return.

FAQ questions are normalized and deduplicated when saved and displayed. The storefront uses a Contact page and a separate FAQ page. Contact forms are only shown on the Contact page. Legacy rich-text FAQ content is retained as a fallback only if structured questions are absent.

## COD checkout and real COD refunds

1. Copy the new options from `.env.example` into your existing private `.env`. Use `COD_VERIFICATION_MODE=account` for verified sign-in without Twilio; `sms` or `email` requires a configured notification provider and an extra checkout OTP. In Admin → Workspace → Delivery, enable COD globally and in the matching postcode zone. Restart the server.
2. Online payments use the original payment provider for refunds. After a paid cancellation or a received return, the admin issues the refund and the server verifies its provider status. The server polls regularly even without payment webhooks.
3. To enable actual COD payouts, activate a RazorpayX merchant payout account, fund it, complete any required account checks and IP allowlisting, and set `RAZORPAYX_KEY_ID`, `RAZORPAYX_KEY_SECRET`, and `RAZORPAYX_ACCOUNT_NUMBER` (the merchant funding account, not the customer's account). These credentials may differ from payment gateway credentials. Use a stable 32-byte base64 `COD_REFUND_ENCRYPTION_KEY`, generated once with:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   Keep that key and all merchant secrets private, backed up securely and server-side only; do not rotate it without migrating outstanding encrypted destinations.
4. After delivery, the admin must mark the collected COD payment as paid. Once that customer requests a return, they can save and confirm their UPI ID or bank account/IFSC in My Orders. Full details are encrypted in the database; the admin normally sees a masked destination. Only an authorized admin preparing a manual transfer after receipt can explicitly lock and reveal them. Provider submission and reconciliation happen on the server. When the provider payout ID is saved, the encrypted full destination is removed.
5. Admin approves the return, marks the product received, selects **Send refund to saved bank / UPI account**, and confirms the amount and destination. The store distinguishes authorized, pending, failed/reversed and succeeded payouts; processed status comes from RazorpayX. Some payouts may need approval in the merchant's RazorpayX dashboard. The customer sees the reference and bank UTR when available.
6. With secure refund storage configured and no payout ever authorized, admin can prepare and reveal the saved destination, manually transfer through their bank and record the completed transfer reference. If no destination is stored, arrange one securely outside the app. Do not record a transfer as completed before actually sending it. If an automatic payout was attempted and its result is uncertain, reconcile the existing payout in the RazorpayX dashboard first; do not send a second manual payout. Retries of uncertain authorizations are bounded and use the same idempotency key.
7. Test this workflow with provider test credentials and a test database before real transactions. An approval is not itself a refund. The real transfer requires an available funded merchant account and provider acceptance.

## Phone sign-in, COD destination collection and invoice update

- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` enable the SMS OTP login/signup option. A new mobile number creates a customer account only after verification; repeated OTP login returns the same phone account. Existing unverified contact numbers are not used as sign-in identities and phone login does not merge unrelated email accounts. Phone-only users can optionally add a verified email in My details; email notices start on subsequent orders. A private internal placeholder protects the existing unique email index and is never used for delivery. Phone login is not available to privileged roles.
- Set `DEMO_NOTIFICATIONS=false` once for real users. Never expose demo codes or credentials. Keep `COD_VERIFICATION_MODE=account` for no extra checkout OTP. SMS sign-in still needs a working SMS provider.
- Set `COD_REFUND_ENCRYPTION_KEY` even if you do **not** use RazorpayX. After requesting return on a paid COD order, buyers can save matching UPI IDs or matching bank account numbers and IFSC. Do not collect bank details at checkout. Encrypted storage is independent from payout provider configuration.
- Admin may use **Prepare manual transfer & view details** after receiving the returned item. This locks the destination and disables automatic payout for that order. An audit entry is written; complete the transfer in your banking app and then record the real reference. The stored encrypted raw destination is deleted when the manual refund is recorded. If a payout has already been authorized, manual transfer preparation is blocked. The account number/UPI ID is user-provided, not independently ownership-verified. Only use legitimate refund destinations. Do not ask customers for PINs or OTPs.
- Customer and admin order cards use original title, size/variant, SKU, quantity and price snapshots with a featured image snapshot for new orders. Old orders can show the current product image if still available; price and title snapshots are unchanged.
- **View / print invoice** uses the print-ready browser invoice with image, variant, quantity, date, delivery address, payment and line/total prices. This supports normal browser formats, including external HTTPS images and WebP, subject to image availability. **Download PDF invoice** embeds uploaded PNG/JPEG photos and bundled local JPG/PNG photos; unsupported or remote images use an explicit placeholder instead of fetching arbitrary network URLs on the server. Use View / print invoice → Save as PDF for those images.
- Run `npm ci && npm run build && npm start`. Keep the old database and new stable encryption key. Test SMS, provider payouts, and payment notifications with test accounts before production.
#   s o l v e r a d e r m a  
 