# Farmerlane AI Assistant — Implementation Record

This is the single cumulative technical handoff for the AI assistant project. The canonical phase status, decisions, risks and the **action-level capability register** live in [AI_ASSISTANT_ROADMAP.html](AI_ASSISTANT_ROADMAP.html) (`script#roadmap-data`). This file holds findings, evidence, decisions, test results and the next-agent handoff. Do not create per-phase reports; add or update a section here.

**Evidence labels.** **[Confirmed]** = read in source and cited. **[Inferred]** = reasoned from confirmed facts but not directly observed. **[Unknown]** = not investigated or not resolvable statically. A permission check being present is **not** proof of tenant isolation; nothing below has been proved by testing.

**Repositories.** Frontend `E:/coding/farmers-market-platform-web` ("web"). Backend `E:/coding/farmers-market-platform` ("backend", Vendure 3.8.2 in `node_modules`). Source paths below are relative to the repo named in the prefix `web:` or `be:`. Backend plugin paths are `be:src/plugins/<plugin>/…`.

## Phase index

| Phase | Status in this file |
| --- | --- |
| P00 Map the platform and establish the capability inventory | Complete for agent deliverables; awaiting owner manual QA (section below) |
| P01–P13 | Not started |

---

# P00 — Platform map and capability inventory

Performed 2026-12-01. Static inspection only: no servers started, no database access, no browser or screenshots, no test suites run, no application code, migrations, accounts or test data changed.

## 1. Executive summary

1. **[Confirmed]** The platform exposes vendor and market-manager functionality almost entirely through the Vendure **Admin API** (397 custom GraphQL operations) used by the React SPA `web:apps/admin`. A further 72 operations are Shop API (customer, checkout, public market application). The Astro app `web:apps/storefront` is customer/public-facing and also hosts the central account origin (login, workspace choice, handoff).
2. **[Confirmed]** Tenancy is **one Vendure Channel per business**. The active business is the Channel selected by the `vendure-token` request header (`web:packages/api/src/transport.ts`); the server then resolves the single active Vendor (`platform_vendor.primaryChannelId`) or Market (`farmers_market.channelId`) from `ctx.channelId` and re-loads the caller's membership and role grants from the database on every call (`be:…/platform-identity/business-authority.ts: businessAuthority`, `tenant-access-policy.ts: TenantAccessPolicy`). Client-supplied IDs are compared with the Channel, they are not the source of tenant context.
3. **[Confirmed]** Authorization is layered: (a) `AccountSessionAccessStrategy.canAccess` replaces Vendure's role check with live business grants; (b) `BusinessApiBoundary` (global interceptor) blocks native sensitive GraphQL types for business users and wraps mutations in a membership-locked transaction; (c) resolver `@Allow(...)`; (d) per-service checks (`requireVendor`, `requireMarket`, `requireCurrentPermission`, `businessAuthority`). Layer (c) is coarse for 90 Admin operations (`Permission.Authenticated`), so for those the real control is layer (d), which differs per service.
4. **[Confirmed]** Many features are **command multiplexers** (`marketOperationsCommand`, `applicantApplicationCommand`, `complianceDocumentCommand`, `marketDayCommand`, `changeStorefrontWebsite`, …) taking `JSON` input. 469 GraphQL operations therefore understate the action count: the register records 100 named sub-actions.
5. **[Confirmed]** The register (in the HTML) contains 171 action rows (160 traced, 11 explicit unknowns) covering 354 of 469 operations. The other 115 operations were classified as out of scope for vendors/managers: 52 platform-administrator (SuperAdmin/provisioning) operations, 61 customer/checkout Shop API operations and 2 session-handoff operations. Each of the 42 vendor/market navigation items in `web:packages/admin-core/src/index.ts` is matched by the exact path (or a child path) of at least one register row; the register build fails if any is not. Account/credential actions that live outside GraphQL (central account BFF) and native Vendure settings-store operations are covered by their own rows or by section 5.5.
6. **[Confirmed]** Both editors store validated, versioned, whole-document state on the server and already provide the control points an assistant needs (draft vs publish, optimistic version checks, schema validation). Details in section 8.
7. **[Confirmed]** No fix was attempted. Section 10 lists the risks found; none has been tested.

## 2. Method and limits

- Read the roadmap JSON; extracted every GraphQL operation from backend schema fragments (`extend type Query|Mutation`) and every resolver (`@Query|@GqlQuery|@Mutation` plus `@Allow`) with a scripted scan, cross-checked against each other (469 operations, 0 mismatches after correcting for a `GqlQuery` alias and three REST `@Query` parameters in `StripeController`).
- Mapped operations to the web client by static name search (`web:packages/api/src`, `apps/admin/src`, `apps/storefront/src`, excluding the extracted schema). A reference means a client operation document exists, **not** that a UI path reaches it. Operations built dynamically (contact submissions) were handled by reading the template.
- Read in full or in the relevant part: identity/authority/session files, `market-operations` service command table, storefront appearance service, layout validation, document/finance/billing/analytics/team authority paths, route registries (`web:packages/admin-core/src/index.ts`, `VendorRoutes.tsx`, `MarketRoutes.tsx`). Existing docs were used as pointers; source was authoritative where they disagreed (e.g. docs say Vendure 3.7.3, `node_modules` and `package.json` say 3.8.2).
- Also inventoried, beyond the custom operations: the root fields of every client GraphQL document (`web:packages/api/operations/*.graphql` and inline query strings, parsed with the `graphql` package) were diffed against the custom schema, leaving only 12 native Vendure fields (section 5.5); the account BFF action list was read from `be:…/customer-account/controller.ts`; backend `@Controller` classes and Astro `pages/api/*` were listed.
- Not inspected: the React Native app `web:mobile/companion`, the Astro storefront render path, provider adapters (Stripe, Clover, Square, QuickBooks, email), the internals of the REST controllers listed in 5.5, background workers, and most service internals beyond authority checks. Three client documents with interpolated field names (settings-store reads) could not be parsed and were read by eye.

## 3. Verified architecture map

| Concern | Where (Confirmed) |
| --- | --- |
| Admin SPA (vendor, market manager, platform admin) | `web:apps/admin/src` — `AdminApp.tsx` (session, Channel token), `AdminShell.tsx` (nav), `vendor/VendorRoutes.tsx`, `market/MarketRoutes.tsx`, `management/ManagementRoutes.tsx` |
| Navigation, permission-gated routes | `web:packages/admin-core/src/index.ts` — `navigation`, `routeAllowed`, `settingsViews`, `emailViews` |
| Typed API client and GraphQL documents | `web:packages/api/src/*.ts`, `web:packages/api/operations/*.graphql`, extracted contract `web:packages/api/schema/{admin,shop}.graphql` |
| Storefront, central account origin | `web:apps/storefront` (Astro 7 SSR + React islands); API routes in `apps/storefront/src/pages/api/*` |
| Shared UI/map/theme contracts | `web:packages/ui`, `web:packages/theme` (website section contract), `web:packages/storefront-core` |
| Identity, memberships, authority | `be:…/platform-identity/` (`business-authority.ts`, `tenant-access-policy.ts`, `account-session-policy.ts`, `business-api-boundary.ts`, `business-capabilities.ts`, `permissions.ts`, `account-foundation.ts`, `business-team.service.ts`) |
| Markets, schedules, occurrences, memberships | `be:…/farmers-market/` (`api/admin-api.ts`, `services/market-domain.service.ts`, `occurrence*.ts`, `market-vendor-membership.service.ts`) |
| Applications, layouts, assignments, invoices, market day | `be:…/market-operations/` (`api.ts`, `service.ts` — `actionPermission`, `applicant.service.ts`, `market-day.service.ts`, `preparation.service.ts`, `attendance.service.ts`, `model.ts`) |
| Catalog, inventory, orders, refunds, POS | `be:…/marketplace-commerce/` (`vendor-catalog.service.ts`, `financial/`, `in-person/`, `commerce/`, `owned-admin-reads.ts`) |
| Payments (Stripe Connect, booth invoices) | `be:…/payments/` |
| Documents/compliance | `be:…/documents-compliance/` |
| Communications, email credits, notifications, billing, analytics, finance, QuickBooks, POS integration | `be:…/communications`, `billing-entitlements`, `platform-notifications`, `analytics`, `financial-reporting`, `quickbooks`, `pos-integration` |
| Platform admin | `be:…/platform-admin/` (all `Permission.SuperAdmin`) |
| Storefront website editor | backend `farmers-market/services/storefront-appearance.service.ts`, `platform-identity/website-section-contract.ts`; frontend `apps/admin/src/{VisualStorefrontEditor,WebsiteLibrary}.tsx`, `packages/theme/src/website-section-contract.ts` |
| Market layout editor | frontend `apps/admin/src/market/phase14/Layouts.tsx` + `Layout*.tsx`, `packages/ui/src/map/*`; backend `market-operations/service.ts` (`CREATE_LAYOUT`, `SAVE_LAYOUT`, …) and `model.ts: validateLayout` |

## 4. Authentication and authorization architecture

### 4.1 Identity and session (Confirmed)

- Admin and Shop APIs use separate cookies (`platform-admin-session`, `platform-shop-session`), 7-day sessions (`PlatformIdentityPlugin.configuration`).
- `AccountSessionAccessStrategy.canAccess` (`account-session-policy.ts`) rejects: invalidated/expired sessions, sessions older than 7 days, users without a verified phone identity (for non-`Public` operations), Admin-API use of a `platformShop` session, Admin-API users without an `Administrator` record, and Shop-API use of an administrator session. In the Admin API it **recomputes grants** with `currentBusinessGrants` (not the cached Role snapshot).
- Native Shop password login is disabled (`DisabledShopNativeStrategy`); customers use `PlatformShopStrategy`. A central account origin performs password/phone/email-link login and workspace handoffs (`be:…/marketplace-commerce/customer-account/`, controller `customer-account-bridge`; web `apps/storefront/src/pages/account`).

### 4.2 Active workspace and tenant binding (Confirmed)

- The browser sends `vendure-token` = Channel token (`web:packages/api/src/transport.ts`, `AdminApp.tsx`). Workspace switching (`AccountModes.tsx`; flow described in `docs/ACCOUNT_SWITCHING_AUTH_ARCHITECTURE.md`) goes through the account-origin handoff and `AdminApp` calls `platformAccountLogin`; the list of choices comes from `PlatformAccountFoundation.affiliations` (active membership + `ReadOwnVendorIdentity`/`ReadOwnMarket` grant per Channel).
- `businessAuthority(db, ctx)` requires exactly one active Vendor or Market for `ctx.channelId`, an active membership of the caller for that subject, a managed role `business-member:<membershipId>` bound to exactly that one Channel and actually assigned to the user, and intersects role permissions with `delegablePermissions`/`ownerPermissions` (`business-capabilities.ts`). Membership is locked (`pessimistic_read`) inside transactions so revocation takes effect immediately.
- `TenantAccessPolicy.requireVendor(ctx, capability, targetId?)` additionally rejects a `targetId` different from the Channel's vendor. `requireMarket(ctx, market, capability)` rejects when `market.ownerVendorId != null` (private market) or `ctx.channelId != market.channelId`.
- Examples of caller-supplied identifiers that are validated against the Channel: analytics `vendorId`/`marketId` (`analytics/api.ts: AnalyticsAuthorityService.own`), billing `subject` (`billing-entitlements/authority.service.ts: own`), applicant `vendorId` (Admin API; `applicant.service.ts: vendor()`), website `storefrontId` (`storefront-appearance.service.ts: websiteStore`), market-operations (market always derived from `ctx.channelId`, never from input: `service.ts: market()`).

### 4.3 Roles and permissions (Confirmed)

- Custom permissions are Vendure `PermissionDefinition`s (`platform-identity/permissions.ts`, `market-operations/permissions.ts`, plus billing/communications/documents/analytics definitions). Employee presets (`administrator`, `lead`, `staff`) are copied once into a managed Role; owners get all delegable permissions plus `ManageOwnPaymentAccount` and (vendors) `ManageOwnPosIntegrations`.
- Team changes are bounded by a delegation ceiling (`business-team.service.ts: validateAuthority`).
- Protected owner operations (`transferOwnership`, `deleteBusiness`, `legalIdentity`, `payoutOwnership`, `banking`, `providerOwnership`) are named in `business-capabilities.ts` and are not delegable.

### 4.4 Multi-role users (Confirmed)

One principal can hold independent Vendor and Market memberships. Grants are evaluated **per Channel**, so a multi-role user acts as exactly one business per request, selected by the Channel header and re-validated server side. Test: `be:test/market-operations/team-permissions.ts` ("same identity has independent Vendor and Market grants and cannot cross businesses"). The Shop-API applicant flow is the exception: `PlatformAccountFoundation.requireApplicantVendor` is **membership-scoped**, not Channel-scoped, so a multi-role user can apply as any vendor they hold `ManageOwnMarketParticipation` for.

### 4.5 Gate classes across the 469 operations (Confirmed, counted from source)

| API | Resolver gate | Operations |
| --- | --- | --- |
| Admin API | Permission.Authenticated | 90 |
| Admin API | Permission.Public | 3 |
| Admin API | Permission.SuperAdmin | 20 |
| Admin API | Specific permission(s) | 284 |
| Shop API | Permission.Authenticated | 32 |
| Shop API | Permission.Owner | 23 |
| Shop API | Permission.Public | 17 |
| | **Total** | **469** |


For the 90 Admin-API `Authenticated` operations, the service-level authority check **was observed** in: documents (`DocumentsComplianceService.owner`), storefront websites/appearance (`scope`), financial reporting (`owner`), preorder fee (`authority`), team (`BusinessTeamService.requireManager`), vendor tax (`requireVendor`), storefront enablement, contact submissions (`requireVendor(ctx,"crm")`), booth invoice payment and profile image (`businessAuthority`), applicant applications, market day and preparation (`PreparationService.authorize`), QuickBooks (`owner` + owner-only checks). It was **not** traced for: notification preferences and inbox internals, `ownMarketDayChecklist`, `ownMarketDayStorefront`/`setMarketDayStorefront` beyond a `currentGrants` call, and `platformAccountContexts`. Treat those as **[Unknown]**.

### 4.6 What an assistant must preserve (Inferred from the above)

The assistant must run as the human's own principal and Channel, must never accept model-supplied user/role/tenant, and must reproduce checks (a) and (b) of the layered model, not only the service check. See P01 questions.

## 5. Capability inventory findings

Register location: `capabilityAreas` in the HTML. The 24 original category rows are kept (ids unchanged); each action row has `areaId` pointing to its category and carries: route, operations with literal gate, backend owner (`Class path`), client references, sub-actions with permission, effect (`read-only`/`draft-edit`/`consequential`), confirmation (`none`/`preview-confirm`/`explicit-approval`), integration class, complexity and confidence. Statuses use only `mapped` or `not-mapped`; nothing is marked implemented or verified.

| Area id | Actor | Phase | Rows | Read | Draft | Conseq. | Unresolved |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| vendor-identity | Vendor | P07 | 8 | 2 | 3 | 3 | 2 |
| vendor-settings | Vendor | P07 | 10 | 2 | 4 | 4 | 0 |
| vendor-products | Vendor | P07 | 15 | 2 | 5 | 8 | 1 |
| vendor-markets | Vendor | P07 | 4 | 1 | 1 | 2 | 0 |
| vendor-apps | Vendor | P07 | 17 | 4 | 4 | 9 | 0 |
| vendor-documents | Vendor | P07 | 6 | 2 | 2 | 2 | 0 |
| vendor-orders | Vendor | P07 | 10 | 2 | 3 | 5 | 0 |
| vendor-reporting | Vendor | P07 | 7 | 4 | 2 | 1 | 1 |
| vendor-stores | Vendor | P09 | 8 | 2 | 3 | 3 | 0 |
| manager-markets | Manager | P08 | 5 | 1 | 0 | 4 | 2 |
| manager-schedule | Manager | P08 | 6 | 1 | 0 | 5 | 0 |
| manager-apps | Manager | P08 | 6 | 1 | 1 | 4 | 0 |
| manager-documents | Manager | P08 | 4 | 1 | 0 | 3 | 0 |
| manager-vendors | Manager | P08 | 8 | 1 | 1 | 6 | 0 |
| manager-invoices | Manager | P08 | 5 | 1 | 0 | 4 | 1 |
| manager-orders | Manager | P08 | 2 | 1 | 0 | 1 | 1 |
| manager-day | Manager | P08 | 4 | 1 | 0 | 3 | 0 |
| manager-layout | Manager | P10 | 7 | 1 | 2 | 4 | 0 |
| manager-stores | Manager | P09 | 4 | 1 | 2 | 1 | 0 |
| shared-account | Shared | P07 | 20 | 3 | 2 | 15 | 1 |
| shared-analytics | Shared | P08 | 4 | 4 | 0 | 0 | 1 |
| shared-financial | Shared | P08 | 4 | 3 | 0 | 1 | 0 |
| shared-integrations | Shared | P08 | 6 | 2 | 1 | 3 | 0 |
| edit-image | Editor | P11 | 1 | 0 | 1 | 0 | 1 |
| **Total** | | | **171** | **43** | **37** | **91** | **11** |


### 5.1 Integration classes

| Class | Rows |
| --- | ---: |
| Reusable backend operation (single call, existing validation) | 117 |
| Multi-step workflow needing orchestration | 8 |
| Frontend/redirect/OAuth/file/native flow needing a different approach | 25 |
| Needs additional security investigation before any tool | 10 |
| Not yet mapped / not exposed (explicit reason in row) | 11 |


### 5.2 Operations deliberately outside the vendor/manager register (115)

- **Platform administrator, 52** (`Permission.SuperAdmin`, `manageVendorIdentity`, `manageMarketIdentity`, `manageBillingCatalog`, `readPlatformAnalytics`): tenants, test accounts, platform Stripe, SaaS plan catalog/overrides, platform analytics, provisioning, protected ownership. Not vendor/manager actions; the assistant must not expose them.
- **Customer / checkout Shop API, 61**: carts, local and Stripe checkout, customer dashboard, follows, loyalty redemption, customer communication preferences, storefront contact submission, customer refunds. These are not vendor/manager actions.
- **Session handoff, 2**: `platformSignOut`, `exchangePlatformAdminHandoff`.

### 5.3 Unresolved or unexposed items (register status `not-mapped`)

- `vendor-identity.business-profile-edit` — Edit business name, description and contact details. No vendor-side mutation identified: the Settings profile tab exposes the profile image only (settings/ProfileImageSettings.tsx). Starting points: apps/admin/src/settings/SettingsWorkspace.tsx, the ownVendorIdentity projection, protected provisioning (platformProvisionVendor, SuperAdmin). Market names/timezone/venue are editable through configureOwnMarket.
- `vendor-identity.configure-storefront-api` — Configure vendor storefront record (API only). Gated by ManageOwnStorefront. No client reference found by static search; UI exposure Unknown. Do not assume it is a user-visible action.
- `vendor-products.coupons-api` — Create and edit vendor coupons (API only). ManageOwnCoupon. No client reference found by static search; UI exposure Unknown.
- `vendor-reporting.analytics-unexposed` — Communication analytics and current inventory analytics (API only). No client reference found by static search.
- `manager-markets.market-create` — Create a new market business. Not exposed to market managers: provisionMarket requires ManageMarketIdentity and platformProvisionMarket requires SuperAdmin (platform administrators). Vendor-owned private markets are separate (vendor-markets rows).
- `manager-markets.market-storefront-config` — Configure the market browsing storefront (API). ManageMarketStorefront. No client reference found by static search.
- `manager-invoices.invoice-reminders` — Booth invoice reminders and payment statuses. Reminder/notification automation is not traced to a specific operation in P00 (Unknown). See docs/EMAIL_SYSTEM_*.md and documents notifications.
- `manager-orders.orders-adjust` — Market-level refunds/adjustments of customer orders. No market-manager order refund/adjust operation identified in the GraphQL surface; vendor-portion refunds are vendor-gated. Unknown whether a manager UI action exists beyond reads.
- `shared-account.campaign-legacy` — Legacy create/cancel communication campaign and counts (API only). No client reference found by static search. Do not tool until UI use is confirmed.
- `shared-analytics.market-analytics-unexposed` — Market communication analytics (API only). No client reference found.
- `edit-image.reference-image-to-layout` — Create an editable layout draft from a reference image. No existing operation. Intended path: assistant produces a LayoutDefinition (native shapes only) and uses CREATE_LAYOUT + SAVE_LAYOUT. Reference-only IMAGE elements exist (referenceOnly). Net-new capability.

Operations in the register with **no client reference** (API exists; UI use Unknown, do not assume they are user-visible): `beginSubscriptionCheckout`, `cancelOwnCommunicationCampaign`, `cancelSubscription`, `completeOwnPosAuthorization`, `completeOwnStripeConnect`, `configureOwnMarketStorefront`, `configureOwnPosPolicies`, `configureOwnVendorStorefront`, `confirmOwnPosMapping`, `connectOwnPosPartner`, `createBillingPortalSession`, `createOwnCommunicationCampaign`, `createOwnVendorCoupon`, `disconnectOwnPaymentAccount`, `editOwnVendorCoupon`, `importOwnPosCatalog`, `importOwnPosCatalogItem`, `marketOfferingDomainTimeEligible`, `ownCommunicationCounts`, `ownMarketCommunicationAnalytics`, `ownMarketMembership`, `ownMarketMembershipListings`, `ownMarketMembershipOccurrencePage`, `ownMarketMembershipOfferings`, `ownMarketMembershipParticipations`, `ownOccurrenceOperations`, `ownPaidPortion`, `ownPaymentAdminAccount`, `ownPosNativeAction`, `ownVendorCommunicationAnalytics`, `ownVendorCoupon`, `ownVendorCurrentInventory`, `ownVendorEarningsPolicy`, `ownVendorMemberships`, `ownVendorStorefront`, `refreshOwnPaymentAccount`, `requestSubscriptionChange`, `retryOwnOriginalUnitRefund`, `revokeOwnPosConnection`, `revokeOwnVendorMembership`, `setOwnProductClassification`, `syncOwnPos`.

### 5.4 Multiplexed command operations

Authorization for these is per sub-action inside the service. `marketOperationsCommand` has an explicit table (`market-operations/service.ts: actionPermission`); the others check ownership/role inside their switch statements. The register build asserts that every key of `actionPermission`, every `advancedActions` entry and every action/enum value listed below appears in some row.

- `applicantApplicationCommand`
  - see operation gate + service check: SAVE_DRAFT, DISCARD_DRAFT, CONTINUE, CLAIM, SUBMIT_DRAFT, SAVE_INFORMATION_RESPONSE, SUBMIT_INFORMATION_RESPONSE, WITHDRAW
- `marketDayCommand`
  - see operation gate + service check: REQUEST, FINISH, REOPEN, RESOLVE
- `marketPreparationCommand`
  - see operation gate + service check: DECLARE, SAVE_TEMPLATE, DELETE_TEMPLATE
- `complianceDocumentCommand`
  - see operation gate + service check: EDIT, DELETE, REVOKE, SUBMIT, ACKNOWLEDGE, CREATE_REQUIREMENT, CONFIGURE_REQUIREMENT, REMOVE_REQUIREMENT, SYNC_PREVIEW, SYNC, ASSIGN, REVIEW, WAIVE, SET_AUTOMATION, SEND_EXPIRATION_NOTIFICATION, SAVE_AGREEMENT, PUBLISH_PREVIEW, PUBLISH_AGREEMENT, ARCHIVE_AGREEMENT, ASSIGN_AGREEMENT, GRANT_EXCEPTION, REVOKE_EXCEPTION
- `changeStorefrontWebsite`
  - see operation gate + service check: save, rename, delete, publish
- `marketOperationsCommand`
  - ManageOwnMarketAssignments: PREVIEW_SCHEDULE_RULE, SAVE_SCHEDULE_RULE, SCHEDULE_CHANGE, CANCEL_PARTICIPATION, REVIEW_OCCURRENCE, CONVERT_OCCURRENCE_IDENTITY, SET_PLAN, APPROVE_OCCURRENCE, ASSIGN, COPY_ASSIGNMENTS, PUBLISH_MAP
  - ManageOwnMarketApplications: CREATE_APPLICATION, SAVE_APPLICATION, CLONE_APPLICATION, PUBLISH_APPLICATION, RETIRE_APPLICATION, ARCHIVE_APPLICATION, UNARCHIVE_APPLICATION, REVIEW_APPLICATION, ACCEPT_ASSIGN, SEND_INFORMATION_REQUEST, RESOLVE_INFORMATION_REQUEST, CANCEL_INFORMATION_REQUEST, SAVE_RENTAL, SAVE_DIRECTORY, SAVE_VENDOR_NOTES, REQUEST_VENDOR_LINK
  - ManageOwnMarketBilling: ISSUE_INVOICE, VOID_REISSUE, ADJUST_INVOICE, CANCEL_INVOICE, RECORD_PAYMENT, PREVIEW_INVOICE_REFUND, REFUND_PAYMENT
  - OperateOwnMarketDay: DAY_UPDATE, CLOSE_DAY
  - ManageOwnMarketLayouts: CREATE_LAYOUT, CLONE_LAYOUT, ARCHIVE_LAYOUT, UNARCHIVE_LAYOUT, SET_LAYOUT_FAVORITE, SAVE_LAYOUT, PUBLISH_LAYOUT, RETIRE_PHYSICAL_BOOTH
- `marketAttendanceCommand`
  - see operation gate + service check: UPDATE, CORRECT, FINALIZE
- `ownEmailAutomationCommand`
  - see operation gate + service check: CREATE, EDIT, ENABLE, DISABLE, DUPLICATE, ARCHIVE

Multiplexers whose sub-actions were **not** expanded (each is a single register row/operation): `commandOwnPosDraft`, `commandOwnCloverDevice`, `commandOwnSquareTerminal`, `controlOwnCloverPayment`, `ownPosNativeAction`, `updateOwnInbox` (inbox `action`), `boothInvoicePayment` (CONFIRM | STATUS | CANCEL, noted in its row), `changeOwnEmailCampaign` (CANCEL | ARCHIVE, noted in its row).

### 5.5 Entry points outside the custom GraphQL operations

- **Native Vendure fields used by the web client (Confirmed by parsing every client document):** Admin API `me`, `getSettingsStoreValue`, `setSettingsStoreValue` (personal preferences scoped `user:<activeUserId>`: time zone, dashboard palette/layout; see `vendor-settings.preferences-settings-store`); Shop API `activeOrder`, `addItemToOrder`, `adjustOrderLine`, `removeOrderLine`, `applyCouponCode`, `removeCouponCode`, `orderByCode`, `product`, `products` (customer cart/catalog; outside vendor/manager scope). `BusinessApiBoundary` blocks business users from selecting sensitive native types (`Order`, `Customer`, `Product`, `Role`, `Administrator`, …) but the settings-store and `me` fields are not in that list (Inferred from the type list in `selectsSensitiveNativeGraph`).
- **Central account BFF (Confirmed):** `POST customer-account-bridge` (`be:…/customer-account/controller.ts`), server-only, guarded by a shared bridge key and an account-origin header; the Astro app calls it for signup, login, handoff, profile/credential changes, recovery and onboarding (case labels listed in register rows `shared-account.account-*`). Services behind it were not traced **[Unknown]**.
- **Other backend REST controllers (names only; purposes beyond the path were not inspected [Unknown]):** `saas-billing` (`billing-entitlements/http.ts`), `communications` (`communications/http.ts`), `in-person/clover/oauth`, `payments/stripe` (provider callbacks/webhooks), `storefront-context` (`platform-identity/public-storefront.controller.ts`), `pos` (`pos-integration/api.ts`), `health`.
- **Astro API routes** `web:apps/storefront/src/pages/api/*` (account, application progress/applicant, contact, customer dashboard layout/follow, loyalty, market application/day/loyalty, notifications, product search, shop, vendor application access) were listed by file name only (not read); by name they are customer/public-facing BFF routes, and only the application-flow routes may relate to vendor actions **[Unknown]**.

## 6. Reuse candidates and boundaries for assistant integration (all unverified)

**Reuse candidates through existing boundaries (Inferred; nothing here is verified safe, P02 must test each):** read operations and drafts that call `requireVendor`/`requireMarket`/`businessAuthority` and operate on the Channel's own business: catalog reads and product/variant draft creation (`enabled:false`), market/occurrence reads, application and invoice reads, finance and analytics reads (the latter validate `vendorId`/`marketId` against the Channel).

**Need extra safeguards (consequential, approval-gated by roadmap D03):** publication (`changeStorefrontWebsite` publish, `PUBLISH_LAYOUT`, `PUBLISH_MAP`, `PUBLISH_APPLICATION`, enabling a product, listing publication), outbound communication (campaign confirm/release, template publish/test send, invitations, application/invoice notices, document notices), financial effects (invoice issue/adjust/refund, order refunds, record payment, sale/coupon/price changes, tax and fee settings, subscription changes), permission changes (team invite/change, `revokeOwnVendorMembership`), and destructive actions (delete website/category/document, cancel dates, retire booth).

**Need a different integration approach:** OAuth/redirect flows (Stripe Connect, Clover, Square, QuickBooks, checkout for credits/subscriptions), multipart uploads and downloads, owner-only payment/POS/QuickBooks operations, POS terminal and native mobile handoffs, applicant `CONTINUE` (requires the Admin origin header), workspace switching (client-side Channel selection + account-origin handoff), settings-store preferences (native Vendure operations).

**Obstacles common to many tools [Confirmed]:** `JSON` inputs without a GraphQL schema contract; idempotency keys exist only on some operations (Market Day `commandKey` UUIDv4 with input hash, application `idempotencyKey`, vendor-market `key`, `generationKey`, billing `key`) while most update operations use `expectedRevision`/`expectedVersion`/`version` optimistic concurrency and many creates (`createOwnCatalogProduct`, `createOwnCatalogVariant`) show neither; several services rate-limit (documents commands 90/60 s, invitations).

## 7. Possible integration approaches supported by the current architecture (Inferred; none is decided)

1. **Authenticated GraphQL client acting as the user** — an assistant server that calls the existing Admin API with the user's session and Channel token. Reuses layers (a)–(d) unchanged; limited to what GraphQL exposes; requires a safe way to hold the user session and prevent model-chosen Channel tokens.
2. **In-process tool adapters on services** — call services such as `VendorCatalogService` directly with a `RequestContext`. Fastest, but skips `AccountSessionAccessStrategy` and `BusinessApiBoundary` unless re-implemented; several services already self-authorise, others may not.
3. **Scoped capability gate** — precedent: `ExternalCommerceGate` (`marketplace-commerce/external-commerce-port.ts`) runs catalog/inventory commands under an `AsyncLocalStorage` scope with a caller-supplied `validate`, used by POS import. A similar construct could bind an assistant run to one user+Channel. Its security depends entirely on `validate`.

Choosing among these is P01's job (roadmap decisions D01–D07 remain as written).

## 8. Editor integration findings

### 8.1 Storefront website editor (vendor and market) — Confirmed

- **Components/schema:** the supported content model is the website section contract `websiteSectionManifest` / `websiteBlockManifest` / `websitePageRules` (backend `platform-identity/website-section-contract.ts`; identical copy in `web:packages/theme/src/website-section-contract.ts` — a byte-for-byte diff showed no differences on 2026-12-01). Themes: harvest, modern-farmhouse (vendor only), editorial-market, meadow, hearth, pasture (market), bloom (vendor). Sections declare pages, themes, variants; blocks (heading, paragraph, image, button, eyebrow) have min/max and text limits; `websiteSectionLimit = 12`.
- **State:** `StorefrontWebsite` rows (`draft`, `published`, `templateConfig`, `publishedTemplateConfig`, `version`) per `Storefront`; the live site is `Storefront.liveWebsiteId` + `websitePublicationVersion`; legacy `appearanceDraft/Published` is mirrored on publish.
- **Validation:** backend `validateWebsiteDraft`, `validateWebsiteSettings`, `validateOwnerContent`, `validateSectionIdentities`, asset/product reference checks (`validateStoryAssets`, `validateFarmhouseReferences`, `validateEditorialReferences`); per `docs/market-storefronts/05_EDITOR.md` the editor runs the same schema client side (not re-verified in code).
- **Apply/save/publish:** `createStorefrontWebsite`, `changeStorefrontWebsite(action: save|publish|rename|delete)` with `version` optimistic lock and `publicationVersion` for publish. Save replaces the **whole draft**; there is no patch/batch-ops API, but the whole-document replace is already atomic and validated. Preview is a five-minute token capability (`startStorefrontPreview` → `authorizeStorefrontPreview`).
- **Consequences beyond appearance:** publish changes the public site atomically and updates featured-product flags (`featuredChanges`); delete is blocked for the live site. Market docs under `docs/market-storefronts/` are a read-only specification and must not be edited.
- **AI path (Inferred):** the assistant produces a candidate draft using only manifest-supported sections/blocks, calls `save` (draft, reversible), shows the editor preview, and requires explicit approval for `publish`. It must not generate images or edit application code (roadmap D05).

### 8.2 Market layout editor — Confirmed

- **Model:** `LayoutDefinition { pixelsPerFoot, areas[{id,name,bounds?}], elements[Geometry], background? }`. Element types `SPACE`(booth) `RECTANGLE` `CIRCLE` `TRIANGLE` `LINE` `TEXT` `IMAGE` with bounded numeric/colour/enum fields; `validateLayout` (`market-operations/model.ts`) enforces bounded ranges and colours and forbids decorative-only fields on `SPACE` elements, duplicate ids, bad colours/ranges, ≤1000 elements, ≤20 areas. Legends are `TEXT` elements with a `{{map-legend}}` template. Smart tools (`packages/ui/src/map/smart-design.ts`, `LayoutSmartTools.tsx`) generate booth rows, styles, premade decorations, legends.
- **State/versioning:** `MarketLayoutVersion` (`DRAFT`→`PUBLISHED`→`RETIRED`), `expectedRevision` on every command; saving a published or in-use version retires it and creates a new version; occurrence-specific layouts via `SAVE_LAYOUT` with `occurrenceId` (needs `ManageOwnMarketAssignments`).
- **Batch:** the whole `definition` is saved in one `SAVE_LAYOUT`; the frontend `Drawing` state with undo/redo is assembled client side and sent once, so a draft built entirely server side by an assistant is compatible.
- **Consequences beyond appearance:** `SPACE` elements create physical booth identities on save (`layoutBoothIdentities`); retired booths cannot have assignments; `SET_PLAN`, `ASSIGN`, `COPY_ASSIGNMENTS`, `APPROVE_OCCURRENCE` tie layouts to vendors, invoices and notices; `PUBLISH_MAP` creates the public snapshot; per `docs/MARKET_LAYOUT_PUBLISHING_AUDIT.md`, saving an occurrence layout refreshes an already published public map (not re-verified in code). Docs: `docs/MARKET_LAYOUT_PUBLISHING_AUDIT.md`, `MARKET_LAYOUT_SMART_DESIGN_PHASE_2.md`, `BOOTH_BILLING_BEFORE_LAYOUT_PUBLICATION.md`.
- **AI path (Inferred):** create a `DRAFT` layout (`CREATE_LAYOUT`), generate a `LayoutDefinition` out of native element types only (reference images become `referenceOnly` IMAGE elements or are discarded), `SAVE_LAYOUT`, and leave publish/plan/assign/map steps to explicit human approval. Booth assignment and invoice effects must never be implied by a decorative change.
- **Caution:** `validateLayout` accepts any `http(s)` `imageUrl` on `IMAGE` elements; whether the public projection restricts it was not checked **[Unknown]**.

## 9. Existing tests and test-data practices

- **Backend** `be:test/` (38 entries): per-plugin suites run with `ts-node` against **disposable PostgreSQL databases** created by `test/test-database.ts` (loopback only, name must match `vendure_test_[a-z0-9_]+`, refuses `vendure`, drops on success). Relevant: `market-operations/team-permissions.ts` (cross-business denial, e.g. a foreign vendor cannot update another vendor's product), `platform-identity/`, `marketplace-commerce/`, `farmers-market/`, `documents-compliance/`, `financial-reporting/`, `analytics/`, `billing-entitlements/`, `frontend-integration/`. Tests mentioning cross-tenant, foreign-vendor or IDOR cases exist in 12 backend files (e.g. `market-operations/market-discovery.ts`, `verified-relationships.ts`, `marketplace-commerce/storefront-enablement.ts`); a systematic per-operation ID-substitution suite was not found by name search **[coverage depth Unknown]**.
- **Frontend** `web:tests/` (185 entries, Vitest) plus Playwright configs (`playwright.*.config.ts`, `tests/e2e/*`) and scripted live checks (`scripts/test-*.ts`, `npm run test:live:*`). Prior-session notes record standing unrelated failures (CRLF prettier flag, some assertions out of date, `tsc` standing errors); these were not re-verified in P00 and no suite was run.
- **Persistent manual-test database** is `vendure_demo_market_ops` (see `AGENTS.md`): contains Boerne Market Manager, Manna Roots Vendor and other test accounts; must not be reset, dropped or reseeded. Demo fixtures are created through `npm run demo:market-operations:*` scripts; destructive harnesses must use the disposable mechanism, never this database.
- Roadmap principle: dedicated deterministic AI test identities must be created in `vendure_demo_market_ops` in later phases; do not curate Manna Roots or established manager accounts, and do not reuse any shared demo password (see R-12).

## 10. Confirmed risks, observations, assumptions and unknowns

None of these was tested; "Confirmed" means the code fact was observed.

| ID | Label | Finding | Where / evidence | Suggested next step |
| --- | --- | --- | --- | --- |
| R-01 | Confirmed | 90 Admin operations are gated only by `Permission.Authenticated`; when `currentBusinessGrants` throws (e.g. no membership in the target Channel) the strategy falls back to grants `[Authenticated]`, so any signed-in administrator-session user passes the resolver gate and depends on the service check. Sampled services do check (section 4.5); not exhaustively verified. | `account-session-policy.ts` (`catch { grants = [Permission.Authenticated] }`); 90 Admin operations (see register `gate` fields) | P02: audit each of the 90, add negative tests |
| R-02 | Confirmed | `SuperAdmin` bypasses business scoping: `BusinessApiBoundary` returns early and `canAccess` allows `SuperAdmin`. An assistant running in a SuperAdmin session would see native sensitive types and every business. | `business-api-boundary.ts`, `account-session-policy.ts` | P01: forbid assistant execution under platform-admin sessions or define a separate non-business mode |
| R-03 | Confirmed | Eleven resolver classes (`EmployeeTeamAdminResolver`, `PaymentsAdminResolver`, `PosAdminResolver`, `BillingAdminResolver`, `QuickBooksResolver`, `InPersonPaymentResolver`, `SquareResolver`, `CloverResolver`, `NativeMobileResolver`, `FinancialAdminResolver`, `BusinessSenderAdminResolver`) and five specific calls (`startEmailCreditPurchase`, `uploadComplianceDocument`, `complianceDocumentCommand` DELETE, `uploadOwnFinanceReceipt`, `marketOperationsCommand` REFUND_PAYMENT) are exempt from the request-level membership-locked transaction. They must self-authorise. | `business-api-boundary.ts` | P02: verify each re-checks authority after provider I/O |
| R-04 | Inferred | A direct service adapter bypasses layers (a) and (b): phone-identity and session-age rules, strategy separation, native-graph blocking and the membership lock. | `account-session-policy.ts`, `business-api-boundary.ts` | P01: decide the enforcement point |
| R-05 | Confirmed | Permission names do not match features: vendor finance **writes** require `ManageOwnStorefront` (`requireVendor(ctx,"storefront")`); market loyalty writes use `ManageOwnMarketSchedule`; market document writes need `ManageOwnMarketMemberships` and `ManageOwnDocuments`; booth schedule rules use `ManageOwnMarketAssignments`. | `financial-reporting/service.ts:148`, `market-loyalty/api.ts`, `documents-compliance/service.ts:121-160`, `market-operations/service.ts: actionPermission` | Derive assistant tool permissions from code, never from names |
| R-06 | Confirmed | Core commands take `JSON`; validation is hand-written per service, so the model-facing tool schemas must be authored (and kept in step) separately. | register `subActions` | P01/P03 |
| R-07 | Confirmed | Shop-API applicant authorization is membership-scoped, not Channel-scoped (multi-role users). | `applicant.service.ts:71-86`, `account-foundation.ts: requireApplicantVendor` | P02 test |
| R-08 | Confirmed | The website section contract is duplicated in two repos (identical today). | both `website-section-contract.ts` | Add a drift check before P09 |
| R-09 | Confirmed/Unknown | Layout `IMAGE.imageUrl` accepts any http(s) URL; public handling unknown. | `market-operations/model.ts: validateLayout` | Check `projectMap` before P11 |
| R-10 | Inferred | Untrusted third-party text reaches vendors/managers (contact messages, application answers, notifications, vendor notes, documents, storefront/product text): prompt-injection surface. | register rows `contact-messages`, `app-review`, `notifications-inbox`, `document-*` | P01 threat model, sanitised tool outputs |
| R-11 | Confirmed | Idempotency is inconsistent (section 6). Retried non-idempotent creates may duplicate or be rejected only by uniqueness. | `vendor-catalog.service.ts` inputs | P03 execution policy: add keys at the adapter |
| R-12 | Confirmed (from audit doc, not re-checked) | `docs/GITHUB_PREDEPLOY_AUDIT.md` (Nov 22 2026) reports committed backend `.env` credentials and reusable-looking frontend demo credentials, with "Hold" verdicts. Current status Unknown. | that document | AI test identities must use fresh test credentials in the disposable/persistent test DB only; never commit provider keys |
| R-13 | Confirmed | Many consequential flows are provider redirects, owner-only or device-bound (payments, POS, QuickBooks, credit checkout). | register class `frontend-redirect-or-file` | Human-complete; assistant explains/links |
| R-14 | Confirmed | `ExternalCommerceGate` is an existing non-session authorization seam into catalog/inventory services. | `external-commerce-port.ts` | Review before copying the pattern |
| R-15 | Confirmed | Some documentation is stale versus source (e.g. Vendure version in docs 3.7.3 vs installed 3.8.2). Source wins. | `package.json`, `docs/ACCOUNT_SWITCHING_AUTH_ARCHITECTURE.md` | Treat docs as pointers |
| R-16 | Unknown | `web:mobile/companion` (React Native) calls POS native handoff operations; not inspected. | `createOwnPosNativeHandoff`, `ownPosNativeAction` | P01 scope decision |
| R-17 | Unknown | Per-action role split of advanced compliance (agreements/exceptions) actions; manager invoice reminders; whether any market-manager order adjustment exists; email automation trigger/action catalog; access checks of notification preference, inbox and checklist services. | register rows marked low confidence / `not-mapped` | Follow-up reads before the owning phases |

**Assumptions:** the business model is exactly one Vendor or Market per Channel (code throws otherwise); the Admin SPA is the authoritative description of "what a user can do manually"; operations without client references are not user actions until a UI path is shown.

## 11. P01 handoff

**Read first:** the HTML roadmap JSON (P00 notes, `capabilityAreas`, `risks`, new decisions D08/D09), then this file's sections 4, 6, 7, 10.

**Exact starting points (all Confirmed to exist):**
- Enforcement points: `be:…/platform-identity/account-session-policy.ts`, `business-api-boundary.ts`, `business-authority.ts`, `tenant-access-policy.ts`; adapter-pattern precedent `marketplace-commerce/external-commerce-port.ts`.
- Command tables to model tools on: `be:…/market-operations/service.ts` (`actionPermission`, `sectionPermission`, `command`, `read`), `applicant.service.ts`, `documents-compliance/service.ts`, `market-day.service.ts`.
- Thin first-slice candidates named by the roadmap (P04): manager unpaid/overdue invoices → `ownMarketOperations(section: BILLING)` (`ReadOwnMarketBilling`, `service.ts` `read`); vendor product draft → `createOwnCatalogProduct` with `enabled:false` (`vendor-catalog.service.ts: createProduct`, `requireVendor(tx,"catalog")`). Confirm what "unpaid/overdue" means in `MarketInvoice` data before writing the tool.
- Frontend references for expected behaviour: `web:packages/api/src/market-operations.ts`, `vendor.ts`, `storefront-appearance.ts`; `web:packages/admin-core/src/index.ts` (`routeAllowed`).

**Decisions P01 must make (not made in P00):**
1. Enforcement point: user-session GraphQL client vs in-process adapters vs scoped gate (section 7); how layers (a)/(b) are preserved.
2. How an assistant request is bound to user + Channel + role snapshot and invalidated on workspace switch or permission revocation (revocation is already live in `businessAuthority`; approvals need re-authorisation at execution).
3. Whether platform-admin sessions may ever run business tools (R-02).
4. How idempotency keys and `expectedRevision` are carried through preview → approval → execute.
5. File ingestion/egress design for uploads and downloads (register class `frontend-redirect-or-file`).
6. Provider-redirect flows: human hand-off UX.
7. Tool contract schemas for `JSON` commands (R-06) and per-action risk classes (the register's `effect`/`confirmation` fields are a starting classification, not a decision).

**Open questions for the owner:** Is `web:mobile/companion` in assistant scope? Should assistant tools exist for API-only operations with no UI (list in 5.3)? Are market-manager order refunds/adjustments intended to exist (`manager-orders.orders-adjust`)? Should private vendor markets share the manager scheduling tools?

## 12. Work performed and verification results

### 12.1 Work performed

1. Read `AI_ASSISTANT_ROADMAP.html` (`script#roadmap-data`: principles, operating protocol, P00/P01 definitions, coverage placeholders, risks, decisions). No prior `AI_ASSISTANT_IMPLEMENTATION.md` existed.
2. Scripted extraction of all GraphQL operations from backend schema fragments and resolvers (469 operations) with literal `@Allow` gates, resolver classes and source files; scripted name search for client references in the web repo.
3. Read the authority, session, tenancy, command-table, editor and validation code cited above; read the route registries and navigation.
4. Authored the action register (171 rows) with a script that **rejects** any operation name not in the extracted schema, any sub-action not present in the owning service source (or `actionPermission` for `marketOperationsCommand`), any route not in the navigation/route registry, any source action (`actionPermission`, `advancedActions`, document/attendance/automation/day/preparation/applicant/website action lists) that appears in no row, and any navigation item without a row; gates and owners are copied from source, not typed by hand.
5. Updated the roadmap JSON (P00 status, 24 category rows, 171 action rows, added risks, proposed D08 / pending D09, change log, `p00Findings`) with a script that re-serialises exactly as the page's own **Download updated HTML** does (2-space JSON, `<` escaped), leaving every byte outside the data script unchanged.
6. Created this file.

### 12.2 Verification results (static; no browser, server, database or test suite)

- **Roadmap integrity (61 scripted checks, all passed):** JSON parses; the original JSON round-trips byte-identically through the serialiser before editing; bytes outside the data script are identical to the pre-edit file; script/data tag counts unchanged; `phases`, `principles`, `operatingProtocol`, `releaseDefinitions`, `statusVocabulary`, handoff fields, decisions D01–D07, the original risks and change log, and `phaseStatus` P01–P13 are deep-equal to the originals; the original 24 category ids keep their names/actors/target phases; every row has the fields the page renderer reads; actors and phases are valid; ids are unique; every action row links to an existing category; every register operation exists in the extracted schema; counters in `p00Findings` match the rows; no row claims implemented/verified; P00 `checkedManual` is empty.
- **Page script smoke test (jsdom, no browser):** the original and updated page both run with 0 script errors; the updated page renders 195 coverage rows (24 categories + 171 actions), 14 phase cards, 15 risk rows and 9 decisions, shows P00 as "Awaiting owner QA", the Manager filter shows the expected 63 rows, and the **Download updated HTML** handler produces a file. This is a script evaluation, not a visual check; layout was not examined.
- **Markdown:** no unfilled placeholders; contains sections 1–12; the P01 handoff references only files that exist; no credential-like literals.
- **Coverage cross-checks:** all 42 vendor/market navigation items in `packages/admin-core/src/index.ts` are matched by the exact path or a child path of at least one register row (strict match; an earlier parent-prefix match was too loose and was replaced after it hid four manager gaps, now filled); 354 of 469 operations appear in the register and the remaining 115 are classified as platform-admin, customer/checkout or session handoff (lists stored in `p00Findings.outOfScopeOperations`).
- **No application changes:** `git status --porcelain` was captured in both repositories before any write and again after. Backend: identical (no change). Web: the only difference is the new untracked `docs/AI_ASSISTANT_IMPLEMENTATION.md`; `docs/AI_ASSISTANT_ROADMAP.html` was already untracked and now holds the updated content. The web working tree already carried many uncommitted edits from other work; none was touched. No migrations, accounts, seed data or databases were accessed.

### 12.3 Limits of this phase

- Everything is static. No claim here has been exercised at runtime; permission checks were read, not tested, so **no security property is claimed as verified**.
- The register is bounded to what routes, client documents and resolvers reveal. Items labelled Unknown (section 10, R-16/R-17, section 5.3) remain open.
- `AI_ASSISTANT_ROADMAP.html` is untracked in git, so a pre-edit copy exists only in the agent scratchpad; commit the file after owner review.

### 12.4 Owner manual QA (not performed, left unchecked in the roadmap)

1. Open the roadmap HTML, set **Coverage** role filters (Vendor, Manager, Shared, Editor) and compare rows with the live vendor and market-manager navigation; list any missing page or action.
2. Confirm special cases: vendor-managed private markets (`vendor-markets.*`), multi-role users (`shared-account.account-contexts`, section 4.4), Market Day (`vendor-apps.market-day-vendor`, `manager-day.*`), public storefront publishing (`vendor-stores.*`, `manager-stores.*`).
3. Review the 11 `not-mapped` rows and decide whether each is out of scope, a real gap, or API-only.
