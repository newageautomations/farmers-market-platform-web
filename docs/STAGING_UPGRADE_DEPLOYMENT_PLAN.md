# Staging upgrade deployment plan

Audit date: 2026-12-26. Scope: upgrade the existing Railway `staging` environment from the late-November release to the current `main` of both repositories. This is an investigation and runbook. Nothing was deployed, migrated or changed in hosted staging.

Evidence labels used below:

- **Verified**: checked in committed code, Git history, GitHub records, or by a command run in the audit checkout.
- **Read**: concluded from reading code; not executed.
- **Confirm**: cannot be established from GitHub; the operator must check in Railway or a provider dashboard.

## 1. Executive summary and verdict

**Verdict: `main` builds and starts with the existing staging variables, and can be deployed, on one condition the operator must accept first: every existing Stripe Sandbox merchant connection stops being usable after the upgrade and has to be re-onboarded as a Stripe Express account (decision D1).** There is no setting that avoids this.

| Question | Answer |
| --- | --- |
| New required environment variables | **0** on every service (Verified by loading the compiled backend configuration with the staging variable set) |
| Recommended explicit variable | 1: `EMAIL_DELIVERY_MODE=disabled` on `api` and `worker` (same as the default) |
| Variables that now stop startup if present | Any `RESEND_*`, `SMTP_*`, `EMAIL_TRANSPORT*`, `EMAIL_CAPTURE_*` (outside capture mode), `SAAS_STRIPE_TEST_*`, plus a few flag values (section 7.2) |
| Providers needing setup | **None** to start. Stripe Sandbox needs a check only (section 9) |
| Pending migrations | **59** (`1798500000000` to `1804300000000`), all forward of `1798400000000-PlatformStripeOAuth` |
| Services to redeploy | `staging-migrate`, `api`, `worker`, `admin`, `storefront`. Not `postgres`, not `gateway`, not `staging-catalog-job` |
| New Railway services, volumes, paid providers | None |

What the upgrade does **not** give you in hosted staging, because the committed code refuses it outside local development or production:

- **AI assistant:** cannot run in staging at this commit. The Anthropic path requires a local development database, and the access gate requires a subscription mode staging does not honour. No variable changes this.
- **Real email through Resend:** not possible in staging. `EMAIL_DELIVERY_MODE=live` is accepted only when `DEPLOYMENT_ENV=production`. Staging can only be `disabled`, or `capture` into a private Mailpit service.
- **Saved-card and off-session collection:** unreachable in staging. It is gated to the local demo database, so no scheduler can charge a card.
- **Email credits and credit purchases:** development or production only.

So this upgrade delivers the new schema, Stripe Express onboarding, guest invoice payment plumbing, vendor flags, coupons, business profile editing, packing lists, storefront and layout changes. Testing the assistant, live email or automatic collection on staging needs code changes first (section 5).

Before deployment the operator needs to:

1. Accept or reject D1 (Stripe re-onboarding).
2. Record what each Railway service is running now, and confirm automatic deployments are off (section 2).
3. Check `api` and `worker` variables for the forbidden names (section 7.2).
4. Confirm `staging-migrate` still exists with its migrator credentials.
5. Take a database backup in Railway.

## 2. Likely currently deployed revisions

| Service | Most likely revision | Evidence |
| --- | --- | --- |
| `admin`, `storefront`, `gateway` | web `ee530ab2b96070507eb1a66eb0292c196e5eff4e` (2026-11-28 06:38 UTC) | **Verified.** GitHub holds 15 Railway deployment records for the web repository, environment "Farmers Market Platform / staging". The last three are `cd87865` (04:33 UTC), `0abc19a` (05:23 UTC) and `ee530ab` (06:38 UTC), all on 2026-11-28 and all successful. Nothing is recorded after that. `ee530ab` and `52af535` change only a docs file, so the running code equals `0abc19a`. The records do not say which of the three services each deployment covered. |
| `api`, `worker` | backend `9f9e57b910436fd744a6257887f01d52ad763c7d` (2026-11-28 07:04 UTC), otherwise `94886ba` or `04326bf` | **Read.** `04326bf` added SuperAdmin Stripe Connections and the last applied migration. `94886ba` was committed at the same minute as web `0abc19a`, which was deployed. `9f9e57b` changes `staging-admission.interceptor.ts`, which is API runtime code, so that fix only takes effect if the API was redeployed. GitHub does not expose deployment records for the backend repository to this audit. |
| `staging-catalog-job` | backend `d94f1a6` or `9f9e57b` | **Read.** These carry the preorder correction (`staging-preorders-60-1-r1`). |
| `staging-migrate` | backend `04326bf` | **Read.** Last migration run. |
| `postgres` | `postgres:17.10-bookworm` image | Documented in `docs/STAGING_DEPLOYMENT_PHASE_B3_C_PREPARATION.md`. |

The exact backend revision does not change this plan: `04326bf`, `94886ba` and `9f9e57b` share the same migrations, configuration and environment handling.

**Confirm on your phone, per service:** Railway → project → `staging` environment → tap the service → **Deployments** → tap the active deployment. The commit message and short SHA are shown at the top. Write down the SHA for `api`, `worker`, `admin`, `storefront`, `gateway`, `staging-migrate` and `staging-catalog-job`.

**Confirm automatic deployments are off:** service → **Settings** → **Source**. The deployment documentation says they were disabled, but the web repository was being deployed within minutes of pushes on 2026-11-28. If a service already shows a December commit, tell whoever runs the release before continuing: the plan below assumes the November revisions.

## 3. Intended target revisions

| Repository | Branch | Commit |
| --- | --- | --- |
| `farmers-market-platform` (api, worker, staging-migrate) | `main` | `e49f4f460fe914ff8e3e8a210d03fc947545d313` |
| `farmers-market-platform-web` (admin, storefront) | `main` | `8e9dec213eaf6577ebcb2e38e8c53cdb4179c113` |

All feature work is on `main` (Verified). Unmerged branches:

- backend `claude/nice-kalam-db9aa3`: one commit that edits a test file only. Not needed.
- web `claude/reverent-mclean-4e5083`: one work-in-progress commit (money formatter refactor). Not merged another way, not needed, do not merge for this release.
- `claude/great-ramanujan-p0pkkt` in the web repository holds this document only.

There are no open pull requests, no tags and no release branches. The web repository's checked-in GraphQL schema snapshot matches backend `e49f4f4` (Verified by the hashes in `packages/api/schema/provenance.json`).

## 4. Changes since the baseline

Backend: about 570 files and 99,000 added lines. Web: about 470 files and 112,000 added lines.

| Area | What changed | Deployment impact |
| --- | --- | --- |
| Email system | New `EMAIL_DELIVERY_MODE` (`disabled`, `capture`, `live`). Vendure `EmailPlugin` removed. New Mailpit capture adapter, sender identities, campaigns, automations, templates, direct email, credits. | Startup now validates email variables on `api` and `worker`. Stale `RESEND_*` values that were ignored before now stop startup. |
| Stripe | Onboarding moved from OAuth (Standard accounts) to platform-created **Express** accounts with account links. OAuth callback route and the `beginOwnStripeConnect` family of operations removed. New saved-card, automatic and scheduled collection, additional charges, expense approvals, guest invoice payment, failed-refund state. | Existing merchants must re-onboard. `STRIPE_TEST_REDIRECT_URI` no longer used. Shop checkout mutations now require `reviewedTotal`, so the old storefront cannot check out against the new API. |
| AI assistant | New plugin, Anthropic Messages API over plain `fetch`, GraphQL only on `/admin-api`, credits and pricing tables. | Off unless `ASSISTANT_ENABLED=true`, and refused in staging even then. Its migrations and schema are always present. |
| Market operations | Vendor flags and identity matching, financial agreements, booth pricing, packing lists, per-unit invoices. | Migrations only. One migration backfills flag keys from existing applications. |
| Accounts | Business profile editing, vendor coupons, session credential-verification time. Storefront no longer blocks sign-up and onboarding pages on staging. | Existing sessions lack the new verification time; expect to sign in again before financial actions. |
| Storefront | New `/auth/invoice` page and a quote endpoint. **No server-side cache was added**; new responses are `no-store`. | No Redis, volume or new variable. |
| Background work | New scheduled tasks: `market-vendor-flag-retention` (daily), `assistant-queued-job-recovery` (no-op when off). Stripe recovery sweep gained stages that return immediately in staging. `billing-reconciliation` no longer runs while SaaS billing is off. | No new worker service. |
| Docker | Backend image also copies `static/assistant/`. New runtime dependencies `nodemailer`, `htmlparser2`, `domhandler`, `sharp`, all in `dependencies`. Web Dockerfiles, gateway files and `packages/config` are unchanged. | No Dockerfile, build argument, start command, port or health check change. |
| Gateway | `Dockerfile.gateway`, `scripts/Caddyfile.hosted` and the gateway scripts are byte-identical since `bbd892e` (2026-11-25). | No redeploy. The forwarded `/payments/stripe/oauth/callback` rule is now stale; the API answers 404. Harmless. |

## 5. Blocking issues

None of these stop the application from starting. They decide whether the release meets its purpose.

| # | Issue | Effect | What it needs |
| --- | --- | --- | --- |
| B1 | Existing Stripe connections become incompatible. Any account connected through OAuth is rated `CONFIGURATION_INCOMPATIBLE`, accounts created with the full dashboard are rejected, and migration `1801000000000` makes the database refuse invoice collection unless the market account is an Express account. | No vendor checkout, market checkout or booth invoice payment for a business until it re-onboards from Settings → Payments. Existing orders, invoices and audit history are not modified. | Operator decision D1. Re-onboarding is self-service, but it is refused with `DISCONNECT_PENDING_OPERATIONS` while that business has unresolved payment operations, invoice collections or refunds. |
| B2 | AI assistant cannot be enabled on staging. | No hosted assistant testing. | A code change to the environment gate and the subscription rule, a gateway timeout above the current 30 seconds (assistant turns can take 120 seconds), and a malware scanner for assistant image uploads. Out of scope for this release. |
| B3 | Live email cannot be enabled on staging, and the gateway does not forward the Resend webhook or unsubscribe routes. | Resend stays unused. Team invitations and email verification stay unavailable, as they are today. | Code changes in both repositories, or use capture mode (decision D2). |
| B4 | Saved-card collection is local-development only. | Automatic and scheduled booth collection cannot be tested on staging. | Code change. Also note the staging content security policy does not allow Stripe.js on the application and membership detail pages that host the card form (Read, not browser-tested). |
| B5 | No CI exists in either repository (no workflows, no check runs). | Nothing independent has verified `main`. | This audit ran the checks in section 15 instead. |
| B6 | `staging-migrate` must still exist with the migrator password, and the migrator role must still be allowed to log in. | Without it the migrations cannot be run from a phone. | Confirm in Railway before starting (section 11, step 1). |

## 6. Operator decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Accept that all existing Stripe Sandbox merchants must re-onboard as Express accounts after the upgrade? | **Yes**, if you want this release on staging. It cannot be avoided by configuration. If not acceptable, do not deploy. |
| D2 | Email on staging: `disabled`, or `capture` with a new private Mailpit service? | **Disabled** for this upgrade. Capture needs a new service and a private way to read the Mailpit inbox, which is awkward from a phone. It can be added later without another migration. |
| D3 | Remove the unused `STRIPE_TEST_REDIRECT_URI`? | **Keep it** for now. It is ignored and harmless. Remove it in a later tidy-up. |
| D4 | Stop gateway, API and worker before migrating, as the deployment documentation prescribes? | **Yes.** Staging has no real customers, and the old code cannot restart once migrations are applied. |
| D5 | Delete `staging-catalog-job` now? | **Leave it, do not deploy it.** Its old image cannot start against the migrated database anyway. Remove it after acceptance. |
| D6 | Subscribe the four new `setup_intent.*` webhook events in Stripe? | **Skip.** They only feed saved-card setup, which staging cannot reach. |

No decision is needed on the assistant, live email, email credits, off-session collection or paid providers: the committed code does not offer them on staging.

## 7. Environment variable matrix

### 7.1 New and changed variables

"Startup" means the `api` and `worker` processes exit during configuration.

| Variable | Class | Services | Build or runtime | Required | Absent means | Staging value | Secret | Feature | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `EMAIL_DELIVERY_MODE` | ADD (optional) | api, worker | Runtime | No | `disabled` | `disabled` | No | Email | `live` stops startup on staging. Must match on both. |
| `EMAIL_CAPTURE_HOST` | OPTIONAL / DEFER | api, worker | Runtime | Only in capture | Startup failure in capture | `mailpit.railway.internal` | No | Email capture | Setting it outside capture stops startup. |
| `EMAIL_CAPTURE_PORT` | OPTIONAL / DEFER | api, worker | Runtime | Only in capture | Startup failure in capture | `1025` | No | Email capture | Same rule. |
| `EMAIL_CAPTURE_FROM_TRANSACTIONAL`, `EMAIL_CAPTURE_FROM_MARKETING`, `EMAIL_CAPTURE_BUSINESS_DOMAIN` | OPTIONAL / DEFER | api, worker | Runtime | No | `account@test.invalid`, `updates@test.invalid`, `farmerlane.com` | leave unset | No | Email capture | Capture only. |
| `COMMUNICATION_FINGERPRINT_KEY` | CHANGE | api, worker | Runtime | Only in capture or live | Startup failure in capture | existing value if set | **Yes** | Email, invoice links | At least 32 characters. Must be identical on both. Do not rotate an existing one. |
| `COMMUNICATIONS_ENABLED` | CHANGE | api, worker | Runtime | No | `false` | `false` or unset | No | Business email | `true` is now allowed on staging only with capture mode; otherwise startup fails. |
| `COMMUNICATION_TEMPLATE_APPROVAL_VERSION` | CHANGE | api, worker | Runtime | When `COMMUNICATIONS_ENABLED=true` | Startup failure | `staging-capture-v1` | No | Business email | Must not contain "test" or "fixture". |
| `ACCOUNT_EMAIL_ENABLED`, `COMMUNICATION_ALLOW_NETWORK` | KEEP | api, worker | Runtime | No | `false` | `false` or unset | No | Email | `true` stops startup on staging. |
| `RESEND_API_KEY`, `RESEND_ACCOUNT_KEY`, `RESEND_CONFIG_VERSION`, `RESEND_FROM_TRANSACTIONAL`, `RESEND_FROM_MARKETING`, `RESEND_WEBHOOK_SECRET`, `RESEND_BUSINESS_DOMAIN` | REMOVE if present | api, worker | Runtime | Production only | Nothing | **must be absent** | Yes | Live email | Behaviour change: previously ignored on staging, now any non-empty value stops startup. |
| `BUSINESS_EMAIL_CREDITS_ENABLED` | OPTIONAL / DEFER | api, worker | Runtime | No | Off | unset | No | Email credits | `true` stops startup on staging. |
| `ASSISTANT_ENABLED` | OPTIONAL / DEFER | api, worker | Runtime | No | Assistant off | unset | No | AI assistant | `true` does not stop startup, but every turn is refused on staging. |
| `ASSISTANT_PROVIDER`, `ASSISTANT_METERING_MODE`, `ASSISTANT_DEV_LIVE_PROVIDER`, `ASSISTANT_ANTHROPIC_API_KEY` | OPTIONAL / DEFER | api | Runtime | No | Assistant unavailable | unset | Key is secret | AI assistant | Local development only. Do not create an Anthropic key for staging. |
| `ASSISTANT_MAX_OUTPUT_TOKENS`, `ASSISTANT_PROVIDER_TIMEOUT_MS`, `ASSISTANT_DAILY_TURN_CAP`, `ASSISTANT_USER_HOURLY_TURNS`, `ASSISTANT_WORKSPACE_HOURLY_TURNS` | OPTIONAL / DEFER | api, worker | Runtime | No | Built-in defaults | unset | No | AI assistant | An out-of-range value stops startup even with the assistant off (Read). |
| `STRIPE_TEST_REDIRECT_URI` | REMOVE (optional) | api, worker | Runtime | No longer | Nothing | keep or remove | No | Old Stripe OAuth | No longer read by the hosted code path. |
| `SAAS_STRIPE_TEST_SECRET_KEY`, `SAAS_STRIPE_TEST_WEBHOOK_SECRET`, `SAAS_STRIPE_TEST_ACCOUNT_KEY` | CHANGE | api, worker | Runtime | No | Nothing | **must be absent** | Yes | SaaS billing | Previously only the secret key was rejected; now any of the three stops startup. |
| `DEMO_MARKET_AUTOMATIC_COLLECTION`, `DEMO_MARKET_PAYMENT_AUTOMATION`, `DEMO_MARKET_AUTOMATIC_PAYMENTS`, `DEMO_SAAS_BILLING_TEST` | OPTIONAL / DEFER | api, worker | Runtime | No | Off | unset | No | Off-session collection, purchases | Accepted but have no effect on staging. |
| `DEMO_EMAIL_CAPTURE`, `DEMO_EMAIL_CREDIT_SIMULATION`, `DEMO_EMAIL_CREDIT_SCENARIO` | OPTIONAL / DEFER | api, worker | Runtime | No | Off | **must be absent** | No | Local demo | The credit simulation variables stop startup on staging. |

Frontend and gateway: **no variable was added, removed or renamed** for `admin`, `storefront` or `gateway` (Verified by comparing every `process.env`, `import.meta.env`, Docker `ARG` and Caddy placeholder between `0abc19a` and `main`). The assistant, email and coupon screens are switched by API responses, not by frontend flags.

### 7.2 Check these are absent before deploying (api and worker)

Open Railway → service → **Variables** and search for each prefix.

- `RESEND_` (any)
- `SMTP_` (any), `EMAIL_TRANSPORT` (any), `EMAIL_DEV_MODE`
- `EMAIL_CAPTURE_` (any, unless you chose capture)
- `SAAS_STRIPE_TEST_` (any)
- `DEMO_EMAIL_`, `BUSINESS_EMAIL_CREDITS_ENABLED`
- `ASSISTANT_` (any)
- `ACCOUNT_EMAIL_ENABLED`, `COMMUNICATIONS_ENABLED`, `COMMUNICATION_ALLOW_NETWORK`: each must be `false` or not present

If `COMMUNICATION_FINGERPRINT_KEY` exists, leave it as it is.

### 7.3 Keep untouched

Everything in the existing baseline stays exactly as it is, on every service:

- Deployment identity: `APP_ENV`, `NODE_ENV`, `DEPLOYMENT_ENV`, `HOSTED_TRANSPORT`.
- Database: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_SCHEMA`, `DB_SYNCHRONIZE`, `DB_TRANSPORT_POLICY`, `DB_USERNAME`, `DB_PASSWORD` (runtime user on api and worker, migrator user on staging-migrate).
- Origins and routing: `API_ORIGIN`, `ADMIN_ORIGIN`, `PLATFORM_ACCOUNT_ORIGIN`, `ASSET_URL_PREFIX`, `CORS_ORIGINS`, `INTERNAL_API_ORIGIN`, `PORT`, `HOST`, `TRUSTED_PROXY_CIDRS`, `STOREFRONT_PARENT_DOMAIN`, `STOREFRONT_ROUTING_MODE`, `STAGING_TESTER_ACCESS`, `STAGING_ANONYMOUS_STOREFRONTS`.
- Secrets, do not rotate: `COOKIE_SECRET`, `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD`, `PLATFORM_ACCOUNT_BRIDGE_KEY`, `MARKET_INGRESS_KEY`, `MARKET_SSR_API_KEY`, the gateway ingress keys and `TUNNEL_TOKEN`.
- Storage: `R2_ENDPOINT`, both bucket names, both access key pairs, `HOSTED_FILE_UPLOADS_ENABLED`, `STAGING_MALWARE_SCAN_BYPASS`, and **`DOCUMENT_ENCRYPTION_KEY`**. Replacing the document key makes stored documents unreadable. The storage code is unchanged in this release.
- Commerce: `ENABLE_PAID_ATTRIBUTION`, `REFUND_POLICY_VERSION` and the refund flags.
- Stripe: the whole existing Sandbox bundle, including `STRIPE_ENVIRONMENT`, the enable and authorization flags, fee policies, `STRIPE_SETTINGS_ORIGIN`, both webhook URLs, the Sandbox secret key, publishable key, client ID, platform account ID and both webhook secret lists. `STRIPE_TEST_CLIENT_ID` is still required as the platform identity.
- Frontend build variables on admin and storefront: `MARKET_WEB_APP`, `DEPLOYMENT_ENV`, `ADMIN_ORIGIN`, `PLATFORM_ACCOUNT_ORIGIN`, `SHOP_API_URL`, `PUBLIC_ADMIN_API_URL`, `ASSET_URL_PREFIX`.

## 8. Copyable Railway variable blocks

Use the service's **Variables** → **Raw Editor** and add the lines; do not paste over the existing content. Railway stages the change; do not press Deploy until the step in section 11 says so.

### api

```
EMAIL_DELIVERY_MODE=disabled
```

### worker

```
EMAIL_DELIVERY_MODE=disabled
```

### admin, storefront, gateway, postgres, staging-migrate, staging-catalog-job

No additions or changes.

### Only if you choose capture mode (D2), on both api and worker

```
EMAIL_DELIVERY_MODE=capture
EMAIL_CAPTURE_HOST=mailpit.railway.internal
EMAIL_CAPTURE_PORT=1025
COMMUNICATIONS_ENABLED=true
COMMUNICATION_TEMPLATE_APPROVAL_VERSION=staging-capture-v1
COMMUNICATION_ALLOW_NETWORK=false
ACCOUNT_EMAIL_ENABLED=false
COMMUNICATION_FINGERPRINT_KEY=<EXISTING_OR_NEW_64_HEX_CHARACTERS_SAME_ON_BOTH_SERVICES>
```

`COMMUNICATION_FINGERPRINT_KEY`: reuse the value if one is already set. Otherwise generate 64 random hexadecimal characters in your password manager, store it there, and paste the same value into both services. Capture also needs the Mailpit service in section 12.

## 9. External provider setup

| Provider | Needed to start | Needed for the feature | Mobile browser | Action |
| --- | --- | --- | --- | --- |
| Stripe Sandbox | No | Yes, for Express onboarding | Yes | Check only. See below. |
| Resend | No | Not usable on staging | n/a | None. Leave the verified `staging-mail.farmerlane.com` domain alone. No DNS change. |
| Anthropic | No | Not usable on staging | n/a | None. Do not create a key. |
| Mailpit (self-hosted) | No | Only for capture mode | Yes | Only if D2 = capture. |
| Cloudflare | No | No | n/a | None. Tunnel, wildcard routing and DNS are unchanged. |
| R2 | No | No | n/a | None. |
| SMS, error monitoring, backups provider, malware scanning | No | Still deferred | n/a | None. The restricted staging scan bypass is unchanged; do not widen it. |

**Stripe Sandbox checks (dashboard, Sandbox selected):**

1. **Developers → Webhooks.** Both endpoints keep their URLs and signing secrets. Leave each endpoint's API version at `2026-09-30.endive`; the code rejects events in another version. Do not recreate the endpoints.
2. On the **connected accounts** endpoint, confirm `account.updated` and `capability.updated` are subscribed. Express onboarding progress depends on them. No other new event is required.
3. **Settings → Connect.** Confirm the Sandbox platform allows creating Express accounts for US businesses with `card_payments` and `transfers`. This cannot be read from GitHub (Confirm). If it does not, onboarding shows `STRIPE_ACCOUNT_CONFIGURATION_BLOCKED`.
4. No redirect URI needs registering. Return links are generated per onboarding session from `STRIPE_SETTINGS_ORIGIN`.

Do not switch to Live keys and do not delete the old connected accounts in Stripe.

## 10. Pending database migrations

59 migrations, applied in timestamp order, one transaction each. The runner, the command and the role checks are unchanged since the baseline (Verified: no diff in `migrate-hosted.ts`, `database-migrations.ts`, `hosted-database.ts`, `database-options.ts`). Migrations are discovered by file pattern, so none can be missing from the image.

Properties that hold for all 59 (Read):

- None reads an environment variable or calls an external provider.
- None contains `GRANT`, `REVOKE`, ownership, extension or role statements.
- None drops or renames a column or table that existed at the baseline. The two destructive statements (`1800100000000` drops two columns, `1802200000000` drops a table) only remove objects created earlier in this same run.
- 37 cannot be reversed. A database backup is the only way back.

### Old and new code against the schema

- **The new API and worker will not start until all 59 are applied** (`DATABASE_MIGRATIONS_PENDING`).
- **The old API and worker cannot start or restart after they are applied** (`DATABASE_MIGRATION_HISTORY_INCOMPATIBLE`). Processes already running keep running, but old code would then fail booth invoice collection because of the rewritten database guard.
- The old storefront cannot check out against the new API, and the old Admin's Stripe connect buttons call removed operations.

This is why section 11 stops the old services first and deploys all four application services in one sitting.

### Migrations by group

| Range | Purpose | Data effect on existing rows |
| --- | --- | --- |
| `1798500000000` EmailDeliveryCapture, `1798600000000` EmployeeInvitationDeliveryEvidence, `1798700000000` CommunicationCapturedState | Email mode and capture evidence | New nullable columns, one check constraint replaced |
| `1798800000000` BusinessSenderIdentities | Sender identities | **Backfill:** adds `ManageOwnEmailSender` to active business-owner roles |
| `1798900000000` BusinessEmailActivityIndexes | Indexes | None |
| `1799000000000` BusinessEmailCredits | Credit scopes | Replaces a unique constraint and the `saas_guard` function. Stops with "Unexpected SaaS usage guard definition" if that function was ever hand-edited |
| `1799100000000` BusinessEmailAutomations | Automations | **Backfill:** adds `ManageOwnEmailAutomations` to owner roles. Seeds no automations |
| `1799200000000` BusinessEmailOperationalRoutes, `1799300000000` CommunicationRouteActivation, `1799400000000` BusinessEmailAudiences, `1799500000000` BusinessEmailCampaigns | Routes, guest invoice access, audiences, campaigns | Constraints relaxed, new tables |
| `1799600000000` LoyaltyProductAutomations | Product automations | **Backfill:** records a publication row for each enabled product (about 397) |
| `1799700000000` BusinessEmailTemplates | Email designs | **Backfill:** adds `ManageOwnEmailTemplates` to owner roles |
| `1799800000000` VendorProductSales | Product sales | New table and column |
| `1799900000000` PlatformPurchases | Credit packs | **Seed:** five email credit packages. Inert on staging |
| `1800000000000` EmailCampaignDeliveryApproval, `1800100000000` RemoveProtectedEmailCredits | Campaign approval, retire a column | No effect on existing data |
| `1800200000000` GuestBoothInvoicePayment | Pay an invoice without an account | Payer columns become nullable; invoice guard function replaced |
| `1800300000000` to `1800800000000` Assistant Security, Runtime, Credits, ProviderPricing, PurchasedCredits, LayoutDesign | Assistant tables | **Seed:** credit feature, metric and price cards for three Claude models |
| `1800900000000` MarketVendorFlags | Vendor flags | **Backfill in code:** hashes applicant identity for every submitted application from the last 730 days |
| `1801000000000` StripeExpressAccounts | Express accounts | **Behaviour change.** Pending OAuth attempts are expired; checkout and invoice guards rewritten to require Express. Account rows are not deleted. Stops with "guard migration mismatch" if those functions were hand-edited |
| `1801100000000` to `1801800000000` Financial agreements, readiness, session provenance, payment arrangement, collection configuration, booth payment authorization and corrections | Agreements and saved cards | New tables and nullable columns. `1801300000000` adds a column to the core `session` table (brief exclusive lock) |
| `1801900000000` to `1802200000000` Automatic and scheduled collection | Collection journals | New tables; one trigger recreated |
| `1802300000000` to `1803200000000` Additional charges, pricing provenance, per-unit terms and invoices, batch link, overcharge marker, expense approvals | Invoices | `market_invoice.assignmentId` becomes nullable; the active-assignment unique index is recreated twice. Existing invoices satisfy the new constraints |
| `1803300000000` VendorPackingLists, `1803400000000` AssistantRentalImage, `1803500000000` ContactNoticeVersion | New tables and a column | None |
| `1803600000000` InvoiceRefundFailedState | Failed refunds | Four invoice trigger functions replaced; state list widened |
| `1803700000000` to `1804100000000` Direct email, assistant note, approved-by, autonomy, full access | New tables and columns | None on staging |
| `1804200000000` BusinessProfile, `1804300000000` VendorCouponEndDate | Profile, coupon end dates | New table, two nullable columns, one trigger recreated |

Existing populated staging data is compatible with every new constraint as far as code reading can show. Three things cannot be proven from GitHub (Confirm, or accept and rely on the backup):

- No application has a JSON `null` applicant (would stop `1800900000000`).
- No database function or constraint was edited by hand on staging.
- The database still has the default privileges from the original setup, which give `market_staging_runtime` access to tables the migrator creates. Without them the API starts but new features fail with "permission denied".

### Command

Unchanged, single line, already the start command of `staging-migrate`:

```
node dist/migrate-hosted.js staging market_staging
```

Limits: 30 seconds waiting for a lock, 120 seconds per statement, 300 seconds for the whole run. A failed run can simply be run again; applied migrations stay applied and it resumes at the failed one.

**A backup immediately before migrating matters for this release**, mainly because of `1801000000000` (Stripe guards), the three role-permission backfills, `1799000000000`, the invoice guard migrations, `1801300000000` (sessions) and `1800900000000` (code backfill).

## 11. Exact deployment order

Do this in one sitting, at a quiet time. Total hands-on time is mostly build waits.

**1. Pre-checks (Railway, no changes)**

1. Record the active commit of every service (section 2).
2. Confirm automatic deployments are off on `api`, `worker`, `admin`, `storefront`, `gateway`, `staging-migrate`, `staging-catalog-job`.
3. Check the forbidden variable names on `api` and `worker` (section 7.2).
4. Open `staging-migrate`. Confirm it exists, its start command is the line in section 10, restart policy is Never, and it has `DB_USERNAME=market_staging_migrator` with a password set. If the service is gone or the password is missing, stop here: recreating it needs the migrator password from your secret store.

**2. Provider preparation**

Do the Stripe checks in section 9. Nothing else.

**3. Stage variables (do not deploy yet)**

Add the `api` and `worker` blocks from section 8. Leave the changes staged.

**4. Stop the old application**

In this order, open each service → **Deployments** → active deployment → **⋮** → **Remove**: `gateway`, then `worker`, then `api`. Public traffic now fails; that is expected.

**5. Back up the database**

`postgres` service → **Backups** → create a backup now and wait until it shows as complete. Note its name and time. If the Backups tab is not available on your plan, stop and decide whether to continue without a recovery point; restoring by `pg_dump` needs a desktop.

**6. Apply migrations**

1. `staging-migrate` → **Settings** → **Source**: branch `main`. Deploy the latest commit and check the deployment shows `e49f4f4`.
2. Open the deploy logs. Success is 59 `migration_applied` lines followed by `hosted_migration_complete` with `"applied":59`, and the deployment ends as completed.
3. If it shows `hosted_migration_failed`, read the `code`, `migration` and `sqlstate` fields and go to section 14. Do not start any other service.

**7. Deploy the backend**

1. `api`: deploy the latest `main` commit (`e49f4f4`) together with the staged variable. Wait for the `/health/ready` check to pass and for `server_started` in the logs.
2. `worker`: deploy the same commit with its staged variable. Wait for `worker_started`.

If `api` logs `startup_failed`, the `reason` field names the cause, for example `EMAIL_RESEND_SETTINGS_REQUIRE_LIVE_MODE` (remove `RESEND_*`) or `DATABASE_MIGRATIONS_PENDING` (step 6 did not finish).

**8. Deploy the frontends**

Deploy `storefront` and `admin` from web `main` (`8e9dec2`). They can build at the same time. Wait for both `/health/ready` checks.

**9. Restore the gateway**

`gateway` → **Deployments** → the deployment you removed → **⋮** → **Redeploy**. No source or variable change. No gateway code change is required for this release.

**10. Verify integrations**

- `https://staging-api.farmerlane.com/admin-api` responds through the tunnel (the Admin sign-in page loads).
- Stripe dashboard → Webhooks → send a test `account.updated` event to the connected endpoint; it should return 2xx.
- `worker` logs show no repeating errors over five minutes.

**11. Manual acceptance**

Section 13.

Leave `postgres` and `staging-catalog-job` untouched throughout.

## 12. Railway service configuration changes

| Service | Redeploy | Why | Setting changes |
| --- | --- | --- | --- |
| `postgres` | No | No version, extension or volume change | None |
| `staging-migrate` | **Yes** | Its image must contain the 59 new migrations | Source commit only |
| `api` | **Yes** | New code; cannot run old code after migration | One optional variable |
| `worker` | **Yes** | Same | One optional variable |
| `admin` | **Yes** | Removed Stripe operations, new screens | None |
| `storefront` | **Yes** | Checkout contract changed (`reviewedTotal`) | None |
| `gateway` | No (restart only) | Files identical since 2026-11-25 | None |
| `staging-catalog-job` | No | Not needed; old image cannot start after migration | None |

No change to any start command, build command, Dockerfile path, build argument, health check path, port, replica count, volume or networking. Start commands, for reference:

```
node dist/index.js
```

```
node dist/index-worker.js
```

```
node --import tsx scripts/serve-admin.ts
```

```
node --import tsx scripts/start-storefront.ts
```

```
bash scripts/run-hosted-gateway.sh
```

Memory: the Admin bundle grew substantially. If the `admin` build fails for memory, raise that service's build memory and retry (not measured).

No runtime file depends on anything outside Git. The backend image's only new file read is `static/assistant/platform-knowledge.md`, which is tracked, admitted by `.dockerignore` and copied by the `Dockerfile`.

**Only for capture mode (D2):** one new private service named exactly `mailpit`, Docker image `axllent/mailpit:v1.27.8`, variables `MP_MAX_MESSAGES=250` and `MP_MAX_AGE=24h`, no public domain and no TCP proxy. The application accepts only `mailpit.railway.internal:1025`. Captured mail can be read only in the Mailpit web interface on port 8025, which the email documentation says must stay private; there is no in-app viewer.

## 13. Manual acceptance checklist

Start-up and access

- [ ] `api` healthy, `worker_started` logged, `admin` and `storefront` healthy.
- [ ] Admin sign-in works for the SuperAdmin and for one existing vendor and one existing market manager, with their existing passwords.
- [ ] A published vendor storefront and a published market storefront open anonymously on their `farmerlane.com` subdomains.
- [ ] `https://staging-auth.farmerlane.com` sign-in works.

Existing data

- [ ] Product count and images look right on two storefronts (R2 media loads).
- [ ] An existing private document opens for its owner (document key intact).
- [ ] Existing markets, occurrences, booth assignments, invoices and orders are listed as before.
- [ ] Preorder windows on an upcoming occurrence still show the 60-day open and 1-day close configuration.
- [ ] SuperAdmin → Stripe Connections lists the existing merchants. Expect them to show as needing attention or incompatible.

Stripe (after D1)

- [ ] As one vendor: Settings → Payments → start onboarding, complete the Sandbox Express form, return to Admin, status becomes ready.
- [ ] As one market: same.
- [ ] Storefront checkout with a Sandbox test card for that vendor succeeds, and the order appears.
- [ ] A booth invoice for that market can be paid with a test card.
- [ ] Stripe dashboard shows webhook deliveries succeeding.
- [ ] A business that has not re-onboarded shows a clear "payments not ready" state and cannot take checkout.

New features that should work

- [ ] Vendor coupon: create one, apply it in the cart.
- [ ] Settings → business profile editing saves.
- [ ] Vendor packing list opens for an occurrence.
- [ ] Market application review shows vendor flag information without errors.

Expected to be unavailable (confirm they fail cleanly, not with a crash)

- [ ] No assistant launcher in Admin.
- [ ] Email workspace reports email as unavailable; team invitation reports delivery unavailable.
- [ ] No saved-card or automatic collection options are offered.

Sign-up

- [ ] The storefront sign-up page is now reachable on staging. Try one registration and note where it stops; phone verification is still deferred on staging, so it may not complete. Existing test-account provisioning by the SuperAdmin remains the supported way to add accounts.

## 14. Recovery considerations

- **Migration fails partway.** Earlier migrations stay applied. Neither old nor new code can start in that state. Read the failing migration name and code from the log. If the cause is a lock timeout (`sqlstate` `55P03`), redeploy `staging-migrate`; it resumes. For any other failure, keep everything stopped and get the error to a developer. Do not edit the migrations ledger.
- **API will not start after a successful migration.** Fix the variable named in `startup_failed` and redeploy. The database is fine.
- **Rolling back the application.** Railway's rollback to a November deployment will not work once migrations are applied, because the old code rejects the newer ledger. Going back means restoring the step 5 backup into the database and then redeploying the November commits recorded in section 2.
- **Restoring the backup.** Use the `postgres` service's Backups tab. Restoring replaces all data written since the backup. R2 objects are not affected by a database restore.
- **Stripe.** Old connected accounts are not deauthorized or deleted in Stripe by the upgrade or by re-onboarding. Keep them until acceptance is complete.
- **Secrets.** Nothing in this release requires rotating a secret. Do not regenerate `DOCUMENT_ENCRYPTION_KEY`, `COOKIE_SECRET` or the bridge and ingress keys.

## 15. Remaining uncertainties

Checks run for this audit (in a checkout, not against staging):

| Check | Result |
| --- | --- |
| Backend TypeScript build of `e49f4f4` | Passed. Output contains `index.js`, `index-worker.js`, `migrate-hosted.js` and 152 migration files |
| Compiled backend configuration loaded with the staging variable set and placeholder secrets | Loads with no new variable. Each forbidden value in section 7.2 fails with the stated reason. Capture-mode block in section 8 loads |
| GitHub Actions | None exist in either repository |
| Web production builds of `8e9dec2` (admin and storefront, staging origins) | Both passed. Run on Node 22; the image uses Node 24 |
| Migrations | Read in full; not executed against any database |
| Docker image builds | Not run |

Not established from GitHub:

1. The exact commit running on each service, and whether automatic deployments are off.
2. The current Railway variables. The baseline in the planning conversation is not an export.
3. Whether `staging-migrate` still exists, still holds the migrator password, and whether the migrator role is still allowed to log in.
4. Whether Railway backups are available on the current plan.
5. Whether the Sandbox platform can create Express accounts with the requested controller settings.
6. Whether any business has unresolved payment operations that would block its re-onboarding.
7. Whether refunds on November orders taken through the old OAuth accounts still work after re-onboarding. Not traced.
8. Default privileges for the runtime database role on new tables.
9. Whether scheduled tasks run in the worker only. Vendure's default is the worker and the repository does not override it.
10. `sharp` loading on the production image. It ships prebuilt binaries for this platform, but no image was built here.
11. Fixture market dates that are now in the past. This is test-data upkeep and is not addressed by the upgrade.
