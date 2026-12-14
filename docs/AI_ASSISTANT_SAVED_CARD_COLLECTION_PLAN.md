# AI Assistant: saved-card collection tools (plan)

Status: **Approved by the owner 2026-12-13: all nine decisions in section 8 answered with the recommended option A ("I agree with all recommended. Proceed.").** Implementation started the same day on the parts that do not touch the shared Assistant files; the shared-file wiring waits for the simple-emailer batch to merge (section 6.1). The batch number is assigned by the orchestrator.

This is the batch the owner deferred on 2026-12-12 ([AI_ASSISTANT_P13_9_PLAN.md](AI_ASSISTANT_P13_9_PLAN.md) decision 1) and the roadmap records as "Assistant collection from saved vendor cards (individual, bulk, scheduled, expense approvals), its own batch with an approval-charge design" (`AI_ASSISTANT_ROADMAP.html`, `futureBatches`).

Facts were read in code on 2026-12-13 at API `6077160` and web `0b6a0bf` (both `origin/main`). Paths without a prefix are in the API repository; `web:` paths are in this repository. **Verified** means I read it in code. **Assumed** means a research agent reported it or it follows from other facts, and I did not read the line myself; every Assumed item is checked at implementation.

## 1. What exists natively today

### 1.1 Who charges whom

There is exactly one native flow that charges a saved card without the cardholder present: a **market** collecting a **vendor's booth and rental invoice** from the card the **vendor owner** saved for that market. **Assumed** (research grep): `off_session: true` appears only for booth invoice payments (`src/plugins/payments/checkout-sdk.ts:138-149`). Storefront checkout, AI credits, email credits and platform subscriptions are all paid with the customer present or by Stripe Billing.

| Native action | Who starts it | What it does | Charges a card? |
| --- | --- | --- | --- |
| Collect payment for one vendor and date (`COLLECT_BOOTH_PAYMENT`) | Manager with billing permission | Charges the saved card for one invoice, inside the request | Yes, at once |
| Collect payments for a market date (`CONFIRM_AUTOMATIC_COLLECTION_BATCH`) | Manager with billing permission | Reserves up to 25 vendors; the worker charges them within about a minute | Yes, shortly after |
| Scheduled collection (`SAVE_PAYMENT_AUTOMATION`, `SAVE_OCCURRENCE_PAYMENT_AUTOMATION`) | Manager with billing and applications permission | Saves a schedule; the worker later charges every eligible vendor for a date, once | Yes, unattended |
| Request approval for an out-of-terms expense (`PREVIEW/REQUEST/WITHDRAW_EXPENSE_APPROVAL`) | Manager with billing permission | Issues the invoice and asks the vendor owner | No |
| Accept that request (`EXPENSE_APPROVAL_ACCEPT`) | **Vendor owner only**, signed in within 15 minutes | Charges the vendor's own saved card immediately | Yes, at once |
| Set up, renew, replace or withdraw the saved card (`BOOTH_PAYMENT_*`) | Vendor owner only | Stripe's card form in the browser; records consent | No |
| Pay an invoice on its page (`prepareBoothInvoicePayment`) | Vendor | Card entered on the page; the saved card is not used | Yes, with the vendor present |

Evidence: permissions `src/plugins/market-operations/service.ts:201-208` (**Verified**); dispatch `service.ts:1032-1039, 1060-1066` (**Verified**); batch limit of 25 and worker processing `src/plugins/payments/automatic-collection-batch.service.ts:44, 690-728` (**Assumed**); schedule settings `src/plugins/market-operations/payment-automation.service.ts:112-138, 190-218` (**Assumed**); vendor accept `src/plugins/market-operations/expense-approval.service.ts:371-438` (**Assumed**).

### 1.2 The consent a vendor has already given

A charge is admitted only when the native `eligibility` check passes (`src/plugins/market-operations/booth-payment-authorization.service.ts:1191-1302`, **Assumed**). In plain terms, all of these must hold at the moment of the charge:

- The market uses the Automatic payments arrangement, and the vendor has an active membership.
- The vendor **owner** accepted the market's financial terms and saved a card with a recorded consent: the full disclosure text, the cardholder statement, a hash of terms, route and disclosure, the owner's user id and the time (`booth-payment-authorization.entities.ts:20-67`, **Assumed**).
- That same person is still the owner.
- The terms, the market's Stripe account and the arrangement have not changed since the consent.
- The card is still usable (not expired, still attached at Stripe).
- The date is inside the agreed collection window.
- Every charged item is covered by the accepted terms, and the card total is at most the vendor's accepted maximum card payment.

If any of these fails, native collection refuses with a specific reason (22 codes; the manager page words them in `web:apps/admin/src/market/phase14/AutomaticCollection.tsx:28-123`, **Verified**).

### 1.3 Facts that shape the design

| # | Fact | Evidence |
| --- | --- | --- |
| F1 | **The Assistant has no collection tools at all**, and the register has no rows for the collection commands. | Grep of `src/plugins/assistant` and of `AI_ASSISTANT_ROADMAP.html` (**Verified**) |
| F2 | **The amount is never passed in.** The manager's preview returns a `previewKey`; the collect command takes only that key and the target. The key is a hash of the vendor, date, invoice revision and lines, fee quote, Stripe route, the vendor's authorization, the previous attempt **and the signed-in manager's user id**. Any change makes the key wrong and the charge is refused as `AUTOMATIC_COLLECTION_PREVIEW_CHANGED`. | `src/plugins/payments/invoice.service.ts:368-375, 581-598, 679-689` (**Verified**) |
| F3 | **The vendor pays more than the invoice.** The card is charged the invoice balance plus a platform fee and a processing-cost recovery fee. Only the balance is credited to the invoice. | `invoice-policy.ts:88-108`, `invoice.service.ts:1279-1280, 1865` (**Assumed**); the type `web:packages/api/src/booth-invoice.ts:99-110` (**Verified**) |
| F4 | **Stripe is called inside the manager's request**, after the reservation commits. The code refuses to call Stripe while a database transaction is open. | `invoice.service.ts:595-597, 775-787, 1479-1483` (**Verified**) |
| F5 | **Calling collect from inside another transaction does not fail.** The refusal in F4 is caught and stored as "recovery pending", and the worker then charges the card up to a minute later. The Assistant's approval runs inside a transaction, so a naive tool would charge late and report "being checked". | `invoice.service.ts:1250-1263, 1422-1430` (**Verified**) |
| F6 | **Managers never see the vendor's card.** The manager read returns a status word only ("without credential details"). Brand, last four and expiry are stored, but only the vendor owner's own read returns them. | `booth-payment-authorization.service.ts:348-370, 407-423` (**Assumed**); no `last4` or `brand` in the manager collection page or its API types (**Verified** by grep of `AutomaticCollection.tsx`, `OccurrencePaymentCollection.tsx`, `packages/api/src/market-operations.ts`) |
| F7 | **A declined or authentication-required charge blocks another saved-card charge for that invoice or date** until the vendor owner authorizes a card again. The check looks at the latest attempt for the same vendor and date (or the same per-unit invoice) under the same authorization; other dates are not blocked by it. | `invoice.service.ts:142-145, 284-290, 563-566, 681-688` (**Verified**) |
| F8 | **The preview is not a pure read.** It takes the market lock and can reconcile the invoice's items. | `invoice.service.ts:536-540` (**Verified**) |
| F9 | **The bulk preview token changes every time it is read** (it contains a fresh random value). The Assistant normally rebuilds a preview at approval and compares it; for bulk that comparison would always fail. | `automatic-collection-batch.service.ts:221, 476-491` (**Verified**) |
| F10 | **Saved-card collection only runs in development and test today.** It needs Stripe test keys and the demo setting; production suspends new collection by design. | `invoice.service.ts:209-214` (**Verified**); `production-policy.ts:167-178, 364-368` (**Assumed**) |
| F11 | **The collect command is already treated as a two-step provider command** by the GraphQL boundary, but the Assistant's own list of such commands does not name it. | `src/plugins/platform-identity/business-api-boundary.ts:57-62` (**Verified**); `src/plugins/assistant/registry.ts:22-32` (**Verified**) |
| F12 | **Stripe's duplicate protection is native.** Each collection stores one request key at reservation; every retry by the worker reuses it. A unique index allows one active collection per invoice, and a second allows one saved-card collection per vendor and date. | `invoice.service.ts:750-771` (**Verified**); migrations `1797000000000:16`, `1801900000000:16-17` (**Assumed**) |

## 2. Scope

### 2.1 In this batch (recommended)

| Part | What the Assistant can do |
| --- | --- |
| A. Collection status read | A manager asks "can I collect from Manna Roots for Saturday?" and sees the amount, fees, whether the vendor's authorization covers it, the plain reason if not, and the latest attempt. |
| B. Collect one invoice | A manager asks to charge one vendor's saved card for one invoice or date. The Assistant prepares a card; the manager types a confirmation and approves; the native service charges. |
| C. Outcome follow-up | The card shows collected, processing, failed or needs reconciliation, and follows the native record afterwards, as refund cards do. |
| D. Expense approval requests | A manager asks the vendor to approve an out-of-terms expense, or withdraws a pending request. This sends a notice and issues the invoice. It charges nothing; the vendor owner's own acceptance on the native page does. |
| E. Schedule read | A manager can ask whether scheduled collection is on, when the next run is, and what the last run did. |

### 2.2 Owner decides (section 8)

- Bulk collection for a market date (up to 25 vendors on one approval).
- Changing scheduled-collection settings.
- Showing the card brand and last four digits to the manager.
- A vendor-side read of pending approval requests.

### 2.3 Out, with reasons

| Out | Why |
| --- | --- |
| Accepting an expense approval for the vendor | Acceptance **is** the vendor owner's consent to a charge. It needs the owner, a recent sign-in and the cardholder disclosure. The Assistant must not give consent on anyone's behalf. It links to the native page. |
| Saving, renewing, replacing or withdrawing a card | Card entry happens in Stripe's form in the browser, and it records consent. Excluded class X in the risk policy (provider flows). |
| Paying an invoice on its page | Already recorded as a human handoff (`vendor-apps.booth-invoice-pay`). |
| Charging anything except booth and rental invoices | No native saved-card flow exists for it (section 1.1). |
| Retrying a failed charge automatically | Native collection never retries; a new charge is a new manager decision. |
| Cross-Stripe-account handling | Owner decision: invoices paid after a market changed Stripe account stay as they are. Native collection already refuses when the route changed. |
| Production activation | Native collection is suspended in production by design (F10). A separate release decision. |
| Pecan invoice 236 | Never touched, as in every payments phase. |

## 3. The approval-charge design

"Approval" has two meanings in this area. This plan keeps them apart:

- **Vendor approval** (native): the vendor owner accepts an out-of-terms expense, which charges their card. The Assistant never does this.
- **Manager approval** (the Assistant card): the signed-in manager approves an action the Assistant prepared. For a collection, that approval starts a charge the vendor has **already** consented to under their accepted terms.

So the Assistant never creates consent. It only lets a manager press, in chat, the same button they have on the invoice page, with the same checks.

### 3.1 What the approval card shows

Title: **Charge a saved card**. All values come from the native preview, never from the model.

| Field | Source | Notes |
| --- | --- | --- |
| Vendor (the payer) | Preview `vendor` | The business name |
| Market date | Preview `startsAt`, market time zone | |
| Invoice | Invoice id and status | A draft per-unit invoice is issued by the charge; the card says so |
| Items | Covered booth and rental lines | Up to 20, then a count |
| Invoice balance | `quote.base` | Credited to the invoice |
| Platform fee, processing fee, fee tax | `quote.platform`, `quote.recovery`, `quote.feeTax` | F3 |
| **Total charged to the card** | `quote.gross` | Emphasised; this is the amount in the typed confirmation |
| Vendor's accepted maximum card payment | `maximumCardPaymentMinor` | Shows the charge is inside the agreed limit |
| Payment method | "The card the vendor owner saved and authorized for this market" | Brand and last four only if the owner chooses decision 2 |
| Previous attempt | Preview `state` | Shown only when there was one |
| Not charged now | Uncovered items awaiting vendor approval | Only for a mixed invoice (section 3.7) |

Notes on the card, always:
- "The vendor is charged now. They receive the receipt email, or a payment-problem email if the card is declined."
- "If the card is declined, this invoice cannot be charged to the saved card again until the vendor owner authorizes a card again. The vendor can still pay it on the invoice page." (F7)
- "This approval can charge the card once. If the result is unclear, do not collect again until the card or the invoice shows the outcome."

Typed confirmation (risk R4): `Charge invoice 123`. Typing is required because the money leaves someone else's card.

The model sees the fields and notes, as for other cards. It never sees the preview key, any Stripe id, or card details.

### 3.2 Who may approve

Same as native, and never wider:

- A signed-in market team member with **Manage billing** (`ManageOwnMarketBilling`) and Assistant access. The tool does not exist for anyone else.
- **Only the person who asked.** The Assistant binds a prepared action to the user, session, membership and permission revision (`src/plugins/assistant/tool-executor.ts:269-277`, **Verified**). The native preview key also contains the manager's user id (F2), so another manager could not approve it even if the Assistant allowed it.
- The model cannot approve; only the approval button can (`tool-executor.ts:237-242`).

Whether to restrict this further to the market owner is decision 5.

### 3.3 What the vendor must already have done

Everything in section 1.2, checked by the native service three times: when the card is prepared, when it is approved, and again just before Stripe is called. The Assistant adds no check of its own and removes none. When the vendor is not eligible, no card is prepared: the Assistant explains the native reason in plain words (for example "the vendor owner needs to authorize a card again") and, where one exists, what the manager can do natively.

### 3.4 One approval can never charge twice

Five layers, the first two from the Assistant, the rest native:

1. **Single-use approval.** The prepared action is locked, checked and marked consumed in the same transaction that reserves the charge. A second click finds it consumed (`tool-executor.ts:266-309`, **Verified**).
2. **No second card for the same charge.** An identical request in the same conversation reuses the pending card, or reports that it already ran (`tool-executor.ts:212-219`, **Verified**).
3. **One active collection per invoice, one saved-card collection per vendor and date** (unique indexes, F12). A second reservation fails in the database.
4. **Same key, same person: the native service returns the existing collection** instead of reserving again (`invoice.service.ts:680-682`, **Verified**).
5. **One Stripe request key per collection**, stored at reservation and reused by every retry, so Stripe itself returns the first result (F12).

After approval, no Assistant path runs the charge again: not a repeated approval, not the sweep, not a reload. This is the rule refunds already follow ("No path ever runs an approved refund again", `tool-executor.ts:74-82`).

The native command takes no idempotency key from the caller, so the Assistant's usual derived key does not apply here. The guarantees above replace it.

### 3.5 How the charge runs: a two-step mode, like refunds

Because of F4 and F5, the charge cannot run inside the approval transaction. Refunds solved the same problem with a reserve-then-finish mode (`tool-executor.ts:323-327, 509-539`). Collection gets the same shape:

1. **Approve (one transaction).** Re-check the person and permission. Rebuild the preview from live records and compare it with what was shown. Mark the action consumed, write the audit record, and **reserve** the collection natively (the same `reserveAutomatic` the page uses). Store the collection id on the receipt with outcome `COLLECTION_RESERVED`. Commit.
2. **Charge (after commit, no transaction).** Call the native dispatch for that reservation, exactly as the page's request does.
3. **Record the outcome from the native collection record**, whether the dispatch returned or threw.

This needs one small native seam, the collection twin of the refund one (`service.ts:1024, 2551`): a way to reserve without dispatching, and a way to dispatch a reserved collection by id. Both call existing code; no charging logic is added or copied. The reserve-only entry keeps every gate the page's command runs first (`invoice.service.ts:582-594`, **Verified**): collection enabled, not suspended, the production admission check and the input checks. It must not become a way around the production suspension.

If the server stops between steps 1 and 2, the reservation is already committed and the native recovery worker takes it over, as it does for the native page: it either charges it once or, where Phase H proves it was never sent, releases it without charging (**Assumed**; not read for this plan, and covered by suite section 7). Either way the Assistant's sweep records what the native record says.

### 3.6 If something changes between preview and approval

- **Amount, items, invoice revision, fees, Stripe account, the vendor's authorization, or a new attempt by someone else:** the rebuilt preview differs, so nothing is reserved or charged. The chat says "The records in this preview changed, so nothing was changed. Ask again to get a fresh preview." (existing `STALE` handling, `src/plugins/assistant/runtime.ts:765`). The native key (F2) is part of what is compared, so the Assistant cannot miss a change the native service would catch.
- **A change in the instant between the Assistant's check and the reservation:** the native reservation checks the same key under the market lock and refuses.
- **A change after reservation but before Stripe is called** (for example the vendor withdraws authorization): native dispatch re-plans and cancels the collection without charging (`invoice.service.ts:1462-1476, 1551-1564`, **Assumed**). The card shows "Not collected" with the reason.

### 3.7 Mixed invoices

When an invoice holds items the vendor's terms cover and items they do not, native collection asks the manager to choose: collect the covered part now, or wait for the vendor's approval (owner decision C, 2026-12-08). The tool takes an explicit `coveredOnly: true` for the first choice and the card lists what is **not** charged. Without it, the Assistant explains the two options and prepares nothing. "Wait" charges nothing, so it needs no tool.

### 3.8 Expiry of an unapproved card

The existing 15 minutes (`tool-executor.ts:24`). An expired card has reserved nothing and charged nothing; the vendor was never contacted. Asking again builds a fresh preview. No change proposed.

### 3.9 Outcomes, and how they are re-checked

The native collection record decides, never the dispatch call's return value and never Stripe directly. This mirrors refunds.

| Native collection state | Card reads | Receipt outcome | Final? |
| --- | --- | --- | --- |
| COMPLETED | **Payment collected**: the amount charged and the invoice's new balance | `SUCCEEDED` | Yes |
| PREPARED, PROCESSING or CAPTURED (including "recovery pending" and "application fee pending") | **Payment processing**: "It finishes on its own. Do not collect again." | `COLLECTION_PENDING` | No: swept |
| CANCELED, card declined | **Payment failed**: "The saved card was declined. Nothing was charged. The invoice remains outstanding. The vendor owner must authorize a card again before this invoice can be charged to a saved card; they can also pay it on the invoice page." | `COLLECTION_FAILED` | Yes |
| CANCELED, authentication required | **Payment failed**: "The card couldn't be charged without the vendor present. Nothing was charged. Ask the vendor to update their payment method, or they can pay the invoice." | `COLLECTION_FAILED` | Yes |
| CANCELED, card removed or expired | **Not collected**: "The authorized card is unavailable or expired. Nothing was charged." | `COLLECTION_FAILED` | Yes |
| CANCELED, Stripe account not ready | **Not collected**: "The market's payment account is unavailable. Nothing was charged." | `COLLECTION_FAILED` | Yes |
| CANCELED, authorization or invoice changed | **Not collected**: "The invoice or the vendor's authorization changed before the payment started. Nothing was charged." | `COLLECTION_FAILED` | Yes |
| REVIEW | **Needs reconciliation**: "The payment result is being checked. Do not collect again until the invoice updates." | `COLLECTION_NEEDS_REVIEW` | No: swept |

The sentences reuse the manager page's wording (`web:AutomaticCollection.tsx:28-123, 334-403`).

**Sweep.** The existing per-minute Assistant sweep in the worker (`src/plugins/assistant/assistant.plugin.ts:251`, `tool-executor.ts:430-456`) also settles collection receipts that are reserved, pending or in review. It reads the receipt's own collection row, checks it belongs to the same market and channel, and never calls Stripe. Each update is conditional on the code it read. As with refunds, the card changes on **Check status** or a reload, no chat message is added, and the worker needs the Assistant enabled.

**After success.** A completed collection stays **Payment collected** on the card, and no 30-day re-check is proposed. Refunds are re-checked for 30 days because Stripe can fail a refund after reporting success; a completed card payment does not fail later in that way (**Assumed**). Native recovery can later move a completed collection to REVIEW, but for reasons that are not a failed charge: a refund that failed after completing, or a financial change made outside the platform (`invoice.service.ts:2378-2393`, **Verified**). The money was still collected, so the card does not change; the invoice read and the invoice page show the review. If the owner wants the card to follow that too, the refund re-check can be reused.

**Failed approval result.** A failed charge is reported as failed with its reason, never as "Approved and completed" (as `REFUND_FAILED` is now).

### 3.10 Bulk collection, if the owner wants it (decision 3)

- The card lists every vendor with their card total, and the grand total. Up to 25 vendors (the native limit).
- Because of F9, the bulk card uses the route invoice reminders already use (`tool-executor.ts:294-298`, `domains/manager-reminders.ts`): the reviewed native token is stored on the card and sent at approval, and the native confirm re-checks every vendor against live records. A vendor whose amount or authorization changed is skipped as "eligibility changed", never charged a different amount.
- Native confirm is all-or-nothing at reservation and replays safely: the same token returns the same batch (`automatic-collection-batch.service.ts:518-536`, **Verified**).
- Charges happen in the worker within about a minute. The card reads **Queued**, then shows per-vendor results from the native batch results read.
- Risk R4 with a typed confirmation such as `Charge 12 vendors`.

## 4. Proposed tools

All are market-workspace tools. All wrap `ownMarketOperations` reads or `marketOperationsCommand` actions through `MarketOperationsService`, as the invoice tools do. Money inputs are never accepted from the model: amounts come from the native preview.

### 4.1 Recommended

| Tool | Kind | Risk | Permission | Native operation |
| --- | --- | --- | --- | --- |
| `market.collection.read` | Read | R0 | Read billing | `ownMarketOperations` BILLING, mode `AUTOMATIC_COLLECTION` |
| `market.collection.collect` | Write, two-step | R4, typed confirmation | Manage billing | `marketOperationsCommand.COLLECT_BOOTH_PAYMENT` |
| `market.expenseApproval.request` | Write | R3 | Manage billing | `PREVIEW_EXPENSE_APPROVAL`, `REQUEST_EXPENSE_APPROVAL` |
| `market.expenseApproval.withdraw` | Write | R3 | Manage billing | `WITHDRAW_EXPENSE_APPROVAL` |
| `market.paymentAutomation.read` | Read | R0 | Read billing | `ownMarketOperations`, mode `PAYMENT_AUTOMATION` and the payment arrangement section |

**`market.collection.read`**
- Input: `invoiceId`, or `occurrenceId` with an optional `membershipId`. At most 10 rows.
- Output per vendor and date: vendor name, invoice id and status, invoice balance, fees, card total, covered and awaiting-approval amounts, `collectable` yes or no, the plain reason when not, the latest attempt's state in plain words, and the vendor's automatic-payment status word (authorized, awaiting authorization, needs attention, withdrawn).
- Left out: the preview key, obligation keys, Stripe references, card details, the vendor owner's identity.
- Note F8: this read can reconcile invoice items, exactly as opening the native dialog does. Whether an R0 tool may do that is checked at implementation; if not, the read uses the invoice record and the status read only, and the preview is built at the write step.

**`market.collection.collect`**
- Input: `invoiceId`, or `occurrenceId` with `membershipId`; optional `coveredOnly`. No amount.
- Card: section 3.1. Preview revisions include the native preview key (hidden from the model) and the invoice revision.
- Output: `collectionId`, `invoiceId`, `state` in plain words, `chargedMinor`, `invoiceOutstandingMinor`, `currency`, `headline`.
- Effects: `changesFinancialObligation`, `sendsNotification`.
- Rate: one card per model turn; hourly caps in decision 4.
- Available only when native saved-card collection is enabled and the market uses Automatic payments (F10). Elsewhere the tool does not exist and the Assistant says collection is done on the invoice page.
- Registry: `marketOperationsCommand.COLLECT_BOOTH_PAYMENT` joins the Assistant's list of two-step provider commands (F11), with one exact allowed shape for this tool, as the refund tools have (`registry.ts:53-69`).

**`market.expenseApproval.request`**
- Input: `invoiceId`, `kind` (`ONE_TIME` or `CONTINUED`), `reason` (5 to 1,000 characters), optional `includeCovered`.
- Card: vendor, invoice, the out-of-terms items and amounts, the reason, whether already-covered items are included, and for `CONTINUED` the proposed new maximums. Notes: "This issues the invoice and sends the vendor a request. Nothing is charged now. If the vendor owner accepts, their saved card is charged immediately."
- R3: it creates an obligation and sends a notice, but moves no money itself. Staleness uses the native `contentHash`.
- Only for vendors on per-unit terms (native rule).

**`market.expenseApproval.withdraw`**
- Input: `approvalId` (from the invoice or collection read). Works only while the request is pending. R3.

**`market.paymentAutomation.read`**
- Input: optional `occurrenceId`.
- Output: whether scheduled collection is on, the schedule in words, the next run, and for one date its status and run counts (collected, failed, skipped, unresolved).

### 4.2 Only if the owner chooses them

| Tool | Decision | Kind | Risk | Notes |
| --- | --- | --- | --- | --- |
| `market.collection.collectBulk` | 3 | Write, queued | R4 | Section 3.10. Input: `occurrenceId` and an optional list of vendors (default: every eligible vendor, refused above 25). |
| `market.collection.batchRead` | 3 | Read | R0 | Results of one bulk or scheduled run by batch id. |
| `market.paymentAutomation.save` | 6 | Write | R4 | Market default or one date. Card states that cards will then be charged with nobody present. Needs Manage billing and Manage applications, as native. |
| `vendor.expenseApprovals.read` | 7 | Read | R0 | A vendor's own pending requests with amounts and a link to the native page. Never accepts or declines. |

## 5. Limits and safety

### 5.1 Limits

Native limits stay in force and are not relaxed:
- The card total must be at least 50 cents and at most the vendor's accepted maximum card payment (`invoice.service.ts:353`, **Assumed**).
- One saved-card collection per vendor and date; one active collection per invoice.
- 25 vendors per bulk run.

Proposed Assistant limits (decision 4):
- One collection card per model turn.
- 10 collection cards per manager per hour and 20 per market per hour, counted at preparation as other tools are (`tool-executor.ts:129-137`).
- No separate dollar ceiling: the vendor's own accepted maximum already bounds every charge, and a second number would only make the Assistant disagree with the invoice page.

### 5.2 Audit

- Every approved action writes the existing `AssistantToolExecuted` audit record with the action id, tool, version and risk (`tool-executor.ts:311-315`).
- The native collection row records the manager as actor; the payment row records who recorded it; settlement writes the native `STRIPE_INVOICE_SETTLED` audit (**Assumed**).
- Proposed addition: the native collection's stored authority gains `initiation: 'ASSISTANT'` and the Assistant action id, next to the existing `SCHEDULED` and `EXPENSE_APPROVAL` markers (`invoice.service.ts:765-766`, **Verified** that the field exists). The column is JSON, so no migration (**Assumed**: no constraint on its keys). This lets invoice history and support tell an Assistant-approved charge from a page click.

### 5.3 What the Assistant must never do

1. Charge a card when the native eligibility check does not pass, or bypass, soften or re-implement that check.
2. Create, renew, replace or withdraw a card authorization, or accept or decline anything on a vendor's behalf.
3. Accept a card number, expiry or security code in chat, or display one. The server never holds full card data; the Assistant never asks for it. If a person types card details into the chat, it tells them not to and does not use them.
4. Show the model or the browser a preview key, a Stripe customer, payment method or payment id, or the vendor owner's identity.
5. Take an amount from the model. Amounts come only from the native preview.
6. Run an approved charge a second time, or retry a failed one on its own.
7. Prepare a second charge while one is processing or in review for the same invoice.
8. Start a charge itself outside the approving manager's own request (existing rule D16). The Assistant's sweep only reads. The one background step is native and already exists: the payments recovery worker finishing a collection that was reserved and committed during the approval.
9. Work when native saved-card collection is switched off, or in production while collection is suspended there.
10. Touch Pecan invoice 236.

## 6. Work, files, tests and owner QA

### 6.1 Sequencing

The "simple emailer" batch is editing the shared Assistant registry files now (`src/plugins/assistant/tool-groups.ts`, `test/assistant/register.ts`, `web:AssistantChat.tsx` labels, the roadmap and the implementation record). This batch touches the same files, so it starts only after that batch is merged, from fresh `origin/main` in both repositories.

### 6.2 API repository

| File | Change |
| --- | --- |
| `src/plugins/payments/invoice.service.ts` | Reserve-only entry and dispatch-by-id entry around the existing `reserveAutomatic` and `dispatchAutomatic`; `initiation: 'ASSISTANT'` marker. No change to charging logic. |
| `src/plugins/market-operations/service.ts` | Pass-through for the two entries, beside `reserveRefundOnly` and `completeReservedRefund`. |
| `src/plugins/assistant/contract.ts` | New transaction kind `invoice-collection`; collection progress type. |
| `src/plugins/assistant/registry.ts` | Collect command in the two-step list; exact allowed shape for the collect tool (and the bulk tool if chosen). |
| `src/plugins/assistant/tool-executor.ts` | Reserve-then-dispatch mode; outcome codes; sweep settles collection receipts. |
| `src/plugins/assistant/runtime.ts` | Approval messages and card status for pending, failed and review collections. |
| `src/plugins/assistant/domains/manager-collections.ts` (new) | The tools in section 4. |
| `src/plugins/assistant/domains/index.ts`, `tool-groups.ts` | Register the tools in the invoices group. |
| `test/assistant/` new suite file, `package.json` script | Section 6.5. |
| `test/assistant/register.ts` | Only if the new rows need classification entries. |
| `docs/platform/contracts.md` | A row if the Assistant action status values change the GraphQL contract the web reads. |

Only if decision 2 chooses to show the card: `src/plugins/market-operations/booth-payment-authorization.service.ts` (brand and last four in a manager projection) and the native manager pages that would show it.

### 6.3 Web repository

| File | Change |
| --- | --- |
| `apps/admin/src/assistant/ActionPreview.tsx` | Labels for "Payment processing", "Payment failed", "Not collected"; the emphasised card total. Reuses the existing card components. |
| `apps/admin/src/assistant/AssistantChat.tsx` | Tool labels. |
| `apps/admin/src/assistant/links.ts` or the existing link helper | "Open invoice" and "Open collect payments" links. |
| `packages/api/src/assistant.ts` | New status values, if typed there (**Assumed**). |
| `docs/AI_ASSISTANT_ROADMAP.html`, `docs/AI_ASSISTANT_IMPLEMENTATION.md` | New register rows (collection read, collect, expense approval request, schedule read), changelog, QA checklist, `futureBatches`. Orchestrator only. |

Typecheck of the touched files only; no new web tests and no browser automation unless the owner asks.

### 6.4 Migration

**None expected.** The Assistant outcome code is a text column (`src/plugins/assistant/workspace-record.ts:36`, **Verified**), the collection state values are unchanged, and the initiation marker goes in an existing JSON column.

If implementation finds one is needed, its timestamp must be unique across all open branches. The newest on `main` is `1803600000000`, and `1803700000000` is reserved by another branch, so the next free value is `1803800000000` or later.

### 6.5 The one targeted suite

A new script `npm run test:assistant-collection` (final name follows the batch number), on a guarded disposable `vendure_test_*` database, driving the **real** collection service through the controlled Stripe invoice transport that P13-9 extracted (`test/payments-stripe/invoice-transport.ts`) and the saved-card fixtures the native suite uses (`test/market-operations/chargeable-units.ts`; **Assumed** reusable). Run alone, never in parallel with another database suite.

Sections:
1. Read: eligible vendor; each of several blocked reasons in plain words; no key, Stripe reference or card detail in the output.
2. Collect: success; the receipt holds the collection id; the invoice is paid; the card total equals the native quote.
3. One approval, one charge: approve twice; identical request re-prepared; the transport sees exactly one payment request.
4. Stale: change the invoice between preview and approval; nothing is reserved; the transport sees no request.
5. Decline, authentication required, card unavailable, account not ready: each ends failed with its sentence, nothing charged, and after a decline no second card is prepared for that invoice.
6. Pending then settled by the sweep; review stays "needs reconciliation"; the sweep makes no transport call.
7. Dispatch never runs (simulated stop after reservation): the native worker charges at most once, or releases the reservation, and the sweep records whichever happened.
8. Mixed invoice: refused without `coveredOnly`; with it, only the covered amount is charged.
9. Permissions: no billing permission, another market's invoice, another manager approving, a vendor workspace.
10. Collection disabled: the tool is not offered.
11. Expense approval: request issues the invoice and charges nothing; withdraw; stale content refused.
12. Schedule read.

Other checks, one at a time: `npm run build:local`; `npm run test:assistant-register`; `npm run test:assistant-tool-loading` if the tool group grows (request-size budget). Existing Stripe suites are re-run only if the native seam changes their behaviour.

### 6.6 Owner QA checklist (draft)

Run on `vendure_demo_market_ops` in Stripe test mode with the API and worker restarted on the new code, and the Assistant enabled in the worker (the sweep runs there). Never reset or reseed. Do not use Pecan invoice 236. Do not use card 4000 0000 0000 5126 on a booth invoice. No keys in prompts, records or the checkpoint.

**Before starting, pick one vendor and market date to give up for the failure steps.** A decline blocks that invoice from saved-card collection until the vendor owner authorizes a card again (F7), the vendor needs a failing test card saved first, and this database is persistent.

| Step | Do | Expect |
| --- | --- | --- |
| A. Read | As the Boerne manager: "Can I collect from Manna Roots for the next market date?" | Amount, fees, card total and "can be collected", or the plain reason why not. No card details. |
| B. Collect | "Collect it." Type the confirmation and approve. | The card shows vendor, items, invoice balance, fees and the total. After approval: **Payment collected**. Invoice shows paid. Stripe test dashboard shows one payment on the market's account. The vendor gets the receipt email. |
| C. Twice | Click approve twice quickly; then ask again in the same chat. | One payment in Stripe. The second request says it is already collected. |
| D. Changed | Prepare a card, then add a rental to that vendor's date on the native page, then approve. | "The records in this preview changed, so nothing was changed." No payment in Stripe. |
| E. Expired | Prepare a card and wait 16 minutes. | The card reads expired; nothing charged. |
| F. Declined | The chosen vendor with a test card that saves but declines when charged (card number confirmed from Stripe's documentation at batch start, **Assumed** to exist). Collect through the Assistant. | **Payment failed**, "the saved card was declined, nothing was charged". Invoice still outstanding. Asking again for that invoice explains the vendor owner must authorize a card again. |
| G. Authentication | The chosen vendor (another date) with the authentication-required test card used in Phase H. | **Payment failed**, "couldn't be charged without the vendor present". Nothing charged. |
| H. Not eligible | Ask to collect from a vendor with no saved card, and from one whose invoice has out-of-terms items. | No card is prepared. Plain reason. For the second, the Assistant offers to collect the covered part or request approval. |
| I. Approval request | "Ask the vendor to approve the extra tent on invoice N, one time, reason: added on the day." Approve. | The vendor receives the request. Nothing is charged. The vendor owner accepts on the native page and is charged there. |
| J. Withdraw | Request another, then "withdraw that request". | The request is withdrawn; the vendor can no longer accept it. |
| K. Schedule | "Is scheduled collection on, and when is the next run?" | Matches the native Payments settings. |
| L. Permissions | A team member without Manage billing asks to collect. A vendor asks the vendor Assistant to charge or accept. | No tool; the Assistant explains and links to the native page. |
| M. Processing (if it occurs) | If any card reads **Payment processing**, wait a minute and press **Check status**. | It becomes collected or failed. One payment in Stripe. |

## 7. Findings worth the owner's attention

1. **Managers cannot see the vendor's card natively** (F6). The brief for this plan assumed the approval card would show brand and last four; today no manager screen does. Decision 2.
2. **The vendor pays fees on top of the invoice** (F3). The card must lead with the card total, not the invoice total.
3. **A naive tool would charge late.** Wrapping the native command directly would silently hand the charge to the worker (F5). Hence the two-step mode.
4. **A decline locks that invoice out of saved-card collection** until the vendor owner re-authorizes (F7). This matters for QA on the persistent database and for what the card warns.
5. **Saved-card collection is development and test only** (F10). This batch gives the owner the feature to test; it does not make it available in production.
6. **The register has no rows for any collection command** (F1). `test:assistant-register` passes today apart from its seven known mismatches, so it does not appear to check the individual actions inside `marketOperationsCommand` (**Assumed**).

## 8. Owner decisions (answered 2026-12-13)

**Owner 2026-12-13: option A for every decision below.** So: scope is the status read, collect one invoice, outcome follow-up, expense approval request and withdraw, and the schedule read; no card brand or last four for managers; no bulk collection; no extra dollar ceiling, one charge card per request, 10 per manager and 20 per market per hour; anyone with Manage billing and Assistant access may approve; schedule settings are read only; nothing for vendors; Assistant-started charges are marked in the native record; a single charge needs the typed confirmation. The options are kept for the record.

1. **Which parts go in this batch?**
   - **A. Recommended:** status read, collect one invoice, outcome follow-up, expense approval request and withdraw, schedule read (section 2.1).
   - B. Only the status read and collect one invoice; the rest later.
   - C. Everything including bulk and schedule changes.
   - Why A: it covers the everyday case and the approval request, which charges nothing itself, while keeping the two riskiest actions for after the single charge has been proven.

2. **Should the manager see the card brand and last four digits on the approval card?**
   - **A. Recommended: no.** The card says "the card the vendor owner saved and authorized for this market". This matches every native manager screen today.
   - B. Yes, on the approval card only (hidden from the AI model). Managers would see through the Assistant something no native page shows them.
   - C. Yes, and add it to the native manager pages too, so both agree.
   - Why A: it is a privacy choice about vendor data, not a technical limit. If you want managers to see it, C is the consistent way, and it is a small native change that can be done separately.

3. **Bulk collection through the Assistant (up to 25 vendors on one approval)?**
   - **A. Recommended: not in this batch.** The manager uses the native Collect payments page for a whole date; the Assistant can link to it.
   - B. Include it, with every vendor and amount listed on the card and a typed confirmation.
   - C. Include it with a lower cap, for example 10 vendors.
   - Why A: the Assistant's own risk rules say money actions of this class are never batched. Bulk also charges in the background rather than at once, which is harder to follow in a chat.

4. **Limits on Assistant-started charges.**
   - **A. Recommended:** no extra dollar ceiling (each vendor's accepted maximum already applies), one charge card per request, at most 10 per manager and 20 per market per hour.
   - B. A adds a dollar ceiling per charge, for example $500; above it the Assistant sends the manager to the invoice page.
   - C. A adds a daily total per market.
   - Why A: a second dollar limit would make the Assistant refuse charges the invoice page allows, for no added protection of the vendor.

5. **Who may approve a charge card?**
   - **A. Recommended:** anyone with Manage billing and Assistant access, the same people who can press Collect payment on the invoice page.
   - B. The market owner only.
   - Why A: it matches native authority. Choose B if you want the Assistant to be stricter than the page while this is new.

6. **Scheduled collection settings through the Assistant?**
   - **A. Recommended: read only.** The Assistant reports the schedule and results; turning it on or changing it stays on the native page.
   - B. Allow changes with a typed confirmation.
   - Why A: saving a schedule arms charges that run later with nobody watching, which goes against the rule that the Assistant never schedules money actions on its own.

7. **Anything for vendors?**
   - **A. Recommended: nothing in this batch.** The vendor Assistant keeps pointing to the native Booths page for card setup, approvals and payment.
   - B. Add a read of the vendor's own pending approval requests, with a link to the native page to accept or decline.
   - Never offered under any option: accepting a request or managing the saved card through the Assistant (section 2.3).

8. **Mark Assistant-started charges in the native record?**
   - **A. Recommended: yes.** A small marker on the collection ("started from the Assistant", with the action id), so invoice history and support can tell.
   - B. No marker; the Assistant's own audit record is the only trace.

9. **Typed confirmation for a single charge?**
   - **A. Recommended: yes** (type `Charge invoice 123`), as refunds require.
   - B. One click, as recording an offline payment does.
   - Why A: this takes money from another business's card, and a decline stops that invoice from being charged to the saved card until the vendor re-authorizes.

## 9. Implementation status (2026-12-13)

Built and wired in both repositories (API branch `claude/nervous-lewin-7bf768`, web branch `claude/assistant-saved-card-plan`). Owner sandbox QA passed on 2026-12-13. The record of what changed, the checks and the owner QA table are in [AI_ASSISTANT_IMPLEMENTATION.md](AI_ASSISTANT_IMPLEMENTATION.md), "Seventeenth batch: saved-card collection tools".

- **Native seam:** `reserveAutomaticOnly` and `dispatchReservedAutomatic` in `src/plugins/payments/invoice.service.ts`, sharing the gates and input checks of `collectAutomatic`; pass-through in `src/plugins/market-operations/service.ts`. No charging logic was added.
- **Marker:** `initiation: 'ASSISTANT'` and the action id on the collection's stored authority. No migration.
- **Tools:** `src/plugins/assistant/domains/manager-collections.ts`, registered in `domains/index.ts` and the `invoices` group of `tool-groups.ts`; one exact contract shape allowed in `registry.ts`.
- **Two-step mode:** `tool-executor.ts` and `runtime.ts`. New action status `collection_pending`; outcome codes `COLLECTION_RESERVED`, `COLLECTION_PENDING`, `COLLECTION_NEEDS_REVIEW`, `COLLECTION_FAILED`.
- **Web:** card states in `ActionPreview.tsx`, tool labels in `AssistantChat.tsx`.
- **Checks:** `build:local` passed; `test:assistant-collection` 33 passed; `test:assistant-p13-9` 16 passed; `test:assistant-tool-loading` passed.

Differences from sections 3 and 4:
- `market.collection.read` needs Manage billing, not Read billing, because the native preview does.
- The expense approval tools are offered only where saved-card collection is available.
- The vendor's payment setup word uses the native page's seven labels and is left out when the member lacks Read applications.
- A continued approval card lists the changed terms from the native preview; when that list cannot be exact the tool refuses and points to the native page.
- `market.paymentAutomation.read` is offered with Read billing; its market-wide answer also needs Read applications.
