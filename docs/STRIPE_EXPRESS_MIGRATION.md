# Stripe Express migration

## Account model

Farmerlane now creates US connected accounts through Accounts v1. Each request explicitly sets `controller.stripe_dashboard.type=express`, `controller.fees.payer=account`, `controller.losses.payments=stripe`, and `controller.requirement_collection=stripe`. Farmerlane verifies that the platform is the controller on Stripe's response. Stripe can return the legacy top-level value `type: none` for this combination. Card payments and transfers capabilities are requested for card collection and payouts. Stripe collects identity, tax and banking information in its hosted onboarding flow. Farmerlane prefills the business name.

The backend keeps Stripe Node SDK **23.0.0**. Account creation, retrieval, hosted links and Express login links use **2026-11-18.endive**, the version qualified in the supplied sandbox evidence. Checkout, refunds, other Stripe calls and snapshot webhooks retain the existing **2026-09-30.endive** contract. The installed SDK already supports the card-only `allowed_payment_method_types` request. Vendor storefront and modern booth checkout retain automatic eligible methods with manual capture. Legacy card-only invoice retries retain their original parameters. Stripe Elements still loads from Stripe.js v3 and scopes connected payment confirmation to the server-selected account. [Accounts v1 controller properties](https://docs.stripe.com/connect/migrate-to-controller-properties) · [Hosted Account Links](https://docs.stripe.com/api/account_links/create) · [Express login links](https://docs.stripe.com/api/accounts/login_link/create)

Merchant and platform Standard OAuth entry points are removed. Business owners use the existing Payments settings. Creation reuses a durable per-business attempt and Stripe idempotency key after an ambiguous response. Stripe-hosted links are bound to the owner, workspace, account and purpose through single-use return state. Returning prompts a Stripe status read. Status shows payment readiness and payout readiness separately. Express Dashboard links are short-lived and generated for the source business's owner on demand.

Legacy Standard and full-Dashboard connections fail the collection check. Owners can replace a legacy connection in payment settings. The obsolete local association is retired subject to the existing pending-payment checks. Fully aborted authorization or capture failures do not keep an association locked after compensation. Unresolved payment and refund reviews still block retirement. Orders, invoice collections, disputes and refunds keep the original account and generation. A new invoice payment reservation can use the market's current qualified account. Existing reservations continue to reconcile using the original account.

Sharing is available to an owner who owns both businesses. The target opts into a qualified Express account selected from the server-provided business list. The source association and both active owner grants are checked for new collection. The source business manages onboarding and the Express Dashboard. Source disconnect or loss of common ownership stops associated collection. Each workspace retains its own financial records and refund permissions. The old cross-owner OAuth sharing workflow has no equivalent grant under Express. Disconnected shared associations keep their historical generation. Reattaching the same account to that workspace requires support review.

## Checkout and recovery

Vendor storefront payments, market checkout and manual booth payments retain direct charges, application fees, authorization, capture, reconciliation and existing refund and adjustment rules. The existing pricing and fee percentages still apply. The coordinator verifies every receiving vendor before the split starts. Account and scope checks run again before new intents and each clone. Webhooks and the existing recovery worker refresh account state. If Stripe cannot establish compatibility or readiness, new credential sharing and collection fail closed. Retrieval, cancellation and historical refunds use the original account context. Unknown authorizations during compensation are looked up by journal identity and require operator review if the outcome remains unresolved.

Market card setup is checkout-scoped and uses an on-session SetupIntent. The existing worker cleans up the checkout's platform Customer and its card details after commitment or completed compensation. It also picks up expired abandoned checkout groups. Cleanup verifies the Customer's original checkout metadata, records its result in the existing journal and can safely recover a lost deletion response. A clone is independent of the platform card. Stripe documents unattached clones as single-use after a charge and does not document a remote deletion operation for unused unattached clones. Farmerlane does not attach them to connected Customers. [Stripe cloning](https://docs.stripe.com/connect/cloning-customers-across-accounts) · [Stripe Customer deletion](https://docs.stripe.com/api/customers/delete)

## Local setup

Run these from the web project. The migration and fixture commands target `vendure_demo_market_ops`. The fixtures create or reuse dedicated records and keep established businesses and existing passwords intact. Use the fixture output for local invoice IDs and storefront dates.

```powershell
npm run demo:market-operations:migrate
npm run demo:market-operations:stripe-connect-fixtures
npm run demo:market-operations:preorder-fee-fixtures
npm run demo:market-operations:invoice-fixtures
```

The forward-only migration `1801000000000-StripeExpressAccounts` adds sharing provenance and a frozen business name for account creation, retires unfinished legacy onboarding attempts, and updates the invoice reservation and checkout journal guards. It preserves financial references and existing business configurations. The migration and fixtures were exercised in disposable databases. Run the commands above to apply them to the persistent demo.

In the backend's local `.env.demo-market-operations`, keep the existing sandbox key pair, platform account ID and Connect client ID. The application still uses the client ID in historical account and payment route identities. Set `STRIPE_SETTINGS_ORIGIN=http://localhost:4322`, `DEMO_STRIPE_CONNECT_TEST=true`, and `STRIPE_ACCOUNT_ONBOARDING_ENABLED=true`. A Stripe OAuth callback URL and OAuth code are no longer required. Keep the matching TEST-only credentials and local demo guard prerequisites. Both payment lanes use these existing opt-ins.

```dotenv
ENABLE_PAID_ATTRIBUTION=true
LOCAL_TEST_PAYMENTS_ENABLED=true
DEMO_PREORDER_FEE_QUOTES=true
STRIPE_TEST_CHECKOUT_ENABLED=true
STRIPE_TEST_CHECKOUT_FEE_TAX_POLICY=EXPLICIT_NO_FEE_TAX_TEST
STRIPE_TEST_INVOICE_ENABLED=true
STRIPE_TEST_INVOICE_COLLECTION_AUTHORIZED=true
STRIPE_TEST_INVOICE_FEE_POLICY=booth-invoice-sandbox-5pct-v1
STRIPE_TEST_INVOICE_FEE_TAX_POLICY=EXPLICIT_NO_FEE_TAX_TEST
```

In the Stripe Sandbox confirm Connect is enabled for the configured US platform. Configure platform and connected-account snapshot webhooks on **2026-09-30.endive** and supply the sandbox signing secrets to the existing webhook variables. Include connected `account.updated`, `capability.updated`, deauthorization, payment intent, refund and dispute events, plus the existing platform application fee events. The previous OAuth redirect registration can be retired for this application after confirming it serves no other integration. Verify the Express account appears under the correct platform and all four controller settings match before running test purchases. [Local webhook setup](STRIPE_CHECKOUT_LOCAL_SETUP.md) · [Existing webhook event list](STRIPE_CONNECT_PHASE_H.md)

Start each process in its own terminal from the web project.

```powershell
npm run demo:market-operations:serve
npm run demo:market-operations:worker
npm run demo:market-operations:admin
npm run demo:market-operations:storefront
```

| Login | Initial local password | Workspace |
| --- | --- | --- |
| `stripe-phase-c-owner@test.invalid` | `Local-Stripe-Phase-C-2026!` | Stripe Phase C Vendor, Stripe Phase C Market, Stripe Phase C Legacy Vendor |
| `stripe-phase-c-staff@test.invalid` | `Local-Stripe-Phase-C-2026!` | Restricted staff and administrator checks |
| `stripe-fee-d-orchard@example.test` | `Local-Fee-D-2026!` | Preorder Fee D orchard and booth invoice payer |
| `stripe-fee-d-garden@example.test` | `Local-Fee-D-2026!` | Preorder Fee D garden |
| `stripe-fee-d-manager@example.test` | `Local-Fee-D-2026!` | Preorder Fee D Market |

### Manual checks

- In the Stripe Phase C Vendor workspace, open `http://localhost:4322/vendor/settings/payments` and choose **Set up Stripe**. Complete Stripe's sandbox prompts with Stripe-provided test identity and bank values. Leave partway through once, then use **Continue Stripe setup**. Reopen an expired Stripe link and confirm it is replaced. After Stripe verifies the account, **Refresh** shows current readiness and **Open Stripe Express Dashboard** opens the correct account.
- In Stripe Phase C Market, open `http://localhost:4322/market/settings/payments` to test clean manager onboarding. To test sharing from a clean target, first choose **Use a shared Stripe account** and select Stripe Phase C Vendor. Expect the same account reference, with zero extra Stripe accounts created and management available from the vendor workspace. Disconnect the local shared association and set up the market's own Express account for the standalone scenario. Sign in as staff to confirm setup and Dashboard actions are unavailable.
- Open Stripe Phase C Legacy Vendor payment settings. The fixture uses a local synthetic Standard association. Choose **Replace Stripe connection**, complete sandbox onboarding and verify the account reference changes. The legacy fixture does not represent a remote account or transaction. Historical routing is exercised separately in automated tests.
- Onboard the two Phase D vendors and the Phase D market through their Payments tabs. Confirm each accepting account is ready. Use a separate shopper email at checkout. Dashboard login emails are reserved for merchant and staff access. For one seller, open `http://stripe-fee-d-orchard.localhost:4321` and buy **Carrots**. For a split, open the first date URL printed by the fee fixture command, add **Carrots** from Orchard and **Tomatoes** from Garden, pick each vendor's pickup slot and pay once with the Stripe sandbox card `4242 4242 4242 4242`, a future expiry and any valid-format test CVC. Stripe should show one direct charge per seller. Verify the gross and fee amounts against checkout, that Stripe bills processing fees to each connected account, and that the sum of the seller totals equals the order total.
- In each vendor's `/vendor/orders` view, open only its portion of the completed split and choose **Refund original purchased items**. Refund one unit from a multi-unit purchase and verify the partial amount and fee treatment. Use a separate purchase for a full refund. Confirm Stripe posts refunds to the original accounts and the other seller's allocation stays unchanged.
- In Orchard's `http://localhost:4322/vendor/booths` open the fixture invoice **G partial** from the vendor route printed by the fixture command. Pay its remaining balance through Stripe. Check that its $40 offline payment remains and Stripe records only the outstanding principal plus the displayed online fee. In the manager route printed by the fixture, choose **Adjust invoice** on one invoice before payment. Check the new payable balance and fee. Choose **Refund payment** on separate settled invoices for a partial refund and a full refund, and verify each in the market's Stripe account and native payment history.

## Verification and release status

The local storefront and admin build, Vendure build, backend source type check, targeted frontend lint and formatting, and 64 focused frontend tests passed. The local payment-policy guards and installed-SDK checks passed with test transports. The Express account suite verified the exact Accounts v1 requests, concurrent creation, link and tenant authorization, sharing, replacement and account-update invalidation. Fee math and fixture repeatability passed 7 disposable database groups. Vendor and market checkout passed 28 groups, including split authorization and capture, original-account refunds, compensation, interrupted recovery and platform credential cleanup. Booth collection passed 16 groups. Invoice adjustments, historical account routing after replacement and refunds passed 15 lifecycle groups. The standalone production policy, local demo guards and retired OAuth surface checks passed.

Broader checks found existing frontend type errors in `packages/ui/src/table-navigation.ts`, outdated frontend Phase D fee-label assertions, a stale SMS management-copy assertion, and broader backend test type errors in storefront fixture helpers and the Clover fixture. The focused Stripe builds and tests exercised the changed paths without Stripe network calls. The populated demo database was left untouched. Manual browser testing and live payments were outside this run. Production collection and onboarding remain gated.

The supplied sandbox results support this specific account configuration and direct-charge behavior. They do not establish Stripe Support-assisted conversion, payment data migration policies, or all live-mode access restrictions. Before activation, obtain Stripe confirmation for the production platform and qualify verification, fees and loss responsibility, capability changes, Dashboard access, webhooks, refunds, and provider access after closure. Historical operations still depend on Stripe allowing access to the original account. The Stripe-managed loss setting covers qualifying connected-account payment losses and leaves other legal and financial responsibilities in place.

Automatic booth invoicing, saved-card consent, recurring collection and discretionary off-session charges remain future work. No saved cards or balances are moved between accounts.
