# Market off-session payments: Phase D.1

Phase D.1 corrects the saved payment authorization model from Phase D. A market now has only two payment arrangements: Manual invoicing and Automatic payments. A vendor owner can save and authorize a card during an application or from a membership page. Existing members can receive booth fee terms without a fabricated application. Payment notices reach the private inbox and essential email.

No PaymentIntent is created and no booth payment is collected. Everything stays behind `DEMO_MARKET_AUTOMATIC_PAYMENTS=true` and the guarded local Stripe TEST runtime. It builds on [Phase D](MARKET_OFF_SESSION_PAYMENTS_PHASE_D.md), [Phase C.3](MARKET_OFF_SESSION_PAYMENTS_PHASE_C3.md) and the [Stripe Express setup](STRIPE_EXPRESS_MIGRATION.md).

## What was implemented

| Area                                                                     | Status                                                    |
| ------------------------------------------------------------------------ | --------------------------------------------------------- |
| Two payment arrangements, no collection timing                           | Implemented                                               |
| Market-initiated authorization wording, continuing and finite scope      | Implemented                                               |
| Per-date limits only, at most one payment per covered date               | Implemented                                               |
| Card setup in the application Booth & Fees step, enforced at submission  | Implemented                                               |
| Membership-backed initial terms, owner acceptance and card authorization | Implemented                                               |
| Card replacement, consent renewal and withdrawal for both holder types   | Implemented                                               |
| Private inbox notices, essential emails, owner-only Overview requests    | Implemented                                               |
| Read-only eligibility without timing, for both scopes                    | Implemented                                               |
| Stripe authentication challenge on the connected account                 | Ready for the manual run below, not yet run interactively |
| Charges, PaymentIntents, collection automations, retries                 | Out of scope, not implemented                             |

## Payment arrangements

A market chooses Manual invoicing or Automatic payments. The Booth fees settings page and the application builder render the same shared selector bound to one market-wide setting. Each save appends a new arrangement version.

Collection timing is gone from the product. Saving an arrangement with a `collection` value is rejected with `PAYMENT_ARRANGEMENT_TIMING_UNSUPPORTED`. Approval-triggered and before-date timing, the day count and the configuration-required state no longer exist in the UI, the API or the eligibility rules. No placeholder automation settings were added.

Historical arrangement rows keep their stored `collection` value for the record, and new rows write null. Agreements and authorizations created under a timed arrangement still reference their original version. They never gain the broader untimed authority. The owner must give renewed consent (see Card management).

Switching arrangements keeps the Phase C.3 safeguards. A switch resolves pending requests, keeps existing pricing and never restores an older authorization.

## Authorization scope, limits and wording

The terms schema is now `booth-financial-terms-v3`. Its `automaticPaymentLimits` field carries the following:

- `coverage`: `CONTINUING` or `SELECTED_DATES`.
- The maximum booth fee and maximum card payment for each covered date, with the online payment fee included.
- `maximumPaymentsPerOccurrence: 1`.
- A `collectionWindow`: after participation for that date is confirmed and before the date begins.

The vendor UI no longer shows a combined or aggregate maximum. Older proposals on the previous schema must be proposed again before they can be accepted.

- **Continuing** authorization covers the listed dates plus later market dates the vendor commits to under the membership, once participation for that date is confirmed. A newly generated date or a booth assignment does not by itself make a date covered.
- **Finite** (`SELECTED_DATES`) authorization covers only the listed dates.

The server generates the consent text from the immutable terms. It says the market may initiate collection within the limits shown, without the vendor entering the card again. It lists covered participation, qualifying fees, timing and frequency, and the per-date maximum. It also states that charges outside the limits need separate approval. Every card dialog shows the development-only note.

## Application-time card setup

When a market uses Automatic payments, the storefront application's Booth & Fees step adds an "Automatic booth fee payment" section after the fee and terms confirmations. The flow uses four backend actions behind the storefront applicant proxy: `APPLICATION_PAYMENT_OFFER`, `START`, `FINISH` and `CANCEL`. Card entry uses the shared `BoothCardAuthorizationDialog` and Stripe's Card Element.

- The pending setup is bound to the market, the vendor, the reviewed offer hash and the pending application identity. That identity is the saved draft id, or the form's submission key for a direct submission.
- A setup bound to another application or offer cannot be used.
- Submission requires `paymentSetupId`. The backend rejects an owner acceptance without a verified, current setup (`BOOTH_CARD_AUTHORIZATION_REQUIRED`) and consumes the setup exactly once.
- After submission the authorization is held by the application. Once the membership is verified, the same authorization serves the membership.
- Only the authenticated business owner can accept fees or authorize. A team lead sees no card section, only a notice that the owner accepts the fees and authorizes payment, and submits the application without accepting the fees. The owner then accepts and authorizes from the vendor application page (`/vendor/applications/:id`), where an application-held Payment method panel appears (`BOOTH_CARD_OWNER_REQUIRED` and `FINANCIAL_ACCEPTANCE_OWNER_REQUIRED` refuse anyone else).
- Starting or finishing card setup needs a sign-in within the last 15 minutes (`BOOTH_CARD_REAUTHENTICATION_REQUIRED`).
- Anonymous applicants are refused in Automatic payment markets (`AUTOMATIC_PAYMENTS_VENDOR_ACCOUNT_REQUIRED`). The form asks them to sign in or create a vendor account first.
- If the terms change mid-flow (`BOOTH_CARD_TERMS_CHANGED`), the form re-quotes.

Setups that are cancelled, fail, expire or are abandoned are swept every 10 minutes by the existing `market-booth-card-setup-cleanup` task, which detaches the card. A verified pending setup lasts 15 minutes. Setups belonging to declined, withdrawn or draft applications are no longer offered and never become eligible.

## Membership-backed initial agreements

A manager can propose booth fee terms to a consent-verified member from the membership page's Booth fees panel (`PROPOSE_MEMBERSHIP_FINANCIAL_TERMS`). No application or consent record is created. An agreement series belongs to exactly one holder: a membership or an application. A vendor that already has an application-backed series keeps amending it, and a second series is refused (`FINANCIAL_SERIES_EXISTS`).

Only the vendor owner can accept (`ACCEPT_MEMBERSHIP_FINANCIAL_TERMS`). Accepted terms that use Automatic payments wait for payment authorization, and the payment dialog opens as soon as the acceptance is saved (see [Activation corrections](#activation-and-card-setup-corrections)). Terms that use Manual invoicing take effect on acceptance. The market and vendor are isolated by the existing scoping, and foreign managers are rejected.

## Card management

Membership-held and application-held authorizations share one owner-only Payment method panel. It offers Authorize payment method, Replace card, Renew authorization and Stop automatic payments, plus an authorization history.

- **Replacement** creates a new authorization version only after the new card is verified. A cancelled or failed replacement leaves the current authorization in place.
- **Renewal** applies when the terms change but the saved card is still valid. The owner consents to the new terms and the verified card is reused without a second SetupIntent (`renewsSetupId`).
- **Withdrawal** ends the authorization and suppresses the urgent "authorize" request. Participation and issued invoices stay in place.

A Stripe observation alone never verifies a card. Only the owner's finish step does, after the server reads the SetupIntent.

## UI components

Card entry is the new shared `BoothCardAuthorizationDialog` in `@market/ui`. It wraps the existing `Dialog`, `Button`, `Alert` and Stripe Card Element loader, and replaces the Phase D card dialog that lived inside the membership panel. The membership panel and the storefront need the same consent, Stripe confirmation and renewal flow, and no shared component covered that.

The storefront `ApplicationCardAuthorization` is only an adapter that calls the applicant proxy, because admin services cannot be imported into customer UI. Financial term rows reuse the existing `FinancialTerms` rows and their component-scoped `dd` alignment rule. The in-browser alignment check was skipped because this phase ran without browser previews. `UI_COMPONENTS.md` was not changed.

## Stripe infrastructure reused

Phase D's connected-account SetupIntent path is unchanged. That covers TEST-only credentials, the local Connect opt-in, the account generation and route binding, replay keys, card-only parameters, webhook observation and cleanup. The card route also requires a Stripe account observation under five minutes old. The worker's `stripe-provider-recovery` task refreshes it every minute. No new Stripe account, configuration or platform fee policy was added.

## Notifications and essential email

The new outbox events are `market.payment.authorization.required`, `market.payment.authorization.granted` and `market.payment.authorization.withdrawn`.

| Event                                       | Inbox                                                                                       | Email                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Authorization required (initial or renewal) | Vendor owner, action required while the agreement is accepted or effective and unauthorized | Owner, "Authorize booth fee payment" link                        |
| Authorization granted                       | Vendor and market                                                                           | Owner, card brand and last four, "No payment has been collected" |
| Authorization withdrawn                     | Vendor and market                                                                           | Owner                                                            |

- Emails are transactional built-in routes: they are captured by Mailpit locally and consume no email credits.
- Content is re-validated at send time. An obsolete request, such as one for a withdrawn authorization or replaced terms, is suppressed. Sources are keyed per agreement and authorization, so they are not duplicated.
- Agreement and setup links resolve per holder. Vendors go to `/vendor/markets/:membershipId`. Managers go to `/market/vendors/memberships/:id` or `/market/application-submissions?submission=:id`.
- The vendor Overview shows "Authorize a payment method" or "Renew automatic payment authorization" to the owner only.

## Eligibility

`BoothPaymentAuthorizationService.eligibility` is read-only and reuses `FinancialAgreementService.effectiveObligations`. It answers whether a manager-requested collection for one vendor and date could be authorized. It now ignores collection timing and supports both scopes.

It returns the first blocking reason:

- Arrangement and holder:
  - `AUTOMATIC_PAYMENTS_INACTIVE`
  - `MEMBERSHIP_REQUIRED`
  - `QUALIFYING_OBLIGATION_REQUIRED`
  - `AUTHORIZATION_RENEWAL_REQUIRED`
  - `CURRENT_SETUP_UNAVAILABLE`
- Authorization:
  - `AUTHORIZATION_REQUIRED`
  - `AUTHORIZATION_AMBIGUOUS`
  - `AUTHORIZATION_OBSOLETE`
  - `OWNER_AUTHORITY_ENDED`
- Date and amount:
  - `DATE_OUTSIDE_AUTHORIZATION`
  - `OBLIGATION_OUTSIDE_AUTHORIZATION`
  - `OCCURRENCE_ALREADY_INVOICED`
  - `OUTSIDE_COLLECTION_WINDOW`
  - `FEE_POLICY_UNSUPPORTED`
  - `AMOUNT_OUTSIDE_AUTHORIZATION`
- Card:
  - `CARD_BINDING_REQUIRED`
  - `CARD_UNAVAILABLE`

A generated date, an unpaid invoice, an agreement reference or an invoice adjustment is never treated as payment authority.

**Issued invoices and Phase E.** Eligibility currently blocks any date that already has an issued invoice. Phase E must replace that blunt rule with one of two designs:

- Collection pays the issued invoice for that date, which needs a durable reservation keyed by `authorizationId:occurrenceId`.
- Collection happens instead of invoicing.

Either way, a manual payment, adjustment or refund on the same invoice must reconcile against the reservation so a date is never collected twice.

## Database migration

`1801700000000-SavedPaymentAuthorizationCorrection` is additive and keeps every stored value:

- Agreements may belong to a membership. A check constraint requires exactly one series holder, and there are per-membership version, pending and current indexes.
- Card setups gain a `target` (membership, application or pending application), plus `submissionId`, `submissionKey`, `renewsSetupId` and `verifiedMethod`, with immutability triggers.
- Authorizations may be held by a submission and record their `agreementId`.

It was applied to `vendure_demo_market_ops` through `demo:market-operations:migrate`, with no reset, seed or data rewrite.

## Automated verification

| Check                                                                                                           | Result                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/market-operations/financial-agreements.ts` on a disposable PostgreSQL database with mocked Stripe         | 20 of 20 passed. Covers arrangements without timing, quotes, owner-only application card setup, staff and anonymous refusal, borrowed setups, membership-backed terms, renewal, replacement and withdrawal races, notices and emails, eligibility, issued invoices and switching |
| Web Vitest: `booth-fees-phase-c`, `booth-fees-admin-phase-c`, `booth-payment-method`, `payment-setup-urgencies` | 19 of 19 passed                                                                                                                                                                                                                                                                  |
| Web Vitest: `market-application`                                                                                | 16 of 16 passed                                                                                                                                                                                                                                                                  |
| ESLint and Prettier on the 18 touched web files                                                                 | Clean                                                                                                                                                                                                                                                                            |
| Storefront and root TypeScript checks                                                                           | No diagnostics in touched files                                                                                                                                                                                                                                                  |
| Backend `build:server`                                                                                          | Only the unrelated `assistant/domains/applications.ts:120` TS18047 errors                                                                                                                                                                                                        |
| Web admin and storefront production builds                                                                      | Passed                                                                                                                                                                                                                                                                           |
| Boerne fixture, run four times                                                                                  | Identical output; Boerne's arrangement and Stripe connection unchanged; no card setup created                                                                                                                                                                                    |

Pre-existing issues, recorded but not repaired:

- The `assistant/domains/applications.ts:120` TS18047 errors are in uncommitted assistant work. ts-node checks types, so the demo scripts need `TS_NODE_LOG_ERROR=true` (shown below). Transpile-only mode cannot be used, because entity metadata needs type information.
- `test/communications/email-operational.ts` line 87 already omits `FINANCIAL_AGREEMENT` from its built-in purposes assertion. It was not run.
- The backend `npm run build` (`vendure build all`) stops at the dashboard step with `APP_ENV_EXPLICIT_MODE_REQUIRED` because no explicit app mode is set. `build:server` was used instead.
- Broad web `tsc` still reports standing errors in payments settings, the loyalty dashboard, table navigation, scripts and tests.
- Failed runs left these disposable databases: `vendure_test_operations_1796610412341_adc2a5`, `…462152_2ce15a`, `…510323_63ec22`, `…573566_f677e7`, `…621862_ea6432`, `…665447_e1b886`, `…716553_0f8739`, `…778434_51ffe9`, `…820198_eaeccb` and `…992027_824192`. An older `vendure_test_operations_1796600734185_7400c4` predates this phase.

## Manual testing on Boerne Farmers Market

### Setup

Boerne Farmers Market is market 2 on channel 26. It already uses Automatic payments (arrangement version 1) on its existing connected Stripe Express test account. The fixture never switches the arrangement, never touches the Stripe connection and does not modify Manna Roots, the Phase C vendors, Juniper Grove or Oak Crossing.

Run these from `E:\coding\farmers-market-platform-web` in PowerShell:

```powershell
$env:TS_NODE_LOG_ERROR = 'true'; npm.cmd run demo:market-operations:migrate
```

```powershell
$env:TS_NODE_LOG_ERROR = 'true'; $env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'; npm.cmd run demo:market-operations:payment-authorization-fixtures
```

Start the four servers in separate terminals. If the API and worker were already running, restart them so they load the migrated schema and the new code. In the API and worker terminals, first set `$env:TS_NODE_LOG_ERROR = 'true'`, `$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'` and `$env:DEMO_EMAIL_CAPTURE = 'true'`.

```powershell
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

Keep the existing Stripe TEST keys, `DEMO_STRIPE_CONNECT_TEST=true` and the `stripe listen` forwarding from [Phase D](MARKET_OFF_SESSION_PAYMENTS_PHASE_D.md#setup). The fixture reports `cardSetup`. If it says it is waiting for a fresh account sync, keep the worker running for a minute.

Accounts:

| Account         | Email                         | Password                                  | Fixture state                                                                                                                              |
| --------------- | ----------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Manager         | `boerne.manager@example.test` | `local-identity-regression-only-password` | Boerne owner                                                                                                                               |
| New applicant   | `d1.applicant@example.test`   | `Booth-Fees-Local-Only!2026`              | Bluebonnet Bakehouse (vendor 92, channel 158). No application; Boerne's Food Handler Certificate waived                                    |
| Applicant staff | `d1.staff@example.test`       | same                                      | Team lead of Bluebonnet Bakehouse                                                                                                          |
| Existing member | `d1.member@example.test`      | same                                      | Sycamore Creek Farm (vendor 93, channel 159). Verified membership 122, no application. Now holds agreement 14 (see Sycamore note)          |
| Card management | `d1.cards@example.test`       | same                                      | Pecan Hollow Pantry (vendor 94, channel 160). Verified membership 123 with effective continuing Standard terms (agreement 12), no card yet |

Stripe test cards use any future expiry such as `12/35`, CVC `123` and postal code `78006`:

| Card                    | Number                |
| ----------------------- | --------------------- |
| Succeeds                | `4242 4242 4242 4242` |
| Requires authentication | `4000 0025 0000 3155` |
| Declined                | `4000 0000 0000 0002` |

Sign in fresh before each card step: setup needs a sign-in within 15 minutes. In Stripe's test dashboard for Boerne's connected account, check that only SetupIntents and customers appear, never a PaymentIntent or charge. Mailpit is at http://127.0.0.1:8025.

### `d1.applicant@example.test`: new applicant

1. Open the [Boerne booth fees form](http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9) and sign in. Choose Bluebonnet Bakehouse, fill in the answers, then pick Standard, two dates and optionally a table.
2. Expected: Fees & Taxes and Terms & Conditions show the per-date maximum, "Payments per covered date: At most one" and covered participation. There is no combined total maximum.
3. Check both boxes. The "Automatic booth fee payment" section appears, and Submit stays blocked until a card is authorized.
4. Choose Authorize a card and review the market-initiated disclosure and the development note. Tick both confirmations, enter `4242 4242 4242 4242`, and submit the card.
5. Expected: "Card authorized: Visa ending in 4242". Submit within 15 minutes; the application submits.
6. Expected: no payment appears in Stripe or Farmerlane. Mailpit has an "Automatic booth fee payment authorized" email for this owner that says no payment has been collected.
7. Optional: sign out and open the form anonymously. It asks for a vendor account and cannot be submitted.

### `d1.staff@example.test`: owner handoff

A business submits one application per form, so run this path instead of the owner's submission above. Open the same form as the team lead for Bluebonnet Bakehouse. Expected: no card section appears. A notice says only the business owner can accept booth fees and authorize automatic payment, and that the owner finishes both from Vendor Applications. Submit the application. Then, signed in as `d1.applicant@example.test`, open that application under `/vendor/applications/:id?channel=158`. Expected: the inbox and Overview ask the owner to review the fees. After the owner accepts, a Payment method panel appears, and authorizing `4242 4242 4242 4242` there creates an application-held authorization.

### `boerne.manager@example.test`: membership terms

1. Open [Sycamore Creek Farm's membership](http://localhost:4322/market/vendors/memberships/122?channel=26#booth-fees). The Booth fees panel offers initial terms with no application.
2. Propose Standard. Try the Continuing scope once (and Selected dates on a later amendment if you want to compare).
3. Expected: the proposal is pending owner acceptance and no application appears under Applications.
4. [Payment settings](http://localhost:4322/market/settings/payments) shows only Manual invoicing and Automatic payments, with no timing fields. Do not switch Boerne during this run.
5. After the vendor steps below, the market inbox (`/market/notifications`) shows authorized and withdrawn notices for these vendors.

### `d1.member@example.test`: existing member

1. Expected: [Overview](http://localhost:4322/vendor?channel=159) and the inbox (`/vendor/notifications`) show the proposed terms. Open the [membership page](http://localhost:4322/vendor/markets/122?channel=159#booth-fees).
2. Accept the terms. Expected: the payment dialog opens and the terms show "Awaiting payment authorization". The Overview shows an urgent "Authorize a payment method", and Mailpit has an "Authorize booth fee payment" email whose link opens this page.
3. Authorize `4242 4242 4242 4242` in the dialog, or close it and use Payment method later.
4. Expected: the card details appear and the terms show In effect. The continuing disclosure covers later committed dates, the urgent request disappears, and no charge is made.

### `d1.cards@example.test`: card management and authentication

1. Open the [membership page](http://localhost:4322/vendor/markets/123?channel=160#booth-fees) and choose Authorize payment method with `4000 0025 0000 3155`.
2. Complete Stripe's challenge with Complete authentication. Expected: the card is authorized only after the challenge.
3. Repeat on a replacement and choose Fail authentication. Expected: an error, and the current authorization is kept.
4. Choose Replace card. Cancel once, then try `4000 0000 0000 0002`. Expected: each attempt fails or cancels and the current card stays authorized.
5. Replace with `4242 4242 4242 4242`. Expected: the history shows a new version.
6. Choose Stop automatic payments and confirm. Expected:
   - The history shows the withdrawal.
   - Participation stays.
   - The inbox has a withdrawn notice, and Mailpit has a withdrawal email.
   - No new "Authorize" urgent request appears.
   - Eligibility now returns `AUTHORIZATION_REQUIRED`, so no future collection is possible.

## Activation and card setup corrections

### Root cause of `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED`

Card setup from the vendor membership page goes through the admin GraphQL API (`applicantApplicationCommand` with `BOOTH_PAYMENT_START`). The `BusinessApiBoundary` interceptor wraps every non-exempt admin mutation in a request transaction, and `ApplicantApplicationsResolver` was not exempt. So `BoothPaymentAuthorizationService.start` ran inside that outer transaction:

- its reservation transaction joined the request transaction instead of committing;
- `PaymentAccountService.setupBoothCard` then found an active transaction and refused, correctly, with `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED`.

Application-time setup worked because the storefront calls the same service through the applicant REST proxy, which has no request transaction. The guard was right; the boundary was wrong.

### Corrected transaction boundaries

- `BusinessApiBoundary` now exempts only the five provider card actions of `applicantApplicationCommand`: `BOOTH_PAYMENT_START`, `BOOTH_PAYMENT_FINISH`, `BOOTH_PAYMENT_RENEW`, `APPLICATION_PAYMENT_START` and `APPLICATION_PAYMENT_FINISH`. Every other applicant command keeps the request transaction. The provider guard is unchanged.
- Each exempt command manages its own short transactions:
  1. **Admission** (owner, 15-minute sign-in freshness, offer and hash checks, membership lock). This needs a transaction, because admin sessions take a pessimistic lock.
  2. **Reservation** of the setup row, committed.
  3. **Stripe**, with no transaction open: SetupIntent creation on start, SetupIntent retrieval on finish.
  4. **Persistence** in a second transaction, which locks and re-checks the setup, records the authorization, consumes the setup once and, in the same transaction, activates the agreement if every condition now holds.
- Isolation, owner-only access, freshness, idempotency, immutable consent, hash checks, stale-offer rejection, cleanup and webhook observation are unchanged. Concurrent finishes still consume the setup exactly once.

### Agreement lifecycle

The existing statuses are reused; no status was added.

| Stage                                                   | Status      | Shown as                                                                         |
| ------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------- |
| Proposed                                                | `PROPOSED`  | Awaiting acceptance                                                              |
| Accepted, automatic payments, no verified authorization | `ACCEPTED`  | Awaiting payment authorization                                                   |
| Accepted, application not yet approved                  | `ACCEPTED`  | Accepted · awaiting approval (and payment authorization, when that is still due) |
| Every condition met                                     | `EFFECTIVE` | In effect                                                                        |

- One backend function, `FinancialAgreementService.activate`, is the only way an accepted agreement becomes effective. It runs after acceptance, after market approval of the application, and after a verified authorization or renewal is recorded. It requires, together:
  - the owner's acceptance of the current version with a matching terms hash;
  - market approval for an application-backed series (a membership series needs an approved, verified membership);
  - for Automatic payments, a verified, current authorization whose consent hash matches these terms.
- Acceptance, Customer creation, SetupIntent creation, a client success report or a webhook never activates an agreement. The call is idempotent and never demotes an effective agreement.
- **Amendments.** An accepted revision waits beside the effective version, which stays in force until the revision is fully authorized. Only then is the old version replaced ("Revised fees" on the manager panel, "Revised booth fees" on the vendor panel). When the saved card can be reused, the owner renews consent without new card entry. Accepting a newer revision replaces an older one that is still waiting.
- **Withdrawal** of an authorization never undoes an effective agreement and deletes no obligations or history.
- **Notices.** `market.payment.authorization.required` is sent on acceptance, once per agreement. `market.financial.agreement.effective` is sent only by `activate`, once per agreement, so retries do not duplicate it. The market inbox now says the terms are "now in effect" rather than "accepted". The vendor's urgent request disappears as soon as a matching authorization exists.
- The manager's membership payment status gains `AWAITING_AUTHORIZATION` ("Terms accepted · awaiting payment authorization").
- **Migration.** `1801800000000-FinancialActivationAwaitingAuthorization` is index-only. It splits each "one current agreement per series" unique index into one for `ACCEPTED` and one for `EFFECTIVE`, so a waiting revision can sit beside the effective version. It has not yet been applied to `vendure_demo_market_ops`; the retest steps below apply it without resetting data.

### Payment dialog after acceptance

- After the owner accepts automatic-payment terms, the existing `BoothCardAuthorizationDialog` opens on its own. It opens only once the accept call has succeeded and the refreshed Payment method panel offers the terms with the hash that was just accepted. It opens the saved-card renewal when a verified card can be reused, and card entry otherwise. This applies to first terms and revisions, on the membership and application pages.
- The request to open lives only in page state. It is cleared once handled, so a refresh or a dismissal never reopens the dialog.
- Closing, cancelling or a failed card keeps the acceptance, the "Awaiting payment authorization" status, the Authorize button and the owner-only urgent request. The owner resumes from the button without accepting again.
- No new component was created; the dialog's animations and error messages are unchanged.

### Verification of these corrections

| Check                                                                                                                                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New `test/market-operations/financial-activation.ts` on a disposable database, with a strict mock that refuses provider I/O inside a transaction | 4 of 4 passed. Covers application-time setup still working, with its card satisfying the payment requirement while approval is outstanding; a team handoff where acceptance and the card stay accepted until approval; a revision that keeps v1 in effect, a newer revision replacing the waiting one, and a concurrent saved-card renewal; membership acceptance without a card, a failed and cancelled setup, then resuming without re-accepting. Each checks single effective and authorization-required notices |
| Same suite with the boundary exemption removed                                                                                                   | Fails with `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED`, reproducing the reported error                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Web Vitest: `booth-payment-method`, `booth-fees-phase-c`, `booth-fees-admin-phase-c`, `payment-setup-urgencies`                                  | 24 of 24 passed, including new cases: a successful acceptance on the membership page opens the dialog and a failed one does not; it opens once and not after closing; it opens renewal for a reusable card; it ignores a stale offer; and the status labels                                                                                                                                                                                                                                                         |
| ESLint and Prettier on the touched web files                                                                                                     | Clean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Backend and web TypeScript                                                                                                                       | Backend: only the existing `assistant/domains/applications.ts:120` errors. Web: no diagnostics in touched files                                                                                                                                                                                                                                                                                                                                                                                                     |

After the correction, the existing `test/market-operations/financial-agreements.ts` was updated to the new lifecycle and run once on a disposable database: **20 of 20 passed**. The updated checks:

- **Amendments.** The accepted v3 waits beside v1 with no activation notice until the owner's saved-card renewal; the renewal puts it into effect with exactly one notice.
- **Existing members.** Membership terms are accepted and wait, with no "in effect" email; the verified card puts them into effect once; withdrawal keeps them in effect.
- **Issued invoices.** v4 waits for renewed authorization. The draft invoice keeps its v1 price after v3's activation refreshes drafts.
- **Switching.** The next proposal is made against v4, the newest accepted version.
- **Withdrawal notices.** The vendor notice check reads v3's activation notice by agreement.

One behavior became visible: a date committed while an earlier version was in effect keeps that version after a revision takes effect, as date o2 already did. Dates added later use the new version.

Failed runs during this correction, including the deliberate negative check, left these disposable databases: `vendure_test_operations_1796616800694_d56d07`, `…6864066_da06a0`, `…6929500_69b79f`, `…7000343_b111f0`, `…7189282_255210`, `…7657736_f42e5d`, `…2238052_3385bb` and `…2302356_e2391f`.

### Sycamore Creek Farm (`d1.member@example.test`)

Inspected read-only in `vendure_demo_market_ops`. Agreement 14 on membership 122 was accepted before this correction and became `EFFECTIVE` at once. It has no recorded card authorization, consistent with card setup failing with the provider error. Nothing was changed:

- the database trigger forbids moving an effective agreement back to accepted;
- the consent and history are genuine and must stay.

Sycamore needs no new proposal to authorize a card. After the fix, the owner can authorize directly from the membership page: the agreement stays in effect and the urgent request clears. To see the corrected awaiting-authorization lifecycle on Sycamore, have the manager propose a revision.

### Retest steps

1. Apply the index migration (no reset or reseed), then restart the API and worker so they load the new code:

   ```powershell
   $env:TS_NODE_LOG_ERROR = 'true'; npm.cmd run demo:market-operations:migrate
   ```

2. As `boerne.manager@example.test`, open [Sycamore Creek Farm's membership](http://localhost:4322/market/vendors/memberships/122?channel=26#booth-fees) and propose a revision, for example Double instead of Standard.
3. As `d1.member@example.test`, open the [membership page](http://localhost:4322/vendor/markets/122?channel=159#booth-fees) and accept the revision. Expected: the payment dialog opens. The revision shows "Awaiting payment authorization" under Revised booth fees, and the current agreement stays In effect.
4. Close the dialog. Expected: the acceptance stands, the Authorize button and the Overview's urgent request remain, and refreshing does not reopen the dialog.
5. Choose Authorize payment method and use `4242 4242 4242 4242`. Expected: no `PROVIDER_IO_OUTSIDE_TRANSACTION_REQUIRED`. The revision becomes In effect, the old version shows Replaced, and the urgent request disappears. The market inbox has one "now in effect" notice, and the manager panel shows authorized. No PaymentIntent or charge appears in Stripe.

### Limitations

- `payment-authorization-fixture.ts` was not changed. On a fresh database its Pecan Hollow acceptance now leaves the terms awaiting authorization rather than in effect. The existing demo database keeps agreement 12 in effect.
- Agreements made effective by the earlier behavior, such as Sycamore's agreement 14, stay effective; they are not re-gated retroactively.
- The interactive browser retest above has not been run in this phase. The new Revised fees sections reuse the existing term rows; their in-browser `dt`/`dd` alignment check was skipped.

## Known limitations

- The Stripe authentication challenge and live webhook delivery on the connected account have not yet been run interactively. They are covered only by the walkthrough above.
- A verified pending application setup expires after 15 minutes. An applicant who waits longer authorizes again.
- Local development has no storefront CSP; staging adds Stripe sources only for checkout.
- Eligibility blocks dates with issued invoices (see Eligibility).
- Proposals and timed authorizations from Phase D need re-proposal or renewal under the v3 terms.

## Remaining for Phase E

- Manager-initiated collection: an off-session PaymentIntent on the connected account, driven only by an eligible result and recorded once per `authorizationId:occurrenceId`.
- Reconciliation with issued invoices, manual payments, adjustments and refunds, replacing the blanket issued-invoice block.
- Authentication-required and failed off-session payments: vendor notification and recovery, with no silent retries.
- Any collection automation, scheduling or retry policy, as a separate feature that never widens an existing authorization.
