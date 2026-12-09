# Phase C.2 financial agreement interfaces

Market managers can review and revise booth fees from the vendor membership Overview. Vendor owners and authorized staff can review booth fees directly in Markets. The original manager and vendor application pages still offer the same agreement panels. The panels use per-market pricing, frozen terms, version history, and links to invoices where the viewer has access.

## Agreement reads and updates

The manager panel used to discard the saved agreement returned by the mutation and wait for the application-detail read to show the pending proposal. Its generic command path could also return no result after a cancellation or failure, which the dialog interpreted as success. The shared panel now uses the committed proposal or withdrawal response immediately. It then re-reads the agreement series for authoritative status, history, and invoice references. A stale proposal command refreshes the record. Returning to the manager or vendor view refreshes the visible terms after a decision in another session.

The two membership pages reuse `BoothFeesPanel` and `VendorBoothFees`, including the existing financial summaries, fee comparison, disclosures, dialogs, and lifecycle commands. The pages add a data adapter because an application detail starts with one known submission ID, while a membership can have several agreement series. The adapter checks the selected market, submitting business, and exact membership identified by the Phase C.1 onboarding projection. This projection supplies verified consent and derives the membership from the verified application directory link. Each matching application-backed series retains its own versions and invoices. Memberships without a matching series display an empty state.

Vendor acceptance continues to submit the exact proposal ID, offer hash, acceptance wording version, and both affirmative confirmations through the existing command. The client now shows the sign-in-again message when that command rejects a stale session. Staff use the same authorized read and see review controls only. Phase C and C.1 remain the source for billing and authorization rules. See [Phase C](MARKET_OFF_SESSION_PAYMENTS_PHASE_C.md) and [Phase C.1](MARKET_OFF_SESSION_PAYMENTS_PHASE_C1.md).

The existing inbox destination resolver, transactional email links, and vendor Overview urgent requests still open the application Booth fees section. That destination remains useful before a membership is verified. The resolver currently supplies the authorized application link, so Phase C.2 keeps that link for established memberships too.

## Automated verification

| Check                     | Result                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused Vitest            | 27 tests across the booth fee, application review, and vendor Markets suites. The manager test holds the agreement re-read open to verify immediate proposal, replacement, and withdrawal. The vendor tests cover both decisions, the expired-session response through the existing API transport, staff review, access denial, legacy memberships, and the existing application links. |
| Formatting and whitespace | Prettier and `git diff --check` passed for the changed files.                                                                                                                                                                                                                                                                                                                           |
| Targeted ESLint           | Five existing React hook errors and their five warnings in `market/vendors.tsx` also reproduce against `HEAD`. The other changed TypeScript files passed.                                                                                                                                                                                                                               |
| Targeted TypeScript       | No diagnostics in changed files. Four dependency diagnostics remain in `management/payments.tsx`, `vendor/LoyaltyDashboard.tsx`, and `packages/ui/src/table-navigation.ts`, as documented in Phase C.1.                                                                                                                                                                                 |

```powershell
$env:FRONTEND_NO_EVIDENCE = 'true'
npx vitest run tests/booth-fees-admin-phase-c.test.tsx tests/booth-fees-phase-c.test.tsx tests/application-review-workspace.test.tsx tests/markets-workspace.test.tsx --reporter=default
```

## Manual testing

Use the existing `vendure_demo_market_ops` data. A read-only check confirmed that application 90 belongs to verified Boerne membership 117 and application 89 to verified membership 116. At the time of the check, membership 117 had Standard at $40 per market and prior agreement history. Membership 116 had Standard and one table at $50 per market. Use the displayed amounts if anyone has since changed the agreements.

Start one command per terminal from `E:\coding\farmers-market-platform-web`, or reuse the same running demo. This phase needs no migration, reset, or fixtures. For the transactional email check, enable the existing local Mailpit capture before starting the API and worker as described in [Phase C.1](MARKET_OFF_SESSION_PAYMENTS_PHASE_C1.md#manual-testing).

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

### Boerne market manager

Sign in as `boerne.manager@example.test` with `local-identity-regression-only-password`.

1. Under Overview, open Booth fees for Hill Country Kettle Corn. Expand **Current fees and terms** and **Agreement history**. Review the agreed booth type, per-market price, rentals, any applicable limit, scope, payment timing, and cancellation terms. [Manager membership 117](http://localhost:4322/market/vendors/memberships/117?channel=26)
2. Choose **Propose revised fees**, select **Double**, retain continuing confirmed participation and the existing dates and rentals, enter `C.2 proposal check`, and select **Send to the owner**. The new proposal should appear without a page reload. The current amount stays in effect. Expand **Proposed fees and terms**, compare the terms, and check the reason, proposal date, and acceptance status.
3. Choose **Replace proposal**, select **Premium Booth**, and enter `C.2 replacement check`. Verify the new proposal appears immediately. Choose **Withdraw proposal** and confirm. Only the current agreement should remain in effect, and history should show the replaced and withdrawn versions.
4. Open the original application. Confirm it shows the same agreement and retains the proposal action. As a billing-authorized manager, open a related invoice from the Guadalupe Greens agreement if one is listed. It should open the existing invoice detail for that date. [Manager application 90](http://localhost:4322/market/application-submissions/90?channel=26) · [Manager membership 116](http://localhost:4322/market/vendors/memberships/116?channel=26)
5. Submit a new **Double** proposal from membership 117 for the owner and staff checks below. Submit a second proposal after the owner declines the first.

### Hill Country Kettle Corn vendor owner

In a separate session, sign in as `booth-fees.revised@example.test` with `Booth-Fees-Local-Only!2026`. Leave Stripe disconnected for this walkthrough.

1. Go to **Booth fees and agreements** on membership 117. Review the effective and proposed per-market amounts. **Fees & Taxes** and **Terms & Conditions** should begin collapsed. Open both to review the latest rental amounts, applicable flexibility and maximum, and the payment and cancellation wording. **Accept booth fees** should enable only after both confirmations. [Vendor membership 117](http://localhost:4322/vendor/markets/117?channel=151&account=1#booth-fees)
2. While the proposal is pending, follow the Overview urgent request and the notification. If local capture is enabled, follow the matching transactional email in Mailpit. Each should open a working Booth fees panel scoped to Hill Country Kettle Corn. [Vendor Overview](http://localhost:4322/vendor?channel=151&account=1) · [Vendor notifications](http://localhost:4322/vendor/notifications?channel=151&account=1) · [Mailpit](http://127.0.0.1:8025) · [Existing email-style link](http://localhost:4322/vendor/applications/90?channel=151&account=1&section=booth-fees#booth-fees)
3. Return to membership 117, select **Decline**, and confirm. The current agreement stays in effect, the proposal appears as declined in history, and the urgent request clears. Return to the manager tab and check that the proposal has cleared there too.
4. With the second proposal pending, attempt acceptance from a session signed in more than 15 minutes ago. Confirm both sections and select **Accept booth fees**. The panel should ask you to sign in again. Sign out, sign back in, reopen membership 117, confirm both sections again, and accept. Verify the new agreement is in effect, the prior version remains in history, and any issued invoices retain their original amounts. Return to the manager tab and verify the accepted version is now current.
5. While signed in as Hill Country Kettle Corn, try opening the Guadalupe Greens membership with the Hill Country Kettle Corn channel. The other business's agreement should be inaccessible. [Cross-business check](http://localhost:4322/vendor/markets/116?channel=151&account=1#booth-fees)

### Hill Country Kettle Corn vendor staff

With a proposal still pending, sign in as `booth-fees.staff@example.test` with `Booth-Fees-Local-Only!2026`. Select Hill Country Kettle Corn. Review the effective and proposed terms and history. The section should explain that the owner must act, with no Accept or Decline buttons and no owner-only Overview urgent request. Check that the original application also allows review with the same restriction. [Vendor membership 117](http://localhost:4322/vendor/markets/117?channel=151&account=1#booth-fees) · [Original application 90](http://localhost:4322/vendor/applications/90?channel=151&account=1#booth-fees)

## Known limits

Membership discovery uses the existing manager directory read and its 2,000-submission scope. Application records remain directly accessible through the existing paginated application workspace. Agreement series without a verified membership link are available through their authorized application page. Invoices appear through existing billing and booth-assignment access. Browser layout and the live account walkthrough are manual checks.
