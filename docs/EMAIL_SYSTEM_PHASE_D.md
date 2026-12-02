# Email workspace and delivery activity

The Vendor and Market dashboards now open Email Overview from the sidebar. Both use the same Overview, Activity, and Settings workspace. Activity supports date, status, category, and purpose filters, purpose search, pagination, refresh, and a delivery detail drawer. Settings keeps the Phase C sender configuration and verification flow. Users with only sender-management access open Settings from the sidebar.

## Read model

The Admin API resolves the active business from the authenticated channel and reloads its current membership grants. Overview, Activity, and detail all require `ReadOwnCommunications`. Settings continues to require `ManageOwnEmailSender`. The reads use existing communication intents, batch membership, the current attempt, and its normalized delivery evidence. They perform no provider calls.

- A standalone intent represents one logical recipient email until it joins a batch. The first attached intent represents that batch and keeps its original UUID and creation date. Subsequent member intents and retries contribute no additional rows. The existing attempt row retains the submission count. A batch spanning multiple business owners is excluded from each owner's workspace.
- An aggregate Market transaction belongs to the Market, including refund and pickup messages tied to a Vendor allocation. A direct transaction belongs to its Vendor. Marketing follows the campaign owner even when an offering has a Market context. The queries admit supported business email sources and purposes only. Cross-business UUIDs resolve to the same empty result as missing UUIDs.
- The activity query applies ownership, date, and filter predicates in PostgreSQL and returns at most 50 rows per request. The UI uses 25 rows, with newest creation time first and a stable tie break. Search matches the supported purpose labels and codes. It therefore needs no text scan of recipients, stored content, or current customer records.
- Detail shows frozen From and verified Reply-To fields where a sender snapshot exists. Recipient fingerprints cannot recover a historical address, so the UI shows it as unavailable. Historical subjects, bodies, provider default sender addresses, and missing evidence timestamps are unavailable. Platform account messages, sender verification, and Phase C test messages sit outside the business intent and attempt history.
- Direct Vendor order links and Market order references require the corresponding order-read permission and a matching business order context. A campaign key requires campaign-management permission and a same-owner campaign. Campaign and Market order references have no supported destination link.

## Metrics and status

Overview, filters, and recent activity use inclusive calendar-date bounds on the logical email's stored creation date. The latest persisted status determines each outcome for that cohort. Volume and category totals include all statuses. Volume groups by day for up to 31 days and by week starting Monday over longer ranges. Custom ranges allow up to 366 days.

| Metric                 | Definition                                                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Total emails           | One per eligible standalone intent or represented batch                                                                                                                                                            |
| Captured               | The final attempt state is `CAPTURED`. The count is shown in capture mode and when historical captures exist.                                                                                                      |
| Delivered              | The attempt is `DELIVERED`, backed by external delivery evidence.                                                                                                                                                  |
| Pending                | Scheduled, queued, processing, or accepted by the provider with delivery still pending                                                                                                                             |
| Failed                 | The attempt is `FAILED`. Skipped, cancelled, and uncertain outcomes are excluded.                                                                                                                                  |
| Provider delivery rate | Delivered ÷ (delivered + failed) for terminal external outcomes with a known provider message ID. Captures and outcomes without a provider message ID are excluded. An empty denominator displays **Unavailable**. |

| Persisted evidence                                | Workspace status                     |
| ------------------------------------------------- | ------------------------------------ |
| Pending work with a future send or retry time     | Scheduled                            |
| Pending work due for processing                   | Queued                               |
| `PROVIDER_PENDING`                                | Processing                           |
| `CAPTURED`                                        | Captured internally                  |
| `ACCEPTED`                                        | Accepted by provider                 |
| `DELIVERED`                                       | Delivered                            |
| `FAILED`                                          | Failed                               |
| Suppressed intent, batch, or attempt              | Skipped                              |
| Cancelled campaign with matching unsubmitted work | Cancelled                            |
| `UNKNOWN` or `RECONCILIATION_REQUIRED`            | Uncertain or reconciliation required |

The timeline includes available intent creation, batch attachment, first provider call marker, acceptance, capture, delivery, and pre-submission skip evidence. Capture uses the terminal attempt's persisted update time. A distinct failure time is unavailable in the current attempt record. The details display safe explanations and current retry information without provider payloads, infrastructure errors, or suppression identifiers.

## Files and local setup

| Project | Phase D files                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend | `src/plugins/communications/email-activity.api.ts`, `email-activity.service.ts`, and `communications.plugin.ts`. The migration is `src/migrations/1798900000000-BusinessEmailActivityIndexes.ts`. The focused suite is `test/communications/email-activity.ts`, with its command in `package.json`.                                                                                                                                                                                     |
| Web     | `apps/admin/src/email/`, Email routing in `AdminShell.tsx`, `NavigationIcon.tsx`, and `packages/admin-core/src/index.ts`, and the activity client and schema in `packages/api/`. The category chart uses the existing dashboard donut. The volume chart uses its own count series because the existing time-series chart takes a finance report and formats monetary amounts. Tables, status badges, date controls, pagination, metrics, and the detail drawer use existing components. |

The guarded migration applied `BusinessEmailActivityIndexes1798900000000` to `vendure_demo_market_ops`. It added Vendor and Market email ownership/date indexes and a batch membership lookup index. Existing records were preserved. On another local copy, apply it from the web root with capture configured as in the [Phase C report](EMAIL_SYSTEM_PHASE_C.md#local-setup).

```powershell
$env:DEMO_EMAIL_CAPTURE='true'
npm run demo:market-operations:migrate
```

Use the existing local Mailpit service. If stopped, run `docker compose up -d mailpit` from the backend root. Start or restart the following from the web root in four terminals. Set `DEMO_EMAIL_CAPTURE=true` and `DEMO_VENDOR_TERMS_QA=true` in the API and worker terminals to use the dedicated capture and no-charge profile.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

## Manual testing

Use the existing dedicated accounts and passwords from the [Phase B setup](EMAIL_SYSTEM_PHASE_B.md#dedicated-data). Set the same date range when comparing counts or looking for a record across pages.

1. Sign in as `email-qa-orchard@example.test`. Open [Vendor Email Overview](http://localhost:4322/vendor/email/overview) and select **Last 30 days** or a range containing your prior Phase C captures. Verify that Orchard announcements contribute to **Captured**, the marketing category, and the volume chart. A capture contributes zero to **Delivered**. The provider rate is unavailable for a capture-only cohort.
2. Open [Vendor Email Activity](http://localhost:4322/vendor/email/activity). Set **Captured** and **Marketing**, search for `announcement`, and open an Orchard message. Verify its status and capture timeline, historical From and Reply-To where stored, and the unavailable recipient state. Clear the search and change the category or date range to verify the result changes.
3. Sign in as `email-qa-manager@example.test`. Open [Market Email Overview](http://localhost:4322/market/email/overview) and [Market Email Activity](http://localhost:4322/market/email/activity). Verify the Orchard-only announcement is absent. Compare the Market's own history and counts. The database had zero Market captures at handoff.
4. While the dedicated buyer's Market announcement subscription is active, queue one announcement from the web root using the existing capture workflow below. Wait for the demo worker, then refresh Market Activity and Overview. Expect one new Market marketing row and an increment of one in Total and Captured when processing completes, with Delivered and the Orchard counts unchanged. Quiet hours and existing delivery limits still apply.

```powershell
$env:DEMO_EMAIL_CAPTURE='true'
$env:DEMO_VENDOR_TERMS_QA='true'
npm run demo:market-operations:email-fixtures -- --campaign MARKET_ANNOUNCEMENT
```

## Verification

- `npm run test:communications:email-activity` passed on a guarded disposable PostgreSQL database. It covered authenticated Vendor and Market scope, aggregate order ownership, grant denial, retry and batch deduplication, capture, acceptance, delivery, pending and failure evidence, filtering, pagination, and exclusion of SMS, account-security records, and protected destination data. The guard dropped the passing database and retained two earlier disposable databases after failures in the fixture and UUID handling that were corrected.
- The backend build, source typecheck, and targeted TypeScript lint passed. The changed frontend files typechecked. Existing unrelated type errors remain in `LoyaltyDashboard.tsx`, `table-navigation.ts`, and wider web fixtures. Focused frontend ESLint passed for the feature files and reported the existing `set-state-in-effect` error in `AdminShell.tsx`. Formatting, the checked-in Admin schema, and all three Phase D client operations were validated. The wider admin code generation command remains blocked by its existing `AddFulfillmentToOrderResult` error. The Phase D client follows the typed document pattern used by Phase C.
- A read-only query against `vendure_demo_market_ops` found one existing Orchard capture and zero Market captures. The manual UI walkthrough remains for the user.

Mailpit remains the internal tool for inspecting full captured messages. Phase D defers campaign editing, bulk actions, resend, body retention, exports, engagement tracking, and other sending changes.
