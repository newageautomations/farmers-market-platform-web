# Phase D saved cards and payment authorization

## Implementation status

Phase D is partially implemented. The guarded demo supports selecting collection timing and authorizing a card for an approved vendor membership with one current, effective application-backed financial agreement. The application-time card flow, agreements without a source application, and payment authorization email and inbox notices remain open. Automatic collection is disabled. Card setup sends no PaymentIntent, and there is no automatic collection endpoint or worker.

## Collection timing and financial terms

Market Settings → Payments and the application builder both write `SAVE_PAYMENT_ARRANGEMENT`. Collection settings are part of the existing append-only market arrangement history. Managers choose payment when participation is approved or payment 1 to 30 days before each covered occurrence. The demo continues to use separately paid invoices. A timing change creates a new arrangement version, closes proposals from the prior version, ends its current authorizations, and cancels its incomplete setup attempts. Saved historical agreement terms and invoices retain their original terms. Previously configured automatic markets need an explicit selection to use card setup.

The financial agreement snapshot stores the applicable timing disclosure and the finite set of covered dates. Continuing financial agreements may govern later participation, but the card authorization covers only the listed occurrences. The authorization permits up to one complete payment per date. The shared `FinancialTermsSummary` presents the per-date ceiling and, for multiple dates, the aggregate ceiling. It retains the existing Fees & Taxes and Terms & Conditions disclosures.

Card limits use integer minor units and the existing USD booth invoice fee model. The ceiling adds the allowed booth increase to the booth price, includes the agreed rental quantities, and calls `invoiceFee` with the maximum eligible lines. The result includes the applicable platform fee and processing recovery under the existing sandbox policy. The supported model applies zero fee tax. Setup requires a calculable limit for listed dates. No new pricing percentages or processing recovery policies are introduced. A collector must calculate the charge from the actual qualifying obligation, even where the authorization ceiling is higher. The current sandbox invoice policy does not expose an alternate market-paid recovery setting. Additional fee and tax policies would require their own admission and immutable limits.

## Saved cards and separate consent

The market must have a ready US Stripe Express account. The backend resolves the market's TEST account, connected account ID, generation, and platform context. Existing Express compatibility and sharing checks apply. Only the receiving market needs a Stripe merchant account. Each setup attempt uses a dedicated Customer and card-only SetupIntent under that exact connected account. The immutable attempt records the market, vendor, membership, owner, agreement hash, full terms, consent text and consent hash. It holds internal Stripe references without storing client secrets. Only the authenticated owner setting up the card receives a client secret on a private, non-cacheable response. Stripe Elements collects card details in its hosted iframe. Vendor membership history exposes card brand, last four digits and expiration. The manager projection returns setup status only.

The SDK is Stripe Node 23.0.0. The existing client uses `2026-09-30.endive` for the Customer, SetupIntent and PaymentMethod calls. Express account readiness checks reuse `2026-11-18.endive`. The connected account header is present on resource calls. The server uses stable idempotency keys for the Customer, SetupIntent and abandoned attempt cleanup. [Saving cards for future use](https://docs.stripe.com/payments/save-and-reuse) · [SetupIntents API](https://docs.stripe.com/api/setup_intents) · [Connect direct charges](https://docs.stripe.com/connect/direct-charges)

The vendor owner must affirm the debit disclosure and cardholder authority separately from accepting financial terms. Starting and finalizing both require the existing 15-minute credential check. Stripe can request cardholder authentication. Returning from that challenge leaves the original Farmerlane credential clock in place. A verified Connect event may update the setup observation. Establishing authorization still requires the owner to finalize, with server retrieval and matched account, mode, Customer, SetupIntent metadata, attached card, usage and agreement hashes. Failed or cancelled replacement preserves the existing authorization. Successful replacement closes the earlier version and records a new one in the same transaction. Withdrawal closes the active authority and pending attempts through the owner session while preserving the invoices and participation.

The vendor Overview lists an owner-only payment setup request when a current, verified membership has bounded terms and needs authorization. The request links to the membership. A matching authorization or explicit withdrawal clears it. An obsolete arrangement cannot keep a setup request actionable.

Account and membership changes can block eligibility without rewriting accepted wording. The current implementation records permanent endings for arrangement changes, replacement and explicit withdrawal. Other account, agreement and owner changes are checked at use. A currently expired, disconnected or incompatible credential cannot pass eligibility.

## Webhooks and cleanup

Add the connected-account snapshot events `setup_intent.succeeded`, `setup_intent.canceled`, `setup_intent.requires_action` and `setup_intent.setup_failed` to the existing TEST webhook endpoint. Signature, mode, API version and Connect account checks use the existing Stripe receipt processor. Receipt status is a hint to retrieve the current SetupIntent. Duplicate events can repeat that read. Older observations cannot downgrade verified setup or restore a cancelled or consumed attempt.

The guarded demo cleanup expires open attempts and removes unused, identified Stripe Customers after verifying their original setup metadata and checking that no authorization references the attempt. If Stripe accepted a creation request but the process lost the response before storing the remote identifiers, that isolated Customer may require manual sandbox cleanup. The process retains Customers associated with historical authorizations. Recovery after a failed authorization or a failed future payment is outside this setup flow.

## Read-only eligibility and future collection

`BoothPaymentAuthorizationService.eligibility` calls `FinancialAgreementService.effectiveObligations` to check the actual booth and rental obligation, the agreement version and hash, verified participation, dates and timing, the current market arrangement, owner authority, the active card binding and the exact proposed complete card amount. It rejects ambiguous obligations and paths with issued invoices. Scheduled timing uses the market's local calendar date. Approval timing requires an application-backed commitment. There is no manager action that runs eligibility or collects funds.

Future collection must serialize against the same market and authority changes when reserving an occurrence payment. It must revalidate revocation, account generation, owner and membership, original agreement and fee policy before contacting Stripe. Each reservation must have a unique obligation key and an immutable account context so retries cannot use the same date or allowance twice. Invoice issuance, reconciliation, refunds and competing manual payments must link to that reservation without charging invoices or adjustments that were outside the agreement. Account readiness and a successful SetupIntent cannot guarantee a later payment will succeed. Stripe can decline the card or ask for more authentication.

## Local database and manual verification

The additive migrations `1801500000000-AutomaticPaymentCollectionConfiguration` and `1801600000000-MarketBoothPaymentAuthorization` were applied to `vendure_demo_market_ops` using the guarded migration command. The command reported no reset, seed or application bootstrap.

The dedicated fixture command created Juniper Grove Farmers Market, Oak Crossing Farmers Market, and test vendors in the same demo database. The fixture has its own accounts, agreement history and draft invoice. An earlier rerun created an extra folding table in Juniper Grove. The corrected fixture was rerun and reused the original rental. The published form and seeded agreement use the original rental.

Run from the web folder. The settings are for the guarded demo only. If the unrelated TS18047 diagnostics in the Assistant application domain are still present, use the local TS Node override shown below for the demo API, worker and fixture commands. Leave the override unset after the unrelated diagnostics are fixed.

```powershell
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:TS_NODE_IGNORE_DIAGNOSTICS = '18047'
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:booth-pricing-fixtures -- --authorization
```

Set `DEMO_MARKET_AUTOMATIC_PAYMENTS=true` in each backend terminal. Start these processes in separate terminals using the same web folder.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

In the backend's ignored local demo environment, keep the existing matching Stripe TEST keys, Stripe platform and Connect application identifiers, and webhook signing secrets. Set `DEMO_STRIPE_CONNECT_TEST=true`, `STRIPE_ACCOUNT_ONBOARDING_ENABLED=true`, and `STRIPE_SETTINGS_ORIGIN=http://localhost:4322` to complete Express onboarding locally. The demo requires the guarded local development runtime and database. Card setup also checks the TEST credentials and local Connect opt-in. [Express sandbox setup](STRIPE_EXPRESS_MIGRATION.md)

From the same Stripe sandbox, forward snapshot events to the existing local endpoints. Put the listener secret into `STRIPE_TEST_PLATFORM_WEBHOOK_SECRETS` and `STRIPE_TEST_CONNECTED_WEBHOOK_SECRETS` and restart the API and worker. The Stripe listener must use snapshot API version `2026-09-30.endive`. [Local webhook setup](STRIPE_CHECKOUT_LOCAL_SETUP.md)

```powershell
stripe listen --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

### Market manager

Sign in with `booth-authorization.manager@example.test` and the fixture password `Booth-Fees-Local-Only!2026`. Use the Juniper Grove Farmers Market workspace. In `/market/settings/payments`, onboard its Stripe Express account through the sandbox and confirm card payments are ready. Compare the timing with the application builder. Save timing changes after the owner checks below because doing so requires renewed agreement and card authorization.

Open Cedar Bend Produce and check that authorization status changes from Payment method required to Payment method authorized, then to Authorization withdrawn. A switch to Manual invoicing hides the setup controls. Switching back creates a new arrangement version and cannot restore an earlier authorization. [Cedar Bend membership management](http://localhost:4322/market/vendors/memberships/120?channel=152#booth-fees)

Choose Oak Crossing Farmers Market to check the Manual invoicing selector. Its ordinary application has no Booth & Fees or saved card controls. [Oak Crossing application](http://oak-crossing-invoice-demo.localhost:4321/apply/b630b47c-1327-43f9-a5ea-4de49e1a967d)

### Vendor owner

Sign in with `booth-authorization.owner@example.test` and the same fixture password. Select Cedar Bend Produce and open the Juniper Grove membership. Review the timing, dates, rental fees and maximum payment. Check both card confirmations and use `4242 4242 4242 4242`, expiration `12/35`, CVC `123`, and postal code `78006` when prompted. Expect a succeeded SetupIntent and an attached card under Juniper Grove's connected account. Farmerlane shows the safe card details after server verification. No PaymentIntent or charge appears. [Juniper Grove vendor membership](http://localhost:4322/vendor/markets/120?channel=155#booth-fees)

Start a replacement with Stripe's authentication card `4000 0025 0000 3155`. Complete any Stripe challenge shown. For a negative check, cancel card entry or use `4000 0000 0000 0002`. A failed or cancelled replacement preserves the first card. A successful replacement shows a second authorization version. Choose Stop automatic payments, confirm, and verify the authorization history shows withdrawal while the invoice and participation remain. Stripe sandbox behavior and the challenge cases still need an interactive run. [Stripe test cards](https://docs.stripe.com/testing)

### Vendor staff and other scenarios

Use `booth-authorization.staff@example.test` to view the Rock Creek Honey membership as staff. Staff can review existing permitted financial information, with owner-only payment controls unavailable. The fixture includes Fieldstone Preserves as a new applicant with no merchant connection and Meadowlark Orchard as an approved member without an application. Those last two scenarios expose the current implementation gaps. The application still follows the Phase C.3 submission path and Meadowlark Orchard cannot yet receive standalone initial terms.

## Verification

The disposable PostgreSQL financial agreement suite passed 18 checks. It covers the arrangement gate and shared authoritative setting, financial pricing, agreement status, verified membership setup with mocked Stripe, separate consent, owner scoping, credential freshness, concurrent start and finalization, replacement, withdrawal, abandoned setup cleanup and stale activation rejection. The mock Stripe adapter test passed for card-only request parameters, connected account headers, replay keys, wrong mode and identity rejection, and scoped cleanup. All 16 focused frontend tests and the admin build passed. The guarded demo test passed with the TS Node override. Scoped formatting passed. ESLint reported existing React Compiler violations in unrelated parts of `VendorDashboard.tsx`. The full backend build reported unrelated TS18047 diagnostics in `src/plugins/assistant/domains/applications.ts:120`. The broad frontend type check also reported unrelated diagnostics, including in the payments settings and loyalty dashboard.

## Remaining scope

- Complete pre-submission setup tied to the pending application, with owner handoff for staff-prepared applications.
- Add membership-backed initial financial agreement proposals and acceptance with no fabricated source application.
- Connect payment authorization notices to the private inbox and essential transactional email, and qualify capture in Mailpit.
- Qualify the connected-account SetupIntent, Stripe authentication challenge and webhook delivery in the local Stripe sandbox. No live Stripe account or real card was used.
- Extend approval plus subsequent scheduled collection only when those scopes can be separated without duplicate authority. The demo supports one timing method per market arrangement.
