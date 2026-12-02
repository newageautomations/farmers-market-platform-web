# Email audiences, segmentation and consent

Phase K adds Audience to the Vendor and Market Email workspaces. Operators can browse their contacts, review purpose-specific subscriptions and recent consent history, withdraw consent, and save, duplicate, archive, and preview dynamic or manually selected segments.

## Contact sources and access

| Audience                           | Authoritative sources                                                                                                                                                             | Required business data access                                                                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendor customers                   | Purchase CRM relationships and Vendor allocations from committed purchases. Exact Vendor email subscriptions, loyalty wallets, and existing storefront follows.                   | `ReadOwnCRM`. Purchase filters also require `ReadOwnOrders`.                                                                                                           |
| Market customers                   | Placed, financially attributed Market orders and exact Market email subscriptions.                                                                                                | `ReadOwnMarketOrders`. The operational Market projection protects buyer names and email. These contacts display a stable reference.                                    |
| Market Vendors and applicants      | Verified participation and Market approvals, active directory entries, submitted and historical applications, and application opportunity subscriptions for active Vendor owners. | `ReadOwnMarketApplications` for directory, application and opportunity consent data. `ReadOwnMarketAssignments` for participation. Each grant reveals its own sources. |
| Market external invoice recipients | Issued invoice snapshots for external recipients. Matching snapshots for the same directory recipient and address use the earliest invoice reference.                             | `ReadOwnMarketBilling`.                                                                                                                                                |

All audience reads also require `ReadOwnCommunications`. Market reads require `ReadOwnMarket`. Segment changes and operator withdrawals additionally require `ManageOwnMarketing`. The server reloads the active managed membership in the request's canonical business channel. Existing permissions are reused. Search applies only to fields the operator can see. The Vendor list follows verified purchase CRM visibility, which omits guest-only purchases. Follower or loyalty relationships alone disclose no address. Market directory and applicant contacts use the business's own contact snapshots. External invoice records and guest purchase records carry no marketing consent.

Summary counts apply to the selected audience type. Marketing subscribers count each accessible contact once if it has at least one current, applicable email grant. Withdrawn counts each contact once if at least one previously granted preference is currently withdrawn. These two counts can overlap across purposes. Segment counts include accessible, unarchived segments.

## Segments and filters

Saved segments belong to one Market or Vendor and store their name, description, audience type, membership mode, timestamps, actor IDs, revision, and archival state. Dynamic filters combine with AND and are evaluated from current records. Manual segments store up to 500 stable references and revalidate them on resolution. The editor loads contacts, products, and occurrences in bounded pages. Selectable products and occurrences come from the operator's authorized purchase or participation records.

| Audience                      | Supported dynamic filters                                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vendor customers              | Completed purchase count, first and latest purchase dates, days since last purchase, purchased product, Market occurrence, loyalty wallet, and purpose-specific subscription status. Lifetime and date-range spending require `ReadOwnVendorFinance` and `ReadOwnOrders`.                                                            |
| Market customers              | Completed purchase count, first and latest purchase dates, days since last purchase, purchased product, Market occurrence, and purpose-specific subscription status.                                                                                                                                                                 |
| Market Vendors and applicants | Current participation status, confirmed participation for an occurrence, previous confirmed participation, application status, current applicant, outstanding and overdue invoices, active directory relationship, and application opportunity subscription status. Each filter requires the corresponding business read permission. |
| External invoice recipients   | Outstanding and overdue invoices.                                                                                                                                                                                                                                                                                                    |

Purchase filters use committed, placed financial snapshots and the applicable Vendor allocation. They exclude cancelled orders and fully released portions or product lines. Date filter boundaries use UTC. Vendor spending compares minor units in one currency using allocated paid amounts less recorded refunds. Market financial totals and Market loyalty membership are outside this filter registry because the existing Market operations projection does not provide those customer-level measures.

## Consent and application opportunity automation

The existing consent policy and notice version continue to govern `VENDOR_ANNOUNCEMENT`, `MARKET_ANNOUNCEMENT`, `PREORDER_WINDOW_OPEN`, and `RESTOCK`. The Market announcement grant already covers subscriber market-day reminders. The new email-only `APPLICATION_OPPORTUNITY` purpose is scoped to one Market and offered to verified Vendor owners. The Market Applications page and the existing account Communication preferences use the same affirmative control. Its notice reads “I agree to receive emails from [Market name] about newly available vendor applications and opportunities to participate.”

An opt-in records the existing notice version, timestamp and self-service provenance. A person can withdraw independently through their preferences or the signed unsubscribe link. A business can record an authorized withdrawal with actor provenance. Relationship changes and segment membership establish no consent.

The Market's application publication command emits a committed fact for a new public opening. The existing automation worker schedules the action for publication or the configured future opening. Private forms, drafts, and version changes that preserve the current opening produce no fact. Dispatch revalidates the public form and Vendor ownership, exact-purpose grant, verified address, suppression, frequency and quiet hours through the existing pipeline. Each publication uses a stable destination fingerprint to prevent duplicate dispatch. The fixed renderer includes the Market, application name, relevant schedule and link. The existing delivery path charges discretionary credits and records the action in automation history and Email Activity.

## Recipient resolution for Phase L

`EmailAudienceService.resolve` takes one authorized audience type, communication purpose, and up to 20 segment IDs and 500 individual contact references. It unions their current membership, checks consent and verified destinations, and passes deduplicated pages of up to 200 eligible references to a server-side consumer. The recipient records carry contact, customer and subscription IDs plus a destination fingerprint. Scope and permission checks run on every call.

Preview exclusions are disjoint. Missing or stale consent takes precedence, followed by unavailable destination, then suppression, configuration or a duplicate. The eligible count estimates the maximum potential one-email credit usage for the selection. Phase L can resolve its current selection, deduplicate across selections if necessary, estimate maximum credits, and submit through the existing communications infrastructure with independent final eligibility, source, timing and credit checks.

## Files and migration

- Backend changes live in `src/plugins/communications/audience*.ts`, the existing consent, eligibility, Activity and automation files, `src/communication-projections.ts`, and the application publication command in `src/plugins/market-operations/service.ts`.
- Web changes live in `apps/admin/src/email/`, the existing Vendor directory selection and account preference surfaces, the Market Applications page, admin route grants, and the typed Audience client and schema operations in `packages/api/`.
- The Audience table, editor, and contact drawer are feature compositions. The existing Email drawers and CRM tables do not include a segment filter editor or multi-page contact selection. The new compositions reuse the existing shared tabs, Farmstand tables, search, pagination, fields and dialog. The storefront reuses the existing Communication preferences component.
- `BusinessEmailAudiences1799400000000` adds segment storage and extends existing consent and campaign constraints. The guarded `npm.cmd run demo:market-operations:migrate` applied and verified it on `vendure_demo_market_ops`. Existing rows and settings were preserved.

## Verification

The focused command `npm.cmd --prefix ../farmers-market-platform run test:communications:email-audience` passed three groups on a guarded disposable database. It verified Vendor allocation and Market isolation, protected search and spending filters, dynamic and manual segments, exact consent and withdrawal, deduplication, and previews that created no intent or credit records. Application publication generated one email to the exact-Market subscriber through the local test provider. The suite verified discretionary classification, automation history, Email Activity, replay, and withdrawal. The successful database was removed by the guard.

Backend server build, storefront typecheck, Shop and Admin schema extraction, API code generation, and targeted frontend ESLint passed. The repository-wide web typecheck still reports errors in existing loyalty, table-navigation, and test files. The full Vendure dashboard build stopped at its existing deployment-mode configuration check. The browser and Mailpit walkthrough below is for manual verification.

## Manual testing

From the web project, start these commands in separate terminals. Use the existing local account bridge configuration.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

The Email QA accounts below use the local fixture password `Local-Email-Capture-QA-2026!`.

1. Sign in as `email-qa-orchard@example.test` and open [Vendor Email Audience](http://localhost:4322/vendor/email/audience). Review the existing purchase and subscriber relationships. Select a purpose in Subscribers and open a contact to check the current status and any recorded dates.
2. In Segments, create a dynamic Customers segment with **Completed purchases** **At least** **1**. Preview its contacts, optionally choosing **Vendor announcement** for eligibility counts. Create a second segment using **Selected contacts**, select a customer, save, and reopen the preview. Both groups should reflect the current audience.
3. Sign in as `email-qa-manager@example.test` and open [Market Email Audience](http://localhost:4322/market/email/audience). Switch between **Customers**, **Vendors and applicants**, and **External invoice recipients**. Customer order contacts should use protected identities. Vendor and invoice relationships should show only records for this Market.
4. As `email-qa-orchard@example.test`, open the [Email QA Market Applications page](http://email-qa-market.localhost:4321/applications), sign in if prompted, and explicitly subscribe to Vendor application opportunities. As the manager, enable **New application opportunity** in [Market Email Automations](http://localhost:4322/market/email/automations), then publish a new public application open now at [Applications](http://localhost:4322/market/applications). With local capture and the existing credit simulation running, check [Mailpit](http://127.0.0.1:8025) and [Email Activity](http://localhost:4322/market/email/activity) after two worker sweeps. Expect one application announcement to a subscribed Vendor's verified address with an application link and unsubscribe link. Unsubscribe, then publish another new application and verify there is no second message to that address.

For prompt capture, use the demo's delivery hours and available discretionary credit balance. If the existing Phase H–J simulation is available, start both backend processes with `DEMO_EMAIL_CAPTURE=true`, `DEMO_EMAIL_CREDIT_SIMULATION=true`, and `DEMO_EMAIL_CREDIT_SCENARIO=phase-hj-qa`.

Campaign composition and sending, email customization, contact imports, and the Market dates and document expiration automations remain deferred.
