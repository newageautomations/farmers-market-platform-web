# Business email sender identities

Vendor and Market dashboards now have an **Email** navigation item that opens **Email settings**. Authorized operators can claim a Farmerlane address, save a display name, verify a separate address for replies, and capture a test email. Both dashboards use the same screen. It composes the existing workspace frame, Settings panels, and shared form controls because the sender preview and verification actions are specific to this feature.

## Ownership and claims

The sender identity belongs to one canonical Vendor or Market. The Admin API resolves that business from the authenticated channel and its current membership. Settings, availability checks, changes, and test messages require `ManageOwnEmailSender`. The additive migration grants it to current owners, and new owner roles inherit it. Owners can delegate it explicitly. Existing employee grants and employee role presets do not grant it automatically.

A sender record stores the current claim, display name, status, revision, audit actor IDs and timestamps, and verified and pending Reply-To state. The database enforces one identity per business, an owned current claim, and one normalized address per domain across both business types. Prefixes are 1 to 48 ASCII letters, digits, and hyphens. They start and end with a letter or digit and are stored lowercase. Reserved names include Phase B’s `account` and `updates`, the configured capture identities, Farmerlane names, and infrastructure aliases such as `no-reply` and `postmaster`. Reserved and already claimed addresses produce the same unavailable result. Prior claims stay with the original business and can be reused by that business. Changing a business name, slug, or website does not change its saved sender.

Display names may be up to 80 characters. The server rejects control characters, address delimiters, and reserved platform names. Mailpit’s adapter supplies the business name and address as a structured address to Nodemailer. The platform sender remains the default for business messages without an eligible identity.

## Reply-To and test messages

- The published contact email is a suggestion when the business has one. Verification is required before it can receive replies. An existing verified address stays active while a replacement is pending.
- Verification uses a 32-byte random, single-use capability. Only a keyed hash is stored, bound to the exact Vendor or Market, address, revision, and purpose. Links expire after 30 minutes. They carry the capability in the browser fragment, and the signed-in operator must select **Confirm address**, which sends a mutation. Opening the link alone has no effect. A resend, cancellation, removal, or changed sender configuration invalidates the prior link.
- Requests and resends share a persistent 60-second cooldown and 24-hour limits of five per business, five per destination, and ten per requesting account. Test emails have the same limits in separate buckets. The test recipient is the business’s verified Reply-To or, if absent, the requesting account’s currently verified email. The test command accepts no recipient and consumes no credits.
- The verification message uses the platform account sender. A test message uses the saved eligible sender and its verified Reply-To. Mailpit captures both through the existing provider boundary. New business messages omit the Reply-To header when no address is verified. Farmerlane sender addresses are outbound identities.

## Delivery

The new sender applies to paid purchase confirmations, settled refund confirmations, supported pickup and cancellation updates, preorder and restock notices, and Vendor and Market announcements. A direct purchase uses its Vendor. An aggregate purchase and its transactional updates use the owning Market, including updates tied to one vendor allocation. Marketing uses its campaign owner. If there is no single eligible business sender, the existing classification-specific platform sender is used.

Before the first provider call, the delivery worker resolves the latest eligible sender from the committed communication. An identity unavailable at that point falls back to the platform sender. The call marker persists the business identity ID, revision, From name and address, verified Reply-To, and existing payload hash. A retry uses the frozen sender fields and existing idempotency key. If the rest of the provider payload or its existing binding changes, the attempt follows the existing reconciliation rules. An edited or removed Reply-To affects future submissions. A retry that remains eligible keeps the original headers. The snapshot is retained on the attempt.

Account email verification, password recovery, guest claims, employee invitations, and sender verification keep their platform sender. Consent, suppression, quiet hours, delivery classification, and credit rules continue to run on the existing delivery path.

## Local setup

The primary environment uses the existing `vendure_demo_market_ops` database and Phase B QA accounts. Applying the migration adds schema and owner-role grants. It creates no sender identities. Keep the existing account origins and bridge configuration. For the guarded demo, set `DEMO_EMAIL_CAPTURE=true` in the backend’s ignored `.env.demo-market-operations` or export it in each relevant terminal. The demo’s server configuration uses `farmerlane.com` and Mailpit at `127.0.0.1:1025`.

For a non-demo local capture profile, `EMAIL_CAPTURE_BUSINESS_DOMAIN` is an optional backend environment setting documented in `.env.example`. It defaults to `farmerlane.com` and is accepted only with `EMAIL_DELIVERY_MODE=capture`. Use the same settings for API and worker, with `COMMUNICATIONS_ENABLED=true`, the Phase B template and fingerprint settings, and the canonical Admin URL in `ADMIN_ORIGIN`. The guarded demo uses its fixed capture settings, including the default domain. No frontend domain setting is required.

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose up -d mailpit

Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_EMAIL_CAPTURE='true'
npm run demo:market-operations:migrate
```

Start these from the web root in four terminals. If you set capture through the shell, set `$env:DEMO_EMAIL_CAPTURE='true'` in the API and worker terminals as well.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

## Manual checks

Use the dedicated Phase B accounts and their existing passwords. The original local password and account list are in the [Phase B report](EMAIL_SYSTEM_PHASE_B.md#local-setup). Use [Mailpit](http://127.0.0.1:8025) to read messages and inspect their headers.

1. Sign in as `email-qa-orchard@example.test` and open [Vendor Email settings](http://localhost:4322/vendor/email/settings). Save **Email QA Orchard** with the suggested `email-qa-orchard` prefix. The active sender should read `Email QA Orchard <email-qa-orchard@farmerlane.com>`.
2. Sign in as `email-qa-manager@example.test` and open [Market Email settings](http://localhost:4322/market/email/settings). Check or try saving `email-qa-orchard`. The address should be unavailable. Save **Email QA Market** with `email-qa-market`. The Vendor’s saved identity should still be separate.
3. Back in [Vendor Email settings](http://localhost:4322/vendor/email/settings), request verification for `email-qa-orchard@example.test`. In Mailpit, find **Verify your business reply address** from `account@test.invalid`. Open its link while signed in as the Orchard owner, then select **Confirm address**. Before confirmation it should show as pending. After confirmation it should show as verified. If the link prompted you to sign in, reopen it from the email after signing in.
4. Select **Send test email**. Inspect **Farmerlane sender test** in Mailpit. The From should be `Email QA Orchard <email-qa-orchard@farmerlane.com>`, and Reply-To should be `email-qa-orchard@example.test`.
5. Queue the existing Orchard announcement to the dedicated buyer using the command below. The worker’s **Subscriber announcement** should use the Orchard From and verified Reply-To. The dedicated buyer must still be subscribed. The worker observes quiet hours and frequency limits.
6. At [Account recovery](http://auth.platform.localhost:4321/account/recover), request recovery for `email-qa-buyer@example.test`. **Your platform account recovery request** should still come from `account@test.invalid` with no business Reply-To.

```powershell
$env:DEMO_EMAIL_CAPTURE='true'
$env:DEMO_VENDOR_TERMS_QA='true'
npm run demo:market-operations:email-fixtures -- --campaign VENDOR_ANNOUNCEMENT
```

## Relevant files

| Project | Files                                                                                                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend | `src/migrations/1798800000000-BusinessSenderIdentities.ts`, `src/plugins/communications/sender-identity.*`, `src/plugins/communications/sender-identity-rules.ts`, and the existing communications plugin, templates, delivery service, provider types, account sender, and adapters |
| Backend | `src/plugins/platform-identity/business-capabilities.ts`, `business-api-boundary.ts`, `src/email-delivery-environment.ts`, `src/vendure-config.ts`, `.env.example`, and `test/communications/sender-identities.ts`                                                                   |
| Web     | `apps/admin/src/email/`, `AdminShell.tsx`, `NavigationIcon.tsx`, `packages/admin-core/src/index.ts`, and the business sender API and schemas in `packages/api/`                                                                                                                      |

## Verification and limitations

- `npm run test:communications:sender-identities` passed all six checks from the backend root. The guarded disposable database applied the migration and exercised prefix validation and race handling, authenticated Admin API and tenant isolation, Reply-To lifecycle, test and platform sender headers, aggregate Market ownership, and marketing retries with frozen headers and no credit usage. A scripted loopback SMTP peer supplied the temporary rejection. The successful test databases were dropped. One early run that used transpile-only TypeScript stopped during Vendure bootstrap and retained the isolated database `vendure_test_sender_identity_1795931624103_bf683d`.
- A single synthetic message captured by the running local Mailpit instance had the expected From display name, `@farmerlane.com` address, To, and Reply-To. The smoke message remains in the capture inbox.
- Focused backend source typechecking passed. The existing wider communications typecheck reported unrelated errors in the storefront shop fixtures. The dashboard typecheck reported existing errors in `LoyaltyDashboard.tsx` and `table-navigation.ts`. Focused frontend lint and formatting checks passed for the feature and API files. Linting the shell also reported its existing `set-state-in-effect` error.
- The persistent demo database migration and browser walkthrough are pending. The preceding phase’s qualification suite was outside this pass.

Business sender identities and test sends are available in capture mode. Production delivery keeps Phase B’s platform identities and gates. Provider approval of a business domain, production test-email policy, custom domains, DNS, inbound mail, prefix transfers, campaign editing, and other Email sections are deferred.
