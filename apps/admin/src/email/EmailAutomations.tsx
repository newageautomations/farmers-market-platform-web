import { useCallback, useId, useState, useSyncExternalStore } from 'react';
import {
  safeError,
  type AutomationConfiguration,
  type AutomationFilterStatus,
  type AutomationItem,
  type AutomationOperation,
  type EmailAutomationApi,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  EmptyState,
  Field,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import { disclosureClassName, type StatusTone } from '@market/ui/presentation';
import '@market/ui/workspace-records.css';
import '../vendor/loyalty-reward-wizard.css';
import { DetailSheet, usePhoneRecords } from '../market/mobile';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import { EmailAutomationEditor } from './EmailAutomationEditor';
import { EmailTime, selectableRow } from './EmailActivity';

const pageSize = 20;
const statuses: Record<string, [string, StatusTone]> = {
  ENABLED: ['Enabled', 'success'],
  DISABLED: ['Disabled', 'neutral'],
  BLOCKED: ['Blocked', 'warning'],
  ARCHIVED: ['Archived', 'neutral'],
  WAITING: ['Waiting for previous action', 'neutral'],
  SCHEDULED: ['Scheduled', 'info'],
  ACTION_QUEUED: ['Email queued', 'info'],
  COMPLETED: ['Completed', 'success'],
  SKIPPED: ['Skipped', 'neutral'],
  FAILED: ['Failed', 'danger'],
  CANCELLED: ['Cancelled', 'neutral'],
  CREDIT_BLOCKED: ['Blocked by credits', 'warning'],
  RECONCILIATION_REQUIRED: ['Reconciliation required', 'warning'],
};
const reasons: Record<string, string> = {
  AUTOMATION_DEFINITION_UNAVAILABLE:
    'This automation definition is unavailable.',
  AUTOMATION_NOT_PUBLISHED: 'Publish this automation to run it.',
  AUTOMATION_PUBLISHER_AUTHORITY_REVOKED:
    'The publisher no longer has the required permissions. An authorized operator can republish.',
  AUTOMATION_SUPERSEDED_OR_DISABLED: 'The automation was disabled or changed.',
  AUTOMATION_SOURCE_REVISED: 'The source schedule changed.',
  AUTOMATION_SOURCE_EXPIRED: 'The source window closed.',
  AUTOMATION_SOURCE_INELIGIBLE: 'The source no longer qualifies.',
  AUTOMATION_MISSED_WINDOW: 'The scheduled send window passed.',
  AUTOMATION_CONDITION_NOT_MET: 'A configured condition was no longer met.',
  AUTOMATION_PREREQUISITE_NOT_SUBMITTED:
    'The previous email had no qualifying submission.',
  AUTOMATION_NO_EMAIL_SUBMITTED: 'No generated email was submitted.',
  AUTOMATION_NO_ELIGIBLE_RECIPIENTS: 'No eligible recipient was found.',
  AUTOMATION_EMAIL_CREDITS_BLOCKED:
    'An eligible email credit allowance was unavailable.',
  AUTOMATION_EMAIL_SUBMISSION_FAILED: 'The email submission failed.',
  AUTOMATION_SUBMISSION_UNCERTAIN: 'Submission evidence is uncertain.',
  AUTOMATION_PROCESSING_FAILED: 'The automation could not process this action.',
};
const explanation = (reason: string | null) =>
  reason ? (reasons[reason] ?? 'The action could not proceed.') : null;
export const automationStatusLabel = (status: string) =>
  statuses[status]?.[0] ?? 'Unavailable';

function AutomationStatus({ status }: { status: string }) {
  return (
    <Badge tone={statuses[status]?.[1] ?? 'neutral'}>
      {automationStatusLabel(status)}
    </Badge>
  );
}

function AutomationPagination({
  total,
  skip,
  onChange,
}: {
  total: number;
  skip: number;
  onChange: (skip: number) => void;
}) {
  return (
    <FarmstandPagination
      summary={
        total
          ? `Showing ${skip + 1} to ${Math.min(total, skip + pageSize)} of ${total}`
          : 'No records'
      }
      hasPrevious={skip > 0}
      hasNext={skip + pageSize < total}
      onPrevious={() => onChange(Math.max(0, skip - pageSize))}
      onNext={() => onChange(skip + pageSize)}
    />
  );
}

const listen = (callback: () => void) => {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
};
const search = () => window.location.search;

/** The selected automation, its schedule and every command, in the side panel. */
function AutomationDetails({
  item,
  canManage,
  definitionAvailable,
  includedNotification,
  pending,
  historyHref,
  onEdit,
  onCommand,
  onArchive,
}: {
  item: AutomationItem | undefined;
  canManage: boolean;
  definitionAvailable: boolean;
  includedNotification: boolean;
  pending: boolean;
  historyHref?: string;
  onEdit: () => void;
  onCommand: (operation: AutomationOperation) => void;
  onArchive: () => void;
}) {
  const manageable = canManage && item?.status !== 'ARCHIVED';
  return (
    <FarmstandPanel
      as="section"
      className="markets-next market-application-details email-details"
      aria-label="Automation details"
    >
      <h2>
        <FarmstandIcon name="clock" />
        Automation details
      </h2>
      <div className="markets-next-content">
        {!item ? (
          <EmptyState title="No automation selected">
            <p>Choose an automation to see its schedule and actions.</p>
          </EmptyState>
        ) : (
          <>
            <div className="email-details-title">
              <h3>{item.name}</h3>
              <AutomationStatus status={item.status} />
            </div>
            {item.description && (
              <p className="reward-field-help">{item.description}</p>
            )}
            {includedNotification && (
              <p className="reward-field-help">
                Included notification. It does not use email credits.
              </p>
            )}
            {item.blockedReason && (
              <p className="market-application-guidance">
                {explanation(item.blockedReason)}
              </p>
            )}
            <dl className="market-application-facts">
              <div>
                <dt>Trigger</dt>
                <dd>{item.triggerLabel}</dd>
              </div>
              <div>
                <dt>Last run</dt>
                <dd>
                  {item.lastExecution ? (
                    <EmailTime value={item.lastExecution} />
                  ) : (
                    'None yet'
                  )}
                </dd>
              </div>
              <div>
                <dt>Next run</dt>
                <dd>
                  {item.nextExecution ? (
                    <EmailTime value={item.nextExecution} />
                  ) : (
                    'None scheduled'
                  )}
                </dd>
              </div>
              <div>
                <dt>Executions</dt>
                <dd>{item.executions.toLocaleString()}</dd>
              </div>
            </dl>
            <div className="email-details-actions">
              {manageable &&
                definitionAvailable &&
                (item.status === 'DISABLED' || item.canPublish) && (
                  <FarmstandButton disabled={pending} onClick={onEdit}>
                    <UtilityIcon name="edit" />
                    Edit automation
                  </FarmstandButton>
                )}
              {historyHref && (
                <RouteLink to={historyHref}>
                  <FarmstandIcon name="clipboard-list" />
                  View execution history
                </RouteLink>
              )}
              {manageable && item.canPublish && (
                <FarmstandButton
                  variant="secondary"
                  disabled={pending}
                  onClick={() => onCommand('ENABLE')}
                >
                  {item.status === 'DISABLED' ? 'Enable' : 'Republish'}
                </FarmstandButton>
              )}
              {manageable && item.status !== 'DISABLED' && (
                <FarmstandButton
                  variant="secondary"
                  disabled={pending}
                  onClick={() => onCommand('DISABLE')}
                >
                  Disable
                </FarmstandButton>
              )}
              {manageable && definitionAvailable && (
                <FarmstandButton
                  variant="secondary"
                  disabled={pending}
                  onClick={() => onCommand('DUPLICATE')}
                >
                  <UtilityIcon name="copy" />
                  Duplicate
                </FarmstandButton>
              )}
              {manageable && (
                <FarmstandButton
                  variant="secondary"
                  disabled={pending}
                  onClick={onArchive}
                >
                  <FarmstandIcon name="archive" />
                  Archive
                </FarmstandButton>
              )}
            </div>
          </>
        )}
      </div>
    </FarmstandPanel>
  );
}

export function EmailAutomations({
  api,
  href,
  activityHref,
  navigate,
  templatesHref,
}: {
  api: EmailAutomationApi;
  href: string;
  activityHref?: string;
  navigate: (path: string) => void;
  templatesHref?: string;
}) {
  const id = useId();
  const [filter, setFilter] = useState<{
    search?: string;
    status: AutomationFilterStatus;
    skip: number;
  }>({ status: 'ACTIVE', skip: 0 });
  const [draft, setDraft] = useState('');
  const [editor, setEditor] = useState<AutomationItem | 'new'>();
  const [archive, setArchive] = useState<AutomationItem>();
  const [selectedId, setSelectedId] = useState<string>();
  // Compact viewports open the details in a sheet; desktop keeps the panel beside the list.
  const [detailOpen, setDetailOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const queryString = useSyncExternalStore(listen, search);
  const params = new URLSearchParams(queryString);
  const historyId = activityHref ? params.get('automation') : null;
  const executionId = params.get('execution');
  const read = useCallback(
    () => api.list({ ...filter, take: pageSize }),
    [api, filter],
  );
  const query = useRead(JSON.stringify(filter), read, true, {
    retainPreviousData: true,
  });
  const page = query.data;
  const phone = usePhoneRecords();
  const editing = editor && editor !== 'new' ? editor : undefined;
  const current =
    page?.items.find((item) => item.id === selectedId) ?? page?.items[0];

  const command = async (
    operation: AutomationOperation,
    item?: AutomationItem,
    changes?: {
      name: string;
      description: string;
      configuration: AutomationConfiguration;
    },
  ) => {
    setError(undefined);
    setPending(true);
    try {
      await api.command({
        operation,
        id: item?.id,
        version: item?.version,
        ...changes,
      });
      // The editor shows its own saved state and closes from Done.
      if (!changes) setEditor(undefined);
      setArchive(undefined);
      if (
        filter.skip ||
        ((operation === 'CREATE' || operation === 'DUPLICATE') &&
          filter.status !== 'ACTIVE')
      )
        setFilter({
          ...filter,
          status:
            operation === 'CREATE' || operation === 'DUPLICATE'
              ? 'ACTIVE'
              : filter.status,
          skip: 0,
        });
      else query.refresh();
      return true;
    } catch (cause) {
      setError(safeError(cause).message);
      return false;
    } finally {
      setPending(false);
    }
  };
  const publishable =
    page?.definitions.filter((definition) => !definition.unavailableReason) ??
    [];
  const currentDefinition = publishable.find(
    (definition) => definition.key === current?.triggerKey,
  );
  const includedNotification =
    current?.configuration.actions.some(({ key }) =>
      currentDefinition?.actions.some(
        (action) => action.key === key && action.credits === 'INCLUDED',
      ),
    ) ?? false;
  const choose = (automation: string) => {
    setSelectedId(automation);
    setDetailOpen(true);
  };
  const closeEditor = () => {
    setEditor(undefined);
    setError(undefined);
  };
  return (
    <>
      {!editor && !archive && error && <Alert severity="error">{error}</Alert>}
      <div className="markets-columns market-applications-columns">
        <FarmstandPanel
          as="section"
          className="markets-list market-applications-list email-list"
          aria-labelledby={`${id}-title`}
        >
          <div className="email-panel-heading">
            <h2 id={`${id}-title`}>Automations</h2>
            {page?.canManage && !!publishable.length && (
              <FarmstandButton
                disabled={pending}
                onClick={() => {
                  setError(undefined);
                  setEditor('new');
                }}
              >
                <FarmstandIcon name="plus" />
                Create automation
              </FarmstandButton>
            )}
          </div>
          <div className="email-filters">
            <form
              role="search"
              className="email-search-form"
              onSubmit={(event) => {
                event.preventDefault();
                setFilter({
                  ...filter,
                  search: draft.trim() || undefined,
                  skip: 0,
                });
              }}
            >
              <FarmstandSearch
                aria-label="Search automations"
                placeholder="Search automations"
                maxLength={100}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (!event.target.value && filter.search)
                    setFilter({ ...filter, search: undefined, skip: 0 });
                }}
              />
              <FarmstandButton type="submit" variant="secondary">
                Search
              </FarmstandButton>
            </form>
            <Field
              id={`${id}-status`}
              label={<span className="sr-only">Status</span>}
            >
              <FarmstandSelect
                id={`${id}-status`}
                value={filter.status}
                onChange={(event) =>
                  setFilter({
                    ...filter,
                    status: event.target.value as AutomationFilterStatus,
                    skip: 0,
                  })
                }
              >
                <option value="ACTIVE">Current automations</option>
                {(['ENABLED', 'DISABLED', 'BLOCKED', 'ARCHIVED'] as const).map(
                  (status) => (
                    <option key={status} value={status}>
                      {automationStatusLabel(status)}
                    </option>
                  ),
                )}
              </FarmstandSelect>
            </Field>
          </div>
          <ReadState
            {...query}
            retry={query.refresh}
            label="Loading automations"
          />
          {page &&
            (page.items.length ? (
              <>
                <FarmstandTable
                  label="Email automations"
                  headings={[
                    'Name',
                    'Trigger',
                    'Status',
                    'Next execution',
                    'Executions',
                    '',
                  ]}
                  recordDetails={phone({
                    status: 2,
                    action: 5,
                    onOpen: (index) => {
                      const item = page.items[index];
                      if (item) choose(item.id);
                    },
                  })}
                >
                  {page.items.map((item) => (
                    <tr
                      key={item.id}
                      className={
                        item.id === current?.id
                          ? 'market-application-selected'
                          : undefined
                      }
                      {...selectableRow(() => choose(item.id))}
                    >
                      <th scope="row">
                        <div className="markets-identity">
                          <span className="markets-identity-icon">
                            <FarmstandIcon name="clock" />
                          </span>
                          <span className="market-application-name">
                            {item.name}
                          </span>
                        </div>
                      </th>
                      <td>{item.triggerLabel}</td>
                      <td>
                        <AutomationStatus status={item.status} />
                      </td>
                      <td>
                        {item.nextExecution ? (
                          <EmailTime value={item.nextExecution} />
                        ) : (
                          'None scheduled'
                        )}
                      </td>
                      <td>{item.executions.toLocaleString()}</td>
                      <td>
                        <div className="markets-row-actions">
                          <FarmstandButton
                            variant="secondary"
                            aria-label={`Manage ${item.name}`}
                            onClick={() => choose(item.id)}
                          >
                            Manage
                            <FarmstandIcon name="chevron-right" />
                          </FarmstandButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </FarmstandTable>
                <AutomationPagination
                  total={page.total}
                  skip={filter.skip}
                  onChange={(skip) => setFilter({ ...filter, skip })}
                />
              </>
            ) : (
              <EmptyState
                title={
                  publishable.length
                    ? 'No matching automations'
                    : 'No automations available'
                }
              >
                <p>
                  {publishable.length
                    ? 'Create an automation or adjust your filters.'
                    : 'There are no email automation definitions available for this business.'}
                </p>
              </EmptyState>
            ))}
        </FarmstandPanel>
        <DetailSheet
          title="Automation details"
          open={detailOpen}
          onClose={() => setDetailOpen(false)}
        >
          <AutomationDetails
            item={current}
            canManage={!!page?.canManage}
            definitionAvailable={!!currentDefinition}
            includedNotification={includedNotification}
            pending={pending}
            historyHref={
              activityHref && current
                ? `${href}?automation=${encodeURIComponent(current.id)}`
                : undefined
            }
            onEdit={() => {
              setError(undefined);
              if (current) setEditor(current);
            }}
            onCommand={(operation) => void command(operation, current)}
            onArchive={() => {
              setError(undefined);
              setArchive(current);
            }}
          />
        </DetailSheet>
      </div>
      {!!page?.builtIns.length && (
        <FarmstandPanel
          as="section"
          className="markets-list email-list"
          aria-label="Built-in emails"
        >
          <details className={disclosureClassName()}>
            <summary>Built-in emails</summary>
            <div className="ui-disclosure-content">
              <FarmstandTable
                label="Built-in essential emails"
                headings={['Email', 'Sent when', 'Notes']}
              >
                {page.builtIns.map((rule) => (
                  <tr key={rule.key}>
                    <th scope="row">
                      <span className="market-application-name">
                        {rule.label}
                      </span>
                      <span className="email-row-secondary">
                        {rule.description}
                      </span>
                    </th>
                    <td>{rule.trigger}</td>
                    <td>Does not use your email credits</td>
                  </tr>
                ))}
              </FarmstandTable>
            </div>
          </details>
        </FarmstandPanel>
      )}
      <Dialog
        open={!!editor && !!page}
        size="wide"
        busy={pending}
        className="farmstand-controls"
        title={editing ? 'Edit automation' : 'Create automation'}
        onClose={closeEditor}
      >
        {editor && page && (
          <EmailAutomationEditor
            key={editing?.id ?? 'new'}
            item={editing}
            definitions={page.definitions}
            templatesHref={templatesHref}
            pending={pending}
            error={error}
            onClose={closeEditor}
            onSave={(name, description, configuration) =>
              command(editing ? 'EDIT' : 'CREATE', editing, {
                name,
                description,
                configuration,
              })
            }
          />
        )}
      </Dialog>
      {archive && (
        <Dialog
          open
          title="Archive automation"
          busy={pending}
          className="farmstand-controls"
          onClose={() => {
            setArchive(undefined);
            setError(undefined);
          }}
          actions={
            <>
              <FarmstandButton
                variant="secondary"
                disabled={pending}
                onClick={() => setArchive(undefined)}
              >
                Cancel
              </FarmstandButton>
              <FarmstandButton
                variant="destructive"
                disabled={pending}
                onClick={() => void command('ARCHIVE', archive)}
              >
                Archive
              </FarmstandButton>
            </>
          }
        >
          <p>
            Archive {archive.name}? Scheduled emails that have yet to be
            submitted will stop. Execution history will remain available.
          </p>
          {error && <Alert severity="error">{error}</Alert>}
        </Dialog>
      )}
      {historyId && activityHref && (
        <AutomationHistory
          key={historyId + executionId}
          api={api}
          id={historyId}
          executionId={executionId ?? undefined}
          href={href}
          activityHref={activityHref}
          onClose={() => navigate(href)}
        />
      )}
    </>
  );
}

/** Every execution of one automation, in a wide modal over the list. */
function AutomationHistory({
  api,
  id,
  executionId,
  activityHref,
  href,
  onClose,
}: {
  api: EmailAutomationApi;
  id: string;
  executionId?: string;
  activityHref: string;
  href: string;
  onClose: () => void;
}) {
  const [skip, setSkip] = useState(0);
  const read = useCallback(
    () => api.history(id, { take: pageSize, skip, executionId }),
    [api, id, skip, executionId],
  );
  const query = useRead(String(skip), read);
  const page = query.data;
  return (
    <Dialog
      open
      size="wide"
      dismissOnBackdrop
      title={page?.automation.name ?? 'Automation history'}
      onClose={onClose}
      className="farmstand-controls"
    >
      <div className="email-modal">
        <ReadState
          {...query}
          retry={query.refresh}
          skeleton="spinner"
          label="Loading execution history"
        />
        {page === null && <EmptyState title="Automation unavailable" />}
        {page && (
          <>
            <dl className="market-application-facts email-modal-facts">
              <div>
                <dt>Status</dt>
                <dd>
                  <AutomationStatus status={page.automation.status} />
                </dd>
              </div>
              <div>
                <dt>Trigger</dt>
                <dd>{page.automation.triggerLabel}</dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{page.automation.revision}</dd>
              </div>
            </dl>
            {page.automation.blockedReason && (
              <Alert severity="warning">
                {explanation(page.automation.blockedReason)}
              </Alert>
            )}
            {executionId && (
              <RouteLink
                variant="text"
                to={`${href}?automation=${encodeURIComponent(id)}`}
              >
                View all executions
              </RouteLink>
            )}
            {page.items.length ? (
              <>
                <p className="reward-field-help">
                  Completed actions have submission or capture evidence. Open
                  Email Activity for delivery status.
                </p>
                <FarmstandPanel className="markets-list email-list">
                  <FarmstandTable
                    label="Automation executions"
                    headings={[
                      'Execution date',
                      'Source',
                      'Revision',
                      'Status',
                      'Actions',
                    ]}
                  >
                    {page.items.map((execution) => (
                      <tr key={execution.id}>
                        <td>
                          <EmailTime
                            value={execution.scheduledAt ?? execution.createdAt}
                          />
                        </td>
                        <td>
                          {execution.sourceReference ?? 'Unavailable'}
                          <span className="email-row-secondary">
                            {execution.triggerLabel}
                          </span>
                        </td>
                        <td>{execution.revision}</td>
                        <td>
                          <AutomationStatus status={execution.status} />
                        </td>
                        <td>
                          <ul className="email-automation-actions">
                            {execution.actions.map((action) => (
                              <li key={action.step}>
                                <span>
                                  <strong>{action.label}</strong>{' '}
                                  <AutomationStatus status={action.status} />
                                </span>
                                <span className="email-row-secondary">
                                  {action.generatedEmails.toLocaleString()}{' '}
                                  generated{' '}
                                  {action.generatedEmails === 1
                                    ? 'email'
                                    : 'emails'}
                                </span>
                                {action.step > 0 && action.scheduledAt && (
                                  <span className="email-row-secondary">
                                    Scheduled{' '}
                                    <EmailTime value={action.scheduledAt} />
                                  </span>
                                )}
                                {action.submittedAt && (
                                  <span className="email-row-secondary">
                                    Submission evidence{' '}
                                    <EmailTime value={action.submittedAt} />
                                  </span>
                                )}
                                {action.reason && (
                                  <span className="email-row-secondary">
                                    {explanation(action.reason)}
                                  </span>
                                )}
                                {action.activityIds.map((email, index) => (
                                  <RouteLink
                                    key={email}
                                    variant="text"
                                    to={`${activityHref}?email=${encodeURIComponent(email)}`}
                                  >
                                    {action.activityIds.length === 1
                                      ? 'Email activity'
                                      : `Email activity ${index + 1}`}
                                  </RouteLink>
                                ))}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </FarmstandTable>
                  {!executionId && (
                    <AutomationPagination
                      total={page.total}
                      skip={skip}
                      onChange={setSkip}
                    />
                  )}
                </FarmstandPanel>
              </>
            ) : (
              <EmptyState
                title={
                  executionId ? 'Execution unavailable' : 'No executions yet'
                }
              />
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
