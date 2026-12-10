# Market off-session payments: Phase H implementation report

Phase H is the final reliability and failure-handling phase for saved-card ("Automatic payments") collection of market booth invoices. It implements the approved plan [MARKET_OFF_SESSION_PAYMENTS_PHASE_H_PLAN.md](MARKET_OFF_SESSION_PAYMENTS_PHASE_H_PLAN.md) (H1-H6, O1, O2) with your clarifications of 2026-12-09.

**Status: implemented and integrated, automated checks pass, awaiting your manual test.** Nothing is pushed.

**Before you test:** restart the API and the worker, because this is server code. There is no migration and nothing to apply to the database.

## 1. Summary

| Item | Result | How it was verified |
| --- | --- | --- |
| H1. Authentication required counts as a failed collection | A **new** attempt that the bank wants to verify is cancelled at Stripe, the cancellation is verified, and the reservation is released (reason `AUTOMATIC_AUTHENTICATION_FAILED`). The invoice is payable again. The manager can collect again only after the vendor corrects the payment method, like a decline. The vendor gets the existing declined email. | Automated (fake provider) |
| H2. Stranded reservations | Released only when the request to Stripe provably never left, checked under the same lock every dispatcher holds. Anything else stays reserved. | Automated |
| H3. Accepted approvals survive a failed charge | The approval stays Accepted. After the vendor updates the card, the manager's **Collect payment** charges once. | Automated |
| H4. Vendor pays normally after a failure | Ordinary online invoice payment is available after a released decline or authentication failure. | Automated |
| H5. Real bulk rejection reasons | Specific reasons are kept. Unexpected errors show a generic "couldn't be started, nothing was charged" message. "Preview changed" appears only for a genuine change. | Automated |
| H6. Reminders | Still suppressed while a payment is processing or being reconciled. Now **deferred** instead of lost, and sent once the reservation ends. | Automated |
| O1. Approval payment status | Shows the invoice's current settlement (Paid, outstanding, or the latest payment). The acceptance charge stays visible as history. | Automated (API); web typechecked |
| O2. Neutral wording | "Payment pending" replaces the authentication-specific texts. | Copy |

**Pecan invoice 236 is untouched.** It is the only collection in `vendure_demo_market_ops` that was already waiting for authentication: collection 17, observed at Stripe, read-only check on 2026-12-09. H1's guard keeps exactly today's retrieve-only behaviour for such a row, and H2 cannot match it. Only its displayed wording changes (O2).

## 2. What changed

### API (`P:\coding\farmers-market-platform`, branch `market-payments-g4`)

#### H1 (`src/plugins/payments/invoice.service.ts`)

- **`:144-145`** New `unsuccessfulCharge()`, true for `AUTOMATIC_CARD_DECLINED` or `AUTOMATIC_AUTHENTICATION_FAILED`.
  - It is used at the three places that block a new saved-card attempt on the same authorization: `:415`, `:549` and `:673`.
  - Previews now report the prior attempt's real reason.
- **`:1448`** `wasCardRequired` records the stored state as loaded under the invoice lock.
- **`:1563-1580`** The new behaviour:
  - A row that was already CARD_REQUIRED keeps today's behaviour exactly (Pecan 236).
  - Any other authentication-required result runs the existing decline sequence: a cancel step with the original key, a check that both the cancel and the intent are `canceled`, then a release through `automaticAttention`.
  - If the cancellation can't be verified, the row stays reserved, and the sweep replays the same cancel step.
  - An intent Stripe already shows as canceled is released without another cancel call.

#### H2 (`invoice.service.ts`)

- **`:1517`** and **`markerNeverSent()` at `:1598`** When the dispatch re-check fails on a row that has a dispatch marker, the row is released only if a fresh read inside the lock shows:
  - attempts 0, step INTENDED, no observation;
  - collection still active, and PROCESSING or PREPARED.
- The release reuses the existing branch for unmarked rows: CANCELED, inactive, the admission reason, the cancellation follow-up and the re-sent payment request.

#### H5 (`src/plugins/payments/automatic-collection-batch.service.ts`, around `:571-585`)

- Specific errors (`UserInputError`, `ForbiddenError`) are rethrown unchanged.
- Any other error is logged with its class and a code-shaped message only, then reported as `AUTOMATIC_COLLECTION_FAILED` (`:584`).
- The transaction still rolls back, so nothing is reserved or charged.

#### H1 notice and H6 (`src/communication-operational-projections.ts`)

- **`:597`** `AUTOMATIC_AUTHENTICATION_FAILED` maps to the existing DECLINED email.
- **`:797`** The code is added to the attention allowlist.
- **`:760`** `reminderBlock()` and **`:773`** `reservedReminder()` tell "only reserved" apart from other ineligibility. The rendered content is unchanged: it is still null while the invoice is reserved.

#### H6 (`src/plugins/communications/automations/`)

- `policy.ts:19, 104` A distinct `AUTOMATION_SOURCE_RESERVED` result. At campaign freeze it turns back into ineligible (`:172`).
- `worker.ts:392-402` The worker defers a reserved reminder by moving only `nextCheckAt`, every 5 minutes, capped at the missed-run window. The action stays SCHEDULED, so it is sent once at most.
- `catalog.ts:532` Invoice due-soon and overdue reminders may wait up to 3 days (they had 60 minutes). Due-soon never sends after the due date.
- Also changed: `registry.ts` and `types.ts` (an optional `reserved` hook).

#### O1 (`src/plugins/market-operations/expense-approval.service.ts`)

- **`:587`** `settlements()` reads the request invoices and their latest collection, of any kind, in two queries.
- Approval reads (`:617`) and approval summaries (`:627`) gain:
  - `settlement: { invoiceStatus, outstandingMinor, currency, latestPayment: { state, reason } } | null`
  - `outstandingMinor` comes from the existing `invoiceRemainingMinor`.
- `payment` is unchanged: the acceptance charge, kept as history.

### Web (`P:\coding\farmers-market-platform-web`, branch `market-payments-g4`)

#### Manager collection screens (`apps/admin/src/market/phase14/AutomaticCollection.tsx`)

- **`:79`** Reason for `AUTOMATIC_AUTHENTICATION_FAILED`: "The card couldn't be charged automatically. Ask the vendor to update their payment method, or they can pay the invoice." It still uses the existing "Payment declined" title and Declined badge.
- **`:82`** `AUTOMATIC_COLLECTION_FAILED`: "The collection couldn't be started. Nothing was charged. Try again later."
- **`:150-152`** Collection errors now show labels for collection disabled, unexpected failure, and an existing payment awaiting reconciliation.
- **O2, `:374` and `:548`:** "Payment pending. This payment hasn't completed yet. The invoice stays outstanding; don't collect again."

#### Invoice history (`apps/admin/src/market/phase14/InvoiceHistory.tsx:75-76`)

- "not charged" for the new reason.
- "payment pending" replaces "vendor authentication required".

#### Error codes (`packages/api/src/errors.ts`)

- `AUTOMATIC_COLLECTION_FAILED` is added.
- `INVOICE_ONLINE_PAYMENT_PENDING` and `INVOICE_NOT_PAYABLE` are now registered. Their messages already existed, but the web used to replace them with a generic error.

#### O1 display

- **`packages/api/src/expense-approvals.ts:86`** The `ExpenseApprovalSettlement` type; `settlement` is nullable.
- **`apps/admin/src/market/phase14/ExpenseApprovalRequest.tsx`**
  - `approvalSettlement()` (`:211`) and `acceptanceChargeLabel()` (`:235`).
  - The manager's approval panel is invoice-first. It shows **Paid** ("The invoice is paid.") when the invoice is paid or nothing is outstanding; otherwise a payment still in progress; otherwise **Outstanding** ("{amount} outstanding on this invoice."). Finished attempts, failed or later refunded, are history, not the current status. Under it, a muted line: "Charge at acceptance: …", shown when it differs from the current status.
  - Collect payment is hidden once the invoice is paid, or while a later payment is unfinished.
  - A null, cancelled or void settlement falls back to the acceptance display.
- **`apps/admin/src/vendor/ExpenseApprovals.tsx:184`** `SettlementOutcome`, built from the existing `Alert`, shows the same information to the vendor:
  - "Paid. The invoice is paid."
  - or "{amount} is outstanding on this invoice. You can pay it from the invoice."
  - then "Charge at acceptance: Paid | Processing | Pending | Failed".

#### O2 vendor wording (`apps/admin/src/vendor/ExpenseApprovals.tsx`)

- **`:112`** "Payment pending. This payment hasn't completed yet. Nothing more is needed from you right now."
- **`:146`** The outcome title is now "Payment pending".

**No new screen, shared component, CSS, email template, table or migration.**

## 3. Financial safety

### H1

- The cancel and release reuse the decline path, which was already qualified.
- The release happens only after Stripe shows the intent as canceled. Until then the reservation holds:
  - If the cancel or the read fails (for example a network error), the sweep retries the same cancel with the same idempotency key.
  - If Stripe answers with a status other than canceled, the row moves to REVIEW. It stays reserved and is not retried automatically, as for a decline today (see §7).
- A canceled intent can no longer succeed.
- The guard uses the stored state, not the review code, because a failed retrieve rewrites the review code.

### H2: why a release is safe

- **The attempt is recorded first.** `observe()` is the only code that sends the create request, and it commits `attempts++` before calling Stripe. It runs outside any transaction (`invoice.service.ts:1300-1302`, guarded at `:1442-1443`).
  - Attempts 0 with no observation therefore means no request was sent.
  - Every exit before that save either sends nothing or marks the step MANUAL, which the rule excludes.
- **One lock for every dispatcher.** Each one takes the invoice's session advisory lock (`:1172-1189`) and re-reads the row inside it: `dispatchAutomatic`, `act`, the webhook observe, the recovery sweep and refunds. `observe()` refuses to run without the lock.
  - The release re-reads the step and the collection inside that lock, as the last read before it saves.
- **A released row is never dispatched again.**
  - Reconciliation requires an active row.
  - Dispatch requires PREPARED.
  - The sweep skips CANCELED rows.
  - Batches pick only active PREPARED rows.
- **If a request may have been sent, the reservation stays.** This covers attempts above 0 with no observation. An empty Stripe search or an expired idempotency window is never treated as proof, per your clarification.
  - Today's demo database has no stranded rows.

## 4. Decisions and deviations

1. **Reminder window: 3 days, invoice due-soon and overdue only.** With the old 60-minute window, a reminder held by a longer reconciliation or refund was still dropped.
   - Side effects:
     - after up to 3 days of worker downtime, these reminders are now sent late instead of skipped (due-soon never after the due date);
     - an action that keeps failing is retried for up to 3 days instead of 1 hour.
   - A reminder already queued at campaign freeze when its invoice becomes reserved is still suppressed, as before Phase H.
2. **H2 releases on any failed re-check** (lost permission, withdrawn card, a transient error) **as long as nothing was sent.** This matches the existing release for unmarked rows.
   - The released row keeps its marker, so a scheduled run won't pick that invoice up again. The manager can collect manually.
3. **Scheduled run skip reasons are unchanged.** A scheduled run still records some specific errors as "preview changed" in an item's skip reason (`automatic-collection-batch.service.ts`, `processItem`). H5 covers bulk confirmation as approved.
4. **O1 details:**
   - `settlement` is also on approval summaries, because the manager's approval card reads them.
   - It can be null, and then the screens fall back to the acceptance charge.
   - Collect payment is also hidden while a later payment on the invoice hasn't finished.
5. **Two web error codes are registered** (`INVOICE_ONLINE_PAYMENT_PENDING`, `INVOICE_NOT_PAYABLE`). Bulk confirmation can now report them, and their existing messages appear instead of a generic error on every screen that receives them.

## 5. Commits (not pushed)

- **Baseline:** API `ec0d2e9` (G.5.1 fix, roadmap), web `d31fbc6` (G.5 close-out, H plan).
- **API:**
  - Approvals `4180fbf`, `4f9480f`, merged as `0105175`.
  - Communications `b1d64e4`, `7833cfb`, merged as `17d7c78`.
  - Payments `7a30382`, merged as `4f65eb6`.
  - `financial-agreements` test update `f587f6d` (HEAD).
- **Web:** `d7a41a3`, `bb15257`, `7e843f1`, `5820834`, plus this report.
- **Not committed:** the pre-existing line-ending-only change in API `src/gql/graphql-env.d.ts`, left as it was.
- The worktrees and task branches are removed.

## 6. Automated checks (run one at a time, on the integrated branch)

| Check | Result |
| --- | --- |
| API `npm run build:local` | Pass |
| `test:g4-corrections` | 50 passed, 0 failed (7 new Phase H checks) |
| `test:expense-approvals` | 21 passed, 0 failed (4 new: H3 and H4, for decline and authentication) |
| `test:financial-agreements` | 27 passed, 0 failed (expectations updated to the new authentication behaviour) |
| `test:communications:g4-invoice-notifications` | 26/26 (new: declined notice, deferral, release, paid meanwhile, expiry, window) |
| `test:communications:g5-expense-approval-notifications` | 15/15 |
| `test:chargeable-units` | 23 passed, 0 failed |
| `test:stripe-connect:invoice-lifecycle` | 15 groups passed |
| Web `npx tsc --noEmit` | 65 errors, all already present before Phase H, none in changed files |
| Web vitest: g4-final-collection, occurrence-payment-collection, scheduled-payment-collection, invoice-adjustments-refunds, stripe-connect-phase-e | 5 files, 77 tests passed |

- Every disposable test database was dropped. Four `vendure_test_assistant_*` databases from separate assistant work remain; they were left alone.
- The new settlement panels and the vendor `SettlementOutcome` are typechecked only; no test renders them.

## 7. Known limitations

- Reminders: see §4 item 1.
- **Pecan 236** keeps waiting for authentication, as it always has, and now reads "payment pending". Resolving it is your decision, outside H.
- **No manual fixture exists** for H2 (no stranded rows) or H6 (it needs a reservation that outlasts a reminder's due time). Both rest on the automated tests.
- **Cancel answered with an unexpected status.** If Stripe answers a cancel with something other than canceled, the collection goes to REVIEW: still reserved, but no longer retried automatically, the same as a decline today. No new resolution path was built.
- **Pecan 236's wording.** Its vendor invoice text and its email still say the card issuer requires authentication and to contact the market, as the approved plan kept them. Only the manager history and result texts changed (O2).
- **Tested only against the fake provider:** real Stripe's cancel after an authentication failure, and the O1 panels (typechecked; your Test 2 is their first real run). Test 2 is also the first real run of the G.5.1 acceptance fix.
- **Production release** is a separate decision. Nothing here enables live payments.

## 8. Manual testing

### Environment

- **Database:** `vendure_demo_market_ops`, unchanged by Phase H (no migration). Nothing has been reset.
- **Scheduled automation:** off.
- **Worker:** keep it running; it sends collections and cancellations.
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

**Stripe TEST cards** (any future expiry, CVC 123, ZIP 78006):
- **Authentication card** `4000 0027 6000 3184`: requires authentication on every payment, so automatic (off-session) charges fail. When it is saved, Stripe's test window asks you to **Complete** the verification.
- **Ordinary card** `4242 4242 4242 4242`.

Vendors act as the business owner. If a dialog asks for a recent sign-in, sign out and back in.

### Fixture state (read-only check, 2026-12-09)

- **Guadalupe:** the only test vendor with an active saved card (ending 4242), on per-unit terms (agreement 29). Occurrence 166 (December 19) invoices are all paid.
  - **Invoice 250** (occurrence 168, January 2, 2027) is OPEN at $20.00. It holds **pending continued approval 3** from the G.5 walkthrough.
- **Texas Wild** currently has no active saved card, so it is not used here.
- **Pecan invoice 236** (occurrence 168): the one collection still waiting for authentication. **Look, don't act.**
- **No migration;** no stranded reservations exist.

### Pages

- [Occurrence 166 (Dec 19)](http://localhost:4322/market/occurrences/166?channel=26)
- [Occurrence 168 (Jan 2)](http://localhost:4322/market/occurrences/168?channel=26)
- [Assignments](http://localhost:4322/market/assignments?channel=26)
- [Invoices](http://localhost:4322/market/finances/invoices?channel=26)
- [Guadalupe membership](http://localhost:4322/market/vendors/memberships/116?channel=26#invoices)
- Vendor pages, while signed in as Guadalupe: `http://localhost:4322/vendor/markets/116` (payment method and invoices) and `/vendor/markets/116#expense-approvals`
- [Mailpit](http://127.0.0.1:8025)

### Test 1: authentication required is a failed collection, and the vendor pays normally (H1, H4)

1. **Switch to the authentication card.** As Guadalupe, open `/vendor/markets/116`. Under Payment method, replace the saved card with `4000 0027 6000 3184` and choose **Complete** in Stripe's test window.
   - Expected: the payment method shows the card ending 3184 as authorized.
2. **Create a covered expense.** As the manager, open Assignments for occurrence 166. Give Guadalupe's booth one more six-foot folding table ($10, within her terms) and save.
   - Expected: a new draft with $10.00 within terms.
3. **Collect.** Open that draft, choose **Collect payment**, review, and confirm.
   - Expected result: **Payment declined**, with "The card couldn't be charged automatically. Ask the vendor to update their payment method, or they can pay the invoice."
   - Expected invoice: issued and **outstanding**. No "payment pending" or reconciliation notice, and its history shows the attempt as **not charged**.
   - Expected in Stripe: the payment shows as **canceled**, not succeeded.
   - Expected in Mailpit: the ordinary "declined" email to Guadalupe, telling her to review the invoice and its payment options. There is nothing about authentication.
4. **No collecting again on the same card.** Reopen the invoice as the manager.
   - Expected: the collection review shows the reason above and offers nothing to confirm for this invoice.
5. **The vendor pays normally.** As Guadalupe, open the invoice and pay it online. With the 3184 card, Stripe shows its test verification; choose **Complete**.
   - Expected: the invoice is **Paid**. Stripe shows one successful payment, plus the earlier canceled one. The manager sees it paid, and there is no duplicate.

### Test 2: an accepted approval survives a failed charge (H3, O1)

Guadalupe still has the 3184 card from Test 1.

1. **Accept with the failing card.** As Guadalupe, open `/vendor/markets/116#expense-approvals`, open approval 3 (invoice 250, January 2), tick the confirmations and choose **Approve and pay**.
   - Expected: the approval is accepted, and the payment result says it failed.
   - Expected: no "verify with your bank" or "the market will contact you" text.
   - Expected: invoice 250 stays outstanding, and Stripe shows the payment as canceled.
   - If approval 3 shows **Expenses changed** or is no longer pending, create a new one-time request instead. As the manager, add a $20 banner stand (outside her terms) to Guadalupe's booth on occurrence 166, choose **Request approval** then **This date only**, then accept it as Guadalupe.
2. **Manager view before the card change.** As the manager, open invoice 250.
   - Expected: the approval panel shows **Outstanding** "$… outstanding on this invoice." and below it "Charge at acceptance: Declined".
   - Expected: Collect payment is not offered.
3. **The vendor corrects the card.** As Guadalupe, replace the saved card with `4242 4242 4242 4242`.
4. **Collect again.** As the manager, open invoice 250 and choose **Collect payment**, then confirm.
   - Expected: a single successful charge for the frozen approval amount. Invoice 250 is **Paid**.
   - Expected: the approval panel shows **Paid** ("The invoice is paid.") with "Charge at acceptance: Declined".
   - Expected: Collect payment is no longer offered.
5. **Vendor view.** As Guadalupe, open the approval again.
   - Expected: "Paid. The invoice is paid." and "Charge at acceptance: Failed". Stripe shows one successful payment for invoice 250.

### Test 3: neutral wording on the older pending payment (O2, look only)

As the manager, open Pecan invoice 236 from the Invoices list (occurrence 168).
- Expected: its history reads **payment pending**, not "vendor authentication required".
- Do not record a payment or take any other action on it.

### Covered by automated tests only

- **H2:** releasing a reservation whose request never reached Stripe. No such row exists in the demo data.
- **H5:** the real reason on a bulk confirmation. Reproducing it needs a condition to change between review and confirm.
- **H6:** reminder deferral.

The automated results are in §6.

## 9. Manual test follow-ups (2026-12-09)

Your first walkthrough: Test 2 passed, and the money outcome of Test 1 was correct. Invoice 265: the automatic attempt was cancelled and released, then your online payment succeeded once. Two fixes followed.

### A.4: errors while the vendor paid online with the authentication card

- **Cause.** The vendor's payment calls tried the invoice's payment lock once and failed with `INVOICE_PAYMENT_PROCESSING` whenever another holder had it. The holders were the dialog's own status poll, or the recovery sweep that every Stripe webhook triggers right after 3DS.
  - After a failed status read, the dialog showed "We are checking the payment result…" and stopped watching, so it showed paid only after reopening.
  - This dates from before Phase H (November 2026). H only made the path easy to reach.
- **API fix, `6b2cf5f`.**
  - The vendor's own `prepare` and `act` calls wait up to 2.5 seconds for the lock: `invoice.service.ts`, `locked(…, waitMs)`, `interactiveLockWaitMs`.
  - The lock stays exclusive, and no transaction is open while waiting. Every caller re-reads the collection once it has the lock.
  - Automatic, webhook, refund, guest and sweep callers still try once.
- **Web fixes, `3773e69` and `0bd6edd`** (`apps/admin/src/vendor/BoothInvoicePayment.tsx`):
  - If the call fails before the payment was submitted, the dialog says "Your payment was not submitted. Check the invoice and try again." and offers **Try again**.
  - If it fails after submission, it shows "Processing payment" and keeps polling until the server reports the result.
  - A failed 3DS shows the existing decline message instead of spinning.
- **Checks.**
  - API `build:local` passes.
  - `test:stripe-connect:invoice-lifecycle` passes 16 of 16 groups, including a new lock-wait check.
  - Web typecheck: 65 errors, all already present.
  - `tests/stripe-connect-phase-g.test.tsx` 21/21 (2 new tests), `tests/upcoming-market-dates.test.tsx` 8/8.

### Test C: "Payment pending" as a status

- **Web, `e404637`** (`apps/admin/src/market/phase14/InvoiceHistory.tsx`):
  - History entries for payment attempts now have a plain title, "Automatic card payment" or "Online payment".
  - The state is a status badge beside it: **Payment pending**, **Card declined**, **Not charged**, **Failed**, **Awaiting reconciliation**, **Processing**, **Completed**, **Awaiting payment details**, **Requires reconciliation** or **Canceled**.

### Retest

- **Restart:** the API (`demo:market-operations:serve`), then reload the admin app. The worker restart is optional.
1. **A.4 again.**
   - As the manager, add one more six-foot folding table to Guadalupe's booth on occurrence 166 and save, then **issue** the new draft. Don't collect it; her saved card is now the 4242 card.
   - As Guadalupe, open that invoice and pay it online with `4000 0027 6000 3184`, choosing **Complete** in Stripe's test window.
   - Expected: no error. The dialog shows the payment processing, then paid, without closing and reopening.
   - Expected: Stripe shows one successful payment.
2. **Test C again.**
   - Open Pecan invoice 236's history (look only).
   - Expected: the title "Automatic card payment" with a **Payment pending** badge.
