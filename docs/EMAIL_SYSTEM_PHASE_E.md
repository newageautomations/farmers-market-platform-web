# Business email credits

The Vendor and Market Email workspaces include Credits, with balance, protected capacity, allowance dates, usage by class, and paginated history. Email Overview shows a compact balance for operators with `ReadOwnBilling`. Activity marks insufficient credits and unavailable allowances as **Blocked by credits** and excludes those records from provider failure, delivery and pending counts.

## Accounting and authority

The canonical Vendor or Market owns the existing `BillingAccount`. Credits queries derive the business from the authenticated Admin channel and check active membership and `ReadOwnBilling` through `BillingAuthorityService`. Campaign and delivery authority still use their existing checks. An employee with communications access spends the business balance. The credit history returns a link to the existing Activity detail only with `ReadOwnCommunications`.

The existing billing catalog defines `communications.email.credits` as a finite metered allowance. On the Platform **Billing catalog** pages, register that feature and create a metric with code `communications.email.recipient`, aggregation `SUM`, unit `email`, source `communication.email` and policy `BUSINESS_EMAIL:v1`. Set the included amount, protected transactional capacity and low-credit threshold on a draft version in **Entitlement rules**. The form also supports the existing scoped override workflow. It applies `BUSINESS_EMAIL:v1` and `SUBSCRIPTION_PERIOD:v1`. Blank protection and threshold values are zero. The server rejects protected capacity above the included amount and validates the metric and policies. Publish the version and use the existing subscription workflows. A subscription needs current, valid billing-period dates and access policy. A plan change in the same period uses the new limit and preserves recorded usage.

One logical recipient delivery reserves one credit under the billing account row lock. The communications usage bridge reserves after consent, verified contact, suppression, source and template checks and before recording the provider call. Aggregation groups by owning business while metering is enabled. Direct orders use the Vendor balance. Aggregate market orders use the Market balance, matching Email Activity ownership. The fixed protected purposes are paid purchase confirmations, settled refund confirmations, and material fulfillment or cancellation notices. Other business purposes use discretionary capacity. Platform account emails, employee invitations, Reply-To verification and capture-mode sender tests use their existing controls outside business metering.

Included credits fund eligible emails first. Discretionary availability excludes the protected portion. Essential transactional emails can use any remaining included credit. Purchased grants, represented by individually keyed lifetime usage buckets, provide the next funding source for either class. Included balances start fresh in the next billing period. Purchased balances carry forward. Usage buckets, reservations and committed records remain in the existing SaaS usage tables. The read model shows included grants, purchased grants, holds, consumption and releases. It shows the current allowance adjustment when a plan or override differs from the period's recorded grant.

Provider acceptance commits one usage record. A definitive rejection or suppression releases the hold. A retry after a definitive rejection can reopen the same reservation when its original funding is still usable. Uncertain outcomes retain the hold for reconciliation. Late settlement uses the original bucket. Duplicate acceptance and subsequent delivery failures preserve the first debit. Contradictory acceptance after a confirmed release enters reconciliation with the evidence retained. Existing business operations commit independently of email delivery.

At exhaustion, discretionary messages stay blocked through renewal. Essential messages are retained for review. A platform operator can explicitly requeue an initial, unsubmitted essential attempt with `resumeCreditBlockedBusinessEmail(id: ...)`, using its Email Activity ID. The worker revalidates committed source facts, recipient and suppression before any new call. Production still needs an operational decision on review ownership, response times and communication fallback when both funding sources are empty. Emergency platform-funded credits would require a separately bounded and audited policy.

## Local setup

The migration `BusinessEmailCredits1799000000000` was applied to `vendure_demo_market_ops` using the guarded migration workflow. It adds policy fields, scopes the existing usage accounting and adds simulation period records. Existing subscriptions, sender identities, consent and orders were preserved. The QA fixture uses the canonical billing account, creating its identity only if needed. The QA plan versions have no sellable offers and simulation periods do not change the real subscription.

From the web root, use the existing account bridge configuration and set these variables in the API, worker and fixture terminals.

```powershell
$env:DEMO_EMAIL_CAPTURE='true'
$env:DEMO_VENDOR_TERMS_QA='true'
$env:DEMO_EMAIL_CREDIT_SIMULATION='true'
$env:DEMO_EMAIL_CREDIT_SCENARIO='phase-e'
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:email-credit-fixtures
```

The fixtures require local development, the populated demo database, Mailpit capture, and the dedicated Orchard and Market records (Vendor 59, Market 42). Repeating the command keeps the current credits and history. A new scenario slug creates an isolated balance. `--period 2` opens the next simulated period for the active scenario, without altering system time or subscriptions. Later period numbers must be prepared in order. The scenario label must match in API and worker processes. Standard capture with simulation off uses no business credits. The live enforcement switch, `BUSINESS_EMAIL_CREDITS_ENABLED=true`, requires separately approved production live email transport.

Mailpit was already active locally. If stopped, run `docker compose up -d mailpit` from the backend root. Start the existing demo services in separate terminals from the web root.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

## Manual checks

The existing Orchard owner is `email-qa-orchard@example.test` and the Market owner is `email-qa-manager@example.test`. Both use the local QA password `Local-Email-Capture-QA-2026!`. Check capture in [Mailpit](http://127.0.0.1:8025). Allow the worker to process between sends. Existing consent applies. The local profile queues marketing during 10 p.m. to 7 a.m. Central time and allows five marketing submissions per recipient in 24 hours.

1. Sign in as Orchard and open [Vendor Email Credits](http://localhost:4322/vendor/email/credits). In a fresh `phase-e` period, the simulation shows **5 total**, **3 discretionary**, **5 essential**, **2 protected**, **0 purchased**, and **0 reserved**. Its history has the included allowance grant.
2. Run the announcement fixture once. Refresh Credits and open [Vendor Email Activity](http://localhost:4322/vendor/email/activity). For the dedicated consenting buyer, expect one capture and one consumed included credit. The balance becomes **4 total**, **2 discretionary**. The credit history link opens the corresponding Activity detail.
3. Run two more announcements to consume the remaining discretionary credits, then one more to see **Blocked by credits** and no new capture. Orchard has **0 discretionary** and **2 essential**. Run the direct Orchard checkout command once for this scenario. Expect a captured purchase confirmation with **1 total/essential** remaining. The checkout creates a distinct local QA order and reuses it when the command repeats.
4. Sign in as Market and open [Market Email Credits](http://localhost:4322/market/email/credits). Expect **10 total**, **7 discretionary**, **3 protected**, **0 purchased**, and independent history. An optional `MARKET_ANNOUNCEMENT` fixture consumes one Market credit and leaves Orchard unchanged.
5. Prepare or select `phase-e-purchased` using the commands below and restart API and worker with that scenario. Fresh Orchard shows **5 included + 3 purchased**, **8 total** and **6 discretionary**. Send four Orchard announcements. The first three use included credits and the fourth leaves **2 purchased**. After `--period 2`, expect **5 fresh included + 2 purchased**, **7 total**, and earlier events still visible. Allow for the existing marketing frequency window if repeating the checks on the same day.

```powershell
npm.cmd run demo:market-operations:email-fixtures -- --campaign VENDOR_ANNOUNCEMENT
npm.cmd run demo:market-operations:email-fixtures -- --credit-order
npm.cmd run demo:market-operations:email-fixtures -- --campaign MARKET_ANNOUNCEMENT

$env:DEMO_EMAIL_CREDIT_SCENARIO='phase-e-purchased'
npm.cmd run demo:market-operations:email-credit-fixtures -- --purchased
# After testing spending in the selected scenario
npm.cmd run demo:market-operations:email-credit-fixtures -- --period 2
```

## Files and verification

- Backend changes are in `src/plugins/billing-entitlements/`, `src/plugins/communications/`, the billing entitlement port, the Platform catalog projection, `src/email-delivery-environment.ts`, `src/vendure-config.ts`, the additive migration, and the guarded demo fixtures.
- Web changes are in `apps/admin/src/email/`, the existing Management catalog form, `packages/admin-core/`, `packages/api/` and the demo scripts. The feature page combines the existing workspace frame, metrics, alerts, unit-count chart, tables, pagination and detail dialog. The native allowance progress element supplies a bounded count indicator because the existing shared loyalty ring and order progress presentation are domain-specific.
- The focused PostgreSQL suite passed all five groups. Run it with `npm.cmd --prefix ../farmers-market-platform run test:communications:email-credits`. It uses the guarded disposable PostgreSQL workflow and the existing loopback SMTP qualification peer through the Mailpit adapter, with no Stripe or Resend credentials. It checked independent allowances, concurrent holds, duplicate evidence, aggregate emails, protected capacity, release and retry, uncertainty, rollover and purchased funding, and Admin API separation for a communications-only employee.
- The backend builds with `APP_ENV=dev` and `NODE_ENV=development`. Focused frontend source typechecking, ESLint, formatting, and the new Admin GraphQL operations passed. Wider web typechecking reports existing errors in Loyalty Dashboard, table navigation and unrelated fixtures. Wider backend demo-script typechecking reports existing errors in the storefront-shop and Willow fixtures. The guarded migration and both simulation fixtures succeeded on the persistent demo database. Repeating the baseline fixture succeeded without replenishing credits. A read-only check confirmed both scenarios were unused at handoff. The test harness removed successful disposable databases and retained two initial fixture-failure databases under its normal retention policy. The five manual UI scenarios remain available for local walkthrough.

Current limitations include payment fulfillment for purchased credits, historical live periods with no recorded accounting activity, and late contradictory provider evidence requiring operator review. If an already-used period is corrected to a different end while retaining its start, admission pauses for that period to avoid creating another allowance. Production activation requires separate delivery and credit opt-ins.
