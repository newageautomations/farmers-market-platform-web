# AI Assistant P13-9: refunds against Stripe test mode (plan)

Status: **Approved and implemented 2026-12-12 (owner answered all four decisions, section 6); owner sandbox QA passed the same day (B found a native gap, logged in the API backlog). QA steps: [AI_ASSISTANT_IMPLEMENTATION.md](AI_ASSISTANT_IMPLEMENTATION.md#fourteenth-batch-p13-9-refunds-against-stripe-test-mode).** This plan replaces section 6 of [AI_ASSISTANT_P13_NEXT_PLAN.md](AI_ASSISTANT_P13_NEXT_PLAN.md). That section was written before the Stripe Express migration and the saved-card collection work were merged. It covered only vendor order refunds. Decision D39 requires vendor order refunds to work with Stripe test mode.

Branch `ai-assistant/p13-9` from `origin/main` in both repositories (API `1b3825f`, web `2fc2f8a`). Facts were read in code on 2026-12-12. Paths without a prefix are in the API repository. **Verified** means confirmed in code. **Assumed** means it was not.

## 1. What changed since section 6

- **All connected accounts are Stripe Express** (`docs/STRIPE_EXPRESS_MIGRATION.md`). Both refund paths still work with them. **Verified**:
  - **Original account:** refunds resolve the original account row, its generation and the client ID. Express onboarding still stores the client ID (`onboarding.service.ts:98-100`).
  - **Readiness:** refunds skip the current-readiness check (`stripe-transport.ts:81-82`).
  - **API version:** refunds use `2026-09-30.endive` (`contracts.ts:11`, `stripe-transport.ts:144`).
- **Managers collect booth and rental fees from saved vendor cards** (individual, bulk and scheduled collection, and G.5 approval charges). These payments are recorded as ordinary STRIPE `MarketPayment` rows (`invoice.service.ts:1828-1856`). They refund through the same invoice path as card payments made on the invoice page. **Verified**, and a native suite already proves it (`test/payments-stripe/chargeable-units.ts:1060-1118`).
- **The Assistant already has a manager refund tool for booth invoices**, `market.invoice.refund` (R4, `src/plugins/assistant/domains/manager-invoices.ts:171-209`), for both Stripe and offline payments. Section 6 did not mention it.
  - Its register row says "owner-verified", but owner QA covered only a **cash** refund (`AI_ASSISTANT_IMPLEMENTATION.md:2741`).
  - Its Assistant test fakes the Stripe refund at service hooks (`test/assistant/p08.ts:513-531`).

## 2. Findings that shape the batch

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | **A refund that settles later looks like a failure.** Both refund tools mark the action `REFUND_NEEDS_REVIEW` whenever the provider is not done at once, for example when the customer refund or the application-fee leg is still pending. The card then shows "uncertain". Nothing updates the action when the worker later completes the refund. Queued jobs have such a sweep (`recoverQueuedJobs`, every minute); refunds do not. On Express accounts in the sandbox, a pending refund may be the normal outcome (**Assumed**). | `tool-executor.ts:402-425`; `runtime.ts:746, 825`; `assistant.plugin.ts:247-252` |
| F2 | **Vendor order refunds have no retry in the Assistant.** Native `retryOwnOriginalUnitRefund(id)` maps to `RefundCoordinator.resume`. It requires the same actor and channel as the original request. The registry exempts only `requestOwnOriginalUnitRefund`. | `financial.api.ts:122`; `refund-coordinator.ts:147-151`; `registry.ts:29, 54-55` |
| F2a | **The worker already retries what a manual retry would.** For Stripe orders, `resume` calls `refunds.service.ts` `execute`. That re-reconciles and replays the stored provider request under its original key, and returns refunds in `RECONCILIATION_REQUIRED` unchanged. The worker's `recover` runs the same `execute` as the original actor for every refund that is neither final nor in review. A manual retry therefore only runs recovery sooner. | `refunds.service.ts:271-290, 393-453` |
| F3 | **The order refund read leaves out what a retry needs.** It returns `id`, `state`, `customerState` and `amount`. It omits `reconciliationCode`, `applicationFeeState`, `providerReview` and `createdAt`, all of which the coordinator returns. | `refunds.ts:28-30`; `refund-coordinator.ts:118-127` |
| F4 | **The vendor refund preview amount matches the reserved amount.** Both use gross minus discount plus item tax, plus shipping when the policy allows it, plus the original fee shares. **Verified** by reading the formulas. A real-coordinator suite will confirm it with data. | `refund-coordinator.ts:142-145, 76-78`; `money-allocator.ts:46-49` |
| F5 | **Only some orders can be refunded.** The Assistant can refund only schema-v2 orders (Stripe direct charge) bought under a refund-enabled policy. The policy is copied onto each order when it is bought. The Stripe demo environment sets the refund-enabled policy. Whether `vendure_demo_market_ops` already holds qualifying orders is unchecked, so owner QA uses a fresh sandbox order. | `refund-coordinator.ts:37, 109`; `scripts/market-operations-demo/environment.ts:122, 170-171` |
| F6 | **An invoice refund in REVIEW blocks the invoice for good.** REVIEW is set in two cases:<br>- Stripe reports the refund `failed` or `canceled` (`INVOICE_REFUND_FAILED_REVIEW`).<br>- Platform and Stripe records disagree: a mismatch, an expired replay window, or a changed identity.<br>REVIEW is final in code:<br>- The worker re-attempts only PENDING and CUSTOMER_RETURNED.<br>- Any refund that is not COMPLETED blocks further refunds, adjustments and cancellation on the invoice.<br>- No manager, SuperAdmin or Assistant command resolves it.<br>- The `state` column's CHECK constraint allows only PENDING, CUSTOMER_RETURNED, COMPLETED and REVIEW, so a new state needs a migration. | `invoice.service.ts:2132-2133, 2186-2199`; `market-operations/api.ts:105-124`; migration `1797200000000` line 8 |
| F7 | **No Assistant suite drives a real refund through a controlled Stripe transport.** The transports exist but are local to their files: `CheckoutTransport` (`phase-e.ts:70`) and `InvoiceTransport` (`invoice-lifecycle.ts:61`, copied in `phase-g.ts:56`). The injection point is `PaymentsOptions.testTransport` (`payments.plugin.ts:87-91`). | As cited |
| F8 | **The Assistant has no collection tools** (grep of the plugin for COLLECT, AUTOMATIC and EXPENSE_APPROVAL finds nothing). Native collection calls Stripe synchronously. | `market-operations/service.ts:1032-1039` |

## 3. Work

### A. Vendor order refunds (D39 core)

1. **Read tool** `vendor.order.refundsRead`: add `reconciliationCode` as plain words, `applicationFeeState`, `providerReview` and `createdAt`. The read then shows "pending, the system keeps trying" apart from "needs review".
2. **"Check now" tool `vendor.order.refundRetry`** (owner decision 2). The owner will decide after QA whether it is redundant with automatic recovery (F2a).
   - It is R3 with no typed confirmation, because it cannot move more money than the original refund.
   - Input: the refund id from the read tool.
   - The plan step denies unless all of these hold:
     - the refund belongs to this vendor
     - it is awaiting recovery (not complete and not needing review)
     - the signed-in user requested it
   - It calls `RefundCoordinator.resume`, which also refuses anyone except the original actor and channel.
   - The read gains a server-computed `checkable` flag. That needs the refund's actor in the native read projection, which adds `refund-coordinator.ts` to step 1's files.
   - The registry exemption gains `retryOwnOriginalUnitRefund` (`registry.ts:54-55`).
3. **No change to the refund tool itself.** It stays one original paid unit per action.

### B. Market invoice refunds (Stripe qualification)

1. **No new tool.** `market.invoice.refund` is qualified against the controlled Stripe transport for three kinds of payment:
   - a card payment made on the invoice page
   - a payment collected automatically from a saved card (off-session)
   - an offline payment, as a regression check
2. **Owner QA adds a Stripe refund** (section 5). The register row's QA note says the earlier pass was cash only.

### C. Refunds that settle later (shared by A and B)

1. **The native record decides the outcome, not the finish call.** `executeRefund` catches every error from the finish step today. A timeout that the worker later completes would therefore stay "uncertain" forever.
   - When the finish call returns or throws, the executor re-reads the native refund record.
   - If that record is accepted but not final, the action records the new code `REFUND_PENDING`.
   - Only a native record that is in review, or that has failed for good, gives `REFUND_NEEDS_REVIEW`.
   - The card shows "Refund pending" with the amount, not an error.
   - The `status` column keeps its existing values; only `outcomeCode` gains a value.
2. **Settling sweep.** The existing every-minute Assistant sweep also settles `REFUND_PENDING`, `REFUND_RESERVED` and `REFUND_NEEDS_REVIEW` actions whose native record has since changed. It reads the native refund record only and never calls Stripe:
   - native complete: the action becomes `SUCCEEDED`
   - native in review or failed: the action becomes `REFUND_NEEDS_REVIEW`
   - still pending: the action is left unchanged
3. **No migration.** `outcomeCode` is a `varchar` column (`workspace-record.ts:36`), so the new code needs no schema change. **Verified.**
4. **Approving again still never re-runs a refund** (`runtime.ts:746`).

### D. "Refund removed items" for managers (owner decision 4)

1. `market.invoice.refund` gains an optional boolean `resolveOvercharge`. Native `REFUND_PAYMENT` already supports it (`market-operations/service.ts:2264-2271, 2305-2343`):
   - It allows a refund only up to the invoice's overcharged amount.
   - It lowers the invoice total, so the invoice stays settled instead of reopening as owed.
   - For Stripe payments, the total is lowered only once the refund completes (`invoice.service.ts:2153-2166`).
2. `market.invoice.read` shows the overcharged amount. It already exists in the manager list read (`service.ts:529, 858`); whether the detail record carries it is **Assumed** and checked at implementation.
3. **Preview.** The card says "Refund removed items" and shows the overcharged amount and the invoice total after the refund. Whether `PREVIEW_INVOICE_REFUND` honors the flag is **Assumed**; if it does not, the tool computes the preview from the overcharge read.

### E. Vendor booth invoice read (owner decision 4)

1. **New R0 tool `vendor.boothInvoices.read`.** It reads the vendor's own booth invoices through the native vendor invoice reads (`invoice.service.ts:945-962`, `invoiceFinancialHistory`). For each invoice it shows:
   - status
   - total, paid and balance
   - payments: method, amount, date
   - refunds: amount, date and a plain-words state ("completed", "in progress", "under review by the market")
2. **It shows pending refunds too.** The vendor invoice page lists only completed ones (`web:BoothInvoicePayment.tsx:124-131`). This is a deliberate difference, noted on the register row.
3. **Fields left out:**
   - manager and actor ids
   - provider references
   - card details
   - private notes

   Whether to show the manager's refund reason follows whatever the native vendor page shows; this is checked at implementation. The native vendor read may return more than the page shows, so the tool projects only the fields above.
4. **Register row.** Covered by `vendor-apps.booth-invoice-pay` (today "mapped", a human handoff) or a new read row, whichever the register structure needs.

### F. Out of this batch

- Assistant tools that collect payment from saved cards (F8). Owner decision 1: **deferred, marked for later.** It is recorded as a future batch in the roadmap.
- Invoice refunds stuck in REVIEW (F6). Owner decision 3: **deferred to a later step.** It is a native payments issue, not only an Assistant one, so it is logged in the shared backlog (API `docs/platform/backlog.md`). In P13-9 the Assistant only reports such a refund as under review.
  - The invoice stays frozen until the issue is fixed, so QA must not use Stripe's refund-failure test card on booth invoices.

## 4. Delegation, files and checks

| Step | Agent | Files (sole writer) |
| --- | --- | --- |
| 1 | `general-purpose`, opus, high (payment code) | API: `src/plugins/assistant/domains/refunds.ts`, `domains/manager-invoices.ts` (finish result, `resolveOvercharge`, overcharge read), a vendor booth invoice domain file (new, or `domains/market-day.ts` if that fits better), `domains/index.ts` and tool groups for the new tools, `src/plugins/marketplace-commerce/financial/refund-coordinator.ts` (read projection: refund actor), `tool-executor.ts`, `runtime.ts` (status mapping), `registry.ts`, `assistant.plugin.ts` only if the sweep needs it; new shared test transports `test/payments-stripe/checkout-transport.ts` and `invoice-transport.ts`, with `phase-e.ts` and `invoice-lifecycle.ts` changed only to import them; new `test/assistant/p13-9.ts` and its `package.json` script |
| 2 | `frontend-developer`, opus, medium | Web: approval card wording for "Refund pending", the "check now" card and "Refund removed items", reusing existing card components; generated operations if the schema changes |
| 3 | Orchestrator | `AI_ASSISTANT_IMPLEMENTATION.md`, `AI_ASSISTANT_ROADMAP.html` (rows, changelog), API `docs/platform/contracts.md` if the GraphQL surface changes |

New suite `npm run test:assistant-p13-9` on a guarded disposable database:
- **Vendor:**
  - success
  - decline
  - timeout, then worker recovery, then the sweep settles the card
  - pending, then the sweep settles it
  - replay of an approved action
  - a second refund blocked while one is pending
  - a foreign order
  - "check now" by the original actor on a pending refund
  - "check now" refused for another team member, a completed refund and a refund needing review
- **Invoice:**
  - refund of a card payment made on the invoice page
  - refund of a saved-card off-session payment
  - fee leg pending, then the sweep settles it
  - offline refund unchanged
  - a REVIEW refund stays "uncertain"
  - "refund removed items": refused when the invoice is not overcharged or the amount is too large; on success the invoice stays settled, with the total lowered only once a Stripe refund completes
- **Vendor booth invoice read:**
  - own invoices only (another vendor and another market are refused)
  - pending refunds shown
  - no actor ids, provider references or private notes

Checks, run one at a time and never in parallel:
1. `npm run build:local`
2. `npm run test:assistant-register`
3. `npm run test:assistant-p13-9`
4. Scoped `tsc` on the two extracted transports' test configurations
5. Web `tsc` for the touched code

The existing Stripe suites are not re-run unless the extraction changes their behavior.

## 5. Owner QA (Stripe sandbox, `vendure_demo_market_ops`)

The owner runs every sandbox payment and refund. No keys appear in prompts, records or the checkpoint. Do not change Pecan invoice 236. Create no new Stripe accounts or markets. Never reset or reseed the database.

- **A. Vendor order refund:**
  1. As a customer, buy a fresh storefront order from a Stripe-connected vendor with a sandbox test card.
  2. As that vendor, ask the Assistant to refund one unit and approve with the order number.
  3. Check the card (completed, or pending and then completed within about a minute), the native order page, and the Stripe dashboard: the connected-account refund and the separate platform application-fee refund.
  4. **"Check now" (decision 2). This is where you will see it.**
     - If the card from step 3 shows "Refund pending", ask the Assistant to check that refund now and approve the "Check refund now" card.
     - Note whether it finished the refund sooner than simply waiting about a minute for the card to update on its own.
     - If the refund completed at once, there is nothing to check. Ask "check on refund N now" anyway: the Assistant should say it is already complete.
     - **Your call:** if refunds settle on their own within a minute or two, the tool is redundant and can be removed.
- **B. Forced failure:**
  1. Repeat A with a sandbox card that makes the refund fail. The exact test card is confirmed from Stripe's documentation at batch start (**Assumed** to exist).
  2. **Expected outcome, checked at batch start.** Stripe's failure card may first report the refund as succeeded and fail it later.
     - If it fails at once: the card must end as needing review.
     - If it fails later: the outcome depends on whether native recovery notices a refund that fails after it succeeded. The worker skips refunds it has already settled (`refunds.service.ts:426`); whether its provider reconciliation catches the failure is unchecked.
     - If native recovery does not notice it, that is a native gap. It is reported to the owner and not fixed in P13-9, and step B records what the card showed.
- **C. Booth invoice, card payment:** a manager asks the Assistant to refund part of a booth invoice the vendor paid by card. Check the card, the invoice history and the Stripe dashboard. The invoice reopens the refunded amount as owed.
- **D. Booth invoice, saved card:** as C, on an invoice paid by automatic saved-card collection. Re-collection stays blocked as already collected, matching native behavior.
- **E. Refund removed items:**
  1. As a manager, remove a booth or rental item from a vendor's occurrence after its invoice was paid by card, so the invoice reads as overcharged.
  2. Ask the Assistant to refund the removed items and approve.
  3. The invoice total drops by the refund once Stripe completes it, and the invoice stays Paid rather than reopening.
- **F. Vendor booth invoice read:** as the vendor from C or D, ask the Assistant about your booth invoices and refunds. It shows the refund (including one still in progress) without manager names or provider references.
- **G. Permissions:**
  - A restricted staff member sees no refund or "check now" tool.
  - A vendor cannot refund another vendor's order.
  - A manager cannot refund another market's invoice.

## 6. Owner decisions needed

1. **Assistant collection from saved cards (F8).** Owner 2026-12-12: deferred, marked for later.
2. **Vendor refund retry (F2a).** Owner 2026-12-12: implement the "check now" tool (A2). The owner judges whether it is redundant during QA step A4.
3. **Invoice refunds in REVIEW (F6).** Owner 2026-12-12: deferred to a later step and logged in the shared backlog, so it can be fixed outside the Assistant as well.
   - Options explained to the owner:
     - **A.** Leave it.
     - **B. Recommended.** A manager can close a refund that Stripe confirmed failed or canceled. This needs a new Failed state and a migration.
     - **C.** B plus a SuperAdmin resolution path for record mismatches.
4. **`resolveOvercharge` and a vendor booth refund-status read.** Owner 2026-12-12: implement both (sections D and E).
