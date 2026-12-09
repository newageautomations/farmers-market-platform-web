import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Checkbox, Dialog, EmptyState, Field } from '@market/ui';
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
  type AutomaticBatchPreview,
  type AutomaticBatchRead,
  type AutomaticBatchTotals,
  type AutomaticBatchVendor,
  type MarketOccurrence,
  type MarketOperationsApi,
} from '@market/api';
import { ReadState, useRead } from '../../vendor/common';
import { marketDate, marketTime } from '../../vendor/markets-data';
import { date } from '../presentation';
import { collectionReason } from './AutomaticCollection';
import { ManagerAdditionalCharges } from './AdditionalCharges';
import { moneyLabel } from './common';
import { MoneyRows } from './InvoiceActions';
import { membershipPaymentSetupLabels } from './MembershipBoothFees';
import './booth-invoices.css';

const mode = 'AUTOMATIC_COLLECTION_BATCH';
const staleCode = 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED';
const states = {
  QUEUED: ['Not yet processed', 'neutral'],
  REQUESTED: ['Not yet processed', 'neutral'],
  SUCCEEDED: ['Collected', 'success'],
  FAILED: ['Payment failed', 'danger'],
  AUTHENTICATION_REQUIRED: ['Authentication required', 'warning'],
  PROCESSING: ['Payment processing', 'info'],
  RECONCILIATION_REQUIRED: ['Awaiting reconciliation', 'warning'],
  ELIGIBILITY_CHANGED: ['Eligibility changed', 'warning'],
  SKIPPED: ['Not included', 'neutral'],
} as const;
type ResultState = keyof typeof states;
type ReadBatch = (
  input: AutomaticBatchRead,
) => ReturnType<MarketOperationsApi['read']>;

function PaymentStatus({ state }: { state: ResultState }) {
  const [label, tone] = states[state];
  return <Badge tone={tone}>{label}</Badge>;
}

function InvoiceLink({
  occurrenceId,
  invoiceId,
}: {
  occurrenceId: string;
  invoiceId?: number | null;
}) {
  return invoiceId ? (
    <FarmstandLink
      variant="tertiary"
      href={`/market/finances/invoices?occurrence=${occurrenceId}&invoice=${invoiceId}`}
    >
      Invoice {invoiceId}
    </FarmstandLink>
  ) : (
    'None'
  );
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

function VendorStatus({ row }: { row: AutomaticBatchVendor }) {
  if (row.eligible) return <Badge tone="success">Ready to collect</Badge>;
  if (row.reason === 'AUTOMATIC_ALREADY_COLLECTED')
    return <Badge tone="success">Previously collected</Badge>;
  if (row.reason === 'AUTOMATIC_INVOICE_PAID')
    return <Badge tone="success">Already paid</Badge>;
  if (row.reason === 'NO_MARKET_FEES_DUE') return <Badge>No payment due</Badge>;
  if (
    row.state &&
    (row.state !== 'FAILED' || row.reason === 'AUTOMATIC_CARD_DECLINED')
  ) {
    return (
      <div className="booth-invoice-identity">
        <PaymentStatus state={row.state} />
        {row.state === 'FAILED' && <span>{collectionReason(row.reason)}</span>}
      </div>
    );
  }
  return collectionReason(row.reason) || 'Unavailable';
}

export function OccurrencePaymentCollection({
  api,
  occurrence,
}: {
  api: MarketOperationsApi;
  occurrence: MarketOccurrence;
}) {
  const [open, setOpen] = useState(false);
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
  const { data } = useRead(`collection-availability:${occurrence.id}`, check);
  if (!data?.available && !data?.hasBatches) return null;
  return (
    <>
      <FarmstandButton variant="secondary" onClick={() => setOpen(true)}>
        <FarmstandIcon name="receipt-text" />
        {data.available ? 'Collect payments' : 'View collection results'}
      </FarmstandButton>
      {open && (
        <CollectionDialog
          api={api}
          request={request}
          occurrence={occurrence}
          canCollect={!!data.available}
          onClose={() => setOpen(false)}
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
  const [preview, setPreview] = useState<AutomaticBatchPreview>();
  const [batchId, setBatchId] = useState<number>();
  const [chargeMembership, setChargeMembership] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const lock = useRef(false);
  const read = useCallback(
    async () =>
      (await request({ mode, view: 'OVERVIEW' })).automaticCollectionBatch,
    [request],
  );
  const overview = useRead(
    `collection-overview:${occurrence.id}`,
    read,
    !batchId,
  );
  const rows = overview.data?.rows ?? [];
  const ready = rows.filter((row) => row.eligible);
  const chosen = ready.filter((row) => selected.has(row.obligationKey));
  const max = overview.data?.maxBatchSize ?? 0;
  const occurrenceLabel = `${marketDate(occurrence, true)} · ${marketTime(occurrence)} · Occurrence ${occurrence.id}`;

  function toggle(key: string, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function submit(review?: AutomaticBatchPreview) {
    if (lock.current || (!review && (!chosen.length || chosen.length > max)))
      return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      if (review) {
        const response = (await api.command({
          action: 'CONFIRM_AUTOMATIC_COLLECTION_BATCH',
          data: {
            occurrenceId: Number(occurrence.id),
            obligationKeys: review.rows.map((row) => row.obligationKey),
            previewKey: review.previewKey,
            confirm: true,
          },
        })) as { batchId: number };
        setBatchId(response.batchId);
        setPreview(undefined);
        setSelected(new Set());
      } else {
        const data = await request({
          mode,
          view: 'PREVIEW',
          obligationKeys: chosen.map((row) => row.obligationKey),
        });
        const next = data.automaticCollectionBatch?.preview;
        if (next) setPreview(next);
        else setError('Payment review is currently unavailable.');
      }
    } catch (failure) {
      const issue = safeError(failure);
      if (issue.code === staleCode) {
        setPreview(undefined);
        overview.refresh();
        setError(
          'A selected vendor’s balance or eligibility changed. Check the updated selection and review the amounts again.',
        );
      } else setError(issue.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      size="wide"
      busy={busy}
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
      <div className="booth-invoice-stage">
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
              setBatchId(undefined);
              overview.refresh();
            }}
            onClose={onClose}
          />
        ) : preview ? (
          <>
            <p>
              Confirm {preview.rows.length} saved-card{' '}
              {preview.rows.length === 1 ? 'payment' : 'payments'} for this
              occurrence.
            </p>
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
                  ({ vendor, paidMinor, quote, obligationKey }) => (
                    <tr key={obligationKey}>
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
                  setPreview(undefined);
                  setError(undefined);
                }}
              >
                Back
              </FarmstandButton>
              <FarmstandButton
                loading={busy}
                onClick={() => void submit(preview)}
              >
                Collect payments ({preview.rows.length})
              </FarmstandButton>
            </div>
          </>
        ) : (
          <>
            <ReadState
              loading={overview.loading}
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
                    if (event.currentTarget.value)
                      setBatchId(Number(event.currentTarget.value));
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
              (rows.length ? (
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
                              chosen.length > 0 && chosen.length < ready.length;
                        }}
                        disabled={busy || !ready.length}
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
                    <Alert severity={chosen.length > max ? 'warning' : 'info'}>
                      Review up to {max} vendors per collection. Deselect
                      vendors to review a smaller group.
                    </Alert>
                  )}
                  <FarmstandPanel className="markets-list">
                    <FarmstandTable
                      wide
                      selectionColumn
                      label="Vendor collection eligibility"
                      headings={[
                        'Select',
                        'Vendor',
                        'Expense',
                        'Invoice',
                        'Eligible balance',
                        'Authorization',
                        'Eligibility',
                      ]}
                    >
                      {rows.map((row) => (
                        <tr key={row.obligationKey}>
                          <td>
                            <Checkbox
                              aria-label={`Select ${row.vendor}${row.obligationKey.endsWith(':booth-rentals') || !row.booth ? '' : `, ${row.booth}`}`}
                              disabled={busy || !row.eligible}
                              checked={
                                row.eligible && selected.has(row.obligationKey)
                              }
                              onChange={(event) =>
                                toggle(
                                  row.obligationKey,
                                  event.currentTarget.checked,
                                )
                              }
                            />
                          </td>
                          <th scope="row">
                            <span className="booth-invoice-identity">
                              {row.vendor}
                              <span className="markets-muted">
                                {row.booth || 'No booth assigned'}
                              </span>
                              {row.membershipId &&
                                row.obligationKey.endsWith(
                                  ':booth-rentals',
                                ) && (
                                  <FarmstandButton
                                    variant="tertiary"
                                    disabled={busy}
                                    onClick={() =>
                                      setChargeMembership(row.membershipId)
                                    }
                                  >
                                    Additional charges
                                  </FarmstandButton>
                                )}
                            </span>
                          </th>
                          <td>
                            {row.lines.length
                              ? row.lines.map((line, index) => (
                                  <div
                                    key={`${line.sourceType}:${line.sourceId}:${index}`}
                                  >
                                    {line.sourceType === 'BOOTH'
                                      ? 'Booth'
                                      : `${line.quantity} × ${line.description}`}{' '}
                                    {moneyLabel(line.lineMinor, line.currency)}
                                  </div>
                                ))
                              : 'Unavailable'}
                          </td>
                          <td>
                            <InvoiceLink
                              occurrenceId={occurrence.id}
                              invoiceId={row.invoiceId}
                            />
                          </td>
                          <td>
                            {row.eligibleMinor != null && row.currency ? (
                              moneyLabel(row.eligibleMinor, row.currency)
                            ) : (
                              <span className="booth-invoice-identity">
                                None eligible
                                {row.outstandingMinor != null &&
                                  row.currency && (
                                    <span className="markets-muted">
                                      {moneyLabel(
                                        row.outstandingMinor,
                                        row.currency,
                                      )}{' '}
                                      outstanding
                                    </span>
                                  )}
                              </span>
                            )}
                          </td>
                          <td>
                            {row.authorization
                              ? membershipPaymentSetupLabels[row.authorization]
                              : 'Unavailable'}
                          </td>
                          <td>
                            <VendorStatus row={row} />
                          </td>
                        </tr>
                      ))}
                    </FarmstandTable>
                  </FarmstandPanel>
                  <ManagerAdditionalCharges
                    key={chargeMembership ?? 'occurrence'}
                    api={api}
                    membershipId={chargeMembership}
                    occurrenceId={Number(occurrence.id)}
                    canManage={canCollect}
                    onChanged={overview.refresh}
                  />
                </>
              ) : (
                <EmptyState title="No participating vendors" />
              ))}
            <div className="ui-actions ui-modal-actions booth-invoice-actions">
              <FarmstandButton
                variant="secondary"
                disabled={busy}
                onClick={onClose}
              >
                Close
              </FarmstandButton>
              {overview.data?.available && (
                <FarmstandButton
                  loading={busy}
                  disabled={!chosen.length || chosen.length > max}
                  onClick={() => void submit()}
                >
                  Review payments
                </FarmstandButton>
              )}
            </div>
          </>
        )}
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
  const { data, error, loading, refresh } = useRead(
    `collection-results:${batchId}`,
    read,
    true,
    { retainPreviousData: true },
  );
  useEffect(() => {
    if (
      !data?.rows.some((row) =>
        [
          'QUEUED',
          'REQUESTED',
          'PROCESSING',
          'RECONCILIATION_REQUIRED',
        ].includes(row.state),
      )
    )
      return;
    const timer = window.setTimeout(refresh, 6000);
    return () => window.clearTimeout(timer);
  }, [data, refresh]);

  const count = (...values: ResultState[]) =>
    data?.rows.filter((row) => values.includes(row.state)).length ?? 0;
  const skipped = data?.skipped ?? [];
  return (
    <>
      <ReadState
        loading={loading && !data}
        error={error}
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
          <p role="status">
            {data.source === 'SCHEDULED'
              ? `${data.rows.length} included · ${skipped.length} not included · `
              : `${data.rows.length} selected · `}
            {count('QUEUED', 'REQUESTED')} not yet processed ·{' '}
            {count('SUCCEEDED')} collected
            {' · '}
            {count('FAILED')} failed · {count('AUTHENTICATION_REQUIRED')}{' '}
            authentication required
            {' · '}
            {count('PROCESSING')} processing ·{' '}
            {count('RECONCILIATION_REQUIRED')} awaiting reconciliation
            {' · '}
            {count('ELIGIBILITY_CHANGED')} eligibility changed
          </p>
          <FarmstandPanel className="markets-list">
            <FarmstandTable
              wide
              label="Vendor payment results"
              headings={['Vendor', 'Reviewed card amount', 'Invoice', 'Result']}
            >
              {data.rows.map((row) => (
                <tr key={row.obligationKey}>
                  <th scope="row">{row.vendor}</th>
                  <td>{moneyLabel(row.quote.gross, row.quote.currency)}</td>
                  <td>
                    <InvoiceLink
                      occurrenceId={occurrenceId}
                      invoiceId={row.invoiceId}
                    />
                  </td>
                  <td>
                    <div className="booth-invoice-identity">
                      <PaymentStatus state={row.state} />
                      {row.reason &&
                        ['ELIGIBILITY_CHANGED', 'FAILED'].includes(
                          row.state,
                        ) && <span>{collectionReason(row.reason)}</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {skipped.map((row) => (
                <tr key={`skipped:${row.obligationKey}`}>
                  <th scope="row">{row.vendor}</th>
                  <td>None</td>
                  <td>
                    <InvoiceLink
                      occurrenceId={occurrenceId}
                      invoiceId={row.invoiceId}
                    />
                  </td>
                  <td>
                    <div className="booth-invoice-identity">
                      <PaymentStatus state="SKIPPED" />
                      <span>{collectionReason(row.reason)}</span>
                    </div>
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
