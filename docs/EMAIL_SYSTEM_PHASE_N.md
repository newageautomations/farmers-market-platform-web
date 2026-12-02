# Email system Phase N

## Product sales

Vendor owners and authorized staff manage sales in **Customers & Marketing → Discounts** in the Vendor Admin sidebar (the page was renamed from Product sales on December 1, 2026), at `/vendor/products/sales`. The link appears only for accounts that can read the catalog and manage coupons. The existing workspace has coupon administration at the commerce API and loyalty tools in Vendor Admin. **New discount** opens a four-stage dialog (Discount, Products, Schedule, Review & publish) in the loyalty reward wizard presentation; the review stage loads sample prices automatically and offers Save draft or Publish discount. The customer-facing name is required and comes before the internal name.

Sales accept whole percentages from 1% to 99% or a fixed reduction per eligible unit in the Vendor's configured currency. The scope can be all eligible products, selected products, variants, or categories from the existing shared taxonomy. Category and all-product scopes follow current membership and ownership. Choose both storefront contexts, the Vendor storefront, or Market pickup. The Market pickup option can be limited to upcoming dates with confirmed Vendor participation and eligible offerings. The existing product, stock, publication, Stripe-readiness and preorder checks still govern availability.

The editor supports drafts, immediate publication, scheduled publication, an optional customer-facing name, a time zone, and a server-calculated sample. Published dates use an inclusive start and an exclusive end. Vendors can revise drafts and scheduled sales, duplicate into a new draft, end an active sale, cancel a scheduled sale, or archive a draft, ended or cancelled record. Early endings use the Cancelled status. Historical promotion references are retained. A fixed discount must leave a positive price on each currently selected positive-price variant at publication. Later price or category changes can make a variant ineligible for that discount. Zero-price sale configurations are rejected because the existing verified placement path requires positive financial evidence.

## Commerce and storefronts

- Vendure already applies Vendor coupons and loyalty rewards as line adjustments. Sales use a separate automatic **Vendure line promotion** per published sale with the same integer-money allocator, order calculator and tax path. Regular variant prices are canonical catalog prices. The Shop projection and the promotion action use the same Vendor, currency, variant, occurrence, eligibility and time rules. One sale wins per unit. The lowest valid unit price wins, with the lowest sale ID breaking an exact tie.
- An entered Vendor coupon or selected Vendor loyalty reward takes precedence on the eligible lines it covers. Removing the code or reward restores any still-applicable sale. Other Vendors' lines keep their own pricing and sale eligibility. Vendor loyalty earns on eligible merchandise after discounts, excluding tax and fees, and keeps its existing fulfillment and refund rules.
- Checkout recalculates editable carts and checks the reviewed total again before Stripe preparation and submission. A changed total requires review. The inventory hold stores the selected sale amounts and identities as part of the quote. Vendure's seller-order split reapplies the held parent sale terms in each seller channel. Stripe obligations, native taxes and payments, Vendor allocation, line and unit allocations, the receipt and refunds use those original amounts. The existing purchase confirmation identifies the item discount and its sale label when configured.
- Cards, featured products, product details, variant selection and search share the same price presentation. A uniformly discounted product shows the regular and effective prices and an accurate savings amount. Mixed variants show the effective range and indicate which kind of pricing to expect when choosing an option. Cart and checkout use the actual applied order-line discount. A selected pickup date determines which pickup-only sales can appear.
- Catalog requests use `no-store` and price-bearing pages are likewise uncached across requests. The catalog memoization used by the shared page components is request-local. The next successful request sees a started, expired, changed or cancelled sale. There is no scheduled cache propagation delay and an open page can retain its prior display until it is refreshed. Cart and payment checks use server state independently of the page.

## Sales email

`SALES_AND_PROMOTIONS` is an email-only preference scoped to one Vendor. The approved notice is “I agree to receive emails from [Business name] about product sales, discounts, special offers and other promotional opportunities.” Customers opt in through the Vendor storefront's **Communication preferences**. The existing system records notice version, time and customer provenance. It honors prior business-wide withdrawal and each category's own unsubscribe. Offering a new category creates no subscriptions. Email Audience can filter it and Vendor Campaigns can select **Sales and promotions** independently of automations.

| Automation         | Timing and revalidation                                                                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upcoming sale      | One to 720 hours before a published future start. Resolves eligible public variants and winning prices at the planned start, including scheduled qualifying Market offerings. The reminder becomes ineligible at the start.                                                                                                |
| Sale started       | At the effective start or after a configured hours delay while the sale remains applicable.                                                                                                                                                                                                                                |
| Sale ending soon   | One to 720 hours before expiration, while the sale is active. A reminder due before the sale starts is skipped.                                                                                                                                                                                                            |
| Product price drop | A committed reduction to a currently public regular price. The configurable threshold defaults to 25 minor units. A qualifying reduction for the same product starts a seven-day cooldown across its variants. Equal writes, later reversals, draft edits and temporary sales do not produce an eligible price-drop email. |

Sale revisions supersede pending work. Delivery verifies current public pricing, the published Vendor site, the original publisher, exact consent and the deadline before submission. One sale message can list up to 12 eligible variants. The existing Phase G worker and Phase L delivery path handle scheduling, equivalent-rule deduplication, verified destinations, suppression, sender and mailing-address checks, quiet hours, frequency, unsubscribe headers and discretionary credit settlement. The four Phase F templates use the shared Harvest and Pasture renderer and have sample content and **Edit email template** links in their automation editors.

## Local files and verification

- Backend files include `src/plugins/marketplace-commerce/financial/product-sale.{entity,api,service}.ts`, the existing order context, checkout, Stripe and financial attribution services, and `src/communication-product-sale-projection.ts`. The communications plugin extends consent, preferences, Audience, Campaigns, `automations/product-sales.ts`, Activity, email design and receipts.
- Web changes include `apps/admin/src/vendor/ProductSales.tsx`, existing Product and Email navigation, `apps/storefront/src/components/StorefrontPrice.tsx`, the shared catalog price formatter and checkout components, communication preferences, and the generated Shop and Admin clients. `ProductSales` reuses the existing Farmstand table, filters, pagination, fields, checkbox, timezone, badges and dialog. `StorefrontPrice` presents regular, effective and mixed-variant prices using the existing money formatters.
- `VendorProductSales1799800000000` was applied to `vendure_demo_market_ops` with `npm.cmd run demo:market-operations:migrate`. The migration adds sale policies, checkout quote evidence and consent constraints. The guarded workflow preserved the populated database.
- `npm.cmd run test:stripe-connect:checkout -- --sales-only` passed on the existing controlled Stripe transport. It verified direct Vendor and aggregate Market settlement, nonzero tax, two-Vendor allocation, reviewed-total rejection before provider work, held sale terms and a partial refund from the discounted purchase. It also exercised schedule boundaries, early ending, overlap, product, variant, category and Market occurrence scope, coupon precedence and foreign Vendor rejection. Fresh server projections followed the boundaries and regular-price changes, and checkout rejected an earlier total.
- `npm.cmd run test:loyalty -- --sales-only` passed. An ordinary discounted purchase earned points on the reduced merchandise amount. An applied reward took precedence on its covered line.
- `npx.cmd --no-install ts-node --project test/communications/tsconfig.json test/communications/email-loyalty-product.ts --sales-only` passed for all four sale rules, exact consent, prior business opt-out, category withdrawal, campaign eligibility, rescheduling, cancellation, deduplication, aggregation and discretionary credits. The `--sales-mailpit` run captured one **Sale started** message for two products on loopback. It contained both prices, the protected mailing address and unsubscribe footer, and settled one discretionary credit.
- The Phase F template suite passed all 35 templates in Harvest and Pasture. Shop/Admin extraction and code generation, the backend build and typecheck, and the Astro storefront typecheck passed. The three focused web suites passed all 27 cases, including the explicit price-review flow. The workspace-wide TypeScript check still reports existing errors in the loyalty dashboard, table navigation and unrelated fixtures.

## Manual walkthrough

Use the existing populated demo. Run each block in its own PowerShell terminal from the indicated project. The API and worker must both use the capture settings. Keep the ordinary sandbox payment configuration in the backend's `.env.demo-market-operations`. Manna Roots has an existing connected test account with active card capabilities. The capture-only credit scenario is scoped to Email QA Orchard and Email QA Market. Orchard currently has no connected test account. Complete its ordinary connection in Vendor Settings → Payments before the Orchard automation walkthrough, or use a sales-ready Vendor that already has discretionary credits. [Local Stripe setup](STRIPE_CHECKOUT_LOCAL_SETUP.md) · [Vendor Settings](http://localhost:4322/vendor/settings/payments)

```powershell
Set-Location E:\coding\farmers-market-platform
docker compose --profile email-capture up -d --pull never mailpit
```

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_EMAIL_CAPTURE = 'true'
$env:DEMO_EMAIL_CREDIT_SIMULATION = 'true'
$env:DEMO_EMAIL_CREDIT_SCENARIO = 'phase-hj-qa'
npm.cmd run demo:market-operations:serve
```

```powershell
Set-Location E:\coding\farmers-market-platform-web
$env:DEMO_EMAIL_CAPTURE = 'true'
$env:DEMO_EMAIL_CREDIT_SIMULATION = 'true'
$env:DEMO_EMAIL_CREDIT_SCENARIO = 'phase-hj-qa'
npm.cmd run demo:market-operations:worker
```

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:admin
```

```powershell
Set-Location E:\coding\farmers-market-platform-web
npm.cmd run demo:market-operations:storefront
```

1. **Active sale.** Sign in as the existing `manna-roots@example.test` Vendor owner and choose Manna Roots. In Product sales, choose one published in-stock item, preview 25% off, then publish a sale starting now. Verify the regular price, sale price and savings on the listing and product detail. Compare an unaffected product. [Product sales](http://localhost:4322/vendor/products/sales) · [Manna Roots storefront](http://manna-roots.localhost:4321/products)
2. **Market purchase.** Use a Market date with an open preorder offer for that item. If Boerne has no such date, use a currently eligible Market. Sign in as the existing `demo.customer@example.test` customer and add a full-price item from another Vendor if available. Select the normal pickup and payment, review the total, and complete checkout. Compare tax, payment amount, seller portions and the single itemized confirmation. [Boerne shop](http://boerne-farmers-market.localhost:4321/shop) · [Vendor orders](http://localhost:4322/vendor/orders)
3. **Start and expiration.** Create a short sale for an in-stock variant a few minutes in the future. Reload before, during and after the configured window and compare the catalog and existing cart. For immediate cancellation, use **End sale** during the window. A checkout with a changed total should request review before preparing payment.
4. **Automation.** Sign in as `email-qa-buyer@example.test`, visit Orchard's preferences and affirmatively subscribe to **Sales and promotions**. As `email-qa-orchard@example.test`, confirm the sender, mailing address and discretionary balance, enable **Sale started** and **Sale ending soon** with a one-hour lead, and publish a sale long enough for both. In the automation editor, use **Edit email template** to select a design. During delivery hours, expect the two messages, correct amounts and one credit per capture. A customer without the exact subscription receives neither. The existing QA credentials are listed in Phase K. [Orchard preferences](http://email-qa-orchard.localhost:4321/account/communications) · [Automations](http://localhost:4322/vendor/email/automations) · [Mailpit](http://127.0.0.1:8025) · [QA account setup](EMAIL_SYSTEM_PHASE_K.md#manual-testing)
5. **Campaign and unsubscribe.** Create a **Sales and promotions** campaign, select a consenting customer and a nonconsenting contact, and review eligibility before sending. Use the captured unsubscribe action, then trigger a distinct sale or review a new campaign. The withdrawn address should receive no subsequent sales marketing. [Campaigns](http://localhost:4322/vendor/email/campaigns) · [Audience](http://localhost:4322/vendor/email/audience) · [Email Activity](http://localhost:4322/vendor/email/activity)

## Limits

This phase covers online Vendor storefronts and eligible Market pickup commerce. Existing in-person and external selling paths retain their own pricing. The Vendor editor uses the workspace's existing US time-zone selector. Price-ordered Market catalog queries retain their existing regular-price sort. The five browser walkthroughs are for manual review. The integrated capture used a disposable workflow so the populated demo's accounts, products and preferences were preserved.
