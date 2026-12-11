# AI Assistant P13-7: custom team grants (plan)

Status: **Approved by the owner 2026-12-10 ("Approve as recommended"): every question in section 7 takes its recommended answer (a).** Implementation follows the contract in section 9. **Implemented 2026-12-10; owner QA passed 2026-12-10 (A to H)**; the record, deviations and QA checklist are in `AI_ASSISTANT_IMPLEMENTATION.md` (P13-7 section).

Branch `ai-assistant/p13-7-team-grants` in both repositories, cut from `origin/main` (API `4f3fbdc`, web `d0f5749`). The web base includes the redesigned Assistant chat (`4ae78c9`: tinted tool cards, progressive reveal, status pill, effort dropdown), so every card change in this plan builds on that UI.

Scope: register row `shared-account.team-change`. Today the Assistant can apply a preset (`account.team.setPreset`) or revoke (`account.team.revoke`). This batch adds the remaining gap: **custom per-permission grants and owner-only delegation ceilings**, in vendor and market workspaces. The POS coupon pricing part of P13-7 stays deferred (D33).

## 1. What exists (verified 2026-12-10)

**Native service.** `BusinessTeamService.change(ctx, id, { role, permissions, delegationCeiling?, revoke?, expectedRevision? })` (`src/plugins/platform-identity/business-team.service.ts:117-169`) already supports custom grants and ceilings. The Team page and `changeBusinessEmployee` use it.
- It takes the `business-team:<channel>` advisory lock, then a row lock on the target.
- It refuses the actor themself, the owner, inactive members and other businesses.
- `expectedRevision` must equal the target's `grantRevision`.
- Every grant and ceiling entry must be delegable. `UseOwnAssistant` can never be in a ceiling, and only administrators can have a ceiling.
- A non-owner administrator cannot touch administrators, assign the administrator role, pass any ceiling, or add or remove `UseOwnAssistant`. Every grant in the old and new sets must be in the administrator's own grants and in their ceiling.
- If an administrator's change omits the ceiling, the ceiling is kept. Demotion or revocation empties it.
- It writes the audit event `BusinessEmployeeAuthorityChanged` and the durable event `MembershipChanged`, with before and after grants and ceiling. It sends no email.

**Gaps in the service that matter for a preview.**
- No dry-run validator covers custom grants with a ceiling. `validateProposal`/`validateAuthority` (:27-47) take no ceiling.
- `change()` itself skips the base-permission check (`ReadOwnVendorIdentity` / `ReadOwnMarket`) and the 100-item cap; only `validateAuthority` enforces them.

**Catalog.** `business-capabilities.ts:2-38`:
- Vendor: 31 delegable permissions. Market: 30. Both include `UseOwnAssistant`.
- Presets: administrator, lead and staff. No preset contains `UseOwnAssistant`.
- The backend has no human labels; most `PermissionDefinition` descriptions are placeholders (`permissions.ts:59-65`).
- The Team page humanises and groups permissions with module-private `label()` and `group()` (`apps/admin/src/team/TeamWorkspace.tsx:39-62`). The five groups are: Payments and billing; Products and orders; Documents and relationships; Business and team; Market operations.

**Assistant team tools.** `src/plugins/assistant/domains/account-operations.ts`.
- `setPreset` (:72-99) is R4 with the `business-team` transaction. It binds the target's `grantRevision`.
- Its card lists current and new permissions as comma-joined raw codes, and the typed confirmation is the employee name.
- It never passes a ceiling. So it keeps an administrator's ceiling, empties it on demotion, and an owner-applied preset drops `UseOwnAssistant`. The P13-5b record lists the last effect as a choice for review; the card shows none of the three.
- `registry.ts:56-60` admits `business-team` tools only through a hard-coded `teams` map.
- `preview()` truncates to 60 fields (`domains/define.ts:38`).
- Tool `available` is a static plugin-option check.
- Authorization at every stage (discovery, prepare and execute) is `ToolExecutor.allowed` (`tool-executor.ts:87-99`). The contract type already declares `authorization.ownerOnly` (`contract.ts:25`), but nothing reads it yet. The principal carries `owner` since P13-5b.
- The permissions `list()` returns for a member are its stored managed-role grants, filtered to the delegable catalog (`business-authority.ts:26`): the same list `change()` overwrites.

**Card UI (redesigned chat).**
- `ActionPreview` (`apps/admin/src/assistant/ActionPreview.tsx`) renders any server preview generically inside the tinted `.assistant-tool-card`:
  - title and risk badge, then the effect;
  - all notes joined in one `Alert` (warning for R4);
  - fields as a `dl.assistant-facts` of plain strings;
  - the typed-confirmation `Input`, then `FarmstandButton` Decline and Approve.
- Tool-specific cards extend `ActionPreview` (precedent `layout-proposal.tsx`, `COMPONENT_USAGE_GUIDE.md:189`).
- The new progressive reveal holds tool and approval cards behind the reply being revealed. Meanwhile the status pill shows "Preparing N results" (`AssistantChat.tsx:350-450`), so a new card needs no reveal-specific work.
- `toolLabels` (`AssistantChat.tsx:865-897`) has no `account.team.*` entries, so team cards show the raw tool name as their badge.

**Baseline checks.** `npm run test:assistant-register` (no database) fails today with 10 mismatches, none in team rows:
- the 7 known market-payments ones;
- 3 new unclassified packing-list operations from the merged packing-lists PR: `ownPackingLists`, `saveOwnPackingList`, `deleteOwnPackingList`.

## 2. Proposed tools

| Tool | Risk | Who | Input | Native path |
| --- | --- | --- | --- | --- |
| `account.team.setGrants` (new) | R4, `business-team` | Owner, or an administrator with `ManageOwnVendorMembership` / `ManageOwnMarketTeam`, within native limits | `memberId`, optional `role` (default: keep), `add: string[]`, `remove: string[]` | `BusinessTeamService.change` |
| `account.team.setCeiling` (new) | R4, `business-team` | Owner only; the target must already be an administrator (Q4) | `memberId`, `add: string[]`, `remove: string[]` | `BusinessTeamService.change` with `delegationCeiling` |
| `account.team.setPreset` (existing) | R4 | unchanged | unchanged | card notes only (Q6) |
| `account.team.read` (existing) | R0 | unchanged | unchanged | adds `delegationCeiling` per member, **owner only**, as the native list already does (`business-team.service.ts:69`) |

**Why deltas, not full sets.** The service needs a full set. A full-set input turns every permission the model forgets into a silent removal: in P13-5 QA, Haiku 5.5 already misread the team data. With deltas, the server computes the full set: current − remove + add.
- It refuses an unknown code, a code in both lists, adding one already held and removing one not held, each with a clear message.
- A request that changes nothing is refused.

**Why two tools.**
- Each card stays short, which matters for the 60-field cap and the 360px dock.
- The ceiling tool can be hidden from non-owners. Wire the existing `authorization.ownerOnly` flag into `ToolExecutor.allowed` (refuse unless `principal.owner`). Because `allowed` runs at discovery, prepare and execute, administrators are never offered a tool that always fails.

**Delta base.** The current set is the member's stored grants from `list()`, the same list `change()` replaces, read inside the `business-team` transaction.

**Plan-time validation in the service, not the adapter.** Add `BusinessTeamService.validateChange(ctx, id, input)`. It runs the same checks as `change()` without writing, through one shared private check that both methods call, so the preview and the write cannot drift.
- The shared check also refuses removing the base permission (`ReadOwnVendorIdentity` / `ReadOwnMarket`). This is native parity: Team shows that row disabled as "Required workspace access" (`TeamWorkspace.tsx:117,131`), and `change()` is the only path that skipped the check. The 100-item cap is moot (31 permissions at most), but the shared check enforces it anyway.

**Approval binding.**
- `revisions` = target `grantRevision` + a fingerprint of the target's current ceiling (sorted) + the actor's ceiling for non-owners.
- All permission lists in data and preview are **sorted**, so the rebuilt preview hashes identically at approval.
- The typed confirmation is the employee name, as for `setPreset` and `revoke`.
- `run` passes `expectedRevision`. `setGrants` passes no ceiling: native semantics keep it for administrators and clear it on demotion, and the card says which. `setCeiling` passes the target's current grants and role unchanged.

## 3. Approval card

**Recommended (Q1): a team-change card extension with one shared label source.**
- Move `label()` and `group()` from `TeamWorkspace.tsx` into a new `apps/admin/src/team/permission-labels.ts`, used by both the Team page and the card. This is a pure move; Team output is unchanged.
- Add an optional structured `teamChange` property to the preview. It holds raw codes: role before and after, grants added and removed, unchanged count, ceiling added and removed, and ceiling effect (kept, cleared or set). It is part of the hashed preview, like `layoutPlan` and `email`.
- `apps/admin/src/assistant/team-change.tsx` extends `ActionPreview` in the `layout-proposal.tsx` style. It renders **Added** and **Removed** lists grouped by the Team page's five sections with human labels, "N permissions unchanged", and a separate "Delegation ceiling" section.
  - An empty ceiling reads "Delegates nothing".
  - Inside the existing tinted card it uses `@market/ui` primitives already used by `ActionPreview` and Team: a list in `dl.assistant-facts` rows, and `Badge` for added and removed. It adds no new primitive and no new palette values.
  - Long lists collapse under `details`, like `.assistant-records`.
- The generic `fields` stay (sorted raw codes, grouped into at most a few rows). The model still sees them, and any other client still has a readable fallback.

Alternative: server-built grouped rows on the generic card. It needs no web change and follows P13-8b, but the labels would be a second copy that can drift from Team, and the values stay plain strings.

**Notes on every team card** (one `Alert`, R4 warning):
- "Gives Assistant access" or "Removes Assistant access" whenever `UseOwnAssistant` changes.
- "Administrator delegation ceiling kept" or "cleared by this change".
- One line when the change adds a sensitive permission (Q9): team management, refunds, cancellations or billing, finance or customer data, outbound email, POS configuration, or catalog publication.

**Chat polish:**
- `toolLabels` entries for all `account.team.*` tools, for example "Team access" and "Team invitation".
- The success headline links to the workspace's Team page.

## 4. Files and owners (one writer per file; API first, then web)

| Writer | Agent | Files |
| --- | --- | --- |
| API | general-purpose, opus, high (permission code) | `src/plugins/platform-identity/business-team.service.ts` (shared check + `validateChange`); `src/plugins/assistant/domains/account-operations.ts` (two tools, read ceiling, setPreset notes); `src/plugins/assistant/registry.ts` (`teams` map); `src/plugins/assistant/tool-executor.ts` (`ownerOnly` in `allowed`); `src/plugins/assistant/assistant.plugin.ts` + `workspace-record.ts` (`teamChange` preview type); `test/assistant/p13-team.ts` |
| Web | frontend-developer, opus, medium | `packages/api/src/assistant.ts` (type + GraphQL selection), `packages/api/schema/admin.graphql` + codegen output, `apps/admin/src/team/permission-labels.ts` (new), `apps/admin/src/team/TeamWorkspace.tsx` (import only), `apps/admin/src/assistant/team-change.tsx` (new), `ActionPreview.tsx` (hook the extension), `AssistantChat.tsx` (`toolLabels`), `assistant.css`, `UI_COMPONENTS.md` (note under AI assistant chat presentation) |
| Orchestrator | — | `docs/AI_ASSISTANT_IMPLEMENTATION.md`, `docs/AI_ASSISTANT_ROADMAP.html` (row `toolNames`, P13-7 record, packing classification if Q8), API `docs/platform/contracts.md` |

## 5. Tests (minimal, per project rules)

- API `test/assistant/p13-team.ts`, new section(s), with the pinned tool and discovery lists updated:
  - Owner adds and removes grants, including `UseOwnAssistant`.
  - An administrator within the ceiling succeeds, and outside it is refused. An administrator cannot add or remove `UseOwnAssistant`, cannot target an administrator, and is not offered `setCeiling`.
  - Removing the base permission is refused. Unknown, duplicate, no-op and conflicting deltas are refused.
  - Owner ceiling set, empty ceiling and `UseOwnAssistant`-in-ceiling refused. A ceiling on a non-administrator is refused.
  - Stale: a native change between preview and approval makes the approval stale. A changed ceiling makes it stale too.
  - Replay and foreign business are refused. The preview hash is stable when rebuilt. `setPreset` notes for ceiling and Assistant access.
- Run, in this order:
  - `npm run build:local`.
  - `npm run test:assistant-register` (no database). It reads the web roadmap, so the orchestrator's `toolNames` and P13-7 register edits land first. It fails with 10 mismatches today; it should drop to 7 with Q8(a), the known market-payments ones.
  - `npm run test:assistant-p13-team` **alone**. It is database-backed; never run it in parallel with any other suite.
- Optional second database suite (Q10): `npm run test:assistant-p07`. It is registry-driven (`p07.ts:50-52`): it checks every contract, the new ones included, against the resolver's `@Allow` metadata and the strict-input rules, and it covers the vendor `setPreset` flow. Run it only after p13-team finishes.
- Web: `tsc` on touched files. No new web tests unless the owner asks.
- The API and web PRs merge together: the web GraphQL selection asks for the new `teamChange` preview field.

## 6. Owner manual QA (draft)

Use the P08 market accounts in `vendure_demo_market_ops`: owner `assistant-p08-owner@test.invalid`, reader membership 145 (staff, `ReadOwnMarket` and `ReadOwnMarketBilling`). Plus one vendor owner and employee from the P07 fixtures. No migration is expected.

| Check | Prompt | Expected |
| --- | --- | --- |
| A. Add | "Let member 145 read market applications." | The card's Added list shows the permission with the same label Team uses for `ReadOwnMarketApplications`, plus "2 permissions unchanged" and the role kept. A wrong name is refused; approval applies once; Team matches. |
| B. Remove | "Remove billing read access from member 145." | Only a Removed list (`ReadOwnMarketBilling`, with its Team label); approval applies. Asking to remove market read access is refused (required workspace access). |
| C. Assistant access | "Let member 145 use the Assistant." | Note "Gives Assistant access"; after approval the reader has the Assistant. Then remove it again. |
| D. Ceiling | As owner, make a test member administrator on Team, then "Limit what they can delegate to reading applications." | Delegation ceiling section; administrator-only; Team shows the ceiling. |
| E. Administrator limits | As that administrator (with Use Assistant): ask to give someone billing access outside the ceiling, and ask about the ceiling tool. | Refused with a clear reason; no ceiling tool offered. |
| F. Stale | Prepare a change, edit the same member on Team, then approve. | "The record changed after this preview"; nothing applied. |
| G. Vendor | Repeat A in a vendor workspace. | Same behaviour with vendor permissions. |

Restore member 145 afterwards.

## 7. Owner questions (recommended answer first)

1. **Card.** (a) *Recommended:* a team-change card extension using the Team page's labels, moved to a shared module. (b) Server-built rows on the generic card, with no web change but a second copy of the labels.
2. **Tool input.** (a) *Recommended:* add/remove deltas in two tools, `setGrants` and an owner-only `setCeiling`. (b) One tool taking a full permission set and an optional ceiling.
3. **Use Assistant through the Assistant.** (a) *Recommended:* the owner may grant or remove it with `setGrants`; the card calls it out; administrators are refused, as on Team. (b) Keep it on Team only.
4. **Ceilings.** (a) *Recommended:* owner only, for an existing administrator. To make someone an administrator with a ceiling, first change the role (preset or `setGrants`), then set the ceiling: two cards. An empty ceiling is allowed and shown as "Delegates nothing". (b) Allow role change and ceiling in one card.
5. **Base permission.** No decision needed. Team does not let anyone untick it, so the Assistant refuses removing it (native parity).
6. **`setPreset` silent effects.** (a) *Recommended:* add notes for "Removes Assistant access" and "ceiling kept or cleared". A `setPreset` approval pending at deployment becomes stale (P13-5 precedent; no version bump). (b) Leave `setPreset` unchanged.
7. **Employee notification.** Grant and role changes notify no one: the inbox projector reads `previousStatus`/`previousRole`, but `change()` writes `beforeStatus`/`beforeRole`, so only revocation notifies. (a) *Recommended:* out of scope; log it in the backlog as a native bug. (b) Fix it in this batch, which changes native Team behaviour too.
8. **Register housekeeping.** (a) *Recommended:* classify the three new packing-list operations as out of scope in the register during this batch, so `test:assistant-register` returns to the known baseline. (b) Leave them.
9. **Sensitive-permission note.** (a) *Recommended:* one card note when the change adds team management, refunds, cancellations or billing, finance or customer data, outbound email, POS configuration or catalog publication. (b) No extra note.
10. **Second test suite.** (a) *Recommended:* also run `test:assistant-p07` after p13-team, one at a time, because it checks every new contract against `@Allow` and strict inputs. (b) Only `test:assistant-p13-team`.

## 8. Out of scope

- POS coupon pricing (D33).
- Invitations with custom grants: `account.team.invite` stays preset-based. It could reuse this card later.
- Bulk changes across several employees.
- Native Team page behaviour, other than the pure helper move.
- Production, billing and live providers (P12 gates stay open).

## 9. Contract (fixed 2026-12-10, shared by the API and web writers)

**Tool inputs (strict).**
- `account.team.setGrants`: `{ memberId: int, role?: 'administrator'|'lead'|'staff', add?: string[], remove?: string[] }`.
- `account.team.setCeiling`: `{ memberId: int, add?: string[], remove?: string[] }`. `authorization.ownerOnly: true`.
- Both are R4, `business-team`, `business: 'shared'`, row `shared-account.team-change`, version 1, operation `changeBusinessEmployee`, and the employee name is the typed confirmation.

**New preview property** `teamChange`. It is part of the hashed preview and is never sent to the model, like `email`. All lists are sorted raw permission codes.

```graphql
type AssistantPreviewTeamChange {
    employee: String!          # display name, same as confirmText
    roleBefore: String!
    roleAfter: String!
    added: [String!]!          # grants added
    removed: [String!]!        # grants removed
    unchanged: Int!            # grants kept
    ceilingEffect: String!     # 'none' (target is not and will not be an administrator, or the actor cannot see ceilings)
                               # | 'kept' (administrator stays administrator; ceiling untouched)
                               # | 'cleared' (administrator demoted; ceiling emptied)
                               # | 'set' (setCeiling)
    ceilingAdded: [String!]!   # 'set' only
    ceilingRemoved: [String!]! # 'set' only
    ceilingAfter: [String!]!   # owner only: the ceiling after the change for 'kept' and 'set'; [] otherwise ([] with 'set' = delegates nothing)
    assistantAccess: String    # 'granted' | 'removed' | null when UseOwnAssistant does not change
}
# AssistantPreview gains: teamChange: AssistantPreviewTeamChange
```

- `setGrants`, `setCeiling` and `setPreset` all return `teamChange`. `revoke` does not.
- Generic `fields` stay for the model and as a fallback: Employee, Membership ID, Current role, New role, Permissions added, Permissions removed, Permissions unchanged (count), and for owners Delegation ceiling (codes or "Delegates nothing"). When `teamChange` is present, the web card renders its own content from it in place of the generic `fields`.
- Server-built `notes` (plain strings) cover Assistant access granted or removed, the ceiling kept or cleared, and the sensitive-permission line (Q9).
- `account.team.read` member rows gain `delegationCeiling: string[]`, owner only (empty for other callers), as `list()` already returns.
