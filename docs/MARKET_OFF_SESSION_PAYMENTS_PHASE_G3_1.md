# Phase G.3.1 financial agreements and invoice pricing

## Local changes

- The manager’s proposal dialog opens with Discounts collapsed, including when negotiated discounts already exist. Rate, discount and maximum comparisons update while editing. Send rechecks the current agreement, catalog and policy, then binds the write to the reviewed terms. If those terms change, the dialog keeps the entered values, shows the refreshed amounts and asks the manager to send again.
- Manager and vendor membership views use one financial agreement projection. Vendors see their effective terms, saved payment method and actionable proposal or authorization request. View agreement history expands earlier records. The shared comparison shows changed rates and policies, with Previous terms (unchanged) collapsed. Initial agreements show the full terms and both consent disclosures.
- The manager’s membership view no longer requests or renders Charges under the current terms. Eligibility and invoice logic remain available. The shared flag glyph uses `#FFDF00` for automatic yellow. The vendor directory filters by displayed flag, with the established priority of Red, Orange, automatic yellow, Green and Unflagged. Manual options and private notes retain their existing behavior.
- New automatic-payment applications use the active market-wide booth and rental catalog. Booth choices, rental requests and attendance dates remain operational preferences. Application approval and owner acceptance remain separate. Eligible saved cards can be verified for fresh owner consent. New applicants can use the existing card setup. A live series for the same vendor and arrangement still prevents a competing series.

The UI changes reuse the existing shared Dropdown, Table, Dialog, consent controls, vendor panel, and flag glyph. The domain comparison was extended in the shared FinancialTerms component because it already renders both agreement schemas for managers and vendors.

## Guadalupe Greens and the first renewal failure

The populated Boerne fixture has membership 116, approved and verified, and accepted application 89 with a verified directory link. The previous page loaded application history and membership history independently. It rendered the older application as a second Booth fees workflow even when that application had no current financial terms for the active arrangement. Its proposal went to the application, where the existing live-series safeguard correctly rejected it.

Application agreement 1 was still recorded as effective in its historical arrangement. It has no current payment arrangement version. Membership agreement 27, version 4, is the effective per-unit agreement for automatic-payment arrangement version 1. It carries a $1 Standard booth discount and a $5 G.3 Test booth discount. There was no pending Guadalupe proposal in the inspected history. Guadalupe’s manual flag was Orange. Sycamore Creek Farm (membership 122) had an outstanding proposal and no manual flag. The membership read resolves the current series using verified relationships, arrangement version and lifecycle status. It includes both sources in history. When more than one live series could apply, the page surfaces the conflict and disables the proposal action.

The card records show that the owner accepted the first per-unit agreement (25) on December 8, 2026, at 2:49 p.m. Central. The preceding authorization for agreement 20 was withdrawn at 2:50 p.m. and a new TEST SetupIntent was recorded for agreement 25 shortly afterward. Agreements 26 and 27 reused that newer verified setup. The original record had a consumed SetupIntent, a consent hash and a TEST route. No failed renewal record or matching request log was available to identify the original failure. It was neither conclusively diagnosed nor reproduced. Automated verification reproduced a failed provider observation followed by a successful retry.

Renewal now selects an active card by the applicable agreement and its prior authority when possible, and verifies the original SetupIntent, customer and payment method against the pinned connected account. Transient failure leaves acceptance and earlier effective authority in place. The owner can choose Retry authorization without accepting again. If the provider returns an unusable card, the owner can authorize another card from Payment method. Renewal requires recent sign-in, owner authority, the reviewed disclosure and cardholder confirmation. When terms are accepted with a new application, saved-card consent is staged and bound atomically to submission. The fake-provider tests exercised this with a prior authorization ended by a market arrangement change and a card verified again on the same route.

## Invoice pricing and automatic amendments

A typed booth or rental allocation uses its stored market price minus the vendor’s negotiated discount, floored at zero. The result is compared with the authorized per-unit maximum. A discounted booth line retains the original catalog amount and records the applied discount so the invoice quote can validate its arithmetic. A $50 booth with a $5 discount and $5 flexibility bills $45, with a $50 ceiling. A new allocation during a market price decrease uses its lower catalog snapshot and applies the same discount once. Editing, repricing an unissued invoice, or activating an amendment reads the original allocation amount. Issued invoices preserve their original financial evidence and amounts. The applicable agreement’s invoice due days remain in force, including for per-unit terms. Untyped or unverifiable historic booth snapshots need a verified booth type and retain their historical price evidence.

The existing pricing worker keeps waiting vendors in the queue and reevaluates them after a conflicting proposal resolves. Fresh qualifying saves still restart the five-minute window. The upgrade can requeue outstanding work from a completed G.3 batch. Once the earlier workflow resolves, the worker evaluates current rates, carries negotiated discounts forward and skips identical pending or declined terms. Decreases leave accepted pricing authority in place.

## Verified demo state and migration

Applied to `vendure_demo_market_ops` using the guarded demo migration command:

- `PendingApplicationCardRenewal1802700000000`
- `ResumeWaitingFinancialTermsUpdates1802800000000`

The walkthrough uses the existing Boerne market (market 2, channel 26), its existing TEST connected account, and existing form and vendor records. Fixture preparation is read-only. No reset, seed or fixture generator is needed. Guadalupe’s Dec 19 draft 230 was $50 before this walkthrough, with a $40 Standard booth and a $10 table. It retained agreement 27. Issued invoice 238 remains paid at $45 under agreement 20. Use the existing draft or an unissued draft on a confirmed date. An amendment or an assignment save can rebuild the Dec 19 draft from its allocation evidence. Keep Manna Roots and the unrelated reservations out of the walkthrough.

## Files changed

- Manager and vendor financial views in `apps/admin/src/market/phase14` and `apps/admin/src/vendor`, including `MembershipBoothFees.tsx`, `BoothFees.tsx`, `MarketDetail.tsx`, `application-booth-fees.tsx` and `AcceptFinancialTerms.tsx`. The vendor directory and shared flag stylesheet carry the Yellow filter and color.
- Shared agreement presentation and contract in `packages/ui/src/FinancialTerms.tsx` and `packages/api/src/financial-agreements.ts`. The storefront application, card control and applicant API route use the updated consent flow.
- Companion backend agreement, invoice and card logic in `src/plugins/market-operations`. The invoice quote checks in `src/plugins/payments/invoice-policy.ts` validate the discounted line against its recorded catalog rate. The business API boundary keeps verification outside write transactions. The two migrations above cover staged reuse and deferred work.
- Focused regressions in the web financial terms and vendor flag tests and the backend financial terms, activation and Phase D application suites.

## Startup

Restart the demo API and worker with the settings below. The guarded commands select the populated demo database. Keep existing TEST credentials and webhook secrets in the ignored backend `.env.demo-market-operations`. Keep the existing account bridge in the ignored local web environment. These blocks include every phase setting and leave both automatic collection and scheduled collection disabled.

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
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:serve
```

The migration command is safe to repeat on this prepared database and can be omitted after it reports the schema is current.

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

### Admin terminal

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:admin
```

### Storefront terminal

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:storefront
```

### Mailpit terminal

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose up -d mailpit
```

Mailpit is available locally. [Mailpit](http://127.0.0.1:8025)

### Optional existing Stripe TEST listener

Card setup and renewal retrieve their verification results directly. If already using the local TEST webhook listener for inspection, the command is below. Use the existing connected account and configured sandbox secrets.

```powershell
stripe listen --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

## Manual walkthrough

Use these local demo accounts. Signing in as a different account switches the shared storefront and admin session.

| Account                                           | Email                              | Local fixture password                    |
| ------------------------------------------------- | ---------------------------------- | ----------------------------------------- |
| Boerne manager                                    | `boerne.manager@example.test`      | `local-identity-regression-only-password` |
| Guadalupe Greens owner                            | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026`              |
| New applicant for Boerne, Texas Wild Seafood Demo | `texas.wild@example.test`          | `local-identity-regression-only-password` |

### Boerne manager

- Open the membership and confirm one Booth fees section, the effective terms, payment setup, history and any pending proposal. Charges under the current terms is absent. [Guadalupe membership](http://localhost:4322/market/vendors/memberships/116?channel=26#booth-fees)
- Open Propose financial terms. Confirm Discounts starts closed, then expand it. Change Standard from the existing $1 discount to $2 and collapse and reopen Discounts. The amount persists and the proposed booth rate and maximum update immediately. Try an invalid discount, correct it and send directly. If prices changed while the dialog was open, review the refreshed amounts before sending again.
- In Vendors, filter by Yellow and compare the automatic glyph with an Orange flagged vendor. Yellow appears when there is outstanding financial work and no higher-priority manual flag. Use Sycamore Creek Farm for Yellow and Guadalupe for Orange. Guadalupe stays classified as Orange after the proposal is sent. Yellow stays outside the manual flag picker. [Boerne vendor directory](http://localhost:4322/market/vendors?channel=26)

### Guadalupe Greens owner

- Confirm that the pending update is visible with only changed items in the main comparison. Expand Previous terms (unchanged) to inspect the other rates and policies. Confirm the effective agreement and saved card are visible. Open View agreement history and expand a historical version. [Vendor Booth fees](http://localhost:4322/vendor/markets/116?channel=150#booth-fees)
- Review Fees & Taxes and Terms & Conditions, then accept and authorize the existing eligible saved card. If prompted, sign in again and confirm cardholder consent. A transient failure keeps the acceptance saved and offers Retry authorization. Success shows the accepted proposal in effect after authorization.

### New Boerne applicant

- Sign in as Texas Wild Seafood Demo. The database had no existing Boerne membership or application for this account at inspection. Use the published booth-fees form and choose an available market date and booth preference. Review the full market-wide catalog, including types other than the booth selected. Confirm rates are per booth and per rental item for confirmed dates. Authorize a TEST card using the existing setup and submit. [Boerne application](http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9)
- Return to the manager account to review the submitted application. Market approval still controls whether the application is accepted. The financial agreement activates once the applicable approval, acceptance and payment authorization conditions hold, without a replacement agreement merely for changing the booth or rental preferences. [Manager applications](http://localhost:4322/market/applications?channel=26)

### Boerne manager invoice check

- After the new Guadalupe agreement takes effect, inspect draft 230 for December 19. If it still reflects the stored pre-phase amount, save the existing assignment to rebuild the draft. For a $40 Standard booth with a $2 negotiated discount and an unchanged $10 table, expect $38 + $10 = $48. With $5 flexibility the booth maximum is $43. Use the draft for this check and leave issued invoice 238 and the unrelated reservations in place. [December 19 booth invoices](http://localhost:4322/market/finances/invoices?occurrence=166&channel=26)

## Verification and remaining scope

| Check                                                                                                                           | Result                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend financial terms, vendor flags, storefront application and Phase D UI tests                                             | 41 passed across four files.                                                                                                                                                                                                                                                                                        |
| Backend `npm.cmd run test:financial-terms-g3`                                                                                   | 13 passed. Includes Guadalupe-shaped mixed history, failed legacy renewal and retry, actual booth/rental draft pricing, issued invoice stability, due date, flag precedence and deferred update continuation.                                                                                                       |
| Backend `npm.cmd run test:applications:phase-d`                                                                                 | 7 passed with a valid authoritative booth type fixture.                                                                                                                                                                                                                                                             |
| Backend `npm.cmd exec -- ts-node --project test/market-operations/tsconfig.json test/market-operations/financial-activation.ts` | 5 passed. Includes fresh and returning applicant card setup and renewal, application approval, and membership activation with a fake provider.                                                                                                                                                                      |
| Builds                                                                                                                          | Backend dashboard, server and worker, web admin and Astro storefront compiled locally.                                                                                                                                                                                                                              |
| Static checks                                                                                                                   | Focused ESLint and formatting passed. Root web TypeScript still reports errors in unrelated features and fixtures, including management payments, vendor loyalty, shared table navigation and storefront checkout fixtures. No TypeScript diagnostics were reported for the changed application or financial files. |

The manual browser and live TEST renewal walkthrough remains for the user. Qualification used disposable databases and a fake card provider. The original Guadalupe renewal failure was not recreated with Stripe. Per-unit automatic collection remains disabled until G.4. Incremental unit claims, multiple ordinary automatic collections for the same market date and broad legacy allocation conversion remain G.4 work. The existing adjustment, settlement and refund workflows retain their issued-invoice evidence.
