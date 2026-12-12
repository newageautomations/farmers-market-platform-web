import type { AssistantAction, AssistantPreviewTeamChange } from '@market/api';
import { vendorPath } from '@market/admin-core';
import { Badge } from '@market/ui';
import { group, label, roleLabel } from '../team/permission-labels';

/**
 * P13-7 team-change content for ActionPreview. When a preview carries `teamChange`, the card shows
 * this in place of the generic fields list; its title, notes, typed confirmation and buttons are
 * unchanged. It extends ActionPreview like layout-proposal.tsx does: the existing
 * `.assistant-facts` rows, `Badge` and the `.assistant-records` disclosure, with the Team page's
 * own labels and sections from team/permission-labels.ts. No new primitive.
 */
export function teamChangeOf(
  action: AssistantAction,
): AssistantPreviewTeamChange | null {
  return action.preview?.teamChange ?? null;
}

/** True for every Assistant team tool (`account.team.*`). */
export const teamTool = (tool: string) => tool.startsWith('account.team.');
/** P13-8c: the email automation tools link to the Automations page of the same workspace. */
export const automationTool = (tool: string) =>
  tool.startsWith('account.email.automation');
export const automationsPage = () =>
  teamPage()?.replace(/\/team$/, '/email/automations') ?? null;
/** P13-6c: the email template and design tools link to the Email templates page of the same workspace. */
const emailTemplateTools = new Set([
  'account.email.templateDraft',
  'account.email.templateHtmlDraft',
  'account.email.designDraft',
  'account.email.templatePublish',
  'account.email.resetTemplateDraft',
  'account.email.campaignDesignCreate',
  'account.email.campaignDesignArchive',
]);
export const emailTemplateTool = (tool: string) => emailTemplateTools.has(tool);
export const emailTemplatesPage = () =>
  teamPage()?.replace(/\/team$/, '/email/templates') ?? null;

/** The Team page of the workspace this chat is shown in, or null when it cannot be told. */
export function teamPage(): string | null {
  const path = window.location.pathname;
  // Vendor first: vendorPath maps short vendor routes such as /markets to /vendor/markets.
  const vendor = vendorPath(path);
  if (vendor === '/vendor' || vendor.startsWith('/vendor/'))
    return '/vendor/team';
  if (path === '/market' || path.startsWith('/market/')) return '/market/team';
  return null;
}

/** The Team page's sections, in a stable reading order. */
const sectionOrder = [
  'Business and team',
  'Products and orders',
  'Payments and billing',
  'Documents and relationships',
  'Market operations',
];
/** Longer lists collapse behind a disclosure so the card stays short in the dock. */
const collapseAfter = 6;
const count = (n: number) => `${n} permission${n === 1 ? '' : 's'}`;

function PermissionList({
  codes,
  summary,
}: {
  codes: readonly string[];
  summary: string;
}) {
  if (codes.length === 0) return <>None</>;
  const sections = [...new Set(codes.map(group))].sort(
    (a, b) => sectionOrder.indexOf(a) - sectionOrder.indexOf(b),
  );
  const list = (
    <div className="assistant-team-groups">
      {sections.map((section) => (
        <div key={section}>
          <span className="assistant-muted">{section}</span>
          <ul>
            {codes
              .filter((code) => group(code) === section)
              .map((code) => (
                <li key={code}>{label(code)}</li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
  return codes.length > collapseAfter ? (
    <details className="assistant-records">
      <summary>{summary}</summary>
      {list}
    </details>
  ) : (
    list
  );
}

function Ceiling({ change }: { change: AssistantPreviewTeamChange }) {
  const effect = change.ceilingEffect;
  if (effect !== 'kept' && effect !== 'cleared' && effect !== 'set')
    return null;
  return (
    <section className="assistant-team-ceiling" aria-label="Delegation ceiling">
      <h4>Delegation ceiling</h4>
      <dl className="assistant-facts assistant-team-change">
        <div>
          <dt>Change</dt>
          <dd>
            {effect === 'kept'
              ? 'Kept as it is'
              : effect === 'cleared'
                ? 'Cleared: the ceiling is emptied, so they can delegate nothing'
                : 'Changed'}
          </dd>
        </div>
        {effect === 'set' && (
          <>
            <div>
              <dt>
                <Badge tone="success">Added</Badge>
              </dt>
              <dd>
                <PermissionList
                  codes={change.ceilingAdded}
                  summary={`Show ${count(change.ceilingAdded.length)} added`}
                />
              </dd>
            </div>
            <div>
              <dt>
                <Badge tone="warning">Removed</Badge>
              </dt>
              <dd>
                <PermissionList
                  codes={change.ceilingRemoved}
                  summary={`Show ${count(change.ceilingRemoved.length)} removed`}
                />
              </dd>
            </div>
          </>
        )}
        {(effect === 'set' ||
          (effect === 'kept' && change.ceilingAfter.length > 0)) && (
          <div>
            <dt>After</dt>
            <dd>
              {change.ceilingAfter.length === 0 ? (
                'Delegates nothing'
              ) : (
                <PermissionList
                  codes={change.ceilingAfter}
                  summary={`Show ${count(change.ceilingAfter.length)}`}
                />
              )}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function TeamChangeFacts({
  change,
}: {
  change: AssistantPreviewTeamChange;
}) {
  const roleChanged = change.roleBefore !== change.roleAfter;
  return (
    <>
      <dl className="assistant-facts assistant-team-change">
        <div>
          <dt>Employee</dt>
          <dd>{change.employee || '—'}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>
            {roleChanged
              ? `${roleLabel(change.roleBefore)} → ${roleLabel(change.roleAfter)}`
              : `${roleLabel(change.roleAfter)} (unchanged)`}
          </dd>
        </div>
        <div>
          <dt>
            <Badge tone="success">Added</Badge>
          </dt>
          <dd>
            <PermissionList
              codes={change.added}
              summary={`Show ${count(change.added.length)} added`}
            />
          </dd>
        </div>
        <div>
          <dt>
            <Badge tone="warning">Removed</Badge>
          </dt>
          <dd>
            <PermissionList
              codes={change.removed}
              summary={`Show ${count(change.removed.length)} removed`}
            />
          </dd>
        </div>
        <div>
          <dt>Unchanged</dt>
          <dd>{`${count(change.unchanged)} unchanged`}</dd>
        </div>
      </dl>
      <Ceiling change={change} />
    </>
  );
}
