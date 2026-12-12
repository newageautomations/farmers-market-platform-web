# AI Assistant P13-11a: finance export, dashboard layout and Market Day checklists (plan)

Status: **Approved by the owner 2026-12-11 with the answers in section 7** (Q1 a, Q3 a, Q6 a as recommended; Q2, Q4 and Q5 changed by the owner, and section 2 follows those answers). **Implemented 2026-12-11; owner QA A-H passed 2026-12-11.** The record, deviations and QA checklist are in `AI_ASSISTANT_IMPLEMENTATION.md` (P13-11a section). Decision D41. Batch 3 of [AI_ASSISTANT_P13_NEXT_PLAN.md](AI_ASSISTANT_P13_NEXT_PLAN.md) (section 4 there is the outline; this document is the contract).

Branch `ai-assistant/p13-11a` in both repositories, cut from `origin/main` (API `3225d40`, web `30b2b97`, both after the P13-6c merge). Facts below were read in code at those commits. **Verified** means seen in code or measured; **Inferred** means reasoned from code but not run; **Assumed** means not checked.

## 1. What exists

### 1.1 Request size (decide first)
- Every offered tool definition is declared on every model call; hidden ones carry `defer_loading`. So each new market tool grows the worst-case request by its own size. (Verified, `test/assistant/tool-loading.ts:323-370`.)
- The cap is `maxProviderInput = 256_000` bytes (`credit-rate.ts:42`). It is checked together with the $12 per-call credit cap (`credit.service.ts:177`).
- Worst case today is **253,920 of 256,000 B, which leaves 2,080 B** (Verified, P13-6c record). That figure is for the layout editor with the full market registry, where the 13,265 B `layout-designer` group is also declared.
- Away from the layout editor the arithmetic gives about 15 KB (2,080 + 13,265; Inferred, not measured). The P13-6c record also puts a worst-case email-work turn at 246-248 KB *before* history, so other paths are close to the cap too.
- Measured 2026-12-11 with a throwaway script (Verified):
  - The full market registry is 162 tools and 131,738 B of definitions; vendor is 129 tools and 102,024 B.
  - `market-day` group: 9,896 B. `settings` group: 7,231 B. Per-group limit: 24,000 B.
- This batch adds about **3.5 to 4 KB** to the market workspace (about 5 KB after the owner's answers: reorder and resize, attendance names) (estimate from the vendor twins: preparation tools 423 + 1,197 + 539 B, settings pair 1,033 + 659 B). That breaks the layout-editor bound, so section 7 Q1 must be answered before implementation.
- The per-call credit cap sets the ceiling on any raise. The Opus 5.5 reservation is 4 × (input bytes × 8,000 + output tokens × 20,000) billionths of a dollar (`credit-rate.ts:83-85`, rates in migration `1800600000000`). Against $12 it allows about 369,880 B of input at 2,048 output tokens, 364,760 B at 4,096 and 335,000 B at 16,000. (Verified arithmetic.) A byte cap above that only moves the refusal to the credit check.

### 1.2 Finance CSV export
- One query, `ownFinanceExport(input: JSON!)`, serves vendors and markets (`financial-reporting/api.ts:10, 37-42`). It is `report()` plus CSV (`service.ts:445-450`), so it has exactly the report's authorization: `ReadOwnMarketBilling` for a market and `ReadOwnVendorFinance` for a vendor (`service.ts:128-159`). (Verified)
- The two report tools `vendor.finance.report` (`reporting.ts:63-80`) and `market.finance.report` (`manager-reporting.ts:92-105`) need the same permission as the export (Verified). Both return `scope: {from, through, market, currency, timezone}` (`reporting.ts:78`, `manager-reporting.ts:102`). `market` is a string, as the web `FinanceScope` expects (`calculations.ts:69-84`, web `packages/api/src/finance.ts:7-13`). (Verified)
- The web chat receives a read tool's full `data` (`runtime.ts:500-508`, web `assistant.ts:171-173, 303`). `data` is nulled when the viewer loses the tool (`runtime.ts:780-786`). Finance results currently render as the generic facts list (`AssistantChat.tsx:931-955, 1133-1206`). (Verified)
- The Finances page exports with `createFinanceApi(...).export(scope)`. Its download helper is private to that page (`Finances.tsx:70-77, 300-323`). The chat has `documentConnection` = `{endpoint, channelToken, channelId?, onAuthorityFailure?}` (`AdminShell.tsx:201-206`). (Verified) **Inferred:** that object satisfies `createFinanceApi`'s options.
- Both tool descriptions currently send people to the Finances page for the CSV (`reporting.ts:69`, `manager-reporting.ts:98`). (Verified)

### 1.3 Dashboard layout
- The layout is stored in Vendure core's settings store under `vendorDashboard.layout` and `managerDashboard.layout`. It is per user, guarded only by `Authenticated`, and a save replaces the whole value. The shape is `{order, hidden, grid?}`, plus a required `period` of 7/30/90 for vendors. Ids are checked against a pattern only, never against a list. (Verified, `dashboard-preferences.ts:19-76`)
- **The web ignores `order`.** It draws only from `grid`, minus `hidden`. Missing or unknown cells fall back to each widget's default cell (web `packages/ui/src/dashboard-layout.tsx:75-120`). Widget ids, labels, sizes and defaults exist only on the web (`apps/admin/src/vendor/dashboard-layout.ts:20-178`: 10 widgets; `apps/admin/src/market/dashboard-layout.ts:19-146`: 9). (Verified)
  - A real reorder therefore means rewriting the grid, which needs a server copy of the widget sizes and the web's placement logic.
  - Show and hide only touch `hidden`. Today's grid can be kept as it is.
- The web reads and writes through core `getSettingsStoreValue` / `setSettingsStoreValue` (web `packages/api/src/dashboard-preferences.ts:34-105`). (Verified)
- **A tool cannot name these core operations.** (Verified)
  - Register checks 3 and 4 fail either way. Check 3 accepts only plugin SDL, and check 4 rejects an operation in no row (`register.ts:48-91`).
  - `test:assistant-p07` requires each vendor tool's resolver to have plugin `@Allow` metadata (`p07.ts:100-119`).
  - The customer dashboard already solves this with own-scope wrapper operations (`marketplace-commerce/customer-account/api.ts:37, 41, 225-230`, service `dashboard.service.ts:43-53`).
- The access gate reads `activeUserId` from the request context (Verified, `access-gate.ts:72`). **Assumed:** the context passed to a tool's `plan` and `run` carries it too, which the settings-store user scope needs. The wrapper service is called directly, so service resolution is not a concern.
- An open dashboard tab reads the layout once and later saves its whole local state, so it can overwrite an Assistant change (`vendor/dashboard-layout.ts:203-228`). (Verified)
- D41 rows (Verified, roadmap):
  - `vendor-reporting.dashboard` (`:4914-4924`) is the approved gap; its prerequisite is a manager dashboard row.
  - `vendor-settings.preferences-settings-store` (`:1200-1212`) covers the Settings page's time zone and palette, which stay an accepted handoff.
  - The two do not conflict.

### 1.4 Market Day preparation and recap
- `ownMarketPreparation` and `marketPreparationCommand` serve both scopes; `input.scope` is `VENDOR` or `MANAGER` (`preparation.api.ts:19-34`). Manager scope requires `ReadOwnMarketAssignments` to read and `OperateOwnMarketDay` to write, and public markets only (`preparation.service.ts:105-111`). Writes are refused on a cancelled occurrence (`:113-118`). (Verified)
- Commands: (Verified, `:201-276`, `preparation.model.ts:45-94`)
  - Every command requires `expectedRevision`.
  - `DECLARE` is vendor only.
  - `ADD` (title ≤160), `EDIT`, `COMPLETE`, `DELETE`.
  - `REORDER` must be a full permutation of task ids (the list holds at most 100).
  - `SAVE_TEMPLATE`, `DELETE_TEMPLATE`, `APPLY_TEMPLATE`. There are at most 50 templates, and applying one is refused if it is already applied or would pass 100 tasks.
- The manager read also returns a vendor roster with invoices, rentals and readiness (`:322-420`). Tools must not pass it to the model. (Verified)
- **Setup and Closing are a web convention.** A closing task's title starts with `[Closing] `, and closing titles are capped at 150 characters (web `DayChecklist.tsx:7, 165-168, 187`). (Verified)
- Vendor tools exist: `vendor.preparation.read/update/remove` (`market-day.ts:132-223`, group `market-day`, row `vendor-apps.preparation`). `manager-day.ts` already imports `MarketPreparationService` and the grants (`:6-21`). (Verified)
- Register row `manager-day.market-day` already lists all three operations plus `ownMarketDayRecap` at R4 (roadmap `:7429-7509`). New manager tools only join its `toolNames`. (Verified)
- `ownMarketDayRecap` (`market-day.service.ts:274-327, 415-505`), in manager scope, returns counts and totals only. Billing and attendance fields become null without their permission. It has no customer data and no vendor sales. The server does not check that the day is finished; the web shows the recap only after finishing (`DayActions.tsx:144`). (Verified)
- `market.dayChecklist.read` is the readiness projection, not preparation tasks (`manager-day.ts:161-172`). (Verified)
- `AssistantChat.tsx` has no labels for any preparation or Market Day tool, so the raw tool name is shown (`:866-922, 1164-1166`). (Verified)

## 2. Tools and changes (owner answers applied)

### 2.1 Finance: Download CSV on the report result (web only, plus two descriptions)
- **Button.** When `vendor.finance.report` or `market.finance.report` succeeded and `data.scope` is present, the tool card shows **Download CSV (full report)**. Clicking it calls `createFinanceApi(connection).export(data.scope)` and saves the file in the browser. The file never passes through the model or the conversation.
  - The label says "full report" because `view`, `offset` and `includeDaily` only trim what the model sees.
  - There is no button when `data` is null (access lost) or the call failed.
  - A server refusal shows the shared safe error inline.
- **Shared helper.** `download(blob, filename)` moves from `Finances.tsx` to a shared module, and both call sites import it. This is the first download control in the chat; it is recorded in `UI_COMPONENTS.md` (shared `Button`, no new styling system).
- **Descriptions.** Both descriptions change "download the CSV from the Finances page" to say that the chat shows a Download CSV button under the result. No input change. **Assumed:** a description-only change to an R0 tool needs no version bump; the writer checks.
- No new operation and no register change. `ownFinanceExport` is called by the browser, not by a tool.

### 2.2 Dashboard layout: show, hide, reorder and resize (Q2 owner answer, Q3a)
- **Native wrapper (API, platform-identity).** Two own-scope operations next to `dashboard-preferences.ts`:
  - `ownDashboardLayout: JSON`
  - `saveOwnDashboardLayout(input: JSON!): JSON!`
  - Both are `@Allow(Authenticated)`. The key is chosen by the active channel: a vendor channel uses `vendorDashboard.layout`, a market channel `managerDashboard.layout`. Each calls the existing field validation and the settings store.
  - The web dashboards keep using the core operations and do not change.
- **Server copy of the layout rules (API, new module).**
  - The widget tables per workspace: id, label, default cell, and size limits `minW/maxW/minH/maxH` (vendor 10 widgets, manager 9; `urgent` and `kpis` are fixed full-width, one-row bands).
  - A port of the web's pure grid functions: `clampItem`, `compact`, `moveItem`, `resizeItem`, `freeCell`, `order` (web `packages/ui/src/dashboard-grid.ts`, about 200 lines), plus `settleGrid`, `normalizeGridLayout` and `defaultGridLayout` (`packages/ui/src/dashboard-layout.tsx:54-172`). The grid is 8 columns wide.
  - A comment in both copies names the other.
  - **Parity check** (no database, in the batch suite): when the sibling web checkout is present, it loads the web's pure grid file and widget tables and runs the same fixture layouts (move, resize, push-down, missing cells) through both. Any difference fails. **Inferred:** `dashboard-grid.ts` has no imports beyond its own types, so the test can load it directly; the writer confirms.
- **Tools** (group `settings`; about 3.5 KB in total, about 1.8 KB of it market):
  - `vendor.dashboard.read` and `market.dashboard.read` (R0). Every widget with its id, label, shown or hidden, its cell `{column, row, width, height}` and its size limits. A never-saved layout (`null`) is read as the default layout.
  - `vendor.dashboard.save` and `market.dashboard.save` (R1). Input is an ordered list of up to 20 `changes`, each one of:
    - `show {widget}`
    - `hide {widget}`
    - `move {widget, column, row}` (1-based)
    - `resize {widget, width, height}`

    Details:
    - `widget` is an enum of that workspace's widget ids.
    - Changes are applied in order with the ported functions, exactly as the drag editor applies them. Other widgets are pushed aside and the grid is compacted.
    - A size outside the widget's limits, or a move of a fixed band, is refused with the allowed range (not silently clamped).
    - A no-op is refused.
    - The save writes `grid` and `hidden`, sets `order` from the grid, and keeps the vendor `period` (`'30'` when nothing was saved yet).
    - `revisions: {layout: fingerprint(stored value)}`, so a change between preview and approval is stale.
- **Card: mini map (Q2b).** The preview carries `dashboardLayout: {columns: 8, before: cells[], after: cells[]}`, where each cell is `{id, label, column, row, width, height, hidden}`. The web draws a small before and after grid with widget names, highlights the widgets that changed, and adds a short list ("Moves Recent orders to row 1", "Makes Sales over time full width", "Hides Top customers").
  - The card extension follows the `teamChange` pattern from P13-7: an optional preview field and its own card module.
  - Note on the card: "Reload any open dashboard tab before editing its layout there, or it may overwrite this change."
- **Register:** row `vendor-reporting.dashboard` gets the two wrapper operations, its two vendor tools and risk R1. A new row `manager-reporting.dashboard` gets the same for the market tools. Both close the D41 gap fully (palette, time zone and period stay native).

### 2.3 Market Day preparation (manager scope), recap and live attendance (Q4 and Q5 owner answers)
- New tools in `manager-day.ts`, group `market-day` (about 2.5 KB):
  - **`market.preparation.read`** (R0, `ReadOwnMarketAssignments`). Input `{occurrenceId}`. Returns market, date, `editable`, all tasks (at most 100) in list order as `{id, phase: setup|closing, title, complete}`, and templates `{id, name, taskCount, applied}`.
    - The prefix is stripped and reported as `phase`.
    - No paging, because a reorder needs the full list: 100 tasks at the 160-character title cap are about 22 KB, under the 32,000-character tool-content limit (`runtime.ts:27`; Inferred estimate).
    - It never returns the vendor roster, invoices or rentals.
  - **`market.preparation.update`** (R2, `OperateOwnMarketDay`). `change` is one of:
    - `addTask {title, phase}`
    - `renameTask {taskId, title, phase?}`
    - `checkTask {taskId, complete}`
    - `reorder {taskIds}`
    - `saveTemplate {templateName, templateTasks, templateId?}`
    - `applyTemplate {templateId}`

    Details:
    - `phase: closing` adds the `[Closing] ` prefix, with a 150-character title cap; setup titles stay at 160.
    - `reorder` takes the whole list in its new order (owner answer Q5), as the vendor tool does: every current task id exactly once, at most 100. A missing, extra or repeated id is refused. The card shows the old and new order, each grouped by Setup and Closing.
    - No readiness change (`DECLARE` is vendor only).
    - `revisions: {preparation, template?}` and no `sourceVersion`, which is undefined in manager scope.
    - The card shows the market, the date and the change.
  - **`market.preparation.remove`** (R4, destructive, limit 1, `OperateOwnMarketDay`). Exactly one of `taskId` or `templateId`. The user types the task title or template name to confirm, as on the vendor tool.
- **Recap at any time (Q4 owner answer).** `market.day.read` gains `recap: boolean` (version bump).
  - When set, it adds the manager recap: confirmed vendors, check-ins and attendance follow-ups, requests resolved, outstanding balance and fees by method, and the comparison baseline. Fields the member lacks are null.
  - It adds `final: true` when the day is finished, and `final: false` with the note "so far; can change until the day is finished" when it is not.
  - **Assumed:** `ownMarketDayRecap` works on an unfinished day, since the server has no finished check (Verified) and only the web waits. The batch suite runs it mid-day.
- **Live attendance names (Q4 owner answer: "Who hasn't checked in yet?").** `market.attendance.read` already filters by status (`AWAITING`), but returns only directory record numbers (`manager-day.ts:30-35`).
  - It gains `vendor` (business name) and `booth` from the record's stored snapshot (`attendance.service.ts:244-251, 506-511`; Verified), with a version bump. The table gains the same two columns.
  - No contact details, notes or staff identities are added.
  - Its permission is unchanged (`OperateOwnMarketDay`).
- **Register:** row `manager-day.market-day` `toolNames` gains the three preparation tools (the operations and R4 are already there). The attendance row is unchanged (same operation).
- **Labels:** `AssistantChat.tsx` gains labels for the three new tools, the four dashboard tools, and the three existing `vendor.preparation.*` tools, which show raw names today.

### 2.4 Request-size cap (Q1a)
- `maxProviderInput` goes from 256,000 to 320,000 B.
  - On Opus 5.5 the worst-case reservation becomes about $10.57 at 4,096 output tokens and $11.52 at 16,000, both under the $12 per-call cap.
  - About 62 KB of headroom is left on the layout-editor path. Email HTML work with full history can still exceed the cap and fails closed (see the implementation record).
  - It also lets the worst case fit at `ASSISTANT_MAX_OUTPUT_TOKENS` 16,000, which failed closed at 256,000 (262,882 B).
- The tool-loading worst-case assertions stay as they are against the new cap. One assertion is added: the worst-case first and second calls' Opus reservation stays under `maxCallMilliCredits`.

## 3. Cards
- **Finance:** no approval card; a button on the read result.
- **Dashboard:** a mini-map card extension (before and after grid plus a change list) and the reload note.
- **Preparation:** generic card with fields (market, date, task or template, phase), old and new order for a reorder, and the typed confirmation for removal. No web card extension.

## 4. Files and owners (one writer per file; API first, then web)

| Writer | Agent | Files |
| --- | --- | --- |
| API | general-purpose, opus, high (multi-file feature, destructive tool, credit cap) | `src/plugins/platform-identity/dashboard-preferences.ts` + its plugin/API registration (wrapper operations); new `src/plugins/assistant/dashboard-grid.ts` (widget tables + ported grid functions); new `src/plugins/assistant/domains/dashboard.ts` (4 tools); `assistant.plugin.ts` + `workspace-record.ts` (`dashboardLayout` preview type); `domains/index.ts`; `domains/manager-day.ts` (3 tools, recap flag, attendance names); `domains/reporting.ts`, `domains/manager-reporting.ts` (descriptions); `tool-groups.ts`; `credit-rate.ts`; `test/assistant/tool-loading.ts` (reservation assertion, pinned lists); `test/assistant/run.ts` (the pinned staff discovery list at `:173-180` gains `market.preparation.read` and, because the dashboard tools need only `Authenticated`, `market.dashboard.read/save`); new `test/assistant/p13-11a.ts` + `package.json` script `test:assistant-p13-11a`; `src/gql/*` only if the build regenerates it |
| Web | frontend-developer, opus, medium (base: `origin/main`; the main checkout's `ai-assistant/chat-redesign` has no commits beyond it, Verified) | new `apps/admin/src/assistant/finance-export.tsx`; new `apps/admin/src/assistant/dashboard-change.tsx` (mini map, reusing the dashboard's widget labels); `ActionPreview.tsx` (hook the extension); `assistant.css`; `packages/api/src/assistant.ts` (preview type + GraphQL selection); `AssistantChat.tsx` (labels, hook the button); `apps/admin/src/finance/Finances.tsx` (import the shared download helper); the shared download module (placed per `COMPONENT_USAGE_GUIDE.md`, after searching for an existing one); `UI_COMPONENTS.md` |
| Orchestrator | — | this plan; `docs/AI_ASSISTANT_ROADMAP.html` (rows `vendor-reporting.dashboard`, new `manager-reporting.dashboard`, `manager-day.market-day`, finance rows' notes, changelog); `docs/AI_ASSISTANT_IMPLEMENTATION.md`; API `docs/platform/contracts.md` (wrapper operations), `docs/platform/backlog.md` |

## 5. Tests (minimal, per project rules; database suites one at a time, never in parallel)
- New `test/assistant/p13-11a.ts`:
  - Dashboard:
    - Show, hide, move and resize per workspace, and several changes applied in order.
    - A move pushes others aside, exactly as the web does.
    - Out-of-limit sizes and band moves are refused.
    - Unknown ids are refused.
    - A never-saved layout reads as the default.
    - `period` is kept.
    - Stale after a native change.
    - A vendor member cannot reach the manager key.
    - Grid parity with the web files when present.
  - Preparation:
    - Add a closing task (prefix and cap).
    - Rename and check.
    - Reorder with the full list, refusing a missing, extra or repeated id.
    - Save and apply a template.
    - Remove with typed confirmation.
    - Refusal on a cancelled occurrence.
    - A reader without `OperateOwnMarketDay` is refused writes.
    - The read never contains roster keys.
  - Recap: on a finished day (`final: true`) and mid-day (`final: false`).
  - Attendance: vendor name and booth on each record.
  - Finance: the two descriptions mention the button.
- Run, in this order:
  - `npm run build:local`.
  - `npm run test:assistant-register` (no database). The 7 known market-payments mismatches are expected and no new ones.
  - The size script (no database): the market registry's definition bytes, and every group at most 24,000 B.
  - `npm run test:assistant-p13-11a` **alone**.
  - `npm run test:assistant-tool-loading` **alone** (the byte bound and the reservation assertion; Q6).
  - `npm run test:assistant-p07` **alone** (`@Allow` parity for the new vendor tools; Q6).
  - `npm run test:assistant-security` **alone** (the pinned staff discovery list changes; Q6).
- Web: `tsc` on the touched files. No new web tests unless the owner asks.
- The API and web PRs merge together (the web chat selects `preview.dashboardLayout`, so it needs the new API).

## 6. Owner manual QA (draft)
Use `vendure_demo_market_ops`: the Boerne Market Manager and the Manna Roots Vendor (owners, with the Assistant). No migration.

| Check | Prompt | Expected |
| --- | --- | --- |
| A. Vendor finance CSV | "Show my finance report for last month." | The result card has **Download CSV (full report)**. The file matches the Finances page export for the same dates. |
| B. Market finance CSV | Same in the market workspace. | Same; the file is the market report. |
| C. Vendor dashboard | "Hide Top customers, move Recent orders to the top and make Sales over time full width." | One card with a before and after mini map and three change lines. After approval and reloading the dashboard, it matches the after picture. "Show Top customers again" brings it back. |
| D. Manager dashboard | "Make Booth availability bigger and hide Vendor documents." | Same in the market workspace. Asking to resize Key metrics or to make a widget larger than allowed is refused with the allowed range. |
| E. Stale | Prepare C, change the layout on the dashboard, then approve. | "The record changed after this preview"; nothing applied. |
| F. Preparation | On an upcoming market date: "Add a closing task 'Stack tables'", then "check it off", then "put my closing tasks in this order: ..." | Each change is a card; the reorder card shows the old and new order. Market Day shows the tasks under Closing, in order, checked. |
| G. Templates and removal | "Save these tasks as a template 'Standard day'", then apply it to another date, then "delete the task 'Stack tables'". | The template is saved and applied once (a second apply is refused). Removal asks to type the title. |
| H. Live day | During a market day (or on a date with expected vendors): "Who hasn't checked in yet?" then "How is the day going so far?" | Vendor names and booths of those still awaiting check-in, matching Attendance. The recap is labelled as "so far". After finishing the day, the same question gives the final recap matching the native dialog. |

## 7. Owner answers (2026-12-11)

1. **Request-size cap: (a) as recommended.** Raise `maxProviderInput` to 320,000 B.
2. **Dashboard scope: owner answer "show, hide, reorder and resize"** (beyond both offered options). The server gets a copy of the grid rules with a parity check (section 2.2).
   - 2b. **Card: mini map, as recommended.**
3. **Access: (a) as recommended.** Own-scope wrapper operations.
4. **Recap: owner answer "any time; the Assistant should read live data, e.g. 'Who hasn't checked in yet?'".** The recap is available mid-day and labelled "so far", and attendance gains vendor names and booths (section 2.3).
5. **Reorder: (b) the whole list**, like the vendor tool.
6. **Tests: (a) as recommended.** Run p13-11a, tool-loading, p07 and security, one at a time.

## 8. Out of scope
- Dashboard palette, time zone and period (D41 handoff; period is kept, not edited).
- Vendor recap through the Assistant, and readiness declaration for managers.
- Recording check-ins by name: `market.attendance.record` still takes a record id (the model can now map a name to it from the read).
- A Market Day page link from tool results (preparation is not in the page table).
- An "Open Finances" link with the same filters (the button covers the need).
- Rental image upload (P13-11b) and everything after it.

## 9. Contract (fixed 2026-12-11, shared by the API and web writers)

```graphql
# dashboardLayout: P13-11a dashboard change (vendor.dashboard.save, market.dashboard.save). Part of the hashed preview, never sent
# to the model (the model sees fields and notes). column and row are 1-based; columns is the grid width (8).
# changes are the plain-language change lines, in the order applied ("Hides Top customers", "Moves Recent orders to row 1, column 1",
# "Resizes Sales over time to 8 wide by 2 tall").
type AssistantPreviewDashboardCell { id: String! label: String! column: Int! row: Int! width: Int! height: Int! hidden: Boolean! }
type AssistantPreviewDashboardLayout {
    columns: Int! before: [AssistantPreviewDashboardCell!]! after: [AssistantPreviewDashboardCell!]! changes: [String!]!
}
# AssistantPreview gains: dashboardLayout: AssistantPreviewDashboardLayout
```

- `before` and `after` list every widget of the workspace (hidden ones included, with `hidden: true`), in grid reading order (row, then column).
- Web selection adds `dashboardLayout { columns before { id label column row width height hidden } after { id label column row width height hidden } changes }` to the preview selection in `packages/api/src/assistant.ts`.
- Finance needs no contract change: the button reads `message.data.scope` (`{from, through, market, currency, timezone}`) from `vendor.finance.report` and `market.finance.report` results.
- Preparation uses the generic card: reorder fields "Old order" and "New order" hold numbered lines grouped by "Setup" and "Closing".
- New tool names: `vendor.dashboard.read`, `vendor.dashboard.save`, `market.dashboard.read`, `market.dashboard.save`, `market.preparation.read`, `market.preparation.update`, `market.preparation.remove`.
