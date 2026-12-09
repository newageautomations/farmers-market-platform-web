# Phase C.3 market payment arrangements

Every market uses manual invoicing by default. Authorized managers can change the market-wide setting in [Settings → Payments](http://localhost:4322/market/settings/payments?channel=26) or at the top of an application builder. Both selectors read the same saved setting, require confirmation, and submit the same permission-checked command with the version the manager reviewed. Changing the setting leaves the application draft intact. The shared selector composes the existing Radio, Button, Dialog and Alert. Those primitives did not provide the market-specific confirmation and version handling.

## Applications and billing

- Manual invoicing keeps the ordinary application questions, dates, rentals, documents and acknowledgements. Vendors do not review or accept Phase C terms. The booth pricing tab and ordinary agreement panels are hidden. Managers continue using physical booth prices and rental prices, along with the existing invoice, payment and refund tools.
- Automatic mode exposes the existing booth types, flexibility, terms, agreements, financial notifications and agreement-backed invoice safeguards. Only the vendor business owner can accept, and acceptance retains the 15-minute sign-in requirement. Vendors still pay their invoices themselves.
- The market's current setting applies to every published form. If an automatic form has no active booth type or scheduled future date, the builder shows that fees need configuration and the public form pauses submissions. Add the missing information in the builder and publish. A change of arrangement alone never publishes a form.
- Managers can send fresh terms from a verified membership's existing approved application. Memberships without a suitable application show that booth fee setup is needed. There is no standalone membership agreement series yet.

## Switching and financial history

Migration `MarketPaymentArrangement1801400000000` adds append-only market arrangement versions and a nullable, immutable agreement reference to the applicable version. It records the migration boundary for markets with legacy agreements and leaves them in manual mode. The migration preserves existing agreements, acceptance records, events, invoices, payments and refunds.

Arrangement changes, new submissions and agreement decisions serialize on the existing market transaction lock. The backend rejects stale forms, offers and proposals. Switching to manual closes pending proposals, clears related actionable requests, and makes queued proposal emails ineligible for delivery. Authorized historical application and invoice views retain the original terms and references.

Billing retains the original agreement protections for commitments established before the activation ended. New manual commitments use ordinary pricing. Re-enabling automatic payments creates a new activation and requires new vendor acceptance. Historical agreements and manually issued invoices provide no authority for automatic collection.

## Development gate and Phase D

The automatic arrangement is available only with `DEMO_MARKET_AUTOMATIC_PAYMENTS=true` in the guarded local demo environment. Ordinary production markets use manual invoicing. Keep the demo flag set while exercising an active automatic arrangement and use the manager selector to return to manual mode before removing it.

Phase D must bind separate payment authorization to the exact market, vendor, current automatic arrangement version and authorized terms. Revalidate those identities and the arrangement at the payment command boundary. Previously authorized credentials or invoices must never become eligible by switching the arrangement back on. This phase adds no card setup, payment authorization or automatic charges.

## Automatic payments startup and authorization

The web script passed `DEMO_MARKET_AUTOMATIC_PAYMENTS=true` to the Node process running `scripts/demo-loyalty-runtime.cjs`. In the backend's `loadDemoEnvironment()`, the flag was accepted from the shell or demo file and validated, then omitted from the final list of variables returned to the runtime. `installDemoEnvironment()` cleared the inherited `DEMO_*` variables and restored only the filtered configuration. When `MarketOperationsPlugin.localConfiguration()` evaluated the feature gate, the environment had already been loaded and validated, but the flag was undefined. As a result, both selectors received `automaticAvailable: false`.

At gate evaluation, the other values were `APP_ENV=dev`, `NODE_ENV=development`, `DB_HOST=localhost`, `DB_PORT=5432`, `DB_NAME=vendure_demo_market_ops`, and `DB_SCHEMA=public`. `DATABASE_URL`, `PGHOST`, `PGSERVICE` and `PGOPTIONS` were unset. A read-only connection confirmed PostgreSQL reached the persistent demo over IPv6 loopback, selected the `public` schema, and had already applied `MarketPaymentArrangement1801400000000`.

Both selectors use the same market service configured with the selected workspace's `vendure-token`. Settings reads `ownMarketOperations(section: PAYMENT_ARRANGEMENT)` and the application builder reads `ownMarketOperations(section: APPLICATIONS)`. Both reads require `ReadOwnMarketApplications`. Both selectors use `ManageOwnMarketApplications` for edit access and submit Admin GraphQL `marketOperationsCommand` with action `SAVE_PAYMENT_ARRANGEMENT`. `MarketOperationsService.command()` resolves and locks the active market from the request channel, checks current market membership and permissions through `TenantAccessPolicy`, and verifies the administrator before calling `FinancialAgreementService.savePaymentArrangement()`.

The read-only database check confirmed `boerne.manager@example.test` has active owner membership 24 for Boerne market 2 on channel 26. The assigned managed role is scoped to channel 26 and includes `ReadOwnMarket`, `ReadOwnMarketApplications` and `ManageOwnMarketApplications`. `market.manager@example.test` belongs to the separate Bulverde demo market on channel 2. The startup bug disabled the feature for the authorized Boerne manager. If the mutation reaches the feature gate with the flag off, its code is `AUTOMATIC_PAYMENT_ARRANGEMENT_UNAVAILABLE`. A literal `FORBIDDEN` comes from an authorization boundary such as the GraphQL guard or market scope check. The original error response was unavailable for inspection.

The backend demo environment now retains the validated flag through both environment installations used by `serve` and `worker`. The existing production, database and network guards still apply. A caller with valid market read access who lacks the write grant now receives `MARKET_PAYMENT_ARRANGEMENT_PERMISSION_REQUIRED` for this command. Wrong-channel requests still receive `FORBIDDEN`. The web client displays distinct messages for feature unavailability and missing write permission. The correction requires a restart and no new migration or role grant.

### Verification for this correction

- Configuration probes ran the web runtime launcher for both `serve` and `worker` through Vendure config initialization. After the fix, the flag was `true` and both the gate and the plugin reported availability in each process. The probes stopped before bootstrapping the persistent demo.
- `npm.cmd run demo:market-operations:test` passed from the web folder. The guard suite verifies the flag survives both environment loads, rejects invalid flag values, and leaves the feature disabled for production, the ordinary database, a foreign schema, a remote host or an alternate database URL.
- The financial agreements integration suite passed all 17 checks on a guarded disposable PostgreSQL database. The arrangement check verified matching reads, an authorized switch, the feature-unavailable error, the write-permission error for same-market staff, and rejection of a vendor or wrong-channel request. The harness removed the disposable database after success.
- The focused web component test passed for switching from Settings and reading the saved arrangement from the builder. The Vendure server build passed. The combined dashboard build stopped at `APP_ENV_EXPLICIT_MODE_REQUIRED` in its dashboard config loader.

Boerne's saved setting remained Manual invoicing during verification. An interactive switch in the persistent demo is still a manual check. Phase C.3 exposes the configuration and financial terms only. Card setup and automatic collection remain Phase D work.

## Automated verification

| Check                                       | Result                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused frontend tests                      | 46 tests cover the selectors, conditional pricing and membership views, historical links, application completion, rentals and the existing owner acceptance UI.                                                                                                                                                                                                                   |
| Vendure server build and GraphQL generation | Passed locally.                                                                                                                                                                                                                                                                                                                                                                   |
| PostgreSQL integration                      | All 17 checks passed on a guarded disposable database. Coverage includes permissions, stale configuration and acceptance, queued proposal suppression, prior agreement protections, ordinary manual prices and re-enabling automatic mode without restoring older authority.                                                                                                      |
| Persistent demo migration                   | Applied and verified on `vendure_demo_market_ops`. Boerne remains in manual mode with 7 existing agreements, 91 invoices and both Phase C fixture memberships. Boerne, Hill Country Kettle Corn and Manna Roots logins remain present.                                                                                                                                            |
| Lint and type checks                        | Focused lint passed except for the existing five hook errors and five warnings in `market/vendors.tsx`. No TypeScript diagnostics referenced the Phase C.3 web files. Broader frontend and storefront-shop and Willow fixture checks still report existing diagnostics. Vendure's combined dashboard build requires a compatible deployment environment; the server build passed. |

From the backend folder, the guarded integration command uses a disposable database.

```powershell
npx ts-node --project test/market-operations/tsconfig.json test/market-operations/financial-agreements.ts
```

## Integrated manual testing in `vendure_demo_market_ops`

The migration is already applied to the persistent demo. Stop any existing demo API and worker, then run these blocks in separate PowerShell terminals. Set the flag before starting each backend process.

```powershell
Set-Location 'E:\coding\farmers-market-platform-web'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:APP_ENV = 'dev'
$env:NODE_ENV = 'development'
$env:DB_HOST = 'localhost'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DB_SCHEMA = 'public'
npm.cmd run demo:market-operations:serve
```

```powershell
Set-Location 'E:\coding\farmers-market-platform-web'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:APP_ENV = 'dev'
$env:NODE_ENV = 'development'
$env:DB_HOST = 'localhost'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DB_SCHEMA = 'public'
npm.cmd run demo:market-operations:worker
```

Start the admin and storefront in separate terminals if they are stopped.

```powershell
Set-Location 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:admin
```

```powershell
Set-Location 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:storefront
```

### Boerne market manager

Sign in as `boerne.manager@example.test` with `local-identity-regression-only-password`.

1. In Settings → Payments, verify Manual invoicing is selected. Open the [application builder](http://localhost:4322/market/applications/new?channel=26) and verify the same setting. Publish a private test form with a future date and an existing rental and copy its application link.
2. Switch to Automatic payments from Settings. Confirm the dialog explains the impact across the market and that existing invoices will not be charged automatically. Reopen the builder. It should require booth fee setup for the private form. Select an active option from [Booth pricing](http://localhost:4322/market/rentals/booth-pricing?channel=26) and publish the configured form.
3. From [membership 117](http://localhost:4322/market/vendors/memberships/117?channel=26), send a new proposal for the vendor check. Then switch back to manual from the builder. The Settings selector should agree, the Booth pricing tab and membership agreement panel should disappear, and new assignments should use ordinary billing. Check a prior invoice and the [read-only agreement history](http://localhost:4322/market/application-submissions/90?channel=26&section=agreement-history).

### Hill Country Kettle Corn vendor owner

Sign in as `booth-fees.revised@example.test` with `Booth-Fees-Local-Only!2026`.

1. Open the manager's private form in manual mode. Select the date and rental and complete the ordinary fields. No Booth & Fees step or financial acceptance should appear. The [membership](http://localhost:4322/vendor/markets/117?channel=151&account=1) should have no agreement panel.
2. Reopen the link after the manager enables automatic payments and publishes the booth fees. The Booth & Fees step should appear. After the manager sends a proposal, open it from the inbox notification or the urgent request on the [vendor dashboard](http://localhost:4322/vendor?channel=151&account=1). Both links, and the proposal email, open the Booth fees and agreements section of membership 117. A proposal without a verified membership still opens its application.
3. After the manager switches back to manual, reload both pages. The agreement panel and actionable request should disappear. The [historical application link](http://localhost:4322/vendor/applications/90?channel=151&account=1&section=agreement-history) should show the original terms without decision buttons.

Use the existing dedicated Phase C demo vendor records and leave Manna Roots records alone. The existing `npm run demo:market-operations:booth-pricing-fixtures` command is for restoring missing fixture records. It requires an explicit manager switch to automatic mode first and does not change the market arrangement itself.
