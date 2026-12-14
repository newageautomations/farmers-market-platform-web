import {
  useCallback,
  useId,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  type BusinessEmailActivityFilter,
  type BusinessEmailActivityItem,
  type BusinessEmailCategory,
  type BusinessEmailDateRange,
  type BusinessEmailPurpose,
  type BusinessEmailStatus,
  type createBusinessEmailActivityApi,
} from '@market/api';
import { Badge, EmptyState, Field } from '@market/ui';
import type { StatusTone } from '@market/ui/presentation';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import '@market/ui/workspace-records.css';
import { DetailSheet, usePhoneRecords } from '../market/mobile';
import { RouteLink, ReadState, useRead } from '../vendor/common';
import { OrdersDateRange } from '../vendor/OrdersDateRange';
import { localOrderDate } from '../vendor/orders-data';

export type EmailActivityApi = ReturnType<
  typeof createBusinessEmailActivityApi
>;

const statuses: Record<BusinessEmailStatus, [string, StatusTone]> = {
  SCHEDULED: ['Scheduled', 'neutral'],
  QUEUED: ['Queued', 'neutral'],
  PROCESSING: ['Processing', 'info'],
  CAPTURED: ['Captured', 'info'],
  ACCEPTED: ['Accepted by provider', 'info'],
  DELIVERED: ['Delivered', 'success'],
  FAILED: ['Failed', 'danger'],
  CREDIT_BLOCKED: ['Blocked by credits', 'warning'],
  SUPPRESSED: ['Skipped', 'neutral'],
  CANCELLED: ['Cancelled', 'neutral'],
  UNKNOWN: ['Uncertain', 'warning'],
  RECONCILIATION_REQUIRED: ['Reconciliation required', 'warning'],
};
export const emailPurposeLabels: Record<BusinessEmailPurpose, string> = {
  PURCHASE_CONFIRMATION: 'Purchase confirmation',
  REFUND_SETTLED: 'Refund confirmation',
  ORDER_CANCELLED: 'Order cancellation',
  PICKUP_STATUS: 'Pickup status',
  PREORDER_WINDOW_OPEN: 'Preorder notice',
  RESTOCK: 'Restock notice',
  VENDOR_ANNOUNCEMENT: 'Vendor announcement',
  MARKET_ANNOUNCEMENT: 'Market announcement',
  APPLICATION_OPPORTUNITY: 'Vendor application opportunities',
  LOYALTY_NOTIFICATION: 'Loyalty notification',
  PURCHASE_REMINDER: 'Purchase reminder',
  SALES_AND_PROMOTIONS: 'Sales and promotions',
  PICKUP_REMINDER: 'Pickup reminder',
  INVOICE_ISSUED: 'Invoice issued',
  INVOICE_DUE_SOON: 'Invoice due soon',
  INVOICE_OVERDUE: 'Overdue invoice reminder',
  INVOICE_PAYMENT: 'Invoice payment received',
  INVOICE_PAID: 'Invoice paid in full',
  INVOICE_REFUNDED: 'Invoice refund recorded',
  INVOICE_CANCELLED: 'Invoice cancelled',
  MARKET_REMINDER: 'Market day reminder',
  MARKET_RESCHEDULED: 'Market date changed',
  MARKET_CANCELLED: 'Market date cancelled',
  APPLICATION_SUBMITTED: 'Application submitted',
  APPLICATION_ACCEPTED: 'Application accepted',
  APPLICATION_DECLINED: 'Application declined',
  APPLICATION_INFO_REQUESTED: 'Information requested',
  FINANCIAL_AGREEMENT: 'Booth fee agreement',
  BOOTH_ASSIGNED: 'Booth assigned',
  BOOTH_CHANGED: 'Booth changed',
  DOCUMENT_REQUESTED: 'Document requested',
  DIRECT_MESSAGE: 'Direct email',
};
const categories: Record<BusinessEmailCategory, string> = {
  TRANSACTIONAL: 'Transactional',
  MARKETING: 'Marketing',
};

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
export function EmailTime({ value }: { value: string }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

export function EmailStatus({ status }: { status: BusinessEmailStatus }) {
  const [label, tone] = statuses[status];
  return <Badge tone={tone}>{label}</Badge>;
}

const days = [7, 30, 90] as const;
type Preset = (typeof days)[number];
export function presetEmailRange(preset: Preset): BusinessEmailDateRange {
  const today = new Date();
  const first = new Date(today);
  first.setDate(first.getDate() - preset + 1);
  return { from: localOrderDate(first), through: localOrderDate(today) };
}

/**
 * Row selection shared by the Email lists: click, Enter or Space opens the
 * record. Buttons and links inside the row keep their own actions.
 */
export function selectableRow(open: () => void) {
  return {
    tabIndex: 0,
    onClick: (event: MouseEvent) => {
      if (
        !(event.target as Element).closest(
          'a, button, input, select, textarea, label',
        )
      )
        open();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (
        event.target === event.currentTarget &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        event.preventDefault();
        open();
      }
    },
  };
}

export function EmailDateRange({
  onChange,
}: {
  onChange: (range: BusinessEmailDateRange) => void;
}) {
  const id = useId();
  const [value, setValue] = useState<Preset | 'custom'>(30);
  const [custom, setCustom] = useState(() => presetEmailRange(30));
  const [calendar, setCalendar] = useState(false);
  return (
    <>
      <Field id={id} label={<span className="sr-only">Date range</span>}>
        <FarmstandSelect
          id={id}
          icon="calendar-days"
          value={value}
          onChange={(event) => {
            if (event.target.value === 'custom') {
              setCalendar(true);
            } else {
              const preset = Number(event.target.value) as Preset;
              setValue(preset);
              onChange(presetEmailRange(preset));
            }
          }}
        >
          {days.map((day) => (
            <option key={day} value={day}>
              Last {day} days
            </option>
          ))}
          <option value="custom">
            {value === 'custom'
              ? `${custom.from} to ${custom.through}`
              : 'Custom range'}
          </option>
        </FarmstandSelect>
      </Field>
      {value === 'custom' && (
        <FarmstandButton variant="secondary" onClick={() => setCalendar(true)}>
          Edit range
        </FarmstandButton>
      )}
      {calendar && (
        <OrdersDateRange
          value={{ from: custom.from, to: custom.through }}
          maxDays={366}
          subject="email activity"
          onClose={() => setCalendar(false)}
          onApply={({ from, to }) => {
            const range = { from, through: to };
            setCustom(range);
            setValue('custom');
            setCalendar(false);
            onChange(range);
          }}
        />
      )}
    </>
  );
}

export function EmailActivityTable({
  items,
  selected,
  onSelect,
}: {
  items: BusinessEmailActivityItem[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const records = usePhoneRecords();
  const headings = ['Email purpose', 'Category', 'Status', 'Created'];
  return (
    <FarmstandTable
      label="Email activity"
      headings={headings}
      sort={{ heading: 'Created', direction: 'descending' }}
      recordDetails={records({
        status: 2,
        labels: items.map((item) => item.label),
        onOpen: (index) => {
          const item = items[index];
          if (item) onSelect(item.id);
        },
      })}
    >
      {items.map((item) => (
        <tr
          key={item.id}
          className={
            item.id === selected ? 'market-application-selected' : undefined
          }
          {...selectableRow(() => onSelect(item.id))}
        >
          <th scope="row">
            <div className="markets-identity">
              <span className="markets-identity-icon">
                <FarmstandIcon name="inbox" />
              </span>
              <span className="market-application-name">{item.label}</span>
            </div>
          </th>
          <td>{categories[item.category]}</td>
          <td>
            <EmailStatus status={item.status} />
          </td>
          <td className="market-application-status-cell">
            <div className="market-application-status-content">
              <EmailTime value={item.createdAt} />
              <FarmstandIcon name="chevron-right" />
            </div>
          </td>
        </tr>
      ))}
    </FarmstandTable>
  );
}

/** The selected email's facts and delivery timeline, in the list's side panel. */
function EmailDetailPanel({
  api,
  id,
  automationHref,
}: {
  api: EmailActivityApi;
  id: string | undefined;
  automationHref?: string;
}) {
  const load = useCallback(
    () => (id ? api.detail(id) : Promise.resolve(null)),
    [api, id],
  );
  const query = useRead(id ?? 'none', load, !!id);
  const email = id ? query.data : undefined;
  const events = email
    ? (
        [
          ['Created', email.createdAt],
          ['Queued in delivery batch', email.batchedAt],
          ['First provider submission started', email.submittedAt],
          ['Accepted by provider', email.acceptedAt],
          ['Captured internally', email.capturedAt],
          ['Skipped', email.skippedAt],
          ['Delivered', email.deliveredAt],
        ] satisfies [string, string | null][]
      )
        .filter((event): event is [string, string] => !!event[1])
        .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]))
    : [];
  return (
    <FarmstandPanel
      as="section"
      className="markets-next market-application-details email-details"
      aria-label="Email details"
    >
      <h2>
        <FarmstandIcon name="inbox" />
        Email details
      </h2>
      <div className="markets-next-content">
        {!id ? (
          <EmptyState title="No email selected">
            <p>Choose an email to see its delivery details.</p>
          </EmptyState>
        ) : (
          <>
            <ReadState
              {...query}
              retry={query.refresh}
              skeleton="spinner"
              label="Loading email details"
            />
            {email === null && <EmptyState title="Email details unavailable" />}
            {email && (
              <>
                <div className="email-details-title">
                  <h3>{email.label}</h3>
                  <EmailStatus status={email.status} />
                </div>
                <dl className="market-application-facts">
                  <div>
                    <dt>Category</dt>
                    <dd>{categories[email.category]}</dd>
                  </div>
                  <div>
                    <dt>From</dt>
                    <dd>
                      {email.senderAddress ? (
                        <>
                          {email.senderName && (
                            <>
                              {email.senderName}
                              <br />
                            </>
                          )}
                          {email.senderAddress}
                        </>
                      ) : (
                        'Unavailable'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Reply-To</dt>
                    <dd>
                      {email.replyTo ??
                        (email.senderAddress ? 'None recorded' : 'Unavailable')}
                    </dd>
                  </div>
                  <div>
                    <dt>Recipient</dt>
                    <dd>Historical address unavailable</dd>
                  </div>
                  {Date.parse(email.scheduledAt) >
                    Date.parse(email.createdAt) && (
                    <div>
                      <dt>Scheduled for</dt>
                      <dd>
                        <EmailTime value={email.scheduledAt} />
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Submission tries</dt>
                    <dd>{email.submissions}</dd>
                  </div>
                  {email.retryAt && (
                    <div>
                      <dt>Next retry</dt>
                      <dd>
                        <EmailTime value={email.retryAt} />
                      </dd>
                    </div>
                  )}
                  {email.related && (
                    <div>
                      <dt>{email.related.label}</dt>
                      <dd>
                        {email.related.vendorOrderId ? (
                          <RouteLink
                            variant="text"
                            to={`/vendor/orders/${encodeURIComponent(email.related.vendorOrderId)}`}
                          >
                            {email.related.reference}
                          </RouteLink>
                        ) : email.related.path?.startsWith('/market/') ||
                          email.related.path?.startsWith(
                            '/vendor/email/campaigns?',
                          ) ? (
                          <RouteLink variant="text" to={email.related.path}>
                            {email.related.reference}
                          </RouteLink>
                        ) : (
                          email.related.reference
                        )}
                      </dd>
                    </div>
                  )}
                  {automationHref &&
                    email.automations.map((automation) => (
                      <div key={automation.executionId}>
                        <dt>Automation</dt>
                        <dd>
                          <RouteLink
                            variant="text"
                            to={`${automationHref}?automation=${encodeURIComponent(automation.automationId)}&execution=${encodeURIComponent(automation.executionId)}`}
                          >
                            {automation.name}
                          </RouteLink>
                        </dd>
                      </div>
                    ))}
                </dl>
                {email.creditUsage && (
                  <p className="market-application-guidance">
                    {
                      {
                        INCLUDED: 'Included notification. No credits used.',
                        MONTHLY: 'Used 1 monthly included credit.',
                        PURCHASED: 'Used 1 additional purchased credit.',
                      }[email.creditUsage]
                    }
                  </p>
                )}
                {email.explanation && (
                  <p className="market-application-guidance">
                    {email.explanation}
                  </p>
                )}
                <h3 className="email-details-subheading">Delivery timeline</h3>
                <ol className="email-delivery-timeline">
                  {events.map(([label, value]) => (
                    <li key={label}>
                      <strong>{label}</strong>
                      <EmailTime value={value} />
                    </li>
                  ))}
                </ol>
              </>
            )}
          </>
        )}
      </div>
    </FarmstandPanel>
  );
}

const pageSize = 25;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function EmailActivity({
  api,
  automationHref,
}: {
  api: EmailActivityApi;
  automationHref?: string;
}) {
  const id = useId();
  const [filter, setFilter] = useState<BusinessEmailActivityFilter>(() => ({
    range: presetEmailRange(30),
    take: pageSize,
    skip: 0,
  }));
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<string | undefined>(() => {
    const email = new URLSearchParams(window.location.search).get('email');
    return email && uuid.test(email) ? email : undefined;
  });
  // Compact viewports open the details in a sheet; desktop keeps the panel beside the list.
  const [detailOpen, setDetailOpen] = useState(!!selected);
  const load = useCallback(() => api.activity(filter), [api, filter]);
  const query = useRead(JSON.stringify(filter), load);
  const page = query.data;
  const skip = filter.skip ?? 0;
  const current = selected ?? page?.items[0]?.id;
  const change = (next: Partial<BusinessEmailActivityFilter>) =>
    setFilter((previous) => ({ ...previous, skip: 0, ...next }));
  const choose = (email: string) => {
    setSelected(email);
    setDetailOpen(true);
  };
  return (
    <div className="markets-columns market-applications-columns">
      <FarmstandPanel
        as="section"
        className="markets-list market-applications-list email-list"
        aria-labelledby={`${id}-title`}
      >
        <h2 id={`${id}-title`}>Email activity</h2>
        <div className="email-filters">
          <form
            role="search"
            className="email-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              change({ search: draft.trim() || undefined });
            }}
          >
            <FarmstandSearch
              aria-label="Search email purpose"
              placeholder="Search email purpose"
              maxLength={100}
              value={draft}
              onChange={(event) => {
                const search = event.target.value;
                setDraft(search);
                if (!search && filter.search) change({ search: undefined });
              }}
            />
            <FarmstandButton type="submit" variant="secondary">
              Search
            </FarmstandButton>
          </form>
        </div>
        <div className="email-filters">
          <EmailDateRange onChange={(range) => change({ range })} />
          <Field
            id={`${id}-status`}
            label={<span className="sr-only">Status</span>}
          >
            <FarmstandSelect
              id={`${id}-status`}
              value={filter.status ?? ''}
              onChange={(event) =>
                change({
                  status: (event.target.value || undefined) as
                    BusinessEmailStatus | undefined,
                })
              }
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
            id={`${id}-category`}
            label={<span className="sr-only">Category</span>}
          >
            <FarmstandSelect
              id={`${id}-category`}
              value={filter.category ?? ''}
              onChange={(event) =>
                change({
                  category: (event.target.value || undefined) as
                    BusinessEmailCategory | undefined,
                })
              }
            >
              <option value="">All categories</option>
              {Object.entries(categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FarmstandSelect>
          </Field>
          <Field
            id={`${id}-purpose`}
            label={<span className="sr-only">Purpose</span>}
          >
            <FarmstandSelect
              id={`${id}-purpose`}
              value={filter.purpose ?? ''}
              onChange={(event) =>
                change({
                  purpose: (event.target.value || undefined) as
                    BusinessEmailPurpose | undefined,
                })
              }
            >
              <option value="">All purposes</option>
              {Object.entries(emailPurposeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FarmstandSelect>
          </Field>
        </div>
        <ReadState
          {...query}
          retry={query.refresh}
          label="Loading email activity"
        />
        {page && (
          <>
            {page.items.length ? (
              <EmailActivityTable
                items={page.items}
                selected={current}
                onSelect={choose}
              />
            ) : (
              <EmptyState title="No matching emails">
                <p>Try another search or date range.</p>
              </EmptyState>
            )}
            <FarmstandPagination
              label="Email activity pages"
              summary={
                page.items.length
                  ? `Showing ${skip + 1} to ${skip + page.items.length} of ${page.total.toLocaleString()}`
                  : `${page.total.toLocaleString()} emails`
              }
              hasPrevious={skip > 0}
              hasNext={skip + pageSize < page.total}
              onPrevious={() => change({ skip: Math.max(0, skip - pageSize) })}
              onNext={() => change({ skip: skip + pageSize })}
            />
          </>
        )}
      </FarmstandPanel>
      <DetailSheet
        title="Email details"
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
      >
        <EmailDetailPanel
          key={current ?? 'none'}
          api={api}
          id={current}
          automationHref={automationHref}
        />
      </DetailSheet>
    </div>
  );
}
