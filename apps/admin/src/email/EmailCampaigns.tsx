import { useCallback, useId, useState, useSyncExternalStore } from 'react';
import {
  safeError,
  type CampaignDetail,
  type CampaignQuietHours,
  type CampaignStatus,
  type EmailAudienceApi,
  type EmailCampaignApi,
  type EmailTemplateApi,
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
import type { StatusTone } from '@market/ui/presentation';
import '@market/ui/workspace-records.css';
import '../vendor/loyalty-reward-wizard.css';
import { usePhoneRecords } from '../market/mobile';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import { emailPurposeLabels, selectableRow } from './EmailActivity';
import {
  campaignDate,
  CampaignQuietHoursDialog,
  EmailCampaignComposer,
} from './EmailCampaignComposer';

const pageSize = 20;
const statuses: Record<CampaignStatus, [string, StatusTone]> = {
  DRAFT: ['Draft', 'neutral'],
  SCHEDULED: ['Scheduled', 'info'],
  PREPARING: ['Preparing', 'info'],
  SENDING: ['Sending', 'info'],
  COMPLETED: ['Completed', 'success'],
  PARTIALLY_COMPLETED: ['Partially completed', 'warning'],
  CANCELLED: ['Cancelled', 'neutral'],
  FAILED: ['Failed', 'danger'],
  RECONCILIATION_REQUIRED: ['Reconciliation required', 'warning'],
};
const metricLabels: Record<keyof CampaignDetail['metrics'], string> = {
  approved: 'Approved recipients',
  pending: 'Pending',
  captured: 'Captured internally',
  accepted: 'Provider accepted',
  delivered: 'Provider delivered',
  failed: 'Failed',
  skipped: 'Skipped',
  ineligible: 'Unsubscribed or otherwise ineligible',
  creditBlocked: 'Blocked by credits',
  cancelled: 'Cancelled',
  reconciliation: 'Reconciliation required',
  creditsConsumed: 'Credits consumed',
};
const outcomes: Record<string, string> = {
  PENDING: 'Pending',
  CAPTURED: 'Captured internally',
  ACCEPTED: 'Provider accepted',
  DELIVERED: 'Provider delivered',
  FAILED: 'Failed',
  SKIPPED: 'Skipped',
  INELIGIBLE: 'Unsubscribed or otherwise ineligible',
  CREDIT_BLOCKED: 'Blocked by credits',
  CANCELLED: 'Cancelled',
  RECONCILIATION_REQUIRED: 'Reconciliation required',
};
const reasons: Record<string, string> = {
  BUSINESS_MARKETING_OPT_OUT: 'Unsubscribed from this business',
  CONSENT_WITHDRAWN: 'Consent withdrawn or expired',
  CAMPAIGN_APPROVAL_CHANGED: 'Approved recipient information changed',
  CAMPAIGN_AUTHORITY_REVOKED:
    'The publisher no longer has the required permissions',
  CAMPAIGN_EXPIRED: 'Delivery window elapsed',
  MARKETING_COMPLIANCE_UNAVAILABLE:
    'Marketing mailing address or unsubscribe setup is unavailable',
  MARKETING_SENDER_REQUIRED: 'Business sender is unavailable',
  MARKETING_FREQUENCY_LIMIT: 'Recipient frequency limit reached',
};
const campaignLink = (href: string, id: string) =>
  `${href}?campaign=${encodeURIComponent(id)}`;
const subscribeLocation = (callback: () => void) => {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
};
const locationSearch = () => window.location.search;

function Status({ value }: { value: CampaignStatus }) {
  const [label, tone] = statuses[value];
  return <Badge tone={tone}>{label}</Badge>;
}

/** A sent, scheduled or archived campaign: everything about it, in a modal. */
function CampaignDetails({
  row,
  canManage,
  activityHref,
  pending,
  recipientSkip,
  onRecipientSkip,
  onDuplicate,
  onRelease,
  onCancel,
  onArchive,
}: {
  row: CampaignDetail;
  canManage: boolean;
  activityHref?: string;
  pending: boolean;
  recipientSkip: number;
  onRecipientSkip: (skip: number) => void;
  onDuplicate: () => void;
  onRelease: () => void;
  onCancel: () => void;
  onArchive: () => void;
}) {
  const active = ['SCHEDULED', 'PREPARING', 'SENDING'].includes(row.status);
  return (
    <div className="email-modal">
      <dl className="market-application-facts email-modal-facts">
        <div>
          <dt>Status</dt>
          <dd>
            <Status value={row.status} />
          </dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd>{emailPurposeLabels[row.purpose]}</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>
            {row.scheduledAt
              ? `${campaignDate(row.scheduledAt, row.timezone)} (${row.timezone})`
              : 'Unscheduled'}
          </dd>
        </div>
        {row.validUntil && (
          <div>
            <dt>Delivery window ends</dt>
            <dd>{campaignDate(row.validUntil, row.timezone)}</dd>
          </div>
        )}
      </dl>
      <FarmstandPanel className="email-campaign-preview">
        <strong>{row.subject}</strong>
        <p>{row.message}</p>
      </FarmstandPanel>
      {row.approval && (
        <>
          <h3>Delivery results</h3>
          <dl className="email-campaign-metrics">
            {(Object.keys(metricLabels) as (keyof typeof metricLabels)[]).map(
              (key) => (
                <div key={key}>
                  <dt>{metricLabels[key]}</dt>
                  <dd>{row.metrics[key].toLocaleString()}</dd>
                </div>
              ),
            )}
          </dl>
        </>
      )}
      {!!row.recipients.length && (
        <>
          <h3>Recipient activity</h3>
          <FarmstandPanel className="markets-list email-list">
            <FarmstandTable
              label="Bulk email recipient activity"
              headings={['Delivery outcome', 'Submitted', '']}
            >
              {row.recipients.map((item) => (
                <tr key={item.activityId}>
                  <td>
                    {outcomes[item.outcome] ?? item.outcome}
                    {item.reason && reasons[item.reason] && (
                      <span className="email-row-secondary">
                        {reasons[item.reason]}
                      </span>
                    )}
                  </td>
                  <td>
                    {item.submittedAt
                      ? campaignDate(item.submittedAt, row.timezone)
                      : 'Pending or skipped'}
                  </td>
                  <td>
                    {activityHref && (
                      <div className="markets-row-actions">
                        <RouteLink
                          to={`${activityHref}?email=${encodeURIComponent(item.activityId)}`}
                        >
                          View email
                          <FarmstandIcon name="chevron-right" />
                        </RouteLink>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </FarmstandTable>
            {(recipientSkip > 0 || row.metrics.approved > pageSize) && (
              <FarmstandPagination
                label="Recipient activity pages"
                summary={`${recipientSkip + 1}–${recipientSkip + row.recipients.length} of ${row.metrics.approved}`}
                hasPrevious={recipientSkip > 0}
                hasNext={recipientSkip + pageSize < row.metrics.approved}
                onPrevious={() =>
                  onRecipientSkip(Math.max(0, recipientSkip - pageSize))
                }
                onNext={() => onRecipientSkip(recipientSkip + pageSize)}
              />
            )}
          </FarmstandPanel>
        </>
      )}
      {canManage && (
        <div className="ui-actions ui-modal-actions">
          {row.deferredWarning && (
            <FarmstandButton disabled={pending} onClick={onRelease}>
              Send now
            </FarmstandButton>
          )}
          {!row.archivedAt &&
            !active &&
            row.status !== 'RECONCILIATION_REQUIRED' && (
              <FarmstandButton
                variant="secondary"
                disabled={pending}
                onClick={onArchive}
              >
                <FarmstandIcon name="archive" />
                Archive bulk email
              </FarmstandButton>
            )}
          {(active || row.status === 'RECONCILIATION_REQUIRED') &&
            !!row.metrics.pending && (
              <FarmstandButton
                variant="destructive"
                disabled={pending}
                onClick={onCancel}
              >
                Cancel outstanding emails
              </FarmstandButton>
            )}
          <FarmstandButton
            variant={row.deferredWarning ? 'secondary' : undefined}
            disabled={pending}
            onClick={onDuplicate}
          >
            <UtilityIcon name="copy" />
            Duplicate as draft
          </FarmstandButton>
        </div>
      )}
    </div>
  );
}

export function EmailCampaigns({
  api,
  audience,
  href,
  activityHref,
  navigate,
  templates,
  templatesHref,
}: {
  api: EmailCampaignApi;
  audience: EmailAudienceApi;
  href: string;
  activityHref?: string;
  navigate: (path: string) => void;
  templates?: EmailTemplateApi;
  templatesHref?: string;
}) {
  const filterId = useId();
  const id = new URLSearchParams(
    useSyncExternalStore(subscribeLocation, locationSearch),
  ).get('campaign');
  const [skip, setSkip] = useState(0);
  const [recipientSkip, setRecipientSkip] = useState(0);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<CampaignStatus>();
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [composerBusy, setComposerBusy] = useState(false);
  const [release, setRelease] = useState<{
    id: string;
    revision: number;
    warning: CampaignQuietHours;
  }>();
  const [releaseError, setReleaseError] = useState('');
  const [command, setCommand] = useState<{
    id: string;
    name: string;
    action: 'CANCEL' | 'ARCHIVE';
  }>();
  const meta = useRead(
    'campaigns-meta',
    useCallback(() => api.meta(), [api]),
  );
  // The list stays mounted behind the campaign dialogs.
  const list = useRead(
    `${search}:${status}:${archived}:${skip}`,
    useCallback(
      () => api.list({ search, status, archived, skip, take: pageSize }),
      [api, search, status, archived, skip],
    ),
  );
  const detail = useRead(
    `${id}:${recipientSkip}`,
    useCallback(() => api.detail(id!, recipientSkip), [api, id, recipientSkip]),
    !!id && id !== 'new',
  );
  const phone = usePhoneRecords();
  const row = id && id !== 'new' ? detail.data : undefined;
  const canManage = !!meta.data?.canManage;
  const composing =
    !!meta.data &&
    canManage &&
    (id === 'new' || (row?.status === 'DRAFT' && !row.archivedAt));
  const close = () => {
    if (composerBusy || pending) return;
    setError('');
    setRecipientSkip(0);
    navigate(href);
  };
  async function duplicate(campaignId: string) {
    setPending(true);
    setError('');
    try {
      const draft = await api.duplicate(campaignId);
      setRecipientSkip(0);
      list.refresh();
      navigate(campaignLink(href, draft.id));
    } catch (e) {
      setError(safeError(e).message);
    } finally {
      setPending(false);
    }
  }
  async function changeState() {
    if (!command) return;
    setError('');
    setPending(true);
    try {
      await api.change(command.id, command.action);
      setCommand(undefined);
      if (row) detail.refresh();
      list.refresh();
    } catch (e) {
      setCommand(undefined);
      setError(safeError(e).message);
    } finally {
      setPending(false);
    }
  }
  async function releaseDeferred() {
    if (!release || release.id !== id || pending) return;
    setPending(true);
    setReleaseError('');
    try {
      await api.releaseDeferred(release.id, release.revision);
      setRelease(undefined);
      detail.refresh();
      list.refresh();
    } catch (e) {
      setReleaseError(safeError(e).message);
      detail.refresh();
    } finally {
      setPending(false);
    }
  }
  const items = list.data?.items ?? [];
  return (
    <>
      <ReadState
        {...meta}
        retry={meta.refresh}
        label="Loading bulk email permissions"
      />
      {error && !id && <Alert severity="error">{error}</Alert>}
      <FarmstandPanel
        as="section"
        className="markets-list market-applications-list email-list"
        aria-labelledby={`${filterId}-title`}
      >
        <div className="email-panel-heading">
          <h2 id={`${filterId}-title`}>Bulk emails</h2>
          {canManage && (
            <FarmstandButton
              onClick={() => navigate(campaignLink(href, 'new'))}
            >
              <FarmstandIcon name="plus" />
              New bulk email
            </FarmstandButton>
          )}
        </div>
        <div className="email-filters">
          <form
            role="search"
            className="email-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchDraft.trim());
              setSkip(0);
            }}
          >
            <FarmstandSearch
              aria-label="Search bulk emails"
              placeholder="Search bulk emails"
              maxLength={100}
              value={searchDraft}
              onChange={(event) => {
                setSearchDraft(event.target.value);
                if (!event.target.value && search) {
                  setSearch('');
                  setSkip(0);
                }
              }}
            />
            <FarmstandButton variant="secondary" type="submit">
              Search
            </FarmstandButton>
          </form>
          <Field
            id={`${filterId}-status`}
            label={<span className="sr-only">Bulk email status</span>}
          >
            <FarmstandSelect
              id={`${filterId}-status`}
              value={status ?? ''}
              onChange={(event) => {
                setStatus(
                  (event.target.value || undefined) as
                    CampaignStatus | undefined,
                );
                setSkip(0);
              }}
            >
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([value, [label]]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FarmstandSelect>
          </Field>
          <Field
            id={`${filterId}-archive`}
            label={<span className="sr-only">Bulk email archive</span>}
          >
            <FarmstandSelect
              id={`${filterId}-archive`}
              value={String(archived)}
              onChange={(event) => {
                setArchived(event.target.value === 'true');
                setSkip(0);
              }}
            >
              <option value="false">Current bulk emails</option>
              <option value="true">Archived bulk emails</option>
            </FarmstandSelect>
          </Field>
        </div>
        <ReadState {...list} retry={list.refresh} label="Loading bulk emails" />
        {list.data && !items.length && (
          <EmptyState title="No bulk emails found">
            <p>
              {search || status || archived
                ? 'Try another search or filter.'
                : 'Create a bulk email to send to your subscribers.'}
            </p>
          </EmptyState>
        )}
        {!!items.length && (
          <FarmstandTable
            label="Bulk emails"
            headings={[
              'Bulk email',
              'Status',
              'Scheduled or sent',
              'Approved',
              'Generated / submitted',
              '',
            ]}
            recordDetails={phone({
              status: 1,
              action: 5,
              onOpen: (index) => {
                const item = items[index];
                if (item) navigate(campaignLink(href, item.id));
              },
            })}
          >
            {items.map((item) => {
              const draft =
                canManage && item.status === 'DRAFT' && !item.archivedAt;
              return (
                <tr
                  key={item.id}
                  className={
                    item.id === id ? 'market-application-selected' : undefined
                  }
                  {...selectableRow(() =>
                    navigate(campaignLink(href, item.id)),
                  )}
                >
                  <th scope="row">
                    <div className="markets-identity">
                      <span className="markets-identity-icon">
                        <FarmstandIcon name="inbox" />
                      </span>
                      <span>
                        <span className="market-application-name">
                          {item.name}
                        </span>
                        <small>{emailPurposeLabels[item.purpose]}</small>
                      </span>
                    </div>
                  </th>
                  <td>
                    <Status value={item.status} />
                  </td>
                  <td>
                    {item.scheduledAt && meta.data
                      ? campaignDate(item.scheduledAt, meta.data.timezone)
                      : 'Unscheduled'}
                  </td>
                  <td>{item.approved.toLocaleString()}</td>
                  <td>
                    {item.generated.toLocaleString()} /{' '}
                    {item.submitted.toLocaleString()}
                  </td>
                  <td>
                    <div className="markets-row-actions">
                      {canManage && (
                        <FarmstandButton
                          variant="secondary"
                          iconOnly
                          title="Duplicate as draft"
                          aria-label={`Duplicate ${item.name} as a draft`}
                          disabled={pending}
                          onClick={() => void duplicate(item.id)}
                        >
                          <UtilityIcon name="copy" />
                        </FarmstandButton>
                      )}
                      {draft && (
                        <FarmstandButton
                          variant="secondary"
                          iconOnly
                          title="Archive"
                          aria-label={`Archive ${item.name}`}
                          disabled={pending}
                          onClick={() =>
                            setCommand({
                              id: item.id,
                              name: item.name,
                              action: 'ARCHIVE',
                            })
                          }
                        >
                          <FarmstandIcon name="archive" />
                        </FarmstandButton>
                      )}
                      <FarmstandButton
                        variant="secondary"
                        aria-label={`${draft ? 'Edit' : 'View'} ${item.name}`}
                        onClick={() => navigate(campaignLink(href, item.id))}
                      >
                        {draft ? 'Edit' : 'View'}
                        <FarmstandIcon name="chevron-right" />
                      </FarmstandButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </FarmstandTable>
        )}
        {list.data && (skip > 0 || list.data.total > pageSize) && (
          <FarmstandPagination
            label="Bulk email pages"
            summary={`${skip + 1}–${skip + items.length} of ${list.data.total}`}
            hasPrevious={skip > 0}
            hasNext={skip + pageSize < list.data.total}
            onPrevious={() => setSkip(Math.max(0, skip - pageSize))}
            onNext={() => setSkip(skip + pageSize)}
          />
        )}
      </FarmstandPanel>
      <Dialog
        open={!!id && !!meta.data}
        size="wide"
        busy={composerBusy || pending}
        className="farmstand-controls"
        title={
          id === 'new'
            ? 'New bulk email'
            : composing
              ? 'Edit bulk email draft'
              : (row?.name ?? 'Bulk email')
        }
        onClose={close}
      >
        {error && id && <Alert severity="error">{error}</Alert>}
        {id && id !== 'new' && (
          <ReadState
            {...detail}
            retry={detail.refresh}
            skeleton="spinner"
            label="Loading bulk email"
          />
        )}
        {id && id !== 'new' && detail.data === null && (
          <EmptyState title="Bulk email unavailable" />
        )}
        {composing && meta.data ? (
          <EmailCampaignComposer
            key={id}
            api={api}
            audience={audience}
            categories={meta.data.categories}
            timezone={meta.data.timezone}
            initial={row ?? undefined}
            href={href}
            templates={templates}
            templatesHref={templatesHref}
            onClose={close}
            onSaved={list.refresh}
            onBusyChange={setComposerBusy}
            onSent={(saved) => {
              navigate(campaignLink(href, saved));
              detail.refresh();
            }}
          />
        ) : (
          row && (
            <CampaignDetails
              row={row}
              canManage={canManage}
              activityHref={activityHref}
              pending={pending}
              recipientSkip={recipientSkip}
              onRecipientSkip={setRecipientSkip}
              onDuplicate={() => void duplicate(row.id)}
              onRelease={() => {
                if (!row.deferredWarning) return;
                setReleaseError('');
                setRelease({
                  id: row.id,
                  revision: row.revision,
                  warning: row.deferredWarning,
                });
              }}
              onCancel={() =>
                setCommand({ id: row.id, name: row.name, action: 'CANCEL' })
              }
              onArchive={() =>
                setCommand({ id: row.id, name: row.name, action: 'ARCHIVE' })
              }
            />
          )
        )}
      </Dialog>
      <Dialog
        open={!!command}
        className="farmstand-controls"
        title={
          command?.action === 'CANCEL'
            ? 'Cancel bulk email'
            : 'Archive bulk email'
        }
        busy={pending}
        onClose={() => setCommand(undefined)}
        actions={
          <>
            <FarmstandButton
              variant="secondary"
              disabled={pending}
              onClick={() => setCommand(undefined)}
            >
              Keep bulk email
            </FarmstandButton>
            <FarmstandButton
              variant="destructive"
              disabled={pending}
              onClick={() => void changeState()}
            >
              {command?.action === 'CANCEL'
                ? 'Cancel outstanding emails'
                : 'Archive bulk email'}
            </FarmstandButton>
          </>
        }
      >
        <p>
          {command?.action === 'CANCEL'
            ? 'This stops outstanding unsubmitted emails. Submitted emails retain their delivery history.'
            : `Move ${command?.name ?? 'this bulk email'} to the archive and keep its history.`}
        </p>
      </Dialog>
      <CampaignQuietHoursDialog
        warning={release?.id === id ? release.warning : null}
        busy={pending}
        error={releaseError}
        onClose={() => setRelease(undefined)}
        onConfirm={() => void releaseDeferred()}
      />
    </>
  );
}
