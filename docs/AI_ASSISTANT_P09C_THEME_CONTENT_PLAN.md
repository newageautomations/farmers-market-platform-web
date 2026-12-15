# AI Assistant P09-C: theme-specific content (plan)

Status: **Built 2026-12-14 (section 10). Owner QA passed on 2026-12-14, including every retest (steps 1 to 12, retest items A to C, the editor layout, the per-message limit wording, the Start-menu focus fix, the preview scaling and the pictures of section 10.10). P09-B (images) was folded into P09-C by owner decision (section 10.10).** The plan was written on 2026-12-14 without code. No migration, and the database was only read. It builds on `AI_ASSISTANT_P09_STOREFRONT_EDITING_PLAN.md`, sections 7.1 (scope note) and 11 (what P09-A built). P09-0 and P09-A are merged: API PR 19 at `01a777b`, web PR 20 at `721499f`. **Decisions answered.** The owner approved all eight decisions in section 9 as recommended on 2026-12-14 (section 9.1). The owner approved the build on 2026-12-14; section 10 records what was built. QA uses the Manna Roots Vendor and the Boerne Market Manager accounts (section 6.5).

Read at API `01a777b` and web `721499f` (both `main`, 2026-12-14). Labels:
- **Verified**: I read it in code or measured it myself.
- **(agent)**: a read-only research agent reported it with file:line, and I did not re-read it.
- **Inferred**: reasoned from code but not run.
- **Assumed**: not checked.

Section headings say "Verified unless marked". Demo database figures come from read-only queries on `vendure_demo_market_ops` (`BEGIN READ ONLY`, rolled back), run 2026-12-14.

## 0. Constraints this plan starts from

- **D40.** Edit only inside the chosen theme, and only what the person can do in the website editor. No product cards, payment flow or theme changes.
- **The P09 plan carries forward unchanged:**
  - the drawer runs only in a verified website-editor turn;
  - proposals are R1 and write nothing;
  - the editor applies the change as one undoable step;
  - the editor autosaves before each message;
  - Publish stays native;
  - proposals stay bound to the website version (owner decision, 2026-12-14).
- **Out of P09-C (brief, D40 and owner decision 6b):**
  - product choices: Farmhouse `productIds`, Editorial `products.productIds`, and category choices;
  - photos, image alt text and image settings, which belong to P09-B.
- **`docs/market-storefronts/` and `docs/vendor-storefronts/` are read-only.** Nothing here proposes a change to them.
  - The rules that matter: native sections can be moved but not hidden or deleted (`05_EDITOR.md`); hide controls a theme cannot honour (rule 5); every setting is validated by the same schema in both repositories (rule 7); never build a second preview (rule 9).
  - I found no disagreement between these docs and the code for P09-C. The vendor `02_PAGES.md` and `04_THEMES.md` list the Farmhouse homepage natives and the shop heroes, as the code has them.

## 1. What theme-specific content exists

### 1.1 Which themes keep homepage content outside the shared contract (Verified)
- **Only two.** `validateWebsiteSettings` (API `platform-identity/storefront-website-templates.ts:72-78`):
  - returns typed settings only for `modern-farmhouse` version 2 (Premium) and `editorial-market` version 1;
  - requires `{}` for Harvest, legacy Modern Farmhouse version 1, Meadow, Hearth, Pasture and Bloom.
- **Meadow, Hearth, Pasture and Bloom** use the shared contract with different presentation. The API comment says so: "Meadow, Hearth and Pasture share the Harvest content contract; only their presentation differs" (`storefront-website-templates.ts:34`). Bloom is "the Harvest vendor contract" (`:40`). P09-A already covers them. Only the fallback read (section 4) is new for them.
- **Legacy Modern Farmhouse version 1** has no `templateConfig` and no homepage composition: `legacy-modern-farmhouse/Home.astro` has no `harvestComposition`. P09-A covers its text through the shared fields. No demo website uses it.
- **Where it is stored.** The settings are the website row's `templateConfig` (draft) and `publishedTemplateConfig` columns.
  - The editor carries them as `draft.template.settings`.
  - On save, the web client splits them off and sends `templateConfig` (web `packages/api/src/storefront-appearance.ts:650-660`, agent).
  - The API `changeWebsite` stores `row.templateConfig = settings` (`storefront-appearance.service.ts:712-716`).
- **Demo websites** (read-only, 2026-12-14):

  | Website | Theme | Owner | Live | `templateConfig` |
  | --- | --- | --- | --- | --- |
  | 21 "Farmhouse" | Modern Farmhouse 2 | vendor 26 Willow & Grain, storefront 24 | no | 2,776 chars |
  | 61 | Modern Farmhouse 2 | vendor 14 Last Watch Coffee | yes | |
  | 22 "New Premium" | Editorial, vendor | vendor 26 | yes | no composition |
  | 60 | Editorial, vendor | vendor 8 Showbread | yes | no composition |
  | 31 "Editorial preview" | Editorial, market | market 1 Bulverde, storefront 1 | no | composition saved |
  | 58 | Editorial, market | market 4 Oak Bend | yes | composition saved |

  The largest `templateConfig` is 2,776 characters.

### 1.2 Modern Farmhouse Premium (vendor only)
Shape: API `platform-identity/modern-farmhouse-settings.ts:11-67`, validator `:70-253`. The web copy, `packages/theme/src/modern-farmhouse.ts:69-166`, matches it (agent).

Field ids in the "Assistant id" column are the proposed P09-C ids (section 2.2).

| Field | Editor control (`apps/admin/src/FarmhouseEditor.tsx`) | Rendered by (`apps/storefront/src/components/modern-farmhouse/`) | Empty value shows | Assistant id |
| --- | --- | --- | --- | --- |
| `header.shopLabel`, `header.storyLabel` (60) | "Shop navigation label", "Story navigation label" (`:209-220`, Verified) | `navigation.ts:6,9` (agent) | `'The shop'`; `about.title`, then `'Our story'` (agent) | `theme.header.shopLabel`, `theme.header.storyLabel` |
| `header.message` (120), `header.overlay`, `header.logo` | **none** (Verified, `:205-221`) | **not rendered**: a grep of all of `apps/storefront/src` for `header.message` finds nothing. The only reader of `settings.header` is `navigation.ts:4`, for the two labels. The overlay is computed from the cinematic section (`layouts/SiteLayout.astro:105-110`) (all Verified) | n/a | out (decision 2) |
| `footer.invitation` (200), `footer.tagline` (300) | **none**; the Footer row is help text only (`:222-230`, Verified) | **not rendered**: no reader of the Farmhouse `footer` settings in `apps/storefront/src` (Verified by grep) | n/a | out (decision 2) |
| `pages.shopHeading` (160), `pages.shopIntroduction` (600) | "Shop settings" on the shop page (`:353-375`, agent) | `ShopHero.astro:40-41` (agent) | rendered as stored | `theme.pages.shopHeading`, `theme.pages.shopIntroduction` (page `products`) |
| `pages.storyLayout` | "Story composition" on About (`:386-412`, agent) | `Content.astro:52` (agent) | enum | `theme.pages.storyLayout` (option) |
| `pages.gallery` | "Product gallery" (`:413-437`, agent) | **not rendered**: `Gallery.astro` is imported nowhere (agent) | n/a | out (decision 2) |
| `palette` (7), `typography` (7), `scrollFade`, `homepageDesign.spacing`, `homepageDesign.typographyScale` | selects and a switch (`:236-309`, agent) | `SiteLayout.astro`, `Home.astro:31-32` (agent) | enum | `theme.palette`, `theme.typography`, `theme.scrollFade`, `theme.homepageDesign.spacing`, `theme.homepageDesign.typographyScale` |
| Six natives, in `sections[]` order: `cinematic`, `products`, `discovery`, `story`, `collection`, `invitation` | `WebsiteSectionManagement` (`:438-616`). **Natives cannot be hidden** (`canHide={(section) => 'type' in section}`, `:464`, Verified) | `Home.astro:34-208` (agent) | | `moveSection` on page `home` |
| each native's `heading` (160), `body` (1200) | "Heading", "Supporting copy" (`:479-489`, agent) | `Home.astro` (`:56-57`, `:73-74`, `:137-138`, `:164-165`, `:180-181`, `:200-201`); no fallback (agent; collection Verified `:180-181`) | rendered as stored | `theme.section:<id>.heading`, `.body` |
| `label` (80) | "Link label" (`:492-502`, agent) | rendered for cinematic, products, story, collection, invitation. **`discovery.label` is not rendered** (agent) | rendered as stored | `theme.section:<id>.label` (not discovery) |
| `destination` | `Destination` picker (`:492-502`, agent) | cinematic, products, story, invitation. **`collection` links to its first product instead** (`Home.astro:183`, Verified). **`discovery.destination` is not rendered** (agent) | `'/products'` if invalid (agent) | `theme.section:<id>.destination` (cinematic, products, story, invitation) |
| `tiles[≤3]` on discovery: `title` (100), `body` (300), `destination`, `photo` | Title, Text, Destination, photo; Add is disabled at 3 (`:531-611`, agent) | `Home.astro:77-122`. **With no tiles saved, it shows the first three categories** (`:76-96`, Verified) | category names | text by position, decision 5 |
| `photo`, tile photos, `logo` | image library, alt and crop selects | `Photo.astro` | | **P09-B** |
| `productIds` (products, collection) | product chooser (`:509-529`, agent) | `FeaturedCarousel`, collection | first four products | **out, D40** |
| library sections mixed into `sections[]` | as on every theme | theme adapters over the shared section CSS (agent) | | the P09-A section steps on page `home` |

### 1.3 Editorial Market (vendor and market)
Shape: API `platform-identity/editorial-market-settings.ts:11-43`, validator `:58-205`. The web copy, `packages/theme/src/editorial-market.ts:59-138`, has the same keys and limits (agent; the 8-product limit matches API `:187`, Verified). One difference: the web schema trims every text field (`:17`, agent), and the API does not (D8).

| Field | Editor control (`apps/admin/src/EditorialMarketEditor.tsx`, agent) | Vendor renderer (`components/editorial-market/`) | Market renderer (`components/market-editorial/`) | Empty value shows | Assistant id |
| --- | --- | --- | --- | --- | --- |
| `header.announcement` (160) | Input `:247-254` | `ShopHeader.astro:71-77` | `Header.astro:73-79` | **hidden** | `theme.header.announcement` |
| `header.shopLabel`, `storyLabel`, `contactLabel` (60) | Inputs `:255-270` | `ShopHeader.astro:33-47` | `Header.astro:37,43,53` | rendered as stored | `theme.header.<key>` |
| `header.findUsLabel` (60) | Input, hidden on markets (`:264`) | `ShopHeader.astro:41` | not used | rendered as stored | vendor only |
| `hero.heading` (160), `introduction` (600), `buttonLabel` (80) | `:355-382` | `Hero.astro:20-21,48-51` | `MarketHome.astro:112-117` | rendered as stored | `theme.hero.<key>` |
| `footer.tagline` (240) | `:422-428` | `Footer.astro:34` | `Footer.astro:38` | rendered as stored | `theme.footer.tagline` |
| `footer.shopLabel`, `storyLabel` (60) | `:429-442`, **shown on markets too** | `Footer.astro:61,69` | **not used** (market About uses `vendor.text.footerAboutLabel`'s fallback, `:75`) | rendered as stored | vendor only; market anomaly, decision 3 |
| `pages.shopHeading` (160), `shopIntroduction` (600) | "Shop settings", **vendor only** (`:445-446`, Verified) | `ShopHero.astro:26-27` | **rendered** (`shop/index.astro:130`) with **no control** | rendered as stored | vendor only; market anomaly, decision 3 |
| `homepageDesign.*` | `:276-284` | `Home.astro:40-41` | `MarketHome.astro:97-98` | enum | `theme.homepageDesign.<key>` |
| `composition` (homepage order) | `WebsiteSectionManagement` `:285-415`; **natives cannot be hidden** (`canHide`, `:339`, Verified) | `Home.astro:31-59` | `MarketHome.astro:63,101-278` | | `moveSection` on `home`; decision 4 |
| `categories.visible`, `products.visible`, `impact.visible` | set only through the homepage order panel, which never hides natives (`:296-322`, `canHide` `:339`, Verified) | | | | not offered (natives are not hidden) |
| `categories.heading`, `linkLabel`, `limit`; `products.heading`, `linkLabel` | **none** | categories and products become showcases (below) | `categories.linkLabel` and `limit` rendered (`MarketHome.astro:214,229`) | | out (decision 2) |
| `assets.*`, `impact.imageAlt`, `categories.images` | image library; "Artwork alternative text" | `Hero.astro`; `Impact.astro` (market) | | | **P09-B** |
| `products.productIds` | via showcase | | | | **out, D40** |

**Editorial reads shared fields too** (agent):
- The market homepage reads `market.text` headings and link labels for its markets, vendors and categories natives (`MarketHome.astro:129-209`). It also reads `market.heroPrimaryDestination` and the two card themes. P09-A already edits all of these.
- `editorialMarketHiddenText` hides `marketsText` and `vendorsText` (web `packages/theme/src/storefront.ts:705`, Verified). The drawer already enforces this.

**Two derived homepages** (Verified, `packages/theme/src/editorial-market.ts:248-331`):
- **Market.** Without a saved order, the natives are `hero, markets, vendors, categories, closing, impact`. The `closing` native is drawn as a Call-to-Action Banner section seeded from `market.text.closing*`.
- **Vendor.** Without a saved order, the homepage is `hero, products, categories, impact` plus a fixed closing banner. The `products` and `categories` natives are drawn as Product and Category showcase sections. These are filled from `products.productIds`, or from the first catalog products and categories when none are saved.
- **What the editor saves.** It passes this derived list to `WebsiteSectionManagement` (`EditorialMarketEditor.tsx:125-140`, Verified). Saving the order therefore stores showcase sections with catalog ids frozen in (Inferred).

### 1.4 Classification against the owner's framing
The owner said: "most of our theme specific content just consists of the same shared components with different styling on each theme. They should have similar, if not identical, structure and inputs."

**Inputs: true.** Every editable theme-specific field above is one of five input shapes the shared contract already has:
- one-line text;
- long text;
- an enumerated option;
- a destination from an allowlist;
- the order of a homepage list that mixes theme natives with ordinary library sections.

The Farmhouse natives all share one shape: `{heading, body, label, destination}`, plus a photo and visibility. That is the same shape as the shared closing invitation (`cta.heading/text/label/destination`) and the market `<native>Heading/Text/LinkLabel` keys. Editorial's named objects (`header`, `hero`, `footer`, `pages`) are plain labelled text. The library sections inside both theme homepages are the exact shared `WebsiteSection` contract, validated by the same `permitsWebsiteSectionPresentation` (`modern-farmhouse-settings.ts:205`; `website-section-contract.ts:1232-1265`).

**Rendering: partly true.**

| Block | Class |
| --- | --- |
| Library sections on both themes (Image Banner, Image Gallery, Feature Grid, showcases from `home/`; Text, Image with Text and CTA Banner as theme adapters over shared section CSS) | shared component with theme styling (agent) |
| Editorial market natives: market dates and vendor cards (`market/MarketDateList`, `market/MarketVendorCards`) | shared component with theme styling (agent) |
| Editorial vendor products and categories (drawn as `home/ProductShowcase`, `home/CategoryShowcase`) | shared component with theme styling (Verified, `editorial-market.ts:297-331`) |
| Shop body (`home/HarvestShop`) on both | shared (agent; vendor `02_PAGES.md`) |
| Farmhouse cinematic, discovery, products carousel, story, collection, invitation; header; footer; shop hero | **theme-specific markup** (agent) |
| Editorial hero, impact, shop hero, headers, footers; the market natives' surrounding markup | **theme-specific markup** (agent) |

**Conclusion: one shared step vocabulary works.** The theme-specific markup does not matter to the Assistant, because steps address inputs, not markup.

### 1.5 Differences in structure or inputs (each with how it is expressed)

| # | Difference | Where | Variant of the shared shape, or its own step? |
| --- | --- | --- | --- |
| D1 | Stored in `templateConfig`, not the appearance draft | `storefront-appearance.service.ts:712-716` | Variant: a field-id namespace `theme.` resolved against the settings |
| D2 | The homepage list is `sections[]` (Farmhouse) or `composition` (Editorial), not `harvestComposition` | `modern-farmhouse-settings.ts:45-66`; `editorial-market-settings.ts:14` | Variant: one "home list" accessor; the same `moveSection` and section steps |
| D3 | Farmhouse discovery tiles: up to 3, **with no ids** | `modern-farmhouse-settings.ts:60-65` | Variant: `theme.section:discovery.tile:<1-3>.<title\|body>` by position, text only (decision 5). No new step |
| D4 | Farmhouse destinations have their own allowlist: `/`, `/products`, product and category paths, `/about`, `/find-us`, `/contact`, `/faq`, `/policies` | `modern-farmhouse-settings.ts:95-103` | Variant: a destination field with its own choices, without product and category paths (D40) |
| D5 | The Editorial vendor homepage order is derived from the catalog when none is saved | `editorial-market.ts:277-331` | Not a step: a precondition (decision 4) |
| D6 | The Editorial market `closing` native is seeded from `market.text.closing*` **while the saved order still holds the native `{id: 'closing'}`**. Demo websites 31 and 58 hold it in a saved order. Once the editor has stored a converted Call-to-Action Banner instead, those three keys are no longer read | `editorial-market.ts:256-276`; `storefront.ts:715-721` | No new step. The read marks `market.text.closing*` `notShown` when the home list has no native `closing`, and the banner's text is then edited as a library section |
| D11 | **Shared fields these two themes never display.** P09-A's `textFields` and `optionFields` offer `home.hero.title`, `home.hero.introduction`, `home.story`, `vendor.aboutBlurb`, every `vendor.text.*` and the shared look settings on every theme. A grep of `components/modern-farmhouse` and `components/editorial-market` finds no read of `homepage.*`, `storefrontText(` or `marketText(` (Verified). The only shared homepage setting either reads is `vendor.relatedEnabled` (`editorial-market/Product.astro:98`). Market Editorial reads only `market.text` `marketsHeading`, `marketsLinkLabel`, `vendorsHeading`, `vendorsLinkLabel`, `categoriesHeading`, `categoriesText` (`market-editorial/MarketHome.astro:129-209`), `closing*` per D6, `heroPrimaryDestination` (`:115`) and the `footerAboutLabel` default (`Footer.astro:75`) (Verified). It ignores `heroPrimaryLabel`, `heroSecondaryLabel`, `footerTagline` and `heroSecondaryDestination`. Website 21 stores `homepage.title` "Good food. A little closer." next to the identical cinematic heading (demo, Verified), so a model could change the copy that does nothing | Website 21; components above | No new step. Each theme gets a **not-shown list** of shared field ids. The read marks them `notShown`, and the step engine refuses them ("this theme shows the Cinematic opening heading instead: theme.section:cinematic.heading"). Shared look settings: `layouts/SiteLayout.astro:166-169` applies `appearance.palette` only on market-only themes and Bloom, and Farmhouse uses its own palette and typography. Which of `style.palette`, `style.buttonShape`, `style.buttonHover` and `textSizes` take effect on Farmhouse Premium and Editorial is **to be listed at build step 0** (not fully traced here). Each one that does not take effect joins the list |
| D7 | Fields with a control but no rendering, or rendering but no control | sections 1.2, 1.3 | Decisions 2 and 3 |
| D8 | The web trims Editorial text and the API does not | `editorial-market.ts:17` (agent); API `:74-81` | Variant: the step engine trims Editorial values, so the server candidate equals what the editor would save (Inferred) |
| D9 | Farmhouse `storyLabel` falls back to another field (`about.title`) | `navigation.ts:9` (agent) | The fallback read reports a chain (section 4) |
| D10 | Editorial `header.announcement` hides when empty; everything else renders as stored | section 1.3 | The fallback read reports it as "hidden when empty" |

## 2. The shared step vocabulary

### 2.1 No new step kinds
P09-C adds **no step kind** to the 15 in `assistant/website-change.ts:26-27`. It adds:
- **field ids** in the namespace `theme.`, resolved by a per-theme field table against the settings;
- **a home list accessor**, so the section steps work on page `home` for both themes.

How each existing kind applies:

| Step kind | Theme use |
| --- | --- |
| `setText`, `replaceText` | `theme.header.*`, `theme.hero.*`, `theme.footer.tagline`, `theme.pages.shop*`, `theme.section:<native>.heading/body/label`, tile text |
| `setOption` | `theme.palette`, `theme.typography`, `theme.scrollFade`, `theme.homepageDesign.*`, `theme.pages.storyLayout` |
| `setDestination` | `theme.section:<native>.destination` (Farmhouse list, D4) |
| `moveSection` | natives and library sections in the theme home list |
| `addSection`, `setSectionEnabled`, `duplicateSection`, `removeSection` | library sections in the theme home list. Natives are refused, as on every theme. Showcases stay move-only |
| everything else | unchanged (other pages, contact, FAQ, policies, page switches) |

### 2.2 Field tables
- **New `themeFields(settings, target)`** in `website-change.ts`. It returns the same `TextField`, `OptionField` and `DestinationField` records P09-A uses, bound to a copy of the settings.
  - Each entry carries `page` (`home`, `products`, `about` or `settings`), a label for the card ("Homepage › Cinematic opening › heading"), its limit and its choices.
- **Only fields with an editor control and a rendering**, as tabled in sections 1.2 and 1.3. That is D40's "only what the person can do in the editor", and it means the model never changes text no visitor sees. Decision 2 confirms this narrowing of section 7.1.
- **Kind-dependent fields.** Editorial `findUsLabel`, `footer.shopLabel`, `footer.storyLabel` and `pages.shop*` are offered on vendor websites only (decision 3).
- **Limits** come from the API validators. The native validator re-checks everything (section 2.4).
- **A not-shown list per theme (D11, decision 7).** Shared field ids a theme never displays are marked in reads and refused in steps. On Farmhouse Premium and Editorial these are the shared homepage copy; on Meadow, Hearth and Pasture they are the existing hidden market texts, which the server then refuses too, instead of only the drawer.

### 2.3 What `website-change.ts` needs (plumbing, Verified as the current state)
1. **`applyWebsiteSteps(saved, target, steps)` (`:438`) takes only the appearance draft.**
   - It gains the settings: `applyWebsiteSteps(saved, settings, target, steps)` and returns `{ draft, settings, lines }`.
   - The no-change check (`:666-667`) covers both.
2. **`textFields`, `optionFields` and `destinationFields` (`:137`, `:241`, `:290`) see only the draft.** The step cases look fields up in these lists plus `themeFields`.
3. **`manualReason` (`:313-320`) refuses every id starting with `template`.** Theme ids use `theme.` and are resolved before it.
   - The rule for `template`/`templateConfig` stays, for raw paths.
   - The image rule (`/(image|Image|\.alt$|…photo|picture)/`) keeps refusing photo ids, as P09-B requires. No P09-C text id may contain those words: `theme.impact.imageAlt` is deliberately not offered.
   - The first line of `manualNotes` (`:71`), which says theme settings are not changed, is rewritten to name only products, photos and the fields of decision 2.
4. **The home list** goes behind one accessor `homeList(draft, settings, target)`. Today the homepage is assumed to be `harvestComposition`:
   - `homeHasComposition` (`:86`) returns false for both themes, so the outline says "edited by hand" (`:696`) and every home section step is refused (`:345`, `:525`);
   - `pageSections` (`:97-101`), `locate` (`:325-339`), `allSectionIds` (`:340`), `regionList` (`:343-359`) and `sectionCount` (`:371-373`) read only `harvestComposition`.

   With the accessor:
   - Farmhouse returns `settings.sections`.
   - Editorial returns `settings.composition`, or the decision 4 behaviour when none is saved.
   - The rest return `harvestComposition` as today.
5. **Section id uniqueness spans the theme home list.** The native check already does this (`validateSectionIdentities`, `storefront-appearance.service.ts:130-134`). `allSectionIds` must include the theme list, so `addSection` and `duplicateSection` refuse a clash before validation.
   - Per-type `maxInstances` and the 12-section cap are checked by the settings validators (`modern-farmhouse-settings.ts:197-202`; `website-section-contract.ts:1232-1265`). `sectionCount` counts library sections in the theme list for the early refusal.
6. **Editorial trimming (D8).** Text set on Editorial fields is trimmed before the length check.

### 2.4 Validation, binding and the candidate (Verified as the current state)
- **`validateWebsiteCandidate(ctx, websiteId, draft)` (`storefront-appearance.service.ts:693-697`) validates against `row.templateConfig`, the saved settings.**
  - It gains an optional `templateConfig` argument and passes the candidate's settings to `websiteCandidate` (`:625-648`).
  - That method already runs `validateWebsiteSettings` plus `validateFarmhouseReferences` or `validateEditorialReferences` (`:632-633`), the save path's own chain.
  - No assistant-only validator.
- **`assistantWebsite` (`:672-688`) already returns `template`, but `buildWebsiteCandidate` (`assistant/domains/website.ts:90-104`) ignores it.** It passes `website.template?.settings` into the step engine and validator.
- **Binding:**
  - `revisions.draft` (`domains/website.ts:164`) becomes `fingerprint({ draft, template })`;
  - `websiteChange.draftFingerprint` (`:161`) covers the candidate and its settings.

  A hand change to theme settings then makes an older card STALE, as a draft change does today.
- **The candidate query** (`runtime.ts:346` onwards) returns the draft with `template: { id, version, settings }`, the same shape `websiteAppearance` returns (`storefront-appearance.service.ts:521-542`).
- **Web drawer (`apps/admin/src/assistant/WebsiteAiDrawer.tsx`):**
  - `:85-86` refuses any candidate whose `template` differs from the saved one. It becomes a per-field check: refuse only changes to theme fields that have no control here (decision 2), and to market-only hidden ones.
  - `:220-227` re-attaches the saved `template` when the server's draft has none. It keeps that fallback, but prefers the server's `template`.
  - Applying, previewing and saving are unchanged. The editor already saves `draft.template.settings` as `templateConfig`, so an accepted candidate saves through the native path (agent; web `storefront-appearance.ts:650-660`).
- **The card** needs no new block. Theme lines use the existing groups: `text` for copy, `settings` for options and destinations, `structure` for order.

### 2.5 Reads
- **`read` (outline):**
  - The home page lists the theme's sections in order, with natives marked. The `note` "edited by hand" (`website-change.ts:696`) goes.
  - `fields` include the theme text ids with lengths and excerpts, and `settings` include the theme options.
  - The empty-value report (section 4) is added per field.
- **`readPage`:** `home`, `products` (shop heading) and `about` (story layout) include their theme fields. `settings` includes the theme options and Farmhouse destinations.
- **No new read tool, and no change to the caps:** outline 16,000 characters and page 10,000 characters (`websiteLimits`, `:28`). The outline's existing shortening (`full` → `lengths` → `none`, `:719-725`) still applies.

### 2.6 Per-turn limits and request-size budget
- **Limits unchanged** (`docs/platform/contracts.md`, P09-A limits row; `domains/website.ts:115,126,142`):
  - per turn: outline 2, page 3, proposal 3;
  - per proposal: 30 steps and 8,000 characters of new text;
  - the model sees at most 12 change lines.
- **Worst case today:** 302,427 B of 320,000 B (Documented, contracts.md), which leaves 17,573 B.
- **Why P09-C barely moves it** (Inferred):
  - The worst case is set by results that are capped in characters (the outline and page reads), by the proposals' new text and by history. All of those caps stay as they are. More fields only make the outline shorten sooner.
  - The growth is fixed overhead: longer `propose` and `step.field` descriptions (about 300 to 600 B), two or three website rule lines (about 400 B) and the rewritten manual note (about 0 B).
  - **Estimate: under 1.5 KB. Budget it at 4 KB**, which leaves about 13.5 KB of headroom.
- **`templateConfig` has no overall size cap** (`modern-farmhouse-settings.ts`, Verified). At the validator limits, the six natives with three tiles each, photo URLs included, come to about 76,000 characters, before any library sections (Inferred). The reads are capped, so this cannot grow a request.
- **The suite adds a maximum-size case:** a Farmhouse website with a near-maximal `templateConfig` and draft, every per-turn rate used. It asserts that the outline returns, and that the requests and the full-history request stay under 320,000 B.

## 3. Rules that stay in force
- **Natives** can be moved, never hidden, duplicated or removed. This matches both editors' `canHide` (`FarmhouseEditor.tsx:464`, `EditorialMarketEditor.tsx:339`, Verified) and the P09-A rule.
- **Showcases** stay move-only. On Editorial vendor homepages that includes the converted products and categories sections.
- **Farmhouse native `visible` flags** are not offered. The editor has no switch for them.
- **No new HTML or links.** Theme text is plain text under the same control-character rule (`modern-farmhouse-settings.ts:84-91`; `editorial-market-settings.ts:74-81`). Destinations come only from allowlists.
- **Hidden controls.** The drawer refuses theme fields the open theme or kind does not show (section 2.4).

## 4. Empty stored values and the theme defaults (the known gap)

### 4.1 The gap (Verified)
- Reads return only stored values:
  - `textFields` `get: () => obj[key] ?? ''` (`website-change.ts:140`);
  - the outline reports `chars` and `text` from it (`:701-704`);
  - `readPage` returns `value` (`:740`).
- Themes render a default when the value is empty. Example: Hearth `home.title || context.name` and `home.introduction || introduction` (`apps/storefront/src/components/hearth/Hero.astro:60,67`, Verified).
- So the model sees an empty field while the page shows text.

### 4.2 What the themes actually do (agent, spot-checked)
Three outcomes for an empty stored value:

| Outcome | Fields | Source of the text |
| --- | --- | --- |
| **Shows a default** | `homepage.title` on Harvest (vendor and market), Bloom, legacy Farmhouse, Meadow, Hearth and Pasture. Farmhouse Premium and Editorial do not show it at all (D11) | the business name (`context.name`). This is `vendorName` or `marketName`, not the website's library name (`public-storefront.controller.ts:129-132`, Verified) |
| | `homepage.introduction` | one literal per theme. Vendor Harvest, Bloom and legacy Farmhouse use `vendorHeroIntroduction` (`packages/theme/src/storefront.ts:474`). There are inline literals for market Harvest (`home/HarvestHero.astro:33`, Verified), Meadow (`meadow/Hero.astro:33`), Hearth (`hearth/Hero.astro:33`, Verified) and Pasture (`pasture/Hero.astro:35`) |
| | every `vendor.text.*` key | `storefrontTextFields[key].fallback` through `storefrontText` (`storefront.ts:380-472`, `:934-945`, Verified). `aboutHeading` is `Meet <business name>` |
| | every `market.text.*` key | `marketTextFields[key].fallback` through `marketText` (`storefront.ts:504-589`, `:674-679`, Verified) |
| | Farmhouse `header.shopLabel`, `header.storyLabel` | `'The shop'`; `about.title`, then `'Our story'` (agent) |
| | the derived page hero heading (about, contact, FAQ, policies, find-us) while `pageSections[page].before` is unsaved | `website-page-heroes.ts:84-97` (agent) |
| **Hidden when empty** | `market.pages.*.description`, `faq.description`, `policies.description`, `*.cta.text`, `vendor.aboutBlurb` (Harvest, Bloom), Editorial `header.announcement` | (agent) |
| **Not shown on this theme** | `marketsText`, `vendorsText`, `categoriesText`, `closingText` on Meadow, Hearth and Pasture; `marketsText`, `vendorsText` on Editorial market | `meadowHiddenText`, `editorialMarketHiddenText` (`storefront.ts:688-707`, Verified) |
| | the shared homepage fields of D11 on Farmhouse Premium and Editorial; `market.text.closing*` on an Editorial market whose order has no native `closing` (D6) | section 1.5 |

Everything else renders as stored: Editorial and Farmhouse content, the contact page and the About title (agent).

Market websites never carry `vendor.text`: `validateOwnerContent` rejects `config.vendor` on markets (`storefront-appearance.service.ts:150`, Verified). So the market header and footer "About" and "Our story" labels are fixed defaults there, not fields.

### 4.3 Design
- **Each read field gets at most one extra key, only when its stored value is empty:**
  - `shows: "<text>"` for a displayed default, clipped to 60 characters in the outline and given in full in `readPage`;
  - `whenEmpty: "hidden"`;
  - `notShown: true` when the theme never shows the field. That marker applies whatever the stored value is.
- **The marker sits beside the stored `value`/`chars`, which stay as they are.** The model can then tell the person "the page shows 'Boerne Farmers Market' because the heading is empty".
- **The business name is read on the server.** `assistantRows` already loads the storefront. The read needs `vendorName` or `marketName` from it (Inferred: the same join as `public-storefront.controller.ts`).
- **Fallback chains resolve on the server.** Farmhouse `storyLabel` → `about.title` → `'Our story'`.
- **Where the default literals come from: a new dependency-free module, `website-display-defaults.ts`.** The API keeps a byte-identical copy in `platform-identity/`, as `website-section-contract.ts` is kept (its header says so, web `:1`). It holds:
  - the `vendor.text` and `market.text` fallback strings;
  - `vendorHeroIntroduction` and the four market hero introductions, keyed by theme;
  - the page-hero heading defaults;
  - the Farmhouse navigation label defaults;
  - the "not shown" key lists per theme.

  Decision 6 chooses between the web importing from it (one source in the web repository) and the API only copying values.
- **Keeping the API copy in step.** Today nothing automated checks the existing byte-identical contract copy. There is only its header comment, and a grep found no parity test (Verified).
  - For the new module, the P09-C suite asserts a SHA-256 of the API file against a constant that both copies carry in their header comment.
  - Changing the web copy without the API copy then fails the API suite the next time it runs.
  - This is weaker than one shared package. It is stated so as not to overclaim.
- **The write side:**
  - The card's Before for an empty stored field shows `(theme default) <text>`, so the person sees what actually changes.
  - `replaceText` on an empty stored field is refused: "This field is empty; the page shows the theme default. Use setText."
  - A `setText` of exactly the default text is allowed. It stores the text, and the line notes "now saved instead of the theme default".
- **Every theme gets this:** Harvest (vendor and market), Bloom, legacy Farmhouse, Meadow, Hearth, Pasture, Farmhouse Premium and Editorial.

## 5. Exclusions under D40 and P09-B
- **Product choices:** Farmhouse `productIds` on products and collection; Editorial `products.productIds`; categories chosen for Farmhouse tiles (tile destinations, decision 5); Editorial category and product showcase contents. The Editorial vendor showcases stay move-only. The refusal reuses the P09-A product-content message.
- **Images (P09-B):** Farmhouse section, tile and logo photos with alt and crop positions; Editorial `assets.*`, `impact.imageAlt` and `categories.images`. These are refused with the P09-A pictures message. P09-B can later add the image slot to the same field tables.
- **Shared homepage fields the theme never displays (D11, decision 7):** refused with a pointer to the theme's own field.
- **Not offered because nothing renders them, or no control exists (decision 2):** Farmhouse `header.message/overlay/logo`, `footer.*`, `pages.gallery`, `discovery.label/destination`, `collection.destination`; Editorial `categories.heading/linkLabel/limit`, `products.heading/linkLabel`, and the market-only anomalies of decision 3.

## 6. Files, migration, suite and owner QA

### 6.1 API (`farmers-market-platform`)
- `src/plugins/assistant/website-change.ts`:
  - `themeFields`, the home list accessor and settings-aware `applyWebsiteSteps`;
  - outline and page additions;
  - empty-value markers;
  - `manualReason` and `manualNotes` updates.
- `src/plugins/assistant/domains/website.ts`: pass and bind the settings; tool descriptions; card Before text for defaults.
- `src/plugins/assistant/runtime.ts`: the candidate query returns `template`; two or three website-rule lines (theme content is editable; `shows` means a theme default).
- `src/plugins/farmers-market/services/storefront-appearance.service.ts`:
  - `validateWebsiteCandidate` takes the candidate `templateConfig`;
  - `assistantWebsite` also returns the business name.
- `src/plugins/platform-identity/website-display-defaults.ts` (new, copy of the web module).
- `test/assistant/p09c-theme-content.ts` (new) and the `package.json` script `test:assistant-p09c`.
- `docs/platform/contracts.md`: one row (the candidate query gains `template`; the read gains the empty-value markers; no GraphQL type change, because the candidate is `JSON`).

### 6.2 Web (`farmers-market-platform-web`)
- `packages/theme/src/website-display-defaults.ts` (new).
- If decision 6 is (a):
  - `packages/theme/src/storefront.ts` takes its fallback literals from the new module;
  - the four hero components import their introduction literal: `home/HarvestHero.astro`, `meadow/Hero.astro`, `hearth/Hero.astro`, `pasture/Hero.astro`.

  This is behaviour-preserving, with no markup or CSS change.
- `apps/admin/src/assistant/WebsiteAiDrawer.tsx`: the per-field theme check (section 2.4) and preferring the server's `template`.
- `apps/admin/src/assistant/website-proposal.tsx`: only if the "(theme default)" Before needs styling. Assumed not.
- No new component. No `UI_COMPONENTS.md` entry is needed (Inferred).
- After the build: the `AI_ASSISTANT_IMPLEMENTATION.md` record and section 11 of the P09 plan.

### 6.3 Migration
**None.** `templateConfig` is already a column on the website row and is written by the native save (Verified, section 1.1). There is no new table and no entity change.

### 6.4 Suite `npm run test:assistant-p09c`
Disposable database, scripted provider, **run alone and never in parallel with any other database-backed suite.** It covers:
- each step kind on a Farmhouse and an Editorial website: text, options, Farmhouse destinations, natives moved, a library section added to the theme homepage;
- refusals:
  - natives hidden or removed;
  - product ids;
  - photos and alt text;
  - fields from decision 2;
  - Editorial `findUsLabel` on a market;
  - a section id clash with the theme list;
- the validator parity: the candidate passes `validateWebsiteCandidate` with its settings, and a candidate the native save would refuse is refused;
- STALE when theme settings change between prepare and approve (any save raises the version, so this proves the end-to-end refusal, not the fingerprint on its own). A pure unit case checks that changing only `templateConfig` changes `revisions.draft`;
- the D11 not-shown list: `home.hero.title` refused on Farmhouse Premium, and `market.text.heroPrimaryLabel` refused on an Editorial market;
- the candidate query returning `template`, and refusing a mismatched reference;
- empty-value markers on Hearth, market Harvest, Meadow and Editorial, and `replaceText` on an empty field refused;
- Editorial vendor without a saved order (decision 4);
- the measured worst case with a near-maximal Farmhouse `templateConfig`, asserted under 320,000 B.

Separately, `test:assistant-tool-loading` (the website group stays under the cap). Each is run alone.

### 6.5 Owner QA checklist draft (on `vendure_demo_market_ops`)
Accounts (owner decision, 2026-12-14): the accounts the owner already uses, the **Manna Roots Vendor** (vendor 7) and the **Boerne Market Manager** (market 2, channel 26). No fixture accounts are needed. The demo websites of Willow & Grain (21, 22) and Bulverde (31) described in section 1.1 are not used.

**Setup, by hand in the editor, before step 1.** None of these websites is published or made live.
- Manna Roots, Website Library: create (or duplicate) a **Modern Farmhouse Premium** website, called "the Farmhouse website" below. In its editor add two or three discovery tiles, so steps 1 to 6 have tile text. Save draft.
- Manna Roots, Website Library: create an **Editorial Market** website, called "the vendor Editorial website". Do not touch its homepage order yet (step 8).
- Boerne, Website Library: create an **Editorial Market** website, called "the market Editorial website".
- Fill any other content a step needs with the native editor first.

1. **Farmhouse copy.** Open the Farmhouse website and Write with AI. Ask for a warmer cinematic heading and story text. Expect a card with "Homepage › Cinematic opening › heading" before and after. Preview shows it in the iframe; Accept applies it; Undo removes it.
2. **Farmhouse order.** Ask to move the story above the products. Expect a structure line, and the preview matches. Ask to hide the cinematic opening: refused, because natives cannot be hidden.
3. **Farmhouse look.** Ask for the terracotta palette and the warm typography. Expect two settings lines, both on the Farmhouse settings ("Palette", "Typography"), and the preview changes. Then ask to change the homepage hero heading the shared way ("set the homepage title"). Expect the change on the Cinematic opening heading, not on a hidden shared field.
4. **Farmhouse products and photos.** Ask to feature different products, or change the hero photo. Expect a refusal that names the editor.
5. **Farmhouse header and shop.** Ask to rename the shop navigation link and rewrite the shop page heading. Expect both lines. The shop page preview shows the new heading.
6. **Library section on a theme homepage.** Ask to add a Feature Grid below the story. Expect it on the card with starter text. Accept, then Save draft.
7. **Editorial market.** Open the market Editorial website (Boerne). Ask to move the vendors above the markets: expect a structure line (the default order is written, decision 4c). Ask for a new hero heading, a shorter footer tagline and an announcement. Expect three lines. Ask to change the shop page heading: refused or explained, per decision 3.
8. **Editorial vendor order.** On the vendor Editorial website, ask to move the categories above the products. Expect a refusal that asks you to save the homepage order once by hand (decision 4c). Move a section by hand and Save draft, then ask again: expect a structure line.
9. **Empty values (the gap).** On Boerne website 35 (Hearth), clear the hero heading by hand and send "what does my homepage heading say?". Expect the answer to name the business name the page shows and to say the stored heading is empty. Then ask to rewrite the hero introduction while it is empty. The card's Before shows "(theme default) Warm loaves…".
10. **Not-shown text.** On website 35 ask to change the markets section's supporting text. Expect the model to say Hearth does not show it, and no card for it.
11. **Stale.** Prepare a Farmhouse proposal. In a second tab change the Farmhouse palette by hand and save. Accept in the first tab. Expect "prepared for an earlier version" and no change.
12. **Publish stays native.** Nothing in P09-C publishes: no card offers to publish, and the new websites stay unpublished. Publishing is not part of this QA.

## 7. Phasing and build order
One batch, after owner approval of the decisions. Each writer owns its named files. Database-backed suites run one at a time.

| Step | Files | Check |
| --- | --- | --- |
| 0. List which shared look settings take effect on Farmhouse Premium and Editorial (D11); complete the not-shown lists | read only | none |
| 1. Defaults module (both repos) and, if 6a, the web imports | section 6.2 | web typecheck of `packages/theme` |
| 2. Service: candidate settings and business name | `storefront-appearance.service.ts` | `build:local` |
| 3. Step engine, reads, adapters, runtime rules | `website-change.ts`, `domains/website.ts`, `runtime.ts` | `build:local`, then `test:assistant-p09c` alone |
| 4. Drawer per-field theme check | `WebsiteAiDrawer.tsx` | web typecheck |
| 5. Owner QA (section 6.5) | | |

P09-B follows, with no change to this order (owner decision 15a).

## 8. Verified versus Inferred, in one place
- **Verified:**
  - the two theme shapes and validators;
  - the save and candidate chain and its `row.templateConfig` use;
  - the plumbing points of section 2.3;
  - `canHide` in both editors;
  - the Farmhouse editor's header and footer controls;
  - the collection link and the auto tiles;
  - the Editorial vendor derivation and the editor's use of it;
  - the `vendor.text`/`market.text` fallback tables and the hidden-text lists;
  - the Hearth and market Harvest hero fallbacks;
  - the shared fields Farmhouse Premium and Editorial read (D11), and that nothing renders the Farmhouse header message or footer;
  - `context.name` is the business name;
  - market drafts carry no `vendor`;
  - the demo rows.
- **(agent):**
  - most renderer file:line pairs;
  - the remaining "never rendered" findings (gallery, discovery link, Editorial headings and labels);
  - the Editorial editor's control lines;
  - the Meadow and Pasture literals;
  - the page-hero defaults.
- **Inferred:**
  - the budget delta;
  - the maximum `templateConfig` size;
  - saving an Editorial order freezes catalog ids;
  - the business-name join;
  - trimming parity;
  - that no component registry entry is needed.
- **QA accounts:** settled by the owner on 2026-12-14 (section 6.5).

## 9. Owner decisions

### 9.1 Answered by the owner (2026-12-14, relayed by the orchestrating session)
Owner's words: "Approve all eight". Every decision below is approved as recommended:
1. One shared vocabulary, no new step kinds.
2. Section 7.1 scope narrowed. Fields with no control or no rendering stay out and go to the native follow-ups.
3. (a) The Editorial market anomalies stay out and become native follow-ups.
4. (c) The default order is written for markets. Vendors need one manual save of the order first.
5. (a) Farmhouse discovery tiles: title and text by position 1 to 3 only.
6. (a) A shared defaults module, byte-identical in both repositories, with a hash check in the suite.
7. Yes: edits to shared fields a theme never displays are refused. This changes P09-A on Farmhouse Premium and Editorial.
8. Yes: the empty-value write behaviour of section 4.3.

The build was approved on 2026-12-14 (section 10). On the same day the owner settled the QA accounts: Manna Roots and Boerne, with new websites that are not live (section 6.5).

### 9.2 The decisions as put to the owner
1. **One shared step vocabulary.** Add no step kind. Theme content uses the existing 15 kinds through `theme.` field ids and a home list accessor.
   - **Recommendation: yes.**
2. **Narrow section 7.1 to what the editor offers and the site shows.** Section 7.1 listed the Farmhouse header message and the footer invitation and tagline. These have no editor control and are not rendered. The same goes for `pages.gallery`, the discovery link, the collection destination, and the Editorial category and product headings, link labels and limit.
   - **Recommendation: leave them out.** Changing text nobody sees, or that the editor cannot change, breaks D40's "only what the person can do in the editor".
   - The inconsistencies are listed as native follow-ups, which the owner may fix separately.
3. **Editorial market anomalies.**
   - The shop page heading and introduction are rendered on market sites with no editor control.
   - The footer shop and story labels have a control on markets but are not rendered.
   - (a) Leave both out of P09-C and record them as native follow-ups. (b) Add a native shop-settings control for markets in this batch.
   - **Recommendation: (a).**
4. **Editorial homepage order when none is saved.**
   - (a) The server writes the default order as native ids when a structure step needs it. On a vendor website that is `hero, products, categories, impact` plus the fixed closing banner, ported into the defaults module; on a market it is the six market natives. This freezes no product ids, because natives are converted at render time.
   - (b) Refuse homepage structure steps until the person saves the order once by hand in the editor.
   - (c) (a) for markets, (b) for vendors.
   - **Recommendation: (c).** The market default has no catalog input and matches demo websites 31 and 58. The vendor default would store a different form from the one the editor saves (natives instead of showcases); it should render the same, but that is Inferred, not checked.
5. **Farmhouse discovery tiles.** Tiles have no ids.
   - (a) Edit the title and text of saved tiles by position (1 to 3) only. Adding, removing, reordering and destinations (category links) stay manual.
   - (b) Leave tiles out entirely.
   - **Recommendation: (a).** With no tiles saved, the page shows category names, which the read reports as a theme default.
6. **Where the theme default text lives.**
   - (a) A new shared module, byte-identical in both repositories. The web's tables and the four hero literals import from it, so the storefront and the Assistant can never disagree.
   - (b) The API holds a copy of the values only, and the storefront is unchanged.
   - **Recommendation: (a).** It touches five web files, with the same text and no markup change. The API copy is checked by a hash assertion in the P09-C suite (section 4.3). (b) drifts silently.
7. **Shared fields a theme never displays (D11).** On Farmhouse Premium and Editorial, the read marks shared homepage fields these themes ignore as not shown, and proposals for them are refused with a pointer to the theme's own field. This also changes P09-A behaviour on those two themes. Today the Assistant can edit those invisible fields.
   - **Recommendation: yes.**
8. **Empty-value write behaviour.**
   - The card's Before shows "(theme default) <text>".
   - `replaceText` on an empty field is refused with a pointer to `setText`.
   - Setting a field to exactly the default stores it.
   - **Recommendation: yes, as section 4.3 describes.**

### Native follow-ups found (not P09-C; for the owner to schedule)
- Farmhouse `header.message`, `footer.invitation` and `footer.tagline` are validated and stored but have no control and no rendering. `pages.gallery` is stored but its renderer is never imported (agent).
- Farmhouse collection "Link label" links to the first product, ignoring its `destination`. The discovery link label and destination are not rendered.
- Editorial market: the shop heading has no control; the footer labels' control has no effect.
- Dead components, never imported: `modern-farmhouse/Shop.astro`, `Gallery.astro`, `editorial-market/Shop.astro`, `ShopCategories.astro`, `editorial-market/Header.astro` (agent).

## 10. What was built (P09-C, 2026-12-14)

Built as approved (section 9.1), in the section 7 order. API branch `claude/p09c-theme-content` (cut from API `main` at `01a777b`), web branch `claude/p09c-theme-content-plan`. Not pushed, no PR. No migration. `vendure_demo_market_ops` was only read (step 0 and section 6.5 records). Paths without a prefix are in the API repository.

### 10.1 Step 0: shared look settings on the two themes (Verified)
The editor hides its shared Appearance, Header and Footer rows whenever the draft carries theme settings (`web:apps/admin/src/VisualStorefrontEditor.tsx:2050-2061`). Result, which feeds the not-shown list (`notShownReason` in `src/plugins/assistant/website-change.ts`):

| Shared setting | Modern Farmhouse Premium | Editorial Market |
| --- | --- | --- |
| `style.palette` | no control; the Farmhouse presentation sets its own `--brand-*` colours (`web:packages/theme/src/farmhouse-presentation.ts:64-87`). **Not shown** | no control in the Editorial editor. **Not shown** |
| `style.buttonShape` | offered (`web:apps/admin/src/FarmhouseEditor.tsx:319-334`) and used (`--ui-button-radius`, `farmhouse-v2.css`). **Kept** | no control. **Not shown** |
| `style.buttonHover` | offered (`FarmhouseEditor.tsx:335-345`). **Kept** | no control. **Not shown** |
| homepage `textSize:` areas (hero, featured, about, closing, footer, related; market markets, vendors, categories) | no control (template filter; `marketAppearanceFields` `!editorialTemplate`, `VisualStorefrontEditor.tsx:972`). **Not shown** | same. **Not shown** |
| page text sizes (`find-intro`, `find-cta`, `story-cta`, `story:*`) | page settings, unchanged | unchanged |

Market Editorial keeps `marketsCardTheme`, `vendorsCardTheme` (`VisualStorefrontEditor.tsx:933-941`) and `market.heroPrimaryDestination` (`:787`). `SiteLayout.astro:166-169` applies `data-theme-palette` only on market-only themes and Bloom. No choice outside the approved decisions was needed.

### 10.2 What changed
**API** (`farmers-market-platform`):
- `src/plugins/platform-identity/website-display-defaults.ts` (new, decision 6): the text a theme shows for an empty field. It is byte-identical to the web copy, and the suite checks a SHA-256 and the bytes.
- `storefront-appearance.service.ts`: `assistantWebsite` also returns `businessName` (vendor or market name, as the storefront shows it). `validateWebsiteCandidate(ctx, websiteId, draft, templateConfig?)` validates the candidate's own theme settings when given and returns `{ candidate, settings }`. It still writes nothing.
- `assistant/website-change.ts`:
  - `theme.*` field ids, as the same text, option and destination records P09-A uses (decision 1). Farmhouse:
    - header shop and story labels;
    - shop heading and introduction;
    - each native section's heading, supporting copy and link label (no discovery link);
    - discovery tile title and text by position 1 to 3;
    - the links of cinematic, products, story and invitation;
    - palette, typography, scroll fade, story layout, and homepage spacing and type scale.
  - Editorial:
    - the announcement, header labels (Find Us on vendors only), hero heading, introduction and button label, and footer tagline;
    - the footer labels and shop heading and introduction on vendors only (decision 3a);
    - homepage spacing and type scale.
  - Editorial text is trimmed as its editor trims it.
  - The theme's homepage list (Farmhouse `sections`, Editorial `composition`) is presented to the steps as the homepage list. Natives can be moved but not hidden or removed, and library sections can be added.
    - A market Editorial website without a saved order gets the default order, which is written only when a step changes it (decision 4c).
    - A vendor Editorial website without a saved order is refused with "Save the homepage order once by hand".
  - `notShownReason` refuses shared fields the theme never displays (decision 7, step 0 above). It also covers Meadow, Hearth and Pasture heading-only market text and the Editorial market anomalies.
  - `emptyDisplay`, and the empty-value write behaviour (decision 8):
    - reads mark an empty field with `shows` (the default text) or `whenEmpty: "hidden"`;
    - `replaceText` on an empty field with a default is refused with a pointer to `setText`;
    - the card's Before shows `(theme default) …`;
    - setting exactly the default stores it, with the note "Now saved instead of the theme default".
  - Product choices (`productIds`, Editorial products and categories, tile destinations) and pictures keep the P09-A refusals.
- `assistant/domains/website.ts`:
  - reads and proposals pass the theme settings and business name;
  - the candidate is validated with its settings;
  - new `websiteFingerprint(draft, settings)` binds a proposal to the draft and theme settings, so a theme-settings save makes it `STALE`;
  - new refusal texts `INVALID_WEBSITE_TEMPLATE_SETTINGS` and `INVALID_WEBSITE_COMPOSITION`.
- `assistant/runtime.ts`: the candidate query compares `websiteFingerprint` and returns the candidate's `template` with the new settings. The website rules name `theme.*` ids, `notShown` and `shows`.
- Tests: `test/assistant/p09c-theme-content.ts` (`test:assistant-p09c`).

**Web** (`farmers-market-platform-web`):
- `packages/theme/src/website-display-defaults.ts` (new, the canonical copy). `storefront.ts` takes every text fallback, the hero introductions, the Farmhouse navigation defaults and the not-shown key lists from it, and `website-page-heroes.ts` takes the page hero headings from it.
- `apps/storefront/src/components/home/HarvestHero.astro`, `meadow/Hero.astro`, `hearth/Hero.astro`, `pasture/Hero.astro` and `modern-farmhouse/navigation.ts` import their defaults instead of repeating the text. The rendered text is unchanged.
- `apps/admin/src/assistant/WebsiteAiDrawer.tsx`: the blanket refusal of any theme-settings change is replaced by a check of the settings that stay hand edits: pictures, products, categories, and the settings with no control or no rendering (`handEditedThemeSettings`). The drawer keeps the candidate's own `template` and falls back to the saved one.

### 10.3 Checks
All run on 2026-12-14. Each database-backed suite ran alone, with no other suite running.
- API `npx tsc --noEmit` and `npm run build:local`: pass.
- `npm run test:assistant-p09c`: **pass** (9 PASS lines, disposable database dropped; final run after the last suite additions). It covers:
  - the defaults module SHA-256 and byte equality with the web copy (run with `WEB_REPO` pointing at the web worktree);
  - the fingerprint unit check;
  - Farmhouse reads, every theme step kind and the candidate query with settings;
  - native save of the candidate (validator parity);
  - the refusals: natives, product content, tile destinations, pictures, decision-2 fields, D11 shared fields, raw settings, choices, length, id clash;
  - Editorial: the vendor order refused until saved by hand, then moved after a native save of the order; trimming; the market anomalies and D11 refused; the market default order written;
  - empty-field markers on Harvest, Hearth and Meadow, `replaceText` refused, and setting exactly the default;
  - `STALE` after a theme-settings save, and after a settings-only change at the same version (raw SQL), from both the candidate query and the approval.
- Measured Farmhouse website turns at every per-turn rate. The draft is 79,495 characters and the theme settings 12,930 characters, both in 3-byte text. Each worst case is taken with a full history and a maximum-length message, against the 320,000 B cap:
  - rewriting the theme sections: 288,452 B;
  - P09-A's FAQ shape (page reads and three 30-answer proposals) on the same website: **308,252 B**, the P09-C worst case.
- `npm run test:assistant-p09a`: pass after one expected change: the `templateConfig` refusal now reads "Theme settings are addressed by the theme.* field ids…", and the test's expected wording was updated. Its measured worst case is now **303,934 B** (was 302,427 B), because the website rules gained one line.
- `npm run test:assistant-tool-loading`: pass. Worst case: full market registry on the layout editor, 285,618 B at 16,000 output tokens (cap 320,000 B). Website editor turn: first request 15,724 B.
- `npm run test:assistant-register` (with `ASSISTANT_ROADMAP` pointing at the web worktree): exactly the 7 standing mismatches (two Stripe Connect operations and five unclassified native operations); none concerns websites.
- Web:
  - **Typecheck of the touched files:** no errors in them. This used a scratch tsconfig mapping `@market/theme` to the worktree, because the worktree's `node_modules` junction resolves workspace packages to the main checkout. The root `tsc` reports 67 errors, all in files this change does not touch. The `.astro` changes are import-only. `astro check` could not run in the worktree because no environment variables are set; the imported names were checked by hand.
  - ESLint on the touched TypeScript files: clean.
  - Prettier: the touched files are formatted. `HarvestHero.astro` was already unformatted on `main` and was left as it was apart from the change.
- No browser checks, screenshots or new web tests, as instructed.

### 10.4 Differences from the plan
- The discovery tiles have no ids, so their title and text are addressed by position (decision 5a). A proposal cannot add or remove tiles.
- Not-shown fields are listed once per read (`notShown: { ids, note }`, in the outline and in each page read) and left out of the field lists, instead of a `notShown: true` marker on each field (section 4.3). This keeps the outline under its 16,000-character cap.
- With no discovery tiles saved, the outline notes on the section that the page shows the first three product categories; there is no tile field to mark.
- The Farmhouse fields with no control or no rendering (decision 2) are refused as unknown field ids rather than with a separate message; they are absent from every read.
- An Editorial vendor homepage without a saved order lists no sections. A section step there says the section is unknown and adds the pointer to save the order once by hand.
- On the test fixture the Farmhouse outline lists no `vendor.text.*` ids: P09-A offers them only when the draft has a `vendor` object (`website-change.ts:331`), and the Farmhouse starter has none. A Farmhouse draft that has one gets them as not shown, and the step engine refuses them either way.
- Reads show at most 60 characters of a default in the outline (`shows`, clipped with "…") and the whole default in the page read.

### 10.5 Owner QA
Section 6.5, steps 1 to 12, on `vendure_demo_market_ops`, signed in as the Manna Roots Vendor and the Boerne Market Manager, after the setup in section 6.5 (a Farmhouse and an Editorial website for Manna Roots and an Editorial website for Boerne, none live). **Deployment for QA:** these branches must first be merged into, or checked out in, the main checkouts, by the owner or the orchestrating session. The demo servers run from the main checkouts, and the web worktree resolves `@market/*` to the main checkout's packages, so QA cannot run from the worktrees. Then restart all four demo processes (`demo:market-operations:serve`, `worker`, `admin`, `storefront`). There are no other prerequisites.

### 10.6 Owner QA results and fixes (2026-12-14)
The owner passed steps 1, 2, 3, 7, 8, 10, 11 and 12. Fixed on both branches:

- **Step 5, a refined proposal dropped a pending line.**
  - **Cause (Verified):** a card the person has not accepted is not in the saved draft. Each proposal is applied to the saved draft (`domains/website.ts`, `buildWebsiteCandidate`), and later turns carry only the conversation's text, not tool calls (`runtime.ts`, `history`). So the model had no ids or steps for the earlier card. The rules also told it to "propose only what is still needed", while the tool said "propose again in full". The new card held only the new heading.
  - **Fix:** the reference block now carries `website_editor.pending`. This is the newest proposal of the conversation whose website version is unchanged (pending, or approved but not yet saved), with its id, summary and each step's kind and target id (`pendingWebsiteProposal`). `propose` takes `refines` (that id): its stored steps are applied first, and a step on the same field, section, page or item replaces the carried one. `withdraw` drops carried steps.
  - Carrying depends only on the earlier card's owner, tool, website and stored steps, so approving the new card does not depend on the earlier card's status. The rules now say to describe only what the returned card lists.
- **Step 6a, editing a section that a pending card adds.**
  - **Cause:** the same as step 5. The model could not address a section that exists only in a pending card.
  - **Fix:** `refines` applies the card's `addSection` first, so the follow-up's steps can address the new section by `section:<id>.…` (a new section's id is `<type>-<newId>`). The reference lists the Feature Grid starter item ids.
- **Step 6b, "at most 2" features.**
  - **Cause (Verified):** the Feature Grid starts with two features (`website-section-contract.ts` `feature-grid` defaults). The step engine had no way to add, move or remove a feature: `list` accepted only FAQ, policies, contact and form. So the model could only rename the two starters.
  - The editor's limit is 6: `limits.items: 6`, validator `uniqueItems(c.items, 6, …)`, and the editor's add button is disabled at 6 (`HarvestSectionEditor.tsx:491`).
  - **Fix:** `addItem`, `moveItem` and `removeItem` take `list: section:<id>` for a Feature Grid, up to the manifest limit, and the new id is `feature-<newId>`. The outline lists each grid's feature count and list id.
- **Step 9, empty hero shows nothing.**
  - **Cause (Verified):** the Modern Farmhouse cinematic rendered `section.heading` raw (`modern-farmhouse/Home.astro`). The Editorial hero rendered `settings.hero.heading` raw (`editorial-market/Hero.astro`), unlike the market themes, whose title falls back to the name (`docs/market-storefronts/03_STRUCTURE_CONTRACT.md`, Hero).
  - **Fix:** an empty heading shows the business name (`context.name`). The vendor and market Editorial homepages pass `name`; Market Day passes its own heading. The read reports `shows: <business name>` for `theme.section:cinematic.heading` and `theme.hero.heading`.
  - The name is not a constant, so the shared defaults module and its hash are unchanged.
  - **Not changed (a choice for the owner):** an empty introduction or body still shows nothing. A default text would need owner approval.
- **Step 4, featured products and categories by name:** see 10.7.

### 10.7 Addendum: featured products and categories by name (owner QA step 4)
**Owner decision (2026-12-14):** this narrows D40's product-choice exclusion. "Not being able to change photos is fine, but i would like it to be able to change the featured products / categories. These can be deleniated by name, the AI doesnt havve to read the image." Photos stay with P09-B. The Assistant offers only what the person could pick by hand, from the editor's own choice lists, and passes the editor's own validation.

**What the editor lets a person pick (Verified by reading; file:line from the research pass):**

| Choice | Where | Choice list | Limit | Server check |
|---|---|---|---|---|
| Farmhouse `products` and `collection` `productIds` (vendor only) | `FarmhouseEditor.tsx:509-529`, dialog `:617-699` | Own products, enabled, not deleted, in the channel (`StorefrontAppearanceService.products`, `storefront-appearance.service.ts:363-387`). The dialog loads the first 100 by name and searches only those | 12, unique; empty = catalog selection | `service.ts:190-211` |
| Farmhouse discovery tile destinations | `FarmhouseEditor.tsx:559-572` | Fixed pages, own product pages, and every active platform category (`productCategoryHierarchy`), not only the vendor's | 3 tiles | Shape only (`modern-farmhouse-settings.ts:95-103`) |
| Library Product Showcase `productIds` (vendor themes, Home and About) | `HarvestSectionEditor.tsx:512-584` | Same product list, searched on the server | 8 | `service.ts:156-166`, which also requires an enabled variant priced in the channel currency |
| Library Category Showcase `categoryIds` (same) | same | The vendor's own non-empty categories, minus hidden ones (`showcaseCategories`, `service.ts:359-362`) | 8 | same |
| Editorial vendor homepage products and categories | Shown in the editor as the showcase sections above (`editorial-market.ts:297-331`) | as above | 8 | as above |
| Harvest and Bloom vendor `featuredIds` | `StorefrontAppearance.tsx:697-805` | Same product list, searched on the server | 3; empty = automatic | `service.ts:634-646` |
| Market websites | None. Showcases are not offered on markets (`permitsMarketWebsiteSection`), Editorial `products` is forbidden for markets (`service.ts:231`), and market categories and vendors are live data | – | – | – |

**Not offered (no hand control, so not pickable):** Editorial `products.productIds`, `categories.limit` and `categories.images` (photos). `categoryPresentation` (category order, visibility and pictures) is not a featured choice and stays manual unless the owner says otherwise.

**Proposed design (needs no owner choice):**
- One new R0 lookup per business kind (vendor only in practice): search the caller's own choosable products or categories by name, returning at most 20 matches as `{ id, name, slug }`. The editor's list sorted by name. A rate per turn keeps request sizes bounded. Reads show the chosen items by name, never by image.
- New steps reuse `setOption`-style ids with a list value (`theme.section:products.productIds`, `section:<id>.productIds`, `section:<id>.categoryIds`, `vendor.featuredIds`). They are checked against the same list the picker uses, at the editor's limits, and validated by the native save chain.
- When two products share a name, the Assistant asks which one, showing the slug.
- The drawer's hand-edit locks on these ids are lifted (`WebsiteAiDrawer.tsx` `handEditedThemeSettings`); photo locks stay.

**Answered by the owner (2026-12-14, relayed by the orchestrating session): "Yes, use defaults".** The four choices below are settled as proposed: 1, offer exactly what each choice's save accepts; 2, include the Farmhouse discovery tiles, offering only the vendor's own categories that have products plus the fixed pages; 3, search the whole own catalog; 4, `categoryPresentation` stays manual.

**The choices as put to the owner:**
1. **Products without a priced variant.** The showcase picker lists products that the showcase save then rejects (no enabled variant priced in the channel currency). Farmhouse and `featuredIds` accept them. Proposed: on each choice, offer exactly what that choice's save accepts.
2. **Farmhouse discovery tiles.** These are the Farmhouse's featured categories, but the editor offers every active platform category, including ones where the vendor has no products, which would show an empty list. Proposed: include the tiles and offer only the vendor's own non-empty categories plus the fixed pages. Alternatively, mirror the editor exactly.
3. **More than 100 products on Farmhouse.** By hand, the Farmhouse dialog can reach only the first 100 products by name. Proposed: the Assistant searches the whole own catalog, as the showcase picker does.
4. **`categoryPresentation`** (category order and visibility on Harvest and Bloom vendor sites). Proposed: leave it manual.

**Built (2026-12-14).** The design changed from the proposal in one way: no new tool. The choice lists are two more pages of the existing `readPage` (`catalog` with an optional `search`, and `categories`), so the tool set and the registry are unchanged. The rest:

- **API `StorefrontAppearanceService.assistantChoices`.** It returns the names of the given own products (own, enabled, not deleted, in the channel, as Farmhouse and featured products save them), the products a showcase accepts (an enabled variant priced in the channel currency), and the vendor's own categories with products. It returns null for a market.
- **Step engine `website-change.ts`:**
  - `choiceFields`: Farmhouse `theme.section:products|collection.productIds` (12; empty = the catalog selection), Harvest and Bloom `vendor.featuredIds` (3; empty = automatic), and `section:<id>.productIds` / `.categoryIds` on every showcase (8 each);
  - the `setChoices` step checks each id against its choice's own set and limit;
  - the Farmhouse tile links offer the fixed pages plus `/products?category=<id>` for the vendor's own visible categories with products;
  - reads list `choices` by name, and cards show names.
- **Not offered:**
  - Editorial's legacy `products` and `categories` settings, which have no hand control; its showcase sections carry the choice once the homepage order is saved;
  - `categoryPresentation`;
  - pictures;
  - adding, hiding or removing a showcase.
- **Drawer:** the Farmhouse featured and collection products and the tile links are no longer locked.
- **Suite:** `p09c-theme-content.ts` creates real products, so names, ownership and disabled products are checked for real, and saves the candidate natively. It stands in for the showcase projection (priced variants and catalog categories) by wrapping `assistantChoices`.

### 10.8 Owner retest items A, B and C (2026-12-14)
The owner's retest passed steps 5, 6 and 9 and raised three items:
- A: "i want it to be able to have 4 features from the start. It should already be able to edit and add features from the inception of the component. It should be like this for all components."
- B: "it said it cant choose the icons, which it should be able to do."
- C: the editor slid upward when a section was inspected with Write with AI open.

**A, a section added with its whole content (API `website-change.ts` `addSection`; schema `domains/website.ts`).**
- `addSection` takes the section's own content in the same step: `title` (heading), `text` (body), `label` (button label), and for a Feature Grid `features` (up to 6, each `{title, text?, icon?}`). The features replace the starter ones.
- Each value passes the editor's own limits (`textProblem` on the new section's fields) and the section validator (`checkSection`). A field the type does not have, or features on another type, is refused.
- Fields of a section added in the same proposal (for example an Image Banner's introduction set with `setText`) show on the card as new content with no "before", never as an edit of starter text. The card says "with starter text" only when nothing was given.
- Other list-type sections: the Feature Grid is the only library section with a text list. The Image Gallery's list is photographs (P09-B), and FAQ questions are a page list, where `addItem` already creates each question with its answer.

**B, feature icons.**
- Cause: each feature's icon has been an option since P09-A (`section:<id>.item:<id>.icon`), but the outline did not show section options, and `addItem` always set no icon and told the model to set it in a second step.
- `addItem` on a Feature Grid and each `features` entry take `icon`, one of the editor's icons (`carrot`, `apple`, `heart`, `truck`, `map-pin`, `shield-check`) or `none`. The list is an enum in the tool schema (cheaper than the reference block, where it would repeat per grid). The outline's `features` marker names the icon setting for existing features.
- Other editor choice lists: every enumerated setting the editor offers on the addable sections (Feature Grid columns, icon position, icon size and card style; Gallery layout, aspect ratio, captions and visible images; banner layouts; button style; image shape) was already a setting the Assistant can change. None was missing.
- Size effect: about +780 B on every website request (P09-A's fixed fixture went from 305,865 to 306,645 B).

**Request cap (owner decision 2026-12-14, "Raise the cap").** With A and B, the P09-C FAQ-shape worst case measured 320,710 B, over the 320,000 B cap. Part of that is the suite's own website, which now holds three more About sections. `maxProviderInput` is now 328,000 B (`credit-rate.ts`). At 328,000 B the per-call reservation (customer multiplier included) is, at 4,096 and 16,000 output tokens: Opus 5.5 $10.82 and $11.78, Sonnet 5.5 $5.41 and $5.89, Haiku 5.5 $1.35 and $1.47 (long-context rates), all under the $12 per-call cap.

**C, the editor slid up with Write with AI open (web `apps/admin/src/assistant/website-ai.css`).**
- Cause: inspecting a section makes the preview call `scrollIntoView` (`apps/storefront/src/lib/editor-preview-client.ts:91-98`), which also scrolls scrollable ancestors in the admin page. The editor workspace is fixed with `overflow: hidden` (`website-editor.css:2-12`), so it can be scrolled by script but not back by the person. The drawer column had no `position`, so the chat's visually hidden composer label (`assistant.css:621-630`, absolutely positioned) took the workspace as its containing block and, once the chat grew, sat below the screen and made the workspace scrollable.
- Fix: `position: relative` on `.website-editor-workspace .website-ai-column`, which exists only while the drawer is open. Nothing changes with the drawer closed.

**Checks:** `build:local`, `test:assistant-p09c`, `test:assistant-p09a` and `test:assistant-tool-loading` pass, each run alone, against the 328,000 B cap. P09-C worst case **322,484 B** (P09-A FAQ shape on a near-maximal Farmhouse website, with a pending 30-step proposal; 320,710 B without it). P09-A 306,645 B. Tool loading: full market registry on the layout editor 285,618 B at 16,000 output tokens (Opus 5.5 reservation $10.42). Web: Prettier clean on `website-ai.css`; no TypeScript changed; C was not reproduced in a browser (cause found by reading the code).

### 10.9 Retest step 4.1: the stopped category change (2026-12-14)
**Cause (read-only queries on the stored conversation, 16:16):** the Farmhouse website had no saved discovery tiles, so there was no category link to set (tile link fields exist only for saved tiles, and the Assistant does not create tiles). The model guessed a `setChoices` choice that does not exist, then spent its three page reads (`readPage` `perTurn: 3`) on categories, the catalog and one product search; two more reads were refused with `TOOL_TURN_LIMIT`, and it blamed a "lookup limit". Tokens were not involved (36,660 input, 1,839 output). Since 2026-12-12, `TOOL_TURN_LIMIT` refused 9 calls in 3 messages (email contacts, market collection reads, this one).

**Owner decision (2026-12-14, "Yes, build them"): options a, b and c and the Start focus fix.** Creating tiles (e) and a higher page-read limit (d, about 28 KB per extra read, over the cap) are not built.
- **a.** The outline's "No tiles saved" note adds that tiles, and with them their category links, are added by hand in the editor. The featured-choices note says a discovery tile's category is its link (`setDestination`), not a `setChoices` choice.
- **b.** `readPage catalog` and `categories` take several names in one `search`, separated by `|` (up to 12); each row then says which name it matched (`match`). The page bound is unchanged.
- **c.** A rule in every Assistant turn (not only website turns: the same limit stopped email contact and collection reads, and the byte cost is the same): when a per-message limit (`TOOL_TURN_LIMIT` or `WRITE_LIMIT`) stops part of a request, finish the rest, say exactly what is left and offer to do it in the next message. The `TOOL_TURN_LIMIT` refusal now reads "This request has run as many times as one message allows. It can run again in the next message."
- **Start focus (web).** Choosing a Start suggestion moves focus to the chat region while the message sends, then to the composer.

**Checks:** `build:local`, `test:assistant-p09c`, `test:assistant-p09a` and `test:assistant-runtime` pass, each run alone. Worst case **323,098 B** of 328,000 B (P09-C FAQ shape with a pending 30-step proposal; 321,324 B without it); P09-A 307,259 B. Options a to c add about 614 B to every website request; the rule is the bulk of it. New suite cases: several names in one catalog and categories search (p09c); the reworded refusal text and the rule in every turn (runtime). Web: a typecheck of `WebsiteAiDrawer.tsx` shows no errors in it; Prettier clean; no browser check.

### 10.10 Addendum: pictures in P09-C (owner decision 2026-12-14, "Add pictures to P09-C")
P09-B's design (P09 plan sections 4.4 and 6.3; decisions 6b, 7, 13 and 14) is folded into P09-C. A read-only research pass (file:line in the session report) found what follows. Building waits on the open choices at the end.

**Design as it would be built (needs no new choice):**
- A new step `setPicture` (`field`: a picture position id from the read, `alt`: optional alt text). The model asks for a picture at a position; it never sees or picks one.
- The card lists each requested position with a "Choose picture" button. It opens `CategoryImageField` in library presentation (Upload, My Images, Theme Images). Its upload runs the hardened intake (virus scan and re-encode) and then stores the clean copy as a channel asset.
- The chosen asset id goes to the pending proposal as a server-only input through a new website attach mutation (the P13-11b pattern, `tool-executor.ts:719-742`). The server derives the URL, re-plans, and the native validator checks ownership.
- **Correction to the P09 plan:** the button goes in the website card's own controls (`website-proposal.tsx`), not the `ActionPreview` button row, which website cards never render (`ActionPreview.tsx:233-240`).
- The drawer stops locking the picture positions it now offers (`WebsiteAiDrawer.tsx:80-157`).

**Picture positions that store a checked asset id, and so can be covered now:**
- About story pictures.
- The Find Us introduction picture.
- Library section pictures: Image Banner, Image with Text and existing Image Gallery photographs.
- Modern Farmhouse native section photos (cinematic, discovery, products, story, collection, invitation) and saved discovery tiles.
- Editorial Market desktop and mobile hero and footer pictures.
- The market hero (`homepage.image` with `market.heroImageAssetId`), once decision 7 checks it.

Category pictures stay manual (step 4, default 4). Tiles the Assistant cannot create stay manual.

**Decisions 7, 13 and 14, and the migration:**
- **Decision 7 (market hero):** fits now. The id field exists and needs only the native ownership check.
- **Decision 7 (vendor hero and About image):** the vendor hero and About image are plain URLs with no asset id, set through free URL inputs (`VisualStorefrontEditor.tsx:806-816`, `StorefrontAppearance.tsx:828-835`). Checking them needs new asset-id fields and a picture control in the editor, which the P09 plan did not foresee.
- **Decision 7 (a gap the plan did not list):** Image Banner and Image Gallery pictures on the Modern Farmhouse and Editorial Market homepages pass only a URL check, not the ownership check (`storefront-appearance.service.ts:192,220`).
- **Decision 13 (rental card):** fits now.
- **Decision 14 (scanning native uploads):** the shared `storeBusinessImage` also serves email-template uploads, and `test:test-data` uploads a 24×16 PNG. Re-encoding would refuse that image (the minimum edge is 200 px), and a fail-closed scan needs a stand-in scanner in that suite.
- **Migration:** none needed (Inferred). The rental table is market-only and is not used; website pictures are public assets that the save already checks. `1803800000000` stays free.

**Bytes (Inferred, to be measured):** about 2 KB per website request for the outline's picture positions (two reads), the step schema and one rule. That would be about 325 KB of 328,000 B.

**Answered by the owner (2026-12-14, relayed by the orchestrating session): "approve all ten as recommended".** Choice 1 is the recommended version: the vendor hero and About image get asset-id fields and the picture dialog in place of their URL boxes; saved external URLs stay until edited. A migration, if one is needed, uses `1803800000000`, is additive only and is not applied to `vendure_demo_market_ops` until the owner says so.

**The choices as put to the owner (with recommendations):**
1. Vendor hero and About image: add asset-id fields and swap the URL inputs for the picture dialog (recommended), keeping saved external URLs until they are edited, as decision 11a did for contacts. Or leave these two manual for now.
2. Fold the Farmhouse and Editorial homepage banner and gallery ownership gap into decision 7: recommended yes.
3. Gallery: can the Assistant add picture slots (up to 8) and remove or move them, or only fill existing ones? Recommended: add, remove and move, each added slot waiting for its picture.
4. Positions with no hand control (Farmhouse header logo, Editorial category pictures): recommended not offered.
5. A refined proposal keeps the pictures already chosen for steps it carries over: recommended yes.
6. Accept waits until every requested picture is chosen, as the rental card does: recommended yes.
7. Upload processing: the intake re-encodes to a 1,568 px long edge, which is soft for full-width heroes. Recommended for website pictures: scan and strip metadata, re-encode at a 2,560 px long edge, with the native 10 MB limit.
8. Farmhouse desktop and mobile versions and the Editorial hero pairs: does one chosen picture fill both? Recommended: one picture fills the position; the separate mobile picture stays a manual refinement.
9. Decision 14's scope: scan only (recommended), for every storefront upload including email-template uploads (they share the function), with a stand-in scanner in `test:test-data`.
10. The picture button appears only on the card in the website editor (recommended); the dock card keeps "Open Websites".

**Built (2026-12-14).**
- **Assistant (API `src/plugins/assistant/`):**
  - Step `setPicture` (`field`, `alt` up to 200 characters, `keep: true` for alt only). Positions: `homepage.image` (vendor or market hero), `vendor.aboutImage`, `about.section:<id>.image`, `findUs.intro.image`, `section:<id>.image`, `section:<id>.block:<blockId>.image`, `section:<id>.item:<itemId>.image` (gallery), Farmhouse `theme.section:<cinematic|discovery|story|collection>.photo` and `theme.section:discovery.tile:<n>.photo`, Editorial `theme.assets.hero` and `theme.assets.footer` (each fills its desktop and mobile pair). The logo, category pictures, the Farmhouse products and invitation photos and unsaved tiles are refused with a reason.
  - Gallery photographs are an item list (`addItem` creates `image-<newId>`, up to 8; remove and move).
  - A waiting picture keeps the saved picture in the candidate (a new gallery slot or section stays empty), and approval refuses with `ASSISTANT_PICTURE_REQUIRED` until every picture is chosen. A refined proposal carries over the pictures already chosen.
  - `attachAssistantWebsiteImage(actionId, position, assetId)` checks ownership through `StorefrontAppearanceService.assistantImage`, stores the choice as server-only input and re-plans. `uploadAssistantImage(input: { actionId }, file)` scans (no bypass), re-encodes without metadata (2,560 px long edge for websites, 1,568 px for rentals) and stores the picture in the business's media library; 10 an hour and 30 a day per workspace.
  - Decision 13: the rental picture card now attaches a media-library or stock picture; the private rental copy is no longer written (the table stays; no migration).
- **Native (decisions 7 and 14):**
  - `vendor.heroImageAssetId` and `vendor.aboutImageAssetId`; the vendor hero, vendor About picture and market hero are ownership-checked when new or changed, and a saved external URL stays until edited.
  - Image Banner and Image Gallery pictures on the Modern Farmhouse and Editorial Market homepages are ownership-checked.
  - Storefront and email-template uploads are virus-scanned (fail closed; the staging bypass is accepted for the trusted staging uploader, as document uploads do).
  - The editor's vendor hero and About picture, and the legacy market editor's hero, use `CategoryImageField`.
- **Web card:** `card-picture.tsx` (`CardPictureChooser`) opens `CategoryImageField` from website proposal cards in the editor (each requested picture with Chosen/To choose, thumbnail and the rights line; Accept waits) and from the rental card.
- **Migration:** none.
- **Checks:** `build:local`, `test:assistant-p09c` (worst case **326,477 B** of 328,000 B, so about 1.5 KB is left), `test:assistant-p13-11b`, `test:assistant-p09a` (307,855 B) and `test:storefront:market-websites` pass, each run alone. `test:test-data` passes its new scan cases, then fails at a pre-existing population booth-pricing error (`INVALID_BOOTH_PRICING_INPUT`) in files this branch does not change. Web typecheck of the touched files: no errors in them.
