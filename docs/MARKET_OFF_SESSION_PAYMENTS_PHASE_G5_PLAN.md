# Market off-session payments: Phase G.5 plan (Approved)

Status: **Approved by the user, 2026-12-09**, with the answers in §5 and two corrections (bulk collection in §3.8, recovery safeguards in §3.3).
Scope: simplified approvals for expenses that fall outside a per-unit (v5) vendor's accepted terms under Automatic payments. Phase H (retry and continuation) and production release are out of scope.

## 1. Rules already decided (user, 2026-12-08; `docs/platform/decisions.md`)

These override handoff §8 where they differ.

- Under Automatic payments, an expense outside the vendor's accepted terms is **issued** as an invoice, and that invoice is the **approval request**. Within the terms, Collect payment issues and charges in one step (G.4).
- **When the vendor accepts a manager-requested one-time or continued approval, the saved card is charged immediately.** No card re-entry is needed.
  - Accepting a market-wide automatic pricing-update proposal charges nothing.
  - If the manager chose **Wait** (decision C), acceptance charges the whole outstanding amount, for example $50 covered + $65 approved = $115.
  - If the covered part was already collected, acceptance charges only the approved part.
- One scheduled run per occurrence (D). Paid removals never refund automatically (B). Invoices belong to a vendor and occurrence, never to a booth.
- From handoff §8, unchanged:
  - no quantity or occurrence scopes, and no new aggregate caps;
  - the vendor can decline without losing participation;
  - several requests per date are allowed;
  - no arbitrary expiry;
  - a materially changed expense needs a new approval;
  - Manual invoicing is unaffected;
  - legacy v1-v4 records stay protected.

**Rules this plan changes.** The roadmap lines "Nothing initiates a payment except a manager action or an armed scheduled run" and "No automatic payment on acceptance, approval…" become "…except a manager action, an armed scheduled run, or the vendor's acceptance of a manager-requested approval". The roadmap is updated once the plan is approved.

## 2. What exists today (verified in code, 2026-12-09)

- **Legacy approvals cannot be reused.** The legacy approval flow (`market_additional_charge`, `PREVIEW/SEND/WITHDRAW_ADDITIONAL_CHARGE`) rejects per-unit terms at every entry point (API `additional-charge-pricing.ts:95`, `:198`; `service.ts:519`).
  - Its consent copy says "Approval does not collect payment", which contradicts the approved rule.
  - G.4 cutover treats any `additionalChargeId` invoice, legacy charge row or `additional-charge:` adjustment as needing review (`chargeable-units.ts:330-336`), and per-unit collection skips those invoices (`invoice.service.ts:234`).
  - Any reuse of the legacy table, invoice column or adjustment key would block collection.
- **G.4 detects uncovered items but cannot approve them.**
  - Coverage is computed by `rateCheck` (`agreements.model.ts:680-688`): `WITHIN_TERMS`, `TYPE_NOT_COVERED`, `ABOVE_MAXIMUM`, `TYPE_UNKNOWN`, `PRICE_UNKNOWN` or `CURRENCY_MISMATCH`.
  - On a draft, the manager collects the covered part or waits (C).
  - An issued invoice with uncovered lines, or with a positive adjustment, is permanently `AUTOMATIC_ISSUED_INVOICE_OUTSIDE_TERMS` (`invoice.service.ts:399-401`), so the vendor pays it manually.
  - The "awaiting approval" amount mixes approvable items (`TYPE_NOT_COVERED`, `ABOVE_MAXIMUM`) with items that need correction (unknown type or price, currency mismatch).
- **No custom expenses.** Chargeable units are `BOOTH` or `RENTAL` only (migration `1802900000000`, CHECK at line 29), so there is no per-unit custom expense.
- **No per-vendor maximum exists in v5.**
  - The maximum for a type is derived: `max(catalog price, accepted or offered baseline) − discount`, plus booth flexibility. A rental's maximum is its rate (`agreements.model.ts:510-544`).
  - Per-unit proposals accept only discounts and a reason (`agreement.service.ts:869-920`), and always cover every active type.
- **Reusable as-is:**
  - G.4's shared admission: market lock, review under the lock, reservation before Stripe, preview fingerprint, idempotency.
  - Owner checks with a recent sign-in (`booth-payment-authorization.service.ts:28`, `:77-80`).
  - The terms comparison (`termsDiff`) and `FinancialTermsProposalDialog`.
  - The notification and inbox registries.

## 3. Proposed design

### 3.1 Approval request record (new, API)

New append-only table `market_expense_approval`, one row per request. Fields:

- market, vendor, occurrence, and `invoiceId`: the issued invoice it approves;
- `kind`: `ONE_TIME` or `CONTINUED`;
- the manager's reason (5 characters minimum, as legacy);
- a frozen itemized snapshot: for each line, its unit id, type, rate, current maximum and coverage status; the covered amount included because of Wait; the fee quote and the gross amount;
- `contentHash`, and a new disclosure version `market-expense-approval/v1`;
- `status`: `PENDING`, `ACCEPTED`, `DECLINED`, `WITHDRAWN` or `INVALIDATED`;
- decision evidence: owner user, decision time, card authorization id and version used;
- for `CONTINUED`, the agreement proposal it carries.

An immutability trigger, like the legacy one, allows only `PENDING` to move to another status.

Constraints:
- At most one `PENDING` request per invoice. A date can have several requests: one per issued invoice.
- No expiry. The table is separate from the legacy one, so G.4 cutover checks are unaffected.

### 3.2 Requesting (manager)

A new action, `REQUEST_EXPENSE_APPROVAL` (needs `manageBilling`), starts from the "Awaiting approval" part of a draft: in the invoice dialog and in the collection review.

1. Under the market lock, the server derives the expenses itself. The manager supplies only the reason; there are no expense or rental dropdowns.
2. It moves the approvable uncovered lines onto a newly issued invoice and claims their units. If the manager chose Wait, the covered lines go on the same invoice. Covered lines that were already collected are left out.
3. It writes the `PENDING` request.

This is the same split G.4 already performs for "collect covered now" (`service.ts:3850-3863`).

The invoice is marked as an approval-request invoice through the request row. That keeps it distinct from a plain manual Issue, which under the 2026-12-09 decision means the vendor pays manually.

Lines that need correction (unknown type or price, currency mismatch) are never requestable. The UI shows them as **Needs correction**, separate from **Awaiting approval**.

### 3.3 Accepting, which charges the card (vendor)

The vendor sees the itemized table (amounts, fee, total to be charged) with the new disclosure text and accepts with their saved card. Acceptance requires the owner and a recent sign-in, the same as legacy approvals. In one command:

1. Under the market lock: re-check the request's `contentHash` and the invoice evidence, then record `ACCEPTED` with the decision evidence.
2. Admit the invoice through G.4's shared collection path, treating the request's lines as covered. The idempotency key is `expense-approval:<id>`, and the reservation is written before any provider call.
3. Dispatch the charge.

If the charge fails or needs authentication, the approval stays `ACCEPTED` and the invoice stays open with the existing failed or authentication-required states.

The manager's Collect payment stays subject to G.4's reservation and payment-recovery safeguards. It never starts a new payment attempt while the original attempt is unresolved, uncertain or waiting for authentication. Only after the original attempt is resolved as definitively failed can the manager start a new collection; accepted lines count as covered for that invoice. G.5 adds no retry cadence or continuation; that is Phase H.

### 3.4 Declining and withdrawing

- **Decline:** `DECLINED`, with the deciding owner and time. Participation is unchanged.
  - The issued invoice stays open, and the vendor can pay it in the invoice like a manually issued invoice. The manager can cancel it.
  - The invoice shows **Declined by vendor** with the date, wherever the manager sees it (invoice dialog, collection review, invoice lists), so the manager knows the vendor saw the request and declined it.
- **Withdraw:** the manager withdraws a pending request (`WITHDRAWN`) and can then cancel the invoice with the existing Cancel action. The units return to unbilled through existing claim deactivation.

### 3.5 Material change

The request is anchored to the issued invoice's frozen lines and active unit claims, not to draft unit ids. G.4 re-creates draft units whenever their price or terms hash changes, so those ids are not stable.

A pending request becomes `INVALIDATED` when any of these happens:
- the invoice changes (adjustment, void, cancel or revision bump);
- any of its claims is deactivated (unit released, booth removed);
- the snapshot hash no longer matches at acceptance.

An accepted approval covers exactly the frozen total it showed. A later positive adjustment on that invoice falls outside the terms again and needs a new request.

### 3.6 Continued (permanent) approval

The manager chooses **Continue for future dates** for `TYPE_NOT_COVERED` or `ABOVE_MAXIMUM` lines. The request then carries a per-unit terms proposal for that vendor, built by the existing `proposePerUnit` from the current catalog with the vendor's current discounts. The existing comparison is shown.

Accepting does two things in one decision: it accepts the new terms, and it charges this invoice as in §3.3. Future dates are then covered, with no new quantity or date scope.

This follows from the fact that v5 maximums come from the catalog price. See open question 1.

### 3.7 Custom expenses

1. A new unit kind, `CUSTOM`. The migration widens the CHECK and adds `description`, `amountMinor`, `createdBy` and `reason`.
2. Custom units are claimable through `market_invoice_unit`, so G.4's duplicate-claim guard covers them.
3. Under Automatic payments a custom unit is always outside the terms, so it can only be charged through a one-time approval.
4. The manager adds one from the vendor's occurrence in the assignment workspace, with **Add custom expense** (description, amount, reason). This creates the persisted unit, which then appears on the draft.
5. Manual invoicing is unchanged.

### 3.8 Scheduled and bulk collection

- **Ordinary mixed drafts keep G.4 behavior.** Bulk collection can collect the covered part of a mixed draft when the manager selects it. Only the scheduled run skips a mixed vendor entirely.
- **Approval-request invoices follow G.5 rules on every path:**
  - `PENDING`, `DECLINED`, `WITHDRAWN` or `INVALIDATED`: never charged to the card by individual, bulk or scheduled collection.
  - `ACCEPTED`: charged at acceptance. Afterwards only the manager's individual or bulk Collect payment can charge it, under the §3.3 safeguards. The scheduled run never picks it up (decision D).

### 3.9 Notifications

- New events: `market.expense.approval.requested`, `.accepted`, `.declined`, `.withdrawn` and `.invalidated`.
- Each has an email template and an inbox entry, registered the way G.4's invoice events are (`communications/intent.service.ts`, `platform-notifications/inbox-registry.ts`).
- The acceptance receipt uses the existing receipt path.

### 3.10 Legacy v1-v4 vendors

They keep the existing additional-charge flow unchanged (open question 4).

## 4. Delivery plan

| Step | Owner | Writes |
| --- | --- | --- |
| G.5a backend | Claude general-purpose (Opus, high) | API: new migration (approval table, `CUSTOM` unit kind); new `expense-approval.service.ts`; edits to `market-operations/service.ts` (actions), `chargeable-units.ts` (custom units, accepted-coverage override), `payments/invoice.service.ts` (admission for request invoices), action schema, communications events and templates, `test/market-operations/expense-approvals.ts` plus its npm script |
| G.5b frontend | frontend-developer (Opus, medium) | Web: `InvoiceDialog.tsx`, `AutomaticCollection.tsx` (Request approval, Needs correction split), `Assignments.tsx` (Add custom expense), vendor request card and dialog on the booths and occurrence pages (reusing the `VendorAdditionalCharges` dialog pattern and existing primitives), `packages/api` types |
| G.5c checks | test-runner (Opus, medium) | None. `build:local`, then the new expense-approvals suite on its own, then `test:g4-corrections` and `test:chargeable-units` one at a time |
| Report | Orchestrator | `docs/MARKET_OFF_SESSION_PAYMENTS_PHASE_G5.md` with a Stripe TEST walkthrough on Boerne |

The migration is applied to `vendure_demo_market_ops` only with the user's OK, with no reset or reseed.

**G.5 is done when:**
- A manager can request a one-time or continued approval from the expense with only a reason.
- The vendor sees an itemized table and can accept, which charges once, or decline.
- Duplicate charges are impossible across acceptance, Collect payment, bulk and scheduled runs.
- Changed evidence invalidates a pending request.
- Custom expenses are persisted and claimable.
- Legacy flows are unchanged.
- The focused tests pass, and the user's manual walkthrough passes.

## 5. Answers (user, 2026-12-09)

1. Continued approval sends updated per-unit terms built from the current catalog. No per-vendor maximum.
2. On decline the invoice stays open and shows that the vendor declined it (§3.4).
3. A pending request is kept as long as its invoice is unchanged; card replacement or an accepted pricing update does not invalidate it.
4. Legacy v1-v4 vendors keep the existing additional-charge flow. The manager can send them new proposals by hand if needed.
5. Consent wording approved: "Accepting authorizes {market} to charge {total} to your saved card now for the expenses listed."

## Original open questions

1. **Permanent change.**
   - (a) A continued approval sends this vendor a per-unit terms proposal built from the current catalog. That catalog already includes the new type or the higher price. **Recommended:** no schema change, and it reuses the existing comparison and acceptance.
   - (b) Add a per-vendor, per-type maximum override to v5 terms. This means new terms fields and new consent copy.
2. **Decline.** What happens to the issued request invoice?
   - (a) It stays issued and the vendor can pay it in the invoice, like a manual issue; the manager can cancel it. **Recommended.**
   - (b) It is cancelled automatically and its items return to the draft as uncovered.
3. **Card or terms change while a request is pending.**
   - **Recommended:** the request survives a card replacement or an accepted pricing update, as long as the invoice evidence is unchanged. Acceptance uses the card that is valid at that moment.
   - Alternative: invalidate on either change, as legacy approvals do.
4. **Legacy v1-v4 vendors.** Keep the old additional-charge approval flow unchanged (**recommended**), or move them to the new flow?
5. **Consent copy.** Approve wording for `market-expense-approval/v1` along these lines: "Accepting authorizes {market} to charge {total} to your saved card now for the expenses listed." The final text is drafted in G.5a for your review.
