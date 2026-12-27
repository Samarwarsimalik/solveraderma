# SolveraDerma Premium Update

## Run locally

1. Extract the ZIP. Open the `harbor-store` directory.
2. Copy the **existing project's .env** file into this directory. This archive deliberately excludes private configuration and Git history; `.env.example` is a blank template.
3. Keep the same MongoDB replica-set URI and database. No database reset or reseeding is needed.
4. Run:

```bash
npm ci
npm run build
npm start
```

Open http://localhost:4000 (or the configured PORT). Build on Render with `npm ci && npm run build`, start with `npm start`, and keep the existing environment variables.

## Storefront

- Responsive product cards with animated image hover, clearly visible Add to Cart and Quick View controls.
- Quick View loads the full product from the existing public endpoint. It supports the gallery, videos, variants, current stock, quantity, wishlist, add-to-cart and product detail link.
- Desktop gallery shows thumbnails on the left; mobile shows a horizontally scrollable thumbnail strip under the image. Desktop cursor tracks the zoom origin; touch users tap the image to zoom in/out.
- Original brown, cream and clay SolveraDerma palette, mobile bottom navigation, accessible keyboard focus, reduced-motion support and redesigned login and sign-out screens.

## Product and account refinements

- The original brown/cream theme is restored; the previous monochrome overrides have been removed.
- The sign-in page first presents three clear full-width choices (mobile OTP, email/password, Google), then opens the corresponding form. Sign-out has the same branded layout.
- The product card and selected product variant show **View Bag** instead of Add to Cart once added. A different variant can still be purchased through Quick View or the product page. Quantity can be edited in the cart.
- The payment, order confirmation, and COD flows are unchanged from the preceding version.

## Import products from CSV (full fields)

- **Admin → Products → Import products from CSV** imports up to 200 rows per file (400 KB), reporting each row separately. Download the full sample from the page.
- **Admin → Products → New product → Fill product from CSV** lets you read a file, select one valid record, fill all form fields, edit and preview it, and save only when ready.
- Required headers: `title,category,price,sku,stock`. Prices are INR with up to two decimal places. Existing short-format CSV files still work.
- Optional columns: `slug,summary,description,status,publish_at,collection,variant,compare_at_price,tags,images,image_url,image_alt,gallery_videos,specifications,features,faqs,returns_eligible,related_products,seo_title,meta_description,canonical_url,social_image_url,social_image_alt,variants`.
- HTML is supported in both descriptions and FAQ answers, and sanitized. Use quoted multiline CSV cells for line breaks.
- Specifications: one `Name: value` per line, or a JSON object / array of `{"name":"...","value":"..."}`.
- Features: one per line, pipe-separated, or a JSON string array. FAQs: `Q: Question` then `A: Answer` on separate lines; repeat for more FAQs. A JSON array of question/answer objects is also supported.
- Images and videos: pipe-separated HTTPS URLs/uploaded media paths, or JSON arrays of strings or objects with `src` and `alt`. Blank images are supported for active products.
- Related products: pipe-separated existing product slugs or MongoDB record IDs. Import related products first. Unknown references are reported rather than silently ignored.
- `returns_eligible`: true/false, yes/no, or 1/0. SEO title and meta description are shortened at a word boundary if they exceed 70 and 160 characters; canonical must be an absolute HTTPS URL.
- Multiple variants: put a JSON array in `variants`, with each item's `label,sku,price,compare_at_price,stock`; INR amounts, not paise. Keep required top-level CSV headers present.
- To add missing details to products already imported, tick **Update existing product details by SKU**. This explicit option updates supplied content/catalog/SEO fields and nonblank gallery values without overwriting prices, inventory, variant IDs, URL slug or publication status. Blank cells preserve existing data. The default remains create-only.
- Active/scheduled products require a description. Scheduled products require a valid future `publish_at`. New imports do not send automatic promotional emails.


## Admin controls

- **Admin → Homepage banners**: select a desktop image and an optional separate mobile image for each slide. Mobile uses its own asset at widths up to 700px, otherwise uses the desktop asset. Recommended design sizes: 1920 × 800 desktop, 900 × 1100 mobile; keep essential artwork/text near the center.
- **Admin → Offer popup & announcement**: enable the popup and/or red scrolling bar independently. Select the popup theme (warm brown, ivory or deep red), optional image, title, description, coupon code, CTA and internal path. The preview updates as fields are edited. Save to publish. Popups appear on the home page once per browser tab session for each changed campaign. The red bar appears on storefront pages when enabled, pauses on hover/focus, and becomes static for reduced-motion users.
- **Admin → Coupons**: create and activate the same code entered in the offer editor. Showing a code in the popup does not automatically create a discount. Coupon usage is once per signed-in account and per normalized code. Existing orders count toward prior redemption. A successful order creation consumes the code permanently even if that order is later cancelled or payment expires; retrying the same order ID remains idempotent. Concurrent attempts are guarded inside the existing MongoDB order transaction. Other users may use the same coupon normally.

## Accounts and checkout

- Guests can browse, save products and add to bag. Checkout leads to sign-in first; account creation remains available on the same screen. Successful sign-in returns to checkout and merges the guest bag through the existing workflow.
- Direct unauthenticated account/admin routes and unauthorized admin role routes redirect to home. API permission checks remain server-side. Unknown routes also redirect to home.
- OTP entry has six accessible numeric boxes, automatic advance, paste and backspace support for sign-up, phone sign-in, recovery, email verification and COD verification where enabled.
- Sign-out clears the existing session and redirects home after confirmation.
- Google OAuth uses the existing backend (state, PKCE, nonce, verified email and server-issued session). An existing password account must connect Google from My details before using Google sign-in; unrelated identities are not automatically merged.

## Google and OTP provider setup

Keep your original `.env` values, or set the following with your own credentials:

```dotenv
APP_ORIGIN=http://localhost:4000
GOOGLE_CLIENT_ID=your-google-web-client-id
GOOGLE_CLIENT_SECRET=your-google-web-client-secret
OTP_SECRET=your-existing-otp-secret
SMTP_HOST=your-smtp-host
SMTP_PORT=587
SMTP_USER=your-email
SMTP_PASS=your-app-password
MAIL_FROM=your-sender
TWILIO_ACCOUNT_SID=your-twilio-account-sid
TWILIO_AUTH_TOKEN=your-twilio-auth-token
TWILIO_FROM=your-enabled-sender
```

Register an OAuth web client with this authorized redirect URI:
- Local: `http://localhost:4000/api/auth/google/callback`
- Production: `https://YOUR-DOMAIN/api/auth/google/callback`

Set `APP_ORIGIN` to the exact production origin when deployed. Google and phone buttons are disabled when their provider is not configured. Email OTP uses the existing notification configuration. Never commit provider credentials, and do not enable demo notification mode in production.

## Verification

```bash
npm test
npm run build
```

For the real database integration test, set `MONGO_TEST_URI` to a **separate test MongoDB replica set**; it creates and removes a test database. Do not use production credentials for tests.

For mocked browser tests, start `npm exec vite preview -- --port 4173`, then run in a second terminal:

```bash
node test/premium-browser.mjs
```

Set `CHROMIUM_EXECUTABLE` to your Chromium binary if needed. The browser tests use mock API data, not actual checkout payments, Google identities, OTP delivery or live MongoDB.
