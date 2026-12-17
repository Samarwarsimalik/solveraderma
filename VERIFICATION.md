# SolveraDerma release verification

- npm ci previously passed with the unchanged dependency versions; npm run build passed after the admin and branding update.
- 11 unit/domain tests passed, including UTC analytics date buckets and disjoint settings fields. One MongoDB replica-set integration test skipped because no MONGO_TEST_URI was configured.
- Chromium smoke tests on actual built UI at 1440px and 390px with a mock API successfully navigated the storefront, profiles, gallery, admin overview, products and all eight independent settings pages. Each settings save was checked to send only the fields for its own module. No page exceptions or horizontal overflow in those checks.
- Sales and status charts in normal operation use the /api/admin/metrics database aggregation, not hardcoded data. Mock values are confined to the smoke test.
- Real MongoDB, SMTP, Stripe and SMS integrations still require deployment-specific acceptance tests. Existing sample catalog/images are preserved.

## Order and support update

- Production Vite build passed. The test suite reports 15 passing tests, 0 failures, 1 skipped (MongoDB replica-set integration requires MONGO_TEST_URI).
- New unit checks cover IST delivery date calculations, exact/suffix order reference validation, Razorpay link amount/currency/reference checks and rich-content sanitization.
- Chromium smoke tests passed at 1440px and 390px using mocked APIs, including order search and detail dates, stock badges, publication dates, contact form, rich editors, and all admin settings routes. No page exceptions or horizontal overflow were detected in the checked routes.
- Razorpay live checkout, SMTP, courier delivery and MongoDB persistence have not been tested on a live deployment. Configure the provider/account, webhook, delivery zones and real store policies before release.

## Optional webhook and Google Sign-In update

- Vite production build passed. Google OAuth unit tests validate signed tokens with local RSA keys, reject wrong issuer/audience/nonce/unverified email/expired claims, and check return-path safety.
- Payment polling tests check that active unexpired pending orders are eligible; webhook-disabled routes reject unsigned requests even when both payment providers have API credentials. Existing replica-set suite includes Stripe authenticated session refresh before webhook delivery, but requires MONGO_TEST_URI to execute.
- Desktop and mobile Google sign-in, registration and account connection navigation passed at 1440px and 390px via mocked API. No live Google OAuth login or real Stripe/Razorpay charge was performed. Full database integration suite remains skipped without MONGO_TEST_URI.
- Payment provider accounts, Google OAuth credentials and consent screen, SMTP, MongoDB and deployment must be tested with real test-mode configuration before production launch.

## Payment method, return and Contact update

- Vite production build passed; 24 unit/domain tests passed, zero failed. One MongoDB replica-set integration test remains skipped without MONGO_TEST_URI.
- Unit tests cover independent payment availability, Razorpay card fallback, selected Google Pay versus verified UPI method, Stripe verified card wallet details, and FAQ deduplication.
- Chromium mock-API browser tests passed at 1440px and 390px. Verified all five active checkout options, Google Pay selection and submitted Razorpay choice, transaction and return/refund details, one deduplicated FAQ, Contact-only form and heading. Browser tests do not perform real charges, refunds or app launches.
- Online refunds are provider-initiated after authorized admin action, following cancellation or received return. Razorpay uses a stable per-attempt refund idempotency key and verifies the provider response. Live gateway, refund, Google Pay app launch, MongoDB, SMS and SMTP acceptance tests still require real merchant test credentials and configuration.

## COD checkout and payout update

- Vite production build passed. 28 automated tests passed, zero failed and one MongoDB replica-set integration test skipped without MONGO_TEST_URI.
- New unit checks cover configurable COD verification, Indian phone normalization, encrypted and confirmed COD destinations, exact payout payload and validation of provider payout identifiers/amount/status.
- Chromium mock-API checkout and refund-destination tests passed at 1440px and 390px. Verified COD is selectable without extra OTP in verified-account mode, submission uses the COD method, and a paid return can save a confirmed UPI destination and see the masked value.
- No real charge or refund was made. Live COD persistence, admin payout and reconciliation, RazorpayX live refunds, online provider refunds, and optional OTP delivery require deployment-specific test credentials and a test replica-set database.

## Phone registration, secure manual COD refund, order cards and invoices

- Production Vite build passed. 30 tests passed, zero failed; one replica-set integration test remained skipped because MONGO_TEST_URI was not configured.
- New unit tests cover canonical phone numbers, rejection of internal email placeholders and a generated PDF containing an embedded image.
- Chromium mock-API browser tests passed at 1440px and 390px for phone OTP registration, image/title/size order cards, bank refund destination submission without RazorpayX, authorized manual destination preparation and the print invoice view. These tests use mock identities, payments and SMS and do not call real providers.
- Production SMS, MongoDB persistence, manual transfer execution and RazorpayX live transfer were not tested. The invoice server embeds JPG/PNG assets, and the browser print view supports browser-renderable remote/WebP images. See README for setup.

## Branded email, support replies and auth update

- Production Vite build completed. Existing build chunk-size and module-directive warnings remain.
- Unit tests: 32 passed, 1 existing replica-set integration test skipped without TEST_MONGO_URI. Includes branded template, OTP, product/order, and escaping tests.
- Added mock-API browser smoke test test/branded-email-browser.mjs; it could not run in this execution environment because Chromium binary is missing. Run against the Vite dev server with a working CHROMIUM_EXECUTABLE.
- Live SMTP delivery, Twilio login and MongoDB support reply transaction were not tested without configured services.
