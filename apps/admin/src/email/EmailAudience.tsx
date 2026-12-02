import { useCallback, useId, useState } from 'react';
import {
  safeError,
  type AppError,
  type EmailAudienceApi,
  type EmailAudienceEntry,
  type EmailAudiencePurpose,
  type EmailAudienceSegment,
  type EmailAudienceType,
} from '@market/api';
import {
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  InfoTip,
  Tabs,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import '@market/ui/workspace-records.css';
import { DetailSheet, usePhoneRecords } from '../market/mobile';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import {
  AudienceContacts,
  AudienceSubscriptionStatus,
  audienceLabels,
  contactName,
  contactTypeName,
  relationshipName,
} from './AudienceContacts';
import {
  AudienceSegmentEditor,
  SavedSegmentPreview,
} from './AudienceSegmentEditor';
import { emailPurposeLabels, EmailTime } from './EmailActivity';

const segmentPageSize = 20;
type View = 'Contacts' | 'Subscribers' | 'Segments';

/** The selected contact's details and subscriptions, in the list's side panel. */
function ContactDetails({
  api,
  entry,
  reference,
  canManage,
  onChange,
}: {
  api: EmailAudienceApi;
  entry: EmailAudienceEntry;
  reference: string | undefined;
  canManage: boolean;
  onChange: () => void;
}) {
  const load = useCallback(
    () =>
      reference
        ? api.contact(entry.audience, reference)
        : Promise.resolve(null),
    [api, entry.audience, reference],
  );
  const query = useRead(reference ?? 'none', load, !!reference, {
    retainPreviousData: true,
  });
  const data = reference ? query.data : undefined;
  const [choices, setChoices] = useState<EmailAudiencePurpose[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const subscriptions = entry.purposes.map((purpose) => ({
    purpose,
    subscription: data?.contact.subscriptions.find(
      (item) => item.purpose === purpose,
    ),
  }));
  const available = canManage
    ? subscriptions.filter(
        ({ subscription }) =>
          subscription?.status === 'SUBSCRIBED' ||
          subscription?.status === 'UNAVAILABLE',
      )
    : [];
  const selected = available.filter(({ purpose }) =>
    choices?.includes(purpose),
  );
  function closeUnsubscribe() {
    setChoices(null);
    setError(undefined);
  }
  async function withdraw() {
    if (busy || !reference || !selected.length) return;
    setBusy(true);
    setError(undefined);
    const failed: EmailAudiencePurpose[] = [];
    let firstError: AppError | undefined;
    for (const { purpose } of selected) {
      try {
        await api.withdraw(entry.audience, reference, purpose);
      } catch (err) {
        failed.push(purpose);
        firstError ??= safeError(err);
      }
    }
    if (failed.length < selected.length) {
      query.refresh();
      onChange();
    }
    if (failed.length) {
      setChoices(failed);
      setError(firstError);
    } else closeUnsubscribe();
    setBusy(false);
  }
  return (
    <FarmstandPanel
      as="section"
      className="markets-next market-application-details email-details"
      aria-label="Contact details"
    >
      <h2>
        <FarmstandIcon name="user-round" />
        Contact details
      </h2>
      <div className="markets-next-content">
        {!reference ? (
          <EmptyState title="No contact selected">
            <p>Choose a contact to see their email preferences.</p>
          </EmptyState>
        ) : (
          <>
            <ReadState
              {...query}
              loading={query.loading && !data}
              retry={query.refresh}
              skeleton="spinner"
              label="Loading contact details"
            />
            {data === null && (
              <EmptyState title="Contact details unavailable" />
            )}
            {data && (
              <>
                <h3>{contactName(data.contact)}</h3>
                <dl className="market-application-facts">
                  {data.contact.businessName && (
                    <div>
                      <dt>Business</dt>
                      <dd>{data.contact.businessName}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Email</dt>
                    <dd>{data.contact.email ?? 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt>Contact type</dt>
                    <dd>{contactTypeName(data.contact.kind)}</dd>
                  </div>
                  <div>
                    <dt>Relationships</dt>
                    <dd>
                      {data.contact.relationships
                        .map(relationshipName)
                        .join(', ')}
                    </dd>
                  </div>
                  {data.contact.firstRelationshipAt && (
                    <div>
                      <dt>First activity</dt>
                      <dd>
                        <EmailTime value={data.contact.firstRelationshipAt} />
                      </dd>
                    </div>
                  )}
                  {data.contact.lastRelationshipAt && (
                    <div>
                      <dt>Latest activity</dt>
                      <dd>
                        <EmailTime value={data.contact.lastRelationshipAt} />
                      </dd>
                    </div>
                  )}
                  {data.purchase && (
                    <div>
                      <dt>Completed purchases</dt>
                      <dd>{data.purchase.count}</dd>
                    </div>
                  )}
                  {data.purchase?.firstAt && (
                    <div>
                      <dt>First purchase</dt>
                      <dd>
                        <EmailTime value={data.purchase.firstAt} />
                      </dd>
                    </div>
                  )}
                  {data.purchase?.lastAt && (
                    <div>
                      <dt>Most recent purchase</dt>
                      <dd>
                        <EmailTime value={data.purchase.lastAt} />
                      </dd>
                    </div>
                  )}
                </dl>
                {!!subscriptions.length && (
                  <>
                    <h3 className="email-details-subheading">Subscriptions</h3>
                    <dl className="market-application-facts email-subscription-facts">
                      {subscriptions.map(({ purpose, subscription }) => (
                        <div key={purpose}>
                          <dt>{emailPurposeLabels[purpose]}</dt>
                          <dd>
                            <AudienceSubscriptionStatus
                              value={subscription?.status ?? 'NOT_SUBSCRIBED'}
                            />
                            {subscription?.occurredAt && (
                              <EmailTime value={subscription.occurredAt} />
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                {(data.contact.crmId ||
                  data.contact.directoryId ||
                  !!available.length) && (
                  <div className="email-details-actions">
                    {data.contact.crmId && (
                      <RouteLink
                        to={`/vendor/customers/${encodeURIComponent(data.contact.crmId)}`}
                      >
                        Open customer record
                      </RouteLink>
                    )}
                    {data.contact.directoryId && (
                      <RouteLink
                        to={`/market/vendors?directory=${encodeURIComponent(data.contact.directoryId)}`}
                      >
                        Open Vendor directory record
                      </RouteLink>
                    )}
                    {!!available.length && (
                      <FarmstandButton
                        variant="secondary"
                        onClick={() => setChoices([])}
                      >
                        Unsubscribe
                      </FarmstandButton>
                    )}
                  </div>
                )}
                <Dialog
                  open={choices !== null}
                  size="standard"
                  title="Unsubscribe"
                  description={`Choose which emails ${contactName(data.contact)} should stop receiving.`}
                  busy={busy}
                  className="farmstand-controls"
                  onClose={closeUnsubscribe}
                  actions={
                    <>
                      <FarmstandButton
                        variant="secondary"
                        disabled={busy}
                        onClick={closeUnsubscribe}
                      >
                        Cancel
                      </FarmstandButton>
                      <FarmstandButton
                        variant="destructive"
                        loading={busy}
                        disabled={busy || query.loading || !selected.length}
                        onClick={() => void withdraw()}
                      >
                        Unsubscribe
                      </FarmstandButton>
                    </>
                  }
                >
                  <div className="email-modal">
                    <fieldset
                      className="email-wizard-choices"
                      disabled={busy || query.loading}
                    >
                      <legend className="sr-only">Email subscriptions</legend>
                      {available.map(({ purpose }) => (
                        <label key={purpose}>
                          <Checkbox
                            checked={!!choices?.includes(purpose)}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked;
                              setChoices(
                                (current) =>
                                  current &&
                                  (checked
                                    ? [...current, purpose]
                                    : current.filter(
                                        (item) => item !== purpose,
                                      )),
                              );
                            }}
                          />
                          {emailPurposeLabels[purpose]}
                        </label>
                      ))}
                    </fieldset>
                    {error && <ErrorState error={error} />}
                  </div>
                </Dialog>
              </>
            )}
          </>
        )}
      </div>
    </FarmstandPanel>
  );
}

type SegmentAction =
  | { kind: 'create' }
  | {
      kind: 'edit' | 'duplicate' | 'preview' | 'archive';
      segment: EmailAudienceSegment;
    };

function LoadSegmentEditor({
  api,
  types,
  entry,
  action,
  onClose,
  onSave,
}: {
  api: EmailAudienceApi;
  types: readonly EmailAudienceEntry[];
  entry: EmailAudienceEntry;
  action: Extract<SegmentAction, { segment: EmailAudienceSegment }>;
  onClose: () => void;
  onSave: (audience: EmailAudienceType) => void;
}) {
  const id = action.segment.id;
  const load = useCallback(() => api.segment(id), [api, id]);
  const query = useRead(id, load);
  if (query.data)
    return (
      <AudienceSegmentEditor
        api={api}
        types={types}
        initial={entry}
        segment={query.data}
        duplicate={action.kind === 'duplicate'}
        onClose={onClose}
        onSave={onSave}
      />
    );
  return (
    <Dialog
      open
      size="wide"
      title={action.segment.name}
      onClose={onClose}
      className="farmstand-controls"
    >
      <ReadState
        {...query}
        retry={query.refresh}
        skeleton="spinner"
        label="Loading segment"
      />
      {query.data === null && <EmptyState title="Segment unavailable" />}
    </Dialog>
  );
}

function ArchiveSegment({
  api,
  segment,
  onClose,
  onArchived,
}: {
  api: EmailAudienceApi;
  segment: EmailAudienceSegment;
  onClose: () => void;
  onArchived: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  async function archive() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.archive(segment.id, segment.revision);
      onArchived();
    } catch (err) {
      setError(safeError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title="Archive segment"
      busy={busy}
      className="farmstand-controls"
      onClose={() => {
        if (!busy) onClose();
      }}
      actions={
        <>
          <FarmstandButton
            variant="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </FarmstandButton>
          <FarmstandButton
            variant="destructive"
            onClick={() => void archive()}
            disabled={busy}
          >
            Archive segment
          </FarmstandButton>
        </>
      }
    >
      {error && <ErrorState error={error} />}
      <p>{segment.name} will be removed from saved segments.</p>
    </Dialog>
  );
}

function AudienceSegments({
  api,
  entry,
  types,
  canManage,
  onChange,
}: {
  api: EmailAudienceApi;
  entry: EmailAudienceEntry;
  types: readonly EmailAudienceEntry[];
  canManage: boolean;
  onChange: (audience: EmailAudienceType) => void;
}) {
  const [skip, setSkip] = useState(0);
  const [action, setAction] = useState<SegmentAction>();
  const load = useCallback(
    () => api.segments(entry.audience, skip, segmentPageSize),
    [api, entry.audience, skip],
  );
  const query = useRead(`${entry.audience}:${skip}`, load);
  const close = () => setAction(undefined);
  const saved = (audience: EmailAudienceType) => {
    close();
    if (skip) setSkip(0);
    else query.refresh();
    onChange(audience);
  };
  const phone = usePhoneRecords();
  const rows = query.data?.items ?? [];
  return (
    <>
      <FarmstandPanel
        as="section"
        className="markets-list market-applications-list email-list"
        aria-label="Saved segments"
      >
        <div className="email-panel-heading">
          <div className="email-heading-with-help">
            <h2>Saved segments</h2>
            <InfoTip
              label="saved segments"
              text="A segment is a group of contacts you can save and use again when choosing who receives a bulk email."
            />
          </div>
          {canManage && (
            <FarmstandButton onClick={() => setAction({ kind: 'create' })}>
              <FarmstandIcon name="plus" />
              Create segment
            </FarmstandButton>
          )}
        </div>
        <ReadState {...query} retry={query.refresh} label="Loading segments" />
        {query.data && !rows.length && (
          <EmptyState title="No saved segments">
            <p>Save a segment to reuse an audience in bulk emails.</p>
          </EmptyState>
        )}
        {!!rows.length && (
          <FarmstandTable
            label="Saved segments"
            headings={['Name', 'Membership', 'Last updated', '']}
            recordDetails={phone({
              status: 1,
              action: 3,
              onOpen: (index) => {
                if (rows[index])
                  setAction({ kind: 'preview', segment: rows[index] });
              },
            })}
          >
            {rows.map((segment) => (
              <tr key={segment.id}>
                <th scope="row">
                  <span className="market-application-name">
                    {segment.name}
                  </span>
                  {segment.description && (
                    <span className="email-row-secondary">
                      {segment.description}
                    </span>
                  )}
                </th>
                <td>
                  {segment.mode === 'DYNAMIC' ? 'Dynamic' : 'Selected contacts'}
                </td>
                <td>
                  <EmailTime value={segment.updatedAt} />
                </td>
                <td>
                  <div className="markets-row-actions">
                    {canManage && (
                      <>
                        <FarmstandButton
                          variant="secondary"
                          iconOnly
                          title="Preview matches"
                          aria-label={`Preview ${segment.name}`}
                          onClick={() =>
                            setAction({ kind: 'preview', segment })
                          }
                        >
                          <UtilityIcon name="eye" />
                        </FarmstandButton>
                        <FarmstandButton
                          variant="secondary"
                          iconOnly
                          title="Duplicate"
                          aria-label={`Duplicate ${segment.name}`}
                          onClick={() =>
                            setAction({ kind: 'duplicate', segment })
                          }
                        >
                          <UtilityIcon name="copy" />
                        </FarmstandButton>
                        <FarmstandButton
                          variant="secondary"
                          iconOnly
                          title="Archive"
                          aria-label={`Archive ${segment.name}`}
                          onClick={() =>
                            setAction({ kind: 'archive', segment })
                          }
                        >
                          <FarmstandIcon name="archive" />
                        </FarmstandButton>
                      </>
                    )}
                    <FarmstandButton
                      variant="secondary"
                      aria-label={`${canManage ? 'Edit' : 'Preview'} ${segment.name}`}
                      onClick={() =>
                        setAction({
                          kind: canManage ? 'edit' : 'preview',
                          segment,
                        })
                      }
                    >
                      {canManage ? 'Edit' : 'Preview'}
                      <FarmstandIcon name="chevron-right" />
                    </FarmstandButton>
                  </div>
                </td>
              </tr>
            ))}
          </FarmstandTable>
        )}
        {query.data && (rows.length > 0 || skip > 0) && (
          <FarmstandPagination
            label="Segment pages"
            summary={`${rows.length ? skip + 1 : 0}–${skip + rows.length} of ${query.data.totalItems}`}
            hasPrevious={skip > 0}
            hasNext={skip + segmentPageSize < query.data.totalItems}
            onPrevious={() => setSkip(Math.max(0, skip - segmentPageSize))}
            onNext={() => setSkip(skip + segmentPageSize)}
          />
        )}
      </FarmstandPanel>
      {action?.kind === 'create' && (
        <AudienceSegmentEditor
          api={api}
          types={types}
          initial={entry}
          onClose={close}
          onSave={saved}
        />
      )}
      {action?.kind === 'preview' && (
        <SavedSegmentPreview
          api={api}
          entry={entry}
          segment={action.segment}
          onClose={close}
        />
      )}
      {action?.kind === 'archive' && (
        <ArchiveSegment
          api={api}
          segment={action.segment}
          onClose={close}
          onArchived={() => saved(entry.audience)}
        />
      )}
      {(action?.kind === 'edit' || action?.kind === 'duplicate') && (
        <LoadSegmentEditor
          api={api}
          types={types}
          entry={entry}
          action={action}
          onClose={close}
          onSave={saved}
        />
      )}
    </>
  );
}

/** One audience list beside the selected contact's side panel. */
function AudienceList({
  title,
  subscriberView = false,
  api,
  entry,
  canManage,
  selected,
  detailOpen,
  revision,
  onSelect,
  onCloseDetail,
  onChange,
}: {
  title: string;
  subscriberView?: boolean;
  api: EmailAudienceApi;
  entry: EmailAudienceEntry;
  canManage: boolean;
  selected: string | undefined;
  detailOpen: boolean;
  revision: number;
  onSelect: (reference: string) => void;
  onCloseDetail: () => void;
  onChange: () => void;
}) {
  return (
    <div className="markets-columns market-applications-columns">
      <FarmstandPanel
        as="section"
        className="markets-list market-applications-list email-list"
        aria-label={title}
      >
        <h2>{title}</h2>
        <p className="email-list-description">
          {subscriberView
            ? 'See who has opted in to email. Filter by email type to check a specific subscription.'
            : 'Browse everyone you have a relationship with in this audience, including people who haven’t opted in to email.'}
        </p>
        <AudienceContacts
          api={api}
          entry={entry}
          subscriberView={subscriberView}
          selected={selected}
          onSelect={onSelect}
          revision={revision}
        />
      </FarmstandPanel>
      <DetailSheet
        title="Contact details"
        open={detailOpen}
        onClose={onCloseDetail}
      >
        <ContactDetails
          key={selected ?? 'none'}
          api={api}
          entry={entry}
          reference={selected}
          canManage={canManage}
          onChange={onChange}
        />
      </DetailSheet>
    </div>
  );
}

export function EmailAudience({ api }: { api: EmailAudienceApi }) {
  const id = useId();
  const load = useCallback(() => api.meta(), [api]);
  const query = useRead('email-audience', load, true, {
    retainPreviousData: true,
  });
  const types = query.data?.types;
  const [audience, setAudience] = useState<EmailAudienceType>();
  const [view, setView] = useState<View>('Contacts');
  const [selected, setSelected] = useState<string>();
  // Compact viewports open the contact in a sheet; desktop keeps the panel beside the list.
  const [detailOpen, setDetailOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const entry = types?.find((type) => type.audience === audience) ?? types?.[0];
  const canManage = !!query.data?.canManage;
  const tab =
    entry?.purposes.length || view !== 'Subscribers' ? view : 'Contacts';
  const change = () => {
    setRevision((previous) => previous + 1);
    query.refresh();
  };
  return (
    <>
      {!query.data && (
        <ReadState
          {...query}
          retry={query.refresh}
          skeleton="cards"
          label="Loading audience overview"
        />
      )}
      {query.data && query.error && (
        <ReadState {...query} retry={query.refresh} />
      )}
      {types && !entry && (
        <EmptyState title="No audiences available">
          <p>Audience access follows your business data permissions.</p>
        </EmptyState>
      )}
      {types && entry && (
        <>
          {types.length > 1 && (
            <div className="email-toolbar">
              <Field
                id={id}
                label={<span className="sr-only">Audience type</span>}
              >
                <FarmstandSelect
                  id={id}
                  value={entry.audience}
                  onChange={(event) => {
                    const next = types.find(
                      (type) => type.audience === event.target.value,
                    );
                    if (next) {
                      setAudience(next.audience);
                      setSelected(undefined);
                      if (!next.purposes.length && view === 'Subscribers')
                        setView('Contacts');
                    }
                  }}
                >
                  {types.map((type) => (
                    <option key={type.audience} value={type.audience}>
                      {audienceLabels[type.audience]}
                    </option>
                  ))}
                </FarmstandSelect>
              </Field>
            </div>
          )}
          <Tabs
            key={entry.audience}
            initialTab={tab}
            onChange={(label) => setView(label as View)}
            items={[
              {
                label: 'Contacts',
                content: tab === 'Contacts' && (
                  <AudienceList
                    title="Contacts"
                    api={api}
                    entry={entry}
                    canManage={canManage}
                    selected={selected}
                    detailOpen={detailOpen}
                    revision={revision}
                    onSelect={(reference) => {
                      setSelected(reference);
                      setDetailOpen(true);
                    }}
                    onCloseDetail={() => setDetailOpen(false)}
                    onChange={change}
                  />
                ),
              },
              ...(entry.purposes.length
                ? [
                    {
                      label: 'Subscribers',
                      content: tab === 'Subscribers' && (
                        <AudienceList
                          title="Subscribers"
                          subscriberView
                          api={api}
                          entry={entry}
                          canManage={canManage}
                          selected={selected}
                          detailOpen={detailOpen}
                          revision={revision}
                          onSelect={(reference) => {
                            setSelected(reference);
                            setDetailOpen(true);
                          }}
                          onCloseDetail={() => setDetailOpen(false)}
                          onChange={change}
                        />
                      ),
                    },
                  ]
                : []),
              {
                label: 'Segments',
                content: tab === 'Segments' && (
                  <AudienceSegments
                    api={api}
                    entry={entry}
                    types={types}
                    canManage={canManage}
                    onChange={(value) => {
                      setAudience(value);
                      change();
                    }}
                  />
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
}
