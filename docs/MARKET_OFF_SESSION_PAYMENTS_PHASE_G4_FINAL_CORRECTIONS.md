# Phase G.4 final corrections: collection UI, invoice organization, rental overrides and notifications

This round fixes the issues left after the G.4 correction walkthrough. The G.4 architecture is unchanged: reserve-at-confirm, separate invoices for later additions, vendor-and-occurrence invoices, unit claims, booth replace/unassign/move, and Refund removed items. Earlier rounds: [G4](MARKET_OFF_SESSION_PAYMENTS_PHASE_G4.md), [corrections](MARKET_OFF_SESSION_PAYMENTS_PHASE_G4_CORRECTIONS.md).

Everything is uncommitted on branch `market-payments-g4` in both repositories. **This round adds no migration.** Restart the API and the worker to pick up the backend changes.

Labels used below:
- **Implemented:** code changed and read back.
- **Automated:** covered by a passing test listed under Automated verification.
- **Awaiting manual test:** not yet seen in a browser or real email.

## 1. Findings and root causes

### Collect payment missing from an incremental rental invoice (item 7)

The backend was not the cause.
- **What the backend does:** a new reproduction covers a units draft created while another collection for the same vendor and date is still being prepared, then the same draft after that collection settles, plus a rental-only draft. In every case the per-invoice review returns a collect key (`test/market-operations/chargeable-units.ts:668`).
- **The only keyless case:** a draft id that a later rebuild voided. Its replacement has a key.
- **Collections:** each entry point already filtered collections to the opened invoice (`Billing.tsx:457`, `:541`).

The backend is ruled out; the exact cause wasn't reproduced. What the dialog did wrong:
- **The check ran invisibly.** The dialog asks the server whether the invoice can be collected and shows **Collect payment** only once the answer has a collect key. While that check was loading, or after it failed, the dialog showed nothing: no button, no message.
- **It can be slow.** The check rebuilds the vendor's invoices under the market lock. Stripe dispatch holds that lock only in short planning steps, not during the card call, so overlap is unlikely to explain a long wait. The check also runs through the page's load gate (`packages/ui/src/load-gate.tsx`), which can hold a finished read for up to 8 seconds while other page reads are still in flight.
- **Already-paid invoices gave no reason.** Invoices 255 and 256 (Texas Wild, folding chairs, occurrence 166) are now **Paid**. Opening them correctly offers no collection, but the old dialog never said why.

Which of these the user hit is **Suspected, not reproduced**: no browser checks were run.

**The fix: one shared eligibility hook**, `useInvoiceCollection` (`AutomaticCollection.tsx:427`). It is used by `InvoiceDialog` from every entry point: assignment cards, occurrence results, the main Invoices list and the new membership Invoices tab.
- **States:** none, settled, reserved, loading, error, blocked (with reason) or available.
- **Fresh read:** it re-reads on every open and whenever the invoice's revision, status or amounts change.
- **The dialog now shows:**
  - "Checking saved card" while loading;
  - an alert with **Check again** on error;
  - the eligibility pill and reason when blocked;
  - "Saved-card payment isn't available for this invoice right now" with **Check again** when the server returns no usable row (`InvoiceDialog.tsx`).
- **Manual-invoicing markets:** the server returns no saved-card data, so nothing about saved cards is shown.
- **Nothing becomes collectable that wasn't:** reserved, paid, refunded, unauthorized and ineligible invoices still can't be collected. **Issue invoice** is unchanged.

### Additional charges (N) button in the collection modal (item 4)

- **Where it came from:** `ManagerAdditionalCharges` was still rendered directly under the selection table (`OccurrencePaymentCollection.tsx`, old lines 546-552). The previous report said it was removed, but only the per-vendor buttons were.
- **The count:** legacy additional-charge approval requests (`MarketAdditionalCharge`) for the occurrence, in any status, up to 80.
- **Clicking it:** opens a request history with Review and Withdraw.
- **Not related to:** uncovered expenses or G.5.

It duplicated the approval workflow, which still exists on Assignments and the membership page, so it was **removed from the collection modal**. The test that should have caught it matched only the exact name "Additional charges". It now matches by pattern and also asserts that no approval-request read happens.

### Refunded invoice shown as Complimentary (item 9)

- **The cause:** `invoiceBillingStatus` returned COMPLIMENTARY for any paid invoice with a zero total. That is the state invoice 253 is in after **Refund removed items**:
  - card payment 84 for $10.00;
  - completed refund 12;
  - adjustment 29 for −$10.00;
  - total and paid now both $0.
- **The fix (`invoice-status.ts:22`):** status derivation now receives each invoice's payment and refund evidence from every caller (Billing, scoped invoices, membership summaries, the vendor invoice modal, the vendor booth list, the assistant).
- **The rules now:**

| Invoice | Status |
| --- | --- |
| Real money paid, a completed refund, and nothing still paid (paid amount or total is $0) | **Refunded** |
| No real payment and no refund (a $0 invoice, or settled only as complimentary or waived) | **Complimentary**, as before |
| Partly refunded, money still kept | **Paid** |
| Removed-item refund still pending or under review | **Paid**, as decided earlier |
| Money paid for items since removed | **Overcharged**, unchanged |

- **No Partially refunded status:** it was left out on purpose. Existing Paid filters and the assistant's status text have no entry for it, so those invoices would have dropped out of them.
- **What counts as settled:** web views treat Refunded as settled everywhere. The amount isn't due again, and it can't be collected.
- **Evidence kept:** payments, refunds and adjustments are unchanged.

### Premature "you owe $10" email (item 10)

Evidence from `vendure_demo_market_ops` (times UTC):

| Time | Event |
| --- | --- |
| 20:52:41 | Guadalupe's second six-foot folding table ($10.00, unit 28, occurrence 166) allocated. **No notification.** The test notes called this a folding chair, but chairs are $3; the $10 item is the table. |
| 20:52:58 | Manager confirmed collection batch 13. In one transaction: invoice 258 split from draft 245, issued, and collection 33 reserved. The normal invoice-issued fact was published. |
| 20:53:00 | Email "Invoice #258 … outstanding $10.00" sent from that fact. |
| 20:53:20 | Card payment 88 settled. |
| 20:54:00 | Receipt sent, including "Awaiting your approval: $20.00" (draft 245's uncovered banner stand). |

- **Root cause:** reserve-at-confirm issues the invoice internally, and that issuance went through the normal path that sends the payment request. The invoice was not a draft when the email went out. The allocation itself sent nothing.
- **Fix, in payments:**
  - Issuance by saved-card collection (individual, bulk and scheduled) now marks the issued fact with `issuance: 'AUTOMATIC_COLLECTION'` (`invoice-facts.ts:19`, `invoice.service.ts:620`, `:708`).
  - It also skips the in-app invoice notice (`service.ts:3913`).
- **Fix, in communications:** a marked fact creates no payment-request email (`intent.service.ts:61`, `:172`).
- **When collection ends without charging:** if a saved-card collection is cancelled without charging and leaves the invoice open, with no decline or attention email sent, payments publishes a normal, unmarked issued fact (`invoice.service.ts:1523`, called from `:1393`, `:1448`, `:1468`). That covers a payment never sent or a request Stripe rejected, and the vendor then gets the usual payment request once. Collections in review or awaiting recovery send nothing new.
- **Unchanged:**
  - Manager **Issue invoice**, reissue and manual-invoicing markets still send the normal invoice email.
  - Receipts after success, and the payment-attention email after a decline, are unchanged.

### Email links and outstanding expenses (item 11)

- **The cause:**
  - The receipt linked to `/vendor/booths?invoice=258`. The booths page opened an invoice only when `occurrence=` was present (`booths.tsx:189`, `:523`).
  - Without it, the default "awaiting payment" filter hid the paid booth.
  - Invoice-issued emails linked to the bare `/vendor/booths`.
- **The fix:**
  - **Links:** every invoice email for a linked vendor uses `/vendor/booths?channel=<vendor channel>&account=1&occurrence=<id>&invoice=<id>` on the configured admin origin (`communication-operational-projections.ts:34`, `:645-652`, `:701-707`, `:724`, `:469`, `:511`).
  - **Opening the invoice:** the booths page opens the shared invoice modal for `invoice=`, with or without `occurrence=`, even when the invoice is paid (`booths.tsx:199-206`, `:256-290`). If the invoice isn't in the list, the page makes one server read, and server access checks decide the result. A refused or unknown invoice shows "This invoice could not be opened…" and no invoice data. Closing doesn't reopen it.
  - **Guests:** they still get only their secure guest link. No link grants access by itself: `ownBoothInvoice` checks the signed-in vendor, its verified directory link and the invoice's vendor.
  - **Signed-out sessions:** the sign-in round trip keeps `occurrence` and `invoice`. A fix in `account-login.ts:156-158` now also strips the one-time `account=1` when the destination is restored from the cookie; before, a reload could start sign-in again.
- **"View outstanding expenses":** receipts get this second button only when other payable or awaiting-approval amounts exist for that vendor and market date (`projections.ts:488`, `content.ts:119`, `:560`, `:707`).
  - It opens the booths page for that date, without `invoice=`. That page lists issued invoices and draft expenses ("Not issued yet").
  - Why not the Booth fees page: it doesn't show per-date items awaiting approval (`application-booth-fees.tsx:207-230`).
  - The receipt keeps three things apart: the invoice just paid, other payable amounts, and amounts awaiting approval. It never offers to pay unissued or unapproved items. No additional-charge approval button was added (G.5).

### Removed-item credit safety (item 12)

- **(a) Refund under review (fixed).** A removed-item card refund that moved to REVIEW dropped out of the "returned" amount. Its credit could then be reused if the item was added again before the refund settled. REVIEW now counts as returned (`chargeable-units.ts:122`), with a regression test. Only refunds marked as removed-item refunds are affected, and nothing is counted twice: the adjustment is still written only when the refund completes.
- **(b) Forgiven unpaid amounts (documented only).** A negative **Adjust** with no refund still leaves the units' carried credit in place. This round's changes don't touch it.
  - **Recommended fix:** count negative adjustments for every claimed invoice, net of manual positive surcharges, so reversing a surcharge doesn't remove real credit. It needs its own tests.

## 2. What changed for the manager

### Individual collection (item 2)

**Implemented, Automated; animation awaiting manual test.**
- Confirming **Collect payment** switches the dialog at once to a processing stage. It uses the spinning ring already used for vendor invoice payments, and stays up while the request is in flight.
- The request is sent once: a lock prevents double submission.
- The real result then decides what's shown:

| Result | Dialog |
| --- | --- |
| Charged | Animated check, "Payment collected" |
| Card declined | "Payment declined", with the existing failure shake |
| Stripe rejected the request | "Payment not collected" |
| Still processing | "Payment still processing", with a note that it finishes even if you close the window |
| Vendor confirmation needed, under review, waiting for approval, or a lost/timed-out request | A pending state. Never shown as a decline. |

- **Done** closes it and refreshes the list. The page-level result alert is gone.
- The server still reserves and issues during confirmation. Closing the dialog after the request has been accepted doesn't stop anything.

### Collect payments modal (items 3 and 5)

**Implemented, Automated; visuals awaiting manual test.**
- **Selection table:** a plain shared `FarmstandTable`, with no card around it, in three columns: Vendor, Invoice, Eligibility.
  - **Eligibility pills:** **Fully** or **Partially**.
  - **What's listed:** only vendors with eligible outstanding expenses, as before.
  - **Amounts:** the covered and awaiting-approval amounts appear on the review step.
- **Labels for blocked rows:** **No card on file**, **Approval required** and **Needs review** are used where ineligible rows appear: skipped rows in results and blocked invoices in the dialog. They are applied only to reason codes they describe truthfully. Other reasons show their sentence without a pill.
- **Result column:** one pill per row.
  - **Processing** pulses gently; the animation is off under reduced motion.
  - Terminal pills: **Successful**, **Declined**, **Pending**, **Skipped**.
  - **Not collected** when Stripe rejected the request before any card attempt. This label isn't from the original list; say if you'd rather show **Declined**.
- **Error or recovery detail:** a muted line under the vendor name. Scheduled results still list skipped vendors with the reason.
- **Unchanged:** the wizard-height and stage animations.

### Vendor membership Invoices tab (item 6)

**Implemented, Automated; awaiting manual test.**

**The tab:**
- A new **Invoices** tab on the vendor membership page (`vendors.tsx:133-157`, `:849-867`). It needs billing read permission; actions need billing manage permission.
- It lists every booth and rental invoice for that vendor in the market: settled, outstanding, void history, and several invoices on one date.
- **Columns:**
  - **Invoice:** "Draft" when there is no number yet.
  - **Market date**, **Amount**, **Collection method**, **Status**.
- **Filter and paging:** a status filter (including Refunded) and pagination, 10 per page.
- **Opening a row:** the shared `InvoiceDialog` with every applicable action, including Collect payment.
- **Collect from the eligibility table:** the per-date eligibility table moved here from Booth fees, so individual collection by date still works. Its "Unavailable" text is now "Not invoiced yet". Its review dialog now uses the same in-dialog processing and result stage as the invoice dialog (no page alert).

**Booth fees** keeps financial terms, agreement history, saved-card authorization and the additional charges panel.

**Collection method** is derived on the server from stored evidence only (`invoice-status.ts:40`, `:66`):

| Pill | Evidence |
| --- | --- |
| **Offline** | A recorded non-card payment |
| **Invoice** | A card payment through the vendor's invoice checkout (a collection with no saved-card key) |
| **Scheduled** | A saved-card collection started by a schedule (scheduled initiation, or a scheduled batch) |
| **Charged** | Any other saved-card collection, individual or bulk |
| **Mixed** | Several of the above |

- Unpaid invoices, complimentary and waived settlements, and payments with no linked collection show "—". The method is never guessed from the current agreement.
- The data comes from the existing BILLING read with a new `{ membershipId }` input. It is scoped to that vendor in the manager's market, and permission checks are unchanged (`service.ts:610`, `:847`).
- **Why a new component:** no existing view lists one vendor's invoices across dates; the main Invoices list is per date and per market. `MembershipInvoices.tsx` is assembled from existing pieces (Panel, FarmstandTable, StatusBadge, Badge, MarketsPagination, InvoiceDialog) with no new styles. It isn't in `UI_COMPONENTS.md` yet. That registry is approval-controlled, so I haven't edited it.

### Rental quantities above inventory (item 8)

**Implemented, Automated; awaiting manual test.**

There are two limits per rental option. The one you hit was almost certainly the per-vendor maximum (tables: 4 per vendor; 30 in stock).

**Manager allocation (`Assignments.tsx:94`, `:904-945`, `:1005-1037`):**
- Typing a quantity above either limit shows "You are exceeding the available quantity by N. You can still save this assignment."
- Stock is counted against other vendors' allocations on the same date.
- Saving sends `allowOverallocation: true`, and only then.

**On the server (`service.ts:222`, `:1901`, `:2882`, `:3392`, `:3407`, `:3486`, `:1542`):**
- **What the flag allows:** with it, ASSIGN accepts up to 1000 units, a whole number of 0 or more. Each override is audited as `RENTAL_OVERALLOCATION_OVERRIDE`.
- **Without the flag, limits apply only to increases.** An already over-allocated assignment can be re-saved, or moved at the same rate, without being rejected.
- **Configured limits stay unchanged.** Saving a rental option, for example renaming it, checks committed quantities only when capacity is being lowered.
- **Unchanged:**
  - Vendor applications, rental requests, agreements, the assistant, copy assignments and recurring rules.
  - Per-unit pricing, vendor discounts, authorization limits, incremental invoices and claims.

## 3. Files changed in this round

**API (`farmers-market-platform`):**
- `src/plugins/market-operations/service.ts`, `invoice-status.ts`, `chargeable-units.ts`, `invoice-facts.ts`
- `src/plugins/payments/invoice.service.ts`
- `src/plugins/assistant/domains/manager-invoices.ts`
- `src/communication-operational-projections.ts`
- `src/plugins/communications/intent.service.ts`, `content.ts`, `email-design/samples.ts`
- Tests:
  - `test/market-operations/chargeable-units.ts` (g4-corrections mode now 43 checks);
  - new `test/communications/g4-invoice-notifications.ts`;
  - `test/market-operations/occurrence-layouts.ts` (expectation after a layout clear, see section 4).
- `package.json`: new script `test:communications:g4-invoice-notifications`.

**Web (`farmers-market-platform-web`):**
- `apps/admin/src/market/phase14/`: `AutomaticCollection.tsx`, `InvoiceDialog.tsx`, `OccurrencePaymentCollection.tsx`, `Billing.tsx`, `MembershipBoothFees.tsx`, `Assignments.tsx`, new `MembershipInvoices.tsx`, plus `booth-invoices.css`.
- `apps/admin/src/market/vendors.tsx`, `presentation.tsx`
- `apps/admin/src/vendor/booths.tsx`, `BoothInvoicePayment.tsx`
- `apps/admin/src/account-login.ts`
- `packages/api/src/market-operations.ts`, `booth-invoice.ts`
- Tests:
  - new `g4-final-collection`, `g4-membership-invoices`, `g4-invoice-deep-link`;
  - updated `occurrence-payment-collection`, `invoice-adjustments-refunds`, `g4-corrections`, `assignments-workspace`.

## 4. Automated verification

API database suites ran one at a time against disposable databases.

| Check | Result |
| --- | --- |
| `npm run build:server` | Passed (after all changes) |
| `npm run test:g4-corrections` | 43 passed, 0 failed |
| `npm run test:chargeable-units` | 23 passed, 0 failed |
| `npm run test:market-operations` | 21 passed, 0 failed |
| `npm run test:financial-agreements` | 27 passed, 0 failed |
| `npm run test:stripe-connect:invoice-lifecycle` | 15 groups passed |
| `npm run test:financial-terms-g3` | 13 passed, 0 failed |
| `npm run test:occurrence-layouts` | 5 groups passed, after one expectation update (below) |
| `npm run test:communications:g4-invoice-notifications` | 12 passed |
| `npm run test:communications:email-operational` | Fails as before this round: rule list vs catalog (`email-operational.ts:87-88`) |
| `npm run test:communications:email-templates` | Fails as before: the committed FINANCIAL_AGREEMENT sample hard-codes its business name, so the escaping check fails (`email-templates.ts:99`). Not touched here. |

`occurrence-layouts` first failed at `:345`. Clearing a layout removes a paid booth, so that invoice now reads **Overcharged** ($35.00 paid for a removed booth). That is the overcharge behaviour approved and tested in the previous round. This suite hadn't been rerun since then. The check now expects Overcharged for paid invoices and still requires everything else on the invoice to be unchanged.

Web vitest, one file at a time:

| File | Result |
| --- | --- |
| g4-final-collection | 35/35 |
| g4-membership-invoices | 5/5 |
| g4-invoice-deep-link | 10/10 |
| g4-corrections | 14/14 |
| occurrence-payment-collection | 10/10 |
| invoice-adjustments-refunds | 8/8 |
| scheduled-payment-collection | 8/8 |
| automatic-collection-per-unit | 6/6 |
| assignments-workspace | 25/25 |
| booth-invoice-bulk | 8/8 |
| stripe-connect-phase-g | 19/19 |
| financial-terms-g3 | 10/10 |
| additional-charge-approvals | 5/5 |
| unified-authentication | 24/24 |
| overview-destinations | 7/7 |
| booth-fees-admin-phase-c | 4 failures, the same four tests as before this round |

- **TypeScript:** `npx tsc --noEmit` (apps, packages) shows only the 4 standing errors.
- **Prettier:** clean on every touched web file.
- **ESLint:** React-hook style errors remain.
  - `vendors.tsx`: the same `use-memo` errors as at HEAD.
  - `booths.tsx:221`: matches the `set-state-in-effect` error at HEAD:201.
  - New in uncommitted G.4 code: `booths.tsx:277`, `OccurrencePaymentCollection.tsx:591` (`set-state-in-effect`) and `Assignments.tsx:845` (`preserve-manual-memoization`).

**What the tests cover:**
- **Collection screens:**
  - processing appears immediately; the real result decides the final state; no double confirm; pending results never show as declined;
  - result pills; the plain table and its eligibility labels; no Additional charges in the modal;
  - collect available, with loading and error states, on an incremental units draft;
  - refunded invoices not collectable;
  - the no-row message, and nothing shown for manual-invoicing markets.
- **Membership Invoices tab and labels:**
  - membership Invoices rows, drafts and collection methods;
  - Refunded versus Complimentary.
- **Rentals:**
  - the over-limit warning and when the flag is sent;
  - over-allocation billing with configuration unchanged;
  - re-save and move without the flag.
- **Notifications and links:**
  - marked and unmarked issued facts and the released fact;
  - receipt outstanding amounts and the second button;
  - email links naming the right vendor and invoice;
  - deep-link open, refusal and no reopen, and the sign-in round trip.

**Not automated:**
- The full communications pipeline with a real marked fact (the decision function is unit-tested, and the payments side is covered by the g4 suite).
- The INVOICE collection method, which has no vendor-checkout fixture in that suite.
- The membership per-date review's processing stage (it reuses the review component tested through the invoice dialog).
- The vendor booth list's Refunded label against the real API (the web side is tested with mocks).
- Anything visual.

## 5. Environment and startup

- **Database:** `vendure_demo_market_ops`. No migration is needed this round, and the database has not been reset. The pre-G.4 backup `vendure_demo_market_ops_pre_g4` is kept.
- **Scheduled automation:** off (`DEMO_MARKET_PAYMENT_AUTOMATION='false'`).
- **Worker:** keep it running for every collection and refund test.
- **Docker:** start Docker Desktop first.
- **Secrets:** Stripe keys and webhook secrets are already in the git-ignored env files. None are shown here.

### API terminal

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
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

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
$env:DB_NAME = 'vendure_demo_market_ops'
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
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

### Admin, storefront, Mailpit and Stripe listener

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:admin
```

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:storefront
```

```powershell
Set-Location -LiteralPath 'E:\coding\farmers-market-platform'
docker compose --profile email-capture up -d --pull never mailpit
```

```powershell
stripe listen --latest --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

If the listener prints a different signing secret from the one already saved in the ignored backend env file, update that file, then restart the API and worker.

### Accounts (local test-only passwords)

| Role | Account | Password |
| --- | --- | --- |
| Boerne manager | `boerne.manager@example.test` | `local-identity-regression-only-password` |
| Guadalupe Greens (membership 116, vendor channel 150) | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026` |
| Texas Wild Seafood (membership 124, vendor channel 3) | `texas.wild@example.test` | `local-identity-regression-only-password` |
| Preorder Fee D Market manager (manual invoicing, market 34, channel 88) | `stripe-fee-d-manager@example.test` | `Local-Fee-D-2026!` |

Stripe TEST card: 4242 4242 4242 4242, any future expiry, CVC 123, ZIP 78006.

### Pages

- [Assignments](http://localhost:4322/market/assignments?channel=26)
- [Invoices](http://localhost:4322/market/finances/invoices?channel=26)
- [Occurrence 166 (Dec 19)](http://localhost:4322/market/occurrences/166?channel=26)
- [Occurrence 171 (Dec 26)](http://localhost:4322/market/occurrences/171?channel=26)
- [Guadalupe membership](http://localhost:4322/market/vendors/memberships/116?channel=26#invoices)
- [Texas Wild membership](http://localhost:4322/market/vendors/memberships/124?channel=26#invoices)
- [Mailpit](http://127.0.0.1:8025)

## 6. Current fixture state (read-only check, 2026-12-09)

Nothing was reset.

**Guadalupe:**
- **Occurrence 171:**
  - legacy invoice 238, Paid;
  - 244 and 252, Paid;
  - 253, Paid, then fully refunded (now shows **Refunded**);
  - **draft 257**: one $10.00 table, covered by her terms.
- **Occurrence 166:**
  - 246 and 258, Paid;
  - **draft 245**: $20.00 banner stand, awaiting approval.
- **Occurrence 168:**
  - 251, Paid;
  - **draft 250**: $20.00 banner stand, awaiting approval.

**Texas Wild:**
- **Occurrence 166:** 247, 248, 254, 255 and 256, all Paid.
- **Occurrence 168:** 249, Paid.

**Rental limits:**
- Six-foot folding table: $10, 4 per vendor, 30 in stock.
- Folding chair: $3, 8 per vendor, 80 in stock.

## 7. Targeted manual walkthrough

Sign in as the Boerne manager unless a step says otherwise.

1. **Individual collection animation.**
   - Open draft **257** (Guadalupe, occurrence 171) from the Invoices list or the assignment card.
   - Expect **Collect payment**, with a short "Checking saved card" first. Review and confirm.
   - Expect the processing ring at once, then the animated **Payment collected**, then **Done**. You can't click twice.
2. **Selection table.**
   - Add one folding chair to Texas Wild's booth on occurrence 166. Their earlier invoices there are paid, so this creates a new covered draft.
   - Open **Collect payments** on occurrence 166. Expect a plain table (no card): Vendor, Invoice, Eligibility, with Texas Wild marked **Fully**.
   - Guadalupe is not listed: her only outstanding item there (draft 245) awaits approval.
   - No **Additional charges** button.
3. **Results pills.** Confirm the collection. Each row shows **Processing** with a gentle pulse, which becomes **Successful** (or another single pill) after refreshing.
4. **Membership Invoices tab.**
   - Open Guadalupe's membership, then **Invoices**. Every invoice above is listed, including drafts (shown as "Draft") and several per date.
   - **Collection method:**
     - 252 and 258: **Charged**.
     - Legacy invoice 238: whatever its payment records show: **Offline**, **Invoice**, or "—" without evidence.
     - Drafts: "—".
   - Clicking a row opens the usual invoice dialog.
   - **Booth fees** still shows terms, agreement history and card authorization.
5. **Collect from an incremental rental invoice.**
   - After step 3, add another chair to Texas Wild on occurrence 166.
   - Open the new draft from (a) the assignment card, (b) the Invoices list and (c) the membership Invoices tab. Each offers **Collect payment**.
   - Open a paid invoice: no collect, with the status shown.
6. **Rental override.**
   - On Guadalupe's occurrence 166 booth, set tables to 6 (her limit is 4).
   - Expect "You are exceeding the available quantity by 2. You can still save this assignment." Save. The quantity is kept and billed per unit on a new draft.
   - The table option still shows 4 per vendor and 30 in stock.
   - Re-save the assignment unchanged: no error.
7. **Refunded status.** Invoice **253** shows **Refunded** in the Invoices list, its dialog and the membership tab (Guadalupe's booths page too). A genuine $0 complimentary invoice still shows **Complimentary**.
8. **No premature payment request.**
   - With Mailpit open, collect step 6's new draft through **Collect payments** (covered part).
   - Expect **no** "Invoice #… outstanding" email for it, only the receipt after the charge settles.
9. **Receipt with outstanding expenses.**
   - The receipt from step 8 lists this invoice as paid in full, then "Awaiting your approval: $20.00" (draft 245).
   - It has two buttons: **View invoice** and **View outstanding expenses**.
10. **Links.**
    - **View invoice** opens Guadalupe's booths page with that invoice's modal.
    - **View outstanding expenses** opens her booths page for December 19, showing her invoices and the banner stand as "Not issued yet".
11. **Signed out.**
    - Copy the **View invoice** link, sign out (or use a private window), and open it.
    - After signing in as Guadalupe, the same invoice modal opens.
    - Signed in as Texas Wild, the link shows "This invoice could not be opened…", never Guadalupe's data.
12. **Explicit issue still notifies.**
    - Open Guadalupe's draft **250** (occurrence 168, banner stand) and choose **Issue invoice**.
    - Expect the normal "Invoice #250" email in Mailpit. This makes the $20.00 payable, as decided for out-of-terms items.
13. **Manual-invoicing market (optional regression).**
    - Market 34 (Preorder Fee D Market) has no automatic-payments arrangement row. Manual invoicing is assumed to be the default; not checked in code.
    - Sign in as its manager and open the [Invoices list](http://localhost:4322/market/finances/invoices?channel=88). Issue draft **29** (occurrence 66, Feb 13 2027, $100.00).
    - Expect the normal invoice email to `stripe-invoice-g@example.test` in Mailpit, with an invoice link, and no saved-card collection options. Directory 51 has a verified vendor, so the link may open the vendor's booths page rather than the guest page.
    - This changes that fixture's draft into an open invoice.

## 8. Remaining limitations

- **Forgiven amounts keep carried credit** (12b). Documented above with the recommended fix; not changed.
- **Stranded reservation** (Phase H, unchanged): a worker crash between "attempt started" and the Stripe call, combined with the manager losing billing access, leaves the reservation active.
- **Vendor-collection cancel paths:** a cancelled vendor-initiated checkout (not saved-card) is outside the released-fact path; it never suppressed the issued email.
- **Partially refunded invoices** show **Paid** (no separate status).
- **Custom email templates:** the new second receipt button has no template variable in the custom-template designer (`email-design/config.ts:664`).
- **Phone layout:** the collection selection table now has no card around it. The shared phone row layout is kept through its class but not checked on a phone.
- **Not manually verified:** all animations, dialog heights and pills; Mailpit wording; link behaviour.
- **Leftover databases:** 26 disposable `vendure_test_*` databases now exist, including `vendure_test_operations_1796851677888_94d3f5` and `vendure_test_operations_1796853198961_c351f7` from failed runs this round. They're safe to drop with your OK.
- **Not done:** G.5 and Phase H.
