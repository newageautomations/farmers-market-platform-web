# Phase C: Market booth pricing and immutable financial agreements

Date: December 5, 2026

## Summary

Phase C lets a market price its booths and record what a vendor agreed to pay.

- **Booth types.** Managers keep reusable booth types, each with a price per market date in integer minor units. A booth type can be free.
- **Choosing and accepting.** Applicants choose a booth type on the application form and review a full, server-calculated statement of fees and terms. The business owner then accepts the fees with a separate checkbox.
- **Agreements.** The accepted statement is frozen as a versioned, hashed agreement that can never be edited. Later changes are made as amendments. The agreement in effect keeps applying until the owner accepts a replacement.
- **Invoices.** Booth invoices that the existing assignment flow creates now record which agreement version they came from.

Phase C does not charge anyone. It adds no SetupIntents, saved cards, automatic or off-session charges, scheduler, Stripe configuration, Stripe network calls or new fee. The existing online payment fee is only disclosed, as an estimate, on every statement of terms.

Repositories:

- Backend: `E:\coding\farmers-market-platform`, plugin `src/plugins/market-operations`.
- Web: `E:\coding\farmers-market-platform-web`.

## Data model

Migration `1801100000000-MarketFinancialAgreements` is additive. It creates four new tables, adds nullable columns and adds triggers.

| Table or column | Purpose | Database safeguards |
| --- | --- | --- |
| `market_booth_pricing_category` | A market's booth types: name, description, `priceMinor`, `currency`, `pricingBasis` (`PER_OCCURRENCE`), space requirements, optional width and depth, `status` (`ACTIVE`/`RETIRED`), `sortOrder`, `retiredAt` | Delete is refused (`BOOTH_CATEGORY_HISTORY_REQUIRED`). The market can't change. Active names are unique per market, case-insensitive. |
| `market_booth_financial_policy` | Versioned payment, due-days, cancellation and refund terms. Each save creates a new version. | Rows can't be updated or deleted. |
| `market_financial_agreement` | One agreement version per application: canonical `terms` snapshot, SHA-256 `contentHash`, `versionNumber`, `previousAgreementId`, `origin` (`APPLICATION`/`AMENDMENT`), `status`, proposer, reason, acceptance identity (`acceptedById`, `acceptedMembershipId`, `acceptedAt`, `acceptanceVersion`) | Delete is refused. Terms, hash and identity columns can't change. Acceptance fields can be written once. Status can only move along the lifecycle below. A partial unique index allows only one `PROPOSED` and only one `ACCEPTED`/`EFFECTIVE` agreement per application. |
| `market_financial_agreement_event` | Append-only lifecycle history | Rows can't be updated or deleted. |
| `market_application_submission.boothRequest` | The booth type the applicant requested | — |
| `market_invoice.agreementId`, `agreementContentHash` | Which agreement version priced the invoice | Can't be changed once an invoice has left `DRAFT`. |

Price changes to a booth type only affect quotes made after the change. Agreements copy every price into their own snapshot and never read the booth type table again.

## The terms snapshot

The server builds the terms with `agreements.model.ts` `buildTerms`. Browsers never send amounts. The schema is `market-booth-terms/v1`:

- **Parties:** market and vendor (business) names and ids, plus the application form name and version.
- **Dates:** the requested market dates, with dates and times.
- **Lines:** one `BOOTH` line for the booth type, and one `RENTAL` line for each requested rental.
  - Each line carries its unit price, quantity, basis (`PER_OCCURRENCE` or `ONE_TIME`), per-date amount, total amount and a fixed or estimated flag.
  - A line can carry a condition, for example "invoiced only for dates the market confirms".
  - Booth lines also carry the space requirements and dimensions.
- **Totals:** one-time total, per-date total, number of dates and grand total.
- **Payment:** payment terms, with the policy id and version, and due days.
- **Cancellation:** cancellation and refund terms.
- **Online payment fee:** shown as an estimate (see below).
- **Tax:** treatment `NOT_APPLIED`, stated in plain language.
- **Conditions:** the conditional statements, for example that fees apply only if participation is approved and dates are confirmed.
- **Acceptance:** the exact acceptance wording, its version (`2026-12-05`) and the statement that no payment method is authorized.

The hash is SHA-256 over canonical JSON, with keys sorted recursively. The quote returns it as `offerHash`, and the server recomputes it before it accepts.

### Online payment fee and tax

Every statement has an **Online payment fee** section, labelled **Estimate · only if you pay online**.

- **When it applies.** The fee is added to an invoice only if the vendor pays that invoice online by card. It is a 5% platform fee plus an estimated card-processing recovery of 2.9% + $0.30 on the amount being paid.
- **How it is calculated.** Each date's market fees are run through the existing `invoiceFee`, the same function that booth invoices use at payment. The snapshot stores the estimate for each date, plus a total.
- **What it is not.** The fee is not part of the market fees, and it doesn't apply when the vendor pays the market another way.
- **Other currencies.** Online payment isn't available for non-USD invoices, and the section says so.

Examples, using the fixture's data:

| Market fees per date | Estimated online fee | Paid online |
| --- | --- | --- |
| $40.00 (Standard) | $3.57 | $43.57 |
| $50.00 (Standard + one $10 table) | $4.38 | $54.38 |
| $70.00 (Double) | $6.01 | $76.01 |
| $0.00 (Free community table, no rentals) | none | $0.00 |

Tax isn't calculated (`NOT_APPLIED`). The statement says that no sales tax is added to the booth and rental fees or to the online payment fee.

## Lifecycle

```
PROPOSED ──owner accepts──▶ ACCEPTED ──market approves application──▶ EFFECTIVE
   │                          │   (if already approved: straight to EFFECTIVE)
   ├─owner declines─▶ DECLINED │
   └─market withdraws─▶ VOID   ├─application declined/withdrawn─▶ VOID
EFFECTIVE ──replacement accepted─▶ SUPERSEDED
EFFECTIVE ──application moved out of ACCEPTED─▶ CANCELLED
```

- **Original application.** The owner accepts the terms as part of submitting the application. This creates version 1 directly in `ACCEPTED`, and it becomes `EFFECTIVE` when the market approves the application.
- **Submission by a team member.** The application is submitted with version 1 in `PROPOSED`. The owner then accepts or declines it from the vendor application page.
- **Applicants without an account.** No business exists that could accept, so the fees are shown for information only.
  - Only the booth request is stored: type, price and offer hash, with `accepted: false`.
  - No agreement is created, and sending `accept: true` is refused with `FINANCIAL_ACCEPTANCE_REQUIRES_VENDOR_ACCOUNT`.
  - The manager can't propose fees for such an application either (`FINANCIAL_TERMS_REQUIRE_VENDOR_ACCOUNT`). An agreement needs an application made through a vendor account.
- **Amendments.** The manager proposes revised terms (`PROPOSE_FINANCIAL_TERMS`), and the owner sees a line-by-line diff with a signed difference.
  - The current agreement stays `ACCEPTED`/`EFFECTIVE` until the owner accepts. At that point the old version becomes `SUPERSEDED` in the same transaction.
  - Declining, or the manager withdrawing the proposal, leaves the current agreement unchanged.
  - There is only ever one pending proposal. Replacing it requires `expectedAgreementId`, which protects against stale proposals.
- **No manager acceptance.** Managers can't accept on anyone's behalf. No manager command accepts, and the trigger only allows acceptance fields to be written together with the `ACCEPTED`/`EFFECTIVE` transition, which the owner-only path performs.

### Guarantees

- **Server pricing.** The server recomputes every quote. Submitting with an `offerHash` that no longer matches the current offer fails with `FINANCIAL_OFFER_CHANGED`, and the form quotes again. The same happens when a booth type is retired (`BOOTH_CATEGORY_UNAVAILABLE`) or the acceptance wording changes (`FINANCIAL_ACCEPTANCE_OUTDATED`).
- **Acceptance checked on the server.** `accept` must be `true` and `acceptanceVersion` must match. Only an active `owner` membership of the business can accept: a lead or staff member gets `FINANCIAL_ACCEPTANCE_OWNER_REQUIRED`. The agreement records the user and membership.
- **Atomic and without duplicates.** The submission and its agreement are written in one transaction. Idempotent submission keys, and the unique pending/current indexes, prevent duplicate agreements.
- **Integrity.** Reading or invoicing an agreement re-hashes its terms. A mismatch raises `FINANCIAL_AGREEMENT_INTEGRITY`.

## Invoices and rentals

When the existing `ASSIGN` flow creates a draft booth invoice, `invoiceTerms` looks for the vendor's `EFFECTIVE` agreement that covers that date.

- **When one covers the date:** the invoice takes its booth and rental lines and prices from the agreement, and stores `agreementId` and `agreementContentHash`.
- **When none does:** the legacy pricing (the space fee) is used and the reference stays empty, so existing markets keep working.

Rentals are billed at the agreed price, up to the agreed quantity. If more rentals are allocated than were agreed, the extra quantity isn't billed and is reported as unbilled. If the assigned booth's type differs from the agreed type, that is reported as a mismatch, and the agreed price still applies.

Issued invoices can't be re-pointed to a different agreement.

The manager invoice dialog shows "Priced from booth fee agreement #N". Booth assignment never changes an agreed price.

## Future interface: `effectiveObligations`

`MarketFinancialAgreementService.effectiveObligations(ctx, { marketId, vendorId, occurrenceId? })` gives later phases one read-only place to learn what a vendor owes for each confirmed date. It is meant for invoice scheduling and off-session collection.

```ts
type EffectiveObligation = {
  agreementId: number;
  contentHash: string; // re-verified against the stored terms on every call
  versionNumber: number;
  submissionId: number;
  occurrenceId: number; // only dates the market has CONFIRMED for this application
  currency: string;
  lines: Array<{
    key: string;
    kind: 'BOOTH' | 'RENTAL';
    name: string;
    unitMinor: number;
    quantity: number;
    amountMinor: number;
  }>;
  amountMinor: number; // market fees for that date, excluding any online payment fee
};
```

The rules are:

- Only `EFFECTIVE` agreements are included.
- Dates that are not confirmed, or are covered by another application's approval, are left out.
- The method charges nothing and has no side effects.
- A future phase must still get separate payment authorization. Phase C's acceptance wording says that no payment method is saved and no automatic charges are authorized.

## API surface

### Manager

All manager actions go through `marketOperationsCommand(action, id?, expectedRevision?, data)` and are scoped to the manager's market channel.

| Action | Data | Permission |
| --- | --- | --- |
| `SAVE_BOOTH_CATEGORY` | `{details}` to create or edit, or `{status:'ACTIVE'\|'RETIRED'}`; `expectedRevision` when editing | ManageApplications |
| `REORDER_BOOTH_CATEGORIES` | `{order: id[]}` (the full order) | ManageApplications |
| `SAVE_BOOTH_FINANCIAL_POLICY` | `{paymentTerms, dueDays, cancellationTerms, refundTerms}`; `expectedRevision` = the current version, or 0 | ManageApplications |
| `PROPOSE_FINANCIAL_TERMS` | `{submissionId, categoryId, occurrenceIds, rentals, reason, expectedAgreementId}` | ManageApplications |
| `WITHDRAW_FINANCIAL_PROPOSAL` | `{agreementId, reason?}` | ManageApplications |

The form definition gains `boothCategoryIds`. Saving or publishing a form checks that each listed booth type is this market's and is active.

Layout spaces gain an optional `pricingCategoryId`, which is informational only. Layout publishing is unchanged.

Market reads return `boothCategories`, `boothFinancialPolicy` and `boothFinancialDefaults`. A submission's detail returns `financial` (booth, current, pending with diff, versions, invoices).

### Applicant

**Shop API:**

- `marketApplicationFinancialQuote(input)` quotes the terms.
- `submitMarketApplication` takes `financial {categoryId, offerHash, accept, acceptanceVersion}`.
- The storefront proxies the quote at `POST /api/market-application-quote`.

**Applicant actions** (`applicantApplicationCommand`):

- `QUOTE_FINANCIAL_TERMS`.
- `SAVE_DRAFT` with `boothCategoryId`.
- `SUBMIT_DRAFT` with `financial {offerHash, accept, acceptanceVersion}`.
- `ACCEPT_FINANCIAL_TERMS` `{id, agreementId, contentHash, acceptanceVersion}`, owner only.
- `DECLINE_FINANCIAL_TERMS` `{id, agreementId, contentHash, reason}`, owner only.

**Isolation:**

- Every read and command is scoped twice: by market (`marketId` from the channel, and each row's `marketId`) and by business (the applicant's vendor membership).
- Booth types and agreements of another market or business return not-found or forbidden.
- Customer UI imports only `@market/api` types and `@market/ui` components, and never imports admin services.

### Notifications

These go through the existing inbox (`inbox-registry`, `inbox-delivery-policy`, `inbox-projector`):

- `vendor.financial.terms.proposed`: sent to the owner. It links to `/vendor/applications/:id#booth-fees`.
- `market.financial.terms.decided`: sent to the managers when the owner accepts or declines.
- `vendor.financial.agreement.effective` and `market.financial.agreement.effective`.

Essential email continues to cover the existing application events.

## User interface

| Where | What | Files |
| --- | --- | --- |
| Market → Rental equipment → **Booth pricing** tab (`/market/rentals/booth-pricing`) | "Booth types" table: Free or price, Active/Retired badge, reorder, edit, retire and restore. Note that price changes spare accepted agreements. Booth fee payment and cancellation terms form. Online payment fee note. No new top-level navigation. | `apps/admin/src/market/phase14/BoothPricing.tsx`, `Rentals.tsx`, `OperationsRoutes.tsx`, `rentals.css` |
| Application builder | "Booth types and fees" panel. Booth step in the preview. "Booth fees" row in the publish summary. | `ApplicationBuilder.tsx` |
| Layout editor space inspector | Optional "Booth type" select | `BoothDetailsFields.tsx` |
| Manager application review | **Booth fees** panel: requested booth, current agreement, alerts when today's prices differ, agreed terms, pending proposal with diff and Withdraw, "Propose revised fees" dialog, history | `BoothFees.tsx`, `ApplicationReview.tsx` |
| Manager invoice dialog | Agreement reference | `InvoiceDialog.tsx`, `booth-invoices.css` |
| Storefront application (`/apply/<slug>`) | "Booth & fees" step: booth type tiles, live server quote. Review shows the full statement. Owner sees the acceptance checkbox, unchecked by default. A team member or anonymous applicant sees an explanation instead. | `apps/storefront/src/components/MarketApplication.tsx` |
| Vendor application page (`/vendor/applications/:id#booth-fees`) | **Booth fees** panel: agreement in effect, revised fees with diff, owner-only Accept/Decline, team-member notice | `apps/admin/src/vendor/application-booth-fees.tsx`, `application-detail.tsx` |

Shared components (`packages/ui/src/FinancialTerms.tsx`, `financial-terms.css`):

- `BoothCategoryChoice`
- `FinancialTermsSummary`
- `FinancialAcceptanceCheck`
- `FinancialTermsChanges`
- `formatMinorUnits`

They compose the existing Table, Alert, Check and Badge components, and the existing `.application-flow-date` tile. The reason a new component was needed is recorded in `UI_COMPONENTS.md`. Label/value rows use `dd { margin:0; align-self:center }` with `align-items:center`.

## Tests

The tests are targeted. As instructed, no browser automation or screenshots were used.

| Suite | Result |
| --- | --- |
| Backend `test/market-operations/financial-agreements.ts` | 12/12 pass. Covers categories, retire and no-delete, reorder, policy versions, quote and hash, stale offer, owner-only acceptance, lead refusal, atomic submit and duplicate key, amendments with diff, supersede, decline, withdraw, invoice references, triggers, cross-market and cross-vendor isolation, and `effectiveObligations`. |
| Backend `npm run build:server` and `tsc` | Pass |
| Web `tests/booth-fees-phase-c.test.tsx` | 4/4 pass |
| Web `tests/booth-fees-admin-phase-c.test.tsx` | 2/2 pass |

### Pre-existing failures, not caused by Phase C

- **Backend full `npm run build`** stops at the dashboard build because `APP_ENV` and `DEPLOYMENT_ENV` don't match in this shell. `build:server` succeeds.
- **Backend inbox suite** needs `FRONTEND_NO_EVIDENCE`. When it is set, the harness fails on a schema error in `relationshipConfig` (`Administrator.avatarId`).
- **Web `tests/market-applications.test.tsx`** has 3 failures on an "Action" column.
- **Web `tests/occurrence-layouts.test.tsx`** has 2 failures. They look for the "Physical booth identity" label, which the uncommitted `LayoutInspector` changes removed.
- **Web root `tsc`** reports existing errors in test fixtures ('SCHEDULE' mode, checkout fixtures), LoyaltyDashboard, table-navigation and scripts.

## Manual testing in `vendure_demo_market_ops`

### 1. Migrate and load the fixture

Both steps are non-destructive. From `E:\coding\farmers-market-platform-web`:

```powershell
npm run demo:market-operations:migrate
```

```powershell
npm run demo:market-operations:booth-pricing-fixtures
```

The migration only applies `MarketFinancialAgreements1801100000000`.

The fixture is `scripts/market-operations-demo/booth-pricing-fixture.ts` in the backend. It is idempotent: a second run gives identical output and row counts. It finds everything by name, key or email and only creates what is missing.

On the existing **Boerne Farmers Market** (market 2, channel 26), it adds:

**Booth types**

| Type | Price | Size |
| --- | --- | --- |
| Standard | $40 | 10×10 |
| Double | $70 | 20×10 |
| Food truck | $85 | vehicle pad |
| Free community table | $0 | — |

**Market data**

- A booth fee policy, payable in 7 days. Only created if Boerne has none.
- Four new Saturdays: Dec 19 and 26, 2026, and Jan 2 and 9, 2027.
- The existing $10 "Six-foot folding table" rental (id 6) is reused.
- The form "Booth fees application (Phase C demo)", published as public but not advertised, so Boerne's featured application is unchanged.
- The layout "Booth pricing demo stalls", with booths S1, S2, D1, T1 and C1 linked to booth types. Plans are added only for the four new dates.

**Businesses and accounts**

- Three new businesses and four new accounts.
- For the two pre-submitted businesses only, the manager waives Boerne's blocking Food Handler Certificate, through the documents workflow.

**What it leaves alone**

- Existing Boerne forms, layouts, plans, categories, rentals and requirements are never edited.
- Manna Roots is never touched.

### 2. Restart the demo backend

The backend and worker that are already running loaded code from before Phase C. The fixture's three inbox events are waiting in `platform_outbox_record` with state `pending`:

- two `market.financial.agreement.effective`
- one `market.financial.terms.proposed`

The restarted worker projects them into the inbox. Restart them, and the admin and storefront if they aren't running. From the web directory, each in its own terminal:

```powershell
npm run demo:market-operations:serve
```

```powershell
npm run demo:market-operations:worker
```

```powershell
npm run demo:market-operations:admin
```

```powershell
npm run demo:market-operations:storefront
```

### 3. Accounts

**Fixture accounts**

The password for all four is `Booth-Fees-Local-Only!2026`. It is local test data only and is also recorded as `boothFeesPassword` in the fixture.

| Account | Role | Business (vendor id / channel) | State |
| --- | --- | --- | --- |
| `booth-fees.fresh@example.test` | Owner | Cypress Hollow Honey (Phase C demo) (85 / 149) | No application yet |
| `booth-fees.accepted@example.test` | Owner | Guadalupe Greens (Phase C demo) (86 / 150) | Application 89 approved. Agreement v1 EFFECTIVE: Standard × Dec 19 + Dec 26, plus one table per date = $100.00. Dec 19 confirmed and assigned to S1, with draft invoice 230 for $50.00 → agreement #1. Dec 26 confirmed and not assigned. |
| `booth-fees.revised@example.test` | Owner | Hill Country Kettle Corn (Phase C demo) (87 / 151) | Application 90 approved. v1 EFFECTIVE: Standard × 3 dates = $120.00. v2 PROPOSED: Double × 3 dates = $210.00 (+$90.00), reason "We moved you to a double booth for the holiday markets." |
| `booth-fees.staff@example.test` | Team lead of Hill Country Kettle Corn | (87 / 151) | Can view and prepare; can't accept |

**Manager account**

| Account | Role |
| --- | --- |
| `boerne.manager@example.test` | Boerne manager |

Its password is the existing `demoPassword` in the backend's `scripts/market-operations-demo/environment.ts`.

The ids above come from the current test DB. The fixture prints them on every run.

### 4. Scenarios and expected results

**A. Manager pricing.** Sign in as the manager and open <http://localhost:4322/market/rentals/booth-pricing?channel=26>.

- The **Booth pricing** tab lists the four types, with Free shown for the community table.
- Edit Standard to $45. A warning says vendors who already accepted keep their price, and saving works.
- Set it back to $40.
- Retire, then restore, Food truck. Retired types can't be deleted.
- The up and down arrows reorder the types.
- The online payment fee note is visible.
- In the layout editor, a space inspector shows the optional **Booth type** select.

**B. Fresh applicant, owner acceptance.** Open <http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9>. Choose to apply with an account, sign in as `booth-fees.fresh@example.test` and pick Cypress Hollow Honey.

- **Booth & fees step:** choose **Standard**, tick Dec 19 and Dec 26, and add 1 folding table.
- The statement shows:
  - Booth $40.00 × 2 dates and table $10.00 × 2.
  - **Total market fees $100.00**, labelled per market date.
  - An **Online payment fee** section marked as an estimate: about $4.38 per invoice, $8.76 in total, only if paid online.
  - Tax not applied, with payment, cancellation and refund terms.
  - The note that no payment method is saved and no automatic charges are authorized.
- **Review:** the acceptance checkbox, with the exact required wording, is unchecked. Submitting without it is refused.
- Boerne's existing **Food Handler Certificate** requirement still applies, so upload one as usual. It isn't part of Phase C.
- After you submit, the manager review page shows the application with a **Booth fees** panel and agreement v1 **Accepted**. Approving the application makes it **Effective**.

**C. Stale offer.** Start scenario B, and before submitting, change the Standard price as the manager in another window.

- Submitting shows that the fees changed and re-quotes automatically.
- The checkbox is cleared and must be ticked again.
- Afterwards, set Standard back to $40.00 so the other scenarios match this guide.

**D. Accepted agreement and invoice.**

- **Vendor:** sign in as `booth-fees.accepted@example.test` and open <http://localhost:4322/vendor/applications/89?channel=150&account=1#booth-fees>. It shows **Effective** at $100.00 for 2 market dates. "Your agreed fees and terms" opens the frozen statement, including the online fee estimate.
- **Manager:** open <http://localhost:4322/market/application-submissions?channel=26&submission=89>. The Booth fees panel shows v1 Effective.
- **Invoice:** open <http://localhost:4322/market/assignments/166?channel=26>. The S1 invoice dialog shows $50.00 and "Priced from booth fee agreement #1".
- Assign Dec 26 to S2. The new draft invoice is also priced from agreement #1, even if the Standard price has changed since.

**E. Revised terms.** Sign in as `booth-fees.revised@example.test` and open <http://localhost:4322/vendor/applications/90?channel=151&account=1#booth-fees>. The inbox shows a "booth fees proposed" notice that links here.

- The page shows **Revised booth fees**, a change table with **+$90.00**, and a note that the current $120.00 agreement stays in effect until the owner accepts.
- The **Accept booth fees** button stays disabled until the checkbox is ticked.
- Accepting makes v2 Effective and v1 Superseded.
- Declining instead, with an optional reason, keeps v1 and marks v2 Declined.
- The manager's review page reflects either outcome, and the manager gets an inbox notice.

**F. Staff without authority.** Sign in as `booth-fees.staff@example.test` and open the same URL as scenario E (channel 151).

- The revised fees are visible, but there are no Accept or Decline buttons, only "Only the business owner can accept or decline booth fees."
- A direct `ACCEPT_FINANCIAL_TERMS` call is refused with `FINANCIAL_ACCEPTANCE_OWNER_REQUIRED`.

**G. Manager amendments.** On <http://localhost:4322/market/application-submissions?channel=26&submission=90>, the manager can:

- **Withdraw proposal:** v2 becomes Void and v1 stays Effective.
- **Propose revised fees:** choose a type, dates, rentals and a reason.
- **Replace proposal.**

The fixture proposes the scenario E amendment only once. After v2 is accepted, declined or withdrawn, re-running it leaves the history alone. To repeat scenario E, propose new fees from this page.

**H. Isolation.** As `booth-fees.fresh@example.test`, open `/vendor/applications/89?channel=150`, which belongs to another business. It is refused. Boerne's booth types never appear on another market's forms.

## Limitations and follow-ups

- **Unmet requirement: essential email.** Proposed, decided and effective booth fees reach the inbox, but they don't send an essential email yet. Adding one needs a new built-in operational purpose in the communications system:
  - recipient and content projections
  - templates
  - intent consumption, as `INVOICE_ISSUED` does

  This was not done in Phase C.
- **Builder preview.** The preview shows the booth step but doesn't request a live quote.
- **Assignment screen.** It doesn't yet show which agreement will price an invoice. The invoice dialog does.
- **Pricing basis.** Only per-market-date pricing (`PER_OCCURRENCE`) is supported for booth types. One-time lines are modelled in the snapshot for future use.
- **Online fee.** It stays an estimate until payment, and the exact amount is shown at checkout by the existing invoice payment flow.
