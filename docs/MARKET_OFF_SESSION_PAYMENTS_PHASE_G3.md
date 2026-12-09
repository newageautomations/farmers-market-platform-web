# Phase G.3 market-wide financial terms, per-unit pricing and automatic pricing amendments

**Rollout choice.** Market-wide per-unit terms (`market-financial-terms-v5`) start only when a manager proposes them with **Propose financial terms** and the business owner accepts them and authorizes payment. No migration, fixture or catalog save moves anyone onto the new terms. Vendors on earlier terms keep their existing evaluator, agreement hashes and supported collection until they accept. Saved-card collection under the new terms is blocked until Phase G.4 adds incremental unit accounting. Invoices are still sent for those vendors to pay.

## Implementation summary

| Area            | Implemented in G.3                                                                                                                                                                                   | Future work                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Terms           | Versioned per-unit schema: every active booth type and enabled rental at a per-unit rate. Vendor discounts, per-booth flexibility, free booths, and no quantity, total, payment-count or date limits | —                                       |
| Applicability   | The latest effective version governs all of the vendor's confirmed market dates. Issued invoices keep their agreement                                                                                | Collection of the new terms (G.4)       |
| Manager         | **Propose financial terms** with the full catalog, discounts and a before-and-after comparison. A read-only **Charges under the current terms** review                                               | —                                       |
| Catalog changes | Required acknowledgment. Durable five-minute consolidation in the worker. Automatic proposals only for qualifying changes                                                                            | —                                       |
| Vendor          | Accept the updated terms and authorize the saved card in one dialog, recorded as two separate pieces of evidence                                                                                     | —                                       |
| Flags           | Derived yellow condition for outstanding terms, below Red and Orange                                                                                                                                 | Yellow filter option in the vendor list |
| Collection      | Blocked with `PER_UNIT_COLLECTION_UNAVAILABLE` for vendors on the new terms                                                                                                                          | G.4                                     |

## New financial agreement schema

`PerUnitFinancialTerms` (`agreements.model.ts`, mirrored in `@market/api`) records:

- Market, business, currency and `coverage.scope = MARKET_WIDE`.
- `rates[]`, one entry per active booth type (`BOOTH:<id>`) and enabled rental (`RENTAL:<id>`). Each entry carries `sourceRevision`, name, description, `marketUnitMinor`, `discountMinor`, `unitMinor`, `maximumUnitMinor` and `free`. Booth entries also carry their space requirements.
- `flexibility`: the market's fixed or percentage booth allowance.
- `charges`: actual allocations, one charge per outstanding expense.
- Payment policy and timing, cancellation, the online payment fee estimate, tax and conditions.
- `acceptance.version = 2026-12-08-g3`.
- `transition`: when the terms replace older terms.

`FinancialTerms` is a discriminated union of the legacy and per-unit schemas. `isPerUnit`/`isPerUnitTerms` and `isPerUnitDiff` select the matching evaluator, view and diff. Per-unit agreements are written as immutable rows under the existing guard trigger, with `contentHash = termsHash(terms)` and optimistic `expectedContentHash`/`expectedAgreementId` checks.

### Per-unit booth and rental pricing

- **Booths.** Unit rate = market price − vendor discount. Maximum = unit rate + flexibility (fixed, or a percentage of the discounted rate), applied per booth.
- **Free booths.** A $0 booth type is free, has a $0 maximum and cannot take a discount.
- **Rentals.** Rentals have no flexibility: maximum = unit rate.
- **Floor.** A proposal never offers a market price below the rate a vendor already accepted or was offered for that type.
- **Owed amounts.** An amount owed always comes from the saved assignment or allocation evidence, never from the accepted rate.

### Vendor-specific discounts

Discounts are fixed dollar amounts per item (`{ key, discountMinor }`). Validation rejects:

- negative, malformed or duplicate entries;
- a discount for a type not in the catalog;
- a discount on a free booth;
- a discount larger than the market price.

Each of these returns `FINANCIAL_DISCOUNT_INVALID` or `FINANCIAL_DISCOUNT_TOO_LARGE`. An automatic update carries the vendor's existing discounts forward.

## Market-wide current-agreement applicability

`agreementForParticipation` gives the effective per-unit version precedence for every confirmed participation in the current payment arrangement, whenever the commitment was made. Older-terms evaluation is unchanged for vendors who have not moved.

`perUnitReview` drives the manager's **Charges under the current terms**. For each confirmed date it checks the assigned booths and rental items against the current rates and lists the issued invoices on that date. An invoice issued under earlier terms is marked "(earlier terms)".

A booth saved before booth type pricing has no rate evidence. Its type reference counts only when its saved price and currency exactly equal that type's market price in the terms (`boothSnapshotEvidence`). This is the same exact type-and-rate rule the G.2 conversion used. Otherwise the review shows **Type not recorded**. `boothSnapshotEvidence` also prices draft invoices (`unitAssignmentPricing`). A booth that is not within terms (type not recorded, type not covered, unknown price or above the maximum) gets no draft invoice lines: its placement is held with `FINANCIAL_APPROVAL_REQUIRED`. Issued invoices are never changed.

Draft (unissued) invoices follow the effective terms. When a per-unit version takes effect, `refreshAgreementDrafts` rebuilds the vendor's unissued drafts under it, billing the saved booth and rental amounts that are within terms.

### Distinguishing amount owed from authorization

Amounts owed come from assignment and allocation snapshots and issued invoices. The terms only decide whether an item is within the authorized maximum. Accepting a higher rate never raises an existing expense, and issued invoices are never repriced.

## Historical agreement compatibility

- Earlier schemas (v1–v4) keep their own evaluator, hash and acceptance version.
- A legacy-shaped proposal (with `categoryId`, `occurrenceIds`, `rentals` or `scope`) still uses the legacy path. This includes contextual amendments from additional charges.
- On activation, the vendor's earlier agreement in the same series becomes `SUPERSEDED` with its content, hash and acceptance evidence intact.
- Existing invoices, payments, refunds, authorizations, additional charges and scheduled-collection records are untouched.

## Application preference separation

New applications keep the existing quote and acceptance flow: booth type, dates and rental quantities. A manager moves an approved vendor to market-wide terms with **Propose financial terms**. Application preferences stay operational and are not financial limits on the new terms.

## Manager and vendor comparison interfaces

- **Propose financial terms** (`FinancialTermsProposalDialog` in `BoothFees.tsx`) replaces "Propose booth fees" on application and membership Booth fees.
  - It loads a server preview (`FINANCIAL_TERMS_PREVIEW`) listing every active booth type and enabled rental. A discount field per item shows the vendor's price.
  - **Review changes** re-prices after a discount edit. **Send to the owner** stays disabled until the shown preview matches the entered discounts.
  - It shows the price changes and the full terms. It has no quantity, date or scope controls.
  - It warns when a proposal is pending or accepted terms await authorization.
- The vendor's **Updated financial terms** panel and the shared `FinancialTermsSummary`/`FinancialTermsChanges` render per-unit terms as a price table.
  - Columns: market price, discount, vendor price and maximum.
  - The change table labels each item as New, Price increase, Price decrease, Removed or No change.
  - A transition note explains what the earlier quantity-based terms covered, and that more than one payment may be collected for a market date.
- Manager pages show "Sent automatically after a price change on …" for automatic proposals. A warning appears when a newer price change is waiting behind a manager proposal.

## Mandatory pricing change acknowledgment

A save qualifies when it adds an active type, raises a price, or restores a retired or disabled item, and at least one vendor on market-wide terms would get updated terms. Before the save, `PRICING_CHANGE` returns `qualifying`, `affectedVendors` and `requiresConfirmation`.

`PricingUpdateConfirmation` appears in these places:

- the booth type dialog, including restore;
- inline booth type creation in the shared and occurrence layout editors;
- the rental add and edit wizard.

It shows a warning that starts with the price change: "Price: $40.00 → $45.00." for an increase, "New price: …" for a new item, or "Price: …, available again." for a restore at the same price. A free price reads "Free". Then come the vendor count and the explanation: "They receive a notification and email after you finish making pricing changes. Each vendor keeps their current terms until they accept the update. Invoices already issued keep their amounts." Below it is the initially unchecked checkbox "I understand that this change will send updated financial terms to affected vendors." Save stays disabled until the box is checked. The acknowledgment is bound to the exact price and resets on any material edit.

The server enforces it again. A qualifying save without `financialTermsUpdate: { confirmed: true, priceMinor }` for exactly that price is refused with `FINANCIAL_TERMS_UPDATE_CONFIRMATION_REQUIRED`. The dialog then turns the acknowledgment on. After a qualifying save the manager sees "Prices updated. Affected vendors will receive updated financial terms shortly."

## Automatic proposal triggers and price decreases

These trigger an automatic proposal for each enrolled vendor:

- a new active booth type or rental;
- a price increase;
- restoring a retired booth type or a disabled rental.

These never trigger one:

- decreases;
- renames and other non-financial edits;
- inactive drafts;
- restoring a rate the vendor already accepted or was already offered.

A decrease saves at once. The lower market rate applies to new allocations, and accepted terms are unchanged. Raising the price back to the accepted rate needs no acknowledgment and sends nothing. Manual-invoicing markets and vendors still on earlier terms are never counted.

## Five-minute consolidation

A qualifying save writes or extends the market's single `PENDING` `market_financial_terms_update` row in the same locked transaction. Each change restarts the five-minute period. A unique partial index keeps one pending row per market.

The `market-financial-terms-updates` scheduled task runs every minute in the worker and is registered when automatic payments are available (`DEMO_MARKET_AUTOMATIC_PAYMENTS`). It claims due rows under the market lock and completes them in the same transaction. A restart therefore repeats nothing that committed, and a concurrent worker finds the row completed. Each enrolled vendor gets at most one proposal per update, with `proposalSource = PRICING_UPDATE`.

## Proposal supersession and conflict handling

- **Pending automatic proposals.** A new automatic update supersedes a vendor's pending automatic proposal.
- **Manager proposals and awaiting authorization.** The update never replaces a pending manager proposal or accepted terms awaiting authorization. Those vendors are recorded as `waiting`, and the manager sees that a price change is waiting.
- **Unchanged terms.** Terms identical to the effective version, or to a version the vendor already declined, are not resent (`unchanged`). A later new increase sends again.
- **Manual replacement.** A manager proposal replaces a pending automatic one through the normal `expectedAgreementId` check.

## Saved-card reuse and agreement activation

`AcceptFinancialTermsDialog` (vendor Booth fees) works in two steps:

1. It reads `BOOTH_PAYMENT_PREVIEW`. When the saved card can be reused, it shows the card and two checkboxes: the authorization disclosure and the cardholder confirmation.
2. **Accept and authorize** records the acceptance (`ACCEPT_*_FINANCIAL_TERMS` with `acceptanceVersion 2026-12-08-g3`). It then records `BOOTH_PAYMENT_RENEW`, which reuses the saved card and only re-reads its Stripe TEST SetupIntent.

The two are separate commands and separate evidence. If renewal fails, the acceptance stays saved and the earlier terms stay in effect, and the owner can authorize later from Payment method.

The terms become effective only after acceptance and a verified authorization. Acceptance never charges anything.

## Automatic yellow flag architecture and precedence

`outstandingTerms` derives, per market, each vendor's latest outstanding reason in the current arrangement:

- `AWAITING_ACCEPTANCE`: proposed;
- `DECLINED`: the latest version was declined;
- `AUTHORIZATION_REQUIRED`: accepted but not authorized.

`MarketVendorFlags.read` adds it as `financial`. It is never stored, never changes a manual flag, reason or note, is isolated to its market and is not shown to vendors.

Display precedence (`displayFlag`) is: Red (stored `BLACK`) > Orange (stored `RED`) > yellow > Green > Unflagged. The tooltip lists both the manual flag and the financial reason, and the flag form explains the automatic condition. Yellow covers outstanding terms of any schema in the current arrangement. On Boerne, Sycamore's existing Phase G proposal 24 therefore shows yellow today.

## Existing shared components and services reused

- **Frontend.** Shared Dialog, Alert, Checkbox, `Check animated`, Badge, Panel, Spinner, FarmstandButton, FarmstandTable, Dropdown and Control. Also `FinancialTermsSummary`/`FinancialTermsChanges` and the vendor flag glyph and control.
- **New components**, each documented in its file:
  - `FinancialTermsProposalDialog`: the legacy dialog edits one booth type, dates and quantities.
  - `PricingUpdateConfirmation`: no component asked for a server-checked acknowledgment.
  - `AcceptFinancialTermsDialog`: neither existing dialog handled a partial result.
  - `UnitReview`.
- **Styles.** The new label/value rows use the existing `.financial-terms-rows` styles, whose `dd` already has `margin: 0; align-self: center` with `align-items: center`. Their alignment was not checked in a browser in this phase.
- **Backend.** `FinancialAgreementService`, the immutable agreement rows and events, `BoothPaymentAuthorizationService`, the transactional outbox and communications pipeline, `MarketVendorFlags`, Vendure `ScheduledTask` and the existing catalog save boundary.
- **Notifications.** These reuse the financial agreement messages with "financial terms" wording:
  - "Review financial terms from Boerne Farmers Market";
  - "Boerne Farmers Market has updated its financial terms" (automatic);
  - accepted, declined, in effect, and payment authorization required.

## Database migrations

`1802600000000-MarketWidePerUnitTerms.ts` is additive:

- `market_financial_agreement."proposalSource"` (`MANAGER` | `PRICING_UPDATE`, default `MANAGER`, covered by the existing immutability guard);
- the `market_financial_terms_update` table;
- one pending row per market, and a due index.

No applied migration was changed. It was applied to `vendure_demo_market_ops` with `npm.cmd run demo:market-operations:migrate` on 2026-12-08 and verified with no migrations pending. No reset, seed or data rewrite was performed.

## Focused automated verification and actual results

| Check                                                                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test:financial-terms-g3` (new, guarded disposable DB, fake card provider) | 11/11 groups passed. Coverage: per-unit rates and older booth evidence; manager preview, discounts, validation and proposal with email; acceptance with separate card renewal and earlier terms kept until then; collection blocked; acknowledgment for the exact price; decrease, rename and rental joining one window; concurrent workers writing one proposal; yellow precedence, market isolation and vendor denial; decline, unchanged and resend; manual proposals not replaced; new type and restore; manual-invoicing market untouched |
| `test:financial-agreements`                                                | 26/26 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `test:market-vendor-flags`                                                 | 3/3 groups passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `test:occurrence-layouts`                                                  | 5/5 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `financial-activation.ts`                                                  | 4/4 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `test:applications:phase-d`                                                | Fails at "operational dates and active booth assignments" with `INVALID_BOOTH_PRICING_INPUT`. Its fixture sends a raw `feeMinor` on a new layout booth, which G.2's `booth-type-pricing.ts` rejects. That file and that test were not changed in G.3. This is a pre-existing G.2 gap                                                                                                                                                                                                                                                           |
| Frontend Vitest                                                            | `financial-terms-g3.test.tsx` 7/7 (new). 12 related files, 94/94 tests: booth fees (manager and vendor), rentals, vendor flags, vendor market detail, additional charges, application review, invoices and overview. `booth-fees-admin-phase-c` now drives the new proposal dialog                                                                                                                                                                                                                                                             |
| Scoped lint and Prettier                                                   | Clean on all touched files, except existing `readAllPages` hook errors in `vendors.tsx`, which G.3 did not touch                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Web `tsc`                                                                  | No new diagnostics in `apps/` or `packages/`. Existing errors remain in test fixtures, for example the `automaticPaymentLimits` fixture shape in `booth-fees-admin-phase-c.test.tsx`, plus the known table navigation, payments and loyalty errors                                                                                                                                                                                                                                                                                             |
| Builds                                                                     | Admin build passed (rerun after the price-line change). Backend `build:server` passed                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

`layout-library.test.tsx` still has its 2 existing failures, listed in the G.2 report. No browser preview, screenshot, Stripe charge or full regression suite was run.

## Integrated Boerne fixture preparation

`npm.cmd run demo:market-operations:phase-g3-fixtures` (`phase-g3-fixtures.ts`) is a guarded preflight. It sends no terms, accepts nothing, touches no agreement or card record and moves no money. It requires `STRIPE_COLLECTION_SUSPENDED=true` and the demo DB, and keeps Boerne's scheduled collection off.

It also creates the dedicated **G.3 Test booth** (booth type 23, $50.00) and **G.3 Test canopy** (rental 25, $20.00), but only while no Boerne vendor is on market-wide terms. Walkthrough price changes therefore never alter what other Boerne vendors pay. It never writes an existing price.

It has run four times. The last two used the full API environment block below, and only the first run created anything. Current state:

- Boerne (market 2, channel 26) is on Automatic payments, version 1. Scheduled collection is off, and the Stripe Express TEST account readiness reported no blocking reasons.
- No vendor is on market-wide terms, so a price change currently affects 0 vendors.
- **Guadalupe Greens** (membership 116) is the walkthrough vendor.
  - Agreement 20 v1 (earlier terms) is in effect, with a saved TEST card ending 4242 and nothing pending.
  - A proposal preview lists 27 items (15 booth types, 12 rentals) with fixed $5.00 booth flexibility.
- **Cypress Hollow Honey** (membership 118) stays on its agreement 21 (earlier terms), with card 4242, for scenario H.
- **Scenario F expense.** Guadalupe's unpaid draft invoice 230 is for Dec 19 (occurrence 166, confirmed participation 347). It covers booth S1 at $40.00 plus one Six-foot folding table at $10.00, $50.00 in total, under agreement 1 (an earlier application-based series). The pre-G.2 S1 snapshot references Standard at the matching $40.00, and the table is $10.00. Both review as **Within terms** under the proposed terms.
- **Guadalupe's other dates.** Dec 10 (occurrence 165) and the first Dec 26 date (167) are confirmed with nothing assigned. The second Dec 26 date (171) has booth A02 ($45.00, no recorded type) with paid invoice 238 under agreement 20.
- **Left alone.**
  - Sycamore (122), whose Phase G proposal 24 is pending and already shows yellow.
  - Pecan Hollow (123), whose invoice 236 keeps its authentication reservation.
  - Hill Country Kettle Corn.
  - Manna Roots.

## Complete environment and startup instructions

Migrations are already applied and the fixture is prepared. Stop any running demo API and worker and restart them with the blocks below: they must load the G.3 code and these settings. Keep collection suspended for the whole walkthrough, because no scenario needs a payment.

Keep these existing secret settings only in the ignored backend `E:\coding\farmers-market-platform\.env.demo-market-operations`. Never paste them into a terminal:

- Stripe: `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_CLIENT_ID`, `STRIPE_TEST_PLATFORM_ACCOUNT_ID`, `STRIPE_TEST_CONNECTED_WEBHOOK_SECRETS`, `STRIPE_TEST_PLATFORM_WEBHOOK_SECRETS`, `STRIPE_TEST_REDIRECT_URI`, `STRIPE_SETTINGS_ORIGIN`, `STRIPE_TEST_PUBLISHABLE_KEY`.
- QuickBooks: the `QBO_*` settings.
- Platform billing: the `SAAS_STRIPE_TEST_*` settings.
- Email credits: the existing `DEMO_EMAIL_CREDIT_*` settings.

The web root's ignored `.env` keeps `PLATFORM_ACCOUNT_BRIDGE_KEY` and the account origins. G.3 adds no new environment variable.

**API terminal**

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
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

**Worker terminal.** This terminal runs the five-minute consolidation and delivers email.

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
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

**Admin terminal**

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:admin
```

**Storefront terminal.** This terminal is used for sign-in.

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:storefront
```

**Mailpit.** Start it once from the backend root. It runs at [127.0.0.1:8025](http://127.0.0.1:8025).

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose up -d mailpit
```

**Stripe CLI.** Not required for G.3. Card renewal reads the saved SetupIntent through the API and no payment is made. If you keep the TEST listener running, use the existing one.

```powershell
stripe listen --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

**Optional fixture recheck.** This is safe to rerun, and changes nothing once prepared. After a vendor is on market-wide terms it creates nothing and only reports.

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'false'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
npm.cmd run demo:market-operations:phase-g3-fixtures
```

`npm.cmd run demo:market-operations:migrate` is already applied. Rerunning it only reports that nothing is pending.

### Accounts

| Role                       | Login                              | Local password                            |
| -------------------------- | ---------------------------------- | ----------------------------------------- |
| Boerne manager             | `boerne.manager@example.test`      | `local-identity-regression-only-password` |
| Guadalupe Greens owner     | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026`              |
| Cypress Hollow Honey owner | `booth-fees.fresh@example.test`    | `Booth-Fees-Local-Only!2026`              |

Sign-in is shared across the storefront and admin: signing in as one account signs out the other.

### Routes

- [Guadalupe membership, Booth fees](http://localhost:4322/market/vendors/memberships/116?channel=26#booth-fees)
- [Cypress membership](http://localhost:4322/market/vendors/memberships/118?channel=26#booth-fees)
- [Booth types](http://localhost:4322/market/rentals/booth-pricing?channel=26)
- [Rentals](http://localhost:4322/market/rentals?channel=26)
- [Booth invoices, Dec 19](http://localhost:4322/market/finances/invoices?occurrence=166&channel=26)
- [Guadalupe Booth fees (vendor)](http://localhost:4322/vendor/markets/116?channel=150#booth-fees)
- [Guadalupe notifications](http://localhost:4322/vendor/notifications?channel=150)
- [Mailpit](http://127.0.0.1:8025)

## Manual testing walkthrough

The order is set by enrolment: the pricing warning appears only once a vendor is on market-wide terms.

### Round 1: Boerne manager

1. **A. New financial agreement.**
   - On Guadalupe's Booth fees, choose **Propose financial terms**.
   - Check the table of all 27 items. Each shows its market price, a discount field and the vendor's price, and booths show their maximum.
   - Free booths show **Free**, with no discount. There are no quantity, date or scope controls, and no total.
2. **B. Vendor-specific discount.**
   - Enter `5.00` for **G.3 Test booth** and choose **Review changes**. Expect the vendor price to be $45.00, up to $50.00.
   - Every other item keeps its market price.
   - The comparison notes that the earlier terms covered one booth on one selected date.
   - Add a reason and choose **Send to the owner**.
3. **G. Pending terms flag.**
   - Expect a yellow flag on Guadalupe reading "Updated financial terms awaiting acceptance".
   - Set a manual **Orange** flag with a reason. Orange now shows, and the tooltip still lists the financial reason.
4. **H. Cypress unaffected.** Cypress's Booth fees still shows agreement 21 in effect, with nothing proposed.

### Round 2: Guadalupe owner

5. **E. Vendor acceptance.**
   - In Booth fees, open **Updated financial terms**. Review the price table, your $5.00 discount and the change labels. Check both dropdowns.
   - Choose **Accept financial terms**. The dialog shows the saved card ending 4242 and needs no card entry.
   - Check both statements and choose **Accept and authorize**.
   - Expect the new terms in effect, with no payment.
   - The notifications and Mailpit show "Review financial terms from Boerne Farmers Market" and "Your updated financial terms at Boerne Farmers Market are in effect". Financial agreement emails are transactional. With `DEMO_EMAIL_CAPTURE=true` the worker sends them over SMTP to Mailpit (127.0.0.1:1025). Boerne's earlier ones, including Sycamore's batch 186 on Dec 7, were recorded as `CAPTURED`. Mailpit's inbox was empty when checked, so earlier messages are no longer kept and only the walkthrough's emails will appear.
   - Card authorization makes no charge, and `STRIPE_COLLECTION_SUSPENDED=true` does not block it. Only invoice and checkout collection check that setting.

### Round 3: Boerne manager

6. **G. Flag after acceptance.** Guadalupe's yellow condition is gone and the manual Orange flag and reason are unchanged. Clear the manual flag if you want to see Unflagged.
7. **F. Current agreement applicability.**
   - On Guadalupe's membership, **Charges under the current terms** shows version 2 applying to all confirmed dates.
   - Dec 10 shows **Nothing assigned** and "None issued".
   - Dec 19 shows **1 × Standard**, $40.00 (up to $45.00), and **1 × Six-foot folding table**, $10.00, both **Within terms**, with "None issued".
   - The first Dec 26 row shows **Nothing assigned**. The second shows **1 × A02**, $45.00, **Type not recorded**, with "#238 · $45.00 (earlier terms)". A02 predates type pricing.
   - In Booth invoices for Dec 19, draft invoice 230 is still $50.00 but is now under the new agreement, because accepting rebuilt Guadalupe's unissued drafts. Paid invoice 238 is unchanged.
   - Saved-card collection is unavailable for these terms until G.4. With collection suspended, collection reports it as disabled.
8. **D. Price decrease.** Do this before C, while Guadalupe's accepted canopy rate is $20.00.
   - In Rentals, lower **G.3 Test canopy** from $20.00 to $15.00. Expect no warning and no proposal. Guadalupe's terms still show $20.00.
   - Raise it back to $20.00. Expect no warning and no proposal, because $20.00 is the rate Guadalupe accepted.
9. **C. Automatic pricing amendments.** Make these three changes within five minutes. Each step shows the warning "Saving this price sends updated financial terms to 1 vendor who pays automatically." with the unchecked acknowledgment, and Save stays disabled until you check it.
   - In Booth types, edit **G.3 Test booth** from $50.00 to $55.00. Changing the price after checking clears the acknowledgment.
   - In Rentals, edit **G.3 Test canopy** from $20.00 to $25.00. The acknowledgment is in the wizard's review step.
   - Create a new booth type, **G.3 Walkthrough premium**, at $65.00.

   Each save shows "Prices updated. Affected vendors will receive updated financial terms shortly." About five minutes after the last change, the worker's next minute sweep writes one proposal. Guadalupe's Booth fees then shows "Sent automatically after a price change on …" and a yellow flag.

### Round 4: Guadalupe owner

10. **C, E and G. Automatic update.**
    - Open the update. Notifications and Mailpit show "Boerne Farmers Market has updated its financial terms".
    - The changes list G.3 Test booth $50.00 → $55.00, with your $5.00 discount kept ($50.00, up to $55.00). G.3 Test canopy $20.00 → $25.00. G.3 Walkthrough premium is New.
    - Choose **Decline**. Your version 2 terms remain in effect.

### Round 5: Boerne manager

11. **G. Declined terms.**
    - Guadalupe shows yellow: "Vendor declined updated financial terms". A manual Orange or Red flag still takes precedence.
    - To clear it, send a replacement with **Propose financial terms**. Once Guadalupe accepts and authorizes, the manual flag state shows again.
12. **H. Historical compatibility.**
    - Cypress's agreement 21, its card authorization and paid invoice 239 are unchanged.
    - Sycamore's agreement 23 and pending proposal 24 are unchanged. Sycamore shows yellow from proposal 24.
    - Pecan Hollow invoice 236 keeps its reservation. Manna Roots is untouched.

## Known limitations

- **Collection.** Saved-card collection of per-unit terms is blocked (`PER_UNIT_COLLECTION_UNAVAILABLE`). Send invoices for vendors on the new terms.
- **New applications.** They still receive the earlier quote-based terms. Market-wide terms are proposed after approval.
- **Application page.** The combined accept-and-authorize dialog appears there only while the membership is unverified. Otherwise the vendor authorizes from Payment method after accepting.
- **Older booth snapshots.** A booth saved before booth type pricing is recognized only at its type's exact market price. Otherwise it shows **Type not recorded**, and under market-wide terms its placement gets no draft invoice until the vendor is moved to a typed booth. The Assignments warning for this case still reads "This booth exceeds the vendor's accepted maximum", because it shares the `FINANCIAL_APPROVAL_REQUIRED` code.
- **Issuing per-unit invoices.** A per-unit draft is issued the usual way from Booth invoices. Per-unit terms set no agreed due date, so the due date is whatever the manager enters, or none. A vendor can still have only one issued booth invoice per date (`FINANCIAL_OCCURRENCE_ALREADY_INVOICED`). The draft rebuild on activation and per-unit issuing were traced in code. No dedicated automated test covers them; walkthrough step 7 observes the rebuild.
- **Flag filter.** The vendor list flag filter has no yellow option. Yellow is shown in rows, tooltips and details.
- **Existing outstanding terms.** Yellow also appears for outstanding earlier-schema terms, such as Sycamore's proposal 24.
- **Browser checks.** Visual alignment of the label/value rows was not checked in a browser in this phase.

## Remaining G.4 integration requirements

- **Unit accounting.** Durable incremental allocation accounting per booth and rental unit, so more than one payment per vendor and date can be collected against `PER_UNIT` obligations. Collection must use the saved assignment and allocation evidence and the current effective agreement's maximums.
- **Collection gates.** Replace the `PER_UNIT_COLLECTION_UNAVAILABLE` gate in `BoothPaymentAuthorizationService.eligibility` and in individual, bulk and scheduled collection. Keep the card authorization, currency, reservation, settlement, recovery, refund and fee checks.
- **Invoice settlement.** Multiple booth invoice settlement and incremental rental payments per occurrence. Issued invoices stay on the agreement they were issued under.
- **Older booth snapshots.** Decide how `Type not recorded` booths are billed under per-unit terms. G.3 holds their draft invoices (`FINANCIAL_APPROVAL_REQUIRED`) and reviews them as **Type not recorded**. G.4 should give them a distinct blocked reason and warning.
- **Stripe.** Keep `allowed_payment_method_types: ['card']` for the Endive request. G.3 made no Stripe request changes.
