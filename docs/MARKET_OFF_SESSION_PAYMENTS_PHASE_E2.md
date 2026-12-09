# Phase E.2 bulk automatic payment collection

## Occurrence collection

Market managers with billing permission can open **Collect payments** in the occurrence's Quick actions. The server exposes collection for Automatic payments markets with the existing test gates enabled. The occurrence's ID defines the scope, and the dialog shows its local date and time. Separate sessions on the same date remain separate.

The checklist shows confirmed or planned participants and assigned businesses, with their booth, available booth and rental line prices, invoice, eligible balance, saved-card authorization, and blocking reason. Only an eligible row can be selected. **Select all eligible vendors in this occurrence** covers the complete list. Clear selection and individual checkboxes let a manager narrow the list. A batch accepts up to **25 payments**. On a larger occurrence, the manager can select all, then deselect vendors until the review fits the limit.

**Review payments** reads each selected obligation through the Phase E.1 preview and totals the independent quotes in integer minor units. Each row shows prior payments, remaining market fees, online fee, tax, and the complete card amount. The combined card amount is the gross amount vendors will pay. A preview has no invoice, reservation, or PaymentIntent side effects. Confirmation rechecks the complete selection and reviewed evidence. If anything material changed before confirmation, the manager returns to the current checklist and reviews again.

The occurrence action and dashboard shell follow the existing occurrence and Booth assignments screens. Vendor Orders and Vendor Markets supplied the table, panel, and button references. Vendor Documents and Vendor Settings supplied the shared dialog fields, alerts, and loading states. The manager's Booth invoices bulk-issue checklist supplied the select-all and indeterminate checkbox pattern. The collection dialog uses the shared `Dialog` and existing `InvoiceDialog` stage and footer classes, `MoneyRows`, `FarmstandTable`, `FarmstandPanel`, `FarmstandButton`, and the Phase E.1 blocking messages. `OccurrencePaymentCollection` composes these controls because `InvoiceDialog` displays and acts on a single persisted invoice. The batch review can include multiple obligations whose invoices have yet to issue. Code-level comparison covered the shared table spacing, button geometry, modal motion, status tones, existing invoice routing, and `MoneyRows` label/value alignment. [Component usage guide](../COMPONENT_USAGE_GUIDE.md) · [Approved UI registry](../UI_COMPONENTS.md)

## Worker, safeguards, and recovery

The confirmation command writes a batch and its explicitly selected items. It binds the manager, channel, occurrence, durable market/vendor/occurrence obligation keys, and individual preview fingerprints. Repeating the same review token returns the existing batch. A fresh review gets a fresh token so eligible vendors can be reviewed again after a pre-dispatch suspension or other change.

The existing once-a-minute Stripe recovery job picks up at most 25 queued items per sweep and processes them sequentially. Each item uses a short database transaction and the existing market and obligation admission controls. It commits the ordinary invoice reservation and the batch item's journal pointer together. Provider I/O happens after that commit. The migration `1802000000000-AutomaticCollectionBatch.ts` adds only the two coordination tables and their indexes and guards. The invoice journal, payment record, provider step, and receipt remain the financial records. The database checks the journal pointer against the reviewed quote, obligation, occurrence, manager, channel, and membership.

The worker uses `FinancialAgreementService.effectiveObligations`, `BoothPaymentAuthorizationService.eligibility`, and the existing invoice validation and issuance path. It checks the initiating manager's current permissions and revalidates the current invoice, actual booth and rentals, agreement, owner and saved-card authorization versions, collection window, connected account and generation, quoted fees, existing payments and refunds, and competing reservations. The individual dispatch boundary performs the final authority check. If an item has already become ineligible, it stops independently. Individual, overlapping batch, and invoice entry points still compete for the same durable obligation reservation. Settlement consumes the allowance even after a refund.

The same invoice service builds one off-session connected-account PaymentIntent per vendor, with the original Stripe idempotency key, frozen parameters, and `allowed_payment_method_types: ['card']`. A restart resumes queued items or lets the existing recovery code pick up their prepared journal entries. Definitive declines release the reservation as before and do not retry automatically. Authentication-required items remain reserved. Uncertain requests retain their original provider identity and follow the existing webhook and verified retrieval/replay rules. A lost response or failed worker job does not create a new Stripe operation for a linked item. [Phase E.1 invoice collection](MARKET_OFF_SESSION_PAYMENTS_PHASE_E1.md) · [Phase D.1 authorization](MARKET_OFF_SESSION_PAYMENTS_PHASE_D1.md)

The results dialog shows queued, settled, declined, authentication-required, processing, reconciliation, and changed-eligibility items separately, with links to individual invoices. Settled totals come from the invoice collection's durable settlement marker. Unresolved and failed attempts are excluded from those totals. The occurrence's **Recent collections** menu reopens the latest 20 batches after refresh or closing the dialog. Individual invoice and payment history remain available in Booth invoices. A later refund appears in invoice history. The batch totals describe what originally settled.

Existing vendor receipts and failure notices continue through the transactional outbox, with their individual recipient and existing delivery deduplication. Vendor payment emails use essential delivery. Manual invoicing continues through its existing actions. Production automatic collection stays disabled.

## Verification

| Check                                                                                                                                                                                        | Result                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused React tests for selection and select-all, gated occurrence action, changed preview, duplicate submit, restored results, invoice routing, and existing invoice and saved-card screens | 36 passed in five files                                                                                                                                          |
| Admin bundle                                                                                                                                                                                 | Built locally, with the existing large-chunk warning                                                                                                             |
| Scoped ESLint                                                                                                                                                                                | Passed                                                                                                                                                           |
| Guarded PostgreSQL financial agreements and bulk collection with controlled Stripe                                                                                                           | 21 groups passed, including mixed outcomes, concurrent submission, overlapping batches and individual payments, withdrawal, restart, and provider reconciliation |
| Boerne fixture inspection                                                                                                                                                                    | Read-only verification of the existing market, connected TEST account, membership, directory links, reservations, and booth openings                             |

The guarded invoice lifecycle suite passed all 15 groups, including refunds, invoice adjustments, and competing reservations. The Vendure dashboard, server, and worker built with `APP_ENV=dev` and `NODE_ENV=development`. The additive migration was applied to `vendure_demo_market_ops` and verified by the guarded runner. The full web TypeScript check reports existing diagnostics in payment settings, loyalty, shared table navigation, and unrelated test fixtures. Normal TypeScript diagnostics were enabled. No browser preview, screenshot, actual Stripe payment, Mailpit delivery check, or full regression suite was run.

```powershell
# Backend repository
npx.cmd --no-install ts-node --project test/market-operations/tsconfig.json test/market-operations/financial-agreements.ts
npm.cmd run test:stripe-connect:invoice-lifecycle

# Web repository
npx.cmd --no-install vitest run tests/occurrence-payment-collection.test.tsx tests/booth-invoice-bulk.test.tsx tests/invoice-adjustments-refunds.test.tsx tests/booth-fees-admin-phase-c.test.tsx tests/booth-payment-method.test.tsx
npm.cmd run build --workspace @market/admin
```

## Boerne manual walkthrough

Use only Boerne Farmers Market, channel `26`, and its existing Express TEST connection in `vendure_demo_market_ops`. The primary fixture is [occurrence 171, December 26 at 9:00 a.m. CST](http://localhost:4322/market/occurrences/171?channel=26). It uses plan 80. Pecan Hollow was placed in $45.00 booth A01 through the normal manager workflow, creating assignment 248 and draft invoice 237 for $45.00. Booths A02 through A04 remain open. The scoped Guadalupe and Cypress terms were proposed through their verified memberships as offers 20 and 21. [Occurrence 167](http://localhost:4322/market/occurrences/167?channel=26) starts at the same time and has its own previously collected Pecan Hollow invoice 235. [Occurrence 168](http://localhost:4322/market/occurrences/168?channel=26) has Pecan Hollow invoice 236 with an active authentication reservation. Use these as read-only comparisons. Pecan Hollow invoice 234 also retains its earlier collection history.

### Local startup

Use the ignored backend `.env.demo-market-operations` with the existing Stripe TEST keys, platform/application IDs and webhook settings. Enable the existing demo gates:

```dotenv
DEMO_MARKET_AUTOMATIC_PAYMENTS=true
DEMO_MARKET_AUTOMATIC_COLLECTION=true
DEMO_STRIPE_CONNECT_TEST=true
STRIPE_TEST_INVOICE_ENABLED=true
STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED=true
STRIPE_TEST_INVOICE_FEE_POLICY=booth-invoice-sandbox-5pct-v1
STRIPE_TEST_INVOICE_FEE_TAX_POLICY=EXPLICIT_NO_FEE_TAX_TEST
STRIPE_COLLECTION_SUSPENDED=false
STRIPE_RECOVERY_ENABLED=true
DEMO_EMAIL_CAPTURE=true
```

From the web project, use the guarded demo commands. Start each process in its own terminal.

```powershell
npm.cmd run demo:market-operations:migrate
npm.cmd run demo:market-operations:serve
npm.cmd run demo:market-operations:worker
npm.cmd run demo:market-operations:admin
npm.cmd run demo:market-operations:storefront
```

Use the existing Endive TEST listener and Mailpit SMTP on port `1025`. Open Mailpit at [localhost:8025](http://localhost:8025). The existing demo worker drains the ordinary invoice receipts and attention notices. [Local Stripe listener configuration](STRIPE_CHECKOUT_LOCAL_SETUP.md)

### Manager and owner setup

Only owner-performed acceptance and card authorization can make the fixture payable. Pecan Hollow currently has an authorized TEST card ending 3184, which is the authentication-required fixture. Cypress Hollow and Guadalupe already have verified memberships and directory links. Sycamore has a withdrawn membership and no verified directory link. Bluebonnet has no membership or current authorization and is not needed for this fixture. The following booth allocations are the manual target:

| Vendor and local sign-in                                                                                                                   | Placement and intended result                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pecan Hollow Pantry · `d1.cards@example.test` · [Membership 123](http://localhost:4322/vendor/markets/123?channel=160#booth-fees)          | A01, existing draft 237. For the decline case, the owner authorizes the TEST card `4000 0000 0000 0341`, which can be saved and declines off-session. Invoice 236 keeps its original authentication reservation.       |
| Guadalupe Greens · `booth-fees.accepted@example.test` · [Membership 116](http://localhost:4322/vendor/markets/116?channel=150#booth-fees)  | A02. Owner accepts offer 20 covering occurrence 171 and authorizes a success card ending 4242.                                                                                                                         |
| Cypress Hollow Honey · `booth-fees.fresh@example.test` · [Membership 118](http://localhost:4322/vendor/markets/118?channel=149#booth-fees) | A03. Owner accepts offer 21 covering occurrence 171 and authorizes a success card ending 4242.                                                                                                                         |
| Sycamore Creek Farm · `d1.member@example.test` · [Vendor Markets](http://localhost:4322/vendor/markets?channel=159)                        | A04. Restore membership through the normal owner request and manager approval, verify the directory link, and have the owner accept current terms and authorize a success card. Leave this eligible vendor unselected. |
| Hill Country Kettle Corn · [Manager membership 117](http://localhost:4322/market/vendors/memberships/117?channel=26#booth-fees)            | A20, existing draft invoice 232 for $45.00. The older terms and missing card make it an ineligible example.                                                                                                            |

The four vendor accounts use `Booth-Fees-Local-Only!2026`. The manager signs in as `boerne.manager@example.test` with `local-identity-regression-only-password`. Leave Manna Roots and unrelated vendors alone.

1. **Manager.** In [Boerne Vendors](http://localhost:4322/market/vendors?channel=26), check verified membership and directory links for the vendors above. When needed, approve a vendor's requested membership and send the ordinary directory link request. Offers 20 and 21 are already proposed. For Sycamore, use the restored membership's Booth fees section and propose Standard terms covering occurrence 171, with the existing $45 limit and no rentals.
2. **Owners.** From Vendor Markets, request Boerne membership where required, approve the directory link, and accept only the proposed booth terms. Authorize the appropriate Stripe TEST card on the Booth fees panel. A success card can use `4242 4242 4242 4242`, a future expiry, and a TEST CVC. Confirm participation for **occurrence 171**. If the date is already confirmed against historical terms, confirm it under the current offer through the supported participation flow before assigning. Leave any previous invoice journal and reservation in place.
3. **Manager.** On [Assignments, occurrence 171](http://localhost:4322/market/assignments?channel=26&occurrence=171), leave Pecan Hollow in A01 and approve and place the other three verified businesses in A02 through A04 with no rentals. Open the occurrence's **Collect payments** action. Verify the ineligible row is visible and disabled. Try select-all and clear, then select Pecan Hollow, Guadalupe, and Cypress Hollow only. Review and confirm once.
4. **Manager.** With $45.00 per vendor and no previous payments, the review should show $3.98 online fee, $0.00 tax, and $48.98 to each card. Expected review totals are **$135.00 market fees**, **$11.94 online fees**, and **$146.94 on cards**. After two successes and one decline, expect **$90.00 settled market fees** and **$97.96 settled card payments**. Pecan Hollow's new invoice stays outstanding, and Sycamore has no automatic payment. Close and reopen the batch via Recent collections. Verify each invoice's history and that the successful rows cannot be selected or charged again.
5. **Owners.** Check the successful owners' inbox and Mailpit for their own receipts. Check Pecan Hollow for its payment attention notice. Verify no receipt for the unselected vendor.

To refresh the local fixture facts without changing them, run this from the backend:

```powershell
npx.cmd --no-install ts-node --project scripts/market-operations-demo/tsconfig.json scripts/market-operations-demo/automatic-collection-inspect.ts
```

## Remaining work

The Boerne Stripe TEST charge and Mailpit delivery walkthrough depend on the owners establishing valid card authority and the manager completing the assignments. The automated suite uses an injected transport and a disposable database. Uncertain outcomes stay in the existing reconciliation workflow. Vendor authentication recovery is a separate phase.

Phase F can add optional payment automations on the same obligation admission, invoice reservation, dispatch, and reconciliation services. Trigger consent, scheduling and cancellation policy, and qualification of automated initiation remain outside Phase E.2.
