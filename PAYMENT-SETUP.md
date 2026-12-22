# Updated SolveraDerma checkout

## Customer journey
Add to Cart → side cart drawer → View Bag → Continue to checkout → payment options visible immediately → enter delivery address/coupon → Review final total → Pay Now or Confirm COD order.
Pay Now opens the secure Razorpay-hosted Standard Payment Link checkout (a full-page redirect, not a custom payment form). Payment methods are not preselected or restricted. Cash on delivery uses the store's existing postcode rules and verification configuration.

## Installation
Use Node.js >=22.12 and the MongoDB connection configured for the existing store.
Copy your own existing .env file from the original project into the updated harbor-store folder, or create one using .env.example. Never share or commit it. No .env, envdata, .git, node_modules or old dist is included in this ZIP.

Set these in .env (or your deployment's environment settings):
- RAZORPAY_KEY_ID
- RAZORPAY_KEY_SECRET
- APP_ORIGIN (the deployed HTTPS URL)
- RAZORPAY_WEBHOOK_SECRET (recommended; separate webhook signing secret)
- COD_VERIFICATION_MODE=account (or sms/email if your existing provider is configured)

From the project folder:
```sh
npm ci
npm run build
npm start
```

## Razorpay Dashboard
Enable the required payment methods on the approved account: UPI, card, net banking, wallets and, if eligible, EMI/pay later. The provider determines availability. On supported mobile browsers, choosing an installed eligible UPI app (Google Pay, PhonePe, etc.) uses Razorpay's UPI Intent handoff. On desktop, use the provider's QR option instead. No direct unverified UPI transfer is initiated by the store.

Create and enable offers and choose their checkout-visibility setting in Razorpay. General offers are shown by Razorpay. Optionally set RAZORPAY_OFFER_IDS to comma-separated valid provider offer IDs to show a specific list instead of general offers. Leave unset for all eligible dashboard-visible offers. Bank eligibility, offer type, platform and account approval are controlled by Razorpay, not by the storefront.

Recommended webhook: https://YOUR-DOMAIN/api/webhooks/razorpay
Events: payment_link.paid, payment_link.expired, payment_link.cancelled. Set the matching webhook secret. Server-side API reconciliation also runs on the order page and periodically. The store verifies the paid link, payment ID, captured amount, currency and order reference before confirming; refunds use the verified amount actually paid after a Razorpay offer.

Enable COD for the applicable delivery zones in Admin → Store settings → Delivery. COD does not open Razorpay.
New orders accept only Razorpay or COD; legacy Stripe code and optional credentials remain solely for existing Stripe order reconciliation/refunds. Do not remove those credentials if old payments remain to be reconciled.

## Verification
- 35 automated unit tests passed, including All India PIN fallback, specific-zone priority, payment availability, offer options and captured-payment verification.
- Replica-set integration suite requires MONGO_TEST_URI and was not run here.
- Production Vite build succeeded. Browser cart/checkout smoke test is included in test/storefront-cart-browser.mjs but could not execute because Chromium executable is missing in the workspace. Run it against a Vite preview on a machine with Chromium.
- No live Razorpay charge or real mobile app handoff was performed. Test with Razorpay test credentials first, then verify live-enabled eligible payment methods and offers on an actual supported mobile device.
- Existing customer/product/admin features are preserved.

## Storefront and delivery additions
- Admin → Delivery → Add All Over India zone creates a single default shipping zone. Enter its shipping fee, optional free-shipping threshold, COD setting and delivery window, then Save delivery. A pre-existing blank-prefix zone is reused rather than duplicated. No new nationwide shipping fee or COD permission is saved automatically.
- A valid Indian six-digit PIN must be provided. Longer matching regional PIN prefixes override the nationwide zone.
- Product cards and product pages have clear Add to Cart and View Bag actions. Successful adds open the side cart with quantity, remove, item subtotal, View Bag and Checkout. The header bag opens the same drawer. Mobile layout, Escape and backdrop dismissal are supported.
- Product hearts on cards toggle the wishlist; guest favorites persist locally and are merged into the account on sign-in where possible. Signed-in favorites sync to the server.
- Razorpay and COD appear before address completion. Pay Now/Confirm COD without a valid address shows a warning. With a valid address, the first click obtains the authoritative quote if needed, then the buyer confirms the displayed total. The server continues to verify address, stock, delivery, payment method and quote before creating the order. No hosted Razorpay options open before the verified quote.
