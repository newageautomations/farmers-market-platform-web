# Phase G.4 design: per-unit accounting and saved-card collection

**Status: Approved in principle by the user on 2026-12-08, including the scope change to vendor-owned invoices (see "User answers" below). Sections 1-5 were written before that change; where they say "per-unit vendors only", the scope change below takes precedence, and the backend job folds it in. Nothing here is implemented.** Backend paths are relative to `../farmers-market-platform`.

## Occurrence, not calendar date

Every rule and key in this design is per **market occurrence** (`occurrenceId`), never per calendar day. Two occurrences on the same day, for example Boerne occurrences 171 and 167 on Dec 26, are fully independent. They have separate units, invoices, drafts, claims, collections and scheduled runs. Wherever plain text says "date", it means occurrence.

## Goal

Vendors on the market-wide per-unit terms (`market-financial-terms-v5`) can be charged on their saved card for every legitimate booth and rental they are given, including second booths, extra tables and later additions. Nothing is ever charged twice, and no charge is made without a manager action or the scheduled run.

## Product rules this design implements (user decisions, 2026-12-08)

- **Issuing and collecting are separate.**
  - Manual invoicing: invoices are issued and the vendor pays inside the invoice. The manager has no Collect payment action.
  - Automatic payments, within the vendor's accepted terms: the manager's Collect payment (or the scheduled run) issues and charges in one step.
  - Automatic payments, outside the terms: the invoice needs a one-time or continued approval; acceptance charges at once. That approval flow is **G.5**.
- **A:** at most one unissued invoice per vendor per market occurrence. Anything added after an invoice is issued or paid starts a new one.
- **B:** removing a paid item never refunds automatically. The manager sees the overpayment and uses the existing Refund or Adjust actions.
- **C:** with covered and uncovered items on one invoice, the manager chooses to collect the covered part now or wait.
- **D:** one scheduled run per market occurrence. Later additions are collected by the manager.
- From the handoff, unchanged:
  - no quantity or aggregate caps
  - per-booth flexibility; rental ceilings are the exact accepted rates
  - discounts apply once
  - no fee policy change
  - legacy v1-v4 terms and their one-payment allowances keep their current behavior
  - no automatic payment from assignment, acceptance, catalog saves or fixtures

## What the code does today (Verified 2026-12-08 unless marked)

- **Per-unit collection is blocked** in `BoothPaymentAuthorizationService.eligibility` (`booth-payment-authorization.service.ts:1150-1165`). Individual, bulk and scheduled collection all reach it through `invoice.service.ts` `automaticPlan`.
- **Collection already issues and charges in one step:**
  - `reserveAutomatic` can issue a DRAFT and move it DRAFT → OPEN → PAID. An already issued invoice goes OPEN → PAID.
  - Lines freeze at issue (`invoice.service.ts:190-213,330-348`, Codex).
  - This matches the user's model.
- **Drafts are per booth assignment.**
  - `rebuildInvoice` upserts one DRAFT per assignment (`service.ts:3563`).
  - Index `uq_market_invoice_active_assignment` allows one non-void ordinary invoice per assignment.
  - `FINANCIAL_OCCURRENCE_ALREADY_INVOICED` (`service.ts:3547`) blocks a second agreement invoice per vendor and occurrence.
  - `FINANCIAL_SINGLE_BOOTH_REQUIRED` prices only the first booth (Codex: `agreement.service.ts:1283-1289`).
- **Identity:**
  - A booth assignment keeps its ID when moved and when a layout is remapped.
    - The UI's "Move to this booth" sends the existing assignment ID (`web:apps/admin/src/market/phase14/Assignments.tsx:867-870`).
    - `assign` edits that row (`service.ts:3153-3170`).
    - A remap changes only `spaceId` and `revision` (`service.ts:3479-3484`).
  - **Replacing an occurrence's layout** (with confirmation) soft-deletes every assignment for that occurrence, deletes the rentals and voids the drafts. Issued and paid invoices remain (`service.ts:1763-1771`).
  - Release soft-deletes the assignment.
  - Rental allocation rows are deleted and recreated on every save (`service.ts:~3309`), so they cannot carry identity.
- **Allowance:** `uq_invoice_automatic_allowance` permanently consumes one key per market/vendor/occurrence (`1801900000000-AutomaticInvoiceCollection.ts:16`).
- **Collection scope:** collection charges an invoice's full remaining balance. Offline payments can be partial. No code collects part of an invoice or splits a draft (Codex).
- **Locks:**
  - Assignment, issue, reservation and batch confirmation take the market row `FOR UPDATE`.
  - Dispatch adds a `stripe-invoice:<id>` advisory lock (Codex).
- **Per-unit pricing exists.**
  - `unitAssignmentPricing` applies discounts, booth flexibility, free booths and rental ceilings.
  - `perUnitReview` classifies each placement: `WITHIN_TERMS`, `TYPE_UNKNOWN`, `TYPE_NOT_COVERED`, `PRICE_UNKNOWN`, `CURRENCY_MISMATCH`, `ABOVE_MAXIMUM` (Codex).

## Design

### 1. Chargeable units: a new durable record

New table `market_chargeable_unit`, append-only, written only by the backend.

| Field | Meaning |
| --- | --- |
| market, vendor, membership, occurrence, directory | Owner and occurrence (tenant scope) |
| `kind` | `BOOTH` or `RENTAL` |
| `assignmentId` | The booth assignment. This is the stable anchor: it survives moves and remaps. |
| `rentalOptionId`, `ordinal` | For rentals, unit 1, 2, 3… of that rental type on that assignment |
| type id and revision, catalog rate, discount, billed rate, currency, agreement id and hash | Price evidence at the time the unit was priced |
| `predecessorId`, `releasedAt`, `releaseReason` | Supersession, carry-forward and removal. Rows are never edited in place except to set the release once. |

**When the price is fixed.** A unit's price is not final while it sits on the unissued draft. Drafts still reprice when terms, discounts or catalog prices change, as G.3.1 does. The billed amount is fixed when the unit's claim becomes active at issue.

How assignment changes map to units. A recompute runs inside the existing `assign`, release and remap transactions, under the market lock.

| Change | Unit effect |
| --- | --- |
| Save with no change, or a layout remap | None. Same assignment, type and rate. |
| Move to a booth of the same type and rate | None |
| Add a second booth | New BOOTH unit on the new assignment |
| Add rentals (2 → 3 tables) | New RENTAL unit with ordinal 3 |
| Remove rentals (3 → 2) | Release the highest-ordinal unit that is not yet on an issued invoice. If every unit is already billed, release one and record a "removed after billing" amount (rule B). |
| Change the type of an unbilled booth ($40 → $65) | Release the old unit; new unit at $65 |
| Change the type of a booth already on an issued or paid invoice ($40 → $65) | New successor unit billed at the difference, $25 |
| Downgrade a billed booth ($65 → $40) | Successor at $40; the $25 difference is recorded as removed after billing (rule B) |
| Release an assignment, or replace the occurrence's layout | Release its units, using the same billed/unbilled rules |
| A booth or rental is added again for the same vendor and occurrence after a billed unit of the same kind was released (for example a layout replacement, or remove-then-re-add) | **Carry forward**: the new unit reuses the billed credit instead of charging again. Same type and rate costs $0. A higher rate bills only the difference. A billed credit that is never reused stays visible as an overpayment (rule B). |

### 2. Unit claims: the duplicate-charge guard

- New table `market_invoice_unit` (invoice, unit, amount, active). A database unique index on unit `WHERE active` means **one unit can sit on only one live invoice**. Every path relies on this: drafts, issue, individual, bulk, scheduled and offline.
- A claim becomes inactive only when its invoice is voided or cancelled and no money movement is still possible. This is the same rule the current reservation release uses.
- Refunds never deactivate a claim: a refunded unit stays consumed. A deliberate rebill needs a new unit.
- "Removed after billing" amounts are kept per unit, so the manager sees exactly what was overpaid.
- **The guard covers every invoice type.** Once a vendor and occurrence has units, every invoice builder for that vendor and occurrence uses units and claims. This includes the existing per-assignment builder, so the vendor and occurrence never drop back to unprotected per-assignment drafts. It still holds if the market later switches to Manual invoicing or the arrangement generation changes.
- **Issued invoices and claims:**
  - **Void and replace** moves the claims to the replacement.
  - **Cancel** deactivates the claims only once no money movement is possible.
  - **Adjust** changes the amount, not the claims.
  - A decline or authentication-required result leaves the invoice issued with its claims active. The existing reservation rules decide what happens next; retries are H.

### 3. Invoices for per-unit vendors

Applies only when `currentPerUnitAgreement` resolves for the vendor. Legacy vendors and Manual invoicing markets keep their current per-assignment drafts.

- **One unissued invoice per vendor per occurrence.** The new invoice scope `OCCURRENCE_UNITS` has a nullable `assignmentId`. A partial unique index enforces one DRAFT per market, occurrence and directory for that scope. The existing per-assignment index is narrowed to assignment-scoped invoices. A forward-only migration is needed.
- The draft is rebuilt from all of the vendor's unclaimed, unreleased units for that occurrence. Each line is marked covered or uncovered using the existing `perUnitReview` and `unitAssignmentPricing`.
- **Several issued invoices per occurrence are allowed.** For these vendors, the unit claims replace `FINANCIAL_OCCURRENCE_ALREADY_INVOICED`. A vendor can have more than one unpaid invoice for an occurrence. For example, a declined charge leaves an issued invoice, and booths added later go on a new draft.
- **An issued, unpaid invoice can be charged to the card only if:**
  - every line is still covered;
  - none of its units has since been released or changed;
  - there is no positive adjustment outside the terms.

  Otherwise the vendor pays it manually, or the manager uses Adjust or Void and replace. Frozen lines are never split.
- **Issuing freezes the lines and activates the claims.** The next addition starts a new draft.
- The manager's existing **Issue invoice** action stays available, so the vendor can pay manually. This matters until G.5 provides approvals for uncovered items.

### 4. Collection (individual, bulk, scheduled)

All three paths use one shared admission step in `reserveAutomatic`, under the existing market lock:

1. Recheck authority:
   - the current v5 agreement
   - the active card authorization for that agreement
   - owner, route and account generation
   - the manager's permission
2. Take the vendor's DRAFT (and any OPEN per-unit invoice the manager selected). Classify the lines as covered or uncovered.
3. Act on the result:
   - **All covered:** issue and reserve, then dispatch through the existing journal, quote, fee, receipt and recovery code. Nothing new is added on the provider side.
   - **Mixed, and the manager chose "collect covered now":** move the covered units onto a new invoice, issue it and collect it. The uncovered units stay on the vendor's one unissued draft.
   - **Mixed, and the manager chose to wait:** do nothing.
4. **Review binding.**
   - The review produces a preview key from the vendor, the occurrence, the sorted unit IDs with their amounts, the covered/uncovered choice, the invoice revisions and the authority versions.
   - Confirm recomputes that key under the lock; any difference forces a fresh review.
   - The invoice ID and automatic key (`…:units:invoice:<invoiceId>`) are created only at admission. Legacy keys are unchanged. Duplicate protection now comes from the unit claims and the existing one-active-collection-per-invoice index.
5. Recheck everything at dispatch, as today (`automaticDispatchPlan`).
6. **Scheduled runs:** "already dispatched" means the unit is already claimed by an invoice with a dispatched attempt. Claimed units never appear in a new draft, so a later run cannot pick them up.

Each path in more detail:

- **Individual:** the review shows covered items, uncovered items and the card total. When the invoice is mixed it shows **Collect $50 now** and **Wait for approval**.
- **Bulk:**
  - A mixed vendor row shows "$50 covered · $65 awaiting approval".
  - Selecting the row collects the covered part; leaving it unselected waits. This is the manager's choice under rule C, with no extra control.
  - A vendor with more than one collectable invoice is charged once per invoice.
- **Scheduled:** collects vendors whose items are all covered. Mixed vendors are **skipped and listed for the manager** (see question 1). One run per occurrence (rule D) is unchanged.

`PER_UNIT_COLLECTION_UNAVAILABLE` is removed only once all three paths use this step. Until then the gate stays in place.

### 5. Legacy cutover for existing per-unit vendors

- The same reconciliation runs in two places: once in the migration for vendors already on v5, and again **whenever a vendor's v5 agreement becomes effective**, at acceptance plus card authorization, for that vendor's outstanding occurrences.
- Forward-only migration. Then a **dry-run report first**, run against `vendure_demo_market_ops` read-only, before any apply.
- For each per-unit vendor's current and future confirmed occurrences:
  - Create units from current assignments and allocations.
  - Where an issued ordinary invoice's lines match the units exactly (booth type/rate and rental quantities), record those units as claimed by it.
  - Existing drafts are rebuilt into the single consolidated draft. Drafts carry no payment evidence, which G.3.1 already relies on.
- Mark the occurrence **needs review**, with collection blocked and a plain reason shown, when:
  - the lines don't match the units
  - additional-charge supplements exist
  - a collection is unresolved
  - the booth evidence is ambiguous
- Legacy v1-v4 vendors are not touched. Historical invoices, payments, refunds and reservations (including Pecan invoice 236) are never changed.

### 6. Frontend changes (web)

- `AutomaticCollection.tsx` review: covered and uncovered sections, and the C choice.
- `OccurrencePaymentCollection.tsx`: covered and awaiting amounts per row.
- `ScheduledCollection.tsx` results: skipped mixed vendors.
- `InvoiceDialog.tsx`: a "paid for items since removed" line with the existing Refund and Adjust actions (rule B).
- `Assignments.tsx`: drop the `FINANCIAL_SINGLE_BOOTH_REQUIRED` warning for v5 vendors, and confirm D9 (the "exceeds the vendor's accepted maximum" copy for unknown types).
- Remove the `PER_UNIT_COLLECTION_UNAVAILABLE` copy.
- Add the new types in `packages/api/src/market-operations.ts`.
- No new components: reuse the existing Dialog, Alert, FarmstandTable and MoneyRows.

### 7. Out of scope

- G.5 approval requests and charge-on-acceptance
- H retry and continuation
- Manual invoicing consolidation (question 2)
- Fee policy changes
- Production enablement

## Delivery plan

| Step | Owner | Writes |
| --- | --- | --- |
| 0. R0 baseline: commit or branch the existing uncommitted feature work in both repositories | User decision | none |
| 1a. Backend: migration, entities, units, claims, carry-forward, consolidated draft, claim checks in every invoice builder. The gate stays on. Backend tests. | Codex write job (API repository) | see 1b |
| 1b. Backend: shared admission step, review binding, scheduled skip, reconciliation at activation, cutover dry-run script, gate removal last. Backend tests. | Codex write job (API repository), after 1a passes | `src/plugins/market-operations/{entities,service,agreement.service,booth-payment-authorization.service,additional-charge-pricing}.ts`, a new `chargeable-units.ts`, `src/plugins/payments/{invoice.service,automatic-collection-batch.service,scheduled-collection.service,invoice.entities}.ts`, a new migration, `test/market-operations/*` |
| 2. Frontend: the UI above, API types and tests | `frontend-developer` (web repository), after step 1's contract is fixed | The files in §6 and `tests/*collection*`, `tests/financial-terms-g3.test.tsx` |
| 3. Focused tests, `build:server`, web typecheck and lint | `test-runner` | none |
| 4. Read-only cutover dry run on the test DB, then apply with the guarded migrate command | Orchestrator, with the user's OK at each step | none |
| 5. Report `MARKET_OFF_SESSION_PAYMENTS_PHASE_G4.md`, Boerne fixtures, full environment blocks | Orchestrator | the report |
| 6. Stripe TEST walkthrough | User | none |

## Acceptance criteria

- Two booths and repeated rental increases bill only genuine unpaid amounts. The third table after two are paid bills $10.
- Saving unchanged, remapping and same-rate moves create nothing.
- Upgrades and downgrades follow §1.
- At most one unissued invoice per vendor per occurrence; several issued invoices are allowed.
- Mixed invoices: individual and bulk collect the covered part only when the manager chooses; scheduled runs skip mixed vendors.
- Duplicate charges are impossible. The unique unit-claim index and existing reservation guards are tested under:
  - concurrent individual, bulk and scheduled admission
  - overlapping selections
  - retries and worker restarts
  - edits during review (the review must be refreshed)
  - offline partial payments
  - refunds (claims stay consumed)
  - authorization withdrawal before dispatch
- Removing paid items never refunds automatically. The overpayment is visible and the manager can act on it.
- Legacy v1-v4 vendors and Manual invoicing markets behave exactly as before. The existing financial-agreements, financial-terms-g3, payment-automation, occurrence-layouts and invoice-lifecycle suites and the web collection tests pass.
- The cutover dry run lists every vendor occurrence as migrated or needs review. Nothing historical changes.
- `PER_UNIT_COLLECTION_UNAVAILABLE` is gone only when every path is covered. No payment is made by any path other than manager collection or the scheduled run.
- The user's Stripe TEST walkthrough on Boerne passes:
  - individual incremental charge
  - a mixed invoice collected covered-only
  - bulk collection
  - an isolated scheduled run
  - checks of the Stripe dashboard, ledger and receipts

## User answers (2026-12-08)

1. **Scheduled run with a mixed vendor:** skip them and list them for the manager.
2. **Several unpaid invoices for one occurrence:** charge each separately.
3. **Upgrade on an issued, unpaid invoice:** the difference goes on the next invoice.
4. **Manual invoicing markets.** First answer: no change in G.4. **Superseded the same day** by the scope change below.
   - The user expected the existing architecture to already give one unissued invoice per occurrence.
   - Code review found two gaps, recorded below to fix after G.4. Both are Verified by reading the code; neither was exercised.

### Scope change (user, 2026-12-08): invoices belong to vendors, never to booths

- The user asked for M1 and M2 to be resolved in G.4: **every invoice, in every market, belongs to a vendor and a market occurrence, never to a booth.**
- History check: per-booth drafts and the "keep issued invoice" rule were not introduced by the payments phases. They are in committed code since `9fb3631` (2026-10-08, "Dashboard complete"), for example `ISSUED_INVOICE_REQUIRES_EXPLICIT_KEEP`.
- Effect on this design:
  - The chargeable units (§1) and claims (§2) apply to **all vendors in all markets**, not only per-unit vendors. That is how "only invoice what is new" works for Manual invoicing too.
  - The vendor-and-occurrence invoice scope (§3) becomes the only scope for new invoices. Historical invoices keep their `assignmentId` as evidence. `uq_market_invoice_active_assignment` and `FINANCIAL_OCCURRENCE_ALREADY_INVOICED` stop applying to new invoices; the unit claims replace them.
  - Manual invoicing: the one draft holds everything not yet invoiced. Once issued, the vendor pays it inside the invoice, as today. Later additions start a new draft. The "Keep the issued invoice unchanged" choice in assignments goes away.
  - Legacy v1-v4 automatic vendors: invoices become vendor-scoped too, but their collection rules are unchanged. That includes the one automatic payment per occurrence, so later additions go to a new invoice that the vendor pays manually or that uses the legacy additional-charge path.
  - The cutover (§5) also covers Manual invoicing markets and legacy vendors. Open drafts are consolidated. Issued invoices are matched to units, or the occurrence is marked needs review.

### Manual invoicing gaps found (now in G.4 scope)

- **M1. Two booths give two unissued invoices.**
  - Drafts are built per booth assignment (`service.ts:3562-3568` finds and saves the DRAFT by `assignmentId`).
  - A vendor given a second booth on the same occurrence ("Keep existing booth and add this booth") therefore has two drafts, one per booth.
- **M2. Additions after an invoice is issued are not billed.**
  - Each booth assignment allows one non-void ordinary invoice (`uq_market_invoice_active_assignment`).
  - Adding rentals to a booth whose invoice is already issued offers "Keep the issued invoice unchanged" (`web:apps/admin/src/market/phase14/Assignments.tsx:1096`). Otherwise the manager must void and replace it. There is no path to a separate invoice for just the new items.
