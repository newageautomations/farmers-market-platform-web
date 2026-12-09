# Phase C.1 booth pricing, financial agreements and payment readiness

## Pricing and invoices

Booth types set application prices. The physical booth sets the requested fee when it is assigned. The accepted agreement sets the vendor's per-market limits. The issued invoice records what is owed for the date.

The layout editor uses its existing Booth fee field. For a zero price, **Set this booth to free** distinguishes an explicitly free booth from a booth that uses the accepted base fee. Positive prices stored before Phase C.1 count as configured. Earlier zero entries had no indication of intent and use the base fee for agreement-backed billing. Legacy invoices continue to use the stored physical booth fee. Old `pricingCategoryId` values in layout and assignment JSON remain readable historical data. They have no role in layout editing or billing. Application booth types remain available.

Price flexibility is optional and defaults to disabled. A market can publish a fixed amount in minor units or a percentage from 0% through 100%, stored in basis points. The server rounds half up to the nearest minor unit using `floor((baseMinor * basisPoints + 5000) / 10000)`. A zero allowance hides the adjustment, maximums and explanation. The offer snapshots both limits and the policy version. Changing a policy creates a new version.

For a $40 base and a $5 allowance, a $30, $40, $42 or $45 booth is billed at the assigned price. A $46 or $70 booth may be assigned, but automatic draft generation is held and the existing issue command refuses stale drafts. An unpriced booth uses $40. An explicitly free booth uses $0. Rental allocations use only accepted items, prices and quantities. The allowance never carries to another date, another booth on the same date, rentals or other charges.

The assignment form shows configured price, accepted base, maximum, applicable fee or billing hold. The vendor sees applicable pricing and any hold on the existing Booth assignments page. Drafts snapshot the actual booth fee and the agreement hash. Issued lines and agreement references keep their original pricing after a move, price edit or amendment. Issuance checks current participation, agreement hash, draft lines and existing invoices. Legacy assignment pricing is available only when the identified relationship has no agreement history. A pending, declined, withdrawn, cancelled, uncovered or over-limit agreement-managed assignment cannot fall back to a legacy draft. Existing manually issued invoices, adjustments and payment flows remain available within their existing workflows.

## Continuing participation and historical terms

New priced applications disclose continuing terms. Revised offers can specify selected dates or continuing confirmed participation. Agreement versions retain the source application for their audit trail and are resolved by market, vendor and verified membership.

- A selected application date requires a matching confirmation and a confirmed canonical participation on the verified membership.
- A future date requires either the vendor's explicit confirmation or enrollment through the vendor's existing opt-in for newly added dates. Both paths record a commitment time. Older confirmation rows without origin evidence qualify only through the selected application date rule. An owner can explicitly confirm an eligible future date through the existing attendance interface.
- A market-created date, assignment, or manager-created participation row alone carries no payment authority. Cancelling the date or participation blocks new obligations. Suspending the relationship blocks new obligations. Withdrawal also closes the existing financial relationship for future use and clears auto-enrollment.
- The agreement lifecycle supplies effective boundaries. A confirmed reservation retains the version applicable when it was committed. A revised continuing agreement applies once it is effective to subsequent qualifying commitments. A date with ambiguous authority across agreement histories is held. Phase C versions remain date-limited and have zero flexibility. An older pending offer must be replaced for acceptance using the current disclosures.

`FinancialAgreementService.effectiveObligations` exposes read-only market, vendor, membership and participation identities, commitment source and time, agreement version and hash, effective and supersession times, base and configured booth price, authorised maxima, accepted rental limits, actual authorised lines and billing hold. It exposes existing issued invoice references and a flag for whether a new agreement-backed invoice can be created. With no assignment it can show the accepted schedule and limits, while the actual amount remains unknown.

Future collection should obtain the occurrence's agreement-backed lines and separate payment authorization for the exact collection method, timing, fees, scope and maximum. Use the accepted agreement hash and occurrence identity to guard idempotency. A ledger balance, a manual adjustment and an invoice's agreement reference alone do not grant authority over every line in the invoice. Historical issued obligations remain in the invoice ledger.

## Wording and acceptance

New `booth-financial-terms-v2` snapshots store per-market prices, scope, limits, collection method and timing, the simplified online fee disclosure, cancellation and refund terms, and both acceptance statements. Storefront and vendor reviews reuse the shared Fees & Taxes and Terms & Conditions dropdowns. Both start collapsed. Both confirmations bind to the offer hash, and the final review retains the confirmations from Booth & Fees. The exact disclosed words and the server's internal calculations travel in the same immutable snapshot. Previously accepted content stays frozen and is available in the agreement history.

The implemented collection method is manual invoicing. The market's saved policy supplies payment and cancellation terms. Where a v2 offer promises a number of days to pay, issuance defaults to that window and rejects an earlier date. The online-payment estimate says 5% to approximately 9%, with potentially higher percentages for smaller payments. Existing manual online checkout still quotes the exact amount at payment. The underlying fee calculation is unchanged. Accepting an agreement leaves payment method and automatic charge authorization separate.

Binding acceptance requires the owner of the selected business, the current offer or proposal hash, both section confirmations and credential verification within 15 minutes. Admin and storefront handoffs retain the original credential verification time. Opening a new workspace does not refresh it. Sign out and sign in again if your session predates the change or the 15-minute window has passed. This uses the existing sign-in flow. Proposal decisions use the existing transaction lock and replay handling so an accepted decision is written once.

## Vendor access and transactional emails

Vendor **Markets** links to **Booth fees and agreements** from each market relationship with agreement history. The existing application detail shows the current and proposed terms, earlier versions and linked invoices. Pending proposals appear under urgent requests on the vendor Overview for the owner and leave that list when decided, withdrawn or superseded.

The inbox resolves the proposal from its agreement identity and confirms the current vendor workspace grant before exposing the application link. It carries the business channel and opens the Booth fees section. A forwarded link still requires application access and owner authority to accept. These reads and actions use application permissions independently of Stripe connectivity.

The existing communications worker produces essential transactional emails for proposal, decision, activation and withdrawal. Proposal, activation and withdrawal go to the vendor owner. Decisions go to the market owner. The authenticated links expose review actions via the dashboard. A newer proposal takes the place of a superseded request, and closed proposals are suppressed before delivery. Committed events and logical intent keys prevent duplicates. These notices have no campaign and use the included essential delivery class. Existing verified-address and delivery safety rules apply.

## Database

`BoothAgreementReadiness1801200000000` adds three nullable fields for the market policy's flexibility, vendor occurrence commitment time and membership financial termination boundary. `FinancialSessionProvenance1801300000000` adds nullable credential verification times to the existing handoff and session tables. Both additive migrations were applied and verified on `vendure_demo_market_ops`. The existing Boerne demo form and all five listed test accounts were confirmed with read-only queries. The demo dataset was preserved.

## Automated verification

| Check                                        | Result                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guarded PostgreSQL financial agreement suite | 15 checks passed. Coverage includes server quotes, versioning, money rounding and limits, explicit free versus unset, commitment provenance, recurring participation, amendment boundaries, withdrawal, invoice protections, stale and cross-business acceptance, owner-only notifications, and idempotent essential email intents. |
| Focused web tests                            | 54 tests passed across the booth fee, market application, application detail, market relationship and vendor dashboard suites.                                                                                                                                                                                                      |
| Backend build                                | Dashboard, server and worker built successfully with `APP_ENV=dev`, `DEPLOYMENT_ENV=development` and `NODE_ENV=development`.                                                                                                                                                                                                        |
| Web checks                                   | Targeted ESLint and Prettier checks passed. The root typecheck still reports pre-existing errors in the management payments UI, LoyaltyDashboard, table navigation and unrelated test fixtures.                                                                                                                                     |
| Email                                        | Tests exercised committed-event consumption, exact recipient resolution, essential credit classification, template rendering and replay protection. No SMTP submission was performed during automated testing.                                                                                                                      |

The integration harness used disposable loopback databases. The manual walkthrough is for the persistent demo. No browser automation or screenshots were used.

## Manual testing

Run the web commands from `E:\coding\farmers-market-platform-web`. The existing Phase C fixture includes the Boerne form and layout plus the dedicated vendors below. Run the fixture command only when those records are missing. It prints the current form URL, IDs, channel IDs and account details.

```powershell
npm run demo:market-operations:migrate
npm run demo:market-operations:booth-pricing-fixtures
```

For email testing, start the existing local Mailpit container if it is stopped. From `E:\coding\farmers-market-platform`, run `docker compose --profile email-capture up -d --pull never mailpit`. In both the API and worker terminals, set `$env:DEMO_EMAIL_CAPTURE = 'true'` before startup. In four terminals at the web root, run one command per terminal.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

Let the API and worker start before creating proposals for capture. The built-in routes skip events from before activation. Check new notices in [Mailpit](http://127.0.0.1:8025) and in [Market Email Activity](http://localhost:4322/market/email/activity).

### Boerne manager

Sign in as `boerne.manager@example.test` with `local-identity-regression-only-password`. Use the Phase C demo application, dedicated vendor records and booth layout. Leave Manna Roots and existing non-demo invoices alone.

1. In [Booth pricing](http://localhost:4322/market/rentals/booth-pricing), disable flexibility and save. Open the fresh vendor's application through the storefront in a separate session. The Fees & Taxes review shows the base total per market, with no location adjustment or maximum. Enable flexibility with a fixed $0 and repeat.
2. Save a fixed $5 allowance. For Standard $40 and one $10 table, the review should show $50 expected and $55 maximum per market. Try a percentage of 12.50%, which also authorizes $5 for Standard. Leave the fixed $5 policy in place while the fresh vendor submits their application, then disable it and inspect the accepted agreement to confirm the $45 booth maximum remains.
3. In [Application submissions](http://localhost:4322/market/application-submissions), approve the fresh vendor's application and confirm one requested date. Leave another requested date pending. In [Assignments](http://localhost:4322/market/assignments), use the demo layout on the confirmed date. Edit and save the physical booth fee at $30, $42, $45, then $46. After each edit, open the assignment and save it again. Choose $30, $42 or $45 and add one accepted $10 table to see the expected draft totals of $40, $52 or $55. At $46 the assignment remains valid and the draft cannot be issued. Try explicit Free and an unset zero, which apply $0 and $40 respectively before rentals. Return to a permitted price before issuing any test invoice.
4. Issue one permitted draft through the existing offline issue action. Edit the physical price and keep the issued invoice on reassignment. The issued lines and agreement reference should stay fixed. Assign an additional booth to the same agreement-managed vendor and date. The physical assignment is allowed, and the additional booth should have no agreement-backed draft.
5. Create a new future date with the same demo layout. Before the vendor confirms, it should have no agreement-backed obligation. After the vendor confirms, select the vendor for the date and assign a booth. A new draft should use the standing agreement, even if the current category price or policy changed. A date left unconfirmed should never produce an agreement-backed invoice. An established external demo directory business with no agreements can still use the existing physical-price invoice flow.
6. Open the revised owner’s approved application. If it still has an old Phase C proposal, replace it. Select **Continuing confirmed participation**, choose the revised prices and send. The vendor should have one request, one actionable in-app notice and one capture email. Send a replacement or withdraw to check resolution. The current agreement remains in effect until an owner accepts a revision.

### Fresh vendor owner

Sign in as `booth-fees.fresh@example.test` with `Booth-Fees-Local-Only!2026`. Use the fixture's [Boerne booth pricing application](http://boerne-farmers-market.localhost:4321/apply/ee33f6d7-e182-4476-8ad7-3f31dbe379c9), or its printed URL. Select Cypress Hollow Honey.

1. Choose two market dates, Standard and one table. Compare the disabled, zero, fixed and percentage configurations saved by the manager. Both dropdowns should begin collapsed. Next should require both confirmations. Change a date, booth type or rental and confirm the checks cleared. Submit should require all form fields, the general acknowledgement and any blocking document. If Boerne requests a document, use the demo vendor's Documents workflow before submitting.
2. Submit after reviewing the positive allowance. On the final review, verify the acknowledgements and per-market pricing. Check that the fee disclosure mentions smaller payments and omits per-invoice fee estimates.
3. After approval, open [Vendor Markets](http://localhost:4322/vendor/markets) and select Boerne. Follow **Review booth fees and agreements**. Open [Booth assignments](http://localhost:4322/vendor/booths) to see the applicable fee or hold on the confirmed date.
4. In Boerne's attendance settings, confirm the new future date the manager created. Alternatively, enable recurring attendance before the manager creates another new date. Confirming an eligible date uses the standing terms. A date you leave tentative, decline or cancel should not create a new agreement-backed invoice.
5. In a fresh tab, try opening the revised owner's agreement link. No agreement details or acceptance are available to this business.

### Other dedicated vendor accounts

Each of these accounts uses `Booth-Fees-Local-Only!2026`. Use the channel and submission IDs printed by the fixture if they differ.

| Account                            | Actions and expected results                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booth-fees.accepted@example.test` | Open [the existing accepted agreement](http://localhost:4322/vendor/applications/89?channel=150&account=1#booth-fees). Its selected dates, historical price and wording are unchanged after the manager changes policy. The same agreement is available from Vendor Markets.                                                                                                                                                                                                                                                                                                    |
| `booth-fees.revised@example.test`  | Open [Vendor Overview](http://localhost:4322/vendor?channel=151&account=1) and select the urgent request. Review the same proposal via [Notifications](http://localhost:4322/vendor/notifications?channel=151&account=1) and the authenticated link in Mailpit. Review the two per-market agreements and accept or decline. Verify the request resolves and the accepted version and related invoices are accessible. Repeat with a fresh proposal after the session passes 15 minutes. Acceptance should ask you to sign in again. Keep Stripe disconnected for this scenario. |
| `booth-fees.staff@example.test`    | Open [the revised agreement](http://localhost:4322/vendor/applications/90?channel=151&account=1#booth-fees). Review it as authorized staff. No owner acceptance controls or owner-only urgent request should appear.                                                                                                                                                                                                                                                                                                                                                            |

## Limits of this phase

An above-limit assignment remains on hold. The existing general amendment workflow retains terms for previously confirmed reservations. A separate occurrence-specific price exception is future work. Managers can assign a booth within the accepted limit. A continuing agreement needs an application-backed agreement series. Relationships without that history can continue to use manual billing.

Saved cards, new Stripe functionality, automatic charging and scheduling, retries, and discretionary additional-charge approvals are outside this phase.
