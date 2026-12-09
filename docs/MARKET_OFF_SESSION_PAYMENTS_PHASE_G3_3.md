# Phase G.3.3 application card authorization

## Cause and fix

Automatic-payment application quotes now return `market-financial-terms-v5`. These market-wide terms declare `payment.collection.method = MARKET_INITIATED` and omit the legacy `automaticPaymentLimits` field. `MarketApplication` still checked only the legacy field. This hid `ApplicationCardAuthorization`, let Booth & fees appear complete without a card, and sent owner acceptance without the setup reference the server requires.

The storefront now uses the existing schema-aware `usesSavedCard` predicate for card setup, step completion and submission. The quote type describes both schemas. The existing application card component offers secure card entry or an eligible saved card identified by brand and last four digits. It reuses the shared Stripe dialog and both consent controls. A failed setup read offers **Retry payment setup**. If submission rejects an expired or missing authorization, the form keeps the reviewed terms and prompts the owner to authorize again.

The market-wide quote still covers the full booth and rental catalog, per-unit booth flexibility and the fees that apply to confirmed participation. Application dates, booth type and rentals remain operational preferences. The server still controls recent sign-in, owner authority, card ownership, connected-account verification, immutable consent evidence and approval before financial terms take effect. The card is verified before submission and bound to the application at submission. Manual-invoicing applications follow their existing flow without a card requirement. Card setup, acceptance and submission create no payment.

Local changes are in `apps/storefront/src/components/MarketApplication.tsx`, `apps/storefront/src/components/ApplicationCardAuthorization.tsx`, `packages/api/src/financial-agreements.ts` and `tests/market-application.test.tsx`.

## Verification

| Check                                 | Result                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storefront application and card tests | 47 passed across `market-application`, `booth-payment-method`, `application-phase-c`, `financial-terms-g3` and `application-progress`. Before the fix the new regression failed because the v5 application lacked the authorization button. The passing tests cover secure entry, waiting for server verification, failed verification and retry, offer load and retry, masked saved-card reuse, and manual-invoicing submission. |
| Backend financial authorization       | All 5 checks passed in `test/market-operations/financial-activation.ts` with a simulated card provider and a guarded disposable database. They covered fresh and saved-card authorization, approval, and effective terms on the resulting membership.                                                                                                                                                                             |
| Backend application approval          | All 7 checks in `test:applications:phase-d` passed in a guarded disposable database.                                                                                                                                                                                                                                                                                                                                              |
| Lint and storefront typecheck         | Focused ESLint passed. Astro checked 312 storefront files with zero errors, warnings or hints. A separate scoped TypeScript check including the test found an existing `TS18048` at `packages/ui/src/table-navigation.ts:29`.                                                                                                                                                                                                     |
| Storefront compilation                | `npm.cmd run build --workspace @market/storefront` passed with Vite warnings about an ineffective dynamic import and chunk size. G.3.2's separate dev and production caches are in place.                                                                                                                                                                                                                                         |

## Demo database

Read-only inspection of `vendure_demo_market_ops` confirmed that the Boerne form is published, the market uses Automatic payments and an Express TEST connection is recorded as connected with active card payments. The Texas Wild Seafood Demo owner account is active and verified. The business has no server-saved draft, submission, Boerne membership or Boerne card setup. If the earlier tab still has answers, use **Save draft** before reloading and resume it from Vendor Applications.

The per-unit terms and card-renewal migrations are already applied. This fix requires no new migration or fixture preparation. The Stripe-hosted TEST card entry and approval walkthrough remain manual.

## Startup

Use the existing ignored backend `.env.demo-market-operations` for `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_PUBLISHABLE_KEY`, `STRIPE_TEST_CLIENT_ID`, `STRIPE_TEST_PLATFORM_ACCOUNT_ID` and the existing webhook configuration. The web demo scripts load the local account origins and server-only bridge key from the existing ignored web environment. Docker Desktop provides the local scanner started by the API script. The settings below enable the Automatic payments arrangement and keep automatic collection and scheduled collection disabled with payment collection suspended.

### API terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'false'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
$env:STRIPE_RECOVERY_ENABLED = 'true'
$env:DEMO_EMAIL_CAPTURE = 'true'
npm.cmd run demo:market-operations:serve
```

### Worker terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'false'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
$env:STRIPE_RECOVERY_ENABLED = 'true'
$env:DEMO_EMAIL_CAPTURE = 'true'
npm.cmd run demo:market-operations:worker
```

### Storefront terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:storefront
```

### Admin terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:admin
```

### Mailpit terminal

Start local email capture if needed for sign-in or email verification. [Mailpit](http://127.0.0.1:8025)

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform'
docker compose up -d mailpit
```

## Manual walkthrough

Both local fixture accounts use `local-identity-regression-only-password`.

1. Open the Boerne form and sign in as `texas.wild@example.test`. Confirm the application says **Applying as Texas Wild Seafood Demo**. A recent sign-in is required for consent. [Boerne application](http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9)
2. Complete the application preferences, including at least one available date, the required business answers, any rental requests and a booth type.
3. On **Booth & fees**, review **Fees & Taxes** and **Terms & Conditions** and check both agreement boxes. **Payment method** appears immediately below those two panels, before **Next** or **Submit application**.
4. Select **Authorize payment method**, review the disclosure, and check both consent boxes. Choose **Continue to secure card entry**. Enter Stripe TEST Visa `4242 4242 4242 4242` with a future expiry, any three-digit CVC and a postal code. Choose **Save and authorize card** and check for the masked card confirmation. If an eligible card is offered, select **Use saved … card ending in …** and confirm both consents to reuse it.
5. Complete any remaining sections and the final acknowledgement, then choose **Submit application**. Confirm submission and the message that no payment was taken. The terms should await market approval.
6. Sign in separately as `boerne.manager@example.test`, find the Texas Wild Seafood Demo submission and use **Accept application**. Complete the normal review and confirm the linked approved membership. [Boerne Application Submissions](http://localhost:4322/market/application-submissions?channel=26)
7. Back as the vendor owner, open Boerne Farmers Market. Verify the approved membership, effective market-wide booth and rental terms, and the masked card in **Payment method**. [Vendor Markets](http://localhost:4322/vendor/markets)
