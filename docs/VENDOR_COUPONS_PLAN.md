# Vendor coupons (plan)

Status: approved by the owner on 2026-12-23 (roadmap decision D47). Phases 1 and 2 (backend) are being built first; phases 3 and 4 (web) follow once the backend is verified. Phase 5 is later.

Planned 2026-12-23 from a read-only investigation of API `main` at 215b054. **[C]** = confirmed in source, **[I]** = inferred. Paths without a prefix are in the API repository; `web:` paths are in this repository.

## 0. Owner decisions (2026-12-23)

1. A coupon code box goes back into the carts. This reverses `web:COMPONENT_USAGE_GUIDE.md:5` ("Market cart and checkout omit manual coupon entry"); update that line when phase 4 is built.
2. Guests can use coupons.
3. When an item is on sale and a coupon covers it, the coupon replaces the sale (today's rule), once the below-minimum bug is fixed.
4. The first version has an end date. Usage limits and per-customer limits come later (phase 5).
5. The platform's 5% stays calculated after the coupon.
6. The Assistant may get coupon tools later, after the manual flow passes owner QA. Not in this build.
7. Fix all five backend problems in section 1.4 before launch.

## 1. Current state

### 1.1 Entity and service
Entity **[C]**: `src/plugins/marketplace-commerce/entities/vendor-promotion.entity.ts`, table `vendor_promotion`. Each row wraps one native Vendure Promotion.
Service **[C]**: `src/plugins/marketplace-commerce/financial/vendor-promotion.service.ts` ("VPS").

| Aspect | Today **[C]** |
|---|---|
| Kinds and units | `PERCENTAGE`: whole number 1 to 100. `FIXED`: minor units (cents), taken once off the eligible subtotal, not per unit |
| Minimum | Cents, measured on that vendor's eligible lines at list price before discount |
| Eligible variants | Empty means all of the vendor's variants. Ownership is checked in code and by a DB trigger |
| Status | `ACTIVE` or `DISABLED`. No draft, schedule or archive |
| Version | +1 per edit, enforced by trigger. The API takes no expected version, so concurrent edits overwrite silently |
| Code | Trimmed, uppercased, `[A-Z0-9_-]{1,80}`, unique platform-wide. A duplicate hits the DB constraint with no friendly error |
| Immutable | Owner, native promotion, code, kind (trigger `phase6_identity_guard`, `src/migrations/1790940000000-PaidAttributionRefundPhase6.ts`) |
| Missing | Expiry, usage limits, per-customer limits. The native Promotion has those columns, but nothing in `src/plugins` sets them |
| Markets | `publicationChannelIds` is fixed at creation: vendor storefront plus every approved active market. Markets joined later are not included |

- Validation gap **[C]**: a `FIXED` value of 0 is accepted.
- API **[C]**: `financial/financial.api.ts:20-30, 113-118`. `ownVendorCoupon(id)` returns one coupon. There is no list query. `editOwnVendorCoupon` changes only value, minimum and status.
- Loyalty shares the table **[C]**: each applied reward creates a `vendor_promotion` row with an `LR_…` code and `policyVersion='loyalty-v1'` (`loyalty/service.ts:238-244`). A list must exclude these.

### 1.2 Can it be redeemed?

| Channel | State |
|---|---|
| Shop API | Yes **[C]**. Native `applyCouponCode` / `removeCouponCode`, wrapped by VPS `onModuleInit` (line 162). Allowed on market shops (`market-browse.interceptor.ts:39`, `marketplace-commerce.plugin.ts:143`). Needs `ENABLE_PAID_ATTRIBUTION=true` (`vendure-config.ts:281`) |
| Market storefront server route | Exists: `web:apps/storefront/src/pages/api/shop.ts:360-376`, `web:packages/api/src/market-storefront.ts:219-238`. No component calls it **[C]** |
| Vendor storefront | No path **[C]**. The same route calls `requestMarketShop`, which throws `forbidden` off a market site (`web:apps/storefront/src/lib/shop.ts:109-114`) |
| Guests | Refused **[C]**. The guard at VPS:169 requires `activeUserId`. The cart itself supports guests by session (`commerce/order-context.service.ts:63-77`) |
| POS | Yes **[C]**. `in-person/service.ts:919-938`, `web:apps/admin/src/vendor/pos.tsx:684-724`. Same coupons and rules, vendor's own coupons only |

### 1.3 Effect of a redeemed coupon

| Area | Effect |
|---|---|
| Totals and rounding | Integer cents. The discount is computed once over the eligible subtotal, then split by largest remainder (`financial/money-allocator.ts`) **[C]** |
| Tax | Charged on the discounted price. Tax-inclusive prices are refused **[C]** |
| Vendor earnings | The vendor funds all of it. Other vendors' lines, shipping and platform charges are untouched. Coupon terms are frozen in the vendor's allocation (`financial/financial-attribution.service.ts:51-52`) **[C]** |
| Platform fee | 5% of merchandise after the coupon (`financial/preorder-fees.ts:86`; asserted at `test/payments-stripe/phase-d.ts:279-282`). Loyalty rewards differ: the fee is charged as if there were no reward **[C]** |
| Stripe | Charged per vendor on discounted amounts. The quote is revalidated before each capture (`payments/checkout.service.ts:460-498, 578+`) **[C]** |
| Refunds | Each unit refunds what was actually paid. The coupon is not re-run **[C]** |
| Loyalty points | Earned on price minus discount (`loyalty/service.ts:349`) **[C]** |
| Finance and analytics | Coupon money appears inside "Discounts" (`financial-reporting/calculations.ts:180-250`), not separated from sales or rewards **[C]** |
| QuickBooks | Transaction-level export blocks discounted sales with more than one line (`quickbooks/sales.ts:306-308`) **[C]** |

### 1.4 Defects to fix (owner decision 7)

1. **Guests refused [C].** See 1.2.
2. **Stuck carts [C].** `policies()` throws for a disabled coupon, and `condition()` calls it on every recalculation. Quantity changes then fail until the code is removed. With two dead codes, removing one also fails, because the remaining code is revalidated.
3. **Sale price lost [C].** `product-sale.service.ts:355-385` drops the sale on lines covered by any applied code. It checks neither the minimum nor the status, so a customer below the minimum loses the sale and gets nothing.
4. **Cannot edit or disable [C from trigger source, not executed].** `phase6_coupon_guard` revalidates every published market on each update. After a membership ends, any edit raises an exception.
5. **Free orders fail [C].** `payment-group.service.ts` `quote()` rejects totals of 0 or less. POS does the same.

Also found:
- Generic errors **[C]**: `web:packages/api/src/transport.ts` forwards only allowlisted messages, and no coupon code is on that list.
- Lost on recovery **[C]**: `web:apps/storefront/src/lib/restart-checkout.ts:128` restores coupons for market carts only.
- Sign-in merge **[C]**: a guest cart holding a coupon is not merged at sign-in (`commerce/strategies.ts:120`, `native-merge.guard.ts`). The existing account cart is returned instead.

## 2. Coupons, sales and rewards today [C]

- One coupon or reward per vendor per cart. Different vendors' codes coexist (rule at `docs/platform/requirements.md:39`).
- A coupon replaces the automatic sale on the lines it covers, even if the sale was better. Lines it does not cover keep their sale.
- Applying a reward over a coupon is refused (`LOYALTY_CANNOT_STACK_WITH_VENDOR_COUPON`). The reverse is refused as `ONE_COUPON_PER_VENDOR`.

## 3. Vendor flow (phase 3)

**Location:** a second view inside the existing Discounts page, at `/vendor/products/sales/coupons`. Tabs "Automatic discounts" and "Coupon codes", using `WorkspaceMenu` route tabs as Finances does. No new sidebar entry. Add the path to `routeAllowed` (`web:packages/admin-core/src/index.ts:~768`) with the same rule as Discounts. `web:apps/admin/src/vendor/VendorRoutes.tsx:158` already matches `products/sales`; pass the third path segment through and check it does not fall into the `/vendor/products/:id/...` patterns.

**Access:** the owner, and employees with `ManageOwnCoupon`. The route also needs `ReadOwnCatalog`, for the product picker.

**List:** copy the `ProductSales.tsx` structure: `FarmstandPanel`, `FarmstandSearch`, `FarmstandSelect`, `FarmstandTable` with `usePhoneRecords`, `Badge`, `RowActionsMenu`, `FarmstandPagination`, `ReadState`. Columns: Code, Discount, Minimum, Products, Ends, Status (Active / Expired / Disabled), Actions (Edit, Copy code, Disable or Enable). Empty state: `EmptyState` "No coupon codes yet" with a New coupon action.

**Create and edit:** one `Dialog` with a single-page form (`Field`, `Input`, `Radio`, `SearchableMultiSelect`, `TimezoneField`).

| Field | Rule | Editable later |
|---|---|---|
| Code | 4 to 30 characters, letters, numbers, `-`, `_`; `LR_` prefix refused; shown uppercase | No |
| Type | Percentage or fixed amount off the order | No |
| Value | Percentage 1 to 99, or more than $0 | Yes |
| Minimum purchase | Optional for percentage. For fixed, required and at least value + $1.00, so an order can never reach zero | Yes |
| Products | All, or selected variants (reuse `saleOptions`) | Yes |
| End date | Optional, in a chosen time zone | Yes |

- The tighter rules apply to new and edited coupons only. Existing rows keep working.
- Help text: "Replaces automatic discounts on the items it covers. You fund the discount. Works on your website, at your markets and in POS."
- Disabling asks for confirmation: "Customers who have not paid yet will lose this discount."
- Errors to word: code taken, stale version, permission lost, network uncertainty (reuse the `uncertain` pattern in `SaleWizard`).

## 4. Customer side (phase 4)

**Placement:** a `CouponEntry` component in the order summary of both carts, beside `CheckoutLoyalty`: `web:apps/storefront/src/components/VendorCart.tsx` and `MarketCart.tsx`. Built from `Field`, `Input`, `Button`, `.ui-control-row` and `Alert`. Checkout shows applied codes read-only and links to "Edit cart".

**Applied code row:** code, vendor name, amount and a Remove button. Otherwise "Add $X more from {vendor} to use this code." or "No longer available. Remove it to continue."

| Condition | Message |
|---|---|
| Unknown, disabled, expired, or not valid at this shop | "This code isn't valid here." One message for all, so guessing reveals nothing |
| No eligible items | "This code doesn't apply to anything in your cart." |
| Same vendor already has a code or reward | "Only one code or reward per vendor. Remove the current one first." |
| Too many attempts | "Too many tries. Wait a few minutes." |

- `CartTotals.tsx` already includes coupons in its "Discount" row **[C]**.
- Order emails already show a per-line discount and a Discounts total (`src/communication-operational-projections.ts:1000-1058`, `communications/content.ts:349-362`) **[C]**.
- `web:tests/e2e/market-storefront-live.spec.ts:122-175` still expects the removed coupon controls ("Vendor coupon code", "Apply coupon", "Remove coupon X"). Reuse those labels.

## 5. Backend changes (phases 1 and 2)

### 5.1 Migration (one, additive)
- `vendor_promotion."endsAt" timestamptz NULL` and `timezone varchar(80) NULL`.
- Recreate `phase6_identity_guard` on this table with both new columns in its allowed list. Without this, editing the end date fails.
- Loosen `phase6_coupon_guard` so an update that only refreshes publication need not advance the version, and so an edit after a market membership ended no longer raises (defect 4).
- Index `(vendorId, policyVersion, status)`.

### 5.2 Service
1. Do not use native `Promotion.endsAt`: native code would drop the discount mid-payment. Check our own `endsAt` in `policies()`. If the order has a `HELD` checkout attempt, compare against the attempt's creation time, so a customer already paying keeps the price.
2. Fix stuck carts (defect 2). Split "misconfigured or not owned" (still throws; existing guard tests need this) from "disabled, expired or unpublished" (contributes no discount). `assertSupportedOrder` still blocks checkout with a specific code. Removal must work whatever the state of the other codes.
3. Fix sale loss (defect 3). In `orderPrices`, only coupons that are live and meet their minimum displace a sale. Limit this to `vendor-merchandise-v1` so loyalty behaviour does not change.
4. Refresh publication on every edit (defect 4), dropping ended markets and adding new ones, with `assignToChannels` on the native promotion. Also refresh lazily on apply, under a row lock, when the market is approved but not yet published. Remove `publication` from the coupon object that feeds the quote fingerprint, or a refresh will invalidate payments in progress.
5. Allow guests (defect 1) using the same ownership test as `OrderContextService.ownedOrder`. Extract it to a shared helper, because injecting that service would be circular.
6. Throttle failed codes per session and per IP, following the `CustomerAccountRate` pattern (`customer-account/service.ts:1079, 1189`). How the storefront server passes a trustworthy client IP today was not checked.
7. Free orders (defect 5): prevented by the value and minimum rules in section 3 (percentage at most 99; fixed needs a minimum of at least value + $1.00), enforced in the service for new and edited coupons. A `FIXED` value of 0 is refused. A duplicate code returns a friendly error.

### 5.3 API contract (additive; register in `docs/platform/contracts.md`)
- Admin: `ownVendorCoupons(search, status, skip): OwnVendorCouponList!`, excluding `loyalty-v1`.
- Admin: `OwnVendorCoupon` gains `endsAt`, `timezone` and derived `state`. The create input gains `localEnd`, `timezone`.
- Admin: `editOwnVendorCoupon` gains optional `expectedVersion`, `eligibleVariantIds`, `localEnd`, `timezone`, `clearEnd`.
- Shop: `cartCoupons: [CartCoupon!]!` with `code`, `vendorId`, `vendorName`, `state` (APPLIED, MINIMUM_NOT_MET, UNAVAILABLE), `minimum`, `eligibleSubtotal`, `discount`. Loyalty rows excluded. Add it to both market allowlists (interceptor and plugin).
- Web: add coupon codes to the transport allowlist and `errors.ts`; add apply/remove to the vendor storefront API; restore vendor-cart coupons in `restart-checkout.ts`.
- Assistant register: classify the new operations in `web:docs/AI_ASSISTANT_ROADMAP.html` or `test:assistant-register` fails.

### 5.4 Usage limits (phase 5, later)
Native limits are unsafe here: Vendure rechecks them in `addPaymentToOrder`, which this platform calls after Stripe has captured, so a lost race would mean charge then refund **[C for the call order]**. Instead add a `vendor_coupon_redemption` table reserved when checkout is held, mirroring the loyalty hooks at `inventory/inventory-coordinator.ts:96, 117, 130, 179` and `financial-attribution.service.ts:117`.

## 6. Build order

| Phase | Work | Size |
|---|---|---|
| 1. API correctness | Service items 1 to 7, migration | Large |
| 2. API contract | List query, edit additions, `cartCoupons`, contracts register, Assistant register | Medium |
| 3. Web vendor | Coupon codes tab, form, disable | Medium |
| 4. Web customer | `CouponEntry` in both carts, messages, vendor-cart recovery, checkout display | Medium |
| 5. Later | Limits, start date, per-market scope, redemption counts, email code label | Large |

Phases 1 and 2 finish and are verified before 3 and 4. Do not release phase 3 without phase 4.

### Tests (database suites one at a time, never in parallel)
- `test/paid-attribution-refund/acceptance.ts` and `guards.ts`: end date, end date passing during a hold, disabled coupon in a cart, two dead codes, edit after leaving a market, joining a market later, list excludes rewards, stale version, guest apply, another guest's cart refused.
- `test/payments-stripe/phase-e.ts` (already covers sale plus coupon): sale kept below minimum; disabling mid-payment never leaves an unrefunded charge.
- `test/frontend-integration/market-storefront-run.ts`: `cartCoupons` states.
- `test/loyalty/run.ts`: stacking unchanged.
- Web: new `tests/vendor-coupons.test.tsx` modelled on `tests/product-sales.test.tsx`; extend `tests/checkout-recovery.test.ts`, `market-storefront.test.tsx`, `cart-refinement.test.tsx`.

### Manual QA on `vendure_demo_market_ops`
Apply the migration without resetting data (owner approval needed), then start with the `demo:market-operations:*` scripts.
1. As the Manna Roots Vendor, create a 10% code, and a $5 code with a $20 minimum on selected products.
2. On the vendor website as a guest: wrong code, below minimum (sale price stays), above minimum, then pay with a Stripe test card.
3. On the market with two vendors in the cart: only Manna Roots items drop in price.
4. Disable the code while it sits in a cart: the cart still works and offers Remove.
5. Refund one unit of a discounted order: the amount equals what was paid for that unit.
6. Check Finances "Discounts", the order page, the order email, and POS with the same code.

## 7. Risks

| Risk | Position |
|---|---|
| Rounding and multi-vendor carts | Exact today and covered by existing tests **[C]** |
| Coupon edited or disabled during payment | The quote is rechecked before each capture. If it changes between capture and commit, the order fails and is refunded **[C path exists, I on rarity]** |
| Fixed amount wiping out an order | Prevented by the minimum rule |
| Code guessing | One generic message, throttle, 4-character minimum |
| Reuse and code sharing | Unlimited until limits ship. End date and Disable are the controls; the form should say so |
| Preorders and market-day orders | Coupons follow the shop where the order starts. Applying a code changes the total, so the fee quote refreshes **[C: `preorder-fee.service.ts:169`]** |
| POS | Shares the same service, so end dates and disabling apply there too. Run a POS smoke check |
