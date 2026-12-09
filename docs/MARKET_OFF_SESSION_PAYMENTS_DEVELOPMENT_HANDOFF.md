# Farmerlane — Market off-session payments development handoff

**Snapshot:** December 8, 2026, after successful G.3.3 manual retest and before G.4 implementation.  
**Audience:** Incoming AI orchestrator with access to both application repositories.  
**Scope:** Market booth/rental invoices, financial agreements, saved-card authorization, manager-initiated and scheduled payment collection, and additional expense approval. Merchandise checkout, platform subscription billing and POS are separate systems; do not broaden this feature into them.

## 1. Read this first: current state and evidence

The user has completed manual testing through G.3.3 and explicitly confirmed that all pending tests passed. The revised financial agreement and application experience is functional in local development. **Automatic collection under the new market-wide per-unit agreement model is still intentionally disabled.** G.4 is the next implementation phase, not completed work. G.5 and H remain outstanding. No production automatic collection has been authorized.

Evidence conventions throughout this handoff:

- **User verified:** The user reported that the relevant manual tests passed; this is not an independent code audit or a guarantee of every edge case.
- **Report verified:** The supplied implementation report documents an implementation or automated result. Tests may use fake providers and disposable databases. The incoming orchestrator should inspect current source for changed paths before modifying them.
- **Planned:** Agreed requirements or proposed designs, not implemented functionality. Explicitly undecided items must not be turned into requirements without the user's decision.
- **Unknown:** Evidence is missing or a previously observed issue was not conclusively diagnosed.

The G.3.3 implementation report was not supplied in this conversation. The user confirmed the missing application card interface was fixed and all pending tests passed; the root cause, code changes, test counts and migration status for G.3.3 are not documented here. Do not invent them. Locate the actual report/current source if needed. Reports A–G.3.2 are available as listed in §12. This handoff reconciles the **later product decisions** with older implementation reports; old quantity/scope restrictions are not the desired future design, but remain relevant to legacy consent and payment safeguards.

### Phase status

| Phase | Scope | Evidence / disposition |
|---|---|---|
| A / A.1 | Architecture, security, provider and payment credential qualification | Audit reports available. Audit findings/proposed designs are not implementation. |
| Stripe Express migration (intervening B-stage work) | Change connected account architecture to Express | Migration report describes implementation and focused tests; later Boerne TEST payments demonstrate the existing connection works. No separately supplied Phase B report. |
| C / C.1 / C.2 / C.3 | Financial pricing/agreements, continuing commitments, UI, payment arrangements | Earlier phases progressed through manual testing; implementation reports available. Legacy terms remain preserved. |
| D / D.1 | Saved cards, owner consent, activation and card setup | Earlier manual qualification completed; reports available, including transaction-boundary corrections. |
| E.1 | Individual automatic collection | User-confirmed earlier TEST qualification; report includes fixes and recovery investigations. |
| E.2 | Bulk collection | User-confirmed earlier qualification; report documents shared journal/batch safeguards. |
| F | Scheduled collection | User confirmed manual pass; report explicitly records a successful scheduled TEST payment. Vendor-facing schedule consent/display removed. |
| Original G | Additional charge approval workflow | Implemented and tested per report; user rejected the excessive complexity and architecture during manual testing. Do **not** treat the original G walkthrough as passed. |
| G.1 | Audit and immediate UI corrections | Reported implemented, focused tests; followed by redesign. No separate explicit manual pass for every G.1 UI correction. |
| G.2 | Authoritative booth types | User verified all manual tests passed. |
| G.3 | Market-wide per-unit financial terms, discounts, amendments and flags | User verified core functional scenarios and Mailpit delivery; feedback led to G.3.1. |
| G.3.1 | Agreement UI/lifecycle, discounts, applications | User verified all tests except the application path initially blocked by JSX error. Invoice discount test passed. |
| G.3.2 | Storefront JSX runtime and invoice actions | Agent reproduced/fixed shared cache issue, user confirmed application rendered. Application card setup was then found missing. |
| G.3.3 | Restore pre-submission card authorization in application | User confirmed fix and all remaining tests passed. No report supplied. |
| G.4 | Durable incremental unit accounting and enable per-unit collections | **Planning only. Four remaining product questions (§10).** |
| G.5 | Simplified one-time/permanent exception approvals | Planned. Existing original G paths remain legacy-oriented. |
| H | Failed payment recovery, retry and authenticated continuation | Planned. Core safe reconciliation already exists; not a blank slate. |
| Production release | Live activation and compliance qualification | Not authorized or established by local tests. |

## 2. Original feature objective and product boundaries

Enable a market manager to collect legitimate booth fees and rental expenses from a vendor business's saved card, without requiring the vendor to manually pay every invoice. A vendor owner expressly accepts financial terms and separately authorizes the saved card. Support manager-initiated single collection, bulk collection for an occurrence and optional scheduled collection. Keep the ordinary invoice/payment/refund system and preserve the vendor's ability to pay an invoice or the manager's ability to record offline payments.

The original architecture tied the authorized obligation to an occurrence commitment, a selected booth and rental quantities. That approach was implemented through earlier phases, but the user later rejected it as too restrictive for real market operations. The final product direction is a **market-wide agreement for per-unit rates**, with legitimate allocated quantities and outstanding expenses determining the amount owed. It must be practical to give a vendor a second booth or additional table without negotiating a new agreement every time.

Separate these concepts throughout the code:

1. The reusable payment instrument (Stripe Customer/PaymentMethod and verified setup evidence).
2. The vendor owner's express financial agreement and cardholder/business authority to charge it.
3. The actual financial obligation created by participation, allocations and invoice/ledger evidence.
4. Whether a particular outstanding balance is eligible for collection at the moment of dispatch.

None of application approval, agreement acceptance, card setup, allocation changes, catalog pricing saves, invoice issuance or additional approval acceptance should itself initiate a payment. A manager action or an intentionally configured eligible scheduled run is the collection trigger. The only two payment arrangements are **Manual invoicing** (default) and **Automatic payments**; scheduling is an optional manager-side setting of the latter, not another arrangement or separate vendor authorization.

## 3. Confirmed product rules (latest decisions prevail)

### Market-wide financial terms and consent

- Agreements belong to a market/vendor membership relationship and current payment arrangement, not a specific occurrence/date or the agreement effective when attendance was confirmed. All active applicable booth types and enabled rental types are included. Application booth selections, rental quantities and attendance dates remain useful operational preferences, not financial limits under the new model.
- The current effective market-wide terms govern new collection authorization for all otherwise eligible outstanding occurrences, even if a commitment or invoice predates them. Example: accept a $55 booth rate on December 18; an actual $55 expense for December 19 can be covered immediately, regardless of original attendance confirmation. Activation still requires explicit owner acceptance and the required verified card consent.
- The user rejected optional or mandatory aggregate maximum automatic charge amounts, aggregate occurrence principal/gross limits, authorized booth or rental quantities and a fixed number of legitimate payments per occurrence. Do not reintroduce them under another name. Physical allocation/inventory, actual debts, manager permissions, currency/amount validation, provider limits, fraud controls and exclusive payment claims remain essential.
- Fixed-dollar or percentage **booth** flexibility applies per paid booth unit to the accepted vendor rate, using integer minor units and established rounding. An explicitly free booth has zero maximum even with fixed flexibility. Rental unit ceilings are the exact accepted rates, with no extra flexibility.
- Independent type identities matter: a new booth type cannot borrow authorization from another type with the same name/price. An uncovered type/rate or arbitrary custom expense needs additional approval before the manager charges the card. A physical placement can still be saved; additional approval is for card charging, not blanket prohibition on invoicing or participation.
- Current accepted authority is separate from money owed. A new agreement may authorize more, but does not silently raise an issued invoice, change past paid amounts, erase refunds or reset a consumed payment allowance. Use legitimate allocation price evidence and supported invoice adjustment mechanisms. Unissued drafts may be rebuilt using current applicable negotiated terms, as G.3.1 implements. Preserve historical agreement, invoice, payment and card evidence. Legacy contracts must not be silently expanded; explicit fresh acceptance is required to transition.
- Vendor-specific negotiated discounts are required. The implemented form is fixed dollars per booth or rental unit, validated per item, applied to the actual price as well as the agreement. No negative rates. Apply once. Preserve negotiated discounts during catalog amendments. The authorization maximum is not the billed price. Example: catalog $50, discount $5, flexibility $5: vendor owes $45, ceiling $50. Temporary market reductions use the saved lower catalog price minus the applicable discount, floored at zero. No retroactive issued-invoice repricing.
- Declining a new agreement does not terminate membership, cancel attendance, remove assignments or automatically withdraw a valid card. Earlier effective terms remain in force. No arbitrary approval expiry was requested. Material changes to a specific approval require renewed consent. Withdrawal stops new saved-card collections; in-flight operations reconcile using their original evidence.

### Booth type pricing

- `MarketBoothPricingCategory` is the sole authoritative financial booth type catalog. Every newly typed billable booth references an appropriate active same-market type; read-only inherited rate/currency. Do not create a second catalog or retain individual physical booth price overrides. Manual and Automatic payments markets share this architecture.
- Types are independent. Copying a type is a prefill convenience, not inheritance or a special variant relationship. Standard and Standard Plus (or a migration-created Standard – $45 Variant) are separate identities. To price an individual booth differently, create/select a separate type. Keep physical classification (`SpaceDetails.spaceType`), geometry, identity and amenities separate.
- The layout editor supports type selection, inline create/copy, default type, duplication, smart placement/rows, bulk sync and occurrence-specific editing. Inline creation requires the existing catalog permission as well as normal layout access. A free booth must have an explicit zero-priced type; missing/unset pricing is not free.
- The server resolves type/rate/currency from the catalog for newly typed writes and allocations, rejects independent pricing and invalid/foreign/retired references as appropriate, captures type/rate revision in saved financial snapshots, preserves previous snapshots and issued invoice evidence. Existing layout versions in use are not destructively rewritten.

### Automatic pricing proposals

- A new active booth or rental type, a qualifying price increase, or restoring an unavailable type that introduces uncovered terms triggers automatic financial agreement updates for affected applicable vendors. Even an increase within already accepted booth flexibility may trigger a proposal; existing authority still covers the actual expense if within its ceiling.
- **Price decreases do not trigger proposals or reduce accepted terms.** The user explicitly rejected the earlier idea of sending amendments for reductions (temporary weekend pricing is a reason). Restoration to an already accepted/offered baseline does not need a redundant update. Preserve previously disclosed pricing authority for temporarily reduced types when sending unrelated amendments. Renames, descriptions, inventory quantities, layout geometry, assignment/rental quantity changes and migration-only records do not trigger requests.
- A manager must acknowledge an initially unchecked warning before any save that will send updated terms. Show the price change and affected count where reliably known. Reset on material edit; validate the confirmation server-side, including alternate entry points. Use existing dialogs, including inline layout type creation and rental wizard. Do not show the warning for a nonqualifying change.
- Save the actual price immediately. Use a durable five-minute consolidation period restarting after each qualifying change; the existing worker generates one consolidated proposal per affected vendor after the period. No duplicate notifications, no in-memory-only timer. Supersede obsolete unaccepted automatic proposals, preserve history and prevent accepting obsolete terms. Do not overwrite manual negotiations or accepted terms awaiting authorization; reevaluate waiting updates when conflicts resolve. Do not repeatedly resend unchanged declined terms.
- Manual-invoicing memberships do not receive automatic card financial agreements or related warning/flag conditions. Existing legacy vendors stay on their existing evaluator until explicitly transitioned; G.3 initially counted only enrolled per-unit vendors for automated amendments. New applications now use per-unit terms (G.3.1/G.3.3).

### Manager/vendor experience

- Rename **Propose booth fees** to **Propose financial terms**. One Booth fees section per manager membership, resolving correct active series with verified relationships/arrangement/lifecycle; preserve all historical records. Do not create a new series simply because an old application-backed record appears empty for current terms.
- Manager Discounts card collapsed by default; edit inputs update financial changes instantly client-side; no Review changes button. Server independently recalculates and binds submission to the reviewed terms, refreshes material changes and requires review before sending. Use clear before/after comparisons.
- Vendor sees current effective terms and saved card prominently, actionable pending proposal or incomplete authorization separately, older versions behind small **View agreement history** link. Updated terms show changed items only in main table and a collapsed **Previous terms (unchanged)** card; first agreement shows full terms. Material changes and required disclosures must remain visible. Do not display redundant **Charges under the current terms** membership section.
- Reuse eligible saved cards in the same acceptance flow, without retyping. Record agreement acceptance and card consent separately; activate only once both and any required application approval are satisfied. A transient failure preserves acceptance and valid prior authority; allow Retry authorization rather than forcing stop/reenter card. New card entry only when required.
- New Automatic payments applicants must see full market-wide per-unit terms and be able to complete card authorization before submission, without an approved membership. Approval remains a separate manager action. Do not present a validation requirement without its UI. Manual-invoicing applications do not require card authorization.
- Automatic yellow flag for outstanding required financial terms (pending, declined, or accepted but authorization still required). Effective display precedence: **Red > Orange > Yellow > Green > Unflagged**. Yellow is derived, not manually selectable, and clears when the actual outstanding issue resolves. Preserve original manual flag, private notes, hover/click behavior and market isolation; orange/red supersede yellow, but reason remains discoverable. Bright yellow `#FFDF00`; include yellow in vendor directory filter using displayed color. Legacy outstanding proposals also show yellow in current implementation. Do not propagate financial flags through identity matching to other markets or expose to vendors.
- User insists on plain language, no technical jargon such as “Processed by our server”, hashes, backend validation, etc. Follow shared platform UI patterns from Vendor Orders, Markets, Documents, Settings, manager assignments/layouts and invoice dialogs. Use normal modal animations, saving states, shared dropdowns/buttons/tables/padding. No gratuitous UI changes.

## 4. Existing financial and Stripe architecture to preserve

The following is from prior implementation reports and audit, not a fresh source inspection for this handoff.

### Account and payment route

- Stripe Connect **direct charges on the collecting market's connected account**. Express account migration uses Accounts v1 with `controller.stripe_dashboard.type=express`, `controller.fees.payer=account`, `controller.losses.payments=stripe`, `controller.requirement_collection=stripe`. Stripe-hosted onboarding, readiness checks and owner-scoped Express Dashboard links. Historical operations use original account/route; keep sharing provenance and generation checks. Do not add new Stripe accounts for this development feature.
- Backend Stripe SDK reported as 23.0.0; account creation/onboarding API version `2026-11-18.endive`, payment/checkout/refund and snapshot webhook contract `2026-09-30.endive`. Check current pinned SDK/config before making changes; avoid upgrades. Off-session PaymentIntent uses `allowed_payment_method_types: ['card']` (not writable `payment_method_types`), saved connected-account Customer/PaymentMethod, exact frozen amount, currency, application fee and operation key. No transfer destination. Do not reuse merchandise checkout cloning or platform SaaS credentials as market consent.
- Card setup uses vendor-business Customer and SetupIntent in that market's connected account. Business owner, cardholder disclosure/confirmation, 15-minute recent authentication, verified membership/arrangement/account route and authorization version. No raw card storage or exposed client secrets. A new agreement requires verified fresh consent; eligible existing setup/card can be reused. Keep provider verification outside inappropriate long transactions. Activation awaiting authorization state introduced in D.1.
- Sandbox fee policy (not a new policy request): USD; 5% platform application fee plus existing grossed-up processing recovery estimate (2.9% + $0.30), explicit zero fee tax. The card pays gross; only principal posts as market payment; preserve fee evidence and original refund routing. Examples verified/reported previously: $45 principal + $3.98 fee = $48.98 card total, $2.25 application fee; $25 + $2.35 = $27.35, $1.25 application fee. Use authoritative current quote, not hard-coded examples. Do not alter fee policy in G.4.

### Existing invoice and collection safeguards

- `FinancialAgreementService.effectiveObligations` derives legitimate applicable expenses; `BoothPaymentAuthorizationService.eligibility` checks current authority. Manager billing permission `ManageOwnMarketBilling`; tenant scope from workspace, not client-trusted IDs. Existing review has no financial side effects. Confirmation checks reviewed invoice/ledger/price/authorization/route versions. If material state changes, require refreshed review.
- Ordinary legacy allowance key: `<marketId>:<vendorId>:<occurrenceId>:booth-rentals`, independent of invoice/assignment/terms version. Active reservation or settled allowance protected by database uniqueness. Settlement, receipt and allowance consumption commit together; refund never clears consumed allowance. Keep these protections for legacy paths.
- Short admission transaction persists invoice/reservation and immutable provider request. Verify provider/card outside transaction; final locked authority check and committed dispatch marker separate pre-dispatch revocation (block) from already-dispatched reconciliation. Revalidate manager permissions, owner, arrangement, card/account generation, current terms, invoice and balance. Recovery uses original provider identity and frozen params. Verified signed webhook/retrieve; uncertain create may replay original key only within bounded safety window (23 hours reported) and while authority still permits; after exhaustion preserve reservation and use observation-only reconciliation. Never create fresh money movement for an uncertain old attempt.
- Definitive decline/cancellation can release safe reservations; authentication-required, unresolved refunds, pending/uncertain results retain claims. Ordinary checkout, offline receipts, conflicting adjustments and automatic collection must not race reserved expenses. Refund original charge and preserve consumed unit identity. H remains needed for recovery UX/authenticated continuation and retries; do not implement it by relaxing existing holds.
- Essential transactional receipts/approval messages use existing outbox/delivery, deduplication, no campaign email credit consumption. Preserve notifications, prior payment and refund history. No automatic collection on agreement or pricing change.

### Bulk and scheduler (legacy qualified; new-schema integration pending)

- E.2 occurrence Quick actions → Collect payments: eligible checklist with confirmed/planned participants and assignments, exact occurrence ID (two sessions on same date are distinct), select all eligible/deselect, review totals, server review tokens, stale selection re-review, up to 25 payments per manual batch. Durable batch and items coordinate but invoice journal remains financial truth. Worker sweep once/minute, up to 25 queued items, sequential dispatch using same reservation service. Results and Recent collections include actual outcomes and settled totals, not pending/failure amounts. Preserve existing count and permission semantics; multiple new-schema invoices may require decisions about grouping (§10).
- F schedule defaults off, manager-only market default and per-occurrence inherit/custom/disabled. 1–30 calendar days before/on/after market day at local time; Temporal/DST handling; explicit confirmation/fingerprint; arm in advance; 60-minute start window, no retroactive catch-up. One logical scheduled run per occurrence, batch source `SCHEDULED`, at most five due runs per sweep and existing item bounds. Recheck initiating manager authority at start/reservation/dispatch. Changes/disable block undispatched work and preserve already-dispatched reconciliation. No automatic retry of prior attempted payment in scheduled run. Late allocations/approvals not silently picked up by same completed run. Final vendor-side schedule display/consent removed; general authorization covers manager/scheduled collection. Existing scheduler tested with actual TEST payment before new terms. G.4 must route through shared accounting, not add parallel schedule engine.
- Legacy v3 terms retain occurrence-start cutoff; v4 discloses collection after confirmed participation including on/after market day. Do not reinterpret historical consent. Switching payment arrangement to manual closes pending proposals and prevents new automatic authority; reenable creates a new arrangement generation requiring fresh consent. Preserve legacy historical billing protections. G.3 per-unit current authority applies only after explicit transition, within current eligible arrangement.

## 5. What G.2–G.3.3 actually changed

### G.2 — authoritative booth types (manual passed)

Report: `MARKET_OFF_SESSION_PAYMENTS_PHASE_G2.md`. Existing `MarketBoothPricingCategory` reused. `BoothTypePicker` in `BoothDetailsFields.tsx`, `BoothPricing.tsx` existing catalog form, placement/default/smart tools. Backend `booth-type-pricing.ts` validates and server derives rate. Assignment and invoice snapshots retain type ID, revision, rate/currency. Editing rentals/remapping same booth retains original saved rate. G.2 chose snapshot revision evidence rather than a second rate-history catalog.

Boerne dry-run: 454 historical/draft/published/occurrence booth records, 103 assignment references, one explicit zero. 17 matching type/rate records, 150 explicit differing legacy rate records, 287 unset/ambiguous zeros. Only six editable draft version 46 records converted; eight on editable version 24 (Untitled layout, A01/A02/A1–A6) need selection. Historical versions retained. Deterministic mapping provenance and reviewed report hash; no rewriting historical invoices/assignments. Legacy historical layouts can still have explicit rates or applicable legacy agreement base for unset rate; this transitional path must not be treated as new typed financial authority. Dedicated layout 74 and occurrence 179 (Jan 16, 2027) test fixture. Reported 115 frontend tests, 26 financial checks, occurrence integration, builds passed. User manually passed.

### G.3 — per-unit agreements (core manual passed)

Report: `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3.md`. New `market-financial-terms-v5` discriminated `PerUnitFinancialTerms` in `agreements.model.ts` and `@market/api`; `coverage.scope=MARKET_WIDE`; `rates[]` stable `BOOTH:<id>`/`RENTAL:<id>` with source revision, market/discount/vendor/max minor amounts, names, free and booth requirements. `flexibility`, charges basis, policy/timing/cancellation/fees/tax, acceptance version `2026-12-08-g3`, transition evidence. Immutable agreement rows, `termsHash`, expected content/ID checks. Legacy v1–v4 untouched; legacy contextual proposal shapes still supported. New terms take precedence for confirmed participation in current arrangement; unissued drafts rebuild, issued invoices stay linked to historical evidence.

`FinancialTermsProposalDialog`, `PricingUpdateConfirmation`, `AcceptFinancialTermsDialog`, `FinancialTermsSummary`/`FinancialTermsChanges`; proposal source MANAGER or PRICING_UPDATE, one durable pending market update row, worker every minute under `DEMO_MARKET_AUTOMATIC_PAYMENTS`. Price baseline avoids needless temporary decrease/restoration proposals. `MarketVendorFlags.read` derives outstanding reason; `displayFlag` maps historical stored `BLACK` to displayed Red, stored `RED` to Orange. Original G.3 yellow filter missing, later corrected. `PER_UNIT_COLLECTION_UNAVAILABLE` protects actual saved-card collection until G.4. Ordinary invoices still can be issued; legacy one-issued-invoice restriction remains. Reported 11 G.3 integration groups, 26 existing agreement checks, 3 flag groups, 5 occurrence groups, 4 activation checks, 94 related frontend tests. Application fixture failure inherited from G.2 corrected in G.3.1. User confirmed automation and Mailpit; UI feedback and first card-renewal failure led to next phase.

### G.3.1 — corrections (manual passed except then-blocked application)

Report: `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3_1.md`. One financial agreement projection; Guadalupe had older application agreement 1 (no current arrangement version) and membership series agreement 27 in active arrangement, which previously caused two Booth fees sections and `FINANCIAL_SERIES_EXISTS`. Resolve by verified relationship/arrangement/lifecycle, include both histories; surface genuine conflicting live series and disable proposal rather than guessing. Collapsed Discounts, instant comparison, server validated submit; changed-only and unchanged card, history link; remove redundant review section but keep underlying evaluator. Shared yellow glyph/filter.

Initial live renewal failure: agreement 25 accepted Dec 8, previous auth withdrawn, then fresh SetupIntent; later 26/27 reused newer setup. No failed renewal logs/record available; original failure **not conclusively diagnosed or reproduced with Stripe**. New renewal selects applicable prior authority, verifies original setup/customer/payment method on pinned route; transient failure keeps acceptance/earlier authority and enables retry. Fake-provider test reproduced failure then successful retry. User subsequently passed saved-card acceptance. Do not claim original failure's exact cause known.

New applications now use market-wide catalog; existing application approval remains separate; staged saved-card consent bound atomically to submission, verification outside write transaction. Actual typed booth/rental snapshots minus discount (floor zero), invoice line stores original catalog amount and applied discount, due-day policy preserved. Waiting automatic updates resume after conflict, including requeue migration. User verified actual invoice discount ($48 in walkthrough, later $47 after further state change). Reported 41 frontend, 13 G.3 backend, 7 application Phase D, 5 activation checks and builds passed. Unrelated TypeScript diagnostics remain. Two migrations applied.

### G.3.2 — runtime fix and correct invoice actions

Report: `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3_2.md`. Production build's Astro sync overwrote optimized React dependencies in shared `apps/storefront/node_modules/.vite`, while running dev islands still imported `react/jsx-dev-runtime`; `jsxDEV` became undefined. Reproduced through Vite generated modules in Node before/after production build; one React 19.3.0 tree. `apps/storefront/config.ts` now separates `.vite-dev` from build cache. `scripts/test-storefront-jsx-runtime.ts` regression passed; no dependency upgrade/cache cleanup needed. User confirmed page rendered. Invoice actions previously offered both legacy request actions for any assigned automatic obligation; now only for supported out-of-terms legacy expenses. Covered per-unit draft can Issue invoice but not show erroneous approval actions or collect yet. Missing price/type should go to correction. Reported 31 frontend, 13 backend checks, builds/lint passed. No migration/fixture prep.

### G.3.3 — application card interface restoration

User found application never displayed card entry but submission required authorization. Prompt instructed investigation of actual rendering conditions, restoration of existing card setup component for new per-unit terms, existing card reuse, no required card for manual markets, consistent validation, no approved-membership prerequisite, focused tests. User then said “Ok it fixed it and all the pending tests passed.” Thus application submission and manager approval manual retest is confirmed by user, including the required card workflow. No report was supplied; specific cause/implementation/tests cannot be asserted. No further G.3 implementation prompt is pending.

## 6. Original G: preserve evidence, not obsolete design

Original G added `MarketAdditionalCharge`, one-time and permanent amendment dialogs, custom fees, immutable approval and decline decisions, additional invoice linkage and collection. Owner-only recent sign-in; approval binds reviewed expense, exact card authorization/version, no payment; material saved assignment changes invalidate request. Current+future amendment scopes recorded separately; narrow same-card continuity. Original ordinary key reused for revisions, supplemental `rental:<optionId>` key compared quantities with paid invoice, custom normalized description hash. These are important existing compatibility paths, **not sufficient future accounting**. They block repeated legitimate increments of same rental type; simply appending quantity to key can overlap paid units. Assignment code recreates rental allocation rows, layout remapping changes space IDs; neither is durable expense identity.

User rejected the original complex request UI and occurrence-specific financial agreement restrictions. G.1 removed request buttons from membership Booth fees and changed warnings to “Additional approval is required to charge this vendor's saved payment method”. Expense context actions remain. G.5 is still needed for the new model. Preserve all existing request/approval/invoice/payment records and don't claim original G manual qualification.

## 7. G.4 agreed scope and proposed architecture (not implemented)

Goal: enable legitimate per-unit automatic collection through the existing individual, bulk and scheduled payment pipeline, with safe multiple booth/rental allocations, incremental invoices and accounting of outstanding balances. No new agreement restrictions, no fee policy changes, no production enablement. User previously agreed to the G.1 action/financial behavior table, reiterated in latest G.4 outline:

| Action | Financial behavior |
|---|---|
| Move same entitlement to equivalent booth at same rate | No new charge; preserve identity |
| Add another $40 booth | $40 new expense |
| Upgrade unpaid $40 booth to $65 | Update unpaid expense to $65, respecting issued-invoice workflow |
| Upgrade paid $40 booth to $65 | $25 incremental expense, not a second full $65 |
| Add rental unit(s) | Only new units become payable |
| Remove unpaid rental | Remove corresponding unpaid expense using valid cancellation/adjustment |
| Remove paid rental | Appropriate refund/adjustment through existing workflows; automatic refund question still open |
| Save unchanged assignments/layout remaps | No new expense |
| Accept revised agreement | No new expense/payment; previously paid units remain consumed |

G.1 audit recommends a durable chargeable unit record or equivalent immutable quantity tranche with stable unit ranges, anchored to market/vendor/membership/occurrence/commitment, stable allocation lineage, type, rate/currency, terms evidence. This is **recommended implementation approach**, not yet a chosen physical schema. Inspect current G.3.3 code and implement minimal compatible design after decisions A–D. Do not key payable identity by mutable quantity, layout version space ID, recreated rental row, invoice status or description. Preserve stable financial identity across same-entitlement moves and remaps. Only genuine additional obligations get new identity. Record supersession and correction provenance.

Reserve exact units/ranges and outstanding invoice balance with current authority and quote under transaction; enforce exclusive/nonoverlapping claims across all relevant invoice, payment, online/offline and automatic paths at database boundary. One durable journal per immutable billing group, reuse existing provider operation keys. Refund/settled history remains consumed; do not make paid items chargeable again after quantity removal/readd, refund or agreement version change. Deterministically remove unbilled units first on reduction. Release invoiced/reserved claims only after safe cancellation with no possible money movement. A genuine later rebill needs auditable new obligation, not reopened paid identity. Existing partial offline receipt reduces the outstanding principal; if subset attribution matters preserve line/unit evidence.

Allow multiple invoices for one occurrence under new schema; replace unissued drafts as appropriate and prefer separate additional invoices for genuine additions after issuance. Preserve issued invoice lines and ledger/adjustment workflows. Exact multi-invoice transaction grouping is undecided (§10 A). The existing `FINANCIAL_OCCURRENCE_ALREADY_INVOICED`/single ordinary allowance constraints require careful schema-aware replacement, not global deletion. Keep legacy paths and historical agreements' limits intact.

Use same billing groups and reservation/dispatch checks in individual, bulk and scheduled collection; retain distinct occurrence ID for same-date sessions, existing manager permission/fingerprint/time windows, and existing fee and receipt systems. Do not simply remove `PER_UNIT_COLLECTION_UNAVAILABLE` before durable claims and every payment path are ready. Allow ordinary invoices without automatic collection when appropriate. Clearly distinguish ineligible/unavailable, missing pricing and actually unapproved expenses. For mixed authorized/unapproved expenses, await decision C before implementing split collection behavior.

Legacy cutover: reconcile unit claims against historical ordinary/supplemental invoices, adjustments, receipts, refunds, assignments, unresolved journals only where evidence is reliable. Preserve historical amount and type/rate snapshots; don't guess mappings or recast paid expenses. Mark ambiguous dates blocked/reviewable and retain legacy protections. Start on clean cutover dates. G.3 exact-match fallback recognizes pre-G.2 type/rate/currency only if consistent; unknown type holds draft pricing, historical paid invoices unchanged. Review whether warning is accurate and not misleading (see §9). No mass rewrite/reset of database.

## 8. G.5 and H remaining scope

### G.5 — simplify exception approval workflows

Agreed product direction (not yet implemented for per-unit terms):

- One-time approval from the expense context, not a membership-level extra button. Manager should not have to choose expense/rental dropdowns; system derives the actual saved expense(s), manager supplies a reason in a text box, vendor sees the itemized expense table including relevant amounts/fees. Custom expense requests remain supported, tied to legitimate persisted expense evidence rather than a description-derived identity. Exact custom expense entry details are implementation work, not a new product decision.
- A permanent pricing change should be simple: propose an updated maximum for the relevant booth/rental type as appropriate. Existing **Propose financial terms** handles general membership negotiations; preserve an expense-context shortcut. Do not ask for permitted quantities or occurrence-specific scopes. A second booth or more equipment at authorized unit rates never needs additional approval just for quantity.
- Approval is required only before charging the card for new type/above-ceiling or arbitrary expenses, not merely to create an invoice. Vendor may decline without losing participation. Approval does not trigger a charge. Multiple legitimate one-time requests on a date are allowed; materially changed expense evidence requires new approval. No arbitrary expiry. Automatic payments only; manual invoicing unaffected.
- Reuse existing agreement proposals, comparison, owner authentication, notifications and consent. Preserve immutable request evidence and existing historical compatibility. Ensure new approvals attach to actual unclaimed unit/billing identities from G.4. Whether any original current-and-future bundled UI still belongs in simplified G.5 should be evaluated against current product direction; do not assume the old UI is retained or widen scope prematurely.

### H — failed payment recovery and retry

Existing collection has journaled attempts, signed webhook reconciliation, read-only retrieval, bounded replay of the original request, and retained reservations for authentication-required/uncertain results. H is not starting from zero. Remaining work includes vendor-authenticated continuation of the **same** intent when additional authentication is required, clear recovery UX, appropriate retry management and qualification. No fresh intent while original payment may succeed. Preserve original route and payment evidence, protect card withdrawal/owner changes, and avoid automatic scheduled retries of prior attempts. The full H product plan has not yet been agreed; plan it after G.5 rather than invent retry cadence or notification policy here.

## 9. Outstanding tasks, known bugs and qualification gaps

| Item | Current status / action |
|---|---|
| Per-unit automatic saved-card collection | Intentionally unavailable; G.4 must implement claims/accounting and safely enable all supported paths. |
| Multiple ordinary invoices/collection per vendor/date | Existing single-ordinary restrictions remain; G.4 schema-aware replacement. |
| Repeated additional rental units | Original G key permits one supplemental payment per rental type; not safe for repeated increments. G.4 durable identity needed. |
| Legacy untyped/unverifiable snapshots | G.2 retained historical layouts; G.3 exact-match fallback otherwise holds draft, not a safe general migration. G.4 cutover strategy needed. Eight ambiguous editable draft records from G.2 not required for previous manual test; current state must be inspected. |
| Incorrect “above maximum” wording for unknown booth type | G.3.1 report says unknown types need verified type but did not explicitly prove warning text was corrected. G.3.2 routes unknown pricing to correction. Verify relevant UI in G.4; don't claim known active bug without inspecting. |
| Initial saved-card renewal failure | Original real Stripe failure cause unknown; G.3.1 improved selection and retry, user passed subsequent acceptance. Preserve diagnostics and don't require stop/reentry on transient errors. |
| Application JSX runtime | Fixed per reproduced regression and user manual pass, not an outstanding bug. Preserve dev/build cache isolation. |
| Missing application card input | Fixed per user's G.3.3 retest. Implementation root cause and automated results unavailable here. |
| New application per-unit terms and discount invoice calculation | User-confirmed pass after corrections. Don't retest entire G.3 workflow by default. |
| Deferred pricing proposal continuation | G.3.1 reports implemented and regression-tested; not independently observed in user manual testing. |
| New-schema issuing/draft rebuild/due dates | G.3.1 reports tests and user passed draft discount check; full per-unit settlement not qualified. |
| Existing unrelated TypeScript/lint/test failures | Reports list shared table navigation, payments, loyalty, storefront checkout fixtures, some Hooks lint and layout-library/identity tests. Old application Phase D fixture failure corrected G.3.1; don't repeat it as active. Treat old diagnostics as historical, verify only if blocking current task. |
| G.5 new-model approval integration | Planned; G.3.2 deliberately hides unsupported legacy approval actions for per-unit obligations. |
| H authenticated continuation/retry | Planned; preserve unresolved Pecan reservation and existing reconciliation. |
| Production compliance/release | Not established by sandbox. Earlier audit raises agreement/consent copy and retention, cardholder/merchant authorization and MIT requirements, fee disclosures, jurisdiction/funding rules, Stripe account/loss/refund/dispute responsibilities, and provider access after closure. Confirm applicable requirements and live qualification before activation. No live release decision. |

## 10. EXACT next step: G.4 planning decisions still awaiting user input

Immediately before this handoff, the assistant outlined G.4 and asked the user to review four decisions. The user then requested this handoff instead of answering them. **No G.4 implementation prompt has been written or approved.** The next orchestrator should present/confirm the outstanding decisions A–D, then generate the G.4 prompt reflecting the answers. Do not treat recommendations as finalized requirements.

| Decision | Question asked | Assistant recommendation (not user-confirmed in latest exchange) |
|---|---|---|
| A. Collecting multiple outstanding invoices | If a vendor owes several unpaid invoices for the same occurrence, should Collect payment charge them together or each separately? | Combine eligible invoices into one Stripe transaction where practical to reduce repeated fixed fees; accurate individual settlement, reservation, fee and refund attribution required. If separate transactions chosen, retain clear review of exact charges. |
| B. Removing paid expenses | If two tables were paid and one later removed, should the system automatically refund the difference? | No automatic refund; identify overpayment and let manager use existing refund/adjustment workflow. Earlier user agreed paid removals use appropriate refund/adjustment, but automatic vs manual was left for confirmation. |
| C. Partially authorized expenses | Can the manager collect covered $50 (booth + table) while a separate $65 unapproved premium booth awaits approval? | Yes, separate covered/uncovered expenses with accurate invoice accounting. Await explicit decision on this mixed-expense behavior. |
| D. Additions after scheduled collection | If expenses are added after scheduled collection ran, should another automatic run occur? | Retain existing single scheduled run per occurrence; later additions require manager-initiated collection. This matches the earlier Phase F policy, but the latest planning asked for confirmation in G.4. |

After the user confirms or revises these:

1. Prepare a targeted G.4 implementation prompt based on §7 and the chosen A–D behavior, existing G.1 audit and actual G.3.3 source. Do not implement G.5 or H as unrelated scope. Financial changes justify necessary focused deeper investigation and concurrency/ledger/recovery tests, but avoid repeated broad audits.
2. Instruct the agent to inspect relevant allocation identity, invoice, agreement, authorization, payment journal, adjustment/refund, batch and scheduler paths. Identify any exact legacy blockers and schema constraints; design durable unit/tranche claims without inventing new unrelated infrastructure. Maintain legacy isolation and safe migration/cutover.
3. Implement shared pricing and accounting plus collection enablement only after all supported paths are safe. Preserve existing TEST/production gates, receipt and fee policies. No automated actual Stripe charges; fake provider/disposable tests for implementation. Prepare deterministic safe Boerne manual fixtures without changing historical paid/reserved records.
4. Request ONE report `farmers-market-platform-web/docs/MARKET_OFF_SESSION_PAYMENTS_PHASE_G4.md` containing implementation, architecture decisions, migration and actual test results, known limitations, exact manual fixtures/routes/credentials, full API/worker environment blocks and any scheduler-specific safe switch instructions. The filename is a proposed next report, not an existing file.
5. Review that report against the prompt and product rules; distinguish implemented, unimplemented, automated verification and manual testing. User will run the focused actual Stripe TEST walkthrough. On failures send targeted correction prompts rather than repeating broad testing. After G.4 acceptance, plan G.5 and then H.

## 11. Acceptance criteria (what counts as complete)

The overall feature is not complete merely because the G.3 agreement UI works. Criteria below summarize already agreed outcomes and the G.4 design/qualification needs; A–D variants are conditional on the user's pending decisions, not new requirements.

### Already manually qualified foundation

- Market-wide terms, independent booth types and rental rates, no quantity/aggregate authorization limits for new terms, per-booth flexibility and free rates, discounts applied to actual invoice draft; earlier consent/evidence preserved.
- Current-effective agreement applies to earlier eligible outstanding dates; changes in agreement do not reprice issued invoices or initiate payment.
- Automatic pricing amendment warning, price-increase/new-type proposals, five-minute consolidation, no decrease/restoration spam, notifications/Mailpit, flag precedence, clear agreement comparisons and history, single membership section.
- Owner can accept terms and reuse valid existing saved card; new applicant can see and authorize a card, submit, and obtain approved membership with effective terms; separate application approval. No actual charge during application or acceptance. G.3.3 details remain unreported, but user confirmed pending tests passed.
- Earlier legacy individual/bulk/scheduled collections successfully manually qualified before per-unit model. Do not confuse this with new-schema automatic settlement qualification.

### G.4 financial correctness and safety qualification

- At least two independently billable booths and multiple rental items covered by current terms can generate correct payable invoices without extra quantity-based approval. New increments after issuance/payment are charged only for genuine unpaid amounts, including repeated increases of the same rental type.
- Equivalent move/layout remap/repeated save produces no new expense; unpaid/paid upgrade and reductions behave as agreed in §7; issued invoices and paid evidence remain unchanged except supported ledger operations; refunds don't reopen claims. Actual discount, unit rate, applicable ceiling, currency, fee and remaining balance remain correct.
- Earlier outstanding confirmed dates use current per-unit authority, with historical references retained; missing/ambiguous historical evidence blocks rather than guessing. Legacy v1–v4 consent and old allowances remain protected; no migration fabricates authority or duplicates a payable expense.
- Individual, bulk and scheduled actions converge on common accounting and claim/dispatch checks. Apply decisions A–D after user confirmation. Multiple legitimate payments per occurrence allowed, but duplicate claims/charges impossible under concurrent paths, overlapping selections, retries, repeated edits, refunds, offline receipts, authorization changes, stale reviews and worker restarts. Exact amount and scope displayed in review.
- Persist reservations before provider I/O, validate current authority before dispatch, use original Stripe idempotency and evidence for uncertain recovery; no fresh payment while unresolved. Settlement records principal and applicable fees accurately, receipts once; correct invoice/payment history and original-route refunds. No unauthorized actual payment from assignment, acceptance, approval, catalog save or fixture creation.
- Focused tests for unit lineage, nonoverlap database guards, mixed old/new obligations, paid/unpaid additions/removal/upgrades, invoice lifecycle, discount math, partial offline receipts, concurrent individual/bulk/scheduled/checkout paths, stale authority and provider recovery; targeted builds/lint/typechecks. Relevant changed-code tests may use disposable databases and fake providers. Document actual results and any limitations; no requirement for full repository regression every phase.
- Integrated TEST manual verification with existing Boerne connection, known safe fixtures: actual individual incremental charge, bulk and intentional scheduled run as needed to qualify changed paths, verify Stripe/ledger/receipts and duplicate prevention. Scope walkthrough to new behavior, not all prior manual QA. No production enablement.

### Final feature completion (after G.5 and H)

- One-time and permanent approval UX for genuinely uncovered expenses is simple, owner consent binds exact evidence, no new quantity/aggregate limits; additional approvals no longer needed for legitimate covered units. G.5 and H planned functionality implemented and verified through appropriate focused tests and user manual QA.
- Failed/authentication-required/uncertain payment handling remains safe and usable, with H requirements finalized before implementation. Original provider operations and reservations reconciled; no unintentional repeated card charges.
- All agreed manual workflows remain functional, release security/consent/fee/provider/compliance qualification completed before any live rollout. Production activation is a separate explicit decision, not part of current implementation scope.

## 12. Relevant source files, reports and code entry points

### Repositories and development environment

- Web: `E:\coding\farmers-market-platform-web` (React admin, Astro storefront, shared UI and API packages).
- Backend: `E:\coding\farmers-market-platform` (Vendure/TypeScript/PostgreSQL/worker). Paths in reports usually relative to sibling repository. Current source is authoritative for implementation; listed paths are discovery starting points, not an exhaustive inventory or proof they haven't changed.
- Normal reports in `farmers-market-platform-web/docs/`.

### Report inventory (supplied source files)

| Report | Use |
|---|---|
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_A.md` | Original feature/security architecture audit, consent, Stripe/invoice paths and unresolved release/legal questions. Original roadmap superseded by later phases. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_A1.md` | Stripe credential isolation and direct-charge/cloning audit; earlier architecture context, not the current Express or consent implementation. |
| `STRIPE_EXPRESS_MIGRATION.md` | Current account model migration, SDK/API versions, readiness and historical route preservation. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_C.md` | Initial versioned financial agreement, pricing, lifecycle and invoice integration. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_C1.md` | Continuing commitments, legacy pricing and invoice fixes, wording, notices. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_C2.md` | Manager/vendor agreement UI and permissions. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_C3.md` | Manual/Automatic arrangement versions, switch effects and development gates. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_D.md` | Saved-card and separate consent implementation, eligibility and cleanup. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_D1.md` | Application setup, membership terms, owner authorization, activation and provider transaction correction. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_E1.md` | Individual collection, reservations, settlement, recovery and Boerne/invoice 234 investigation. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_E2.md` | Bulk checklist, batch worker, review/dispatch and result history. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_F.md` | Scheduled collection and final removal of vendor schedule consent; includes successful manual TEST result. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G.md` | Original additional charges, custom and supplemental invoice behavior; not manually qualified as a whole. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G1_AUDIT.md` | Crucial audit for G.4: existing mutable allocation identities, legacy keys, per-unit proposal and durable accounting recommendations; immediate UI corrections. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G2.md` | Authoritative booth types, mapping/conversion report and snapshots. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3.md` | v5 terms, pricing update worker, flags and collection gate. Some initial limitations fixed by later reports. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3_1.md` | Unified series, retry, application integration, actual discounts, due days, waiting proposal continuation. |
| `MARKET_OFF_SESSION_PAYMENTS_PHASE_G3_2.md` | Reproduced Vite runtime fix and additional-charge action eligibility. |

`MARKET_OFF_SESSION_PAYMENTS_PHASE_G3_3.md` was requested in the last correction prompt, but is **not among supplied reports**. Search the actual docs directory to find it; do not assume it exists. No separate Phase B report was supplied. Also consult existing `VENDOR_FLAGGING_AND_IDENTITY_MATCHING.md`, `COMPONENT_USAGE_GUIDE.md`, `UI_COMPONENTS.md`, Stripe invoice/adjustment/refund and application identity documentation when relevant in the codebase; these are referenced project documents, not additional inspected sources for this handoff.

### Backend entry points (relative to backend root)

`src/plugins/market-operations/` is the principal feature domain. Relevant files/symbols from the reports:

- `agreements.entities.ts`, `agreements.model.ts`, `agreement.service.ts`: `MarketBoothPricingCategory`, `MarketFinancialAgreement`, `MarketFinancialAgreementEvent`, `MarketBoothFinancialPolicy`, versioned `FinancialTerms` / `PerUnitFinancialTerms`, `FinancialAgreementService`, `agreementForParticipation`, `effectiveObligations`, `perUnitReview`, `refreshAgreementDrafts`, `saveCategory`, `propose` / `proposeForMembership` / activation.
- `entities.ts`, `service.ts`, `model.ts`, `booth-type-pricing.ts`, `payment-arrangement.ts`: layout save/publish, occurrence clone/remap, `assign`, `draftInvoiceTerms`, `requireCurrentDraft`, `rebuildInvoice`, `unitAssignmentPricing`, `boothSnapshotEvidence`, invoice lines, `MarketOccurrenceSpaceAssignment`, `MarketRentalAllocation`, `MarketPhysicalBooth`, `MarketPaymentArrangementVersion`. Occurrence layout remaps space ID; assignment snapshots preserve old rate. Rental allocation rows may be deleted/recreated; G.4 stable financial identity must survive this.
- `booth-payment-authorization.entities.ts` and existing `BoothPaymentAuthorizationService`: `MarketBoothCardSetup`, `MarketBoothPaymentAuthorization`, current authorization/consent/renewal, `eligibility`, collection gate, additional charge preview/validation. Inspect actual service file by symbol rather than assume filename.
- `additional-charge.entity.ts`, `additional-charge-pricing.ts`, `MarketAdditionalCharge`, `additionalChargeRequest`, `priceAdditionalCharge`: original G requests, supplemental links and evidence; schema-aware compatibility needed.
- `AutomaticCollectionBatchService`, scheduled task and scheduler records, current pricing update worker `market-financial-terms-updates`, `MarketVendorFlags.read`, `outstandingTerms`. Discover exact current files narrowly. `src/plugins/farmers-market/entities/market.entities.ts`: relevant market/layout/participation domain.
- `src/plugins/payments/invoice.service.ts`, `invoice-policy.ts`, `checkout-sdk.ts`, `stripe-transport.ts`, `contracts.ts`, `readiness.ts`, `account.service.ts`, `account-configuration.ts`, `onboarding.service.ts`, `production-policy.ts`, `api.ts`: existing invoice checkout, quote, ledger/payment reservation, direct charge, provider and recovery. `MarketPayment`, `MarketInvoiceAdjustment`, `MarketInvoiceRefund`, `automaticPlan` relevant to G.4. Do not introduce parallel ledger.
- `src/plugins/communications/automations/catalog.ts`, `intent.service.ts`, `eligibility.service.ts`: existing transactional notifications. `vendure-config.ts` feature gates and worker registration.
- `test/market-operations/financial-agreements.ts`, `financial-activation.ts`, `tsconfig.json` and existing focused package scripts. Use `test:financial-terms-g3`, `test:financial-agreements`, `test:applications:phase-d`, `test:occurrence-layouts`, `test:market-vendor-flags`, `test:stripe-connect:invoice-lifecycle` as relevant; inspect exact current scripts. Don't run all suites indiscriminately.

### Web entry points (relative to web root)

- `apps/admin/src/market/phase14/`: `Assignments.tsx`, `Layouts.tsx`, `LayoutSmartTools.tsx`, `BoothDetailsFields.tsx`, `BoothPricing.tsx`, `Rentals.tsx`, `ApplicationBuilder.tsx`, `MembershipBoothFees.tsx`, `BoothFees.tsx`, `InvoiceDialog.tsx`, `InvoiceActions.tsx` (`MoneyRows`), `AutomaticCollection.tsx`, `OccurrencePaymentCollection.tsx`, `AdditionalCharges.tsx`. Relevant shared components/symbols include `BoothTypePicker`, `FinancialTermsProposalDialog`, `PricingUpdateConfirmation`, `ChargeRequestDialog`, `PermanentChargeDialog`, `FinancialAgreementDropdown`, `BoothCardAuthorization`. Some historical components are no longer rendered; inspect current source.
- `apps/admin/src/vendor/`: `MarketDetail.tsx`, `application-booth-fees.tsx`, `AcceptFinancialTerms.tsx`, `AcceptFinancialTermsDialog`, `VendorAdditionalCharges`. Existing flag glyph/style, vendor directory `vendors.tsx`, private notes and effective display filter.
- `packages/ui/src/FinancialTerms.tsx`: shared `FinancialTermsSummary` and `FinancialTermsChanges`; shared Dialog, FarmstandButton/Table/Panel, Select/Dropdown, Alert, Checkbox and existing money styles. Preserve established UI.
- `packages/api/src/financial-agreements.ts`, `additional-charges.ts`, `market-operations.ts`, `booth-invoice.ts`: shared types and commands including `FINANCIAL_TERMS_PREVIEW`, `PRICING_CHANGE`, `SAVE_BOOTH_CATEGORY`, `SAVE_RENTAL`, `BOOTH_PAYMENT_PREVIEW`, `BOOTH_PAYMENT_RENEW`, `PREVIEW_ADDITIONAL_CHARGE`, `SEND_ADDITIONAL_CHARGE`. `SAVE_LAYOUT`, `PUBLISH_LAYOUT`, application/participation approval paths relevant to legitimate allocation creation.
- `apps/storefront/`: `MarketApplication.tsx`, `ApplicationFlow.tsx`, `MarketCartLink.tsx`, existing card setup components and applicant API route; `config.ts` (isolated dev cache); `scripts/test-storefront-jsx-runtime.ts` at web root. Do not regress G.3.2 or G.3.3.
- Focused web tests e.g. `tests/financial-terms-g3.test.tsx`, `tests/additional-charge-approvals.test.tsx`, `tests/assignments-workspace.test.tsx`, `tests/booth-fees-admin-phase-c.test.tsx`, `tests/booth-payment-method.test.tsx`, `tests/invoice-adjustments-refunds.test.tsx`, existing bulk/schedule and application tests.

### Relevant migrations already reported

Do not edit applied migrations; add forward-only migrations. Report names/IDs provide lookup keys. Earlier reports document other foundational migrations; use actual migration history as authoritative, especially G.2 and G.3.3.

| Migration | Purpose |
|---|---|
| `1801000000000-StripeExpressAccounts` | Express account migration, route/sharing provenance, historical guards. |
| `MarketPaymentArrangement1801400000000` | Append-only payment arrangement versions. |
| `1801800000000-FinancialActivationAwaitingAuthorization` | Activation requires verified card consent. |
| `1801900000000-AutomaticInvoiceCollection.ts` | Durable individual reservation/allowance. |
| `1802000000000-AutomaticCollectionBatch.ts` | Batch coordination. |
| `1802100000000-ScheduledPaymentCollection` | Scheduler. |
| `1802200000000-RetireScheduledCollectionConsent` | Remove separate vendor schedule consent, preserve history. |
| `1802300000000-MarketAdditionalCharges.ts` | Original G request/expense/invoice linkage. |
| `1802400000000-ProtectAdditionalChargeInvoiceEvidence.ts` | Immutable supplemental and authorization evidence. |
| G.2 migration and guarded conversion | Applied locally per G.2; exact migration ID not established in handoff. |
| `1802600000000-MarketWidePerUnitTerms.ts` | Proposal source and durable pricing update rows. |
| `PendingApplicationCardRenewal1802700000000` | Staged application card reuse. |
| `ResumeWaitingFinancialTermsUpdates1802800000000` | Requeue deferred amendments. |

G.3.1 reports its two migrations applied. G.3.2 no migration. G.3.3 migration status unknown (no report). Before G.4, inspect guarded migration status, do not reset data or infer all current migrations applied.

## 13. Integrated development and manual QA context

Use the primary populated development database **`vendure_demo_market_ops`** for manual testing. User specifically wants **Boerne Farmers Market reused for all payment testing** (market 2, channel 26, America/Chicago, existing Stripe Express TEST account, previously reported account generation 2 and automatic arrangement version 1). No new market or Stripe connected account. Reinspect live demo state before fixture preparation; IDs and current amounts below are historical anchors, not assertions of current state after the user completed G.3.3. Never overwrite consent, reset payment history, disturb unresolved reservations, or curate Manna Roots/established manager accounts for unrelated tests.

### Known local test accounts and useful financial anchors

These are intentionally local demo credentials from implementation reports; never reuse in production. Shared storefront/admin authentication means changing login switches both sessions. Use dedicated accounts for new data; prefer existing dedicated accounts when appropriate without overwriting their history.

| Account | Local login | Local password / identifiers |
|---|---|---|
| Boerne manager | `boerne.manager@example.test` | `local-identity-regression-only-password`; market channel 26 |
| Guadalupe Greens | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026`; vendor 86, channel 150, membership 116 |
| Cypress Hollow Honey | `booth-fees.fresh@example.test` | `Booth-Fees-Local-Only!2026`; vendor 85, channel 149, membership 118 |
| Sycamore Creek Farm | `d1.member@example.test` | `Booth-Fees-Local-Only!2026`; vendor 93, channel 159, membership 122 |
| Pecan Hollow | `d1.cards@example.test` | `Booth-Fees-Local-Only!2026`; vendor 94, channel 160, membership 123 |
| Texas Wild Seafood Demo | `texas.wild@example.test` | `local-identity-regression-only-password`; G.3.3 application test passed; inspect actual new membership/application IDs |

Additional history to protect and inspect if relevant:

- Guadalupe's Dec 19 occurrence 166, draft invoice 230: originally $40 booth + $10 table = $50; G.3.1 $48 expected and user passed, G.3.2 read-only inspection found $47 under agreement 29. Do not revert amount to match old report. Its old paid invoice 238 (Dec 26 occurrence 171) $45 under agreement 20 remains historical. Prior application 89/agreement 1 and active membership series caused duplicate sections, now corrected. Guadalupe had manual Orange and negotiated discounts; current state may have changed during manual tests.
- Cypress membership 118: earlier agreement 21 and paid invoice 239, $45 (occurrence 171); original G allocated two tables at $10 each, not established as manually paid. Do not infer outstanding/settled units from current allocations alone.
- Sycamore membership 122: agreement 23 v4, auth v2 previously reported, saved TEST card ending 4242. Invoice 241 for occurrence 170 (Dec 12) $45 settled through scheduled run, gross $48.98. Old invoice 240/occurrence 171 under agreement 22 v3 not eligible due to earlier agreement mismatch; preserve. Original G D1 booth $70 on occurrence 166/168 assignments 253/254; proposal 24 was pending/yellow at G.3.1 inspection. Later state unknown.
- Pecan membership 123: invoice 234 refunded, invoice 235 included $20 offline and $25 automatic principal, invoice 236 had unresolved authentication reservation (occurrence 168), invoice 237 canceled decline attempt. **Do not alter invoice 236 or its reservation.** Use a dedicated fresh case for H later if needed.
- Hill Country Kettle Corn membership 117 has historical terms/invoice 232; Bluebonnet applicant `d1.applicant@example.test` previously no membership. Reinspect before reusing. Manna Roots must remain clean for end-to-end tests from scratch.
- Boerne occurrence 171 (Dec 26, 9–2) and occurrence 167 (Dec 26, 9–1) are different sessions, not interchangeable. Preserve occurrence ID identity. December 19 = 166; January 2 = 168. G.2 fixture Jan 16, 2027 = 179, layout 74. G.3 created test booth type 23 ($50 initially) and canopy option 25 ($20 initially); manual tests changed these and created premium type; read current rates. Do not create broad market catalog amendments or modify consent merely to prepare fixtures.

Useful routes (verify current UI routes in source as necessary):

- Manager settings: `http://localhost:4322/market/settings/payments?channel=26`
- Vendor directory: `http://localhost:4322/market/vendors?channel=26`
- Manager Guadalupe membership: `http://localhost:4322/market/vendors/memberships/116?channel=26#booth-fees`
- Vendor Guadalupe membership: `http://localhost:4322/vendor/markets/116?channel=150#booth-fees`
- Booth types: `http://localhost:4322/market/rentals/booth-pricing?channel=26`; rentals: `http://localhost:4322/market/rentals?channel=26`
- Assignments: `http://localhost:4322/market/assignments/166?channel=26`; occurrence detail: `http://localhost:4322/market/occurrences/166?channel=26`
- Invoice list: `http://localhost:4322/market/finances/invoices?occurrence=166&channel=26`
- Application submissions: `http://localhost:4322/market/application-submissions?channel=26`
- Boerne application: `http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9`
- Vendor Markets: `http://localhost:4322/vendor/markets`; Mailpit: `http://127.0.0.1:8025`

### Last documented safe startup configuration (G.3.2; no money movement)

User explicitly requires **complete copy-and-paste API and worker environment blocks in every testing phase**, even when unchanged. Include exact startup directory/command, migrations/fixtures status, other terminal commands and test routes/credentials. Do not merely say “same settings as last time.” G.3.3 supplied no report; below is the last documented configuration and the G.3.3 prompt instructed the same safe settings. This is **not** the final G.4 TEST collection configuration.

API terminal:

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'false'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
$env:STRIPE_RECOVERY_ENABLED = 'true'
$env:DEMO_EMAIL_CAPTURE = 'true'
npm.cmd run demo:market-operations:serve
```

Worker terminal:

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'false'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
$env:DEMO_STRIPE_CONNECT_TEST = 'true'
$env:STRIPE_TEST_INVOICE_ENABLED = 'true'
$env:STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED = 'true'
$env:STRIPE_TEST_INVOICE_FEE_POLICY = 'booth-invoice-sandbox-5pct-v1'
$env:STRIPE_TEST_INVOICE_FEE_TAX_POLICY = 'EXPLICIT_NO_FEE_TAX_TEST'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
$env:STRIPE_RECOVERY_ENABLED = 'true'
$env:DEMO_EMAIL_CAPTURE = 'true'
npm.cmd run demo:market-operations:worker
```

Other terminals (one command block per terminal):

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:admin
```

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:storefront
```

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose --profile email-capture up -d --pull never mailpit
```

```powershell
stripe listen --latest --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

Guarded migration command from web root: `npm.cmd run demo:market-operations:migrate`. Do not run reset/seed commands. G.3.1 migrations already applied per report; verify new G.4 requirements. Card setup/renewal can verify directly without Stripe CLI, but collection/webhook qualification should follow existing TEST listener setup. Mailpit SMTP 1025; pricing update worker requires automatic payments flag (not scheduled collection flag). Keep existing secrets in ignored backend `.env.demo-market-operations` and web `.env` (Stripe TEST keys, webhook signing secrets, configured account bridge/origins, separate SaaS keys, etc.). Do not paste or reproduce secrets in reports/prompts.

For intentional G.4 TEST payment walkthrough, the previously qualified E/F configuration used `DEMO_MARKET_AUTOMATIC_COLLECTION='true'` and `STRIPE_COLLECTION_SUSPENDED='false'`; keep `DEMO_MARKET_PAYMENT_AUTOMATION='false'` until deliberately testing isolated schedule. These are prior known settings, **not a command to enable collection now**. Verify any new G.4 gates and actual safe fixture state, then provide full blocks with correct values for each scenario. Disable/inspect Boerne market schedule and isolate relevant date(s) before starting a scheduled test; turn it off afterward. No unintended charges to existing vendors. The user expects to perform real Stripe TEST payment QA, not the coding agent.

Standard Stripe TEST card 4242 4242 4242 4242, expiry 12/35, CVC 123, ZIP 78006. Earlier decline-after-setup card 4000 0000 0000 0341 and authentication-required 4000 0027 6000 3184 used in prior phases; do not recreate unresolved tests or claim these scenarios qualified for new terms before G.4/H testing. Never use actual card details.

## 14. Working conventions for the incoming orchestrator

User primarily uses ChatGPT to plan features, review implementation reports and generate prompts pasted into a coding agent. They prefer the following workflow:

- Plan and settle product decisions first when requested, then write the implementation prompt. Do not prematurely build future phases or reopen already accepted product decisions. Refer generically to the coding agent, not by a specific agent brand.
- Scope prompts to relevant files/services/docs; reuse existing architecture, permissions and shared components. No broad “review everything”, platform-wide cleanup, dependency updates, architectural rewrites or unrelated formatting. For financial authorization and payment changes, necessary deep targeted safety investigation and tests are justified.
- No screenshots, browser previews, automated navigation, desktop/mobile visual sweeps or proof artifacts by default. User performs manual UI QA. Code-level comparison and focused tests are preferred; visual verification only if explicitly requested or truly necessary.
- Run focused automated tests, scoped lint/typecheck/format/build after implementation stabilizes. Fix new failures and rerun relevant tests. Report unrelated pre-existing failures without repairing or repeatedly retesting them unless blocking. Full regression suites reserved for major milestones/explicit requests, not routine every phase.
- Normally one consolidated Markdown implementation report in web `docs/`, with summary, architecture choices, migrations, automated results, manual steps, known limits and intentionally deferred work. When reviewing reports, explicitly separate what was implemented, what was requested but missed, tests actually run, and next manual actions. Don't mistake a fake provider test or build for a real Stripe/browser result.
- Integrated manual fixtures must be deterministic, idempotent, narrowly scoped and non-destructive. Dedicated test users/vendors/markets when necessary; for this payment feature always reuse Boerne and existing connection, not new market/account. Preserve clean Manna Roots and established accounts. No fake acceptance, modified permissions for convenience, history resets or broad notification side effects. Automated tests may use disposable databases.
- Group manual instructions by login; provide exact routes, known test data, credentials, expected results, safe setup/migration commands and **complete API/worker environment blocks every time**. Avoid repeating passed manual QA unless the new change genuinely requires it. Use real sandbox payments only during appropriate user manual qualification.
- Call out uncertainty, unresolved blockers and choices not explicitly approved. Do not make assumptions about completion based on report titles. In particular G.4 A–D remain awaiting answers.

## 15. Explicit non-goals / rejected approaches and rationale

- **Occurrence-bound agreements, quantity-based consent, one ordinary charge per date as future product rule:** too restrictive for assigning more booths/rentals. New authority is market-wide per unit; preserve old consent and durable anti-duplication only, not arbitrary product limits.
- **Optional aggregate spending cap:** user rejected it because it undermines the flexibility of the redesign. Legitimate allocations/ledger/permissions/provider safeguards, not another aggregate consent cap, control collections.
- **Individual booth price overrides, copied types with linked rates, separate financial catalog:** rejected in favor of independent authoritative types and stable identity; simplifies rate authority and avoids hidden overrides.
- **Automatically amending terms on price decreases:** rejected to support temporary weekend promotions and avoid unnecessary acceptance requests. Preserve accepted baseline and negotiated discounts.
- **Separate vendor scheduler consent or schedule display:** removed in Phase F; scheduling is manager-only and existing general payment authorization covers it. Do not add a third payment arrangement.
- **Extra approval buttons on membership, complex expense selection dialogues, full future quantity-based amendment:** user rejected original G UX; use context-specific requests, existing proposal action and simpler exact maximum changes in G.5. Approval concerns charging saved card, not permission to issue invoice.
- **Card reentry for every agreement amendment:** unnecessary friction; reuse verified saved instrument with fresh consent. Do not bypass verification, force withdrawal on transient error or create separate Stripe integration.
- **Overwriting older terms/invoices, migrating consent in place, reopening refunded allowances:** undermines auditability/financial safety. Keep immutable records, explicit transition, stable unit identity and current authorization separately.
- **Enable new per-unit collection before incremental accounting:** explicitly deferred to G.4 because removing legacy limits without exclusive unit accounting risks duplicate charges.
- **Guessing the G.3.3 fix, original renewal error or future G.4 grouping behavior:** not supported by available evidence. Inspect source/report or obtain user's decision; don't fill gaps.

---

**Handoff end state:** G.3.3 manual tests passed. G.4 planning awaits A–D. The new orchestrator should use the existing codebases and reports to continue from that point, not reimplement the agreement system or prematurely enable collection.
