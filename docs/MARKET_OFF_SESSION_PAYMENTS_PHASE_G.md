# Phase G additional charge approvals

Managers at Automatic payments markets can request a one-time charge approval or start the existing financial agreement amendment from an expense context. The request actions appear beside the saved booth and its rental allocation, in membership Booth fees, on booth invoices, and from occurrence collection rows. A manager can save a valid placement before the business owner responds. Manual-invoicing markets keep their existing workflow.

## What the manager and owner review

The server prices each request from a verified membership, confirmed participation, saved placement and applicable agreement. The review shows the accepted booth maximum and rental quantities, proposed itemized expenses, prior receipts, outstanding principal, online fees, tax and card total. Custom fees require an explicit description, positive amount and reason. Managers review the server price before sending. Changing the request creates another record with a link to its predecessor.

The owner's inbox and transactional email link to the membership. The request can also be reviewed on the applicable vendor market date. Approval and decline require business ownership and recent sign-in. Approval records the consent disclosure, actor, reviewed terms, exact saved-card authorization and its version. It creates no payment, reservation or Stripe request. A decline records a decision and alerts the market. Participation, placement and recurring terms are managed through their respective workflows. Payment and approval statuses are displayed independently.

## Permanent changes

The expense actions open the existing agreement proposal dialog. It prefills the assigned booth price and affected rental quantities. The manager can revise the future fee and quantities. The contextual amendment carries forward the base agreement's unchanged rental rates, flexibility, payment and cancellation terms. The vendor sees the future terms through the existing versioned agreement and authorization process. Future-only proposals apply to new applicable commitments after activation.

When a revised unpaid obligation or a supplemental rental is included, the manager chooses the current-and-future option, reviews the separate current charge and sends both scopes together. The owner confirms the current amount and the future agreement in one dialog. Each scope has its own stored evidence. Both decisions commit in the same transaction, and a separate future-agreement card renewal or setup is still required before future authority activates. Renewal on the original card can carry the already accepted current exception through this particular amendment. An unrelated renewal, replacement card or withdrawal ends that authority. Existing committed dates and historical invoices keep their original agreement links.

## Invoice and collection behavior

- The ordinary booth-and-rentals key remains stable across the original bill and any approved revision. Collection reprices its existing draft or adds an immutable ledger adjustment to an issued invoice. Prior offline receipts reduce the eligible principal.
- Supplemental rentals compare allocated quantities against the issued paid booth invoice. A custom fee uses its normalized description as its occurrence-specific expense identity. A distinct supplemental expense has its own invoice and automatic reservation key. Existing paid invoices retain their lines, payment records and consumed allowances.
- The underlying placement, quantity, rate, applicable terms and market-date evidence are rechecked for approval and before dispatch. A changed saved assignment invalidates the affected outstanding request. The complete card amount cannot exceed the amount reviewed. An existing live or consumed reservation still blocks duplicate collection.
- Individual, bulk and scheduled collection use the existing financial obligations, card eligibility, invoice journal, test-only Stripe transport, settlement, recovery, receipts and refunds. Bulk review counts actual card payments, including multiple payments for the same vendor on one date. A run selects eligible approvals when it starts. Later approvals remain available for a manager. Stripe's Endive request still uses `allowed_payment_method_types: ['card']`.

The implementation builds on the pricing and snapshots from [Phase C](MARKET_OFF_SESSION_PAYMENTS_PHASE_C.md), owner and card evidence from [Phase D.1](MARKET_OFF_SESSION_PAYMENTS_PHASE_D1.md), invoice and settlement path from [Phase E.1](MARKET_OFF_SESSION_PAYMENTS_PHASE_E1.md), batch coordination from [Phase E.2](MARKET_OFF_SESSION_PAYMENTS_PHASE_E2.md), and scheduling from [Phase F](MARKET_OFF_SESSION_PAYMENTS_PHASE_F.md).

## UI and migration

`AdditionalCharges.tsx` composes the shared Dialog, Farmstand controls, table, Badge, Alert and existing invoice `MoneyRows`. The same request composition is used at each manager entry point because the existing InvoiceDialog handles issued invoices and the existing proposal dialog handles recurring terms. The contextual permanent action reuses that proposal dialog. The code comparison included the Vendor Orders controls and tables, Vendor Markets and booth fees, Documents and Settings panel conventions, manager Assignments and Rentals, and the invoice and collection dialogs. The existing money-row styles center the labels and values. Manual UI verification is part of the walkthrough below.

`1802300000000-MarketAdditionalCharges.ts` adds the immutable request record, one active request per market/vendor/date/expense, and a supplemental invoice reference. It keeps the existing one-ordinary-invoice-per-assignment constraint and existing payment journals. `1802400000000-ProtectAdditionalChargeInvoiceEvidence.ts` adds the saved-card authorization foreign key and keeps the supplemental invoice link immutable. Both migrations were applied through `demo:market-operations:migrate` to `vendure_demo_market_ops`.

## Automated verification

| Check                                                 | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend financial agreements and automatic collection | 26 groups passed on a guarded disposable database with controlled Stripe responses. Phase G coverage includes concurrent send and acceptance, cross-market and cross-vendor checks, owner-only decisions, stale rental invalidation, a revised issued invoice after cash, multiple supplemental payments, a post-payment rental with recurring terms, atomic approval of current and future terms, same-card renewal, new commitments, and approvals around scheduled run start. |
| Existing invoice lifecycle                            | 15 groups passed on a disposable database, including reservation races, ledger adjustments, refunds and recovery.                                                                                                                                                                                                                                                                                                                                                                |
| Frontend                                              | 47 tests passed across charge approvals, agreement and payment-method dialogs, invoice actions, and bulk and scheduled collection. Scoped ESLint and formatting were checked.                                                                                                                                                                                                                                                                                                    |
| Builds                                                | Vendure dashboard, server and worker builds passed. The web admin build passed.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Broader web TypeScript                                | Existing diagnostics remain in payment settings, loyalty, shared table navigation and older test fixtures.                                                                                                                                                                                                                                                                                                                                                                       |

No Stripe charge or browser automation ran during verification. The Phase G TEST walkthrough remains the manual qualification step. Repeated runs of the guarded fixture command returned the same assignments. The latest verification confirmed all four card quotes below and checked that Boerne scheduling remained off.

## Boerne manual walkthrough

Use market 2, channel 26, and the existing Stripe Express TEST connection. The guarded fixture command ran with Stripe collection suspended and turned off Boerne's default scheduled collection before changing placements. It created Sycamore assignments 253 and 254, added Cypress's two-table allocation and quoted both expenses. The eligible above-limit fixture uses a $70.00 booth on the existing layout. Requests and new invoice IDs are created during the walkthrough. Restart any local processes you already have running with the settings below for manual testing.

The fixture command can recheck preparation before manual actions. Run it from the web root in a separate terminal.

```powershell
$env:DEMO_MARKET_AUTOMATIC_PAYMENTS = 'true'
$env:DEMO_MARKET_AUTOMATIC_COLLECTION = 'true'
$env:DEMO_MARKET_PAYMENT_AUTOMATION = 'true'
$env:STRIPE_COLLECTION_SUSPENDED = 'true'
npm.cmd run demo:market-operations:phase-g-fixtures
```

| Role                       | Login                              | Local demo password                       |
| -------------------------- | ---------------------------------- | ----------------------------------------- |
| Boerne manager             | `boerne.manager@example.test`      | `local-identity-regression-only-password` |
| Sycamore Creek Farm owner  | `d1.member@example.test`           | `Booth-Fees-Local-Only!2026`              |
| Cypress Hollow Honey owner | `booth-fees.fresh@example.test`    | `Booth-Fees-Local-Only!2026`              |
| Guadalupe Greens owner     | `booth-fees.accepted@example.test` | `Booth-Fees-Local-Only!2026`              |

Keep the existing TEST credential, connected-account and webhook settings in the ignored backend demo environment. These are the relevant non-secret flags for the integrated manual run.

```dotenv
DEMO_MARKET_AUTOMATIC_PAYMENTS=true
DEMO_MARKET_AUTOMATIC_COLLECTION=true
DEMO_MARKET_PAYMENT_AUTOMATION=false
DEMO_STRIPE_CONNECT_TEST=true
STRIPE_TEST_INVOICE_ENABLED=true
STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED=true
STRIPE_TEST_INVOICE_FEE_POLICY=booth-invoice-sandbox-5pct-v1
STRIPE_TEST_INVOICE_FEE_TAX_POLICY=EXPLICIT_NO_FEE_TAX_TEST
STRIPE_COLLECTION_SUSPENDED=false
STRIPE_RECOVERY_ENABLED=true
DEMO_EMAIL_CAPTURE=true
```

Run these commands from the web root, with a separate terminal for each long-running process. Mailpit is available at [localhost:8025](http://localhost:8025) when local capture is running.

```powershell
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

If the market's connected account needs a fresh observation, open the Stripe section of [Boerne payment settings](http://localhost:4322/market/settings/payments?channel=26) and select **Refresh**. Check that the current TEST account is ready before the owners review or accept requests. Existing authorized TEST cards can be reused.

| Scenario                                          | Principal | Online payment fee |   Tax | Card total |
| ------------------------------------------------- | --------: | -----------------: | ----: | ---------: |
| A, Sycamore D1 at occurrence 166                  |    $70.00 |              $6.01 | $0.00 |     $76.01 |
| B, Cypress two-table supplement at occurrence 171 |    $20.00 |              $1.94 | $0.00 |     $21.94 |
| C, Guadalupe cleaning fee quote                   |    $15.00 |              $1.53 | $0.00 |     $16.53 |
| D, Sycamore January 2 current scope if included   |    $70.00 |              $6.01 | $0.00 |     $76.01 |

### Manager sends the requests

- **A, revised unpaid booth.** On occurrence 166, use Sycamore membership 122 and booth D1, space 738 and assignment 253. Agreement 23 v4 has a $45.00 maximum and a matching saved TEST card ending in 4242. D1 is $70.00 on the existing layout. Review the collection block, then request one-time approval for the revised booth. [December 19 assignments](http://localhost:4322/market/assignments?channel=26&occurrence=166)
- **B, post-payment rental.** On occurrence 171 use Cypress, membership 118, booth A03, assignment 250 and paid invoice 239. Two six-foot folding tables at $10.00 each belong to rental option 6. Choose Additional rental after payment. Agreement 21 v1 still matches the saved TEST card ending in 4242. The $45.00 original invoice remains paid. [December 26 assignments](http://localhost:4322/market/assignments?channel=26&occurrence=171) · [Original invoice](http://localhost:4322/market/finances/invoices?occurrence=171&invoice=239&channel=26)
- **C, decline.** On the same December 26 date, use Guadalupe, membership 116, booth A02, assignment 249 and paid invoice 238. Request the $15.00 custom fee “Additional cleaning service” with reason “Extra cleanup requested for this market date.” Verify the pending charge is shown and disabled in collection. [Guadalupe membership](http://localhost:4322/market/vendors/memberships/116?channel=26#booth-fees)
- **D, amendment.** From Sycamore's January 2 D1 placement, assignment 254, open Request permanent change and verify the proposed booth fee is $70.00. Review Future applicable occurrences only, then choose Current occurrence and future applicable occurrences if qualifying both scopes. Use “Vendor requested a larger booth for this market date” for the reason and review the January 2 charge before sending. Finish A before activating new future terms. [January 2 assignments](http://localhost:4322/market/assignments?channel=26&occurrence=168)

### Owners respond

- **Sycamore.** Review and approve A. For D, review the January 2 amount and the future recurring terms together if both were requested. Accepting D leaves future terms awaiting the existing saved-card authorization step. After testing A’s collection, use Payment method to renew for D. [Sycamore Booth fees](http://localhost:4322/vendor/markets/122?channel=159#booth-fees)
- **Cypress.** Review and approve the two-table charge. [Cypress Booth fees](http://localhost:4322/vendor/markets/118?channel=149#booth-fees)
- **Guadalupe.** Decline the cleaning charge. [Guadalupe Booth fees](http://localhost:4322/vendor/markets/116?channel=150#booth-fees)

### Manager verifies collection and history

- **A.** Individually review and collect on the membership or the occurrence. A single ordinary invoice settles with $70.00 principal. Review the invoice ID generated by the collection result and verify the same occurrence has no second ordinary invoice to collect. [Sycamore membership](http://localhost:4322/market/vendors/memberships/122?channel=26#booth-fees)
- **B and E.** From the December 26 occurrence, review the Cypress rental by itself in Collect payments. The review counts one card transaction. Collect and check the generated supplemental invoice ID, its own $20.00 principal and its Collected status. Invoice 239 still has the same original settlement. Neither payment becomes eligible again. [December 26 occurrence](http://localhost:4322/market/occurrences/171?channel=26)
- **C.** Verify the manager history shows Declined and the outstanding authorization excludes the cleaning charge. Guadalupe’s membership, attendance and assignment remain intact.
- **D.** Verify the new agreement takes effect after renewal and new vendor commitments are priced from its terms. Previously committed dates keep their earlier agreement. The separately authorized January 2 exception is available if both scopes were accepted. Inspect this result without re-running any Phase F schedule.

Pecan Hollow invoice 236 retains its authentication reservation. Sycamore invoice 240 remains tied to the earlier agreement 22 and is excluded from the fixture. No fixture action touches Manna Roots.

## Limits

Custom fees use the one-time route. A normalized custom description is reserved per vendor and occurrence. Managers must distinguish custom expenses by what was supplied. Multiple different descriptions and distinct rental options can be approved independently. A settled supplemental rental option cannot be requested again for the same date. If an issued supplemental invoice has never received payment and needs renewed approval on a replacement card, cancel the obsolete invoice before revising its request. Payment retries, vendor authentication continuation, recurring custom fees and production automatic collection are outside Phase G.
