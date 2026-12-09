# Vendor flagging and historical identity matching

## Implementation

Vendor assessments belong to one Market ID. Occurrences of that market use the same assessment. Independent markets maintain separate flags, notes, history, evidence, filters, and matches, including when the same person manages both. Flags are informational and leave application decisions, participation, accounts, and notifications on their existing paths.

The Admin API derives the market from the selected channel and checks the active market, current membership, and current grants using `TenantAccessPolicy.requireMarket`. Reads require `ReadOwnMarketApplications`. Mutations also require `ManageOwnMarketApplications`. The service resolves application, directory, vendor, and participation targets through records belonging to the active market. A vendor target needs a scoped membership, verified directory link, or authorized submission. Flag APIs and application review projections are private to the manager workspace. [Vendor flag service](../../farmers-market-platform/src/plugins/market-operations/vendor-flags.service.ts) · [Admin resolvers](../../farmers-market-platform/src/plugins/market-operations/api.ts)

The migration adds current assessments, assessment history, matching evidence, and an index of submitted application identity keys. An absent active flag is Unflagged. Flags use a unique market and subject key. Writes lock the market and check the assessment revision before saving the new status and its audit event in one transaction. Each event records the actor, timestamp, and status and reason changes. Orange and Red require a trimmed private reason. The dedicated history table keeps private reasons out of the generic operations audit projection. [Migration](../../farmers-market-platform/src/migrations/1800900000000-MarketVendorFlags.ts)

## Historical matching

Application identity comes from the immutable submitted snapshot. When a manager assigns or changes a flag, evidence comes from that business's scoped submitted snapshots and verified directory relationships. An external directory business can supply its own contact record. If a platform vendor has no application or directory snapshot, only its business name is captured through its authorized relationship. Evidence stores market-specific digests and source IDs. The application review shows the equivalent submitted value and source links where available. A manager can exclude or restore an individual field and value from matching and see the correction in the flag history. [Identity normalization](../../farmers-market-platform/src/plugins/market-operations/vendor-flag-identity.ts)

- Email matching trims and lowercases the address and preserves periods and plus tags.
- Phone matching uses complete, valid international numbers. It also accepts local formatting with a known country, using US as the default for markets with a recorded US state.
- Names match on the full submitted contact or business name, ignoring case, excess whitespace, and equivalent punctuation. The full contact name requires both name fields. Empty, invalid, and placeholder values are omitted.
- Direct flags use an authorized vendor ID or the scoped directory identity. Exact contact overlap with another assessment is a potential association. All matching fields and businesses are shown. Shared names are labeled as potentially coincidental, and matching never turns into a new vendor flag or identity link.
- The submissions list uses Red > Orange > Green > Unflagged for its primary icon. The color filters include an application if any direct flag or potential association has that color. Unflagged includes applications with neither. Potential historical matches includes applications with at least one such association. Filters apply before pagination and preserve the selected sort order. [Application review query](../../farmers-market-platform/src/plugins/market-operations/application-review.ts)

Assessments expire after 730 days without an assessment change. Audit events and historical evidence have bounded retention, with daily cleanup in the worker. A live exclusion is retained with its assessment so recapturing the same source cannot silently reactivate it. Source record deletion cascades to its matching evidence. Applications outside the 730-day evidence window can still show a direct flag. A submission needs an authorized vendor ID or an existing directory record for direct flagging. If an external directory entry is later verified against a platform vendor, its historical assessment stays on its original record and can surface as a potential association. These are explicit feature choices.

## Modified files

- Backend market operations API, plugin, submission and review queries, flag service, normalization, and migration under `farmers-market-platform/src`.
- Manager UI in `VendorsWorkspace.tsx`, `vendors.tsx`, `Attendance.tsx`, and the application list and detail. `VendorFlags.tsx` composes existing Farmstand buttons, inline status badges, fields, alerts, and the shared dialog for use across those pages. The Private Notes entry point uses the same dialog with separate note and assessment inputs. [Shared flag controls](../apps/admin/src/market/VendorFlags.tsx)
- Admin API schema and client contracts, the existing Farmstand icon set, local fixture entry points, and focused tests. [Fixture script](../../farmers-market-platform/scripts/market-operations-demo/vendor-flag-fixtures.ts) · [Backend tests](../../farmers-market-platform/test/market-operations/vendor-flags.ts) · [Frontend tests](../tests/vendor-flags.test.tsx)

## Local setup

The additive migration was applied to the existing `vendure_demo_market_ops` database. The setup created three dedicated markets, nine accounts, six occurrences, twelve participation records, and fourteen submissions. A second run reported the same IDs. The fixture command checks the named loopback demo database, preserves existing accounts and tester edits, and reports the records it used.

```powershell
npm run demo:market-operations:migrate
npm run demo:market-operations:vendor-flag-fixtures
```

Start the following in separate terminals in the web project. Open `http://localhost:4322` for manager or vendor sign-in.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

All dedicated accounts use `Tester2026!`.

| Account                                     | Email                                 |
| ------------------------------------------- | ------------------------------------- |
| Central and East manager                    | `vendor-flags.manager-a@example.test` |
| Ridge manager                               | `vendor-flags.manager-b@example.test` |
| Central staff with baseline market access   | `vendor-flags.staff@example.test`     |
| Customer                                    | `vendor-flags.customer@example.test`  |
| Clover Farm                                 | `vendor-flags.green@example.test`     |
| Miller Family Farms                         | `vendor-flags.red@example.test`       |
| Night Orchard                               | `vendor-flags.black@example.test`     |
| Clear Creek Produce                         | `vendor-flags.unflagged@example.test` |
| Meadow Basket, the different vendor account | `vendor-flags.alternate@example.test` |

| Market                   | Channel | Vendors                                                     | Miller's participation                                                                                                                                                  | Occurrence pages                                                                                                         |
| ------------------------ | ------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Flag Demo Central Market | 145     | [Vendors](http://localhost:4322/market/vendors?channel=145) | [Membership 111](http://localhost:4322/market/vendors/memberships/111?channel=145) · [Market dates](http://localhost:4322/market/vendors/participation/111?channel=145) | [June 5](http://localhost:4322/market/day/158?channel=145) · [June 12](http://localhost:4322/market/day/159?channel=145) |
| Flag Demo East Market    | 146     | [Vendors](http://localhost:4322/market/vendors?channel=146) | [Market dates](http://localhost:4322/market/vendors/participation/114?channel=146)                                                                                      | [June 5](http://localhost:4322/market/day/160?channel=146) · [June 12](http://localhost:4322/market/day/161?channel=146) |
| Flag Demo Ridge Market   | 147     | [Vendors](http://localhost:4322/market/vendors?channel=147) | [Market dates](http://localhost:4322/market/vendors/participation/115?channel=147)                                                                                      | [June 5](http://localhost:4322/market/day/162?channel=147) · [June 12](http://localhost:4322/market/day/163?channel=147) |

Public forms are available at [Central application](http://vendor-flags-central.platform.localhost:4321/apply/309728e6-9607-42b9-8b48-f31f739c72a2), [East application](http://vendor-flags-east.platform.localhost:4321/apply/e2bd90e5-ec15-4449-bcaf-7220d097a599), and [Ridge application](http://vendor-flags-ridge.platform.localhost:4321/apply/605dd306-badf-4074-b78f-a0850c04d79b). The fixture command reports URLs if the database is populated on a different machine.

## Manual checks

1. Sign in as the Central and East manager. Select **Flag Demo Central Market** and open `/market/vendors`. In the seeded baseline, Clover Farm is Green, Miller Family Farms is Orange, Night Orchard is Red, and Clear Creek Produce has an outlined Unflagged icon. Use each flag filter. Hover over the icon beside Miller for the reason, then select the row and open **Edit private notes** to see the assessment history beside the existing notes.
2. Open Miller's membership and select **Market dates**. Use a custom range that includes June 5 and June 12, 2027. Open the flag beside one date and change Orange to Red with a reason. The dialog should close after saving, and the other date and Vendors list should show Red. Confirm the earlier reason and Orange status in **Flag history**. Choose Unflagged on the second date and save. Expect a neutral outlined icon and removal of the historical match warnings. Restore Orange for subsequent checks if needed.
3. Open [Central submissions](http://localhost:4322/market/application-submissions?channel=145). Use **Filter applications** and try each flag filter. Open each submission in the table below. The returning account should show a direct flag. All other overlaps should appear as potential matches, with original application links when available.
4. Compare [Miller's original application](http://localhost:4322/market/application-submissions/76?channel=145) with [the returning application](http://localhost:4322/market/application-submissions/80?channel=145). They belong to the same vendor and have different submitted contact details. Open Meadow Basket's overlap application and confirm that the original Miller email still matches. Open **View flag history** from the association, expand **Historical matching information**, and exclude the original email. The email-only warning should disappear and the other matching fields should remain on the multi-field application. Restore the email from Miller's flag on the Vendors page. The warning should return.
5. Switch the same manager to **Flag Demo East Market**. Miller should remain Green with East's reason after changes in Central. The East isolation submission should have no Central matches. Switch to the Ridge manager and open **Flag Demo Ridge Market**. Miller is Unflagged and the Ridge isolation submission has no historical warnings. Paste a Central application detail URL while signed in only as the Ridge manager and expect access to be denied. The Central staff account should have no flag controls. The vendor and customer accounts should see their usual pages without private flags, reasons, or historical warnings.

| Application                                                                                                    | Expected result in the seeded data                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [Miller Family Farms, returning account](http://localhost:4322/market/application-submissions/80?channel=145)  | Direct Orange                                                                                              |
| [Meadow Basket, different account](http://localhost:4322/market/application-submissions/81?channel=145)        | Potential Orange by email only                                                                             |
| [Flag Demo Name Match](http://localhost:4322/market/application-submissions/82?channel=145)                    | Potential Orange by full name only                                                                         |
| [Flag Demo Clover Farm, guest submission](http://localhost:4322/market/application-submissions/83?channel=145) | Potential Green by business name only                                                                      |
| [Flag Demo Old Mill Goods](http://localhost:4322/market/application-submissions/84?channel=145)                | Potential Orange by email, phone, and full name                                                            |
| [Flag Demo New Grove](http://localhost:4322/market/application-submissions/85?channel=145)                     | Potential Red by phone and potential Orange by email. The list icon is Red. Both color filters include it. |
| [Flag Demo Independent Farm](http://localhost:4322/market/application-submissions/86?channel=145)              | Unflagged                                                                                                  |
| [Flag Demo East Applicant](http://localhost:4322/market/application-submissions/87?channel=146)                | Unflagged in East                                                                                          |
| [Flag Demo Ridge Applicant](http://localhost:4322/market/application-submissions/88?channel=147)               | Unflagged in Ridge                                                                                         |

## Verification

- Backend `npm run test:market-vendor-flags` passed on a guarded disposable PostgreSQL database. It covered exact normalization, direct and historical matches, precedence and filters, source retention across a vendor rename, concurrent writes, reason requirements, audit history, exclusions, removals, same-market occurrence sharing, foreign IDs, two markets under one manager, independent managers, staff, vendor and Shop API isolation, and application and registration compatibility. The successful run cleaned up its disposable database.
- Frontend `npm test -- tests/vendor-flags.test.tsx tests/application-phase-d.test.tsx tests/attendance.test.tsx` passed 20 tests with `FRONTEND_NO_EVIDENCE=true`. The tests cover status presentation, independent match details, revisioned updates from participation, and the existing application and attendance workflows.
- The backend dashboard, server and worker build passed with local development mode explicitly set. The web admin build passed. Targeted ESLint passed except for existing callback-hook violations in `vendors.tsx`. The web TypeScript command still reports existing errors in loyalty, shared table navigation, and test fixtures, including the existing Schedule input mock mismatch. It reported no errors in the changed feature source files or the new frontend tests.
- Manual UI verification remains with the project owner. No browser previews, browser automation, or screenshots were used.

## Flag control refinements

| Stored and API status        | Display               | Meaning     |
| ---------------------------- | --------------------- | ----------- |
| `UNFLAGGED` or no assessment | Neutral outlined flag | Unflagged   |
| `GREEN`                      | Green                 | Trusted     |
| `RED`                        | Orange                | Problematic |
| `BLACK`                      | Red                   | Blacklisted |

The display mapping applies to table icons, filters, picker options, tooltips, and history. Existing values, severity, and audit entries are preserved. The API contract is unchanged and this refinement needs no migration or fixture rerun.

- Vendors, attendance, and applications place the flag before the avatar or business name. On the single-vendor Market dates table, the icon sits before the date in the existing row header. The shared tooltip loads the authorized reason and, for submissions, lists the historical businesses and matching fields. Activating the icon leaves the row selection alone.
- An application with only a direct flag opens its assessment. When potential matches are present, the chooser offers the applicant's own assessment when available and names each historical business. The existing application detail view retains the full matching details and source records.
- **Edit private notes** shares the existing flag dialog. **Save notes** uses the existing business note operation and **Save flag** updates the assessment separately. Both wait for confirmation, block duplicate submissions, close through the shared transition, and refresh the relevant views. A failed save keeps the dialog and its inputs available. The status picker uses the shared select where rich options are supported and the shared searchable picker elsewhere.

For a focused manual check, reuse the existing Central manager and [Vendors](http://localhost:4322/market/vendors?channel=145), [attendance](http://localhost:4322/market/day/158?channel=145), and [submissions](http://localhost:4322/market/application-submissions?channel=145) routes. On Central submissions, open New Grove's flag, hover to inspect its Orange and Red associations, and confirm the chosen business is named in the assessment dialog. In Vendors, edit a note and verify that only the note changed, then change the assessment and verify that the note stayed intact. To exercise a failed save, open the same assessment in two tabs, make a revision-changing save in one, then try saving from the other. Expect the conflict and the second tab's draft to remain in the open dialog.

Focused verification passed 25 frontend tests for the new controls and the existing application and attendance workflows. Targeted lint passed apart from the existing `vendors.tsx` callback-hook findings. The web TypeScript check still reports baseline errors and reported none in the changed files. The existing demo database was accessed read-only for verification. Manual UI verification is pending.
