# Phase G.2 booth type pricing

`MarketBoothPricingCategory` is the market's booth type catalog for both Manual invoicing and Automatic payments. Each type has its own ID, price, currency, status, and revision. Use a separate type when a booth should have a different rate. A free booth uses an active type with a saved zero rate. Decorative map elements are outside booth pricing.

## Layout editing

- The shared and occurrence layout editors use **Booth type** in Properties. Each choice shows its rate per market date. The occurrence assignment panel uses the same details fields. Changing the type preserves the booth's geometry, dimensions, label, physical classification, design, amenities, notes, and physical identity.
- **Default booth type** in Add applies to new booths and seeds booth rows and assistant-proposed rows. Smart booth rows can select a type for that row. Bulk sync can copy a type. Booth duplication carries forward the selected type. A booth without a selection can be staged in a draft and must be resolved before publication.
- **Create booth type** uses the catalog dialog form. Start from scratch or copy a type's rate, currency, description, and requirements, then supply a name and review the settings. The save creates a new active row and selects it in the editor. Cancel keeps the previous selection and the layout edits. Copying preserves neither the source ID nor its assignments, revision, or history.
- `BoothDetailsFields.tsx` composes the existing Select, editor Field, Button, and catalog dialog as `BoothTypePicker` because the shared select has no catalog-specific formatting or creation flow. `BoothPricing.tsx` reuses the existing form and shared Dialog for inline creation. Placement and smart tools use the same picker. No shared primitive or visual standard was added.
- Layout writes retain their existing layout and assignment permissions. The inline action requires `ManageOwnMarketApplications`, the same permission enforced by `SAVE_BOOTH_CATEGORY`. Manual markets can manage booth types from Rentals without enabling automatic payments or editing financial policy there.

## Server pricing and financial evidence

`booth-type-pricing.ts` validates a typed layout write against the active catalog in the current market. The request supplies the type ID. The server derives the stored fee and currency. A cross-market, missing, or retired type cannot be newly assigned, and uncertain booths cannot be published. An unchanged retired type can remain visible on a draft until the manager replaces or restores it. Layouts created before this phase retain their historical pricing and publication data.

At new assignment or an explicit move to a different booth, the server reads the current catalog rate in the market transaction. The assignment snapshot stores category ID, revision, unit rate, and currency. The booth invoice line carries that evidence, and the invoice links to the assignment and occurrence. A rate revision is captured in those records when used, so no second catalog or rate-history table is needed. Editing rentals for a saved assignment or remapping it to the same booth in an occurrence layout keeps the saved rate. Issued invoices remain protected by the existing invoice evidence guard and use the established adjustment and replacement workflows.

Manual invoice drafts use the typed assignment snapshot and keep their ordinary offline workflow. For existing legacy placements, assigned and issued snapshots remain readable. For new placements on historical layouts, an explicit legacy rate remains available. A legacy unset rate may use an applicable automatic agreement's accepted base. Without an applicable agreement or explicit legacy rate, select a booth type before assignment.

Automatic payment agreements still authorize the accepted booth and rental amounts, rental quantities, and applicable occurrence allowance. The same first-booth restriction, above-limit and currency checks, card authorization, individual/bulk/scheduled collection gates, additional charge approvals, settlement, refunds, and recovery remain in effect. The online fee model validates the optional rate evidence against the booth line without changing its fee calculation or payment authority.

`FinancialAgreementService.saveCategory` remains the manager catalog save boundary for G.3. G.2 creates neither financial agreement proposals nor payment activity. The legacy conversion is data preparation and does not call the agreement or notification workflows. Market-wide per-unit terms, automatic catalog proposals, and incremental collection accounting are future work.

## Dry run and conversion

The Boerne dry run on `vendure_demo_market_ops` inspected 454 booth records across draft, published, occurrence, and retired versions. The census included 103 assignment references and one explicitly configured zero rate.

| Result before conversion                     | Booth records | Outcome                                                                                                                |
| -------------------------------------------- | ------------: | ---------------------------------------------------------------------------------------------------------------------- |
| Exact market/type/rate match                 |            17 | Existing types identified. These rows were on retained versions.                                                       |
| Explicit legacy rate needing a separate type |           150 | Six $45.00 booths on editable draft version 46 converted. The remaining records were on retained versions.             |
| Unset or ambiguous zero rate                 |           287 | Eight records on editable draft version 24 require manager selection. The remaining records were on retained versions. |

Conversion uses the referenced type and rate when both match. For distinct rates it records a unique key over the market, source type or physical booth ID, currency, and amount. Names play no part in equivalence. A reviewed dry-run hash prevents applying a changed plan. The converter updates only unarchived shared drafts without an occurrence plan or assignments. It leaves historical layouts and agreement hashes intact. A report also identifies retired or foreign references, currency conflicts, and changed derived types when present.

Boerne draft version 24 is displayed as **Untitled layout**. Resolve `A01`, `A02`, and `A1` through `A6` through Properties. A manager who needs to convert a historical published layout can copy it to a draft, review the new draft's dry run, and choose active types for any unresolved booths before publishing. The original version remains available to its existing occurrences.

Run from `farmers-market-platform-web`. The schema migration and Boerne draft conversion were already applied locally.

```powershell
npm run demo:market-operations:migrate
npm run demo:market-operations:phase-g2 -- summary boerne-farmers-market
npm run demo:market-operations:phase-g2 -- report boerne-farmers-market
npm run demo:market-operations:phase-g2 -- apply boerne-farmers-market <reviewed-report-hash>
npm run demo:market-operations:phase-g2 -- fixture
```

## Manual walkthrough

Start the existing local demo processes in separate terminals. Use the existing account `boerne.manager@example.test` with password `local-identity-regression-only-password`.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

1. Open the dedicated **Phase G.2 booth type pricing** layout and select `G2-1`. In Properties, check that **G.2 Standard** shows $40.00 and that fee and currency inputs are absent. The booth is 10 × 10 ft, has shade and a 15° rotation, and uses a light blue fill. [Shared layout editor](http://localhost:4322/market/layouts/74/edit?channel=26)
2. Select **G.2 Free** ($0.00), then select **G.2 Standard** again. Change the booth description as an unsaved edit. Open **Create booth type**. Cancel once and confirm the selected type and description are preserved.
3. Reopen creation, copy **G.2 Standard**, enter **G.2 Standard Plus** and $45.00, and save. Check that the editor selects the new type, the description stays edited, and **G.2 Standard** still shows $40.00. [Booth types catalog](http://localhost:4322/market/rentals/booth-pricing?channel=26)
4. In Add, choose **G.2 Standard** as the default, add a booth, and confirm its inherited $40.00. Check `G2-2` still uses **G.2 Free**. Save and reopen the shared layout. Verify `G2-1` retains the copied type, color, rotation, dimensions, number, and amenity.
5. Open the January 16, 2027 fixture date. Use **Change layout** to select the latest **Phase G.2 booth type pricing** version after a shared-layout save. Open the date's layout editor to verify the same controls. Saving here affects only this date. [Fixture assignments](http://localhost:4322/market/assignments/179?channel=26) · [Occurrence layout editor](http://localhost:4322/market/assignments/179/edit-layout?channel=26)
6. Assign the preconfirmed **G.2 Manual Invoice Vendor** to `G2-1`. Confirm the resulting draft has $45.00 principal with no rentals selected. The fixture vendor is an external directory entry and has no card or financial agreement. Stop at the draft. [Fixture booth invoices](http://localhost:4322/market/finances/invoices?occurrence=179&status=DRAFT&channel=26)

## Verification

- 115 focused frontend tests passed for placement defaults, type selection and saving, inline copy and cancel, occurrence booth properties, the booth catalog, and smart and assistant row tools. They used DOM tests without browser previews or screenshots.
- The disposable `test:occurrence-layouts` integration passed for shared and date-specific saves, publication validation, cross-market references, independent and zero-rate types, manual invoice draft pricing, physical and assignment identity, and issued invoice history. `test:financial-agreements` passed all 26 checks with fake payment providers, including the existing automatic limits and additional charge workflows.
- The admin and Vendure server builds passed. The backend TypeScript check passed. The scoped frontend check found zero diagnostics in the changed pricing, layout, and test files it checked. Workspace-wide TypeScript diagnostics, three mobile-layout Hooks lint errors, and existing layout library and identity test failures are outside the changed pricing paths. The combined `vendure build all` command was blocked by the dashboard's environment validation, so the server was compiled separately with `npm run build:server`.
- The Boerne dry run, local schema migration, draft conversion, and creation of the dedicated layout and occurrence succeeded. Reapplying against the new report returned zero draft updates. Rerunning the fixture returned layout 74 and occurrence 179 again. The fixture uses only the existing Boerne manager and an isolated external test vendor. Existing payment history and the Manna Roots account were left intact.
