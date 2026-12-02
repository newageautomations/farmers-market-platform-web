# Email System Phase O

Vendor and Market businesses can buy one-time email credit packages through Farmerlane's Stripe sandbox. The platform billing catalog controls prices, quantities, business types, optional subscription plan restrictions, display order and availability. A purchase keeps its original package name, revision, quantity, currency and amount after catalog changes.

| Credits | Default price |
| ------: | ------------: |
|     500 |         $5.00 |
|   1,000 |         $9.00 |
|   2,500 |        $20.00 |
|   5,000 |        $35.00 |
|  10,000 |        $60.00 |

## Billing and credit behavior

- The purchase service resolves the active Vendor or Market from the Admin channel and uses its canonical SaaS `BillingAccount`. Purchase history and receipts require `ReadOwnBilling`. Checkout requires the existing, delegable `ManageOwnBilling` grant used for SaaS spending. Package writes require platform administrator authority and record each revision in the existing audit and outbox infrastructure.
- A persisted purchase binds the selected package revision to a tenant-scoped request key. Checkout uses the existing `stripe-billing` adapter, canonical Stripe Customer mapping and durable provider command. Stripe receives the purchase's fixed price and reference from the server. The return and cancel destinations come from the configured local Admin origin and the authenticated business type.
- The SaaS webhook verifies Stripe signatures and persists delivery identities. The billing worker checks current Checkout Session, PaymentIntent, charge, customer, account, mode, package metadata and amounts through the Stripe API. In the sandbox, tax is zero. The worker also checks outstanding Checkout Sessions directly. The browser return reads purchase state and can show processing while the worker reconciles.
- Payment verification commits before fulfillment. A second transaction creates exactly one existing `UsageBucket` grant under the billing account lock used by email reservations and settlement. A retry recovers the grant using the same purchase identity. Credits can be fulfilled with the browser closed.
- Included credits retain their subscription-period rules and protected essential allocation. Discretionary email uses eligible included capacity first, then purchased credits. Essential transactions can also use the protected included allocation before using purchased credits. Delivery retries reuse their original funding identity. Lifetime grants accumulate across purchases and survive renewal. The sandbox uses the same ledger and settlement paths with a separate Stripe test scope. Mailpit captures can spend these verified sandbox grants. The existing QA scenarios still provide the optional simulated monthly allowance.
- The worker records provider refund and dispute references. It withholds the full unused portion of a fully refunded grant. A partial or pending refund, active dispute or lost dispute also freezes the affected grant and flags review. Existing reservations settle normally and settled usage remains in history. Any refunded grant with consumed or reserved credits requires review. A provider-confirmed won dispute or closed inquiry restores unused credits when no refund or other hold still applies. Duplicate deliveries reuse the same grant and hold.
- Email Overview displays a second bar when purchased credits are available or reserved. Its denominator is the ledger's consumed, reserved and currently spendable credits after adjustments. Credits shows included and additional balances, protection and discretionary totals, separate usage and purchase histories, and authorized Stripe receipts. The workspaces reuse the existing usage meter, SettingsPanel, Farmstand Button and Table, Dialog, input controls, status badges and pagination. The purchase and package editor compositions combine those components around workflows that had no existing screen.

Future platform add-ons can use the purchase, customer, Checkout, webhook and reconciliation services with their own fulfillment type and allowance. Subscriptions can share customer and webhook infrastructure and continue using the existing subscription lifecycle.

## Local changes and migration

- Backend `src/plugins/billing-entitlements/` adds the platform catalog, purchase persistence, checkout and fulfillment. The same plugin owns the Stripe adapter, provider operations, receipts, reconciliation and email-credit read and reservation paths.
- Backend `src/vendure-config.ts`, business API transaction handling and the guarded demo runner wire the sandbox integration and its existing billing worker. The demo's SaaS Stripe opt-in permits only the Stripe API host over TLS.
- Web changes are in `apps/admin/src/email/`, `apps/admin/src/management/`, `apps/admin/src/AdminShell.tsx`, and `packages/api/`. The Admin schema includes the platform catalog and scoped purchase operations.
- Additive migration `1799900000000-PlatformPurchases.ts` creates the purchase and package tables, adds provider receipt references and a reversible grant hold, and initializes the five defaults by stable code. The insert preserves customized rows.
- Applied the migration to the populated `vendure_demo_market_ops` database through the guarded demo command. A read-only check confirmed all five default packages, the unique checkout-session index and the existing email usage metric.

## Focused verification

- `npm.cmd run test:billing:platform-purchases` passed with Stripe SDK controlled transport and a guarded disposable PostgreSQL database. It covers checkout terms, authority, concurrent retries, provider evidence, paid-to-grant recovery, purchased credit accounting, refunds and disputes.
- `npm.cmd run test:communications:email-credits` passed with the current business sender and mailing-address requirements in its fixture. It covers the real delivery reservation, release, settlement, protected allowance and renewal paths.
- The existing Stripe billing contract tests, demo environment guards, backend build, Admin build and Admin GraphQL schema extraction passed. Eight client operations validated against the extracted schema.
- The full web typecheck still reports existing loyalty, table-navigation and storefront test errors. The Admin shell has an existing React effect lint error. The Phase O files reported no TypeScript diagnostics.
- The manual workflow below uses real Stripe sandbox Checkout and webhook forwarding.

## Manual sandbox check

Use the populated `vendure_demo_market_ops` database and the Phase E usage metric `communications.email.recipient`. The web root's ignored `.env` supplies `PLATFORM_ACCOUNT_ORIGIN=http://auth.platform.localhost:4321`, `ADMIN_ORIGIN=http://localhost:4322` and the existing server-only `PLATFORM_ACCOUNT_BRIDGE_KEY`. Start PostgreSQL if needed. From the web root, run the guarded migration.

```powershell
npm.cmd run demo:market-operations:migrate
```

From the backend root, start Mailpit if necessary.

```powershell
docker compose up -d mailpit
```

Start the Stripe CLI listener in a separate terminal. Run `stripe login` if needed and choose the same sandbox that owns the test API key and account ID. Keep the listener open and use its displayed signing secret in the backend's ignored `.env.demo-market-operations` file.

```powershell
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,refund.created,refund.updated,refund.failed,charge.refunded,charge.dispute.created,charge.dispute.updated,charge.dispute.closed,charge.dispute.funds_withdrawn,charge.dispute.funds_reinstated --forward-to http://127.0.0.1:3000/saas-billing/stripe/TEST
```

Add these settings to the existing backend `.env.demo-market-operations`. Keep the Stripe values in that ignored backend file. The optional `phase-e` settings shown below use the existing small QA monthly allowances for the consumption check.

```dotenv
DEMO_EMAIL_CAPTURE=true
DEMO_SAAS_BILLING_TEST=true
SAAS_BILLING_ENABLED=true
SAAS_BILLING_ALLOW_NETWORK=true
SAAS_STRIPE_TEST_SECRET_KEY=<Stripe sandbox secret key>
SAAS_STRIPE_TEST_WEBHOOK_SECRET=<Stripe CLI signing secret>
SAAS_STRIPE_TEST_ACCOUNT_KEY=<same Stripe sandbox account ID>
DEMO_EMAIL_CREDIT_SIMULATION=true
DEMO_EMAIL_CREDIT_SCENARIO=phase-e
```

Start each command in its own terminal from the web root.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

The API runs on port 3000, Admin on 4322 and storefront on 4321. Mailpit is on port 8025. The worker runs `billing-reconciliation` and normally checks within a minute.

| Account                | Login                                                                    | Workspace                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Platform administrator | `demo.platform@example.test` / `local-identity-regression-only-password` | [Billing catalog email credits](http://localhost:4322/platform/billing/email-credits)                                              |
| Orchard Vendor owner   | `email-qa-orchard@example.test` / `Local-Email-Capture-QA-2026!`         | [Vendor Credits](http://localhost:4322/vendor/email/credits), [Vendor Email Overview](http://localhost:4322/vendor/email/overview) |
| Email QA Market owner  | `email-qa-manager@example.test` / `Local-Email-Capture-QA-2026!`         | [Market Credits](http://localhost:4322/market/email/credits), [Market Email Overview](http://localhost:4322/market/email/overview) |

1. Open platform package management and verify the five defaults or their saved revisions. Change a price, verify the current price in the business dialog, then restore the original value if desired.
2. As either owner, open Credits, choose **Buy credits** and complete Stripe sandbox Checkout with its standard successful test card `4242 4242 4242 4242`, a future expiry and any valid-format CVC. Check the Stripe CLI's webhook delivery and wait for the worker. Expect one grant for the selected quantity, a paid purchase with a receipt, and an additional usage bar on Overview.
3. For credit priority, use the existing QA monthly allowance to send an eligible message into Mailpit. While the relevant included allowance remains, the included balance decreases first. Once eligible discretionary capacity is gone, a marketing email uses purchased credits even when protected transactional credits remain. Use the focused tests to exercise exhaustion and renewal without disturbing the active QA period.
4. Open a second Checkout and use its cancel action. Expect no change to the purchased balance. Leaving Checkout can leave an open Stripe Session pending until it expires. Purchase history reflects the provider outcome.
5. Reload the successful return and history, then restart the API or worker using the same commands. Expect the same balance and one purchase grant. A refund or dispute from the same Stripe sandbox should appear in purchase history after reconciliation and withhold the affected spendable credits.

## Production decisions

Before enabling production billing, approve the seller of record, price and currency policy, tax calculation and invoice requirements, credit and refund terms, dispute and fraud procedures, reporting and finance reconciliation. Operators should compare any purchase marked **In review** against the Stripe charge, refund and dispute records and inspect the grant's outstanding reservations and settled usage. A partial refund or unrecovered credit shortfall requires a documented decision on any future adjustment. Stripe test credentials and capture remain the scope of this implementation.

## Phase O corrections

The platform administrator’s role and the Phase O migration were already present in `vendure_demo_market_ops`. The Admin route allowlist omitted `/platform/billing/email-credits`. The route now uses the existing platform context and SuperAdmin guard. Package reads use the established platform read check. Package writes use the registered `ManageBillingCatalog` permission and the billing service verifies the caller’s platform authority inside the transaction. The existing `demo.platform@example.test` sign-in returned all five packages through the local Admin API. Controlled tests confirm Vendor and Market operators are denied package administration and their existing business purchase grants still apply.

The Email QA Orchard purchase was pending. Its durable Stripe Customer and Checkout commands were claimed and succeeded. The worker recorded the Session reference against the purchase. A read-only Stripe lookup verified the Session was open and unpaid in the configured sandbox, with the matching customer, purchase reference, package revision and amount. The API discarded its valid HTTPS URL because it required the path to start with `/c/`. It now accepts the authenticated Session URL by exact Stripe Checkout origin, using Stripe’s path and fragment. The API retrieves the URL when needed and keeps the Session ID as the durable reference.

The Credits dialog follows the same purchase reference for up to 75 seconds and opens Stripe automatically once ready. It shows separate messages for preparation, recoverable delays, unavailable payment setup, expired sessions, failures and purchases under review. Purchase history can resume a pending purchase with its saved price and package revision. The worker can continue from a recovered Customer, reuses the existing command key within Stripe’s idempotency window and looks up ambiguous older Sessions before returning a URL. Verified payment and its existing one-grant fulfillment remain the source of purchased credits.

Billing catalog uses the shared workspace tabs, Farmstand tables, settings panels, fields and dialogs. Subscription plans show the selected version, price, billing interval and included benefits together. Drafts, published versions and prices have dedicated views. Features and allowances labels the email allowance per billing period and selects the registered email usage measure automatically. Email credit packages show decimal prices, business types, plan restrictions, availability and display order. Business exceptions open from Tenants. Internal keys, version details and provider configuration are in Advanced settings or the record details. The catalog-specific dialogs compose the shared primitives around billing actions that have no equivalent in other workspaces. Subscription prices are catalog configuration and subscription checkout is unavailable.

The API and worker use the same guarded demo launcher and ignored backend `.env.demo-market-operations`. Both running processes were connected to `vendure_demo_market_ops`. The three opt-in flags were true, all three credential settings were present and the Stripe account matched. The worker was processing a backlog of older billing jobs and updating the purchase. The scheduler now skips creating billing recovery jobs when SaaS billing is disabled. The existing migration and sandbox settings are sufficient.

The main web changes are in `packages/admin-core/src/index.ts`, `apps/admin/src/management/{ManagementRoutes,catalog,EmailCreditCatalog,common,platform}.tsx`, `apps/admin/src/email/EmailCreditPurchases.tsx`, `packages/api/src/email-credit-purchases.ts` and the Admin schema and provenance. Backend changes are in `src/plugins/billing-entitlements/{platform-purchase.api,platform-purchase.service,provider.service,reconciliation.service,billing-entitlements.plugin}.ts`. The focused suites are `test/billing-entitlements/platform-purchases.ts`, `tests/phase-o-corrections.test.tsx` and the billing authorization checks in `tests/management.test.tsx`.

The controlled Stripe platform-purchase suite passed on a guarded disposable database. It covers separate platform, Vendor and Market authority, fixed purchase terms, background recovery, expired and failed Sessions, interrupted provider acceptance and exactly-once grants. Thirteen focused web checks passed, including all eight purchase and package GraphQL operations. Schema extraction, changed-file lint and formatting, and the Admin and backend builds passed. The full web TypeScript check still reports errors outside these changes. The broader management run also had two copy assertions fail in the separate Stripe settings and communication preferences screens.

In fresh PowerShell terminals, start each process from the web project folder. If those processes are running, stop them with Ctrl+C before restarting. Keep the Stripe CLI listener from the manual sandbox section running with its signing secret in the backend’s ignored environment file.

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

1. Sign in as `demo.platform@example.test` and open [Email credit packages](http://localhost:4322/platform/billing/email-credits). Open a package, check its price, quantity and restrictions, and save a deliberate change if desired. Each save creates a new revision for future purchases.
2. Open [Billing catalog](http://localhost:4322/platform/billing). Use **Subscription plans** for plans, drafts and prices. Use **Features and allowances → What plans include** for included email credits and other limits. Use **Email credit packages** for one-time prices and **Tenants → Manage billing exceptions for this business** for a business-specific change.
3. As the Email QA Orchard owner, open [Vendor Credits](http://localhost:4322/vendor/email/credits) and choose **Purchase history → Resume checkout → Resume payment** on the pending 500-credit purchase. If Stripe has expired that Session, use **Buy credits → Continue to payment** for a new attempt. Complete the ordinary sandbox payment using the test card above. Verify a single paid purchase and grant in Credits, plus the additional allowance bar on Email Overview. Browser presentation and completion of the real sandbox payment are the remaining manual checks.

## Correction for campaign quiet hours

Authorized operators can send a composed campaign now or at its selected date and time. The Campaigns composer uses the backend’s configured marketing hours and timezone to show **Sending outside recommended hours** when a confirmation falls outside those hours. The dialog offers **Cancel**, a return to the delivery step, and explicit confirmation. The composer reuses the shared Dialog, FarmstandButton and warning Alert in a campaign-specific confirmation shared with the recovery action.

The backend records delivery approval against the campaign revision and the approved instant, including who acknowledged the warning and when. Editing the scheduled time changes the draft revision and requires a new review. The worker checks the persisted composed marketing email origin and approval before honoring the confirmed timing. Automated marketing continues to observe quiet hours. Transactional and account security delivery use their existing rules.

**Send now** in campaign details applies to legacy quiet-hours deferrals for an approved, due campaign with outstanding, unsubmitted work. It checks current operator and publisher authority and discretionary credit availability. The worker rechecks consent, eligibility, suppression, frequency, sender, compliance, and credits through its usual delivery path. Recovery keeps the original recipients, message and design binding. It preserves the immutable intent timing as well as provider attempt identity and records the explicit release on the campaign. Existing deferred work continues on its original timeline until an operator confirms a release.

The additive migration `EmailCampaignDeliveryApproval1800000000000` was applied to `vendure_demo_market_ops`. A read-only inspection found **Test Credit** in Email QA Orchard with one pending intent due December 1, 2026, at 7:00 a.m. Central and zero provider submissions. The campaign was left queued for the operator.

The focused `test:communications:email-campaigns` run passed eight groups on a guarded disposable PostgreSQL database and local SMTP peer. It covered permitted-hours delivery, acknowledged immediate and scheduled delivery, schedule edits, automated deferral, transactional delivery, both legacy deferral shapes, repeat confirmation and release, and the existing consent, suppression, frequency and credit safeguards. The three focused Vitest checks passed for the warning actions and Admin GraphQL operations. The backend and Admin builds passed. The wider web TypeScript check reported existing errors outside the campaign changes.

To test locally, use the existing demo settings with Mailpit capture and simulated credits enabled. Keep the current credit scenario. Mailpit was reachable on port 8025. Stop the existing API and worker with Ctrl+C, then run the following in separate PowerShell terminals from the web root. Use the Admin and storefront commands if those processes need to be started or restarted. On another local copy, apply the migration with `npm.cmd run demo:market-operations:migrate` before starting the API and worker.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

1. Sign in to Email QA Orchard and open Campaigns. During quiet hours, create a campaign for an existing consenting contact. Choose **Send now** in Delivery, then **Send campaign** in Review. Select **Send now** in the warning. Check Mailpit and Email Activity after the next worker sweep. [Vendor Campaigns](http://localhost:4322/vendor/email/campaigns) · [Mailpit](http://127.0.0.1:8025)
2. For another eligible campaign, choose **Schedule for later** and enter a future date and time within quiet hours in the displayed campaign timezone. Select **Schedule campaign**, then **Confirm schedule**. Confirm it stays scheduled until the chosen instant and appears in Mailpit after the next sweep. **Change scheduled time** returns to Delivery and a changed time requires a new review.
3. To release the existing **Test Credit** campaign while its deferral is active, open its details as an authorized Email QA Orchard operator. Select **Send now**, then **Send now** in the warning. Refresh the campaign after the worker sweep and expect one capture if the recipient is still eligible and credits are available. If the original deferral has elapsed, check its current result in campaign details. [Test Credit](http://localhost:4322/vendor/email/campaigns?campaign=3a25f705-5638-4d34-8a2f-4797d902a18f)
4. Record the discretionary balance in Email Credits before sending. For each successful Mailpit capture, check that campaign details show one credit consumed and Credits history records the corresponding discretionary debit. Eligible included credits fund the send first, followed by any available purchased credits. Protected transactional capacity stays available. [Vendor Credits](http://localhost:4322/vendor/email/credits) · [Vendor Email Activity](http://localhost:4322/vendor/email/activity)

## Essential notification credit policy correction

Essential business notifications are included, even when both balances are zero. They use the existing delivery, recipient and Activity records without reserving or spending credits. The full monthly allowance funds eligible paid sends first and renews each billing period. Verified purchased credits are used next, accumulate across purchases, and survive renewal. Normal holds and reservations still reduce available credit. The old protected portion is gone and the included allowance amount is unchanged. The platform command used to release historically credit-blocked essential emails was retired.

| Registered route or trigger                                                         | Purpose and eligible recipient                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built-in `MarketplaceOrderPlaced`                                                   | `PURCHASE_CONFIRMATION` and itemized receipt to the verified buyer or the frozen guest checkout address                                                                           |
| Built-in `MarketplaceRefundSettled`                                                 | `REFUND_SETTLED` to the verified buyer                                                                                                                                            |
| Built-in `InventoryOperationApplied`                                                | `ORDER_CANCELLED` for cancelled quantities or `PICKUP_STATUS` for handover or cancelled fulfillment, to the affected buyer                                                        |
| Built-in `market.invoice.issued`                                                    | `INVOICE_ISSUED` to the frozen invoice recipient, including supported guest recipients                                                                                            |
| `invoice-payment-received`, `invoice-paid-in-full`                                  | `INVOICE_PAYMENT` for a partial payment or `INVOICE_PAID` for the final payment, from `market.invoice.payment` to the invoice recipient                                           |
| `invoice-refunded`, `invoice-cancelled`                                             | `INVOICE_REFUNDED` and `INVOICE_CANCELLED` from `market.invoice.refunded` and `market.invoice.cancelled` to the invoice recipient                                                 |
| `market-rescheduled`, `market-cancelled`                                            | `MARKET_RESCHEDULED` and `MARKET_CANCELLED` from `OccurrenceRevised` and `OccurrenceCancelled`, to confirmed Vendor owners or verified customers with orders on the affected date |
| `application-submitted`                                                             | `APPLICATION_SUBMITTED` from `market.application.submitted` to the verified Market owner                                                                                          |
| `application-accepted`, `application-declined`, `application-information-requested` | `APPLICATION_ACCEPTED`, `APPLICATION_DECLINED`, `APPLICATION_INFO_REQUESTED` from `market.application.status` to the verified applicant or linked Vendor owner                    |
| `booth-assigned`, `booth-changed`                                                   | `BOOTH_ASSIGNED` and `BOOTH_CHANGED` from `market.booth.assigned` for a published assignment, to the linked Vendor owner                                                          |
| `document-requested`                                                                | `DOCUMENT_REQUESTED` from `documents.request.created` to the verified owner of the requested Vendor                                                                               |

Platform account verification, recovery, guest purchase claims and employee invitations continue through the existing account sender outside business credit accounting. Applicant-facing submission confirmations, standalone material order or pickup changes outside the listed routes, and material invoice adjustment emails are intended to be included if dedicated routes are added. The existing submission route currently notifies the Market owner.

Scheduled pickup, invoice due and overdue, upcoming Market and other optional reminders still use credits. This also applies to date and application opportunity announcements, preorder openings, loyalty and repeat-purchase messages, product and restock announcements, sale and price-drop emails, and manually composed campaigns. Subscriber announcements remain credit-consuming even when their subject concerns a Market change. Included automations still require a published configuration, an approved action and recipient contract, and a committed source event.

Email Overview shows the existing monthly meter and shows the additional purchased meter when credits are available or reserved. Credits explains renewal, priority and the essential exemption and retains both histories and Buy credits. Included sends appear in Email Activity as **Included notification. No credits used.** Paid sends show their settled monthly or purchased funding to operators with billing read access. Usage history continues to show allowance and credit ledger entries. Billing Catalog configures the total monthly allowance for plans and business exceptions, and keeps the existing low-credit warning threshold and purchase catalog. Campaign estimates use the full available monthly balance plus purchased credits. Quiet-hours acknowledgment and automation controls continue to apply.

The main backend changes are in `src/plugins/communications/{entitlement-usage,email-activity.service,email-activity.api,delivery.service}.ts`, `src/plugins/communications/automations/{catalog,registry}.ts`, the email credit service and rules in `src/plugins/billing-entitlements/`, the Platform Admin billing fields, and `scripts/market-operations-demo/email-credit-fixtures.ts`. The web changes are in `apps/admin/src/email/`, `apps/admin/src/management/catalog.tsx`, and the corresponding Admin API queries, schema and generated types.

The focused `test:communications:email-credits`, `test:communications:email-operational`, `test:communications:email-campaigns` and `test:billing:platform-purchases` suites passed on disposable local databases. They verified zero-balance receipt delivery, invoice and booth exemptions, an Admin API rejection of a requested exemption, optional and promotional debits, monthly priority and renewal, refund and dispute holds, consent, suppression, unsubscribe and quiet hours. All 17 Phase O web tests passed. The backend and Admin builds, scoped ESLint, and GraphQL schema extraction and code generation passed. The wider web TypeScript check reported errors in unrelated loyalty, table, storefront and test files. Browser and Mailpit walkthroughs remain manual.

The guarded migration `RemoveProtectedEmailCredits1800100000000` was applied to `vendure_demo_market_ops`. A read-only check confirmed both obsolete columns are gone, while the existing Phase E plans still contain 5 Orchard and 10 Market monthly credits. At verification, Orchard had 2 monthly and 498 purchased credits available, and the Market had 10 monthly and 0 purchased credits available. On another local copy, run `npm.cmd run demo:market-operations:migrate` in the web root. If that copy needs the existing simulation prepared, run `npm.cmd run demo:market-operations:email-credit-fixtures` with the Phase E settings below.

For fresh PowerShell terminals, keep these values in the backend's existing ignored `.env.demo-market-operations`. Leave the existing Stripe sandbox configuration enabled to display previously verified sandbox grants. A new checkout is unnecessary.

```dotenv
DEMO_EMAIL_CAPTURE=true
DEMO_EMAIL_CREDIT_SIMULATION=true
DEMO_EMAIL_CREDIT_SCENARIO=phase-e
```

If Mailpit is stopped, run `docker compose up -d mailpit` from `E:\coding\farmers-market-platform`. Stop any old demo processes with Ctrl+C, then start one command per terminal from `E:\coding\farmers-market-platform-web`:

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

1. **Allowance presentation.** Sign in as `email-qa-orchard@example.test` or `email-qa-manager@example.test` with the existing local QA password `Local-Email-Capture-QA-2026!`. Check for the full monthly allowance, separate purchased balance, included-notification copy, and the existing meters and Buy credits button. [Vendor Overview](http://localhost:4322/vendor/email/overview) · [Vendor Credits](http://localhost:4322/vendor/email/credits) · [Market Overview](http://localhost:4322/market/email/overview) · [Market Credits](http://localhost:4322/market/email/credits)
2. **Essential notice.** As the QA Market owner, record both balances. Assign a vendor to the open booth on the published December 4 QA Market plan to create a fee-bearing draft, then select **Issue invoice** in Booth invoices. Expect one invoice email in Mailpit and an included notice in Activity with both balances unchanged. [QA Market assignments](http://localhost:4322/market/assignments/121) · [Draft invoices](http://localhost:4322/market/finances/invoices?status=DRAFT) · [Market Activity](http://localhost:4322/market/email/activity) · [Mailpit](http://127.0.0.1:8025)
3. **Credit-consuming send.** As the Orchard owner, send a Vendor announcement to the eligible subscribed QA buyer `email-qa-buyer@example.test`. Wait for worker settlement and expect one debit per captured logical recipient. With the verified starting balance of 2 monthly and 498 purchased, submit three one-recipient campaigns. The first two captures should use monthly credits and the third should leave 497 purchased credits. Allow for the existing per-recipient frequency cap, and acknowledge the quiet-hours prompt if shown. [Vendor Campaigns](http://localhost:4322/vendor/email/campaigns) · [Vendor Credits](http://localhost:4322/vendor/email/credits) · [Vendor Activity](http://localhost:4322/vendor/email/activity)
