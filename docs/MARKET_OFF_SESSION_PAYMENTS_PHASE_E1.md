# Phase E.1 manager-initiated payment collection

Phase E.1 adds individual saved-card collection to the market vendor’s Booth fees panel and the market’s existing Booth invoices dialog. Both use the same server preview and confirmation command. Production automatic collection is disabled. The Boerne Stripe TEST run is a manual verification step.

## Manager interface

On a vendor’s membership, Booth fees shows the payment authorization status, confirmed dates, invoice references, eligible balances, and blocking reasons. In Booth invoices, open an eligible issued invoice and choose **Review collection**. Changes between preview and confirmation require the manager to review the updated figures. A submitted collection closes the dialog and refreshes the page. The result distinguishes an issued request, processing, successful settlement, failed payment, vendor authentication, and reconciliation.

The confirmation uses the invoice `MoneyRows` component to show the actual booth and rental lines, invoice adjustments, payments already received, market fees still due, online payment fee, tax, card total, and authorized limit. Opening or reviewing the preview has no provider or invoice side effects.

| Reference                                          | Reused presentation                                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Vendor Orders and Vendor Markets                   | `FarmstandTable`, `FarmstandButton`, `FarmstandPanel`, existing spacing and table action sizing |
| Vendor Documents and Vendor Settings               | Shared dialog lifecycle, alerts, loading feedback, and fee presentation                         |
| Market Invoices, adjustments, and refunds          | `InvoiceDialog`, `MoneyRows`, invoice history, footer alignment, and existing button variants   |
| Market vendor membership and occurrence details    | The existing Booth fees panel, market-date display, and shared dashboard controls               |
| Financial agreement and card authorization dialogs | The existing owner consent, saved-card renewal, and confirmation patterns                       |

`AutomaticCollection` composes those controls because the existing invoice adjustment, refund, and card forms have different inputs and workflows. It adds no shared primitive. The occurrence screen can use the same service when individual or batch actions are added later.

## Admission, invoice, and reservation

`FinancialAgreementService.effectiveObligations` supplies the actual applicable fees, participation commitment, agreement, assignment, and historical invoice references. `BoothPaymentAuthorizationService.eligibility` checks the active arrangement, market and vendor membership, confirmed participation, accepted terms, owner, saved card, current account generation, timing, and per-date maximum. The payment command derives the market from the current workspace and requires `ManageOwnMarketBilling`. The preview and confirmation use the server’s price, fee policy, invoice revision, authority, and route.

The automatic allowance is keyed by market, vendor, occurrence, and the booth-and-rentals scope. The invoice collection journal also records membership and participation IDs, agreement ID/version/hash, authorization ID/version, manager, the frozen fee quote, account/generation, and the reviewed preview key. The provider step records the original idempotency key and observed intent. The allowance intentionally survives a new membership record for the same vendor and occurrence. A partial unique index covers active reservations and settled allowances. The ledger entry, invoice balance, and allowance consumption commit together. Refunds never clear the settled allowance.

The existing invoice service finds or issues the invoice under the market lock. With no issued invoice, it reuses the matching draft or creates one from the authorized assignment. An issued invoice has to match the applicable agreement and authorized lines. Previously paid offline principal and completed refunds are reconciled against the invoice ledger before quoting the remaining balance. Verified downward adjustments reduce the principal. Positive amendments, unrelated lines, competing reservations, unreconciled balances, unsupported currencies, and unresolved refunds block automatic collection. An invoice issued for a failed collection remains outstanding.

## Stripe execution and reconciliation

Confirmation commits the invoice, collection reservation, and immutable Stripe request before network I/O. The service verifies the saved-card binding outside the database transaction. It then checks the manager, vendor consent, invoice balance, and connected account again under the same market lock used by withdrawal and arrangement changes. A committed dispatch marker defines when the request becomes in flight. Changes before that marker block dispatch. Changes after it leave the original attempt to reconcile.

The pinned Stripe SDK creates and confirms a card-only off-session PaymentIntent on the market’s Express connected account. It freezes `allowed_payment_method_types: ['card']` on new automatic attempts, together with the saved connected-account Customer and PaymentMethod, the existing USD booth-invoice fees, and the operation’s idempotency key. Stripe receives the gross total. The existing invoice ledger receives only the principal. The current demo policy charges a 5% platform fee and the existing processing recovery amount with zero fee tax. [Stripe direct charges](https://docs.stripe.com/connect/direct-charges?platform=web&ui=elements) · [Stripe Endive payment-method changes](https://docs.stripe.com/changelog/endive/2026-09-30/removes-the-payment-method-types-parameter-from-payment-intents-and-setup-intents)

The existing verified Connect webhook and recovery worker reconcile the frozen attempt. A signed event can identify the intent to retrieve. For a dispatched attempt with no stored intent ID, the worker also looks up the operation key on the frozen connected account. The retrieved provider object must match the connected account, original operation, Customer, PaymentMethod, amount, fees, currency, and expected capture behavior. A successful settlement requires the charge and applicable application fee evidence. If the lookup returns no match, the worker may replay the original request with its original key only while the retry limit, 23-hour mutation replay window, and current authority permit it. An exhausted attempt stays reserved and can still settle through read-only identification of the original intent. [Stripe idempotent requests](https://docs.stripe.com/api/idempotent_requests)

A definitive card decline releases the reservation after verified cancellation of that intent. Authentication-required payments stay reserved and prompt the vendor to contact the market. Vendor checkout, offline receipts, and invoice changes are blocked while a conflicting reservation remains active. Existing invoice history identifies automatic card payments and shows their principal, gross amount, and online fee. Refunds use the original connected-account and Stripe payment references through the existing refund journal.

A definitive payment-method parameter rejection during Stripe intent creation records the Stripe request ID, code, HTTP status, and prior state in the append-only market operations audit. The audit and reservation release commit together. The invoice remains outstanding and the automatic allowance remains available. An error referencing a PaymentIntent retrieves that intent and follows its verified state. Charge references, unclassified errors, and conflicting local evidence leave the attempt in reconciliation. A legacy automatic request that may have dispatched remains eligible for read-only recovery and never sends a corrected body on its original key.

Successful settlement publishes one receipt fact per payment. The vendor inbox and essential email use the existing outbox and delivery system. Decline and authentication-required notices direct the vendor owner to the invoice. Built-in transactional notices use the existing essential email policy and do not consume campaign credits.

Existing optional invoice payment emails skip automatic collections that already have an essential receipt. Other invoice events, including refunds and reminders, keep their existing behavior.

## Collection window and gates

New `booth-financial-terms-v4` terms disclose that collection may occur after confirmed participation, including on or after market day. Accepted `v3` terms keep their occurrence-start cutoff and original consent text. A vendor owner can renew consent for a new accepted agreement using a still-valid saved card. Acceptance, card authorization, approval, assignment, and issuance do not initiate a Stripe payment.

`DEMO_MARKET_AUTOMATIC_COLLECTION=true` is required alongside the existing demo arrangement, Stripe TEST invoice, provider, and fee-policy gates. The real transport admits collection in the guarded local development environment. Automated tests require a disposable `vendure_test_*` database and explicitly injected Stripe transport. Migration `1801900000000-AutomaticInvoiceCollection.ts` extends the existing collection journal and leaves previous invoices, payments, and accepted snapshots intact.

## Local verification

The controlled Stripe SDK check verified connected-account Customer and PaymentMethod binding, off-session confirmation, application fee, and authentication-required provider evidence. Focused ESLint and formatting checks passed for the files checked.

The guarded financial agreements and collection suite passed 20 groups. Its collection scenarios cover stale previews, concurrent confirmations from both entry points, partial cash settlement, lost-response recovery with the original key, draft invoice issuance, decline, authentication-required, allowance protection after card replacement, and the rendered receipt and owner notice under the included email policy.

```powershell
# Backend project
npx.cmd --no-install ts-node --project test/market-operations/tsconfig.json test/market-operations/financial-agreements.ts
npm.cmd run test:stripe-connect:invoice-lifecycle

# Web project
npx.cmd --no-install vitest run tests/booth-payment-method.test.tsx tests/booth-fees-admin-phase-c.test.tsx tests/invoice-adjustments-refunds.test.tsx --reporter=dot
npm.cmd run build --workspace @market/admin
```

| Check                                                                                                            | Result                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused web tests for saved-card authorization, Booth fees, invoice changes/refunds, and collection confirmation | 23 passed across three files                                                                                                                      |
| Admin build                                                                                                      | Passed with the existing large-chunk warning                                                                                                      |
| Existing guarded invoice lifecycle suite with controlled Stripe                                                  | 15 groups passed, including adjustments and refunds                                                                                               |
| Backend build and typecheck                                                                                      | Dashboard built. Server/worker compilation stops on the existing nullable `r` diagnostics in `src/plugins/assistant/domains/applications.ts:120`. |
| Full web typecheck                                                                                               | Existing diagnostics in payment settings, loyalty, shared table navigation, storefront fixtures, and unrelated test mocks persist.                |
| Boerne demo database                                                                                             | Read-only verification confirmed market ID 2, channel 26, Automatic payments version 1, and an existing connected Stripe Express TEST account.    |

No browser walkthrough, persistent migration, external email, or Stripe charge was performed by this implementation run. The guarded disposable suites exercised the migration locally.

## Manual testing on Boerne Farmers Market

### Setup

Use the existing ignored backend `.env.demo-market-operations`. Keep Boerne’s Stripe TEST account and matching TEST keys, application/platform IDs, and webhook signing configuration. Set these Phase E.1 options there or in each API and worker terminal:

```dotenv
DEMO_MARKET_AUTOMATIC_PAYMENTS=true
DEMO_MARKET_AUTOMATIC_COLLECTION=true
DEMO_STRIPE_CONNECT_TEST=true
STRIPE_TEST_INVOICE_ENABLED=true
STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED=true
STRIPE_TEST_INVOICE_FEE_POLICY=booth-invoice-sandbox-5pct-v1
STRIPE_TEST_INVOICE_FEE_TAX_POLICY=EXPLICIT_NO_FEE_TAX_TEST
DEMO_EMAIL_CAPTURE=true
```

Keep `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_PUBLISHABLE_KEY`, `STRIPE_TEST_CLIENT_ID`, and `STRIPE_TEST_PLATFORM_ACCOUNT_ID` set to the existing sandbox values. Capture email locally in Mailpit on SMTP port `1025`. From the web project, apply the additive migration and start the existing local processes in separate terminals:

```powershell
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

Resolve any TypeScript startup errors before running the demo commands.

The read-only fixture check runs from the backend folder:

```powershell
npx.cmd --no-install ts-node --project scripts/market-operations-demo/tsconfig.json scripts/market-operations-demo/automatic-collection-inspect.ts
```

Use the existing sandbox listener at snapshot API version `2026-09-30.endive`. Configure its signing secret for both the platform and connected test webhook handlers and restart the API and worker after a secret change. [Existing local webhook setup](STRIPE_CHECKOUT_LOCAL_SETUP.md)

```powershell
stripe listen --all-snapshot --forward-to http://127.0.0.1:3000/payments/stripe/platform --forward-connect-to http://127.0.0.1:3000/payments/stripe/connected
```

### Accounts and scenarios

| Account                       | Local fixture password                    | Observed state                                                                                                                                                      |
| ----------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boerne.manager@example.test` | `local-identity-regression-only-password` | Boerne manager, channel 26                                                                                                                                          |
| `d1.cards@example.test`       | `Booth-Fees-Local-Only!2026`              | Pecan Hollow Pantry, vendor 94 and approved membership 123. The current fixture state and resume steps are recorded in the December 7 investigation below. |
| `d1.member@example.test`      | `Booth-Fees-Local-Only!2026`              | Sycamore Creek Farm, vendor 93 and historical membership 122, withdrawn. Use as an ineligible case.                                                                 |
| `d1.applicant@example.test`   | `Booth-Fees-Local-Only!2026`              | Bluebonnet Bakehouse, vendor 92, with a void agreement and no membership or current authorization.                                                                  |

For the populated December 7 fixture, follow the invoice 234 recovery steps below. The original end-to-end walkthrough starts with a vendor who still needs terms and a card.

1. **Manager.** On [`/market/vendors/memberships/123?channel=26`](http://localhost:4322/market/vendors/memberships/123?channel=26), propose continuing terms for Pecan Hollow with a $45 booth limit and no rentals if these terms are still needed. Use scheduled Boerne occurrences 166 (December 19), 167 (December 26), 168 (January 2), and 169 (January 9) after confirming the dates and layout in your demo. Use a placement whose actual fee is $45. Hill Country Kettle Corn’s existing draft invoices 231 and 232 are $45, but its older terms and missing payment authorization make them ineligible.
2. **Pecan Hollow owner.** Open the Pecan Hollow membership in `/vendor/markets`, accept the revised terms, and authorize `4242 4242 4242 4242`. Establish confirmed participation for the chosen dates using the existing participation workflow. Complete owner consent and any necessary card authentication in the UI. Use a future expiry and any three-digit CVC. [Stripe test cards](https://docs.stripe.com/testing)
3. **Manager.** Assign the qualifying booth for December 19. Open **Review collection** from membership Booth fees, with no previously issued invoice. For $45.00 principal, expect $3.98 online fee, $0.00 tax, $48.98 gross, and $2.25 Stripe application fee. Confirm once. After verified settlement, expect a paid $45.00 invoice, a single Stripe payment in existing history, an inbox receipt, and a Mailpit receipt email. Review the date again to verify the allowance is consumed.
4. **Manager.** Issue the December 26 invoice and record a $20.00 offline receipt. From Booth invoices, open it and review collection. Expect $25.00 remaining principal, $2.35 online fee, $0.00 tax, $27.35 gross, and a $1.25 Stripe application fee. Confirm once and verify the invoice settles after Stripe reconciliation. Repeat confirmation or reopen it to check duplicate protection.
5. **Pecan Hollow owner and manager.** For January 2 use `4000 0000 0000 0341`, which Stripe documents as attaching successfully and declining subsequent payments. For January 9 use `4000 0027 6000 3184`, which requires authentication even when set up for future use. Verify card setup succeeds before each off-session attempt. The decline leaves the invoice outstanding and shows a failed attempt. Authentication-required keeps the invoice outstanding and reserved. Check the vendor inbox and Mailpit for the appropriate attention notice. [Stripe decline cases](https://docs.stripe.com/testing#declined-payments) · [Stripe authentication cases](https://docs.stripe.com/testing#regulatory-cards)
6. **Manager.** Refund the successful December 19 automatic payment in the existing invoice refund action. For a full refund expect $48.98 returned, including the original online fee, with the $2.25 application-fee leg recorded against the original account. The original automatic allowance stays consumed even if the invoice balance reopens.

## December 7 Boerne investigation

A read-only session against `vendure_demo_market_ops` confirmed Boerne Farmers Market (market 2, channel 26, America/Chicago) and Pecan Hollow Pantry (D.1 demo) (active vendor 94, channel 160). Membership 123 is approved and verified, with no financial end date. Boerne uses Automatic payments arrangement version 1.

### Booth assignment

Pecan Hollow has no Boerne directory entry, verified link request, date approval, or current or historical assignment. The booth selector uses the market's directory, and the platform eligibility query starts from verified directory links. Confirming vendor attendance creates a participation record. The separate directory link supplies the assignment identity. A manager must then approve that linked business for the selected occurrence, which records the corresponding confirmed participation. Assignment still checks the active directory, confirmed approval, verified membership and participation, the selected layout, and booth availability. Saved-card authorization and automatic collection eligibility are independent of assignment. The assignment view already warns when the selected booth exceeds the accepted maximum and requires additional approval before billing.

### Agreement, pricing, and collection status

Agreement 19 (membership terms v4) became effective December 7 at 1:47 p.m. Central after the owner accepted and authorized the card. It covers continuing commitments, a Standard category 1 booth at a $40 base with $5 fixed flexibility, $45 maximum booth and market fees per occurrence, no rentals, and one card payment up to $48.98 per occurrence. The active version 1 authorization belongs to agreement 19, arrangement version 1, and Stripe TEST account generation 2. All five confirmed participations were committed between 1:53 and 2:02 p.m. Central that day. They resolve to agreement 19 through their commitment timestamps. The participation records carry a commitment timestamp and the agreement is resolved as of that commitment. Agreement 12 (v1) was superseded when v4 took effect. Agreement 17 (v2) was voided, and agreement 18 (v3), which included one $10 six-foot folding table, was superseded without acceptance. None governs these five commitments.

`effectiveObligations` returned an unpriced commitment for each occurrence, with no assignment, actual price, amount, or accepted invoice lines to evaluate. `BoothPaymentAuthorizationService.eligibility` previously grouped the null actual price and amount with prices and quantities outside the accepted limits. Phase E.1 passed the resulting `OBLIGATION_OUTSIDE_AUTHORIZATION` code directly to the Automatic payment setup table. The corrected service reports **Booth assignment required** for a missing placement. Unresolved pricing and zero fees also have their own blockers. The above-limit reason requires a booth price, aggregate fee, or rental quantity comparison that exceeds the accepted terms. A blocked preview has no collection key.

### Occurrence and obligation identities

The two December 26 rows come from distinct scheduled occurrences that start at the same local time. The 9 a.m. to 1 p.m. occurrence is a manual booth-pricing fixture. The 9 a.m. to 2 p.m. occurrence was generated by the weekly schedule and uses a different layout. The table now shows the occurrence ID beside each repeated date. The collection identity remains scoped to the market, vendor, occurrence, and booth/rental obligation. No invoices, rental allocations, or collection journal rows existed for Pecan Hollow at inspection. The keys below identify the commitments for duplicate protection if a collection is later recorded.

| Local market date and time | Occurrence | Participation | Agreement | Invoice | Obligation key |
| --- | ---: | ---: | ---: | --- | --- |
| December 19, 2026, 9 a.m. to 1 p.m. | 166 | 370 | 19 | None | `2:94:166:booth-rentals` |
| December 26, 2026, 9 a.m. to 1 p.m. | 167 | 372 | 19 | None | `2:94:167:booth-rentals` |
| December 26, 2026, 9 a.m. to 2 p.m. | 171 | 371 | 19 | None | `2:94:171:booth-rentals` |
| January 2, 2027, 9 a.m. to 1 p.m. | 168 | 373 | 19 | None | `2:94:168:booth-rentals` |
| January 9, 2027, 9 a.m. to 1 p.m. | 169 | 374 | 19 | None | `2:94:169:booth-rentals` |

### Focused verification

- Backend financial agreement integration suite, 20 checks passed. It exercised candidate eligibility, no-assignment and above-limit preview blockers, assignment above the limit, committed agreement versions, separate obligations for same-day occurrences, an eligible $45 obligation, and duplicate collection protections using a controlled Stripe transport.
- Backend verified relationships integration suite, 14 checks passed. It exercised directory-link requests, confirmation by the authorized vendor, and canonical participation checks for occurrence approval.
- Frontend invoice and collection suite, 7 tests passed. It verified the two same-day occurrence labels and each blocking reason in the existing membership payment setup table.
- TypeScript compilation of the changed backend service and integration entry point passed. The wider market-operations test project reported nullability errors in `scripts/market-operations-demo/storefront-shop-fixture.ts` and missing `scanner` declarations in `test/farmers-market/storefront-shop-fixture.ts`. The frontend invoice TypeScript project reported TS18048 in `packages/ui/src/table-navigation.ts:29`.

### Original December 19 setup

The directory link, placement, and initial confirmation were subsequently completed. The steps in this subsection record the setup that preceded invoice 234. Use the recovery steps below for the existing invoice.

1. Restart the local demo API and admin using `npm run demo:market-operations:serve` and `npm run demo:market-operations:admin` in separate terminals. Keep the existing Phase E.1 demo settings and Boerne Stripe TEST connection. Use the existing worker and storefront demo scripts if their processes need restarting. This correction requires no database migration.
2. In Boerne's Vendors workspace, choose **Add business**, create a directory entry through **External business** using Pecan Hollow Pantry's matching contact details, then open that entry and choose **Edit business**. In **Platform link**, select **Pecan Hollow Pantry (D.1 demo)**, enter the reason for linking the existing membership to booth operations, and save the link request.
3. In the Pecan Hollow owner workspace on channel 160, open the Markets link request or its inbox notification, verify Boerne's request, and choose **Confirm this business link**. The current participation and authorization already cover December 19, so skip new attendance confirmations and card setup if the recorded state still matches this investigation.
4. Open [Boerne Assignments for occurrence 166](http://localhost:4322/market/assignments?channel=26&occurrence=166). Plan 76 uses the Booth pricing demo stalls layout, version 84. S1 (space 736) is already occupied. S2 (space 737) is available at $40, and D1 and T1 cost $70 and $85. For the exact $45 test, open S2, choose **Edit booth**, set **Booth fee** to `45.00` USD, and choose **Save booth**. This edit applies to occurrence 166. For a $40 test, use S2's existing price and expect a lower collection amount.
5. Choose the linked Pecan Hollow business for S2, click **Approve business for this date** if prompted, and save the assignment with no rentals. Leave the invoice draft for the issue-on-confirmation path.
6. Open [membership 123 Booth fees](http://localhost:4322/market/vendors/memberships/123?channel=26#booth-fees), choose **Review collection** for December 19, and verify $45.00 market fees, $3.98 online fee, $0.00 tax, and $48.98 total. Use **Collect payment** once in the manual test. For the fixture's follow-up tests, use occurrence 167 for the manual December 26 setup and 169 for January 9. Occurrence 171 is the separate generated December 26 date.

## Invoice 234 reconciliation

Read-only inspection of `vendure_demo_market_ops` found invoice 234 on Boerne Farmers Market channel 26 for Pecan Hollow Pantry, membership 123 and occurrence 166. Its only line is Standard Booth S2, space 737, on assignment 245. The issued balance is **$40.00**, with **$43.57** frozen as the card amount, including **$3.57** in online fees and **$2.00** in Stripe application fees. The requested $45.00, $48.98, and $2.25 figures applied to the proposed $45.00 booth setup. The invoice is `OPEN`, has $0.00 paid and no provider reference, and has no payment ledger entries.

| Record | December 7 state before audited resolution |
| --- | --- |
| Collection 13 | `REVIEW`, with `INVOICE_PAYMENT_REVIEW_REQUIRED`. Its reservation remains active for `2:94:166:booth-rentals`. The allowance is unconsumed. |
| Intent step 33 | The dispatch marker committed at 2:23:10.864 p.m. Central. The original key remains stored in the step and frozen request. The journal recorded 12 transport attempts and then entered `MANUAL` at 2:35:09 p.m. Central. It holds no intent ID, provider observation, or provider error detail. |
| Recovery worker | Thirteen scheduled recovery jobs completed between 2:24 and 2:36 p.m. The intent step was initially `UNKNOWN` after ten calls and moved to `MANUAL` after exhausting the retry limit. No webhook receipt was recorded for this operation. |
| Stripe TEST | A connected-account search by the original operation key and a list of PaymentIntents for the original saved customer after dispatch both returned zero matches. The key belonged to the configured TEST platform and the frozen merchant account accepted read access. No matching provider payment was available to retrieve or settle. |

### Stripe rejection and the websocket interruption

`marketOperationsCommand` admits `COLLECT_BOOTH_PAYMENT` through the existing `BusinessApiBoundary` exemption, following Phase D.1's split between committed database work and provider I/O. The reservation transaction requires live market access and `ManageOwnMarketBilling`. Dispatch reconstructs the original manager's admin and channel context from the journal. It verifies Stripe account readiness and the saved-card binding outside the transactions, then rechecks the market, billing permission, invoice, consent, and connected-account authority under the market lock. Invoice 234 passed these checks and reached Stripe.

Stripe TEST Workbench identifies the original request `req_5TA8MDmt6unAR0` and the cached replay `req_P4nkrxcjDlJsB9` at 2:24:09 p.m. Central. The `POST /v1/payment_intents` request used SDK `23.0.0`, API `2026-09-30.endive`, 4,357 cents gross and a 200-cent application fee. The Workbench idempotency key matched the original key in step 33 and its frozen request. Stripe returned HTTP 400 `invalid_request_error` because this API version removed writable `payment_method_types`. The documented code is `payment_method_types_no_longer_supported`. This Stripe response establishes the collection failure behind the reported terminal error. [Stripe Endive changelog](https://docs.stripe.com/changelog/endive/2026-09-30/removes-the-payment-method-types-parameter-from-payment-intents-and-setup-intents)

The Stripe CLI websocket error affected event forwarding. The worker kept running and replayed the invalid request on its original key. A fresh connected-account lookup returned zero matching PaymentIntents by operation key, and the saved customer's PaymentIntent and charge lists were empty for the dispatch window. There was no payment for a webhook to reconcile.

### Verified resolution

The audited rejection path closed collection 13 as `CANCELED` with `AUTOMATIC_PROVIDER_REQUEST_REJECTED` and released the reservation. Audit entry 1895 (`STRIPE_AUTOMATIC_INVOICE_REQUEST_REJECTED`) records both Workbench request IDs, the provider code, and the original review state. Step 33 retains its original frozen request, key, marker, and 12 recorded attempts. Its terminal `MANUAL` state and the inactive collection prevent another create with that key. Invoice 234 remains open at revision 2 with $40.00 due, $0.00 paid, and no payment ledger entries. The `2:94:166:booth-rentals` allowance remains available for a new manager-confirmed attempt. Stripe operations during resolution were read-only.

### Corrections and focused verification

- The serialized off-session request uses `allowed_payment_method_types[0]=card` on the pinned API and omits the obsolete write field. The related vendor and guest invoice creation paths already use supported request parameters. Read-only checks of `payment_method_types` still verify the provider's returned card restriction.
- An allowlisted HTTP 400 parameter rejection from the PaymentIntent create endpoint enters the audited failure path only when it carries no PaymentIntent or charge and the journal has no conflicting payment evidence. The rejection and release commit together. An HTTP 400 with a PaymentIntent still retrieves it for reconciliation. Other 400 responses retain the conservative unknown-outcome behavior.
- A verified failure before dispatch now releases the reservation through the existing cancellation path with the relevant authorization, account, or card reason. The issued invoice stays outstanding. If the final transaction's commit acknowledgement is in doubt, the service rereads the durable marker before releasing anything.
- An already-dispatched operation with no observed intent can be found by the worker without a webhook, even after replay is exhausted. The original request and idempotency key stay frozen. A matching intent is retrieved in the original connected account and checked against the original operation and payment evidence before settlement. An unsuccessful lookup preserves the reservation. A settlement records one payment and one receipt. A verified decline follows the existing safe release path, and an authentication-required intent stays reserved for the vendor.
- Structured logs distinguish dispatch rejection, provider execution or retrieval, and recovery lookup failure. Logs include fixed stages and permitted request metadata, without publishing request bodies or payment credentials.

The financial-agreements integration suite passed all 20 groups on a guarded disposable database. It verified that a dedicated parameter rejection records one audit, releases the reservation, preserves the balance and allowance, and never replays. Fresh manager confirmation uses new collection and intent keys on the same obligation. It also verified live manager authorization, out-of-transaction dispatch, pre-dispatch release, same-key replay during a genuinely uncertain outcome, recovery by retrieval after replay is exhausted, exactly one ledger entry and receipt, verified decline, and vendor authentication.

The controlled Stripe SDK check asserted the exact serialized card-only field and pinned API header, simulated Endive's rejection of obsolete writes, and exercised a definitive parameter error, an error with an existing PaymentIntent, and an unclassified HTTP 400. It also verified the connected-account GET lookup and ambiguous-match rejection. All 7 focused web invoice tests passed. The dashboard, server, and worker build passed with diagnostics enabled. The passing integration runs dropped their disposable databases. An earlier recovery run retained `vendure_test_operations_1796676000909_e99890` after its test mock omitted the refund inventories required for a repeated audit.

### Safely resume invoice 234

1. Stop the old demo API and worker. Use the same vendor, membership, booth, saved card, and invoice. No database migration is needed.
2. In **each** PowerShell terminal that will run the API or worker, stop using the temporary suspension and clear any previous TypeScript overrides. Keep the existing Stripe TEST configuration.

   ```powershell
   $env:STRIPE_COLLECTION_SUSPENDED = 'false'
   $env:STRIPE_RECOVERY_ENABLED = 'true'
   Remove-Item Env:TS_NODE_IGNORE_DIAGNOSTICS, Env:TS_NODE_TRANSPILE_ONLY, Env:TS_NODE_LOG_ERROR -ErrorAction SilentlyContinue
   ```

3. From the web project, start each demo process in its own terminal.

   ```powershell
   # API terminal
   npm.cmd run demo:market-operations:serve

   # Worker terminal
   npm.cmd run demo:market-operations:worker

   # Admin terminal, if needed
   npm.cmd run demo:market-operations:admin
   ```

4. As the Boerne manager, refresh [membership 123 Booth fees](http://localhost:4322/market/vendors/memberships/123?channel=26#booth-fees) and open **Review collection** for December 19, occurrence 166. Confirm the preview identifies invoice 234 and shows $40.00 principal, $3.57 online fee, $0.00 tax, and $43.57 total. The Stripe application fee is $2.00.
5. Choose **Collect payment** once. The new request has a new idempotency key for the same obligation. If the new attempt shows processing or needs reconciliation, let the worker reconcile it. After success, verify invoice 234 is paid, its history contains one $40.00 Stripe payment, and the preview reports the allowance has been used.

## Remaining qualification and Phase E.2

- The December 19 link and placement are complete. A successful integrated Stripe TEST settlement, receipts in Mailpit, and the connected-account refund still need manual qualification.
- Authentication recovery currently requires support from the market. Ordinary checkout remains blocked while the original intent might still succeed. Phase H can add an authenticated continuation for that same intent.
- Phase E.2 needs occurrence selection, per-vendor authorization and preview review, and reporting of individual results. It can reuse the same single-obligation command and ledger protections.
