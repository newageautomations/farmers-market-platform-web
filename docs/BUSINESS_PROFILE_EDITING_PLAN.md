# Business profile editing in Settings (plan)

Status: approved by the owner on 2026-12-23 (roadmap decision D46). Phases 1 and 2 (backend) are being built first; phase 3 (web) follows once the backend is verified. Phases 4 and 5 follow.

Planned 2026-12-23 from a read-only investigation. **[C]** = confirmed in source, **[I]** = inferred, **[D]** = design choice. Paths without a prefix are in the API repository; `web:` paths are in this repository. "PI" = `src/plugins/platform-identity`.

## 0. Owner decisions (2026-12-23)

1. A business can change its own name, description and contact details in Settings, in both the vendor and the market workspace. The Assistant does not get this capability.
2. The business name can be changed once every 30 days.
3. Only the owner may rename. The owner and administrators may edit description and contact details.
4. Description and contact details appear in customer discovery (description only) and on the pages vendors and markets see about each other (all fields). Website text stays separate, so a Settings edit never changes a published page.
5. Past customer orders keep showing the current name, as today.
6. Platform administrators may override the 30 days, with a recorded reason.
7. Two businesses may share a name, as today. Only names that imitate the platform are refused.
8. The behaviour changes this needs are approved: market renaming moves from the schedule permission to the owner and the 30-day rule; the two raw storefront commands can no longer set a different display name; the Assistant's market settings tool loses `name`.

## 1. Findings that shaped the plan

1. The Assistant can already rename a market: `market.settings.update` accepts `name` and calls `configureOwnMarket` (`src/plugins/assistant/domains/manager-scheduling.ts:93-103`) **[C]**.
2. Any member with `ManageOwnMarketSchedule` can rename a market today, and the "lead" preset includes it (`PI/business-capabilities.ts:35`, `farmers-market/services/market.service.ts:27-41`) **[C]**.
3. Storefront pages show `platform_storefront.displayName`, not the business name (`PI/public-storefront.controller.ts`; `web:packages/storefront-core/src/backend.ts:120`). It is copied once, at storefront enablement (`marketplace-commerce/storefront-enablement.ts:114`), so a rename must also write it **[C]**.
4. `configureOwnVendorStorefront` and `configureOwnMarketStorefront` let storefront-permission holders set `displayName` and `routeKey` freely, which would bypass the 30-day rule. No web caller **[C]**.
5. Markets keep a copy of a linked vendor's name in `market_vendor_directory_entry.contact.businessName`. Managers cannot edit it once linked (`PLATFORM_VENDOR_DETAILS_READ_ONLY`, `market-operations/service.ts` ~1492). New booth assignments (:3588) and new booth invoices (:3921, :3968) copy from it, so without a sync a renamed vendor gets new invoices under the old name **[C]**.
6. Neither business type has a stored description or business contact record **[C]**.

## 2. Current state

| Item | Vendor | Market |
|---|---|---|
| Name | `platform_vendor.name` varchar(200), not unique (`PI/entities.ts:20`) [C] | `farmers_market.name` varchar(200), not unique (`farmers-market/entities/market.entities.ts:18`) [C] |
| Slug | `slug`, unique; set at provisioning (:21) [C] | `slug`, unique (:19) [C] |
| Channel | code `vendor:<slug>`, random token (`PI/vendor-provisioning.service.ts:78`) [C] | code `market:<slug>` (`market-provisioning.service.ts`) [C] |
| Seller | own Seller, name copied at creation (:76) [C] | one shared technical Seller for all markets: never rename it [C] |
| Storefront | `displayName`, `routeKey`, `hostname` (`PI/entities.ts:76-80`) [C] | same table [C] |
| Description | none; only website text and per-application answers [C] | none; website text only [C] |
| Contact | website contact entries (`ContactConfig`, `PI/contact-validation.ts:270`), email sender reply-to, signup draft `contactName/email/phone` (`customer-account/onboarding.service.ts:71-76`) [C] | the same, plus `venue`, `city`, `region`, `pickupInstructions` [C] |

Who edits it today:
- Vendor name: nobody after creation. Set by `provisionVendorIdentity` (`ManageVendorIdentity`), `platformProvisionVendor` (SuperAdmin, `platform-admin/api.ts:154`) or signup. Read through `ownVendorIdentity` (`PI/api.ts:60`, `ReadOwnVendorIdentity`) [C].
- Market name: Settings > Market (`web:apps/admin/src/market/settings.tsx:198`) through `configureOwnMarket`. The service checks `ManageOwnMarketSchedule`, or vendor participation for a vendor's private market (`market-domain.service.ts:51-56`) [C].
- Profile picture: Owner or Administrator role, not a permission (`PI/business-profile-image.ts:49`; `web:apps/admin/src/settings/SettingsWorkspace.tsx:169-185`). This is the pattern to copy [C].
- Website contact: the website editor. Email name and reply-to: Email settings, `ManageOwnEmailSender` (`communications/sender-identity.service.ts:93`) [C].

## 3. What a name change touches

| Area | Live or copy | On rename [D] |
|---|---|---|
| Storefront header, footer, shop, default terms | copy: `displayName` [C] | Update in the same transaction |
| Web address (`hostname`, `routeKey`, `slug`) | separate columns [C] | Never change; links and QR codes keep working |
| Vendure Channel | code from slug [C] | Leave code and token |
| Vendure Seller (vendor) | copy; no reader found in `src` [C] | Update for tidiness; never for markets |
| Stripe | `business_profile.name` sent once at account creation (`payments/stripe-transport.ts:214`); no update call in `src` [C] | Do not push. Tell the user to change it in Stripe |
| Email "From" name | copy: `communication_sender_identity.displayName`, max 80, reserved-name rules [C] | Do not change; show a reminder and link |
| Email body text | projections read names live when building the message [C] | Nothing |
| Direct email | stored `businessName` per message [C] | Keep old |
| Issued booth invoices | vendor frozen in `recipientSnapshot`; market name live (`payments/invoice.service.ts:1044`) [C] | Keep the vendor snapshot; the market name follows the rename |
| Draft booth invoices | compared with `directory.contact` on refresh (`service.ts` ~3917) [C] | Follow on next refresh, once the directory is synced |
| Customer orders and receipts | live: storefront `displayName` and `vendor.name` (`customer-relationships/projections.ts:100`, `commerce/topology.api.ts:97`) [C] | Past orders show the new name (owner decision 5) |
| Checkout terms | accepted seller name frozen [C]. A rename changes the terms token, so an open checkout gets `VENDOR_TERMS_CHANGED` and re-accepts [C] | Correct as is |
| Financial agreements, booth-card consent | name frozen inside the hashed `terms` [C] | Nothing. An unfinished offer may need a refresh [I] |
| Booth assignments, published map | `businessSnapshot`, `publicSnapshot` copies [C] | Update assignments for dates not started; the manager republishes the map. Past dates keep the old name |
| Applications, attendance, expense approvals | copies [C] | Keep old |
| Vendor flags | direct flags keyed `vendor:<id>` [C] | A rename does not escape a flag |
| Discovery and search | live SQL on `name` (`customer-account/dashboard.service.ts` ~185-215, `occurrence-catalog.service.ts:91`, `applicant.service.ts:710`) [C] | Automatic |
| Analytics, QuickBooks | no business name stored [C] | Nothing |
| Loyalty | live [C] | Automatic |
| Inbox | existing rows store sender and business name [C] | Keep old |
| Assistant context, Full access confirmation | live (`assistant/business-context.ts:153,172`; `runtime.ts:560`) [C] | Automatic. Full access then needs the new name |
| Dashboard header | loaded once into `AdminContext.name` [C] | Refresh after save |
| Provisioning retry | the vendor retry compares the current name (`vendor-provisioning.service.ts:53`), so it fails after a rename; markets compare an original-input hash [C] | Drop `name` from the vendor comparison |
| Audit | `platform_audit_record`, append-only; metadata keys matching email/phone/address/profile are refused (`PI/durable-work.service.ts:11`) [C] | See section 4 |

## 4. Backend design [D]

**Storage: one additive migration.** New table `business_profile`, modelled on `business_profile_image`:
- `vendorId` / `marketId`: exactly one set, each unique.
- `description` varchar(1000), `email` varchar(254), `phone` varchar(20), all nullable.
- `nameChangedAt` timestamptz null, `version` int, `updatedBy`, timestamps.
- No backfill. No row means "never changed", so the first change is available at once. The name stays in its existing columns.

**API: new `PI/business-profile.ts`**
```graphql
type OwnBusinessProfile { kind: String!, name: String!, description: String!, email: String, phone: String,
  version: Int!, canEdit: Boolean!, canRename: Boolean!, nameChangedAt: DateTime, nameChangeAvailableAt: DateTime, webAddress: String }
extend type Query { ownBusinessProfile: OwnBusinessProfile! }
extend type Mutation {
  renameOwnBusiness(name: String!, expectedVersion: Int!): OwnBusinessProfile!
  saveOwnBusinessDetails(input: OwnBusinessDetailsInput!): OwnBusinessProfile!   # description, email, phone, expectedVersion
}
```
- Rename and details are separate commands so a blocked name never blocks a contact edit.
- All use `@Allow(Authenticated)` plus `businessAuthority`. Members read. The owner renames (decision 3). Owner and Administrator edit details.
- `version` is 0 when no row exists.

**Shared `applyBusinessName(tx, subject, name)`**, used by `renameOwnBusiness` and `MarketService.configure`:
1. Take an advisory lock per business; lock the vendor or market row.
2. If the trimmed name is unchanged, do nothing and do not use up the 30 days.
3. Check role, validation and the 30-day window, using database time.
4. Write the name, every `platform_storefront.displayName` of that business, and the vendor's Seller name. For markets also `version++`, so an open Market form gets `STALE_DOMAIN_VERSION`.
5. Set `nameChangedAt`; write audit `BusinessNameChanged` with `previousName`, `newName`, `source`; append the outbox event.
6. For vendors, call an `afterVendorRenamed` hook. `MarketOperationsService.onModuleInit` registers it, as it does for the occurrence hooks (`service.ts` ~282). It locks linked markets in id order, updates `contact.businessName` on `LINK_VERIFIED` entries only, bumps `revision`, and updates assignment snapshots for dates not started. Do not copy email or phone: directory contact fields are used for billing.

**Name validation:** 2 to 200 characters after NFC, trim and collapsing spaces. At least one letter or number. Refuse control or invisible characters, line breaks and `< > @`. Refuse reserved platform names by reusing `reservedSenderLabel` (`communications/sender-identity-rules.ts:29`), which also catches lookalike letters. Not unique (decision 7).

**Details validation:** reuse `contactText`, `contactEmail`, `contactPhone` (E.164). Empty clears. No time limit.

**30-day rule:** `nameChangeAvailableAt = nameChangedAt + 30 days`. Refusal codes: `BUSINESS_NAME_CHANGE_TOO_SOON`, `BUSINESS_NAME_INVALID`, `BUSINESS_NAME_RESERVED`, `BUSINESS_PROFILE_STALE`. The date comes from the query, not the error. Case and punctuation changes count.

**Platform override (decision 6):** `platformRenameBusiness(kind, id, name, reason)`, SuperAdmin only. It skips the wait, does not start a new one, and audits the reason.

**Closing other paths (decision 8)**
- `configureOwnMarket`: keep `name: String!` so the contract does not break. A different name goes through the same rule and role check. Vendors' private markets (`ownerVendorId` set) are exempt: they are scheduling locations.
- Storefront commands: for non-platform callers, refuse a `displayName` that differs from both the business name and the saved value. Existing test K in `test/platform-identity/run.ts:233` renames this way and must change.
- Assistant: drop `name` from `market.settings.update`; add both new mutations and `platformRenameBusiness` to `prohibited` in `assistant/registry.ts:43`.

## 5. UI [D] (phase 3)

**Placement:** the existing Profile tab in both workspaces, inside `SettingsWorkspace` / `WorkspaceFrame`. No new tab or primitive. Panels, in order: Business name (`SettingsPanel`, icon `store`); Description and contact (`SettingsPanel`, icon `file-text`); the existing Profile picture.

**New file** `web:apps/admin/src/settings/BusinessProfileSettings.tsx`, structured like `AssistantBusinessSettings.tsx`: `Field`, `Input`, `Textarea`, `FarmstandButton`, `Alert`, `ErrorState`, `ReadState`/`useRead`, `SettingsLink`, `settings-note`. For the phone, use the approved phone input (`UI_COMPONENTS.md:2016`). For the confirmation, follow the approved dialog rules (`UI_COMPONENTS.md:1109`).

| State | Behaviour |
|---|---|
| Loading / failed | `ReadState` skeleton, then `ErrorState` with retry |
| Can edit | Input, Save disabled until changed. Note: "You can change your business name once every 30 days. Your web address stays the same." |
| Confirm | Shows old and new name and "You can't change it again until {date}." |
| Blocked | Read-only name plus "You can change this again on {date}." |
| Saved | Success alert, plus "Your email sender name and Stripe account keep the old name" with links |
| No edit right | Read-only values, "Only the owner can change the business name." / "Only an Owner or Administrator can change this." |
| Stale | Warning with Reload, as in the Assistant note |
| Invalid | Field error; typed text is kept |

- Market tab: replace the editable name in `market/settings.tsx:198` with text and a link to Profile; `configurationInput` sends `market.name`.
- Header refresh: add a callback from `AdminApp.tsx` that updates `context.name`. Do not call `refreshSession`: it clears the workspace.
- Tab visibility: `supplied.profile` (`SettingsWorkspace.tsx:108`) must also be true when the new API is present. Record the panel in `UI_COMPONENTS.md`.

## 6. Contract, tests, build order

**Contract:** additive GraphQL, plus tighter behaviour on three existing commands (approved, decision 8). Add an in-flight row to `docs/platform/contracts.md`; run `graphql:schema` and `graphql:codegen`; map the new error codes in `web:packages/api/src/errors.ts` and its transport allowlist; classify the new operations in the roadmap register (`web:docs/AI_ASSISTANT_ROADMAP.html`), or `test:assistant-register` fails.

**Tests** (one at a time, never in parallel)

| Suite | Cover |
|---|---|
| `test:platform-identity` (nearest) | roles, validation, first change, second refused, allowed after 30 days, two simultaneous renames, no-op, displayName and Seller synced, slug/host/Channel unchanged, audit, platform override, provisioning retry after rename, storefront bypass closed |
| `test:farmers-market` | `configureOwnMarket` same-name save works; changed name obeys the rule; private market exempt |
| `test:market-operations` | directory sync, new invoice uses new name, issued invoice keeps old |
| `test:assistant-register`, `test:assistant-p08` | tool no longer takes `name`; operations classified |
| Web `tests/settings-workspace.test.tsx` | states above; market name field moved (the test at :187 expects it on the Market tab) |

**Phases**

| Phase | Work | Size |
|---|---|---|
| 1 | Migration, service, name rule, storefront and Seller sync, bypasses closed, Assistant `name` removed | Medium |
| 2 | Directory and assignment sync hook | Small to medium; riskiest because of market locks |
| 3 | Web API client, Profile tab, Market tab change, header refresh | Medium |
| 4 | Description and contact shown in discovery and on business-to-business pages (decision 4) | Small per place |
| 5 | Platform override with a small admin screen | Small |

Ship 1 to 3 together: without phase 2, new invoices carry the old vendor name.
