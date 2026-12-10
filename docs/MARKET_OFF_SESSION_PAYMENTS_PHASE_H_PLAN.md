# Market off-session payments: Phase H plan (payment reliability and failure handling)

Status: **Revised 2026-12-09, Proposed, awaiting your approval.** This replaces the first H proposal, which you did not approve. Planning only: no H code has been written.

## Scope

Phase H is the final, narrow reliability phase for saved-card ("Automatic payments") collection of market booth invoices: individual, bulk, scheduled, and the G.5 charge on approval acceptance.

The intended experience: if an automatic collection fails, the manager asks the vendor to correct their payment method, or the vendor pays the invoice normally. Uncertain outcomes are still reconciled behind the scenes. No reservation is released and no other payment is allowed while the original could still succeed.

**Not in H:**
- Bank-authentication continuation, and any authentication-specific screens, emails, reminders, expiry or cancel actions.
- Same-card retry allowances and retry counters.
- Automatic or scheduled retries of failed payments.
- Any multi-currency work. Farmerlane is USD only; the existing currency integrity checks stay as they are.

The API `test/payments-stripe/phase-h.ts` suite (`test:stripe-connect:production`) is unrelated to this phase.

**Evidence labels.** Verified = seen in code. Inferred = follows from code read, not traced end to end. Line numbers are API branch `market-payments-g4` at `aae95b7` plus the uncommitted G.5.1 fix. `invoice.service.ts` means `src/plugins/payments/invoice.service.ts`.

## 1. What already exists and is reused

- **One shared path.** Every collection path reserves through `prepareAutomatic` (`invoice.service.ts:724-756`) and dispatches through `advanceAutomatic` (`:1441-1577`). Each change below is made once there and applies to every path. Verified.
- **Decline handling.**
  - A declined card is cancelled at Stripe, the cancellation is verified, and the reservation is released (`:1559-1567`).
  - A notice is published through `automaticAttention` (`:1579-1591`), and the existing payment request is sent again through `releasedPaymentRequest` (`:1598-1608`).
  - A new saved-card collection is then blocked until the vendor has a new authorization (`:412-414`, legacy `:546`, `:670`). A new authorization is created by a card change (`booth-payment-authorization.service.ts:600-619`) or a consent renewal (`:723-736`).
  - Verified.
- **Reconciliation.** The recovery sweep runs every minute (`payments.plugin.ts:194`, `invoice.service.ts:2157-2164`), plus signed webhooks used only as hints (`:1615-1633`) and read-only retrieval with bounded replay (`:1285-1298`). Verified.
- **Vendor online payment after a release.** It already works: the invoice is blocked only while an automatic collection is active (`:918, 930, 946, 1130-1135`). Verified.
- **Reminder suppression.** Already in place: due-soon and overdue content returns nothing while the invoice is reserved (`communication-operational-projections.ts:543-544`, `reserved` at `:779-781, 799`). An invoice is reserved while it has an active or REVIEW collection or a pending refund. Verified.

## 2. Necessary financial-safety corrections

### H1. Authentication required becomes an unsuccessful collection

- **Today.**
  - An off-session charge that the bank wants to verify leaves the collection CARD_REQUIRED and active (`invoice.service.ts:1555-1557`).
  - It blocks the invoice indefinitely: offline payment, void, vendor payment and new collection are all unavailable.
  - Nothing ever releases it.
- **Change.** On the transition into "authentication required", run the existing decline sequence (`:1562-1566`) instead:
  - cancel the intent;
  - verify the cancellation;
  - release the reservation with a new review code `AUTOMATIC_AUTHENTICATION_FAILED`.
  - Stripe allows cancelling an intent in this state, and the SDK sends an empty cancel body (`checkout-sdk.ts:202`). Verified in code; Stripe behaviour from its docs.
  - If the cancel cannot be verified, the row stays PROCESSING / `INVOICE_RECOVERY_PENDING`. The next sweep reuses the same cancel step and key (`:1253`), so the reservation is never released early. Verified.
- **Collect again.** Add the new code wherever `AUTOMATIC_CARD_DECLINED` blocks a saved-card retry (`:412-414`, `:546`, `:670`). The manager can collect again only after the vendor corrects the payment method, which is the same rule as a decline.
- **Notification.** No new email.
  - Map the new code to the existing declined reason (`communication-operational-projections.ts:596-599`, `:763-764`). The vendor gets the existing declined email: "…was declined. Review your invoice for the outstanding balance and available payment options." (`communications/content.ts:621`).
  - The inbox already falls through to "did not go through" (`inbox-projector.ts:514`).
- **Manager screen.** One reason label in `AutomaticCollection.tsx:70-114`, worded like the decline label. Example: "The card couldn't be charged automatically. Ask the vendor to update their payment method or pay the invoice." CANCELED rows already show as failed (`:208-209`, `InvoiceHistory.tsx:76`).
- **Pecan invoice 236.**
  - The guard uses the row's stored state. A row already in CARD_REQUIRED keeps today's behaviour exactly: retrieve-only, with no cancel and no release.
  - Only new attempts, which arrive as PROCESSING, follow the new rule. This leaves 236 untouched.
  - It must not be keyed on `reviewCode`, because a failed retrieve rewrites that field (`:1222`). Verified.
  - Its existing "Contact the market" copy (`content.ts:620`, `invoice.service.ts:946-947`) stays, because it still applies to 236.
- **Files.**
  - API: `payments/invoice.service.ts` (around `:1555-1567`, `:412-414`, `:546`, `:670`; the comment at `:1560-1561` is updated) and `communications/communication-operational-projections.ts`.
  - Web: `apps/admin/src/market/phase14/AutomaticCollection.tsx` (one label) and the error label map in `packages/api`.

### H2. Release stranded reservations safely

- **Today.**
  - A collection can be stranded: the dispatch marker (`firstAttemptAt`) is committed (`invoice.service.ts:1488-1496`), and then the worker stops before Stripe is called.
  - Recovery re-runs the dispatch checks. If one now fails for good (manager lost permission, card withdrawn, owner or card changed), the row stays PROCESSING / `INVOICE_RECOVERY_PENDING` (`:1514-1516`).
  - It is retried every minute and never released. Verified.
- **Change.** Widen the existing release branch, which already handles rows with no marker (`:1517-1523`). Release a marked row only when no payment request can have reached Stripe:
  - **(a) The create was never sent.** The step has `attempts === 0`, state INTENDED and no observation.
    - This is safe immediately: `observe()` saves `attempts++` before calling Stripe (`:1300-1302`), outside any transaction (`:1442-1443`).
    - Verified: the save precedes the call. Inferred: that save is durable before the network call.
  - **(b) A create may have been sent.** Release only after Stripe's idempotency window (more than 24 hours after `firstAttemptAt`), and only if the metadata search actually ran and returned nothing.
    - "Ran and returned nothing" must be told apart from "lookup not available", because `findAutomaticInvoiceIntent?.()` returns undefined for both (`:1450`).
    - Until then the row stays reserved, which is today's behaviour.
- **Release.** The release reuses CANCELED with the failing admission reason, `finishInvoiceCancellation` (`:1199-1210`) and `releasedPaymentRequest`.
- **No new screen.** The invoice simply becomes payable again.
- **Pecan 236 cannot match:** the branch requires no observation (`:1457`), and 236 has an observed intent.
- **Stripe search consistency.** The implementation must confirm in Stripe's docs that a payment intent shows up in search well within that window. If it does not, it adds one consistent lookup: a list of the customer's payment intents on the connected account.
- **Files.** `payments/invoice.service.ts` (`:1448-1524`), and `stripe-transport.ts` only if that fallback is needed.

## 3. Required corrections (not money movement)

### H3. Keep accepted G.5 approvals when their charge fails

- **Verified: no code change needed beyond H1.**
  - When an approval's acceptance charge is declined, the approval stays ACCEPTED and Collect payment stays visible (`ExpenseApprovalRequest.tsx:198-211`).
  - Collection is blocked until the vendor has a new authorization (`invoice.service.ts:412-414`). After that, the manager's Collect payment goes through: the approval still counts as coverage (`:398-405`), the quote must still equal the frozen snapshot (`:445`), and the reservation uses a fresh key (`:735`).
  - An approval is not tied to one card (`staleReason` checks invoice evidence only, `expense-approval.service.ts:525-545`).
  - "Consent still valid" means the existing admission checks pass: current authorization, owner authority, arrangement version and card (`booth-payment-authorization.service.ts:1191-1302`). It also requires an unchanged invoice.
  - With H1, an authentication failure behaves the same way.
  - If the invoice changes, the existing rule holds: void and reissue.
- **Work:** automated coverage of decline → card change → manager collect, and authentication failure → card change → manager collect.

### H4. Vendor pays the outstanding invoice normally

- **Verified: no code change needed.** After a release, the ordinary online payment is available (`invoice.service.ts:918-946, 1130-1135`; `BoothInvoicePayment.tsx:218, 468, 749`).
- **Work:** automated coverage for a released decline and a released authentication failure, including a G.5 request invoice.

### H5. Show the real bulk rejection reason

- **Today.** Every admission failure inside a bulk confirmation becomes `AUTOMATIC_COLLECTION_PREVIEW_CHANGED` (`automatic-collection-batch.service.ts:571-575`).
  - Examples: automatic collection disabled, new collections suspended, a choice still required, lost permission, database errors. Verified.
  - The manager is told to review again, and the real reason is lost. This is the likely cause of G.4 manual issues 5 and 6, but that is unconfirmed.
- **Change.**
  - Rethrow `UserInputError` codes unchanged; they are already specific. Genuine fingerprint and key mismatches already use PREVIEW_CHANGED (`invoice.service.ts:625, 644, 731`).
  - Keep mapping permission and unknown errors to PREVIEW_CHANGED, and log the error class or code for every rejection.
  - The web already shows any other code as an error message (`OccurrencePaymentCollection.tsx:295`). Add labels for the codes that can now reach it (`AutomaticCollection.tsx:70-114`).
- **Files.** `automatic-collection-batch.service.ts` (`:571-576`), web `AutomaticCollection.tsx`.

### H6. Payment reminders: suppress while reserved, then resume

- **Suppression already works.** Verified at `communication-operational-projections.ts:543-544`.
- **Resumption does not.** A reminder that falls due while the invoice is reserved is finished as SKIPPED and lost (`automations/worker.ts:389-390`, `policy.ts:101`). Manager-queued reminders are rejected as ineligible (`invoice-reminders.service.ts:119-121`), which the manager sees in the preview. Verified.
- **Change.**
  - When the only reason a reminder can't be sent is that the invoice is reserved, the automation worker reschedules that reminder instead of finishing it.
  - It is sent on a later run once the collection is released or settled, and dropped if the invoice is paid or closed by then.
  - This needs a distinct "reserved" reason from the projection and a retry delay within the existing missed-run limit (`worker.ts:385`).
  - Manual reminders stay as they are.
- **Files.** `communications/automations/worker.ts`, `automations/policy.ts`, `communications/communication-operational-projections.ts`.

## 4. Optional enhancements (your choice; not needed for safety)

- **O1. Approval payment status.**
  - Today the approval card shows only the acceptance attempt (`expense-approval.service.ts:564-575`). After a manager collects again, the approval can still show Failed while the invoice is paid.
  - Option: show the latest collection on that invoice. Small, read-only.
- **O2. Copy for the old pending state.** Change the manager's "Vendor confirmation needed" result text (`AutomaticCollection.tsx:358-365`) and the G.5 vendor text "The market will contact you" (`ExpenseApprovals.tsx:106-117`) to neutral wording.
  - After H1, these appear only for a pre-existing authentication-required row such as Pecan 236.

## 5. Rules kept

- Never release a reservation, or allow another payment, while the original could still succeed. Cancels are verified before release; uncertain results stay reserved and are reconciled by the existing sweep.
- No automatic or scheduled retry of a failed payment. Scheduled runs keep one run per occurrence.
- Existing holds and dispatch re-checks (authority, card, owner, approval) are unchanged.
- Provider calls never run inside a database transaction.
- Original evidence, routes and idempotency keys are preserved.
- Pecan invoice 236 and its reservation are never altered.
- `vendure_demo_market_ops` is never reset or reseeded.
- Existing currency integrity checks stay, and nothing new is built for currencies.
- Manual invoicing, fee policy and legacy v1-v4 consent are unchanged.
- **No migration.** `reviewCode` is free text and the state CHECK constraint does not change (`migrations/1797000000000-StripeInvoicePayments.ts:12-14`).
- No new subsystem, screen or email template.

## 6. Order of work

1. **Read-only check, with your OK.** Count the CARD_REQUIRED and stranded rows in `vendure_demo_market_ops`, to confirm that Pecan 236 is the only pre-existing CARD_REQUIRED row and to see what H2 would release. No writes.
2. **Backend:** H1 and H2 (`invoice.service.ts`), then H5, then H6. One writer per file set.
3. **Web:** the reason labels for H1 and H5, plus O1 and O2 if you choose them.
4. **Tests,** fake provider on disposable databases, one suite at a time.
   - Extend `test:g4-corrections` and `test:expense-approvals` with:
     - authentication failure → cancelled and released → invoice payable → vendor pays online;
     - authentication failure, then a card change, then a manager collect;
     - an existing CARD_REQUIRED row left untouched;
     - a cancel that can't be verified stays reserved;
     - a stranded marker with `attempts = 0` released;
     - a marker with `attempts > 0` kept until the window passes and the search finds nothing;
     - a bulk rejection keeps its real code;
     - a reminder deferred while reserved, then sent after release.
   - Plus `build:local` and the web typecheck.
5. **Report:** `docs/MARKET_OFF_SESSION_PAYMENTS_PHASE_H.md` with the manual steps and environment blocks.

## 7. Manual qualification (you, Stripe TEST)

- On a vendor other than Pecan, save Stripe's published test card that always requires authentication.
- **Collect:** the collection fails and the invoice is payable again. The vendor gets the declined email.
- **Pay:** the vendor pays the invoice online.
- **G.5 approval:** repeat with an approval acceptance. Then the vendor replaces the card, and the manager collects again.
- **Bulk:** confirm one bulk collection whose rejection now shows its real reason.
- **Check:** in the Stripe dashboard and the invoice history, nothing was charged twice and every cancelled intent shows as cancelled.

## 8. Done when

- **This plan:** you approve it, including your choice on O1 and O2.
- **H implementation:**
  - H1-H6 hold and §5 still holds.
  - The focused tests pass.
  - Your manual walkthrough passes.
  - Phase H then closes the off-session payments feature, apart from the separate production release decision.
