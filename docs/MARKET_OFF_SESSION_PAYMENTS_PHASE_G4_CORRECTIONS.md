# Phase G.4 corrections after manual testing

This report covers fixes for the 16 issues from the G.4 manual Stripe TEST walkthrough (Tests A to G). The G.4 architecture is unchanged: vendor-and-occurrence invoices, chargeable units, exclusive invoice claims, review binding, reservations and provider idempotency. Background is in [MARKET_OFF_SESSION_PAYMENTS_PHASE_G4.md](MARKET_OFF_SESSION_PAYMENTS_PHASE_G4.md).

Everything is uncommitted on branch `market-payments-g4` in both repositories. One migration was added, `1803100000000-OverchargeRefundMarker`. It is already applied to `vendure_demo_market_ops`.

## The $60 and $70 collections (Test D)

The `vendure_demo_market_ops` records show:

1. **23:27:28:** you confirmed batch 6 for Texas Wild Seafood on occurrence 166. It covered draft invoice 248 with units 12, 13 and 14, totalling $60.
2. **23:27:55:** you added a $10 table (unit 15) to the same draft.
3. **23:28:13:** the worker reached the batch. The draft no longer matched what you had reviewed, so the safeguard blocked it with `AUTOMATIC_COLLECTION_PREVIEW_CHANGED`. No reservation, collection record or Stripe PaymentIntent was ever created.
4. **23:28:55:** batch 7 charged $70 once (collection 25, completed).

Nothing was charged twice, and nothing is left unresolved. Closing the modal did not cause this.

**The cause.** Confirming only queued the batch. The worker checked and reserved it 17 to 45 seconds later, so any change in that gap silently cancelled an accepted payment. The modal didn't show that.

**Now:**
- Confirm checks the review again and reserves everything at once. It issues the reviewed invoice and prepares the payment.
- Only the call to Stripe happens afterwards, and the worker is woken as soon as the confirm is saved.
- Anything added later goes on a new draft invoice.
- If anything changed before you confirm, the whole confirm is rejected and nothing is charged.

## Root causes and corrections

| Issue | Root cause | Correction |
| --- | --- | --- |
| 7 Payment did not complete | Batch admission was deferred to the worker (above). Every manager command also runs inside an outer request transaction (`business-api-boundary.ts:67-71`), so the immediate wakeup fired before the save. | The batch is reserved at confirm (`automatic-collection-batch.service.ts:488-605`). The wakeup now waits for the outer transaction to commit (`wakeAfterCommit`). If the wakeup is lost, the regular sweep still sends the payment, exactly once. |
| 5, 6 False "preview changed"; vendor not selectable after reopening | **Cause not found.** No batch record exists for either failure, so the rejection happened at review or confirm. On a vendor on per-unit terms the old first-row logic could not misfire, and new tests on the same shapes (paid legacy booth invoice plus a draft; reviewing twice) pass. The error may recur. | Hardening only: per-unit rows are picked explicitly (`automatic-collection-batch.service.ts:300-372, 420-485`), each opening of the dialog starts fresh, and a changed review shows **Review again** without a page reload. Nothing is charged when it happens. If you see it again, note the time and I can trace it in the database. |
| 1, 2 Collection and refund missing from assignment invoice modals | The single `InvoiceDialog` is opened through a compact wrapper (`Billing.tsx`) that didn't pass payments, collections or the collection API. | The wrapper now passes everything, so every entry point shows the same actions. |
| 3 Membership invoice number "Unavailable" | The membership table showed invoices only from previews that could still be collected. A paid date had none. | Previews include the issued invoices for that vendor and date (`invoice.service.ts:444-511`). The table shows them. |
| 4 Booth shows Paid with unpaid rentals | `booth-status.ts` treated any paid invoice as fully paid. | A booth counts as paid only when nothing on it is outstanding. Otherwise it shows "Paid · $X due". |
| 8, 9 Collection table too complex; Additional charges buttons did nothing | The table showed every vendor. The Additional charges panel hides itself for vendors on per-unit terms, which is G.5 territory. | Only collectable vendors appear, in three columns: Vendor, Invoice, Eligibility. The buttons are removed. Scheduled results still list skipped vendors. |
| 10 Abrupt transitions | — | Steps use the shared wizard-height and stage animation. Close is blocked only while the confirm request is in flight. |
| 11 `BOOTH_ALREADY_ASSIGNED` (correct spelling) | The UI let you confirm without resolving the occupant. | The occupant shows before you confirm. You choose **Choose another booth** or **Replace X**. Replace sends `ASSIGN` with `releaseOccupant`, which releases and assigns in one transaction. |
| 12 No way to unassign | No command existed. | New `UNASSIGN_BOOTH` command and **Unassign booth** action, reusing the existing release logic. Attendance, approval, agreements, issued invoices and payments are kept, and nothing is refunded. |
| 13 Arbitrary booth moved | The UI picked the vendor's first assignment. | Vendors with several booths must choose which booth to move. |
| 14 Booths without types | Only one historical unit has no type: Guadalupe's A02 on occurrence 171, priced at $45 from paid legacy invoice 238. That history is kept. However, a new assignment to an untyped booth could still create a draft. | New per-unit placements on an untyped booth are rejected with `FINANCIAL_BOOTH_TYPE_REQUIRED` or `BOOTH_CATEGORY_REQUIRED`. Historical data was not repaired. |
| 15 No overcharge shown | There was no invoice-level overcharge. | `overchargedMinor` and status **Overcharged**. The amount is money actually paid for removed items, less refunds; waivers don't count. New primary action **Refund removed items** (see below). |
| 16 Receipt implied nothing else was owed | The receipt used one invoice's balance. | Receipts say the invoice is paid in full, then list other expenses for that market date that are payable now, and separately those awaiting approval. Amounts are calculated when the receipt is sent. |

A read-only code review of the payment changes then found three Medium issues, all fixed:
- A refunded booth's credit could be carried to a later booth on the same date.
- The new release actions ignored the frozen-roster and closed-day lock. They now return `HISTORICAL_DATE_DECISION_IMMUTABLE`.
- Waived fees showed as refundable overcharges.

### Refund removed items

You approved this after the first report. On an **Overcharged** invoice, **Refund removed items** is the primary button, and **Refund payment** stays secondary for ordinary refunds.

- **The form:** it reuses the existing refund form. The amount is prefilled with the overcharged amount and can't go above it.
- **What it does:** it refunds the money and lowers the invoice by the same amount. The invoice stays **Paid** with nothing due, and the removed items' credit is used up.
- **Manual payments:** the refund and the adjustment are saved in one transaction.
- **Card payments:** the refund is saved as pending, with a marker. When Stripe confirms it, the same transaction lowers the invoice total and records the adjustment. While the refund is pending, the invoice shows Paid, not Overcharged.
- **Protections kept:** the database rule that an invoice can't record more paid than its total is unchanged. A repeated request makes no second refund or adjustment. Ordinary refunds behave as before.
- **New error codes:** `INVOICE_NOT_OVERCHARGED` and `OVERCHARGE_REFUND_TOO_LARGE`.
- **Where:** `service.ts:2139-2215`, `invoice.service.ts:2006-2022`, `chargeable-units.ts:112-140`, and the migration `1803100000000-OverchargeRefundMarker.ts` (new nullable `market_invoice_refund.resolvesOverchargeMinor`). The web side is in `InvoiceDialog.tsx`, `InvoiceActions.tsx` (`RefundAction`) and `errors.ts`.

One more fix: a refund still in progress (pending, under review or customer-returned) now counts as returned. An invoice mid-refund therefore no longer shows **Overcharged** or offers the same money again.

## Files changed in this round

**API (`farmers-market-platform`):**
- `src/plugins/payments/automatic-collection-batch.service.ts`, `invoice.service.ts`, `recovery.service.ts`
- `src/plugins/market-operations/service.ts`, `chargeable-units.ts`, `invoice-status.ts`, `model.ts`, `api.ts`
- `src/communication-operational-projections.ts`, `src/plugins/communications/content.ts`, `email-design/samples.ts`
- `src/plugins/market-operations/entities.ts`, `src/migrations/1803100000000-OverchargeRefundMarker.ts`
- Tests: `test/market-operations/chargeable-units.ts` (new `--g4-corrections` mode) and `financial-agreements.ts` (batch checks rewritten for reserve-at-confirm). `package.json` gains `test:g4-corrections`.

**Web (`farmers-market-platform-web`):**
- `apps/admin/src/market/phase14/`: `OccurrencePaymentCollection.tsx`, `AutomaticCollection.tsx`, `Billing.tsx`, `InvoiceDialog.tsx`, `Assignments.tsx`, `AssignmentBooths.tsx`, `MembershipBoothFees.tsx`, `booth-status.ts`, `OperationsRoutes.tsx`
- `packages/api/src/market-operations.ts`, `errors.ts`; `packages/api/schema/admin.graphql` and `src/generated/admin.ts` (`UNASSIGN_BOOTH`)
- Tests: new `tests/g4-corrections.test.tsx`; `occurrence-payment-collection`, `invoice-adjustments-refunds` and `assignments-workspace` updated.

No new UI components. Everything extends the existing `InvoiceDialog`, `Dialog`, `FarmstandTable`, `CheckboxOption` and `useWizardDialogHeight`.

## Automated verification

Database suites ran one at a time against disposable databases, all after the final fixes.

| Check | Result |
| --- | --- |
| `npm run build:server` | Passed |
| `npm run test:g4-corrections` | 39 passed, 0 failed |
| `npm run test:chargeable-units` | 23 passed, 0 failed |
| `npm run test:financial-agreements` | 27 passed, 0 failed |
| `npm run test:market-operations` | 21 passed, 0 failed |
| `npm run test:financial-terms-g3` | 13 passed, 0 failed |
| `npm run test:stripe-connect:invoice-lifecycle` | 15 groups passed |
| `npm run test:communications:email-operational` | Fails, and failed before these changes. Its built-in rule list (`test/communications/email-operational.ts:87-88`) doesn't match the catalog. |
| Web vitest, one file at a time | g4-corrections 14/14, occurrence-payment-collection 10/10, scheduled-payment-collection 8/8, automatic-collection-per-unit 6/6, invoice-adjustments-refunds 8/8, financial-terms-g3 10/10, assignments-workspace 21/21 |
| `npx tsc --noEmit` (apps, packages) | Only the 4 errors that existed before |

The new payment tests cover:
- confirm, then a later addition: the original amount is collected once and the addition goes on a new draft;
- confirm replay;
- $60 then $10 as two invoices;
- rollback of the whole batch when one item fails;
- a single PaymentIntent when both the wakeup and the sweep run.

**Not verified:**
- No browser checks. Dialog heights, animations and label alignment are unchecked.
- The new regression tests were not run against the code before the fixes.

## Startup

Restart the API so it picks up the backend changes. Run the worker throughout testing: it is what sends confirmed payments to Stripe. Start Docker Desktop first. The new migration is already applied to `vendure_demo_market_ops`, so you don't need to run it. If you ever need to rerun it, use `npm.cmd run demo:market-operations:migrate` from the web folder with `$env:DB_NAME = 'vendure_demo_market_ops'`; it applies only pending migrations, with no reset or seed.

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

### Admin, storefront and Mailpit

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
docker compose up -d mailpit
```

**Accounts:** the passwords are in the G.4 walkthrough.
- Boerne manager: `boerne.manager@example.test`
- Guadalupe Greens: `booth-fees.accepted@example.test` (membership 116)
- Texas Wild Seafood: `texas.wild@example.test` (membership 124)

**Pages:**
- [Assignments](http://localhost:4322/market/assignments?channel=26)
- [Invoices](http://localhost:4322/market/finances/invoices?channel=26)
- [occurrence 166](http://localhost:4322/market/occurrences/166?channel=26)
- [occurrence 171](http://localhost:4322/market/occurrences/171?channel=26)
- [Mailpit](http://127.0.0.1:8025)

## Targeted manual retest

The fixtures are as you left them; nothing was reset (checked read-only):

- **Guadalupe, occurrence 171:** booth A02, paid through legacy invoice 238, plus two restored tables. The tables carry the $20.00 credit from paid invoice 244, so there is no draft.
- **Guadalupe, occurrence 166:** draft 245 ($20.00, awaiting approval).
- **Texas Wild, occurrence 166:** paid invoices 247 ($40.00) and 248 ($70.00).

1. **Test A: assignment status and collecting from the assignment.**
   - Add a folding table to Guadalupe's A02 on occurrence 171. The booth shows **Paid · $10.00 due**, not Paid.
   - Open the invoice from the assignment card. **Collect payment** is offered.
   - Alternatively, collect from occurrence 171's **Collect payments**. Expect no preview-changed error.
   - Guadalupe's membership page shows real invoice numbers.
2. **Test C: bulk collection and the assignment workflow.**
   - Open **Collect payments** on occurrence 166. Only vendors who can be collected now appear, in three columns, with no Additional charges buttons.
   - Review, close without confirming, reopen and review again. It works without a page reload.
   - Pick an occupied booth for a vendor. You get **Choose another booth** or **Replace X** before confirming.
   - **Unassign booth** removes the booth only. The vendor stays approved, and invoices and payments are unchanged.
3. **Test D: payment after confirm, and moving.**
   - Confirm a collection, then add a $10 table straight away.
   - Expect the reviewed amount to be collected once on its own invoice, and the table on a new draft that you collect separately: $60, then $10.
   - Closing the results window does not stop the payment.
   - Moving a vendor with two booths asks which booth to move.
4. **Test D: booth without a type.** Assigning a per-unit vendor to an untyped booth is refused with a booth-type message.
5. **Test E: overcharge.**
   - Remove a paid rental. The invoice shows **Overcharged** with the removed amount. **Refund removed items** is the primary button and **Refund payment** is secondary.
   - Restoring the rental without a refund clears Overcharged.
   - Remove it again and use **Refund removed items**. The refund is pending first and the invoice shows Paid, not Overcharged.
   - Once Stripe confirms the refund (keep the worker running), the invoice is **Paid** with a lower total and nothing due. The history shows one refund and one adjustment.
   - Re-adding the rental bills it again.
6. **Test F: receipt.**
   - Collect one invoice while another expense for the same date is unpaid.
   - The Mailpit receipt says this invoice is paid in full and lists the other outstanding amount. Amounts awaiting approval are listed separately.

## Remaining limitations

- **Card refund stuck in review.** If a **Refund removed items** card refund never completes (for example, it goes to Review), the invoice keeps its total and stays Paid. Until the refund is reconciled through the existing review process, its removed-item credit is not used up, so a re-added item could reuse it. Further refunds and adjustments on that invoice are blocked until then.
- **Stranded reservation (review, High; deferred to Phase H).** If the worker crashes after marking the Stripe call as started, before making it, and the confirming manager then loses billing access, the reservation stays active. Individual collection had the same exposure before this round.
- **Issued mixed drafts.** **Issue invoice** on a draft holding out-of-terms items makes them payable. This follows the decision that out-of-terms automatic expenses are billed by issuing an invoice.
- **Forgiven unpaid amounts.** A negative adjustment with no refund doesn't reduce carried credit. This is outside the findings.
- **Currencies.** The batch overview could add up amounts in different currencies. This only matters for a market with more than one currency.
- **Booth balances.** `vendorOccurrenceBalances` is returned but not yet displayed. Assignment views work out the amount due from the invoices they already load.
- **Untested here:** manual-invoicing regression (deferred by you), and G.5 and Phase H (not started).
- **Leftover databases.** 21 disposable `vendure_test_*` databases remain from test runs (earlier rounds and this one). The pre-G.4 backup `vendure_demo_market_ops_pre_g4` is kept.
