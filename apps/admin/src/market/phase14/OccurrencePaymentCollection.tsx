import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Checkbox, Dialog, EmptyState, Field } from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandLink,
  FarmstandPanel,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import {
  safeError,
  type AutomaticBatchRead,
  type AutomaticBatchTotals,
  type MarketOccurrence,
  type MarketOperationsApi,
  type PerUnitBatchPreview,
  type PerUnitBatchResult,
  type PerUnitCollectionAmounts,
} from '@market/api';
import { ReadState, useRead } from '../../vendor/common';
import { marketDate, marketTime } from '../../vendor/markets-data';
import { useWizardDialogHeight } from '../../WizardProgress';
import { date } from '../presentation';
import {
  CollectionPill,
  EligibilityPill,
  collectionError,
  collectionPill,
  collectionReason,
  collectionStateText,
  pendingCollectionStates,
} from './AutomaticCollection';
import { moneyLabel } from './common';
import { MoneyRows } from './InvoiceActions';
import {
  ExpenseApprovalBadge,
  approvalCollectionText,
} from './ExpenseApprovalRequest';
import './booth-invoices.css';

const mode = 'AUTOMATIC_COLLECTION_BATCH';
/** Result states the Processing pill fully explains. */
const pendingProcessing = ['QUEUED', 'REQUESTED', 'PROCESSING'];
const staleCodes = [
  'AUTOMATIC_COLLECTION_PREVIEW_CHANGED',
  'INVOICE_RECONCILIATION_REQUIRED',
];
type ReadBatch = (
  input: AutomaticBatchRead,
) => ReturnType<MarketOperationsApi['read']>;

function InvoiceLink({
  occurrenceId,
  invoiceId,
  fallback = 'None',
}: {
  occurrenceId: string;
  invoiceId?: number | null;
  fallback?: string;
}) {
  return invoiceId ? (
    <FarmstandLink
      variant="tertiary"
      href={`/market/finances/invoices?occurrence=${occurrenceId}&invoice=${invoiceId}`}
    >
      Invoice {invoiceId}
    </FarmstandLink>
  ) : (
    fallback
  );
}

/** Phase G.4: "$50 covered · $65 awaiting approval" for a per-unit vendor with uncovered items. */
function coverageText({
  coveredMinor,
  awaitingApprovalMinor,
  currency,
}: PerUnitCollectionAmounts) {
  if (!currency || !awaitingApprovalMinor) return '';
  return `${moneyLabel(coveredMinor ?? 0, currency)} covered · ${moneyLabel(awaitingApprovalMinor, currency)} awaiting approval`;
}

function Totals({
  amounts,
  settled = false,
}: {
  amounts: AutomaticBatchTotals;
  settled?: boolean;
}) {
  const money = (minor: number) => moneyLabel(minor, amounts.currency);
  return (
    <MoneyRows
      label={settled ? 'Settled payment totals' : 'Combined payment totals'}
      rows={[
        [
          settled ? 'Market fees settled' : 'Combined remaining market fees',
          money(amounts.base),
        ],
        ['Online payment fees', money(amounts.fee)],
        ['Tax', money(amounts.feeTax)],
        [
          settled ? 'Settled card payments' : 'Combined card payments',
          money(amounts.gross),
          'total',
        ],
      ]}
    />
  );
}

export function OccurrencePaymentCollection({
  api,
  occurrence,
}: {
  api: MarketOperationsApi;
  occurrence: MarketOccurrence;
}) {
  const [open, setOpen] = useState(false);
  // Each opening starts a fresh dialog: new overview read, no earlier selection or review.
  const [session, setSession] = useState(0);
  const request = useCallback(
    (input: AutomaticBatchRead) =>
      api.read('BILLING', Number(occurrence.id), input),
    [api, occurrence.id],
  );
  const check = useCallback(
    async () =>
      (await request({ mode, view: 'AVAILABILITY' })).automaticCollectionBatch,
    [request],
  );
  const { data, refresh } = useRead(
    `collection-availability:${occurrence.id}`,
    check,
    true,
    { retainPreviousData: true },
  );
  if (!data?.available && !data?.hasBatches) return null;
  return (
    <>
      <FarmstandButton
        variant="secondary"
        onClick={() => {
          setSession((value) => value + 1);
          setOpen(true);
        }}
      >
        <FarmstandIcon name="receipt-text" />
        {data.available ? 'Collect payments' : 'View collection results'}
      </FarmstandButton>
      {open && (
        <CollectionDialog
          key={session}
          api={api}
          request={request}
          occurrence={occurrence}
          canCollect={!!data.available}
          onClose={() => {
            setOpen(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

function CollectionDialog({
  api,
  request,
  occurrence,
  canCollect,
  onClose,
}: {
  api: MarketOperationsApi;
  request: ReadBatch;
  occurrence: MarketOccurrence;
  canCollect: boolean;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [preview, setPreview] = useState<PerUnitBatchPreview>();
  const [batchId, setBatchId] = useState<number>();
  // Only the confirm request blocks dismissal; once it returns, payment is durably accepted.
  const [confirming, setConfirming] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState<string>();
  const lock = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const stage = batchId ? 'results' : preview ? 'review' : 'select';
  const capture = useWizardDialogHeight(root, `${stage}:${!!stale}`);
  const read = useCallback(
    async () =>
      (await request({ mode, view: 'OVERVIEW' })).automaticCollectionBatch,
    [request],
  );
  const overview = useRead(
    `collection-overview:${occurrence.id}`,
    read,
    !batchId,
    { retainPreviousData: true },
  );
  const busy = confirming || reviewing;
  const rows = overview.data?.rows ?? [];
  // Phase G.4: only vendors that can be charged now are listed and selectable.
  const ready = rows.filter((row) => row.eligible);
  const chosen = ready.filter((row) => selected.has(row.obligationKey));
  const max = overview.data?.maxBatchSize ?? 0;
  // Phase G.5: every approval-request invoice for this date, one row each.
  const requests = [
    ...new Map(
      rows.flatMap((row) =>
        (row.expenseApprovals ?? []).map(
          (request) =>
            [request.invoiceId, { vendor: row.vendor, request }] as const,
        ),
      ),
    ).values(),
  ];
  const occurrenceLabel = `${marketDate(occurrence, true)} · ${marketTime(occurrence)} · Occurrence ${occurrence.id}`;

  function toggle(key: string, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  /** Back to a clean selection with a fresh overview. */
  function reviewAgain() {
    capture();
    setPreview(undefined);
    setSelected(new Set());
    setStale(undefined);
    setError(undefined);
    overview.refresh();
  }

  async function review() {
    if (lock.current || !chosen.length || chosen.length > max) return;
    lock.current = true;
    setReviewing(true);
    setError(undefined);
    try {
      const data = await request({
        mode,
        view: 'PREVIEW',
        obligationKeys: chosen.map((row) => row.obligationKey),
      });
      const next = data.automaticCollectionBatch?.preview;
      capture();
      if (next) setPreview(next);
      else setError('Payment review is currently unavailable.');
    } catch (failure) {
      setError(collectionError(safeError(failure)));
    } finally {
      lock.current = false;
      setReviewing(false);
    }
  }

  async function confirm(reviewed: PerUnitBatchPreview) {
    if (lock.current || stale) return;
    lock.current = true;
    setConfirming(true);
    setError(undefined);
    try {
      const response = (await api.command({
        action: 'CONFIRM_AUTOMATIC_COLLECTION_BATCH',
        data: {
          occurrenceId: Number(occurrence.id),
          obligationKeys:
            reviewed.obligationKeys ??
            reviewed.rows.map((row) => row.obligationKey),
          previewKey: reviewed.previewKey,
          confirm: true,
        },
      })) as { batchId: number };
      capture();
      setBatchId(response.batchId);
      setPreview(undefined);
      setSelected(new Set());
    } catch (failure) {
      const issue = safeError(failure);
      capture();
      if (issue.code && staleCodes.includes(issue.code))
        setStale(
          issue.code === 'INVOICE_RECONCILIATION_REQUIRED'
            ? `Nothing was charged. ${collectionError(issue)}`
            : 'Nothing was charged. A selected vendor’s balance or eligibility changed after this review. Review again to see the current vendors and amounts.',
        );
      else setError(collectionError(issue));
    } finally {
      lock.current = false;
      setConfirming(false);
    }
  }

  return (
    <Dialog
      open
      size="wide"
      busy={confirming}
      onClose={onClose}
      className="booth-invoice-dialog"
      description={occurrenceLabel}
      title={
        batchId || !(overview.data?.available ?? canCollect)
          ? 'Collection results'
          : preview
            ? 'Review payments'
            : 'Collect payments'
      }
    >
      <div ref={root} className="booth-invoice-body">
        <div className="booth-invoice-stage" key={stage}>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
          {batchId ? (
            <BatchResults
              key={batchId}
              batchId={batchId}
              request={request}
              occurrenceId={occurrence.id}
              timezone={occurrence.timezone}
              onBack={() => {
                capture();
                setBatchId(undefined);
                overview.refresh();
              }}
              onClose={onClose}
            />
          ) : preview ? (
            <>
              {stale ? (
                <Alert severity="warning" role="alert">
                  {stale}
                </Alert>
              ) : (
                <p>
                  Confirm {preview.rows.length} saved-card{' '}
                  {preview.rows.length === 1 ? 'payment' : 'payments'} for this
                  occurrence.
                </p>
              )}
              {preview.vendors?.some((v) => !!v.awaitingApprovalMinor) && (
                <p>
                  Only covered items are charged. Items awaiting the vendor’s
                  approval stay on the vendor’s draft invoice.
                </p>
              )}
              <FarmstandPanel className="markets-list">
                <FarmstandTable
                  wide
                  label="Payments to confirm"
                  headings={[
                    'Vendor',
                    'Already received',
                    'Market fees due',
                    'Online fee',
                    'Tax',
                    'Card payment',
                  ]}
                >
                  {preview.rows.map(
                    ({ vendor, paidMinor, quote, obligationKey }, index) => (
                      <tr key={`${obligationKey}:${index}`}>
                        <th scope="row">{vendor}</th>
                        <td>{moneyLabel(paidMinor, quote.currency)}</td>
                        <td>{moneyLabel(quote.base, quote.currency)}</td>
                        <td>{moneyLabel(quote.fee, quote.currency)}</td>
                        <td>{moneyLabel(quote.feeTax, quote.currency)}</td>
                        <td>
                          <strong>
                            {moneyLabel(quote.gross, quote.currency)}
                          </strong>
                        </td>
                      </tr>
                    ),
                  )}
                </FarmstandTable>
              </FarmstandPanel>
              <Totals amounts={preview.totals} />
              <div className="ui-actions ui-modal-actions booth-invoice-actions">
                <FarmstandButton
                  variant="tertiary"
                  disabled={busy}
                  onClick={() => {
                    capture();
                    setPreview(undefined);
                    setError(undefined);
                    setStale(undefined);
                  }}
                >
                  Back
                </FarmstandButton>
                {stale ? (
                  <FarmstandButton onClick={reviewAgain}>
                    Review again
                  </FarmstandButton>
                ) : (
                  <FarmstandButton
                    loading={confirming}
                    disabled={reviewing}
                    onClick={() => void confirm(preview)}
                  >
                    Collect payments ({preview.rows.length})
                  </FarmstandButton>
                )}
              </div>
            </>
          ) : (
            <>
              <ReadState
                loading={overview.loading && !overview.data}
                error={overview.error}
                retry={overview.refresh}
                skeleton="spinner"
              />
              {!!overview.data?.batches?.length && (
                <Field
                  label="Recent collections"
                  id="occurrence-collection-batches"
                >
                  <FarmstandSelect
                    id="occurrence-collection-batches"
                    value=""
                    disabled={busy}
                    onChange={(event) => {
                      if (event.currentTarget.value) {
                        capture();
                        setBatchId(Number(event.currentTarget.value));
                      }
                    }}
                  >
                    <option value="">View a collection</option>
                    {overview.data.batches.map((batch) => (
                      <option key={batch.id} value={batch.id}>
                        {batch.source === 'SCHEDULED' ? 'Scheduled' : 'Manager'}{' '}
                        collection {batch.id} ·{' '}
                        {date(batch.createdAt, occurrence.timezone)}
                      </option>
                    ))}
                  </FarmstandSelect>
                </Field>
              )}
              {overview.data?.available &&
                (ready.length ? (
                  <>
                    <div className="actions">
                      <label className="booth-invoice-select-all">
                        <Checkbox
                          checked={
                            ready.length > 0 && chosen.length === ready.length
                          }
                          ref={(input) => {
                            if (input)
                              input.indeterminate =
                                chosen.length > 0 &&
                                chosen.length < ready.length;
                          }}
                          disabled={busy || overview.loading}
                          onChange={(event) =>
                            setSelected(
                              new Set(
                                event.currentTarget.checked
                                  ? ready.map((row) => row.obligationKey)
                                  : [],
                              ),
                            )
                          }
                        />
                        Select all eligible vendors in this occurrence (
                        {ready.length})
                      </label>
                      <span aria-live="polite">{chosen.length} selected</span>
                      <FarmstandButton
                        variant="tertiary"
                        disabled={busy || !selected.size}
                        onClick={() => setSelected(new Set())}
                      >
                        Clear selection
                      </FarmstandButton>
                    </div>
                    {ready.length > max && (
                      <Alert
                        severity={chosen.length > max ? 'warning' : 'info'}
                      >
                        Review up to {max} vendors per collection. Deselect
                        vendors to review a smaller group.
                      </Alert>
                    )}
                    {/* Phase G.4: a plain table, without a card; the class keeps the shared phone row layout. */}
                    <div className="markets-list">
                      <FarmstandTable
                        wide
                        selectionColumn
                        label="Vendors ready for collection"
                        headings={[
                          'Select',
                          'Vendor',
                          'Invoice',
                          'Eligibility',
                        ]}
                      >
                        {ready.map((row) => (
                          <tr key={row.obligationKey}>
                            <td>
                              <Checkbox
                                aria-label={`Select ${row.vendor}${row.obligationKey.endsWith(':booth-rentals') || !row.booth ? '' : `, ${row.booth}`}`}
                                disabled={busy || overview.loading}
                                checked={selected.has(row.obligationKey)}
                                onChange={(event) =>
                                  toggle(
                                    row.obligationKey,
                                    event.currentTarget.checked,
                                  )
                                }
                              />
                            </td>
                            <th scope="row">{row.vendor}</th>
                            <td>
                              <InvoiceLink
                                occurrenceId={occurrence.id}
                                invoiceId={row.invoiceId}
                                fallback="Issued on collection"
                              />
                              {/* Phase G.5: the request status of an approval-request invoice. */}
                              {row.expenseApprovals
                                ?.filter(
                                  (request) =>
                                    request.invoiceId === row.invoiceId,
                                )
                                .map((request) => (
                                  <ExpenseApprovalBadge
                                    key={request.invoiceId}
                                    status={request.status}
                                  />
                                ))}
                            </td>
                            <td>
                              {/* Covered and awaiting amounts are shown in the review. */}
                              <EligibilityPill amounts={row} />
                            </td>
                          </tr>
                        ))}
                      </FarmstandTable>
                    </div>
                  </>
                ) : (
                  overview.data && (
                    <EmptyState title="No vendors are ready for collection">
                      <p>
                        Vendors appear here when their saved card covers an
                        amount due for this date. Vendors with only items
                        awaiting their approval are not listed.
                      </p>
                    </EmptyState>
                  )
                ))}
              {requests.length > 0 && (
                <div className="markets-list">
                  {/* Phase G.5: approval-request invoices for this date, collectable or not. */}
                  <FarmstandTable
                    wide
                    label="Expense approval requests"
                    headings={['Vendor', 'Invoice', 'Request']}
                  >
                    {requests.map(({ vendor, request }) => (
                      <tr key={request.invoiceId}>
                        <th scope="row">
                          <span className="booth-invoice-identity">
                            <span>{vendor}</span>
                            {approvalCollectionText(request) && (
                              <span className="markets-muted">
                                {approvalCollectionText(request)}
                              </span>
                            )}
                          </span>
                        </th>
                        <td>
                          <InvoiceLink
                            occurrenceId={occurrence.id}
                            invoiceId={request.invoiceId}
                          />
                        </td>
                        <td>
                          <ExpenseApprovalBadge status={request.status} />
                        </td>
                      </tr>
                    ))}
                  </FarmstandTable>
                </div>
              )}
              <div className="ui-actions ui-modal-actions booth-invoice-actions">
                <FarmstandButton
                  variant="secondary"
                  disabled={confirming}
                  onClick={onClose}
                >
                  Close
                </FarmstandButton>
                {overview.data?.available && ready.length > 0 && (
                  <FarmstandButton
                    loading={reviewing}
                    disabled={!chosen.length || chosen.length > max}
                    onClick={() => void review()}
                  >
                    Review payments
                  </FarmstandButton>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function BatchResults({
  request,
  occurrenceId,
  timezone,
  batchId,
  onBack,
  onClose,
}: {
  request: ReadBatch;
  occurrenceId: string;
  timezone: string;
  batchId: number;
  onBack: () => void;
  onClose: () => void;
}) {
  const read = useCallback(
    async () =>
      (await request({ mode, view: 'RESULTS', batchId }))
        .automaticCollectionBatch?.result,
    [request, batchId],
  );
  const {
    data: fresh,
    error,
    loading,
    refresh,
  } = useRead(`collection-results:${batchId}`, read, true, {
    retainPreviousData: true,
  });
  // A failed refresh keeps the last results on screen; polling carries on.
  const [last, setLast] = useState<PerUnitBatchResult>();
  useEffect(() => {
    if (fresh) setLast(fresh);
  }, [fresh]);
  const data = fresh ?? last;
  const pending = !!data?.rows.some((row) =>
    pendingCollectionStates.includes(row.state),
  );
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(refresh, 6000);
    return () => window.clearTimeout(timer);
  }, [pending, data, error, refresh]);

  const skipped = data?.skipped ?? [];
  // Counted with the same labels as the result pills.
  const tally = new Map<string, number>();
  for (const row of data?.rows ?? []) {
    const { label } = collectionPill(row.state, row.reason);
    tally.set(label, (tally.get(label) ?? 0) + 1);
  }
  const counts = [...tally].map(([label, n]) => `${n} ${label.toLowerCase()}`);
  return (
    <>
      <ReadState
        loading={loading && !data}
        error={data ? undefined : error}
        retry={refresh}
        skeleton="spinner"
      />
      {data && (
        <>
          {data.source === 'SCHEDULED' && (
            <p>
              Started by the market’s schedule
              {data.scheduled
                ? ` for ${date(data.scheduled.scheduledFor, timezone)}`
                : ''}
              . Vendors not included were not charged.
            </p>
          )}
          {pending && (
            <Alert severity="info">
              Payments continue if you close this window. These results refresh
              on their own while payments are processing.
            </Alert>
          )}
          {error && (
            <Alert severity="warning">
              The latest results could not be loaded. Showing the last results;
              retrying shortly.
            </Alert>
          )}
          <p role="status">
            {[
              data.source === 'SCHEDULED'
                ? `${data.rows.length} included · ${skipped.length} not included`
                : `${data.rows.length} selected`,
              ...counts,
            ].join(' · ')}
          </p>
          <FarmstandPanel className="markets-list">
            <FarmstandTable
              wide
              label="Vendor payment results"
              headings={['Vendor', 'Reviewed card amount', 'Invoice', 'Result']}
            >
              {data.rows.map((row) => {
                // Only outcomes that need attention keep a detail line; the pill says the rest.
                const detail = ['SUCCEEDED', ...pendingProcessing].includes(
                  row.state,
                )
                  ? ''
                  : collectionStateText(row.state, row.reason);
                return (
                  <tr key={row.obligationKey}>
                    <th scope="row">
                      <span className="booth-invoice-identity">
                        <span>{row.vendor}</span>
                        {detail && (
                          <span className="markets-muted">{detail}</span>
                        )}
                      </span>
                    </th>
                    <td>{moneyLabel(row.quote.gross, row.quote.currency)}</td>
                    <td>
                      <InvoiceLink
                        occurrenceId={occurrenceId}
                        invoiceId={row.invoiceId}
                      />
                    </td>
                    <td>
                      <CollectionPill state={row.state} reason={row.reason} />
                    </td>
                  </tr>
                );
              })}
              {skipped.map((row) => (
                <tr key={`skipped:${row.obligationKey}`}>
                  <th scope="row">
                    <span className="booth-invoice-identity">
                      <span>{row.vendor}</span>
                      <span className="markets-muted booth-invoice-skip-detail">
                        <EligibilityPill reason={row.reason} />
                        <span>
                          {collectionReason(row.reason, row.reasonMessage)}
                        </span>
                      </span>
                      {coverageText(row) && (
                        <span className="markets-muted">
                          {coverageText(row)}
                        </span>
                      )}
                    </span>
                  </th>
                  <td>None</td>
                  <td>
                    <InvoiceLink
                      occurrenceId={occurrenceId}
                      invoiceId={row.invoiceId}
                    />
                  </td>
                  <td>
                    <CollectionPill state="SKIPPED" />
                  </td>
                </tr>
              ))}
            </FarmstandTable>
          </FarmstandPanel>
          <Totals amounts={data.settledTotals} settled />
        </>
      )}
      <div className="ui-actions ui-modal-actions booth-invoice-actions">
        <FarmstandButton variant="tertiary" onClick={onBack}>
          Back to vendors
        </FarmstandButton>
        {data && (
          <FarmstandButton
            variant="secondary"
            disabled={loading}
            onClick={refresh}
          >
            Refresh results
          </FarmstandButton>
        )}
        <FarmstandButton onClick={onClose}>Done</FarmstandButton>
      </div>
    </>
  );
}
