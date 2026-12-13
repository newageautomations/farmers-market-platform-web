import { useEffect, useRef, useState } from 'react';
import { Alert, Dialog, UtilityIcon } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import type {
  AppError,
  AutomaticCollectionResult,
  BoothInvoice,
  InvoiceReconciliationReview,
  MarketOperationsApi,
  MarketOperationsData,
  OperationsCommand,
  PerUnitCollectionPreview,
  RemovedAfterBilling,
} from '@market/api';
import { useWizardDialogHeight } from '../../WizardProgress';
import { StatusBadge, date } from '../presentation';
import { moneyLabel } from './common';
import { InvoiceHistory } from './InvoiceHistory';
import { InvoiceTable } from './InvoiceTable';
import { ManagerAdditionalCharges } from './AdditionalCharges';
import {
  AutomaticCollectionReview,
  EligibilityPill,
  collectionReason,
  useInvoiceCollection,
} from './AutomaticCollection';
import {
  AdjustAction,
  CancelAction,
  CardChargeRows,
  IssueAction,
  MoneyRows,
  PaymentAction,
  RefundAction,
  ReminderAction,
  VoidAction,
  outstanding,
  refundablePayments,
  unconfirmedCardRefunds,
  type InvoiceResultNotice,
  type InvoiceSubmit,
} from './InvoiceActions';
import { refundUnconfirmedMessage } from './InvoiceHistory';
import {
  ExpenseApprovalBadge,
  ExpenseApprovalRequest,
  ExpenseApprovalStatusPanel,
  approvalBlocksCollection,
  correctionInstruction,
  outsideTerms,
} from './ExpenseApprovalRequest';
import './booth-invoices.css';

type View =
  | 'details'
  | 'collect'
  | 'payment'
  | 'adjust'
  | 'refund'
  | 'resolve'
  | 'cancel'
  | 'issue'
  | 'void'
  | 'reminder'
  | 'request';
type Outcome = {
  ok: boolean;
  title: string;
  message: string;
  /** Set when the server answered but the result is not a success (e.g. a FAILED refund). */
  notice?: InvoiceResultNotice['kind'];
  retry?: () => void;
};

/** Booth invoice modal: balance, line items, history and every manager action.
 * Feature controller only; the server remains the financial authority. */
export function InvoiceDialog({
  invoice: i,
  payments = [],
  collections = [],
  run,
  canManage,
  error,
  occurrence,
  collectionApi,
  onCollection,
  removedAfterBilling = [],
  reconciliationReviews = [],
  onClose,
}: {
  invoice: BoothInvoice;
  payments?: NonNullable<MarketOperationsData['payments']>;
  collections?: NonNullable<MarketOperationsData['invoiceCollections']>;
  run: (c: OperationsCommand) => Promise<unknown>;
  canManage: boolean;
  /** The operations controller's last safe command error. */
  error?: AppError | null;
  /** Market date label, when the caller knows it. */
  occurrence?: string;
  collectionApi?: MarketOperationsApi;
  /**
   * Phase G.4: called when the dialog closes after a saved-card collection was
   * sent, so the caller can refresh. The result is shown inside the dialog;
   * `result` is absent when the outcome could not be confirmed.
   */
  onCollection?: (result?: AutomaticCollectionResult) => void;
  /** Phase G.4: billing read `removedAfterBilling`; only units billed on this invoice are shown. */
  removedAfterBilling?: RemovedAfterBilling[];
  /** Phase G.4: billing read `invoiceReconciliationReviews`. */
  reconciliationReviews?: InvoiceReconciliationReview[];
  onClose: () => void;
}) {
  const [view, setView] = useState<View>('details'),
    [outcome, setOutcome] = useState<Outcome | null>(null),
    [busy, setBusy] = useState(false),
    lock = useRef(false),
    root = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const [reviewed, setReviewed] = useState<PerUnitCollectionPreview>();
  // Phase G.5: where the approval request's Back returns to.
  const [requestFrom, setRequestFrom] = useState<View>('details');
  // A saved-card collection reached the server: refresh the caller once the dialog closes.
  const collected = useRef<{ result?: AutomaticCollectionResult } | undefined>(
    undefined,
  );
  const close = () => {
    const sent = collected.current;
    collected.current = undefined;
    if (sent) onCollection?.(sent.result);
    onClose();
  };
  // The collection review reports its own stages (processing, result) so the height eases too.
  const [collectStage, setCollectStage] = useState('');
  const capture = useWizardDialogHeight(
    root,
    `${view}:${!!outcome}:${collectStage}`,
  );
  const go = (next: View) => {
    capture();
    setOutcome(null);
    setView(next);
  };
  useEffect(() => {
    if (outcome) heading.current?.focus();
  }, [outcome]);
  const {
    status: collection,
    reserved,
    refresh: refreshCollection,
  } = useInvoiceCollection(collectionApi, i, { canManage, collections });
  const submit: InvoiceSubmit = async (
    command,
    success,
    failureTitle,
    check,
  ) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    let result: unknown;
    try {
      result = await run(command);
    } catch {
      result = undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
    capture();
    // No retry for a notice: resending the same request key would only replay
    // it. Back to invoice remounts the form, which mints a fresh key.
    const notice = result ? check?.(result) : undefined;
    setOutcome(
      notice
        ? {
            ok: false,
            notice: notice.kind,
            title: notice.title,
            message: notice.message,
          }
        : result
          ? { ok: true, ...success }
          : {
              ok: false,
              title: failureTitle,
              message: '',
              // The same idempotency key is resent, so a retry can never apply twice.
              retry: () => void submit(command, success, failureTitle, check),
            },
    );
  };
  const due = outstanding(i);
  const status = i.billingStatus ?? i.status;
  // Phase G.4: the vendor paid for items since removed. The amount comes from the server; never recomputed here.
  const overcharged =
    i.billingStatus === 'OVERCHARGED'
      ? Math.max(0, i.overchargedMinor ?? 0)
      : 0;
  const refundable = refundablePayments(i, payments).length > 0;
  const open = i.status === 'OPEN';
  // Units released after this invoice billed them: the vendor paid for items since removed.
  const removed =
    i.status === 'VOID'
      ? []
      : removedAfterBilling.filter((row) =>
          i.lines.some((line) => line.unitIds?.includes(row.unitId)),
        );
  const removedMinor = removed.reduce((n, row) => n + row.amountMinor, 0);
  const reconciliation = reconciliationReviews.find(
    (row) =>
      row.occurrenceId === i.occurrenceId && row.directoryId === i.directoryId,
  )?.reasonMessage;
  const actionProps = { invoice: i, busy, submit, onBack: () => go('details') };
  // Phase G.5: expense approvals for per-unit invoices under Automatic payments.
  const review =
    collection.kind === 'available' || collection.kind === 'blocked'
      ? collection.preview
      : undefined;
  const approval = i.expenseApproval ?? review?.expenseApproval ?? null;
  const awaitingDecision = !!approval && approval.status !== 'ACCEPTED';
  const collectBlocked = approvalBlocksCollection(approval);
  const outside = outsideTerms(i, review);
  const perUnitAutomatic = !!review && i.scope === 'OCCURRENCE_UNITS';
  const approvalActive =
    !!approval && ['PENDING', 'ACCEPTED'].includes(approval.status);
  const canRequest =
    canManage &&
    !!collectionApi &&
    perUnitAutomatic &&
    !reserved &&
    outside.approvableMinor > 0 &&
    (i.status === 'DRAFT' || (open && i.paidMinor === 0 && !approvalActive));
  // A declined, withdrawn or changed request is itself the evidence for asking again; the server preview decides.
  const canRequestAgain =
    canManage &&
    !!collectionApi &&
    !!approval &&
    !approvalActive &&
    open &&
    i.scope === 'OCCURRENCE_UNITS' &&
    i.paidMinor === 0 &&
    !reserved;
  const showOutside =
    perUnitAutomatic &&
    (i.status === 'DRAFT' || open) &&
    !approvalActive &&
    (outside.approvableMinor > 0 || outside.correctionMinor > 0);
  const canCollect = collection.kind === 'available' && !collectBlocked;
  const requestApproval = (from: View) => {
    setRequestFrom(from);
    go('request');
  };
  return (
    <Dialog
      open
      size="wide"
      className="booth-invoice-dialog"
      title={`Invoice ${i.id} · ${i.recipientSnapshot.businessName}`}
      busy={busy}
      onClose={close}
    >
      <div ref={root} className="booth-invoice-body">
        {outcome ? (
          <div
            className={`booth-invoice-outcome ${
              outcome.ok
                ? 'is-success'
                : outcome.notice === 'pending'
                  ? 'is-pending'
                  : 'is-failure'
            }`}
          >
            <div
              role={outcome.ok || outcome.notice === 'pending' ? 'status' : 'alert'}
            >
              <span
                className="reward-published-check booth-invoice-outcome-mark"
                aria-hidden="true"
              >
                <UtilityIcon
                  name={
                    outcome.ok
                      ? 'check'
                      : outcome.notice === 'pending'
                        ? 'clock'
                        : 'close'
                  }
                />
              </span>
              <h3 ref={heading} tabIndex={-1}>
                {outcome.title}
              </h3>
              <p>
                {outcome.ok || outcome.notice
                  ? outcome.message
                  : (error?.message ??
                    'The result could not be confirmed. Try again to check the original request. It will not be applied twice.')}
              </p>
            </div>
            <div className="ui-actions booth-invoice-outcome-actions">
              {outcome.ok || outcome.notice ? (
                <>
                  <FarmstandButton variant="secondary" onClick={close}>
                    Close
                  </FarmstandButton>
                  <FarmstandButton onClick={() => go('details')}>
                    Back to invoice
                  </FarmstandButton>
                </>
              ) : (
                <>
                  <FarmstandButton
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      capture();
                      setOutcome(null);
                    }}
                  >
                    Edit details
                  </FarmstandButton>
                  <FarmstandButton loading={busy} onClick={outcome.retry}>
                    Try again
                  </FarmstandButton>
                </>
              )}
            </div>
          </div>
        ) : null}
        {/* Hidden, not unmounted, behind a result so Edit details keeps the draft. */}
        <div hidden={!!outcome} className="booth-invoice-stage" key={view}>
          {view === 'details' && (
            <>
              <div className="booth-invoice-meta">
                <StatusBadge>{status}</StatusBadge>
                {approval && <ExpenseApprovalBadge status={approval.status} />}
                <span>{i.dueAt ? `Due ${date(i.dueAt)}` : 'No due date'}</span>
                {occurrence && <span>Market date {occurrence}</span>}
                {i.recipientSnapshot.email && (
                  <a href={`mailto:${i.recipientSnapshot.email}`}>
                    {i.recipientSnapshot.email}
                  </a>
                )}
              </div>
              <dl
                className="booth-invoice-balance"
                aria-label="Invoice balance"
              >
                <div>
                  <dt>Invoice total</dt>
                  <dd key={i.totalMinor}>
                    {moneyLabel(i.totalMinor, i.currency)}
                  </dd>
                </div>
                <div data-tone="paid">
                  <dt>Paid</dt>
                  <dd key={i.paidMinor}>
                    {moneyLabel(i.paidMinor, i.currency)}
                  </dd>
                </div>
                <div data-tone={due > 0 ? 'owed' : 'settled'}>
                  <dt>Outstanding</dt>
                  <dd key={due}>{moneyLabel(Math.max(0, due), i.currency)}</dd>
                </div>
              </dl>
              {i.agreementId != null && (
                <p className="booth-invoice-agreement">
                  Billed from the vendor&apos;s accepted booth fee agreement.
                  Its booth and rental charges use the agreed prices.
                </p>
              )}
              {reserved && (
                <Alert severity="info">
                  A payment or refund on this invoice is still being processed
                  or could not be confirmed. Changes and new payments are
                  unavailable until it is settled.
                </Alert>
              )}
              {reconciliation && (
                <Alert severity="warning">{reconciliation}</Alert>
              )}
              {unconfirmedCardRefunds(i).map((r) => (
                <Alert key={`refund-review-${r.id}`} severity="warning">
                  {refundUnconfirmedMessage(
                    moneyLabel(r.amountMinor, i.currency),
                  )}
                </Alert>
              ))}
              {collection.kind === 'blocked' &&
                collection.reason &&
                !awaitingDecision &&
                !(
                  reconciliation &&
                  collection.reason === 'INVOICE_RECONCILIATION_REQUIRED'
                ) && (
                  <Alert severity="info" className="booth-invoice-eligibility">
                    <EligibilityPill reason={collection.reason} />{' '}
                    {collectionReason(
                      collection.reason,
                      collection.reasonMessage,
                    )}
                  </Alert>
                )}
              {collection.kind === 'blocked' &&
                !collection.reason &&
                !awaitingDecision && (
                <Alert severity="info" className="booth-invoice-eligibility">
                  Saved-card payment isn't available for this invoice right now.{' '}
                  <FarmstandButton
                    variant="tertiary"
                    size="compact"
                    onClick={refreshCollection}
                  >
                    Check again
                  </FarmstandButton>
                </Alert>
              )}
              {collection.kind === 'error' && (
                <Alert severity="warning" role="alert">
                  Saved-card payment could not be checked. {collection.message}{' '}
                  <FarmstandButton
                    variant="tertiary"
                    size="compact"
                    onClick={refreshCollection}
                  >
                    Check again
                  </FarmstandButton>
                </Alert>
              )}
              {approval && (
                <ExpenseApprovalStatusPanel
                  key={approval.id}
                  approval={approval}
                  api={collectionApi}
                  canManage={canManage}
                  onRequestAgain={
                    canRequestAgain
                      ? () => requestApproval('details')
                      : undefined
                  }
                  // A withdrawal re-reads the invoice now, so Cancel invoice reflects it.
                  onChanged={() => {
                    onCollection?.();
                    refreshCollection();
                  }}
                />
              )}
              {showOutside && (
                <section
                  className="booth-invoice-section"
                  aria-labelledby={`invoice-${i.id}-outside`}
                >
                  <h3 id={`invoice-${i.id}-outside`}>
                    Outside the vendor’s terms
                  </h3>
                  <MoneyRows
                    label="Items outside the vendor’s terms"
                    // Phase G.5.1: uncollectable until approved, so it reads like the Outstanding balance card.
                    tone={outside.approvableMinor > 0 ? 'owed' : undefined}
                    rows={[
                      outside.approvableMinor > 0 && [
                        'Awaiting approval',
                        moneyLabel(outside.approvableMinor, outside.currency),
                      ],
                      outside.correctionMinor > 0 && [
                        'Needs correction',
                        moneyLabel(outside.correctionMinor, outside.currency),
                      ],
                    ]}
                  />
                  {outside.approvableMinor > 0 && (
                    <p>
                      The vendor’s saved card can’t be charged for items
                      awaiting approval until the vendor owner approves them.
                      {canRequest &&
                        !approval &&
                        ' Request approval to send them an itemized request; their card is charged when they accept.'}
                    </p>
                  )}
                  {outside.correctionMinor > 0 && <p>{correctionInstruction}</p>}
                  {canRequest && !approval && (
                    <div className="ui-actions">
                      <FarmstandButton
                        variant="primary"
                        onClick={() => requestApproval('details')}
                      >
                        Request approval
                      </FarmstandButton>
                    </div>
                  )}
                </section>
              )}
              {i.status === 'CANCEL_PENDING' && (
                <Alert severity="info">
                  Cancellation is pending. Return each original payment with
                  Refund payment; the invoice closes once every refund
                  reconciles.
                </Alert>
              )}
              <section
                className="booth-invoice-section"
                aria-labelledby={`invoice-${i.id}-lines`}
              >
                <h3 id={`invoice-${i.id}-lines`}>Charges</h3>
                <div className="booth-invoice-lines">
                  <InvoiceTable>
                    <caption className="sr-only">Invoice line items</caption>
                    <thead>
                      <tr>
                        <th scope="col">Description</th>
                        <th scope="col">Quantity</th>
                        <th scope="col">Unit price</th>
                        <th scope="col">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {i.lines.map((line, index) => (
                        <tr key={index}>
                          <td>{line.description}</td>
                          <td>{line.quantity}</td>
                          <td>{moneyLabel(line.unitMinor, line.currency)}</td>
                          <td>{moneyLabel(line.lineMinor, line.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </InvoiceTable>
                </div>
                <MoneyRows
                  label="Invoice totals"
                  rows={[
                    [
                      'Original charges',
                      moneyLabel(
                        i.originalTotalMinor ??
                          i.lines.reduce((n, l) => n + l.lineMinor, 0),
                        i.currency,
                      ),
                    ],
                    !!i.adjustments?.length && [
                      'Adjustments',
                      (() => {
                        const net = i.adjustments!.reduce(
                          (n, a) => n + a.amountMinor,
                          0,
                        );
                        return `${net < 0 ? '−' : '+'}${moneyLabel(Math.abs(net), i.currency)}`;
                      })(),
                      'muted',
                    ],
                    ['Invoice total', moneyLabel(i.totalMinor, i.currency)],
                    [
                      'Paid',
                      `−${moneyLabel(i.paidMinor, i.currency)}`,
                      'muted',
                    ],
                    removedMinor > 0 && [
                      'Paid for items since removed',
                      moneyLabel(removedMinor, i.currency),
                      'muted',
                    ],
                    overcharged > 0 && [
                      'Overcharged',
                      moneyLabel(overcharged, i.currency),
                    ],
                    [
                      'Outstanding',
                      moneyLabel(Math.max(0, due), i.currency),
                      'total',
                    ],
                  ]}
                />
                <CardChargeRows collections={collections} />
                {removedMinor > 0 && (
                  <p>
                    {removed.map((row) => row.description).join(', ')}{' '}
                    {removed.length === 1 ? 'was' : 'were'} removed after this
                    invoice was billed. Use Refund payment or Adjust to settle
                    the difference.
                  </p>
                )}
                {removedMinor === 0 && overcharged > 0 && (
                  <p>
                    The vendor paid for items since removed from this invoice.
                    Use Refund payment or Adjust to settle the difference.
                  </p>
                )}
              </section>
              <InvoiceHistory
                invoice={i}
                payments={payments}
                collections={collections}
              />
              {collectionApi &&
                canManage &&
                i.agreementId &&
                i.assignmentId != null && (
                  <ManagerAdditionalCharges
                    api={collectionApi}
                    assignmentId={i.assignmentId}
                    occurrenceId={i.occurrenceId}
                    onChanged={refreshCollection}
                    invoiceApprovalOnly
                  />
                )}
              {canManage && (
                <div className="ui-actions ui-modal-actions booth-invoice-actions">
                  {i.status === 'DRAFT' && (
                    <FarmstandButton onClick={() => go('issue')}>
                      Issue invoice
                    </FarmstandButton>
                  )}
                  {['OPEN', 'PAID'].includes(i.status) && !reserved && (
                    <FarmstandButton
                      variant="destructive-outline"
                      onClick={() => go('cancel')}
                    >
                      Cancel invoice
                    </FarmstandButton>
                  )}
                  {open && !reserved && i.paidMinor === 0 && (
                    <FarmstandButton
                      variant="destructive-outline"
                      onClick={() => go('void')}
                    >
                      Void and replace
                    </FarmstandButton>
                  )}
                  <span className="booth-invoice-actions-spacer" />
                  {['OPEN', 'PAID'].includes(i.status) && !reserved && (
                    <FarmstandButton
                      variant="secondary"
                      onClick={() => go('adjust')}
                    >
                      Adjust
                    </FarmstandButton>
                  )}
                  {['OPEN', 'PAID', 'CANCEL_PENDING'].includes(i.status) &&
                    refundable &&
                    !reserved && (
                      <FarmstandButton
                        variant="secondary"
                        onClick={() => go('refund')}
                      >
                        Refund payment
                      </FarmstandButton>
                    )}
                  {/* Phase G.4: refund the removed items and lower the invoice by the same amount. */}
                  {overcharged > 0 && refundable && !reserved && (
                    <FarmstandButton onClick={() => go('resolve')}>
                      Refund removed items
                    </FarmstandButton>
                  )}
                  {open && !reserved && !!i.dueAt && due > 0 && (
                    <FarmstandButton
                      variant="secondary"
                      onClick={() => go('reminder')}
                    >
                      Review reminder
                    </FarmstandButton>
                  )}
                  {open && !reserved && (
                    <FarmstandButton
                      variant={
                        canCollect ||
                        (collection.kind === 'loading' && !awaitingDecision)
                          ? 'secondary'
                          : 'primary'
                      }
                      onClick={() => go('payment')}
                    >
                      Record payment
                    </FarmstandButton>
                  )}
                  {collection.kind === 'loading' && !awaitingDecision && (
                    <FarmstandButton loading disabled>
                      Checking saved card
                    </FarmstandButton>
                  )}
                  {collection.kind === 'available' && !collectBlocked && (
                    <FarmstandButton
                      onClick={() => {
                        setReviewed(collection.preview);
                        go('collect');
                      }}
                    >
                      Collect payment
                    </FarmstandButton>
                  )}
                </div>
              )}
            </>
          )}
          {view === 'payment' && <PaymentAction {...actionProps} />}
          {view === 'collect' && reviewed && collectionApi && (
            <AutomaticCollectionReview
              api={collectionApi}
              target={{ invoiceId: i.id }}
              preview={reviewed}
              onBusy={setBusy}
              onStep={(stage) => {
                capture();
                setCollectStage(stage);
              }}
              onBack={() => {
                refreshCollection();
                go('details');
              }}
              onResult={(result) => {
                collected.current = { result };
              }}
              onUncertain={() => {
                collected.current = {};
              }}
              onDone={close}
              onRequestApproval={
                canRequest || canRequestAgain
                  ? () => requestApproval('collect')
                  : undefined
              }
            />
          )}
          {view === 'request' && collectionApi && (
            <ExpenseApprovalRequest
              api={collectionApi}
              invoiceId={i.id}
              reissue={i.status === 'OPEN'}
              mixed={i.status === 'DRAFT' && outside.coveredMinor > 0}
              continuedAvailable={
                outside.continuedAvailable ||
                // No coverage evidence on an open invoice: let the server preview decide.
                (i.status === 'OPEN' && !i.lines.some((line) => line.coverage))
              }
              customExpenses={outside.customExpenses}
              correctionMinor={outside.correctionMinor}
              currency={outside.currency}
              onBusy={setBusy}
              onStep={(stage) => {
                capture();
                setCollectStage(stage);
              }}
              onBack={() => go(requestFrom)}
              // The draft and invoices changed: the caller refreshes once the dialog closes.
              onSent={() => {
                collected.current = {};
              }}
              onDone={close}
            />
          )}
          {view === 'adjust' && <AdjustAction {...actionProps} />}
          {view === 'cancel' && <CancelAction {...actionProps} />}
          {view === 'issue' && <IssueAction {...actionProps} />}
          {view === 'void' && <VoidAction {...actionProps} />}
          {view === 'reminder' && (
            <ReminderAction
              invoice={i}
              run={run}
              onBack={() => go('details')}
            />
          )}
          {view === 'refund' && (
            <RefundAction
              {...actionProps}
              payments={payments}
              run={run}
              onStep={capture}
            />
          )}
          {view === 'resolve' && (
            <RefundAction
              {...actionProps}
              payments={payments}
              run={run}
              onStep={capture}
              overchargedMinor={overcharged}
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}
