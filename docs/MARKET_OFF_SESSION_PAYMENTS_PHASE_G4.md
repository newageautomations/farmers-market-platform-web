# Phase G.4 per-unit accounting and saved-card collection

## What changed

Invoices now belong to a vendor and a market occurrence, never to a booth, in every market. Everything is keyed by occurrence, so two occurrences on the same day (Boerne 167 and 171 on December 26) are independent.

- **Chargeable units.** Each booth and rental a vendor holds for an occurrence is recorded as a unit with its billed price. Units are never edited, only released. Moving, remapping or saving unchanged creates nothing new. An upgrade bills only the difference. A paid unit's credit carries forward through moves, downgrades and reversals, and through a vendor relink.
- **Unit claims.** A unit can sit on only one live issued invoice. A database index enforces this, so no path can charge the same unit twice. Refunds keep the claim, and void-and-replace moves it to the replacement.
- **One unissued invoice per vendor per occurrence.** Issuing freezes the lines. Anything added afterwards starts a new draft, so a vendor can have several issued invoices for one occurrence. This also fixes the Manual invoicing gaps M1 (two booths gave two drafts) and M2 (additions after issue went unbilled).
- **Covered and uncovered lines.** A line is covered when the vendor's accepted terms include that booth type or rental at or below their accepted maximum.
- **Collection.** Individual, bulk and scheduled collection share one admission step under the market lock:
  - **All covered:** the invoice is issued and charged to the saved card.
  - **Mixed, individual or bulk:** the manager can collect the covered part now, which issues a separate invoice for it. The uncovered part stays on the vendor's draft. Alternatively the manager waits and nothing is charged.
  - **Mixed, scheduled:** the vendor is skipped and listed for the manager.
  - **Review binding:** the review is bound to what the manager saw. Any change before confirming forces a fresh review.
- **Cutover.** Existing vendor occurrences convert the first time collection or booth editing touches them, and again whenever a vendor's new terms take effect. Cases that can't be matched safely are flagged for review and blocked from automatic collection, with a plain reason. Historical invoices, payments, refunds and reservations are never changed.
- **Other fixes from the code review.**
  - A shared Stripe account's authority is locked and rechecked right before dispatch.
  - A scheduled run never retries a unit whose earlier charge was declined.
  - A transient review flag clears once the pending payment or refund settles.
  - A legacy vendor's second booth is billed on their draft for manual payment.
  - Vendor booth-cost reports include the new invoices.
- **Product decision (December 9, 2026).** If a manager manually issues a legacy vendor's invoice holding both a covered and an uncovered booth, the vendor pays all of it manually. Issued invoices are never split.

Backend changes are on branch `market-payments-g4` in the API repository:

| Area | Files |
| --- | --- |
| Market operations | `src/plugins/market-operations/{chargeable-units,chargeable-units.entities,entities,service,agreement.service,booth-payment-authorization.service,model,additional-charge-pricing,market-operations.plugin}.ts` |
| Payments | `src/plugins/payments/{invoice.service,invoice.entities,automatic-collection-batch.service,scheduled-collection.service,account.service}.ts` |
| Reporting | `src/plugins/financial-reporting/service.ts` |
| Migrations | `1802900000000-VendorOccurrenceInvoiceUnits`, `1803000000000-AutomaticCollectionUnitBatchLink` |
| Scripts | the dry-run script `scripts/market-operations-demo/invoice-units-dry-run.ts` |
| Tests | the test changes under `test/market-operations/` |

Frontend changes are on the same branch in this repository:

- **API types and errors:** `packages/api/src/{market-operations,errors,transport,financial-agreements}.ts`.
- **Admin market screens** in `apps/admin/src/market/phase14/`:
  - `AutomaticCollection.tsx`: covered and awaiting sections, **Collect $X now** and **Wait for approval**.
  - `OccurrencePaymentCollection.tsx`: covered and awaiting amounts per vendor, plus skipped vendors in scheduled results.
  - `InvoiceDialog.tsx`: the **Paid for items since removed** line and review reasons.
  - `Billing.tsx`, `Assignments.tsx`, `AssignmentBooths.tsx`, `booth-status.ts` and `BoothSchedule.tsx`: find invoices that belong to the vendor.
  - `InvoiceActions.tsx`: **Void and issue replacement**.
  - `MembershipBoothFees.tsx`.
- **Tests:** `tests/automatic-collection-per-unit.test.tsx` and the existing collection tests.

## Verification

All database-backed suites ran one at a time against guarded disposable databases.

| Check | Result |
| --- | --- |
| `npm run build:server` | Passed |
| `npm run test:chargeable-units` (new G.4 suite) | 23 passed, 0 failed |
| `npm run test:financial-agreements` (rewritten for legacy and per-unit flows) | 27 passed, 0 failed |
| `npm run test:financial-terms-g3` | 13 passed, 0 failed |
| `npm run test:payment-automation:model` | 7 passed, 0 failed |
| `npm run test:occurrence-layouts` | 5 passed, 0 failed |
| `npm run test:stripe-connect:invoice-lifecycle` | 15 groups passed |
| `npm run test:market-operations` | 21 passed, 0 failed |
| `npm run test:applications:phase-d` | 7 passed |
| Web vitest: financial-terms-g3, occurrence-payment-collection, scheduled-payment-collection, automatic-collection-per-unit, invoice-adjustments-refunds, assignments-workspace | 60 passed, 0 failed |
| Wider web vitest run (12 files) | 125 of 129 passed. The 4 failures are in `tests/phase15b.test.tsx`, which looks for an "Occurrence summary" label that predates G.4 and is absent at `HEAD`. |
| `npx tsc --noEmit` (apps and packages) | Only the 4 errors that existed before |

**Not verified automatically:**
- None of the new regression tests was run against the code before its fix.
- The shared-account fix is tested at the lock, not with a full disconnect and charge.
- The booth-cost report fix was checked with one read-only query, not a suite.

## Demo database

1. **Backup.** Copied `vendure_demo_market_ops` to `vendure_demo_market_ops_pre_g4` before migrating. Keep it until this walkthrough passes; it is the way back, since the migrations are forward-only.
2. **Dry run** (read-only, on the copy). 186 vendor occurrences: 181 convert cleanly and 5 are flagged for review.

   | Market | Occurrence | Vendor | Reason |
   | --- | --- | --- | --- |
   | Bulverde Market Day Demo | 1 (October 10) | Pucker Up! | Ambiguous booth assignment |
   | Boerne | 124 (December 1) | Manna Roots | Unresolved cancellation |
   | Boerne | 165 (December 10) | Manna Roots | Invoice lines don't match booths |
   | Boerne | 171 (December 26) | Cypress Hollow Honey | Invoice lines don't match booths |
   | Boerne | 168 (January 2) | Pecan Hollow Pantry | Unresolved collection or revised charge (includes historical invoice 236) |

3. **Migration.** `npm run demo:market-operations:migrate` applied both G.4 migrations with no reset, seed or bootstrap. Afterwards the database still had 222 invoices, 363 orders and 67 vendors. The unit tables start empty and fill as occurrences are used.

### Walkthrough fixture (read-only check, December 9, 2026)

Boerne Farmers Market is channel 26 and market 2.

| Vendor | Membership | Accepted terms | Saved card | Existing Boerne invoices |
| --- | --- | --- | --- | --- |
| Guadalupe Greens (Phase C demo), vendor 86 | 116 | Agreement 29, per-unit v5. Standard $37.00 (maximum $42.00), six-foot folding table $10.00 | Active | **166 (December 19):** draft 230, $47.00 (Standard · Booth S1 and a six-foot folding table). **171 (December 26):** invoice 238, paid, $45.00 (Standard · Booth A02) |
| Texas Wild Seafood Demo, vendor 1 | 124 | Agreement 30, per-unit v5. Standard $40.00 (maximum $45.00) | Active | None, and no booth assignments |

Boerne's scheduled collection setting is off. Occurrences 167, 170 and 171 have completed scheduled runs. Occurrence 179 (January 16, 2027) has no run.

## Startup

Use the existing ignored backend `.env.demo-market-operations` for the Stripe TEST keys and webhook configuration, and the existing ignored web environment. These settings turn on Automatic payments, manager collection and scheduling, and lift the collection suspension so TEST charges dispatch. Start Docker Desktop first.

### API terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'true'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'false'
$env:STRIPE_RECOVERY_ENABLED = 'true'
$env:DEMO_EMAIL_CAPTURE = 'true'
npm.cmd run demo:market-operations:serve
```

### Worker terminal

Start the worker only when a step says so (see scenario 4).

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'true'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'false'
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

[Mailpit](http://127.0.0.1:8025)

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform'
docker compose up -d mailpit
```

## Manual walkthrough

| Role | Local account | Local demo password |
| --- | --- | --- |
| Boerne manager | `boerne.manager@example.test` | `local-identity-regression-only-password` |
| Guadalupe Greens owner | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026` |
| Texas Wild Seafood owner | `texas.wild@example.test` | `local-identity-regression-only-password` |

**Where to look:**
- **Manager:** [Assignments](http://localhost:4322/market/assignments?channel=26), [Invoices](http://localhost:4322/market/finances/invoices?channel=26) and the occurrence pages, such as [occurrence 166](http://localhost:4322/market/occurrences/166?channel=26).
- **Vendors:** [Guadalupe Booth fees](http://localhost:4322/vendor/markets/116?channel=150#booth-fees) and [Texas Wild Booth fees](http://localhost:4322/vendor/markets/124?channel=3#booth-fees).
- **Charges:** for every card charge, the review shows the booth fees, the online payment fee and the card total. Check the same amounts in the Stripe TEST dashboard for Boerne's connected account.

### 1. Individual incremental charge (Guadalupe, occurrence 171, December 26)

1. **Set up.** As manager, open Assignments for occurrence 171 and add a **Six-foot folding table** rental to Guadalupe's booth A02. Paid invoice 238 stays as it is, and a new draft appears holding only the $10.00 table.
2. **Collect.** Open **Collect payment** for Guadalupe on occurrence 171. Expect:
   - every line under **Covered by the vendor's terms**;
   - no **Wait for approval** choice;
   - a card total of the $10.00 table plus the online payment fee.

   Confirm.
3. **Verify.** The new invoice is **Paid** and invoice 238 is unchanged. Guadalupe can't be collected again for occurrence 171.
4. **Same day, separate occurrence.** On occurrence 171, Cypress Hollow Honey shows the review reason from the dry run, and collection is blocked for them only. Occurrence 167, also December 26, is unaffected.

### 2. Mixed invoice collected covered-only (Guadalupe, occurrence 166, December 19)

1. **Create something the vendor's terms don't cover.** As manager, add a new rental option, for example "G.4 banner stand" at $20.00. Guadalupe accepted her terms before it existed, so it is uncovered.
2. **Add it.** On occurrence 166, add one banner stand to Guadalupe's booth S1. Her one draft now holds $47.00 covered and $20.00 uncovered. This also tests the cutover, because draft 230 was created before G.4.
3. **Wait.** Open **Collect payment** and expect:
   - a **Covered by the vendor's terms** section totalling $47.00;
   - an **Awaiting the vendor's approval** section with $20.00;
   - **Collect $47.00 now** and **Wait for approval**.

   Choose **Wait for approval**. Expect "Nothing was charged".
4. **Collect the covered part.** Open the review again and choose **Collect $47.00 now**. Expect a new issued invoice for $47.00 marked **Paid**, and Guadalupe's draft holding only the $20.00 banner stand.
5. **Stale review.** Open the review, then in a second tab change Guadalupe's rentals on occurrence 166, then confirm in the first tab. Expect a message to review again, with nothing charged.

### 3. Bulk collection (occurrence 166, December 19)

1. **Set up Texas Wild.** As Texas Wild, mark **Attending** for December 19. As manager, approve them for occurrence 166 and assign a **Standard** booth. Their draft is $40.00, all covered.
2. **Review.** Open occurrence 166's payment collection. Expect:
   - Texas Wild: "$40.00 covered";
   - Guadalupe: "$0.00 covered · $20.00 awaiting approval".

   Select both and review. Only covered amounts are charged.
3. **Confirm.** Texas Wild's invoice becomes **Paid**. Guadalupe is not charged, and her $20.00 draft remains.
4. **Retry.** Run the bulk review again and confirm that neither vendor can be charged a second time.

### 4. Isolated scheduled run (occurrence 179, January 16, 2027)

1. **Keep the worker stopped while configuring.**
2. **Set up both vendors.**
   - Texas Wild: as Texas Wild, mark **Attending** for January 16. As manager, approve and assign a **Standard** booth.
   - Guadalupe: do the same, then add one "G.4 banner stand" so her draft is mixed.
3. **Turn the schedule on.** As manager, open [Payment settings](http://localhost:4322/market/settings/payments?channel=26) and turn on **Collect booth fees on a schedule**, then save and confirm.
4. **Isolate occurrence 179.** On every other upcoming occurrence with no started run, set **This date** to **Do not collect on a schedule** and save. At preparation these were 165, 166, 168, 169, 172 and 173; check the [occurrence list](http://localhost:4322/market/occurrences?channel=26) for others. Leave the completed runs on 167, 170 and 171 alone.
5. **Set the run time.** On [occurrence 179](http://localhost:4322/market/occurrences/179?channel=26), choose **Custom schedule**, **Before market day**, with the number of Central calendar days from today to January 16. Set a time 15 minutes ahead, then save and confirm.
6. **Start the worker** with the worker block above, and leave it running through settlement.
7. **Check the results.** Open the newest **Scheduled** run under **Recent collections** on occurrence 179. Expect:
   - Texas Wild collected once;
   - Guadalupe listed as skipped, awaiting approval, with her covered and awaiting amounts.

   Refresh after another worker sweep and confirm nothing new was charged.
8. **Turn it off.** Turn off **Collect booth fees on a schedule** again.

### 5. Ledger, receipts and Stripe

- **Invoices list:** each paid invoice shows one payment. The invoice dialog's totals match the review.
- **Vendor notifications and Mailpit:** Guadalupe and Texas Wild each have a payment receipt per collected invoice.
- **Stripe TEST dashboard:** for Boerne's connected account, one payment per collected invoice, with amounts and application fees matching the reviews. There are no duplicate charges after worker sweeps or a repeated review.
- **Paid for items since removed (optional).** As manager, remove the folding table from scenario 1. Guadalupe's paid invoice then shows **Paid for items since removed** with the existing **Refund payment** and **Adjust** actions. Nothing is refunded automatically.

## Cleanup after the walkthrough

- Drop `vendure_demo_market_ops_pre_g4` once you're satisfied.
- Drop the leftover disposable `vendure_test_*` databases from failed test runs.
