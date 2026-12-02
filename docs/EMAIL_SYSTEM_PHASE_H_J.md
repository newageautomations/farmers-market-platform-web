# Email system Phases H–J: orders, invoices, markets and operations

## 1. Summary

Phases H, I and J add order, invoice, market and operational email to the Phase G automation framework. Most routes are registered definitions with server-side recipient projections. A single typed content registry renders them, and every route passes through the existing intent, batching, delivery, consent, sender, credit and Activity boundaries. No new engine, queue, transport, ledger or configuration system was added.

- **Built-in essential routes** run without configuration and use protected credits. They cover the order confirmation and itemized receipt (now including guest buyers), settled refunds, cancellations, pickup confirmations and the new invoice issuance. The existing producers were extended, not duplicated. The Automations workspace lists these routes read-only.
- **Optional automations** start disabled and use discretionary credits. They reuse the Phase G versioned configuration, publisher-bound authority, guards, history and follow-up framework. The catalog has 19 publishable definitions, including the Phase G preorder pilot. Three more are registered but unavailable because a prerequisite is missing.
- **Configurable transactional actions** reuse the campaign row as an automation dispatch envelope (`classification = 'TRANSACTIONAL'`). Phase G's guard, evidence query, follow-up prerequisites and Activity attribution therefore apply unchanged. Recipients are purpose-bound references created only by the server (`recipientRef`). Delivery resolves them to a destination again at freeze and at submission.
- **Guest invoice access** adds a hash-backed, read-only capability that travels in the URL fragment, and a minimal viewer at `/auth/invoice` on the account origin. Online payment from that link is unavailable (§7).

Phase F (template customization) remains deferred. All content is fixed plain text.

## 2. Modified files

**Backend (`farmers-market-platform`)**

- New: `src/plugins/communications/content.ts` (typed contracts and fixed renderer), `src/plugins/communications/automations/catalog.ts` (definitions, recipients, actions and built-in rules), `src/plugins/communications/invoice-access.service.ts`, `src/communication-operational-projections.ts` (owner-scoped sources, recipients and content), `src/plugins/market-operations/invoice-facts.ts`, `src/migrations/1799200000000-BusinessEmailOperationalRoutes.ts`, `scripts/market-operations-demo/email-operational-fixture.ts` and `test/communications/email-operational.ts`.
- Extended: `communications/` `types.ts`, `entities.ts`, `intent.service.ts` (built-in invoice route, guest binding, stale-fact bound, `dispatch`), `eligibility.service.ts` (purpose-bound destinations and transactional automation guard), `batching.service.ts`, `delivery.service.ts`, `templates.ts`, `entitlement-usage.ts`, `http.ts` (`POST /communications/invoice-access`), `communications.plugin.ts`, `email-activity.service.ts` and `email-activity.api.ts`. In `automations/`: `registry.ts`, `worker.ts`, `policy.ts`, `scheduling.ts` (`HOURS_BEFORE`), `api.ts` and `reader.ts`.
- Domain facts were added inside the existing transactions. `market-operations/service.ts` publishes the issued, offline-payment, offline-refund and cancelled invoice facts and the previous booth on assignment facts. `payments/invoice.service.ts` publishes verified Stripe payment and completed refund facts. `farmers-market/services/occurrence.service.ts` adds the previous schedule to `OccurrenceRevised`.
- `communication-projections.ts` adds guest purchase support and itemized content. `vendure-config.ts` wires the links and the viewer URL. `scripts/market-operations-demo/run.ts`, `package.json`, `test/communications/fixture.ts`, and `test/communications/email-automations.ts` (one assertion now finds the pilot in the larger definition list).

**Web (`farmers-market-platform-web`)**

- `apps/admin/src/email/EmailAutomationEditor.tsx`, `EmailAutomations.tsx` and `EmailActivity.tsx`. These reuse the Phase G metadata editor and the existing `FarmstandSelect` (native `optgroup` categories; a combobox was not needed for about 20 options), `FarmstandTable`, `Badge` and the DDN-03 `Dropdown`. No new component was added.
- `packages/api/src/business-email-automations.ts` and `business-email-activity.ts`, the regenerated `packages/api/schema/*.graphql`, `provenance.json` and `src/generated/*`.
- `scripts/extract-schema.ts`, which now includes the email schema and permission sources (§12).
- New: `apps/storefront/src/pages/auth/invoice.astro`. It reuses the storefront `WorkspacePanel` and `WorkspaceTable` adapters, the account-panel layout and the facts-row convention. The Admin `InvoiceTable` is a React Admin component, and the guest page is server-rendered Astro on the account origin, so it was not used.

## 3–4. Catalog

Status key: **Verified** means implemented and exercised by the suite. **Implemented** means implemented and wired, with route coverage limited to the noted scope. **Unavailable** means registered but not publishable. Definitions apply to Market businesses unless noted.

| Key                                                                 | Purpose                                   | Trigger and timing                                                                                     | Recipient authority                                                      | Default and credits     | Status                                                                                         |
| ------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------- |
| built-in order confirmation                                         | `PURCHASE_CONFIRMATION`                   | Verified paid `MarketplaceOrderPlaced`                                                                 | Verified buyer, or the frozen checkout contact of that exact guest order | Built-in, protected     | Verified (account and guest)                                                                   |
| built-in refund                                                     | `REFUND_SETTLED`                          | `MarketplaceRefundSettled`, settled only                                                               | Verified buyer                                                           | Built-in, protected     | Verified                                                                                       |
| built-in cancellation                                               | `ORDER_CANCELLED`                         | Unfulfilled-cancel `InventoryOperationApplied`                                                         | Verified buyer                                                           | Built-in, protected     | Verified                                                                                       |
| built-in pickup                                                     | `PICKUP_STATUS`                           | Handover or fulfillment-cancel operation                                                               | Verified buyer                                                           | Built-in, protected     | Verified (partial)                                                                             |
| built-in invoice issued                                             | `INVOICE_ISSUED`                          | `market.invoice.issued` when the invoice is issued `OPEN`                                              | Frozen invoice recipient                                                 | Built-in, protected     | Verified (external)                                                                            |
| `order-pickup-reminder` (Vendor), `market-pickup-reminder` (Market) | `PICKUP_REMINDER`                         | Date-relative to the current occurrence start. 0–14 days before at a local time, or 1–720 hours before | Verified customer on the order. Guests are excluded                      | Disabled, discretionary | Verified (Market). Vendor reminders are revalidated but not replanned on reschedule            |
| `invoice-due-soon`                                                  | `INVOICE_DUE_SOON`                        | 1–30 days or hours before `dueAt`. Up to two follow-ups                                                | Invoice recipient                                                        | Disabled, discretionary | Verified                                                                                       |
| `invoice-overdue`                                                   | `INVOICE_OVERDUE`                         | 1–30 days after `dueAt`. Up to two follow-ups. Only due dates after publication are enrolled           | Invoice recipient                                                        | Disabled, discretionary | Implemented                                                                                    |
| `invoice-payment-received`                                          | `INVOICE_PAYMENT`                         | `market.invoice.payment` that leaves a balance                                                         | Invoice recipient                                                        | Disabled, discretionary | Implemented                                                                                    |
| `invoice-paid-in-full`                                              | `INVOICE_PAID`                            | `market.invoice.payment` that settles the invoice                                                      | Invoice recipient                                                        | Disabled, discretionary | Implemented                                                                                    |
| `invoice-refunded`                                                  | `INVOICE_REFUNDED`                        | `market.invoice.refunded`, completed only                                                              | Invoice recipient                                                        | Disabled, discretionary | Implemented                                                                                    |
| `invoice-cancelled`                                                 | `INVOICE_CANCELLED`                       | `market.invoice.cancelled`, issued invoices only                                                       | Invoice recipient                                                        | Disabled, discretionary | Implemented                                                                                    |
| `market-preorder-opening`                                           | `PREORDER_WINDOW_OPEN`                    | Phase G pilot, unchanged                                                                               | Exact-scope subscribers                                                  | Disabled, discretionary | Preserved                                                                                      |
| `market-day-reminder`                                               | `MARKET_REMINDER` / `MARKET_ANNOUNCEMENT` | 0–14 days or hours before a public occurrence                                                          | Confirmed Vendor owners, **or** Market announcement subscribers          | Disabled, discretionary | Implemented                                                                                    |
| `market-rescheduled`                                                | `MARKET_RESCHEDULED`                      | `OccurrenceRevised` with a changed start or end                                                        | Confirmed Vendor owners, **or** verified customers with orders           | Disabled, discretionary | Implemented                                                                                    |
| `market-cancelled`                                                  | `MARKET_CANCELLED`                        | `OccurrenceCancelled`                                                                                  | Confirmed Vendor owners, **or** verified customers with orders           | Disabled, discretionary | Implemented                                                                                    |
| `application-submitted`                                             | `APPLICATION_SUBMITTED`                   | `market.application.submitted`                                                                         | Verified Market owner only                                               | Disabled, discretionary | Implemented                                                                                    |
| `application-accepted` / `-declined`                                | `APPLICATION_ACCEPTED` / `_DECLINED`      | `market.application.status`                                                                            | Applicant Vendor owner, or the verified submitting account               | Disabled, discretionary | Verified (accepted)                                                                            |
| `application-information-requested`                                 | `APPLICATION_INFO_REQUESTED`              | Status fact with a `requestId`, while the request awaits a response                                    | Applicant                                                                | Disabled, discretionary | Implemented                                                                                    |
| `booth-assigned` / `booth-changed`                                  | `BOOTH_ASSIGNED` / `_CHANGED`             | `market.booth.assigned`, split by the previous booth                                                   | Linked, verified Vendor owner, on a published plan                       | Disabled, discretionary | Verified (assigned, through the worker; changed by eligibility)                                |
| `document-requested`                                                | `DOCUMENT_REQUESTED`                      | `documents.request.created`                                                                            | Requested Vendor owner                                                   | Disabled, discretionary | Implemented                                                                                    |
| `market-new-dates`                                                  | none                                      | –                                                                                                      | –                                                                        | –                       | Unavailable: occurrences have no publication state separate from generation                    |
| `application-opportunity`                                           | none                                      | –                                                                                                      | –                                                                        | –                       | Unavailable: there is no Vendor marketing consent purpose or audience                          |
| `document-expiring`                                                 | `DOCUMENT_EXPIRING` (contract only)       | –                                                                                                      | –                                                                        | –                       | Unavailable: expiry lives in the Vendor document library and needs a dedicated date projection |

Event routes use `IMMEDIATE` or `ELAPSED_HOURS` timing and a 24-hour missed window. Date-relative routes use a 60-minute missed window. Every definition requires `ManageOwnEmailAutomations` plus its source read permission, such as `ReadOwnMarketBilling`, `ReadOwnMarketApplications`, `ReadOwnMarketAssignments`, `ReadOwnDocuments`, `ReadOwnMarket`, or `ReadOwnOrders`/`ReadOwnMarketOrders`. The subscriber reminder also requires `ManageOwnMarketing`. Operators see only the definitions whose source permission they hold.

## 5. Existing communications

- **Order confirmation and receipt.** The existing `PURCHASE_CONFIRMATION` intent now renders one itemized receipt from the recorded `line_financial_allocation` and `purchase_financial_snapshot` values. It shows lines, unit prices, discounts, subtotal, tax, other captured charges, the total and the verified amount paid, with pickup details. It is one logical email using one protected credit. The subject keeps its existing prefix: `Purchase confirmation <code> (receipt)`.
- **Refund, cancellation and pickup** keep their producers, keys and subjects, with richer scoped content. The cancellation text never claims a refund. A partial handover lists what was handed over and what is still outstanding.
- **Metering fix.** Under credit metering, cancellation and pickup notices were suppressed because operation projections report `settled: false`. They now qualify through their verified, settled purchase.
- **Stale facts.** Built-in facts older than seven days are consumed without sending. Guest receipts must be fresh (24 hours). The demo database had 183 order and 151 inventory facts that the email consumer had never consumed, the oldest from October 14. This bound drains them instead of sending stale email to Mailpit. Only facts from the last seven days can still send on the first worker start: 4 orders, 3 inventory operations and the 2 fixture invoices.
- **Native payment requirement (unchanged).** The confirmation projection still requires a settled native payment that matches the captured amount. 14 of the 206 demo purchases have no native payment row. They include the existing frozen guest orders, so those buyers, whether guest or account, receive no confirmation. Relaxing this would weaken payment verification, so it was left as is.

## 6. Duplicate prevention and supersession

- Built-ins keep one logical key per source (`PURPOSE:sourceId:EMAIL`). A guest receipt keeps the purchase key, so claiming an account later never resends it. Invoice issuance is keyed per invoice, so a replayed fact or a later edit never sends it again.
- Configurable automations use one logical key, a hash of business, purpose, execution source key, step, timing and recipient. When two equivalent automations plan the same transition, timing and recipient, the second records `EQUIVALENT_AUTOMATION_DUPLICATE` and nothing is sent. Different timings and follow-up steps remain distinct.
- Built-in routes cannot be created as automations, so the two never overlap. Payment-received covers partial payments and paid-in-full covers the final payment, so one payment can produce only one of the two.
- Date-relative routes inherit Phase G supersession: a changed due date or occurrence start cancels the old unsubmitted steps and plans new ones. Every submission rechecks current state. A paid, cancelled or reserved invoice, a completed or cancelled pickup, a stale schedule, a resolved request or a replaced booth skips. Follow-ups require positive evidence from the previous step for the same recipient.
- Pickup-holding customers are not offered as a market-day reminder audience. They use the pickup reminder, which avoids two equivalent reminders.

## 7. Guest receipt and external invoice security

- **Guest receipt.** The destination is the `checkout_contact` of that exact committed order, and it must be frozen. The checkout's unverified user must be that order's buyer. The route never establishes verification or consent. Eligibility accepts the reference only for `PURCHASE_CONFIRMATION` and only as `checkout:<that order>`. Every other route keeps the verified-account rule. Guest receipts have no order link.
- **Invoice recipient.** The destination is the invoice's frozen `recipientSnapshot`, bound by a recipient revision digest. No configuration can supply an address.
- **Capability.** The 256-bit value is derived per delivery attempt (HMAC). Only its SHA-256 hash is stored, bound to the invoice, the Market, the `INVOICE_VIEW` purpose and the recipient revision. It expires after 90 days. A void invoice or a changed recipient revokes it permanently. A suspended Market makes it unavailable only temporarily. Viewing is read-only and never consumes the capability.
- **Viewer.** The email link is `${PLATFORM_ACCOUNT_ORIGIN}/auth/invoice#access=…`. The page posts the fragment to the same origin and removes it from history, so the value never appears in URLs, server logs or referrers. Responses use `no-store`, `no-referrer` and `noindex`, and the page loads no third-party resources. The backend limits each client to 60 views per 15 minutes and each capability to 120 per hour. The storefront forwards an opaque client digest for the per-client bucket. The viewer shows only the Market name, recipient name, dates, charges, total, paid, outstanding and status. It omits notes, directory data and documents.
- **Guest payment.** Not offered. Stripe invoice collection requires a verified Vendor route (`StripeInvoiceRecipient`), so the viewer says online payment is unavailable from the link. Account-linked recipients get the authenticated `/vendor/booths` link instead.

## 8. Consent and recipient limitations

- Transactional authority never implies marketing consent. The only marketing route added is the subscriber market-day reminder, which reuses the existing `MARKET_ANNOUNCEMENT` exact-scope consent, withdrawal, frequency and quiet-hours path with fixed server copy. **Decision (confirmed November 29, 2026):** the approved `MARKET_ANNOUNCEMENT` notice covers market-day reminders, so no new purpose or notice is needed.
- **Decision for you:** Vendor and Market recipients resolve to the single verified owner account of the business, and other employees are not emailed. A notification-preference model for other staff would be a separate extension.
- An account-only applicant (no Vendor) can receive decisions but gets no application link. There is no Vendor-facing marketing audience (J5).

## 9. Content contracts and Phase F inventory

`content.ts` defines one typed `ContentData` union and a `contentContracts` inventory listing required, optional and sensitive fields for every purpose. The fixed renderer reads only that data, never entities.

| Family                                                                      | Required sections and variables                                                                                                                                                                                                                                                                | Sensitive                                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Orders (confirmation, refund, cancellation, pickup status, pickup reminder) | business, order code and date, vendors, lines (product, variant, quantity, unit, discount, total), subtotal, tax, total, paid, payment status, fulfillment schedule, venue and instructions. Purpose extras: refunded amount and scope, cancelled lines, fulfilled lines and outstanding count | lines, paid, order link                          |
| Invoices (issued, due soon, overdue, payment, paid, refunded, cancelled)    | Market, invoice number, issue and due dates, timezone, recipient name, charges, total, paid, outstanding, status. Purpose extras: payment amount, method and date, refunded amount and method                                                                                                  | recipient, lines, balance, guest capability link |
| Markets (reminder, rescheduled, cancelled)                                  | Market, schedule, previous schedule (rescheduled), venue, instructions, audience, the recipient's own order codes                                                                                                                                                                              | order codes                                      |
| Applications                                                                | Market, application title, `#reference`, applicant business name. Information requests add a request summary (question count and document titles)                                                                                                                                              | none (answers and reviewer notes are excluded)   |
| Booths and documents                                                        | Market, schedule, venue, booth label, previous booth; document title and due or expiry date                                                                                                                                                                                                    | none                                             |

## 10. Migrations and environment

- `BusinessEmailOperationalRoutes1799200000000` is additive. It makes `customerId` nullable on intents and batches, adds `recipientRef`, adds `classification`, `sourceType` and `sourceId` to campaigns with a purpose check, adds the `communication_invoice_access` and `communication_access_rate` tables, and replaces the batch membership guard. It was applied to `vendure_demo_market_ops` with `npm.cmd run demo:market-operations:migrate`. No reset or seed was run.
- No new variables are needed. `PLATFORM_ACCOUNT_ORIGIN` supplies the viewer URL and customer links, and `ADMIN_ORIGIN` supplies the business links. The existing `DEMO_EMAIL_CAPTURE` and credit simulation settings apply. Restart the API and worker to load the new code.

## 11. QA fixture

```powershell
$env:DEMO_EMAIL_CAPTURE='true'
npm.cmd run demo:market-operations:email-fixtures -- --operational phase-hj --due-hours 48 --minutes 10
```

The fixture uses the Email QA Market (42), the Email QA Orchard and the dedicated owner accounts. Through normal Market Operations commands it creates a public market date two days out with the Orchard confirmed. It adds a verified Orchard directory link and the external recipient `email-qa-external@example.test`, which has no platform account. It publishes the `Email QA booths` layout and plan (spaces QA-1 to QA-3), assigns QA-1 to the external entry and QA-2 to the Orchard, and issues both invoices. It then checks that each `market.invoice.issued` fact exists. Repeating a slug reuses every record. Use a new slug for fresh due times. The run for this report created occurrence **118** and invoices **169** (external) and **170** (Orchard), both due December 1 at 4:36 p.m. CT. It writes no email, automation or credit evidence. For an isolated credit balance, set `$env:DEMO_EMAIL_CREDIT_SIMULATION='true'` and `$env:DEMO_EMAIL_CREDIT_SCENARIO='phase-hj'` in the API, worker and fixture terminals and run `npm.cmd run demo:market-operations:email-credit-fixtures`.

## 12. Verification

- `npm.cmd --prefix ../farmers-market-platform run test:communications:email-operational` passed all eight groups on a disposable database. They cover catalog wiring and classification, the receipt and guest binding, built-in refund, cancellation and handover with essential credits, pickup reminder and obsolete skip, and applicant authority and owner scoping. They also cover a booth assignment sent through the worker and an SQL smoke test of every source kind and purpose with unknown or malformed ids. On the invoice side they cover issuance with guest capability isolation, revocation and expiry, the `POST /communications/invoice-access` headers and body, Activity related records and automation links, the due reminder with follow-ups, partial-payment balance, deduplication and obsolete follow-up. They finish with disabled-automation cancellation and one simulated credit per capture.
- The Phase G suite (`email-automations`, four groups) and the Phase E suite (`email-credits`, five groups) also pass.
- Eight disposable databases from failed runs during development were retained under the normal harness policy (`vendure_test_email_ops_*`).
- **Static checks.** The backend TypeScript check is clean, and the demo scripts introduce no new errors (the storefront-shop and Willow errors already existed). The web TypeScript check shows only the three existing errors (LoyaltyDashboard and table-navigation). The storefront Astro check reports 0 errors. ESLint and Prettier pass on the touched web files. All 11 parsed Email client operations validate against the regenerated Admin schema.
- **Boundary check.** `scripts/check-boundaries.ts` stops at the untouched `apps/admin/src/DashboardWidgets.tsx`.
- **Schema regeneration.** The Admin schema previously carried hand-added email types that the extractor did not produce, and `npm run graphql:schema` dropped them. The extractor now reads the email schema and permission sources (and `automations/api.ts` declares its permission name as a literal), so regeneration is reproducible. The regenerated schema files are reordered against `HEAD` and include newer Vendure native types.
- No browser previews or UI walkthroughs were run, as instructed, and the AGENTS label/value alignment check was not measured in a browser.

## 13. Manual testing

Start the API, worker, admin and storefront with capture on (Phase G report §Local setup). Then sign in as `email-qa-manager@example.test` or `email-qa-orchard@example.test` with the existing QA password, and check [Mailpit](http://127.0.0.1:8025).

1. **Receipt.** Run `npm.cmd run demo:market-operations:email-fixtures -- --credit-order`, or buy as `email-qa-buyer@example.test`. Expect one `Purchase confirmation <code> (receipt)` email with itemized lines, totals, `(payment verified)` and pickup details, and one protected credit.
2. **Guest receipt.** Check out on the Email QA storefront as a guest with a new address, using a checkout route that records a native settled payment, such as the local test payment (see the native payment note in §5). Expect one receipt to that address with no order link and no account created. Claiming the account later sends no second receipt.
3. **External invoice.** After the fixture, expect `Invoice #169 from Email QA Market` to `email-qa-external@example.test`, with a `View your invoice` link. The link should show only invoice 169. Changing a character of the fragment shows Invoice unavailable. Invoice #170 reaches the Orchard owner with the `/vendor/booths` link.
4. **Reminder and follow-up.** In [Market Automations](http://localhost:4322/market/email/automations), create **Invoice due soon** with _Hours before_ 48 and a 1-hour follow-up, then enable it. Run the fixture with a new slug (`--operational phase-hj-2 --due-hours 48 --minutes 10`). About 10 minutes later expect two `Invoice #<id> is due soon` emails, one for the external invoice and one for the Orchard invoice. Before the follow-up, record a full cash payment for the external invoice in [Booth invoices](http://localhost:4322/market/finances/invoices). Its follow-up should show **Skipped** and send nothing, while the Orchard invoice's follow-up still sends with its current balance.
5. **Market and application.** Enable **Market date changed** for Confirmed vendors and **Application accepted**. Change the start time of occurrence 118 in Occurrences: the Orchard owner gets `Email QA Market market date changed` with the previous and new times. Publish an application, submit it from the storefront as the Orchard, and accept it: expect `Application accepted by Email QA Market` with no answers included.
6. **Booth change and Activity.** Enable **Booth assignment changed**, then move the Orchard from QA-2 to QA-3 in [Assignments](http://localhost:4322/market/assignments/118). Expect `Booth changed at Email QA Market` (QA-2 → QA-3). In [Email Activity](http://localhost:4322/market/email/activity), the record shows the purpose, the Market sender, the automation execution link and the related booth assignment. [Credits](http://localhost:4322/market/email/credits) shows one discretionary credit per email.

## 14. Limitations and deferred work

- Unavailable: new market dates (J1), application opportunity marketing (J5) and document expiry (J13), for the reasons in §3–4.
- There is no guest online payment, no PDF or attachments, no template customization and plain text only.
- Vendor pickup reminders are revalidated at submission but not replanned after an occurrence revision.
- Booth emails send only for assignments made on a published plan. Publishing a plan later does not backfill them.
- Overdue reminders never enroll invoices already overdue at publication.
- Activity shows no historical destination address for new routes, because only purpose-bound references are stored. A future attribution design needs a privacy review.
- Production review is pending for the seven-day stale bound and for whether owner-only recipients suit larger teams.

## 15. Integrated testing correction (November 29, 2026)

The suites in §12 passed on disposable databases, but manual testing in `vendure_demo_market_ops` failed. The evidence below comes from persisted `job_record`, `platform_outbox_record`, `platform_consumer_receipt`, intent, batch, attempt and credit rows, and from the Mailpit API. The manual-testing terminal logs referred to in the request were not available in this session (no Terminal-panel tabs were open), so none of the findings rely on them.

### Root causes

**1. Worker failures (jobs 214178 … 214232).** Every failed `communications-transactional` and `communications-recovery` job stored only `COMMUNICATION_CONSUMER_RETRY`. The underlying exception was `COMMITTED_DOMAIN_FACT_REQUIRED`, thrown while consuming three `MarketplaceOrderPlaced` facts from November 27 (orders 359, 366 and 370).

- These are Stripe Connect grouped-payment purchases. Their `purchase_financial_snapshot` uses `schemaVersion` 2 with a null `paymentId`, and their settled native payments are recorded per vendor obligation in `purchase_payment_allocation`.
- The receipt projection joined only `snapshot.paymentId`, so it returned no projection and the fact was retried forever.
- The sweep then threw at its end. That aborted the rest of the lane (`collect`, `finalize`, `delivery.sweep('TRANSACTIONAL')`) and the recovery lane, and it logged nothing.
- All 14 purchases that §5 described as having "no native payment row" are these schema-2 purchases. That statement in §5 was wrong. Any Stripe checkout on the storefront would have blocked the lane again for seven days.
- Classification: **durable fact consumption**, caused by a projection defect.

**2. Unexpected order confirmations.** Mailpit held 29 messages, all captured at 16:47 local time: 27 receipts for 27 distinct orders and 2 pickup updates. No order received two receipts.

- They were *previously pending* attempts 24–52. An earlier worker run on November 28 at 21:14 local, before the seven-day bound existed, created them from historical facts dated October 13 to November 3.
- They were submitted in the three sweeps after the restart (16:47–16:49) that completed. Those sweeps each drained 100 old facts, which the new bound now marks stale. The fourth sweep reached the three schema-2 facts and failed again.
- Each order kept one logical key, one batch and one attempt, so existing delivery records were respected.
- The seven-day cutoff worked for consumption, but it did not cover intents that already existed.
- No QA credits were consumed. Every `SIMULATED:*` bucket shows 0 reserved and 0 committed, and no reservation exists after 16:40. The worker therefore ran ordinary capture with credits not metered, which does not match the fixture terminals.

**3. `--credit-order` `BAD_USER_INPUT`.** These were two stale fixture assumptions, not a commerce regression.

- The `selectCommerceContext` call declared `$id:ID!` and sent `null` for the direct Vendor context. The schema argument is nullable (`occurrenceId: ID`), so GraphQL rejected the variable before any commerce logic ran.
- After that fix, the improved error named the next failure: `addItemToOrder: PREORDER_OCCURRENCE_REQUIRED`. `ContextCartInterceptor` deliberately refuses shop-API cart edits in a bare `DIRECT_VENDOR` context. That rule predates H–J, so this fixture had been stale since then.
- A Vendor storefront sells only for a Market date. The fixture now does what the Vendor storefront does: `selectCommerceContext(occurrenceId)` on the Orchard's channel, then `addVendorPreorderItem`, followed by the normal contact, pickup, terms and guarded local test-payment checkout.

**4. Missing invoice emails (169–174).** Each step from issuance through intent creation succeeded.

- The six `market.invoice.issued` facts were consumed and created intents 54–59, all `BATCHED`.
- The marketing lane, which still completed, finalized their batches and created attempts 54–59. Every attempt stayed `PENDING`, with no claim and no call marker.
- Processing stopped at step 8, provider submission, because only the failing transactional and recovery lanes submit transactional attempts. The receipt for order 381 (intent 53) was stuck the same way.
- Credits, stale-fact policies and scenario configuration did not contribute.

**5. Storefront controls.** This was a frontend defect, not ineligible data.

- The live API reported occurrences 116 and 117 as `Available at this market` (quantity 98).
- The running storefront dev server answered `504 Outdated Optimize Dep` for `graphql`, `zod`, `konva`, `react-konva` and `libphonenumber-js/max`. The `ShopMarketSelection`, `VendorPreorderBanner`, `FeaturedAdd`, `ProductPurchase` and `MarketPurchase` islands import them through the linked `@market/ui`, `@market/api` and `@market/config` sources.
- Those islands therefore never hydrated. The buttons rendered enabled but had no handlers, so they produced no requests.
- After its 16:21 restart the dependency optimizer never committed a re-optimization. The cause of the stall was not confirmed, because Astro refuses a second isolated dev server in the same project.
- Separately, occurrences 118–120 (from the operational fixture) appeared in the picker with no offering.

### Corrections

| Area | Change | Files |
| --- | --- | --- |
| Receipt projection | Accepts schema-2 purchases only when every allocation's native payment is `Settled`, on that order, for its allocated amount and currency, with capture evidence, and the allocations sum to `capturedAmount`. All 14 schema-2 purchases now project, and the schema-1 result is unchanged. | `src/communication-projections.ts` |
| Sweep isolation | An unconsumable fact no longer aborts the lane. It stays durable and is retried. Each failure is logged as `Built-in fact <eventId> (<type>) not consumed: <code>`. Delivery failures log the attempt id and code. Logs carry only domain codes or the error class and SQLSTATE, never messages, payloads, addresses, capabilities or credentials. | `communications/intent.service.ts`, `delivery.service.ts`, new `error-code.ts` |
| Activation boundary | New table `communication_route_activation`. The first process that starts with delivery enabled records one row per built-in route (`builtin:<fact type>:v1`). A fact committed before its route's activation is consumed with `BEFORE_ROUTE_ACTIVATION`, and a fact past the window is consumed with `BUILT_IN_FACT_STALE`. Neither sends. Bump the key version to activate a changed route afresh. Configurable automations keep their existing publication boundary. | new migration `1799300000000-CommunicationRouteActivation.ts`, `intent.service.ts` |
| Pending expiry | Before its first provider call, a built-in notice whose *source fact* is past the seven-day window is suppressed with `TRANSACTIONAL_NOTICE_EXPIRED`. It is never marked delivered. Attempts that already have a call marker keep idempotency and reconciliation unchanged. Notices legitimately pending across a restart still send. | `communications/eligibility.service.ts` |
| Credit-order fixture | Nullable variable. The order is placed from the Orchard's storefront for the fixture's upcoming Market date (`addVendorPreorderItem`). A failure now names the operation, the HTTP status, and each error code, path and bounded message, with email addresses and long tokens masked. | `scripts/market-operations-demo/email-fixtures.ts` |
| Operational fixture | Configures the existing approved QA listing on its occurrence through `OccurrenceOfferingService`, and reports the offering window and storefront URL. New `--days-ahead 2..6` option. Rerunning an earlier slug backfills only the missing offering. | `email-operational-fixture.ts` |
| Credit scenario | `phase-hj-qa` uses new dedicated simulation plans `local-email-credit-qa-{orchard,market}-manual-qa`, each with 100 included and 20 protected credits. Existing plans, scenarios and consumed balances are unchanged. No real plan or billing record is touched. | `email-credit-fixtures.ts` |
| Startup diagnostics | `serve`, `worker` and email fixture commands print `Email delivery: …; simulated credits, scenario …; vendor terms QA profile …`. | `scripts/market-operations-demo/run.ts` |
| Storefront | `vite.optimizeDeps.include` pre-bundles the five linked-package dependencies at startup, so islands no longer depend on runtime re-optimization. | `apps/storefront/config.ts` (web) |

The CSRF startup warning is unchanged and out of scope. Per §9 of the request, it is recorded here as a separate security follow-up.

### Active development configuration

Run these in the API, worker and every fixture terminal, from `farmers-market-platform-web`:

```powershell
$env:DEMO_EMAIL_CAPTURE='true'; $env:DEMO_EMAIL_CREDIT_SIMULATION='true'; $env:DEMO_EMAIL_CREDIT_SCENARIO='phase-hj-qa'; $env:DEMO_VENDOR_TERMS_QA='true'
```

`DEMO_EMAIL_CAPTURE=true` is also in the backend's `.env.demo-market-operations`. The other three can only come from the shell, and the startup line shows which mode each process selected. `DEMO_VENDOR_TERMS_QA=true` turns on the no-charge local checkout and Email QA Orchard sales readiness. While it is set, it disables the Stripe sandbox settings.

The migration was applied with `npm.cmd run demo:market-operations:migrate` (additive, no reset or seed). The scenario was created with `npm.cmd run demo:market-operations:email-credit-fixtures` and the settings above. Route activation was recorded at 17:23:18 CT on November 29.

### Verification

- `test:communications:email-operational` passed all groups on a disposable database. They include a new regression group:
  - An unconsumable fact beside a fresh order leaves the receipt captured and the fact durable.
  - The aged fact drains as `BUILT_IN_FACT_STALE`, and reprocessing sends nothing more.
  - A fact predating activation is consumed with `BEFORE_ROUTE_ACTIVATION` and creates no intent.
  - An attempt already `PENDING` whose source fact ages past the window ends `SUPPRESSED`, with no call marker and an intent reason of `TRANSACTIONAL_NOTICE_EXPIRED`.
  - Log codes are sanitized.
- `test:communications:focused` passed every group, then stopped at `acceptance.ts:779` with `error.permission-invalid`. That step updates a role with the `ReadOwnBilling` permission, which this composition does not register, and is unrelated to communications. Its database was retained under the harness policy.
- Backend `tsc` is clean. The demo-script check reports only the existing `storefront-shop-fixture` errors. Prettier and ESLint pass on the touched new files.
- The new projection SQL was checked read-only against the demo database: orders 359, 366 and 370 now project, and the schema-1 count is unchanged at 69 of 192.
- **Integrated results (API and worker restarted at 17:52 CT):**
  - **Worker.** From 17:53 to 18:03, every `communications-transactional`, `-recovery` and `-marketing` job completed (33 jobs, none failed). The last `COMMUNICATION_CONSUMER_RETRY` came from the old worker's 17:52:00 job.
  - **Schema-2 facts.** The facts for orders 359, 366 and 370 were consumed with `BEFORE_ROUTE_ACTIVATION`.
  - **Recovered pending mail.** At 17:53, attempts 53 and 55–59 were captured, one email each, and their intents remained `BATCHED`. This recovery used the normal delivery path, with no marker reset:
    - receipt `RJ8QN6JRWRLMWG74` to `email-qa-buyer@example.test`;
    - invoices #171 and #173 to `email-qa-external@example.test`;
    - invoices #170, #172 and #174 to the Orchard owner.
  - **Invoice 169.** It is correctly suppressed (`COMMITTED_DOMAIN_FACT_REQUIRED`, attempt `EMPTY_ELIGIBLE_BATCH`), because it was cancelled at 16:51 CT before submission.
  - **Reprocessing.** Rerunning the three operational slugs reused every invoice and created no new fact. Intents stayed at 59 and Mailpit at 35.
  - **Offerings.** The same reruns backfilled offerings 1937–1939 on occurrences 118–120. The live API now reports 118 as `Available at this market`.
  - **Credits.** The six captures were metered against `SIMULATED:phase-hj` (Market: 6 committed of 10), not `phase-hj-qa`. The worker terminal still carried `DEMO_EMAIL_CREDIT_SCENARIO=phase-hj`. This was an environment issue, and the startup line makes it visible.
- **Integrated results (API, worker and storefront restarted with `phase-hj-qa` at 18:05–18:06 CT):**
  - **Storefront.** The optimizer now pre-bundles `graphql`, `konva`, `libphonenumber-js/max`, `react-konva` and `zod`. No island module in the graph returns 504.
  - **Receipt.** `--credit-order` completed and placed order **384** (`F7GJKWUG8VW8J67M`, `PaymentSettled`) for occurrence 116. Its fact was consumed and the attempt captured. Mailpit holds exactly one `Purchase confirmation F7GJKWUG8VW8J67M (receipt)` to `email-qa-buyer@example.test`. It lists the line (2 × $6.00), subtotal, tax, total, `Amount paid: $12.00 (payment verified)`, the pickup details and the order link.
  - **External invoice.** `--operational phase-hj-qa --due-hours 48 --minutes 10 --days-ahead 5` created occurrence **121** (December 4, 11:00 CT). Its offering 1940 has preorders open until December 4, 08:00 CT. External invoice **175** produced exactly one email to `email-qa-external@example.test`.
    - Its link is `http://auth.platform.localhost:4321/auth/invoice#access=…`. The page returns 200.
    - `POST /communications/invoice-access` with that capability returns `AVAILABLE` for invoice `#175` (`OPEN`, $50.00 outstanding), with `no-store` and `no-referrer`. A one-character change returns `UNAVAILABLE`.
  - **Account-linked invoice.** Invoice **176** produced exactly one email to the Orchard owner. It carries only the `/vendor/booths` link and no guest capability.
  - **Credits.** The three new captures committed three Market credits in `SIMULATED:phase-hj-qa` (3 of 100). The Orchard `phase-hj-qa` balance is unchanged, because customer orders on a Market date and booth invoices are both sent by the Market.
  - **Reprocessing.** Rerunning `--credit-order` reused order 384. Rerunning the `phase-hj-qa` slug reused invoices 175 and 176. Mailpit stayed at 38, each subject remained at one message, and the 61 captured attempts equal 52 earlier + 6 recovered + 3 new. Every communications job since 18:05 completed.
  - **Not exercised by me:** the invoice due-soon reminder, which needs an automation published in Admin before a fresh issuance (scenario 3 below), and the browser interactions themselves.

### Manual walkthrough

Start the four processes from `farmers-market-platform-web`. In the API and worker terminals, and in any fixture terminal, run this first:

```powershell
$env:DEMO_EMAIL_CAPTURE='true'; $env:DEMO_EMAIL_CREDIT_SIMULATION='true'; $env:DEMO_EMAIL_CREDIT_SCENARIO='phase-hj-qa'; $env:DEMO_VENDOR_TERMS_QA='true'
```

Then start them with `npm.cmd run demo:market-operations:serve`, `:worker`, `:admin` and `:storefront`. The API and worker startup lines must read `simulated credits, scenario phase-hj-qa`. Check [Mailpit](http://127.0.0.1:8025) and the Market's [Email Credits](http://localhost:4322/market/email/credits). The QA password is in `scripts/market-operations-demo/email-fixtures.ts`.

1. **Purchase and receipt.** Open the [Email QA Market shop for occurrence 121](http://email-qa-market.localhost:4321/shop?occurrence=121). Occurrences 116–120 also sell until December 1, 08:00 CT. Sign in as `email-qa-buyer@example.test`, add Email QA apples, and check out with the local test payment. Expect one `Purchase confirmation <code> (receipt)` email with itemized lines and `(payment verified)`, and one Market credit consumed. `npm.cmd run demo:market-operations:email-fixtures -- --credit-order` reproduces this without the browser. It reuses order 384 for the same scenario.
2. **External invoice and secure link.** Invoice #175 already reached `email-qa-external@example.test`. To issue another one, sign in as `email-qa-manager@example.test`, assign a vendor in [Assignments for 121](http://localhost:4322/market/assignments/121) (space QA-3 is free), then issue its draft in [Booth invoices](http://localhost:4322/market/finances/invoices). Open `View your invoice` from the email. It should show only that invoice. Altering a character of the `#access=` value should show Invoice unavailable.
3. **Short upcoming reminder.** In [Market Automations](http://localhost:4322/market/email/automations), create **Invoice due soon** with _Hours before_ 48, then enable it. Then issue fresh invoices that the automation can plan:

   ```powershell
   npm.cmd run demo:market-operations:email-fixtures -- --operational phase-hj-qa-reminder --due-hours 48 --minutes 10 --days-ahead 5
   ```

   About 10 minutes later, expect `Invoice #<id> is due soon` for both new invoices, each consuming one discretionary credit. Invoices issued before the automation was enabled are not replanned.

### Remaining limitations

- The three schema-2 facts from November 27 predate activation, so they will be consumed without sending. Those buyers get no late receipt.
- Disabling delivery and re-enabling it within seven days resumes facts committed in between. That is deliberate, so an outage never drops receipts.
- The Vite optimizer stall was not reproduced in isolation. Its effect is confirmed fixed after the restart, but the original cause of the stall is unknown.
- The six recovered emails were charged to `phase-hj`, not `phase-hj-qa`. Their usage is preserved, and the `phase-hj` Market balance shows 6 of 10 committed.
- Occurrences 116–120 stop selling on December 1, 08:00 CT. Use 121 (until December 4, 08:00 CT), or run a new slug with `--days-ahead 5`.

### Outcome

- **Corrected code defects:**
  - Schema-2 receipt projection.
  - The lane-aborting sweep and its missing logs.
  - No activation boundary.
  - No expiry for stale pending notices.
  - The `--credit-order` fixture.
  - Missing offerings on operational fixture dates.
  - The storefront dependency optimization that left islands unhydrated.
- **Environment or test data, not defects:**
  - The 27 historical receipts, which were pending work from a run before the bound existed.
  - Invoice 169, which was cancelled before submission.
  - Unmetered capture before the restart, and metering against `phase-hj` after the first restart.
- **Needs your manual verification:** Add to cart and Change market in the browser, the checkout UI, the guest invoice page rendering, and the due-soon reminder (scenario 3).
