# Phase G.5: per-unit expense approvals and custom expenses

**Status (2026-12-09):** implemented and integrated on branch `market-payments-g4` in both repositories. Automated checks pass, apart from the pre-existing web failures listed below.

**Awaiting your manual verification:** everything in §9.

**Migration applied (2026-12-09, with your approval):** `1803200000000-ExpenseApprovals` is applied to `vendure_demo_market_ops`, with no reset or seed. Before it ran, a copy was saved as `vendure_demo_market_ops_pre_g5`. Afterwards the database still has 241 invoices, 91 payments, 35 chargeable units and 67 vendors, the same as before; the new approval table is empty, and drafts 245 and 250 are unchanged.

Spec: [MARKET_OFF_SESSION_PAYMENTS_PHASE_G5_PLAN.md](MARKET_OFF_SESSION_PAYMENTS_PHASE_G5_PLAN.md), approved 2026-12-09 together with your answers and two corrections.

## 1. What was implemented

All of the following covers per-unit (v5) vendors under Automatic payments. Legacy v1-v4 vendors and Manual invoicing are unchanged.

| Capability | Behavior | State |
| --- | --- | --- |
| One-time approval | **Request approval** is offered on the outside-terms part of a vendor's draft. It appears in the invoice dialog and in the collection review.<br>The manager chooses **This date only**, enters a reason and, on a mixed draft, decides whether to include the covered expenses (decision C, "wait").<br>The server derives the expenses itself. It moves them to a newly issued request invoice and records a PENDING approval holding a frozen, itemized snapshot and its content hash. | Implemented, automated |
| Continued approval | **Also update terms for future dates**, for lines of a type that is not covered or above the accepted maximum. The request carries a per-unit terms proposal built from the current catalog with the vendor's discounts.<br>If the vendor already has an open pricing-update proposal, that proposal is reused. No separate "terms proposed" notice is sent.<br>Acceptance accepts the terms (with the same evidence as accepting membership terms) and charges the invoice in one decision. | Implemented, automated |
| Charge on acceptance | The vendor owner, signed in recently and with a saved card, approves. The card is charged the snapshot's gross amount through the G.4 admission path (described in §2).<br>A repeated or concurrent acceptance returns the same charge. | Implemented, automated with the fake provider |
| Decline | Requires the owner and a recent sign-in, but **no saved card**.<br>The invoice stays open, and the vendor can still pay it in the invoice.<br>The manager sees **Declined by vendor** with the date and the owner's name in the invoice dialog, the invoice lists, the membership invoices and the collection review.<br>The manager can cancel the invoice. Participation is unchanged. | Implemented, automated |
| Withdraw, re-request | The manager can withdraw a pending request.<br>After a decline, a withdrawal or an invalidation, **Request approval again** works on the same open, unpaid invoice. | Implemented, automated |
| Invalidation | A pending request becomes **Expenses changed** when its invoice is adjusted, voided, cancelled or paid another way, or when one of its booths or rentals is released.<br>A card replacement or an accepted pricing update does **not** invalidate it. | Implemented, automated |
| Needs correction | Lines with an unknown type or price, or a currency mismatch, are listed separately with instructions to fix them. They are never requestable. | Implemented (UI); backend exclusion is not covered by a test (§7) |
| Custom expenses | **Add custom expense** on a per-unit vendor's booth assignment takes a description, an amount and a reason. It is stored as a CUSTOM chargeable unit, so G.4's one-active-claim guard covers it. Saving the assignment never removes it.<br>Until it is on an issued invoice it can be removed. Under Automatic payments it can only be charged through an approval. | Implemented, automated |
| Collection rules | **Request invoices:** PENDING, DECLINED, WITHDRAWN and INVALIDATED requests are never charged by any path.<br>An ACCEPTED request can be collected by the manager, individually or in bulk, only through the G.4 safeguards: no new attempt while the original attempt is unresolved, processing or waiting for authentication, and no repeat attempt with a card that was declined.<br>**Scheduled runs** never pick up request invoices.<br>**Ordinary mixed drafts:** G.4 behavior is unchanged. Bulk can collect the covered part; only the scheduled run skips the vendor. | Implemented, automated |
| Notifications | Five events: `market.expense.approval.pending`, `accepted`, `declined`, `withdrawn` and `invalidated`, each with an email and an inbox entry.<br>The pending email carries the itemized expenses, the reason, the total card payment, the approved disclosure and a button to the vendor's approvals section.<br>A request invoice does not send the ordinary invoice email.<br>The card receipt is the existing automatic receipt. | Implemented, automated (stubbed); email rendering not yet seen in Mailpit |
| Vendor UI | An **Expense approvals** section on the vendor market page (`#expense-approvals`), filtered by date on the market-date page.<br>The review dialog has the itemized table, the disclosure, the terms comparison for continued requests, **Approve and pay {total}**, and **Decline**.<br>While the charge is in progress the page re-reads it; it never offers a second payment.<br>The booths list and the invoice dialog show the request status and link to the section. | Implemented; manual only |

Approved consent text (version `market-expense-approval/v1`): "Accepting authorizes {market} to charge {total} to your saved card now for the expenses listed."

## 2. Architecture decisions

- **A separate approval record.** `market_expense_approval` is append-only.
  - An immutability trigger blocks deletes and blocks any change once a row leaves PENDING.
  - Partial unique indexes allow one PENDING and one ACCEPTED request per invoice.
  - The legacy `market_additional_charge` table, the `additionalChargeId` invoice column and the `additional-charge:` adjustment key are not reused, because G.4's cutover treats them as needing review.
- **The request is an issued invoice** (decision of 2026-12-08). It is issued with the flag `issuance: "EXPENSE_APPROVAL"`, so the approval notice replaces the ordinary "please pay" email.
- **Content hash.** The hash covers the snapshot, including the reason, plus the request invoice and any terms proposal. Acceptance and every later collection re-check the frozen lines, their units and the exact fee quote.
- **Shared admission.** Acceptance goes through G.4's per-unit admission (`reserveExpenseApproval`, API `src/plugins/payments/invoice.service.ts`).
  - It uses the same allowance key, review, preview fingerprint and market lock.
  - The reservation is stored before any provider call.
  - The collection and payment-intent keys are fixed values derived from `expense-approval:<id>`, so one acceptance can never create two charges.
  - The charge is sent after the decision commits, so the acceptance response reports `REQUESTED`.
- **Invalidation follows the evidence, not stored versions.** That is why a card replacement or a terms update does not invalidate a request. Stale requests are swept on commands and at acceptance.
- **Continued approval needs no terms schema change.** v5 maximums come from the catalog. The request reuses `proposePerUnit` without its own notice (option `notify:false`), then the existing per-unit acceptance and card renewal.
- **Custom expenses are a unit kind, not adjustments.** The `CUSTOM` kind has description, reason and creator in the unit's `line` data, and its own unique index per assignment.

## 3. Files changed

**API** (`P:\coding\farmers-market-platform`, commits `f4f1d40`, `04051c0`, `5845658`, `7fcb8a7`, merge `5a2c03f`, `4906994`):
- New:
  - `src/migrations/1803200000000-ExpenseApprovals.ts`
  - `src/plugins/market-operations/expense-approval.entity.ts`
  - `src/plugins/market-operations/expense-approval.service.ts`
  - `test/market-operations/expense-approvals.ts`
  - `test/communications/g5-expense-approval-notifications.ts`
- `src/plugins/market-operations/`: `service.ts` (actions, reads, sweep), `api.ts`, `applicant.service.ts`, `agreement.service.ts`, `booth-payment-authorization.service.ts`, `chargeable-units.ts`, `chargeable-units.entities.ts`, `invoice-facts.ts`, `model.ts`, `market-operations.plugin.ts`.
- `src/plugins/payments/`: `invoice.service.ts`, `invoice.entities.ts`, `automatic-collection-batch.service.ts`.
- `src/plugins/communications/`: `intent.service.ts`, `eligibility.service.ts`, `automations/catalog.ts`, `content.ts`, `email-design/samples.ts`.
- `src/communication-operational-projections.ts`.
- `src/plugins/platform-notifications/`: `inbox-registry.ts`, `inbox-delivery-policy.ts`, `inbox-projector.ts`, `inbox-service.ts`.
- `src/gql/graphql-env.d.ts` and `package.json` (scripts `test:expense-approvals` and `test:communications:g5-expense-approval-notifications`).

**Web** (`P:\coding\farmers-market-platform-web`, commits `e2bb274`, `1c6884c`, `9315733`, `2e3473b`, `78c1ba9`, `8dde101`, merge `a53144b`, `c6fb3b8`, `2b8ca65`):
- New:
  - `packages/api/src/expense-approvals.ts` (shared contract)
  - `apps/admin/src/market/phase14/ExpenseApprovalItems.tsx` (itemized table used by both sides)
  - `apps/admin/src/market/phase14/ExpenseApprovalRequest.tsx` (manager request, status panel and badges)
  - `apps/admin/src/vendor/ExpenseApprovals.tsx` (vendor section and dialog)
- Manager: `InvoiceDialog.tsx`, `AutomaticCollection.tsx`, `OccurrencePaymentCollection.tsx`, `Billing.tsx`, `MembershipInvoices.tsx`, `Assignments.tsx` (custom expenses).
- Vendor: `MarketDetail.tsx`, `MarketOccurrence.tsx`, `UpcomingMarketDates.tsx`, `booths.tsx`, `BoothInvoicePayment.tsx`.
- Shared package: `packages/api/src/market-operations.ts`, `errors.ts`, `index.ts`, `schema/admin.graphql` and `generated/admin.ts` (five new actions).
- **Why new components:** the legacy additional-charge components are tied to the legacy record. They make the manager pick the expense and amount, and their consent text says approval charges nothing. The new components are built only from existing primitives (Dialog, Alert, Badge, Field, Textarea, CheckboxOption, Farmstand buttons, panels and tables, MoneyRows, the financial-terms comparison). No CSS was added.
- **Registry:** `UI_COMPONENTS.md` does not list the new components yet. That registry records your approvals, so I left it for you.

## 4. Deviations from the approved plan

1. **Event name.** The pending event is `market.expense.approval.pending`, matching the record status, not `.requested` as written in plan §3.9.
2. **Email recipients.** Accepted and declined emails go to the market owner only, as the legacy approval emails do, not to every billing manager.
3. **Acceptance response.** The response says the payment is `REQUESTED`, because the charge is sent after the decision commits. The vendor page re-reads every 3 seconds, at most 20 times, until it settles.
4. **Reused pricing proposal.** A continued request reuses a vendor's open pricing-update proposal when one exists. Declining, withdrawing or invalidating the request then leaves that proposal open, because it predates the request. Only a proposal the request itself created is closed.

## 5. Integration and conflict resolution

- **Baselines:** API `ec60f5e`, web `9e83f05`. Before any agent started, the shared contract (types, the five admin actions, the itemized table) was committed as web `e2bb274`.
- **Parallel work:** four agents worked at the same time, each in its own git worktree and task branch, with fixed file ownership: API core, API notifications, manager UI, vendor UI.
- **Merges:** all four branches merged into `market-payments-g4` with **no conflicts**, because no two agents shared a file. The worktrees and task branches have been removed. Nothing is pushed.
- **Contract differences resolved during integration:**
  - The preview now takes the reason, since it is part of the hash (web `c6fb3b8`; the API matches).
  - The five actions were added to the web `OperationsAction` type, removing a type cast.
  - The assignments read gained `customExpenses` and `customExpenseAssignmentIds`, which replace a client-side guess about which booths can take a custom expense.
  - The vendor booths read gained `membershipId` and each invoice's `expenseApproval`.
  - The read of approvals never fails for legacy memberships.
  - The terms proposal in the preview now includes `currency` (API `4906994`).
  - The vendor page re-reads while the charge is in progress (web `2b8ca65`).
- **Field audit (read in code, not run together):** the backend and frontend have not yet run against each other; your manual test is the first time.
  - Every input key the web sends is read by the API: `invoiceId`, `kind`, `includeCovered`, `reason`, `contentHash`, `confirm`, `approvalId`, `assignmentId`, `description`, `amountMinor`, `unitId`, `membershipId`, `vendorId`, `disclosureVersion`, `futureContentHash`, `acceptanceVersion`, `feesAccepted`, `termsAccepted`.
  - The API emits every field the web reads: `approvableMinor`, `correctionMinor`, `expenseApproval`, `expenseApprovals`, `customExpenses`, `customExpenseAssignmentIds`, `canDecide`, `blockedReason`, and the vendor booth `membershipId`.
- **Cross-repository check:** the API schema's five new actions match the web snapshot; only their order differs.
  - A full snapshot refresh also pulled in unrelated API schema changes that the web snapshot does not have yet: AI credit purchases and a SaaS plan classification. I reverted that refresh to keep G.5 in scope, and the generated web types were unchanged.
  - A schema refresh is a separate follow-up.

## 6. Migration

`1803200000000-ExpenseApprovals`:
- Adds the CUSTOM unit kind and its index, the `market_expense_approval` table, its constraints and the immutability trigger.
- It is forward-only: `down()` refuses.
- It does not change existing rows.
- `vendure_demo_market_ops` is currently at `OverchargeRefundMarker1803100000000`.

With your approval, apply it without any reset or reseed:

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:migrate
```

**Apply it before you start the API or worker on this code.** The merged code reads `market_expense_approval` in more places than the G.5 commands:
- every market-operations command, because of the stale-request sweep;
- the per-unit collection review and payment commit;
- the billing, assignments and vendor-booth reads.

Without the migration, existing G.4 pages and collections fail as well.

**Order:**
1. Stop the running API and worker.
2. Optionally make a pre-migration copy, as for G.4: `vendure_demo_market_ops_pre_g5`, created from the database as a template.
3. Run the migration.
4. Start the API and worker again.

The migration has only run on disposable test databases so far.

## 7. Automated verification (2026-12-09, after integration, one command at a time)

| Check | Result |
| --- | --- |
| API `npm run build:local` (dashboard, server, worker) | Passed |
| API `npm run test:expense-approvals` (new; disposable database, fake Stripe) | 17 passed, 0 failed |
| API `npm run test:g4-corrections` | 43 passed, 0 failed |
| API `npm run test:chargeable-units` | 23 passed, 0 failed |
| API `npm run test:financial-agreements` | 27 passed, 0 failed |
| API `npm run test:communications:g5-expense-approval-notifications` (new, stubbed) | 15 of 15 passed |
| API `npm run test:communications:g4-invoice-notifications` | 15 of 15 passed |
| API `npm run test:stripe-connect:invoice-lifecycle` (G.4 reservation and recovery regression) | 15 groups passed |
| Web `npx tsc --noEmit` | 65 errors, all of them already present before G.5; none in the files G.5 changed |
| Web vitest, one file at a time | `g4-corrections` 14/14, `occurrence-payment-collection` 10/10, `automatic-collection-per-unit` 6/6, `assignments-workspace` 25/25, `g4-membership-invoices` 6/6, `g4-invoice-deep-link` 10/10, `vendor-market-detail` 10/10, `upcoming-market-dates` 8/8, `booth-invoice-bulk` 8/8, `markets-workspace` 6/6 |
| Web vitest, existing failures (not caused by G.5) | `invoice-adjustments-refunds` 7/8: one test still expects the "Payment method authorized" panel that was removed from Booth fees earlier today. `booth-fees-admin-phase-c` 4 failures, the same as at the pre-G.4 baseline. |

**What the new API suite proves:**
- Request split with and without the covered expenses.
- Acceptance charges exactly the quoted gross once; a repeated or concurrent acceptance does not charge again.
- A lost dispatch blocks manager collection until recovery, which then charges once.
- A declined card leaves the approval ACCEPTED and blocks a new attempt.
- Decline, withdraw and re-request.
- Invalidation on adjustment, cancellation and unit release; a card replacement does not invalidate.
- A changed snapshot at acceptance is rejected.
- Continued approval with no separate proposal notice.
- Custom expenses: add, remove, removal blocked once claimed, survival across assignment saves, and refusal for a booth whose vendor isn't on per-unit terms.
- Bulk still collects the covered part of an ordinary mixed draft; the scheduled run skips request invoices.
- The booth read fields, the immutability trigger, and Forbidden for other markets and memberships.

**Not covered by automation:**
- The web against the real API: the two sides were checked field by field in code (§5) but not run together.
- A "needs correction" line in a request preview.
- A 3-D Secure (authentication-required) acceptance charge.
- A truly simultaneous manager collect and vendor acceptance (covered only through the lost-dispatch case).
- Rendering against a real database for the inbox reads.
- Any browser rendering.

Logs are in the session scratchpad (`g5-*.log`). Every test database from these runs was dropped. Only `vendure` and `vendure_demo_market_ops` remain.

## 8. Known limitations and remaining issues

- **An accepted approval is final.** If its charge failed and the invoice later changes, the invoice cannot be charged to the card or re-requested. Void and reissue it, or the vendor pays it in the invoice.
- **Payment status on the approval** reflects only the acceptance attempt, not a later manager collection. The invoice shows the actual payment.
- **Stored status.** The manager's invoice views show the stored request status. Staleness is swept on the next command or at acceptance, not when a page is read.
- **Permissions:**
  - The assignments read lists custom expenses without a separate billing-read permission check.
  - The market-page approvals section sits behind the existing participation permission, so a team member without it sees nothing rather than a read-only list.
- **Continued requests:**
  - The card-renewal call to the provider runs inside the request transaction.
  - Accepting the terms also triggers the existing payment-authorization notice.
- **Email limits:**
  - The email design preview cannot show the new emails yet, because templates are grouped by purpose.
  - The manager link in the accepted and declined emails opens the invoices page on that invoice (`?invoice=`); its market-date filter depends on the existing route handling.
  - Configured due-soon and overdue reminders still enrol on any issued invoice, request invoices included, as in G.4.
- **Bulk review detail.** Batch rows carry only the request status, so the bulk dialog does not show the decline date.
- **Moved to Phase H, unchanged:**
  - A reservation can be stranded if the worker stops before the Stripe call.
  - Batch amounts can mix currencies.
  - Retry and continuation of authentication-required payments.

## 9. Manual testing

### Environment (after applying the migration)

- **Database:** `vendure_demo_market_ops`. Nothing has been reset.
- **Scheduled automation:** off.
- **Worker:** keep it running; acceptance charges are sent by it.
- **Docker:** start Docker Desktop first.
- **Secrets:** Stripe keys and webhook secrets are in the git-ignored env files and are not shown here.

**API terminal**

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform-web'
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

**Worker terminal**

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform-web'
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

**Admin, storefront, Mailpit and the Stripe listener** (each in its own terminal)

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:admin
```

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform-web'
npm.cmd run demo:market-operations:storefront
```

```powershell
Set-Location -LiteralPath 'P:\coding\farmers-market-platform'
docker compose --profile email-capture up -d --pull never mailpit
```

```powershell
stripe listen --latest --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

If the listener prints a different signing secret from the one already saved in the ignored backend env file, update that file, then restart the API and the worker.

### Accounts (local test-only passwords)

| Role | Account | Password |
| --- | --- | --- |
| Boerne manager | `boerne.manager@example.test` | `local-identity-regression-only-password` |
| Guadalupe Greens (vendor 86, membership 116) | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026` |
| Texas Wild Seafood (vendor 1, membership 124) | `texas.wild@example.test` | `local-identity-regression-only-password` |

Stripe TEST card: 4242 4242 4242 4242, any future expiry, CVC 123, ZIP 78006.

Vendors approve as the business owner. If the dialog asks for a recent sign-in, sign out and back in.

### Fixture state (read-only check, 2026-12-09)

- Both vendors are on per-unit (v5) terms: agreement 29 for Guadalupe and 30 for Texas Wild.
- Each also has an open market pricing-update proposal: 31 and 32.
- **Guadalupe, draft 245** (occurrence 166, December 19): one $20.00 banner stand, outside her terms.
- **Guadalupe, draft 250** (occurrence 168, January 2, 2027): one $20.00 banner stand, outside her terms.
- **Texas Wild:** occurrences 166 and 168, all invoices paid, no draft.

### Pages

- [Occurrence 166 (Dec 19)](http://localhost:4322/market/occurrences/166?channel=26)
- [Occurrence 168 (Jan 2)](http://localhost:4322/market/occurrences/168?channel=26)
- [Assignments](http://localhost:4322/market/assignments?channel=26)
- [Invoices](http://localhost:4322/market/finances/invoices?channel=26)
- [Guadalupe membership](http://localhost:4322/market/vendors/memberships/116?channel=26#invoices)
- [Texas Wild membership](http://localhost:4322/market/vendors/memberships/124?channel=26#invoices)
- Vendor approvals, while signed in as the vendor: `http://localhost:4322/vendor/markets/116#expense-approvals` (Guadalupe) and `/vendor/markets/124#expense-approvals` (Texas Wild)
- [Mailpit](http://127.0.0.1:8025)

### Test 1: one-time approval with covered expenses included (Guadalupe, December 19)

1. **Make draft 245 mixed.** As the manager, open Assignments for occurrence 166. Give Guadalupe's booth one more six-foot folding table ($10, within her terms) and save.
   - Expected: draft 245 shows $10.00 within terms and $20.00 awaiting approval, with nothing under Needs correction.
2. **Request.** Open invoice 245 and choose **Request approval**. Pick **This date only**, enter a reason (for example "Banner stand requested on site"), tick **include the covered expenses**, then review.
   - Expected: the itemized table lists both lines with their status. Expenses needing approval are $20.00, expenses within terms $10.00, market fees $30.00, plus the online payment fee and the **Total card payment**, followed by the approved disclosure.
3. **Send.** Confirm the request.
   - Expected: a new issued invoice with both lines, marked **Awaiting vendor approval**. Draft 245 no longer holds them.
   - Expected: Collect payment is not offered for the new invoice.
   - Expected in Mailpit: one "Expense approval requested" email to Guadalupe with the itemized lines, the total card payment, the disclosure and a review button, and no ordinary "invoice issued" email.
4. **Approve and pay.** Sign in as Guadalupe and open the email button or `/vendor/markets/116#expense-approvals`. Review, tick the confirmation and choose **Approve and pay {total}**.
   - Expected: the dialog first says the payment has started, then within a few seconds says it is approved and paid.
   - Expected: the invoice shows **Paid**. Stripe shows **one** payment for the total card payment.
   - Expected in Mailpit: the automatic receipt to the vendor, and "Expense approval accepted" to the market owner.
5. **Duplicate check.** Reopen the request as the vendor.
   - Expected: no approve button. As the manager, the invoice offers no Collect payment, and Stripe still shows a single payment.

### Test 2: continued approval (Guadalupe, January 2)

1. As the manager, open draft 250 and choose **Request approval**, then **Also update terms for future dates**. Enter a reason and review.
   - Expected: the itemized table for the $20.00 banner stand, plus a terms comparison that shows the banner stand as a newly covered rental.
2. Send. As Guadalupe, open the request. Tick the confirmation, the fees acknowledgement and the terms acceptance, then choose **Approve and pay**.
   - Expected: the payment is charged once. The membership's financial terms now show a new effective agreement that includes the banner stand.
   - Expected: only the approval email arrived, with no separate "terms proposed" email.
3. As the manager, add a banner stand to Guadalupe's booth on another upcoming date.
   - Expected: it is **within terms** and collectable directly, with no approval needed.

### Test 3: custom expense, then decline (Texas Wild, December 19)

1. As the manager, open Assignments for occurrence 166. On Texas Wild's booth choose **Add custom expense**: "Electric hookup", $15.00, reason "Generator hookup used on site".
   - Expected: the expense is listed on the booth with **Remove**. Texas Wild gets a new draft with a custom-expense line awaiting approval.
2. Remove the expense, then add it again.
   - Expected: removal works while it is only on the draft.
3. Open the draft and choose **Request approval**, **This date only**, with a reason, then send.
   - Expected: on the booth, the custom expense now shows its invoice and has no Remove.
4. Sign in as Texas Wild, open `/vendor/markets/124#expense-approvals`, review the request and choose **Decline**.
   - Expected: the dialog explains that participation is unchanged and the invoice stays open to pay in the invoice.
5. As the manager, check the invoice dialog, the Invoices list, Texas Wild's membership Invoices tab and the occurrence's collection review.
   - Expected: each shows **Declined by vendor** with the date and the owner's name, and no Collect payment is offered.
   - Expected in Mailpit: "Expense approval declined" to the market owner.
6. Choose **Request approval again**, then **Withdraw request**.
   - Expected: Withdrawn, and the vendor receives "Expense approval withdrawn". Cancel the invoice with the existing Cancel action; the custom expense becomes removable again.

### Test 4: invalidation (optional)

1. Create another request (for example a new custom expense on Texas Wild for January 2), then **adjust** the request invoice before the vendor answers.
   - Expected: the request shows **Expenses changed**. The vendor sees it as no longer valid and receives "Expense approval no longer valid".

### Test 5: G.4 behavior unchanged (spot check)

1. On an occurrence with an ordinary mixed draft (covered plus awaiting approval), open bulk Collect payments.
   - Expected: the covered part is collectable as in G.4. Request invoices are listed under "Expense approval requests" and are not charged by the batch.

### Cleanup

Nothing needs undoing. Every result is a normal ledger record. Declined, withdrawn and cancelled requests remain as history.
