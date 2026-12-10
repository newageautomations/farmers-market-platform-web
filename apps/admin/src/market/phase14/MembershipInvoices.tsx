import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  safeError,
  type AppError,
  type BoothInvoice,
  type InvoiceCollectionMethod,
  type MarketOperationsApi,
  type MarketOperationsData,
  type OperationsCommand,
  type PerUnitCollectionPreview,
} from '@market/api';
import { Badge, Dialog, EmptyState, Field } from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import { Panel } from '../../vendor/application-detail';
import { ReadState, useRead } from '../../vendor/common';
import { MarketsPagination } from '../../vendor/MarketsPagination';
import { useRefreshBoothFeesOnFocus } from '../../vendor/membership-agreements';
import { useResettingState } from '../../finance/resetting-state';
import { StatusBadge, date } from '../presentation';
import {
  AutomaticCollectionReview,
  collectionDate,
  collectionReason,
  CollectionResult,
  useAutomaticCollection,
} from './AutomaticCollection';
import { moneyLabel } from './common';
import { InvoiceDialog } from './InvoiceDialog';
import {
  ExpenseApprovalListStatus,
  approvalBlocksCollection,
  approvalCollectionText,
} from './ExpenseApprovalRequest';
import './booth-invoices.css';

/*
 * Phase G.4: the vendor membership Invoices tab. Booth invoices (Billing.tsx)
 * lists one market date's invoices for every vendor with bulk issuing and
 * date-wide totals; this view lists one vendor's invoices across every market
 * date, so it composes the same FarmstandTable, StatusBadge and shared
 * InvoiceDialog rather than adding a membership mode to that controller.
 */

/** Vendor membership views page ten at a time. */
const PAGE = 10;
const STATUSES = [
  ['OPEN', 'Open'],
  ['PAST_DUE', 'Past due'],
  ['PAID', 'Paid'],
  ['REFUNDED', 'Refunded'],
  ['PARTIALLY_REFUNDED', 'Partially refunded'],
  ['DRAFT', 'Draft'],
  ['COMPLIMENTARY', 'Complimentary'],
  ['CANCEL_PENDING', 'Cancel pending'],
  ['CANCELED', 'Canceled'],
  ['VOID', 'Void'],
] as const;

export const collectionMethodLabels: Record<InvoiceCollectionMethod, string> = {
  CHARGED: 'Charged',
  INVOICE: 'Invoice',
  SCHEDULED: 'Scheduled',
  OFFLINE: 'Offline',
  MIXED: 'Mixed',
};

/** Commands that only preview or queue work; nothing to reload afterwards. */
const READ_ONLY_COMMANDS = [
  'PREVIEW_INVOICE_REFUND',
  'PREVIEW_INVOICE_REMINDERS',
  'QUEUE_INVOICE_REMINDERS',
];

/** As in Booth invoices: an overcharged invoice keeps its stored status (e.g. Paid). */
function filterStatus(i: BoothInvoice) {
  return i.billingStatus === 'OVERCHARGED'
    ? i.status
    : (i.billingStatus ?? i.status);
}

/** The recorded collection method, or an empty value when nothing real was collected. */
export function CollectionMethod({
  method,
}: {
  method?: InvoiceCollectionMethod | null;
}) {
  const label = method ? collectionMethodLabels[method] : undefined;
  return label ? (
    <Badge tone="neutral">{label}</Badge>
  ) : (
    <span className="markets-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not collected</span>
    </span>
  );
}

/**
 * Per-date saved-card collection for one membership (moved from Booth fees):
 * eligibility for each market date and the individual Collect payment review.
 */
export function MembershipCollectionEligibility({
  api,
  membershipId,
  onCollected,
  refreshSignal = 0,
}: {
  api: MarketOperationsApi;
  membershipId: number;
  onCollected?: () => void;
  /** Changes whenever the caller's invoices changed, so eligibility is re-read. */
  refreshSignal?: number;
}) {
  const [reviewing, setReviewing] = useState<PerUnitCollectionPreview>();
  const [collecting, setCollecting] = useState(false);
  const collection = useAutomaticCollection(api, { membershipId });
  useRefreshBoothFeesOnFocus(collection.refresh, true);
  const { refresh: refreshCollection } = collection;
  // Set once a collection request was sent; closing then refreshes the eligibility and invoices.
  const reviewed = useRef(false);
  const finishReview = () => {
    setReviewing(undefined);
    if (!reviewed.current) return;
    reviewed.current = false;
    refreshCollection();
    onCollected?.();
  };
  useEffect(() => {
    if (refreshSignal) refreshCollection();
  }, [refreshSignal, refreshCollection]);
  const collectionRows = (collection.data ?? []).map((row) => ({
    row,
    date: collectionDate(row),
  }));
  const dateCounts = new Map<string, number>();
  for (const { date } of collectionRows)
    dateCounts.set(date, (dateCounts.get(date) ?? 0) + 1);
  return (
    <Panel icon={{ farmstand: 'tag' }} title="Automatic payment">
      <div className="vendor-panel-body">
        <ReadState
          loading={collection.loading}
          error={collection.error}
          retry={collection.refresh}
          label="Loading collection eligibility"
        />
        {collection.data &&
          (collectionRows.length ? (
            <FarmstandTable
              label="Automatic payment eligibility by market date"
              headings={[
                'Market date',
                'Market fees due',
                'Invoice',
                'Collection',
              ]}
            >
              {collectionRows.map(({ row, date }) => (
                <tr key={row.obligationKey ?? row.occurrenceId}>
                  <td>
                    <div>{date}</div>
                    {row.expenseLabel && <div>{row.expenseLabel}</div>}
                    {(dateCounts.get(date) ?? 0) > 1 && (
                      <div>Occurrence #{row.occurrenceId}</div>
                    )}
                  </td>
                  <td>
                    {row.quote
                      ? moneyLabel(row.quote.base, row.quote.currency)
                      : 'Unavailable'}
                  </td>
                  <td>
                    {/* Phase G.4: every issued invoice for the date, including paid ones. */}
                    {row.invoices?.map((invoice) => (
                      <div key={invoice.id}>
                        #{invoice.id}{' '}
                        <StatusBadge>
                          {invoice.billingStatus ?? invoice.status}
                        </StatusBadge>
                      </div>
                    ))}
                    {row.expenseApproval && (
                      <div>
                        <ExpenseApprovalListStatus
                          approval={row.expenseApproval}
                          timezone={row.timezone}
                        />
                      </div>
                    )}
                    {row.invoiceId
                      ? !row.invoices?.some(
                          (invoice) => invoice.id === row.invoiceId,
                        ) && (
                          <div>
                            #{row.invoiceId}{' '}
                            {row.invoiceStatus && (
                              <StatusBadge>{row.invoiceStatus}</StatusBadge>
                            )}
                          </div>
                        )
                      : row.previewKey
                        ? 'Issued on confirmation'
                        : !row.invoices?.length && 'Not invoiced yet'}
                  </td>
                  <td>
                    {/* Phase G.5: a request invoice is collectable only once accepted and its payment settled. */}
                    {approvalBlocksCollection(row.expenseApproval) ? (
                      approvalCollectionText(row.expenseApproval)
                    ) : row.previewKey ? (
                      <FarmstandButton
                        size="compact"
                        variant="secondary"
                        onClick={() => setReviewing(row)}
                      >
                        Collect payment
                      </FarmstandButton>
                    ) : row.state ? (
                      <CollectionResult
                        result={{
                          state: row.state,
                          invoiceId: row.invoiceId!,
                          reason: row.reason,
                        }}
                      />
                    ) : (
                      collectionReason(row.reason, row.reasonMessage)
                    )}
                  </td>
                </tr>
              ))}
            </FarmstandTable>
          ) : (
            <p>No confirmed market dates to review.</p>
          ))}
      </div>
      {reviewing && (
        <Dialog
          open
          title="Review collection"
          className="booth-invoice-dialog"
          busy={collecting}
          onClose={finishReview}
        >
          <div className="booth-invoice-body">
            <AutomaticCollectionReview
              api={api}
              target={{ membershipId }}
              preview={reviewing}
              onBusy={setCollecting}
              onBack={() => {
                setReviewing(undefined);
                collection.refresh();
              }}
              // Phase G.4: the result shows in this dialog (processing, then the real outcome).
              onResult={() => {
                reviewed.current = true;
              }}
              onUncertain={() => {
                reviewed.current = true;
              }}
              onDone={finishReview}
            />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

/** Vendor membership › Invoices: every booth and rental invoice for this vendor in the market. */
export function MembershipInvoices({
  api,
  membership,
  canManage,
}: {
  api: MarketOperationsApi;
  membership: { id: string; marketId: string };
  /** Unused since the Automatic payment panel was removed; kept for callers. */
  directory?: MarketOperationsData;
  /** ManageOwnMarketBilling: invoice actions in the shared invoice dialog. */
  canManage: boolean;
  /** Unused since the Automatic payment panel was removed; kept for callers. */
  canCollectCards?: boolean;
}) {
  const id = useId();
  const membershipId = Number(membership.id);
  const read = useCallback(
    () => api.read('BILLING', undefined, { membershipId }),
    [api, membershipId],
  );
  const billing = useRead(
    `market-membership-invoices:${membership.marketId}:${membership.id}`,
    read,
    true,
    { retainPreviousData: true },
  );
  useRefreshBoothFeesOnFocus(billing.refresh, true);
  const [error, setError] = useState<AppError | null>(null);
  const [status, setStatus] = useState('ALL');
  const [openId, setOpenId] = useState<number | null>(null);
  const changed = billing.refresh;
  const data = billing.data;
  const invoices = data?.invoices ?? [];
  const [page, setPage] = useResettingState(0, [status, invoices.length]);
  async function run(command: OperationsCommand) {
    setError(null);
    try {
      const result = await api.command(command);
      if (!READ_ONLY_COMMANDS.includes(command.action)) changed();
      return result;
    } catch (cause) {
      setError(safeError(cause));
      return undefined;
    }
  }
  const occurrence = (invoice: BoothInvoice) =>
    data?.occurrences?.find((o) => o.id === invoice.occurrenceId);
  const startsAt = (invoice: BoothInvoice) =>
    invoice.occurrenceStartsAt ?? occurrence(invoice)?.startsAt;
  const marketDate = (invoice: BoothInvoice) => {
    if (invoice.occurrenceLabel) return invoice.occurrenceLabel;
    const value = startsAt(invoice);
    return value ? date(value) : `Market date ${invoice.occurrenceId}`;
  };
  const rows = invoices
    .filter((i) => status === 'ALL' || filterStatus(i) === status)
    .sort(
      (a, b) =>
        (Date.parse(startsAt(b) ?? '') || 0) -
          (Date.parse(startsAt(a) ?? '') || 0) || b.id - a.id,
    );
  const shown = rows.slice(page * PAGE, (page + 1) * PAGE);
  const current = invoices.find((i) => i.id === openId);
  const number = (i: BoothInvoice) =>
    i.status === 'DRAFT' ? 'Draft' : `Invoice ${i.id}`;
  const select = (invoice: BoothInvoice) => ({
    tabIndex: 0,
    'aria-label': `Open ${invoice.status === 'DRAFT' ? 'draft invoice' : 'invoice'} ${invoice.id}, ${marketDate(invoice)}`,
    onClick: (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('input, button, a, label'))
        setOpenId(invoice.id);
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (
        event.target === event.currentTarget &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        event.preventDefault();
        setOpenId(invoice.id);
      }
    },
  });
  return (
    <div className="application-detail-main booth-invoices" id="invoices">
      <Panel icon={{ farmstand: 'receipt-text' }} title="Invoices">
        <div className="vendor-panel-body">
          <p className="vendor-panel-help">
            Every booth and rental invoice for this vendor at this market,
            including paid and earlier invoices. Open an invoice to review it,
            record or collect a payment, or refund it.
          </p>
          <div className="markets-filters vendor-detail-filters">
            <Field
              id={id + '-status'}
              label={<span className="sr-only">Invoice status</span>}
            >
              <FarmstandSelect
                id={id + '-status'}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="ALL">All statuses</option>
                {STATUSES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
          </div>
          <ReadState
            loading={!data && billing.loading}
            error={billing.error}
            retry={billing.refresh}
            label="Loading invoices"
          />
          {data &&
            (shown.length ? (
              <div className="markets-list vendor-detail-table">
                <FarmstandTable
                  label="Vendor invoices"
                  headings={[
                    'Invoice',
                    'Market date',
                    'Amount',
                    'Collection method',
                    'Status',
                  ]}
                >
                  {shown.map((i) => (
                    <tr key={i.id} className="booth-invoice-row" {...select(i)}>
                      <th scope="row">
                        <span className="market-application-name">
                          {number(i)}
                        </span>
                      </th>
                      <td>{marketDate(i)}</td>
                      <td>{moneyLabel(i.totalMinor, i.currency)}</td>
                      <td>
                        <CollectionMethod method={i.collectionMethod} />
                      </td>
                      <td className="market-application-status-cell">
                        <div className="market-application-status-content">
                          <StatusBadge>
                            {i.billingStatus ?? i.status}
                          </StatusBadge>
                          {/* Phase G.5: an approval-request invoice also shows its request status. */}
                          {i.expenseApproval && (
                            <ExpenseApprovalListStatus
                              approval={i.expenseApproval}
                            />
                          )}
                          <FarmstandIcon name="chevron-right" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </FarmstandTable>
                <MarketsPagination
                  label="Invoice pages"
                  summary={`${rows.length} ${rows.length === 1 ? 'invoice' : 'invoices'}. Showing ${page * PAGE + 1} to ${Math.min((page + 1) * PAGE, rows.length)}.`}
                  hasPrevious={page > 0}
                  hasNext={(page + 1) * PAGE < rows.length}
                  onPrevious={() => setPage((p) => p - 1)}
                  onNext={() => setPage((p) => p + 1)}
                />
              </div>
            ) : (
              <EmptyState
                title={
                  invoices.length ? 'No matching invoices' : 'No invoices yet'
                }
              >
                <p>
                  {invoices.length
                    ? 'Try another status.'
                    : 'Invoices appear here once this vendor is assigned booths or rentals for a market date.'}
                </p>
              </EmptyState>
            ))}
        </div>
      </Panel>
      {current && data && (
        <InvoiceDialog
          key={current.id}
          invoice={current}
          payments={data.payments?.filter((p) => p.invoiceId === current.id)}
          collections={data.invoiceCollections?.filter(
            (c) => c.invoiceId === current.id,
          )}
          run={run}
          canManage={canManage}
          error={error}
          occurrence={marketDate(current)}
          collectionApi={api}
          removedAfterBilling={data.removedAfterBilling}
          reconciliationReviews={data.invoiceReconciliationReviews}
          // The collection result is shown in the dialog; refresh once it closes.
          onCollection={changed}
          onClose={() => {
            setOpenId(null);
            setError(null);
          }}
        />
      )}
    </div>
  );
}
