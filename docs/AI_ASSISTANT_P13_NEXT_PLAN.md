# AI Assistant: next batches after the 2026-12-11 owner decisions (plan)

Status: **Approved by the owner 2026-12-11, in the order of section 1; the answers are in section 9. P13-8c is merged; P13-6c passed owner QA.** It turns owner decisions D35 to D41 (recorded in [AI_ASSISTANT_ROADMAP.html](AI_ASSISTANT_ROADMAP.html) and [AI_ASSISTANT_IMPLEMENTATION.md](AI_ASSISTANT_IMPLEMENTATION.md#owner-decisions-of-2026-12-11-d35-to-d41)) into an ordered set of batches. Each batch gets its own short contract (tools, inputs, card, tests, owner QA checklist) when it starts, as P13-7 did.

Facts below were read in code on 2026-12-11 at API `2b62516` and web `28b377e` unless marked **Assumed**.

## 1. Order

| # | Batch | Decision | Size | Migration | Waits on |
| --- | --- | --- | --- | --- | --- |
| 1 | P13-8c Email automations | D35 | Large | No | Nothing |
| 2 | P13-6c Email design and HTML mode | D37 | Small | No | Nothing |
| 3 | P13-11a Finance export, dashboard layout, Market Day checklists | D41 | Medium | No | Nothing |
| 4 | P13-11b Rental image upload | D41 | Medium | No (**Assumed**) | Nothing |
| 5 | P13-9 Refunds against Stripe test mode | D39 | Large | No (**Assumed**) | Nothing |
| 6 | P13-12 Contact data | D36 | Medium | To be decided | Nothing (legality confirmed by the owner 2026-12-11) |
| 7 | P09 Storefront editing | D40 | Very large | Unknown | Its own plan (section 8) |

One batch at a time: implement, focused verification, owner QA, merge both repositories together, then the next. Not in this plan: POS (D33), compliance document deletion (D34), the nine exclusions the owner deferred, and the accepted handoffs (D41).

Rules that apply to every batch:
- The Assistant acts only inside the signed-in business. No tool reaches another account's data or controls (D38).
- Every write is a preview card that the person approves. No tool sends or schedules anything on its own.
- Register rows, `npm run test:assistant-register` and the implementation record are updated in the same batch.
- Database suites run one at a time on disposable databases. No browser automation unless the owner asks.

## 2. P13-8c Email automations (D35)

**Goal.** The Assistant can create, edit, enable, disable, duplicate and archive automations, and read them, in vendor and market workspaces.

**What exists.**
- One native mutation, `ownEmailAutomationCommand`, handles all six operations for vendor and market scopes (API `src/plugins/communications/automations/api.ts:33-40`, `commands.ts:12-22`). It needs `ManageOwnEmailAutomations`; enabling also needs the trigger's and actions' own permissions (`policy.ts:67-76`).
- Enabling publishes an immutable revision, schedules the next evaluation, and is limited to 20 enabled automations per business (`commands.ts:88-146`). Disabling, archiving and re-publishing cancel waiting sends (`:149-157`).
- Recipients come only from the trigger definition's options: order customers, invoice recipients, confirmed vendors, the market owner, applicants and subscriber audiences (`catalog.ts:118-205`). Addresses cannot be typed in.
- Stale protection uses the automation's `version` (`commands.ts:54-55`).
- The only Assistant tool today is the vendor-only read `account.email.automations` (`src/plugins/assistant/domains/email.ts:446`). Vendor-only was an owner choice in P13-6 (2026-12-10), not a native limit; D35 supersedes it.
- No dry-run validator exists; `registry.validate` is internal (`registry.ts:243`).

**Work.**
- Native: expose a dry-run validation that shares its checks with the real command, so a preview cannot drift from the save (the P13-7 pattern).
- Tools: widen the read to market workspaces and add trigger and option lookups; add save (create and edit), duplicate, enable, disable and archive.
- Card: the enable card states the trigger, who can receive email, each email and its timing, and that sends happen automatically afterwards. Disable and archive cards state how many waiting sends are cancelled.
- Risk: enabling, and editing an enabled automation, are the highest class with typed confirmation, because they cause future sends without further approval. Drafts are low risk.

**Limits.** Template content is edited through the template tools. Marketing audiences keep the native subscription rule.

**Contract (2026-12-11).** All tools are `shared` (vendor and market) on row `shared-account.email-automations`. Writes need `ManageOwnEmailAutomations`; the native command stays the only writer.

| Tool | Risk | Native operation | Behaviour |
| --- | --- | --- | --- |
| `account.email.automations` (now shared) | R0 | `ownEmailAutomations`, `ownEmailAutomationSummary` | List, or one automation with its configuration, status and version. |
| `account.email.automationOptions` | R0 | the trigger definitions read | Triggers this business may use, with their fields, conditions, recipient options, emails and timing rules. |
| `account.email.automationSave` | R2 | CREATE, EDIT | Create a disabled automation or edit one that is not enabled. Refuses an enabled automation. |
| `account.email.automationEditEnabled` | R4 | EDIT (republishes) | Edit an enabled automation. Typed confirmation: the automation name. The card says the change goes live at once and how many waiting sends are cancelled. |
| `account.email.automationDuplicate` | R2 | DUPLICATE | Creates a disabled copy. |
| `account.email.automationEnable` | R4 | ENABLE | Typed confirmation: the automation name. The card states trigger, recipient group, each email and its timing, and that emails are then sent automatically. |
| `account.email.automationDisable` | R3 | DISABLE | The card states how many waiting sends are cancelled. |
| `account.email.automationArchive` | R4 | ARCHIVE | Typed confirmation. Archiving cannot be undone through the Assistant. |

- **Dry run.** `AutomationCommands.validate` shares one private check with `change`, so the preview and the save cannot drift. It reports refusals at preview: bad configuration, missing publish permission, the limit of 20 enabled, stale version.
- **Approval binding.** The automation's `version` plus a fingerprint of the validated configuration. A native change in between makes the approval stale.
- **Privacy.** No recipient address reaches the model or the card: recipients are named by the definition's label only.
- **Card.** The generic approval card (title, effect, facts, notes, typed confirmation). Web adds readable tool labels and an "Open Automations" link only.
- **Tests.** New suite `npm run test:assistant-p13-8c` on a disposable database with the fake provider: discovery in both workspaces, options, create, edit, stale version, enable with typed confirmation, the enabled limit, missing permission, edit enabled, disable and cancelled sends, duplicate, archive, replay, foreign business, a market-only trigger refused for a vendor, and a role without the permission.

## 2a. On-demand tool loading (owner decision 2026-12-11, inserted before P13-6c)

**Why.** Owner QA check E of P13-8c failed in the market workspace with "This request reached the AI credit or input limit". Every request carried every allowed tool definition: 128,328 bytes for a market owner (vendor 98,581) against a cap of 128,000 bytes per request (`maxProviderInput`, API `src/plugins/assistant/credit-rate.ts`). P13-8c added 11,717 bytes. This was the open P12 finding from the layout batch.

**Decided by the owner: both fixes.**
1. Done 2026-12-11: the cap is raised to 256,000 bytes so QA can continue. Temporary.
2. This batch: the model loads tool groups on demand.

**Contract.**
- Authorization is unchanged. The set of tools a member may use is still decided by `ToolExecutor.allowedTools`, and every call is still authorized, validated and approved as before. Loading only decides which definitions are sent to the model.
- Every tool belongs to exactly one named group (for example invoices, email automations, team, layouts). A registry check fails on a tool without a group.
- The system prompt carries a compact catalog of the groups this member can use, with their tool names.
- A runtime tool, `assistant.loadTools`, takes up to three group keys and makes those groups' tools available for the rest of the turn. It has no side effects, needs no approval and is not a register row. It is refused for groups the member has no tools in.
- Groups used in the last turns of the same conversation are loaded at the start, so follow-ups such as "turn it on" need no extra round.
- A byte budget limits what one request may carry; a load that would exceed it is refused with a request to load fewer groups.
- Layout design conversations keep their existing focused tool set.
- Tests: grouping completeness, catalog matches the authorized set per role, load then call, a group the member cannot use, the byte budget, follow-up preloading, and no change to which tools can execute.
- After it passes, the cap can return to 128,000 bytes; that is decided with the owner.

**Built 2026-12-11; owner QA passed 2026-12-11 (P13-8c checks E to H on a live model).** Revised the same day: the tool list is fixed for the whole turn (hidden tools carry `defer_loading`, mid-turn loads append a `tool_addition` system message, beta `mid-conversation-tool-changes-2026-07-01`), because editing it mid-turn made the 5.5 models reject replayed thinking. The 256,000-byte cap is now permanent: every request declares all offered definitions. P13-11a (2026-12-11, owner decision) raised it to 320,000 bytes. API `src/plugins/assistant/tool-groups.ts` (26 groups, explicit lists, load-time validation), `runtime.ts`, `provider.ts`, `anthropic-provider.ts`, `fake-provider.ts`, `config.ts`; suite `npm run test:assistant-tool-loading`.
- First request of a turn: vendor 101,025 to 12,002 bytes; market 123,338 to 16,661 bytes. Worst case with the full 48,000-byte definition budget loaded: about 65 KB.
- Preload: up to 3 groups and 24,000 bytes from the last 3 turns. A called tool's group loads automatically for the next call. No eviction: a load over budget is refused.
- `maxToolIterations` 8 to 10, because a load uses one round. The loader is not stored as a chat message; it appears only in run usage activity.
- Passed, one at a time: build, test typecheck, tool-loading, runtime, p07, p13-8c, p13 (email), p13-layout. Not run: p07-pickup and pilot (assertions edited), p10, p13-team, p13-integrations, p13-6, p13-8, p13-8b, knowledge, p08, security.
- Not verified without a live call: the model loading groups unprompted, and the provider accepting a replayed call to a tool whose definition is not in the current request (only when an automatic load does not fit the budget).
- Costs: one extra model round when a group is not preloaded; fewer prompt-cache hits within a turn, against much smaller input.

## 3. P13-6c Email design and HTML mode (D37)

**Status (2026-12-11): implemented; owner QA A-F passed.** Approved with the defaults theme, colours and fonts only; no visual-to-HTML switching; layout output budget for HTML work. See [AI_ASSISTANT_IMPLEMENTATION.md](AI_ASSISTANT_IMPLEMENTATION.md#eleventh-batch-p13-6c-email-design-and-html-mode).

**What exists.** The template tools refuse anything but visual mode and refuse the business design (`src/plugins/assistant/domains/email-templates.ts:178, 205, 314`). The native `EmailTemplateService.save` already handles the business design (key `design`) and HTML mode (`email-design/service.ts:216-220, 541-586`). HTML is checked against an allow-list and rejected, not stripped: at most 50,000 characters and 12 images, no images in transactional templates (`config.ts:499-516`, `sanitize.ts:268-272`).

**Work.**
- Remove the two refusals behind new inputs: design values (theme, colours, fonts) and HTML source.
- The card keeps the rendered preview from P13-6b. A design change previews at least one real template, because it restyles every email.
- Native validation errors are returned to the model as plain refusals so it can correct the HTML.

**Limits.** Test send and image upload stay with the person (D37).

## 4. P13-11a Finance export, dashboard layout and Market Day checklists (D41)

**Status (2026-12-11): contract approved by the owner in [AI_ASSISTANT_P13_11A_PLAN.md](AI_ASSISTANT_P13_11A_PLAN.md) (answers in its section 7). Implemented 2026-12-11; owner QA A-H passed 2026-12-11.** It supersedes the outline below. Two findings changed it: the web draws the dashboard from its grid, not from `order`, so reordering needs a server copy of the grid logic; and the batch does not fit the 2,080 bytes of request-size headroom left after P13-6c.

**Finance CSV export.**
- Native `ownFinanceExport` returns `{ filename, content }`; cells are already guarded against spreadsheet formula injection (API `src/plugins/financial-reporting/service.ts:445-450`, `calculations.ts:287-288`). The Finances page builds the download in the browser (web `apps/admin/src/finance/Finances.tsx:70-77, 300-323`).
- Work: the existing report tools gain a "Download CSV" button on their result. The button calls the native export from the browser with the same filters. The file never passes through the model. This is the first download control in the Assistant, so it is recorded in `UI_COMPONENTS.md`.

**Dashboard layout (vendor and manager).**
- Stored per user in the settings store: `vendorDashboard.layout` and `managerDashboard.layout`, as order, hidden widgets and an optional grid (API `src/plugins/platform-identity/dashboard-preferences.ts:54-76`). The server checks widget ids only against a pattern, not a list (`:19`).
- Work: one read and one save tool per workspace. The tool holds the allow-list of widget ids (vendor 10, manager 9) so the model cannot store unknown widgets. The card shows widgets shown, hidden and reordered.
- Register: these are Vendure core operations, which `test/assistant/register.ts` cannot classify today (checks 3 and 4). The check needs a small extension, and the manager dashboard needs a register row.
- Palette and time zone stay native (D41).

**Market Day checklists.**
- The readiness checklist is a read-only projection and already has a tool (`market.dayChecklist.read`).
- Preparation (setup and closing tasks) is `ownMarketPreparation` and `marketPreparationCommand`: add, edit, complete, delete, reorder and templates (API `preparation.service.ts:205-273`). Assistant tools exist for vendors only (`src/plugins/assistant/domains/market-day.ts:73-204`).
- The recap is the read `ownMarketDayRecap`; finishing and reopening the day already have tools.
- Work: manager-scope preparation read and update tools mirroring the vendor ones, and a recap read. **Assumed:** the recap contains nothing that the manager's permissions do not already cover; the service body is to be checked when the batch starts.

## 5. P13-11b Rental image upload (D41: sanitized, defended against prompt injection)

**What exists.**
- The Rentals page uploads through the generic `uploadOwnStorefrontImage`, which needs `ManageMarketStorefront` (web `apps/admin/src/market/service.ts:203-208`). It checks PNG or JPEG type and signature and a 10 MB limit, and stores the file as it is (API `src/plugins/farmers-market/services/business-image-upload.ts:10-41`).
- The backend rental model has no image field and `validateRental` does not check one (`src/plugins/market-operations/model.ts:121-132, 763-777`). **Assumed:** the image keys the page sends are stored unvalidated.
- The Assistant's layout reference intake is stricter: signature check, malware scan, re-encoding to a metadata-free JPEG, rate limits (`src/plugins/assistant/layout-reference.ts:43-101, 154-175`).

**Work.**
- Native fix first: validate the rental's image reference (it must be an image owned by this market).
- The chat gets an attach control for this tool only. The browser uploads the file straight to a hardened intake: type and signature check, malware scan, re-encode to strip metadata and embedded content, rate limits.
- **The model never receives the file bytes, the file name or any metadata.** It receives an opaque image id. That removes the prompt-injection path; text inside the picture is never read by the model.
- The approval card shows the picture to the person and the rental it will be attached to. Approval saves through the existing `market.rental.save` path.

## 6. P13-9 Refunds against Stripe test mode (D39)

**What exists.**
- Tools `vendor.order.refundsRead` and `vendor.order.refund` (typed confirmation, one original paid unit) (`src/plugins/assistant/domains/refunds.ts`).
- Stripe direct-charge refunds work natively only when checkout collection is enabled in the payments plugin (`refund-coordinator.ts:57-58, 93, 152-154`; `payments/payments.plugin.ts:286`). Older local payments refund only in development.
- The Assistant test fakes the refund coordinator entirely (`test/assistant/p07.ts:619-662`). The native Stripe suite uses a controlled transport but does not cover the Assistant tool (`test/payments-stripe/phase-e.ts`).
- Retry (`retryOwnOriginalUnitRefund`) takes the refund operation id and is not offered to the Assistant (`src/plugins/assistant/registry.ts:22-32`).

**Work.**
- A new Assistant suite drives the real refund coordinator through the controlled Stripe transport: success, decline, timeout then recovery, replay of an approved action, a pending refund blocking a second one, and a foreign order.
- Add a retry tool that takes a refund operation id from the read tool's history, same actor and business only.
- Owner QA in the Stripe sandbox on the persistent test database: one refund end to end and one forced failure then retry. No keys appear in prompts, records or the checkpoint.

**Limits.** Live activation stays behind the production payment gates. POS refunds stay deferred (D33).

## 7. P13-12 Contact data (D36): legality confirmed by the owner 2026-12-11 (see section 9)

**The condition.** D36 says: implement only with a public notice, and only if sharing contact details with third-party providers such as Anthropic is lawful. **The owner confirmed on 2026-12-11 that it is lawful** (section 9), so this batch is no longer gated. The provider-terms items U-02 and S-12 stay open as before.

**Facts that bear on that judgement.**
- No privacy notice, consent checkbox or policy link exists on the contact form today (web `apps/storefront/src/components/ContactForm.tsx:328-334`). One shared form serves vendor and market sites, so a notice added there reaches every theme.
- There is no platform-owned privacy policy page. Policies and terms are editable per website. The default market terms say information is shared only with the vendor (web `packages/theme/src/policies.ts:118`), which would be untrue once the Assistant can read contact details.
- Submissions store full name, email, phone, subject, message, order number and form answers, with no record of which notice the sender saw (API `src/migrations/1794200000000-StorefrontContact.ts:4-12`).
- The provider's retention and processing terms (U-02) and the written production confirmation (S-12) are still open in the record, as owner or legal items.
- Already true today: `market.contactMessages.read` sends a message excerpt of up to 500 characters to the model, without the sender's contact details (`src/plugins/assistant/domains/manager-day.ts:175-190`). The vendor tool sends subjects only. Live provider use is limited to the owner's development pilot.

**Non-lawyer view, recorded before the owner's confirmation.** Sharing personal data with a service provider is commonly permitted when the privacy notice discloses it and a data-processing agreement covers the provider. The usual requirements would be: the notice, a published privacy policy that names AI processing, the provider's commercial terms and data-processing addendum accepted for the organisation that issues the key, and corrected default terms text.

**Work.**
- A required checkbox on the shared contact form: third-party tools may see the information, and those providers have stated they will not share it. For purchasing customers the same statement goes in the terms and conditions or privacy policy; the batch decides the place and wording. The default terms text is corrected.
- All messages are treated alike (owner answer 2), so no notice-version marker is needed for that purpose. Whether to store that the box was ticked is decided when the batch starts.
- The vendor storefront inbox gets the same treatment as the market inbox (owner answer 3).
- Website messages: sender name, email, phone and answers in the read tool; a reply draft as text for the person to send themselves. No native reply or delete operation exists (API `src/plugins/platform-notifications/contact.ts:268-279`), so the Assistant sends nothing and deletes nothing.
- Email audience: MANUAL segments (up to 500 contacts) readable and editable through the existing segment tools; consent withdrawal through the native `withdrawOwnEmailAudienceConsent`, with typed confirmation. No business-side operation grants consent (only the customer can, on the storefront), and the register check gains a guard so no tool can ever declare the customer subscribe operations.
- Contact text is untrusted: it is passed to the model as data, never as instructions, and every tool result stays bounded.

## 8. P09 Storefront editing (D40): its own phase, planned separately

Not part of this sequence. Recorded so the constraints are not lost:
- Edits happen only through an assistant inside the website editor (`apps/admin/src/VisualStorefrontEditor.tsx`, routes `/vendor/storefront` and `/market/storefront`). The editor already publishes its type, template and selected section to the Assistant (`apps/admin/src/assistant/editor-context.ts:29-65`).
- Only what the vendor or manager can do in the editor, within the chosen theme. Never product cards, the payment flow or themes.
- In the Assistant page and dock, a website edit request is refused, with a prompt to use the website editor and a button linking to the Website page. **Suggested:** ship this refusal and link early as a small item, ahead of the phase.
- `docs/market-storefronts/` is a read-only specification and governs any theme-related work.

## 9. Owner answers (2026-12-11)

1. **Legality (D36): confirmed by the owner.** Customers must be told that third-party tools may see their information and that those providers have stated they will not share it. On contact forms this is a checkbox the sender must tick before submitting. For customers who purchase, it goes in the terms and conditions or the privacy policy, wherever it belongs; batch 6 decides the place and wording. Batch 6 is no longer gated.
2. **Messages sent before the notice:** treated the same as new ones. The data is test data and production has not started. No notice-version marker is needed for this reason alone.
3. **Vendor storefront inbox:** gets the same treatment as the market inbox.
4. **Message excerpts today:** left as they are until batch 6.
5. **Consent withdrawal:** stays in batch 6.
6. **Order:** as in section 1, starting with automations.
