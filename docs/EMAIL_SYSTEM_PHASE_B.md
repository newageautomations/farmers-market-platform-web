# Farmerlane email delivery and private capture

## Implementation

Account verification, recovery, guest purchase claims and team invitations now use the same provider contract as committed commerce email and the existing subscriber campaigns. The API and worker import the same Vendure configuration. Mailpit is the only email transport in capture mode. The former Vendure file mailbox and its route are disconnected. Existing files under `static/email/test-emails` are historical artifacts and can contain old security links.

| Repository                    | Main changes                                                                                                                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `farmers-market-platform`     | `src/email-delivery-environment.ts`, `src/production-policy.ts` and `src/vendure-config.ts` validate and compose email routing. `src/plugins/communications/` contains the Mailpit adapter, shared account sender, provider bindings, capture evidence and recovery changes. |
| `farmers-market-platform`     | `src/plugins/marketplace-commerce/customer-account/` preserves inline account behavior and moves invitation transport outside the domain transaction. `src/plugins/platform-identity/` keeps encrypted invitation state and shares the existing advisory-lock service.       |
| `farmers-market-platform`     | `docker-compose.yml`, the local and staging environment examples, and `scripts/market-operations-demo/` provide private startup and dedicated fixtures. `test/communications/` and the existing invitation and hardening tests cover the changed boundaries.                 |
| `farmers-market-platform-web` | `package.json` and `scripts/demo-market-operations.ts` expose the guarded fixture command. This report is the operator runbook.                                                                                                                                              |

Vendure still consumes committed commerce facts and uses the original projections, eligibility, templates, consent, quiet hours, frequency limits, deduplication and SQL-backed queues. Email intents record their transport binding when created. Attempts also retain the provider code, account, configuration version and mode. A mismatch stops a pending attempt before provider submission. Keep staging and production on separate databases. Never promote a capture database or its unconsumed domain facts to production.

| Evidence                              | Meaning                                                                                                                                                                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CAPTURED`                            | Mailpit returned a positive SMTP response. The attempt has no external provider ID, acceptance timestamp or delivery timestamp. The captured RFC Message-ID is a correlation header.                                                                             |
| `ACCEPTED` / `DELIVERED`              | Resend accepted the submission / authenticated provider evidence confirmed delivery. Historical meanings and signed webhook processing are preserved.                                                                                                            |
| `FAILED` / pending retry              | A definitive pre-acceptance rejection ends delivery. A proven temporary rejection, such as a refused connection or parsed SMTP 4xx response, can retry with the same logical identity. Business attempts allow up to five submissions.                           |
| `UNKNOWN` / `RECONCILIATION_REQUIRED` | A lost final SMTP response, timeout after connection or expired in-flight marker is uncertain and does not retry automatically. Compare the attempt to the private inbox before taking action. Capture supplies no webhook, idempotency window or status lookup. |

Invitation delivery keeps the existing scheduler and seven-day token lifetime. The queued value is AES-GCM encrypted and bound to the recipient, channel, token digest/version and expiry, and the configured account transport. A durable submission marker commits before SMTP/API I/O. A version check fences the result, and the same invitation lock serializes resends and acceptance. Proven retryable failures back off before retrying the same token. An uncertain send requires an authorized resend, which invalidates the prior link. Legacy queued invitations without a transport binding require an explicit resend. Successful capture records `CAPTURED` with `deliveredAt` empty. Account email proof and guest claim keep their existing inline transaction boundaries, and recovery sends after its token transaction commits. These inline flows add no background retries. Treat the inbox itself as sensitive because it contains usable account capabilities.

Capture skips the existing marketing entitlement reservation and settlement bridge. It still exercises consent, suppression, quiet hours and a capture-only frequency history. Account email uses platform templates and the transactional sender and does not enter business marketing usage. The provider contract supports a single intended recipient, a configured sender, text, HTML, Reply-To and allowlisted headers. A later attachment contract should accept only approved server-generated artifacts after its own review.

## Environment contract

| Server setting                                                     | Behavior                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EMAIL_DELIVERY_MODE`                                              | `disabled` by default. `capture` is available in local and staging environments. `live` requires an explicitly identified production deployment.                                                                                                                                                                         |
| `EMAIL_CAPTURE_HOST`, `EMAIL_CAPTURE_PORT`                         | The local runtime defaults to `127.0.0.1:1025`. The guarded demo fixes this exact socket. Staging requires the exact private service name `mailpit.railway.internal` and port `1025`. The adapter resolves staging DNS and connects only to a validated private address.                                                 |
| `EMAIL_CAPTURE_FROM_TRANSACTIONAL`, `EMAIL_CAPTURE_FROM_MARKETING` | Optional server-owned sender identities. Default to `account@test.invalid` and `updates@test.invalid`. The guarded demo uses these defaults.                                                                                                                                                                             |
| `ACCOUNT_EMAIL_ENABLED`                                            | A production live account gate. In capture mode, the mode enables the central sender. Keep this flag unset or `false` in capture or disabled mode.                                                                                                                                                                       |
| `COMMUNICATIONS_ENABLED`                                           | The existing business communications gate. The guarded demo derives `true` when email capture is opted in. Existing business policies and verified-recipient requirements remain applicable.                                                                                                                             |
| `COMMUNICATION_ALLOW_NETWORK`                                      | The existing external transport gate, including Twilio where configured. Capture refuses `true` and uses only its bounded private SMTP route. Keep staging at `false`.                                                                                                                                                   |
| `COMMUNICATION_FINGERPRINT_KEY`                                    | Required for capture or live. Use the same stable server-only value for API and worker. The demo derives it from the existing local bridge key.                                                                                                                                                                          |
| `COMMUNICATION_TEMPLATE_APPROVAL_VERSION`                          | Required when business email is enabled. The existing consent, frequency, quiet-hours, aggregation and unsubscribe settings are still necessary for their respective marketing purposes.                                                                                                                                 |
| `PLATFORM_ACCOUNT_ORIGIN`, `PLATFORM_ACCOUNT_BRIDGE_KEY`           | Existing canonical email-link and account authentication settings. Preserve both role configurations and do not expose the bridge key to clients.                                                                                                                                                                        |
| `RESEND_*`, `ACCOUNT_EMAIL_TEMPLATE_APPROVAL_VERSION`              | Resend credentials and sender settings are accepted only in `live`. That mode requires the complete existing Resend configuration, the external network gate and an approved account template version if account email is enabled. Bump `RESEND_CONFIG_VERSION` when changing the live sender or provider configuration. |

`EMAIL_DEV_MODE`, `EMAIL_TRANSPORT*` and `SMTP_*` cannot select a delivery route. Disabled mode preserves queued business work and keeps existing account-unavailable responses. Local and staging refuse live mode even if credentials or legacy flags are present. Production refuses capture. SMS retains its existing adapter, routing and policies when explicitly configured outside capture-only environments.

## Local setup

The tested database is `vendure_demo_market_ops`. The persistent demo migration command applied `1798500000000-EmailDeliveryCapture`, `1798600000000-EmployeeInvitationDeliveryEvidence` and `1798700000000-CommunicationCapturedState`. They add nullable evidence and binding columns, allow `CAPTURED`, and prevent capture attempts from acquiring external delivery evidence. Existing rows, accounts and operational data were preserved.

In the backend directory, start the pinned Mailpit service. SMTP and the inbox are published on loopback only. Forwarding and relaying are unconfigured. The inbox retains at most 250 messages for up to 24 hours. The container uses ephemeral storage.

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose up -d mailpit
```

Open [the private Mailpit inbox](http://127.0.0.1:8025). Use a message's HTML, text, headers and source tabs to inspect it. Use the inbox's **Delete all messages** action to clear this local mailbox after testing, or use the loopback API if you intend to clear the entire inbox.

```powershell
Invoke-RestMethod -Method Delete http://127.0.0.1:8025/api/v1/messages
```

Set `DEMO_EMAIL_CAPTURE=true` in the backend's ignored `.env.demo-market-operations`, or set `$env:DEMO_EMAIL_CAPTURE='true'` in each demo API, worker and fixture terminal. Use the existing account settings in the web root's ignored `.env`. The local account origin is `http://auth.platform.localhost:4321`, the admin origin is `http://localhost:4322`, and the bridge key is at least 32 characters. Keep the existing key. The demo accepts no capture host, port, sender or provider credential overrides.

Run these commands from the web directory. Use `DEMO_VENDOR_TERMS_QA=true` for this session to enable the existing no-charge checkout profile and isolate payment-provider settings. The local sales-readiness qualification is limited to Email QA Orchard under that profile.

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm run demo:market-operations:migrate
$env:DEMO_VENDOR_TERMS_QA='true'
npm run demo:market-operations:email-fixtures
```

Then start the four usual processes in separate terminals. Set `DEMO_VENDOR_TERMS_QA=true` in the API and worker terminals, and opt into capture in both. Restart both if either was running before the migration or configuration change. The worker processes the existing communications lanes. Previously committed, eligible demo events can also appear in Mailpit after capture is first enabled.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

### Dedicated data

All five local-only accounts start with `Local-Email-Capture-QA-2026!`. Repeating fixture preparation preserves existing passwords, explicit consent withdrawals and prior orders. It prints the current offering and scheduled market shop URL.

| Account                            | Fixture role and state                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `email-qa-orchard@example.test`    | Owner of Email QA Orchard, vendor 59 / channel 102. [Vendor storefront](http://email-qa-orchard.localhost:4321/products).      |
| `email-qa-manager@example.test`    | Owner of Email QA Market, market 42 / channel 101. The prepared offering was 1935 at occurrence 116.                           |
| `email-qa-buyer@example.test`      | Verified buyer. Seeded email preferences for vendor announcements, restock, market announcements and market preorder openings. |
| `email-qa-no-consent@example.test` | Verified buyer with no seeded marketing consent.                                                                               |
| `email-qa-employee@example.test`   | Verified phone, email proof pending on first seed, and available to invite.                                                    |

Email QA Orchard has dedicated pickup, stock and a published listing for Email QA apples. The fixture prepared two-unit market pickup order `RJ8QN6JRWRLMWG74` (ID 381) for the verified buyer. It is `PaymentSettled` under the no-charge profile. The worker picks up its committed event. This command prepares or reuses the order on another local copy.

```powershell
npm.cmd run demo:market-operations:email-fixtures -- --order
```

Vendor announcement campaign 1 was queued with one eligible subscriber, the dedicated buyer. The worker can capture it once the inbox is running and quiet hours permit.

### Manual messages

| Flow                                | Action                                                                                                                                                                                                                                                                          | Expected message                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Verification                        | Sign in as the employee, open [Account Settings](http://auth.platform.localhost:4321/account/settings) and request email verification. Open the captured link while signed in as that employee.                                                                                 | To the employee. `Verify your account email` with a 15-minute `/account/email-verify` link. It is single use and bound to the account that requested it.                                                                                                                                                                                                                                                                             |
| Recovery                            | Request recovery at [Account recovery](http://auth.platform.localhost:4321/account/recover) for the buyer. Try an unused `@example.test` address separately. Open the buyer link and reset to a disposable new password if desired.                                             | Both requests have the same generic response. The buyer receives `Your platform account recovery request` with `/account/reset`. The unknown address receives the generic message with `/account/login` and no reset capability.                                                                                                                                                                                                     |
| Guest purchase claim                | Once Mailpit is running, use `npm.cmd run demo:market-operations:email-fixtures -- --order --claim`. This invokes the existing `requestPurchaseAccountLink` Shop mutation using the dedicated guest order and its original session.                                             | To the buyer. `Access your orders` uses central `/auth/claim` with the original storefront recorded on the capability. This already-enrolled buyer continues to central sign-in after opening the link. The command reports `ACCEPTED` in the existing account workflow even though transport evidence is local capture. Use the same existing Shop mutation for a fresh guest checkout if the original session or issuance expired. |
| Team invitation and resend          | As the Orchard owner open [Vendor Team](http://localhost:4322/vendor/team), or as the Market owner open [Market Team](http://localhost:4322/market/team), and invite the employee as staff. Let the worker sweep, resend and check both messages before accepting the new link. | To the employee. `Your business team invitation` links to `/account/invitation`. The first version fails after resend. The latest version identifies the correct business and requires the intended recipient's account.                                                                                                                                                                                                             |
| Paid order                          | Use the `--order` command or sign in as the verified buyer and buy Email QA apples from the market pickup URL printed by the fixture with **Test Payment - No Charge**. Use a fresh checkout for an independent confirmation.                                                   | To the verified buyer. `Purchase confirmation <order code>`, with the owning vendor and settled total. The normal contact check excludes an unverified guest.                                                                                                                                                                                                                                                                        |
| Pickup, cancellation or refund      | As Orchard owner open [Vendor Orders](http://localhost:4322/vendor/orders), use the dedicated order and record a supported pickup handover or refund/cancel an unfulfilled unit through the existing order workflow. Use a second unit or order to test another outcome.        | To the buyer. `Pickup update for <order code>`, `Cancellation for <order code>`, or `Refund settled for <order code>`. A refund email requires durable settlement. A pending refund produces no settled-refund email.                                                                                                                                                                                                                |
| Announcements, restock and preorder | From the web root, run the existing campaign path via the command below. Choose one purpose at a time. Restock and preorder require an open offering.                                                                                                                           | Only the scoped, subscribed buyer receives `Subscriber announcement`, `Restock update`, or `Preorders are open`. The nonconsenting account receives none of these. Marketing text includes an exact-scope unsubscribe link.                                                                                                                                                                                                          |

Account and transactional emails use `account@test.invalid`. Marketing uses `updates@test.invalid`. Marketing honors the demo's 10 p.m. to 7 a.m. Central quiet hours and five messages per buyer per 24 hours. Check [Communication Preferences](http://email-qa-orchard.localhost:4321/account/communications) or the captured unsubscribe link to change a dedicated buyer's preferences.

```powershell
npm.cmd run demo:market-operations:email-fixtures -- --campaign VENDOR_ANNOUNCEMENT
# Other supported purposes are MARKET_ANNOUNCEMENT, RESTOCK and PREORDER_WINDOW_OPEN.
```

To test temporary capture loss, stop local Mailpit with `docker compose stop mailpit`, then place a fresh dedicated order or enqueue one campaign. Let the worker attempt it while SMTP is down. Restart Mailpit with `docker compose up -d mailpit` before exhausting retries. The same pending business attempt should capture once. A verification or recovery request needs a new authorized request after service recovery. Do not replay an ambiguous SMTP submission. Compare its single-recipient message and correlation header in the private inbox.

## Staging preparation

Use the backend's `.env.staging.api.example` and `.env.staging.worker.example` as templates for separately approved Railway changes. Keep the current staging account hostname, database identity, network restrictions and public ingress unchanged.

1. Provision the pinned Mailpit container as a private Railway service named `mailpit`, with no public domain, TCP proxy or mail forwarding. Set `MP_MAX_MESSAGES=250` and `MP_MAX_AGE=24h`. Bind SMTP and the web UI on the private interface, with IPv6 reachability for private DNS. Set `MP_UI_AUTH_FILE` to a secret-backed htpasswd file and restrict access to authorized staging operators.
2. Give the API and worker private SMTP access only to `mailpit.railway.internal:1025`. Make port `8025` available to operators only through an approved private workstation tunnel or authenticated bastion. Verify the endpoint is inaccessible to ordinary staging users and absent from public ingress and demo tunnels.
3. Deploy the additive schema through the existing staging migration workflow. Boot both roles initially in disabled mode. Confirm their deployment identity and staging account origin, then validate private resolution, SMTP connectivity and authorized inbox access.
4. For a later rollout, set `EMAIL_DELIVERY_MODE=capture`, `EMAIL_CAPTURE_HOST=mailpit.railway.internal`, `EMAIL_CAPTURE_PORT=1025` and identical sender/approval settings on API and worker. Inject the same strong `COMMUNICATION_FINGERPRINT_KEY` into both. Set `COMMUNICATIONS_ENABLED=true` and a reviewed `COMMUNICATION_TEMPLATE_APPROVAL_VERSION` for business email. Leave `ACCOUNT_EMAIL_ENABLED` and `COMMUNICATION_ALLOW_NETWORK` false and keep Resend credentials out of staging.
5. Qualify the same local test cases with fictional, authorized staging identities. Check that account links stay on the canonical staging origin, evidence is `CAPTURED`, no credit usage occurs, and deliberate SMTP loss yields the expected pending or unknown result. Marketing additionally needs the existing reviewed consent, frequency, quiet-hours, aggregation and unsubscribe settings. Verify the unsubscribe URL through existing permitted connectivity before enabling those campaigns.
6. Apply the same retention and mailbox-clearing procedure through authorized private access. Review existing eligible queued events before enabling capture. On rollback, stop both process roles and return them to disabled with all `EMAIL_CAPTURE_*` settings removed.

The Railway private service, DNS, operator access and public ingress checks remain staging rollout work.

## Verification and follow-up

- The backend dashboard, API and worker built with the local development environment set explicitly. Compose configuration validation passed.
- `npm run test:communications:capture` passed with a real Nodemailer exchange against a temporary loopback SMTP peer. It covered exclusive routing, one recipient and both message bodies, refusal, 4xx and 5xx replies, a lost final acknowledgement, and the existing mocked Resend/Twilio contracts.
- `npm run test:communications:capture-account` passed verification address binding, canonical recovery links, generic and disabled responses, the guest claim's recipient and storefront binding, one-time token use, encrypted invitation retry, provider-binding changes and explicit resend. It ran on a disposable test database.
- `npm run test:communications:capture-business` passed purchase, refund, cancellation, pickup and all four campaign purposes against loopback SMTP and disposable PostgreSQL. It covered rollback, concurrent repeat delivery, consent, tenant mismatch, hard suppression, disabled delivery, recovery after temporary rejection, ambiguous outcomes, immutable mode bindings and zero calls to the billable email usage boundary.
- The older invitation suite failed its native-session `ownBusinessTeamPolicy` GraphQL authorization check. The broader TypeScript fixture check reported existing errors in storefront-shop and Willow fixture code. The backend source type check, the web demo script's ESLint check, and targeted formatting and whitespace checks passed.
- The production-hardening policy suite passed, including staging-only private capture composition and unrelated hardened restrictions. The guarded demo tests passed.
- The Mailpit image was absent from the local Docker cache. A live Mailpit UI and API smoke test was not run. After starting Mailpit, set `$env:TEST_MAILPIT_LOOPBACK='true'` in the backend directory and run `npm run test:communications:capture` to verify its inbox API. This writes one synthetic local test message.

Phase C can build on `communications/entitlement-usage.ts` and `src/billing-composition.ts` once the credit boundary, business ownership and settlement policy are approved. A business sender or template feature should extend the same provider and template contracts while keeping account-security content platform-owned. Invoice attachments, new campaigns, credit products and live Resend activation are deferred.
