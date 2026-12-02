# Email system Phase F: HTML templates and email customization

## 1. Summary

Vendor and Market businesses can now choose a **Harvest** or **Pasture** email theme, set shared branding, customize individual emails and saved campaign designs, preview them, and send capture-only test emails. Every business email route renders through one shared, table-based HTML renderer. The renderer also produces the plain-text alternative.

- **Themes are tokens, not templates.** Each theme file defines colors, email-safe fonts and a few presentation switches, such as a header band, a top edge, a button lip or table stripes. One set of components renders every purpose with those tokens.
- **Content comes from the existing contracts.** `contentDocument()` in `content.ts` now returns structured blocks for each purpose: text, facts, lists, line items, totals, products and the action link. Each block keeps the exact plain-text lines the fixed renderer always produced, so the text of an uncustomized email is unchanged byte for byte.
- **Customization never touches authoritative values.** Required blocks are placed by the renderer, outside anything a business can edit. Order and invoice details, the secure action link, the campaign message and the marketing compliance footer are all handled this way.
- **Delivery is stable.** The published revision ids are pinned on the delivery attempt when its payload first freezes, and on the campaign at confirmation. Retries re-render from the pinned, immutable revisions. Attempts frozen before Phase F keep their original text-only rendering.

## 2. Changed files

**Backend (`farmers-market-platform`)**

- New `src/plugins/communications/email-design/`:
  - `themes/types.ts`, `themes/harvest.ts`, `themes/pasture.ts` and `themes/index.ts` (the registry).
  - `config.ts`: the template catalog, keys and categories, stored-settings validation and the per-purpose variables.
  - `render.ts`: components, theme shell, required-block enforcement, compliance footer slot and text alternative.
  - `sanitize.ts`: the HTML source parser and policy.
  - `samples.ts`: synthetic preview content for every key.
  - `entities.ts`, `resolver.ts` (delivery-side binding and render), `service.ts` (authority, drafts, publish, preview and test) and `api.ts` (GraphQL and the `ManageOwnEmailTemplates` permission).
- New: `business-owner.ts`, which holds the sender owner rule, moved out of `sender-identity.service.ts` to avoid an import cycle. Also `farmers-market/services/business-image-upload.ts`: the website editor's PNG/JPEG upload policy, extracted unchanged so email templates use the same upload path. Also `src/migrations/1799700000000-BusinessEmailTemplates.ts` and `test/communications/email-templates.ts`.
- Changed:
  - `content.ts`: the block document, with `renderContent()` now derived from it.
  - `templates.ts`: themed rendering and binding.
  - `delivery.service.ts`: suppresses a campaign whose approved design cannot render.
  - `marketing-policy.ts`: fills the themed footer slot.
  - `campaigns.service.ts` and `campaigns.api.ts`: design selection, digest, pinning and an HTML review.
  - `sender-identity.service.ts`: `prepareTemplateTest`.
  - `storefront-appearance.service.ts`: `uploadImage` now calls the extracted upload helper. Behavior is unchanged.
  - `entities.ts` and `marketing.entities.ts`: new columns.
  - `communications.plugin.ts` and `business-capabilities.ts`.
  - `package.json`: declares the already-installed `htmlparser2` and `domhandler`, and adds the `test:communications:email-templates` script.

**Web (`farmers-market-platform-web`)**

- New in `apps/admin/src/email/`:
  - `EmailTemplates.tsx`: the Templates page.
  - `EmailTemplateEditor.tsx`: the full-screen editor.
  - `email-template-source.ts`: visual and source synchronization.
  - `email-template-editor.css`.
- New in `packages/api/src/`: `business-email-templates.ts`, the client.
- Changed:
  - `EmailWorkspace.tsx`: the Templates tab. The full-screen editor is mounted outside `WorkspaceFrame`, because the frame's animated stacking context must not contain the fixed editor.
  - `EmailCampaignComposer.tsx` and `EmailCampaigns.tsx`: the design selector and sandboxed HTML review.
  - `EmailAutomations.tsx` and `EmailAutomationEditor.tsx`: an "Edit email template" link.
  - `email-workspace.css`.
  - `packages/admin-core/src/index.ts`: the `templates` view and its permission.
  - `packages/api/src/index.ts`, `errors.ts` (messages for the new codes) and `operations/email-campaigns.graphql`.
  - `scripts/extract-schema.ts`: the template schema and permission source.
  - Regenerated `schema/*.graphql`, `provenance.json` and `generated/*`. Against the pre-change working tree these changes are additive only.

**Why new UI files.** `VisualStorefrontEditor` is bound to storefront page rendering and preview grants, so it was not reused. The editor reuses its shell instead:

- the class names `visual-storefront-editor designer website-editor-workspace`, the toolbar, `designer-title`, the undo/redo pattern, viewport buttons, sidebar disclosures, `WebsiteInspectorContent` and `designer.css`/`website-editor.css`;
- `WebsiteRailList` for ordering sections;
- `CategoryImageField` (library presentation): the website editor's image library and upload, for the logo and images;
- the palette select (`ui-palette-select`) for the theme choice;
- the palette-field markup from `DashboardAppearance`;
- shared `Button`, `Field`, `Input`, `SelectField`, `Textarea`, `Checkbox`, `Dialog`, `Badge`, `Alert`, `SettingsPanel` and `FarmstandTable`.

`email-template-editor.css` sizes the email frame and widens the inspector above 1390px. No new UI library or primitive was added.

**Three-column layout (November 30, 2026).** The editor now uses the website editor's three columns:

- **Left rail (structure).** Email settings rows (Theme, Branding and header, Colors, Typography, Footer, HTML source) use `website-block-row` buttons. The Content list is `WebsiteRailList`.
- **Add section.** The "Section to add" select is gone. **Add section** opens a `Dialog` that uses the website editor's section picker (`farmhouse-section-picker`, `farmhouse-section-option`).
  - The Image option is the `CategoryImageField` trigger itself, so the image library opens above the picker.
  - `.email-template-picker` stretches that option, because the field wraps its trigger.
- **Right inspector.** The `website-editor-inspector` aside shows either the selected section's fields or the chosen settings group.
  - Variables is a `PanelSection` (`website-inspector-group`) shown under the selected text, heading, callout or button section, and beside the HTML source.
  - `PanelSection` is used directly because `InspectorGroup` only renders it inside a `WebsiteEditorContext`.
  - "Reset to inherited default" is in the Theme panel.
- **Color themes.** The Colors panel opens with a "Color theme" palette select (`ui-palette-select`, the same control as Settings › Dashboard colors).
  - `email-color-presets.ts` maps the admin shell palettes (`dashboardPaletteDefaults`, `dashboardPalettePresets` from `@market/theme`) onto the eight email color slots.
  - It also adds Sunflower, Berry, Sage, Citrus and Midnight.
  - Choosing a theme fills every color field. "<Theme> default" clears the overrides. Any hand edit shows "Custom colors".
- **Preview scroll.** Each edit replaces the preview's `srcDoc`, which reloads it at the top. The frame now has `sandbox="allow-same-origin"` (still no scripts), so the editor can read the scroll position before the reload and restore it afterwards.

## 3. Theme and template organization

| Piece                | Where                                      | Role                                                                                                                                                                                             |
| -------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Theme registry       | `email-design/themes/index.ts`             | `emailThemes = { harvest, pasture }`. Harvest is the system fallback                                                                                                                             |
| Theme definition     | `themes/harvest.ts`, `themes/pasture.ts`   | Palette, muted ink, fonts, header, container, heading, button, table and callout tokens                                                                                                          |
| Components and shell | `email-design/render.ts`                   | `components.*` (heading, text, callout, divider, spacer, image, button, facts, list, items, totals, products), `shell()` (header, logo, content cell, footer note, compliance slot, attribution) |
| Content              | `content.ts` `contentDocument()`           | One structured document per purpose from the H–J/M contracts                                                                                                                                     |
| Template catalog     | `email-design/config.ts` `templateCatalog` | Key, label, category, classification and owner kinds                                                                                                                                             |

**Harvest** follows the Sage storefront palette (`#355747` buttons on `#F7F5EF` paper), with Georgia headings over a system sans font. It uses a centered header with a short wheat rule, 16px cards, soft 10px buttons and a tinted table header. **Pasture** follows `pasture.css`: a mint field, cream surface and soil ink, with a 6px deep-green top edge. The business name sits on a green banner in 800-weight Trebuchet. Buttons have a pressed lip, callouts are sunny, and tables are striped. Hills, clouds and plank art are left out.

**Adding a third theme.** Copy `email-design/themes/pasture.ts`, change its tokens (including `heading.ink`), and register it in `email-design/themes/index.ts`. Then add its id to `ck_campaign_design` in a new migration, which campaigns need for `theme:<id>`. No renderer changes are needed.

## 4. Customization and inheritance

- **Business design (`design` key).** It sets the theme, logo with alt text, whether the business name is shown, header alignment, eight colors, heading and body fonts, body size and a footer note. A business without a published design gets plain Harvest. The editor's first draft copies the business's current storefront theme and palette (Pasture, or a Harvest palette), but nothing is saved until the business saves. Later storefront changes never alter published email.
- **Template override (a catalog key, or `campaign:<uuid>`).**
  - **Design:** `null` inherits the business design. Otherwise the template overrides theme, colors and fonts. Logo, header and footer note always come from the business design.
  - **Content:** an ordered list of visual sections, or HTML source.
  - Switching theme resets only colors and fonts, never content. **Reset to inherited default** sets the draft back to inheritance, and it goes live when published.
- **Section types.** Heading, paragraph, callout, divider and spacer are available everywhere. Image and button are available for marketing only. Required blocks are added automatically: `[[ details ]]` and `[[ action ]]` for fixed purposes, and `[[ message ]]` for campaigns. A business can move them but cannot remove or duplicate them.
- **Persistence.** Only saved customizations are stored, in `communication_email_template`: one row per business and key. Published configurations go to `communication_email_template_revision`, whose rows are immutable (enforced by a trigger). Both record the actor and timestamps.
- **Templates workspace.** `/vendor/email/templates` and `/market/email/templates` list templates by category, filtered to the business kind:
  - Vendors get orders, loyalty, products and campaigns.
  - Markets get orders, invoices, markets and booths, applications and documents, and campaigns.
  - Unavailable definitions (document expiry, application-opportunity automation) are not listed.
  - Saved campaign designs can be created, duplicated, edited and archived.
  - The editor opens at `?edit=<key>`.

## 5. HTML validation and placeholders

The server parses the source with `htmlparser2`, checks it against allowlists and rebuilds it. Source is never concatenated into the email.

- **Elements:** p, div, span, br, strong, b, em, i, u, s, small, h1–h4, ul, ol, li, a, img, hr, blockquote, table, thead, tbody, tfoot, tr, td and th.
- **Rejected:** negative lengths, lengths over 600px, line heights below 1, quotes in font families (the rebuilt style attribute is also escaped), scripts, style elements, iframes, forms, objects and embeds, SVG and MathML, event-handler attributes, unknown attributes, `javascript:` and other non-https URLs, `url()`, `@import`, `var()`, `!important`, and hidden-content CSS. The CSS allowlist has no `display`, `visibility`, `opacity`, `position` or `overflow`. Text under 11px, zero or negative sizes, and images under 16px (tracking pixels) are also rejected. Comments are removed, so source cannot forge the footer marker.
- **CSS:** inline only, limited to color, background-color, the font properties, line-height, text-align, text-decoration, text-transform, letter-spacing, padding and margin, border and radius, width, max-width, height, vertical-align and border-collapse.
- **Links:** marketing links accept https or mailto. Transactional links accept only `{{ action.url }}`. Any link whose text or URL mentions unsubscribing or opting out is rejected.
- **Images:** an image must be one of the business's own channel assets (PNG or JPEG, at most 10 MB, at least 16px), saved with its stable absolute asset URL and alt text. Images are chosen or uploaded through the website editor's shared image library and upload policy. `{{ brand.logo_url }}` uses the design logo. Transactional templates allow no other images. The server never fetches a user-supplied URL.
- **Placeholders:**
  - `{{ name }}` inserts an escaped scalar.
  - URL variables are allowed only as a whole `href`.
  - `[[ block ]]` places a server-rendered block, on its own line at the top level.
  - There are no expressions, loops or object access. Unknown names are errors.
  - The Variables panel lists only the current purpose's fields, such as `business.name`, `email.subject`, `order.code`, `order.total`, `invoice.balance`, `invoice.due_date`, `market.when`, `booth.label`, `application.title`, `loyalty.reward`, `product.name` and `action.url`.
- **Transactional text cannot contain typed amounts** such as `$0.00`. Amounts come only from variables or blocks.
- **Synchronization.** Visual to source always converts. Source to visual converts only when the source is exactly the simple markup the visual editor writes. Otherwise the template stays in source mode with an explanation, and the HTML is kept. In source, buttons become links.
- **Save and publish are validated on the server** with line-numbered issues. If a stored customization ever fails at render time, transactional email uses the trusted default content. Marketing campaign delivery is suppressed instead (see section 7).

## 6. Required content and compliance

- Required blocks are rendered from the content contract by the renderer. A template that omits one gets it appended, and a duplicate is rendered once. The secure guest-invoice and account links still come only from the existing projections and capability issuance. Previews use `.invalid` sample links and no capabilities.
- Readability is enforced: text, button-text and footer pairs below 4.5:1 contrast fall back to the theme colors.
- **Marketing footer:**
  - The theme shell reserves a final footer row outside the editable content cell.
  - At the delivery boundary, `MarketingPolicy.footer()` fills that row from the unchanged Phase L footer text: business identity, mailing address, disclosure, subscription relationship, the working unsubscribe and preferences links, and Farmerlane attribution.
  - The plain-text footer, `List-Unsubscribe` headers, consent, withdrawal, suppression and one-click behavior are unchanged.
  - Rebuilt source is always well formed, so unclosed tags cannot swallow the footer.
- **Transactional templates** cannot add buttons, images or external links. Account recovery, verification and employee invitations remain platform-owned and are not customizable.

## 7. Publication and delivery revisions

- Editing a draft never changes live email. Publishing re-validates the saved draft, renders it, and writes a new immutable revision.
- **Transactional and automation email** is bound when its delivery attempt first freezes, the moment `payloadHash` is first set. The pinned `{ design, template, theme }` ids are saved on `communication_delivery_attempt.templateBinding`. A trigger prevents any change once the payload hash exists.
- Retries and reconciliation re-render from those revisions, so the existing hash comparison still matches. Attempts frozen before Phase F (no binding) keep text-only rendering. A fallback to the trusted default records `fallback: EMAIL_TEMPLATE_FALLBACK` in the binding.
- **Campaigns:**
  - The composition's `design` (`DEFAULT`, `theme:harvest`, `theme:pasture` or a published `campaign:<uuid>`) is part of the draft revision.
  - Review renders the real HTML with the footer, and adds the resolved binding to the confirmation digest, so a later publish requires a new review.
  - Confirmation pins `designBinding`.
  - If the pinned design cannot render, the attempt is `SUPPRESSED` with `EMAIL_TEMPLATE_RENDER_FAILED`. It never falls back to different content.
  - Campaigns confirmed before Phase F keep plain text.
- **Legacy subscriber broadcasts** (preorder opening pilot, restock broadcast) use the business design with their fixed text and have no per-template customization.

## 8. Authorization

`ManageOwnEmailTemplates` is new. It is delegable, granted to active owners by the migration and through `ownerPermissions`, and excluded from the Administrator preset, like the sender and automation permissions. Existing grants were not expanded.

- Reading and previewing need it or `ReadOwnCommunications`, and are read-only without the manage permission.
- Saving, publishing, resetting, test sends, image listing and campaign designs need `ManageOwnEmailTemplates`.
- Every key is scoped to the membership's canonical business. Cross-business keys, inapplicable purposes and foreign assets are rejected.
- Template management never reads orders, invoices, customers or loyalty data. Campaign sending (`ManageOwnMarketing`), automations, billing and sender permissions are unchanged.

## 9. Focused verification

- **`npm run test:communications:email-templates`** (backend, guarded disposable database): **all 9 groups passed**.
  1. All 31 template keys render in Harvest and Pasture, with byte-identical plain text and subjects, escaping, both bodies and the footer slot on marketing only.
  2. Defaults, overrides and enforced contrast.
  3. Required details survive removal; duplicate blocks, typed `$0.00` and transactional calls to action are rejected and fall back.
  4. 19 unsafe constructs are rejected, including attribute injection through `font-family`, negative margins and zero line height, with contextual escaping of text, attributes and links.
  5. The footer row comes after a closed content cell, cannot be forged, and previews are labeled.
  6. Published revisions resolve, drafts and resets stay unpublished, and revisions are immutable.
  7. Cross-business templates, campaign designs, purposes and assets are rejected.
  8. An approved campaign keeps design v1 after v2 is published. Its frozen attempt re-renders v1, the binding cannot change, and both the text and HTML parts were captured over SMTP with footer and address.
  9. A capture-only test send went to the verified reply address with no credit change.
- A one-off comparison against the original `content.ts` checked 87 cases: every sample with and without links, plus the branches samples skip (pending and no-charge payment, fees, no pickup, `FULFILLMENT_CANCELLED`, settled-refund cancellations, every `APPLICATION_OPPORTUNITY` shape, `DOCUMENT_EXPIRING`, vendor-audience `MARKET_CANCELLED`, composed marketing). The old and new `renderContent` subjects and text were **identical** in every case, so frozen pre-Phase-F payloads still match their hashes.
- `test:communications:email-campaigns` (5 groups) still passes after the footer and duplicate changes.
- `test:communications:email-operational` (9 groups) was rerun, because every transactional route now goes through the new renderer, and still passes. That covers receipts, guest binding, refunds and pickups, applicant scoping, guest invoice capability, reminders, cancellation, credits and fact isolation.
- Backend `tsc` is clean. The web TypeScript check shows only the three standing errors. ESLint passes on the touched web files. Prettier passes on all touched web files and the new backend files.
- Schema regeneration is additive only against the pre-change working tree. It adds `ManageOwnEmailTemplates`, the template types and fields, and campaign `design`/`html`. Codegen regenerated the two campaign documents.
- The migration was applied to `vendure_demo_market_ops` with `npm.cmd run demo:market-operations:migrate`, with no reset or seed. It added the owner grant for the Email QA Market and Orchard, Manna Roots and Boerne owners, among others.
- No disposable databases were retained: the earlier failed runs stopped in the database-free rendering groups.
- **Not run, as instructed:** browser previews, UI sweeps and screenshots, and the AGENTS `dd` alignment check (the Templates page uses a small `dl`). The demo API, worker and Mailpit were not running, so live Mailpit capture on the populated database is part of the manual walkthrough below. Cross-client rendering is left to production qualification.

## 10. Manual testing

Restart the API and worker so they load the new code, with the Phase L/M capture settings in both terminals:

```powershell
$env:DEMO_EMAIL_CAPTURE='true'; $env:DEMO_EMAIL_CREDIT_SIMULATION='true'; $env:DEMO_EMAIL_CREDIT_SCENARIO='phase-hj-qa'
```

Then run `npm.cmd run demo:market-operations:serve`, `:worker`, `:admin` and `:storefront` from the web directory, and open [Mailpit](http://127.0.0.1:8025). The accounts are `email-qa-orchard@example.test` (Vendor) and `email-qa-manager@example.test` (Market), with the QA password from the Phase K report.

1. **Harvest design.** As the Orchard owner, open [Vendor Templates](http://localhost:4322/vendor/email/templates) and select **Edit design**. Choose Harvest, pick a logo, change the accent and button colors, and add a footer note. Switch between the Desktop, Mobile and Plain text views. Expect the sample order receipt with "Preview with sample data", unchanged totals, and a centered header with a wheat rule. Set the button text to the button color: a warning appears and the theme colors are kept. **Save draft**, then **Publish**.
2. **Pasture.** Change the theme to Pasture and publish. Open **Order confirmation and receipt** from the list. Expect the mint page, green banner header, pressed buttons and striped item table with the same content. The list shows "Business default" for it.
3. **Individual template, source and test.** In **Reward available**:
   - Clear "Use the business default design" and add a paragraph. Select it and insert `{{ loyalty.reward }}` from Variables.
   - Open **HTML source**, add `<p style="color:#2A8239">Thanks for being a member!</p>`, then try `<script>` or `style="display:none"`. Expect line-numbered errors, and the preview notes that the trusted default would be used.
   - Remove those lines, then **Save draft**, **Publish** and **Send test**.
   - Expect one `[Test] You unlocked a loyalty reward` email in Mailpit at the verified reply address, labeled as a test with sample data. Credits are unchanged.
   - **Return to visual editor** stays in source mode, explaining that the styled paragraph cannot be shown visually.
4. **Campaign compliance.**
   - In Templates, create the campaign design **Holiday** and add a heading, an image and a button. Try a button labeled "Unsubscribe": it is rejected. Publish the design.
   - In [Vendor Campaigns](http://localhost:4322/vendor/email/campaigns), start a Vendor announcement to `email-qa-buyer@example.test`, choose **Holiday** under Email design, and review. The HTML preview shows the design with the footer: business, mailing address, subscription, unsubscribe and preferences.
   - Send it. Mailpit shows the same design with a working unsubscribe link and one discretionary credit consumed.
   - Publish an edited Holiday design. The sent campaign is unchanged, and a new campaign's review shows the new version.

The Market owner can repeat scenarios 1–3 at [Market Templates](http://localhost:4322/market/email/templates) with invoice, market and booth templates. **Edit email template** in an automation's editor opens its template.

## 11. Known limitations

- Customer names are not in the order contracts, so there is no customer-name variable. Invoices offer `invoice.recipient`.
- Source mode is a plain textarea with server validation and line numbers, not a syntax-highlighting editor. Buttons written in source become styled links.
- The `design` preview uses the order-confirmation sample. Campaign theme choices (`theme:<id>`) keep the business logo and name, but not its custom colors.
- The subscriber market-day reminder (`MARKET_REMINDER`, marketing audience) uses the transactional editing restrictions shared by its purpose.
- Legacy preorder and restock broadcasts and pre-Phase-F frozen payloads stay unchanged in content.
- Dark-mode and Outlook rendering are not yet qualified across clients.
