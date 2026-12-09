# Phase G.3.2 storefront JSX runtime and invoice actions

## Storefront runtime

Astro’s running dev server and production build shared `apps/storefront/node_modules/.vite`. During the build’s type and content sync, Vite rebuilt the optimized React dependencies in that directory in production mode. The running dev server still emitted imports from `react/jsx-dev-runtime`. The replacement module exported `jsxDEV` as `undefined`, so loading an island could fail when it rendered JSX.

The reproduction loaded Vite’s generated modules for `MarketCartLink.tsx`, `MarketApplication.tsx` and the linked `ApplicationFlow.tsx` without using a browser. With the original configuration, the runtime exported a callable `jsxDEV` before the build and `undefined` afterward. React and React DOM resolved to a single installed React 19.3.0 dependency tree. The production build itself passed in the failing reproduction. Its production JSX did not exercise a running development island or the overwritten development import.

`apps/storefront/config.ts` now gives Astro dev its own `apps/storefront/node_modules/.vite-dev` cache. The build keeps the existing cache. Restart the storefront to pick up the new path. No cache cleanup, dependency update, application migration, or fixture preparation is required. The regression script is `scripts/test-storefront-jsx-runtime.ts`.

## Invoice actions

The additional-charge read previously offered both request actions for any assigned obligation in an automatic-payments market. The existing request handlers only accept legacy obligations. The invoice dialog now asks for approval options only where a supported legacy obligation has an expense outside its accepted terms, such as a booth above its maximum or unapproved rentals with valid pricing. Missing or unverifiable pricing still goes through the pricing correction workflow. Covered per-unit expenses continue to support Issue invoice. The unavailable automatic collection capability does not trigger an approval request. Existing additional-charge history remains accessible.

This change is in `apps/admin/src/market/phase14/InvoiceDialog.tsx`, `AdditionalCharges.tsx`, the API read contract in `packages/api/src/market-operations.ts`, and the companion backend’s `src/plugins/market-operations/service.ts`. The invoice and financial-terms regression tests were updated. Collection under per-unit agreements remains disabled until G.4.

## Verification

| Check                                                                         | Result                                                                                                                                          |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `node scripts/test-storefront-jsx-runtime.ts`                                 | Reproduced the failure before the fix. After the fix, the development JSX import stayed callable through a successful production build.         |
| Storefront application, cart link, invoice and additional-charge Vitest files | 31 tests passed in four files.                                                                                                                  |
| Backend `npm.cmd run test:financial-terms-g3`                                 | 13 checks passed in a disposable database. The discounted per-unit draft has no legacy approval options and the collection gate remains closed. |
| Compilation and lint                                                          | Storefront, web admin, and backend dashboard, server, and worker builds passed. Focused ESLint passed.                                          |

The runtime check used local HTTP and executed the resolved JSX module in Node. Browser verification remains manual. The populated demo database was inspected read-only. Boerne’s application form is published, and Texas Wild Seafood Demo had no Boerne application at inspection. Guadalupe’s currently saved Dec 19 draft (invoice 230, agreement 29) is $47.00. Use the amount in the existing record for the walkthrough. The earlier $48 observation is a separate point in the fixture’s history.

## Startup

Use the existing `vendure_demo_market_ops` database and Boerne TEST connected account. Keep the local TEST keys, webhook secrets and account bridge configuration in the existing ignored environment files. Start the processes from these directories. Leave automatic collection and scheduled collection disabled, with collection suspended.

### API terminal

```powershell
Set-Location E:\coding\farmers-market-platform-web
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
Set-Location E:\coding\farmers-market-platform-web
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
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:storefront
```

### Admin terminal

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:admin
```

### Mailpit terminal

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose up -d mailpit
```

Mailpit captures local verification email. Card setup verification works without a separate Stripe CLI terminal. [Mailpit](http://127.0.0.1:8025)

## Manual walkthrough

| Account                       | Email                         | Local fixture password                    |
| ----------------------------- | ----------------------------- | ----------------------------------------- |
| Texas Wild Seafood Demo owner | `texas.wild@example.test`     | `local-identity-regression-only-password` |
| Boerne manager                | `boerne.manager@example.test` | `local-identity-regression-only-password` |

1. **Signed out.** Open the Boerne application. Confirm the cart header and application form appear, and check that the console is clear of the reported `_jsxDEV is not a function` errors. [Boerne application](http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9)
2. **Texas Wild Seafood Demo owner.** Sign in and resume the form. Choose an available market date, a booth and any rental preferences. Review the market-wide per-unit terms, authorize a Stripe TEST card, and submit. The terms and card authorization should be recorded while the application awaits market approval.
3. **Boerne manager.** Find Texas Wild Seafood Demo in Application Submissions and approve it. Check that its approved membership is linked and that its accepted, card-authorized terms are in effect. On the owner account, confirm the same membership and financial terms in Vendor Markets. [Application Submissions](http://localhost:4322/market/application-submissions?channel=26) · [Vendor Markets](http://localhost:4322/vendor/markets)
4. **Boerne manager.** Open Guadalupe Greens’ existing Dec 19 draft, invoice 230. Confirm Issue invoice is available and both approval requests are absent. Close the invoice after checking the actions. [Dec 19 booth invoices](http://localhost:4322/market/finances/invoices?occurrence=166&channel=26)
