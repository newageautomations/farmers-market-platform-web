import { useId, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  CheckboxOption,
  Field,
  FinancialTermsChanges,
  FinancialTermsSummary,
  Radio,
  Textarea,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import {
  safeError,
  type AutomaticCollectionState,
  type BoothInvoice,
  type ExpenseApproval,
  type ExpenseApprovalKind,
  type ExpenseApprovalPreview,
  type ExpenseApprovalStatus,
  type ExpenseApprovalSummary,
  type ExpenseCorrectionReason,
  type InvoiceLineCoverage,
  type MarketOperationsApi,
  type OperationsCommand,
  type PerUnitCollectionPreview,
} from '@market/api';
import type { StatusTone } from '@market/ui/presentation';
import { date } from '../presentation';
import { moneyLabel } from './common';
import { MoneyRows } from './InvoiceActions';
import {
  CollectionOutcomeView,
  CollectionPill,
  collectionOutcome,
  collectionPill,
  collectionStateText,
} from './AutomaticCollection';
import {
  ExpenseApprovalItems,
  expenseApprovalStatusLabels,
} from './ExpenseApprovalItems';
import './booth-invoices.css';
import './payment-arrangement.css';

/*
 * Phase G.5: the manager side of per-unit expense approvals. The request is a
 * stage inside the host dialog (the invoice dialog or the collection review),
 * like AutomaticCollectionReview, so no dialog is stacked on a dialog. The
 * legacy ChargeRequestDialog (AdditionalCharges.tsx) cannot be reused: it
 * chooses an expense and amount, which per-unit requests never send (the
 * server derives the expenses), and its consent copy says approval collects
 * nothing. The itemized table is the shared ExpenseApprovalItems.
 */

type ExpenseAction =
  | 'PREVIEW_EXPENSE_APPROVAL'
  | 'REQUEST_EXPENSE_APPROVAL'
  | 'WITHDRAW_EXPENSE_APPROVAL'
  | 'ADD_CUSTOM_EXPENSE'
  | 'REMOVE_CUSTOM_EXPENSE';
/** Phase G.5 command names (members of `OperationsAction`). */
export const expenseAction = (action: ExpenseAction): OperationsCommand['action'] =>
  action;
export function expenseCommand<T>(
  api: Pick<MarketOperationsApi, 'command'>,
  action: ExpenseAction,
  data: Record<string, unknown>,
) {
  return api.command({ action: expenseAction(action), data }) as Promise<T>;
}

/** Errors that do not prove the server rejected the command before applying it. */
const uncertainKinds: readonly string[] = [
  'network',
  'unavailable',
  'unknown',
  'graphql',
];
export function uncertainFailure(failure: unknown) {
  const issue = safeError(failure);
  return !issue.code && uncertainKinds.includes(issue.kind);
}

const approvableCoverages: readonly InvoiceLineCoverage[] = [
  'TYPE_NOT_COVERED',
  'ABOVE_MAXIMUM',
  'CUSTOM_EXPENSE',
];
const correctionCoverages: readonly InvoiceLineCoverage[] = [
  'TYPE_UNKNOWN',
  'PRICE_UNKNOWN',
  'CURRENCY_MISMATCH',
];
export function approvableLine(line: { coverage?: InvoiceLineCoverage }) {
  return !!line.coverage && approvableCoverages.includes(line.coverage);
}
export function correctionLine(line: { coverage?: InvoiceLineCoverage }) {
  return !!line.coverage && correctionCoverages.includes(line.coverage);
}

export const correctionLabels: Record<ExpenseCorrectionReason, string> = {
  TYPE_UNKNOWN: 'No booth type',
  PRICE_UNKNOWN: 'No price',
  CURRENCY_MISMATCH: 'Different currency',
};
export const correctionInstruction =
  'Items that need correction stay on the draft and can’t be sent for approval. Edit the booth to select its booth type, or set the booth or rental price in the market’s currency, then review again.';

/**
 * The uncovered part of a per-unit invoice: what can be sent for approval and
 * what needs correction. Server amounts win; line coverage is the fallback.
 * Lines without a coverage value count for neither, so nothing is requestable
 * without positive evidence.
 */
export function outsideTerms(
  invoice: Pick<BoothInvoice, 'lines' | 'currency'>,
  preview?: PerUnitCollectionPreview,
) {
  const lines = preview?.uncoveredLines ?? invoice.lines;
  const sum = (rows: Array<{ lineMinor: number }>) =>
    rows.reduce((n, row) => n + row.lineMinor, 0);
  const covered =
    preview?.coveredMinor ??
    sum(invoice.lines.filter((line) => line.coverage === 'WITHIN_TERMS'));
  return {
    approvableMinor: preview?.approvableMinor ?? sum(lines.filter(approvableLine)),
    correctionMinor:
      preview?.correctionMinor ?? sum(lines.filter(correctionLine)),
    coveredMinor: covered,
    /**
     * Continued approval updates per-booth terms. Custom expenses are one-time
     * only (Phase G.5.1), so a request holding one is for this date only.
     */
    continuedAvailable:
      !lines.some((line) => line.coverage === 'CUSTOM_EXPENSE') &&
      lines.some(
        (line) =>
          line.coverage === 'TYPE_NOT_COVERED' ||
          line.coverage === 'ABOVE_MAXIMUM',
      ),
    customExpenses: lines.some((line) => line.coverage === 'CUSTOM_EXPENSE'),
    currency: preview?.currency ?? invoice.currency,
  };
}

const statusTones: Record<ExpenseApprovalStatus, StatusTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'danger',
  WITHDRAWN: 'neutral',
  INVALIDATED: 'warning',
};
export function ExpenseApprovalBadge({
  status,
}: {
  status: ExpenseApprovalStatus;
}) {
  return (
    <Badge tone={statusTones[status]} className="booth-invoice-pill">
      {expenseApprovalStatusLabels[status]}
    </Badge>
  );
}

/**
 * The request status in invoice lists. A declined request also shows when and
 * by whom, so the manager knows the vendor saw it.
 */
export function ExpenseApprovalListStatus({
  approval,
  timezone,
}: {
  approval: Pick<ExpenseApprovalSummary, 'status' | 'decidedAt' | 'decidedBy'>;
  timezone?: string;
}) {
  return (
    <>
      <ExpenseApprovalBadge status={approval.status} />
      {approval.status === 'DECLINED' && approval.decidedAt && (
        <span className="markets-muted">
          {date(approval.decidedAt, timezone)}
          {approval.decidedBy ? ` · ${approval.decidedBy}` : ''}
        </span>
      )}
    </>
  );
}

const invalidatedLabels: Record<string, string> = {
  INVOICE_CHANGED: 'the invoice was changed',
  UNIT_RELEASED: 'a booth or rental on it was released',
  INVOICE_CANCELED: 'the invoice was canceled',
  INVOICE_PAID: 'the invoice was paid',
};
/** A request's status, and its payment outcome and settlement when the read supplies them (batch rows don't). */
type ApprovalState = Pick<ExpenseApprovalSummary, 'status'> &
  Partial<Pick<ExpenseApprovalSummary, 'payment' | 'settlement'>>;

/** Phase H (O1): the current payment status of an accepted request, from its invoice's settlement. */
export type ApprovalSettlementStatus =
  | { kind: 'paid' }
  | { kind: 'payment'; state: AutomaticCollectionState; reason: string | null }
  | { kind: 'outstanding'; outstandingMinor: number; currency: string };
/**
 * Paid when the invoice is paid or nothing is outstanding; otherwise a payment
 * still in progress on the invoice, or the outstanding balance. Null for a
 * request that isn't accepted or a read without settlement, so callers fall
 * back to the acceptance charge.
 */
export function approvalSettlement(
  approval?: ApprovalState | null,
): ApprovalSettlementStatus | null {
  const settlement = approval?.settlement;
  if (approval?.status !== 'ACCEPTED' || !settlement) return null;
  // A cancelled or voided invoice also has nothing outstanding; it isn't paid, so keep the acceptance charge.
  if (['CANCELED', 'CANCEL_PENDING', 'VOID'].includes(settlement.invoiceStatus))
    return null;
  if (settlement.invoiceStatus === 'PAID' || settlement.outstandingMinor <= 0)
    return { kind: 'paid' };
  // Invoice first: only a payment still in progress is the current status. A finished attempt (failed, or a
  // success later refunded) is history, and the invoice's own balance is what is current.
  const { state, reason } = settlement.latestPayment;
  if (state && unresolvedPaymentStates.includes(state))
    return { kind: 'payment', state, reason };
  return {
    kind: 'outstanding',
    outstandingMinor: settlement.outstandingMinor,
    currency: settlement.currency,
  };
}
/**
 * The acceptance charge as a history label, e.g. "Declined", when it differs
 * from the current status; null when it says nothing new. `labels` lets a
 * screen use its own wording (the vendor's "Failed", where "Declined" would
 * read as declining the request).
 */
export function acceptanceChargeLabel(
  approval?: ApprovalState | null,
  labels?: Record<AutomaticCollectionState, string>,
) {
  const current = approvalSettlement(approval);
  const state = approval?.payment?.state;
  if (!current || !state) return null;
  const reason = approval.payment?.reason ?? null;
  if (current.kind === 'paid' && state === 'SUCCEEDED') return null;
  if (
    current.kind === 'payment' &&
    current.state === state &&
    current.reason === reason
  )
    return null;
  return labels ? labels[state] : collectionPill(state, reason).label;
}
/** Payment states of an accepted request's charge that must finish before anyone collects again. */
export const unresolvedPaymentStates: readonly string[] = [
  'REQUESTED',
  'PROCESSING',
  'AUTHENTICATION_REQUIRED',
  'RECONCILIATION_REQUIRED',
];
/** True when Collect payment must stay hidden for this approval-request invoice. */
export function approvalBlocksCollection(
  approval?: ApprovalState | null,
) {
  if (!approval) return false;
  if (approval.status !== 'ACCEPTED') return true;
  // Phase H (O1): a paid invoice offers no collection; a later unfinished payment also blocks it.
  const current = approvalSettlement(approval);
  if (current?.kind === 'paid') return true;
  return (
    unresolvedPaymentStates.includes(approval.payment?.state ?? '') ||
    (current?.kind === 'payment' &&
      unresolvedPaymentStates.includes(current.state))
  );
}

/** Why an approval-request invoice can't be collected by saved card right now, or '' when it can. */
export function approvalCollectionText(
  approval?: ApprovalState | null,
) {
  if (!approvalBlocksCollection(approval)) return '';
  switch (approval!.status) {
    case 'PENDING':
      return 'Awaiting the vendor’s approval. Their saved card is charged when they accept.';
    case 'DECLINED':
      return 'Declined by the vendor, so the saved card can’t be charged. The vendor can still pay the invoice.';
    case 'WITHDRAWN':
      return 'The request was withdrawn, so the saved card can’t be charged.';
    case 'INVALIDATED':
      return 'The expenses changed, so the saved card can’t be charged. Request approval again.';
    default:
      if (approvalSettlement(approval)?.kind === 'paid')
        return 'The invoice is paid.';
      if (unresolvedPaymentStates.includes(approval!.payment?.state ?? ''))
        return 'The payment started by the vendor’s acceptance hasn’t finished. Wait for it before collecting again.';
      return 'A payment on this invoice hasn’t finished. Wait for it before collecting again.';
  }
}

/**
 * The latest approval request on an invoice: status, decision and payment
 * outcome, and Withdraw request while it is pending.
 */
export function ExpenseApprovalStatusPanel({
  approval,
  api,
  canManage,
  timezone,
  onChanged,
  onRequestAgain,
}: {
  approval: ExpenseApprovalSummary;
  api?: MarketOperationsApi;
  canManage: boolean;
  timezone?: string;
  /** Offered after a declined, withdrawn or changed request; the server preview decides what it covers. */
  onRequestAgain?: () => void;
  /** Called after a withdrawal reached the server, so the caller re-reads the invoice. */
  onChanged?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [withdrawn, setWithdrawn] = useState(false);
  const lock = useRef(false);
  const when = (value: string | null) => date(value, timezone);
  const money = (minor: number) => moneyLabel(minor, approval.currency);
  const state = approval.payment?.state;
  const current = approvalSettlement(approval);
  const acceptanceCharge = acceptanceChargeLabel(approval);
  async function withdraw() {
    if (!api || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await expenseCommand<ExpenseApproval>(api, 'WITHDRAW_EXPENSE_APPROVAL', {
        approvalId: approval.id,
      });
      setWithdrawn(true);
      onChanged?.();
    } catch (failure) {
      if (uncertainFailure(failure)) onChanged?.();
      setError(safeError(failure).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const decision = (() => {
    switch (approval.status) {
      case 'PENDING':
        return 'Waiting for the vendor owner. Their saved card is charged when they accept, so this invoice can’t be collected by saved card until then.';
      case 'ACCEPTED':
        return `Approved${approval.decidedBy ? ` by ${approval.decidedBy}` : ''} on ${when(approval.decidedAt)}.`;
      case 'DECLINED':
        return `${approval.decidedBy ?? 'The vendor owner'} declined this request on ${when(approval.decidedAt)}. The invoice stays open: the vendor can still pay it from the invoice, or you can cancel it. The saved card is not charged.`;
      case 'WITHDRAWN':
        return `Withdrawn on ${when(approval.decidedAt)}. The vendor can no longer approve it, and the saved card is not charged. You can cancel the invoice or request approval again.`;
      case 'INVALIDATED':
        return `The expenses changed on ${when(approval.decidedAt)}${approval.invalidatedReason && invalidatedLabels[approval.invalidatedReason] ? ` (${invalidatedLabels[approval.invalidatedReason]})` : ''}, so the vendor can no longer approve this request and the saved card is not charged.`;
    }
  })();
  return (
    <section
      className="booth-invoice-section"
      aria-labelledby={`expense-approval-${approval.id}`}
    >
      <h3 id={`expense-approval-${approval.id}`}>Expense approval</h3>
      <p>
        <ExpenseApprovalBadge status={approval.status} />{' '}
        {approval.kind === 'CONTINUED'
          ? 'This date and future dates'
          : 'This date only'}{' '}
        · Requested {when(approval.createdAt)}
      </p>
      <p>{decision}</p>
      {approval.reason && <p>Reason · {approval.reason}</p>}
      <MoneyRows
        label="Expense approval amounts"
        rows={[
          ['Expenses needing approval', money(approval.approvalMinor)],
          approval.totalMinor !== approval.approvalMinor && [
            'Invoice total in the request',
            money(approval.totalMinor),
          ],
          ['Card payment on acceptance', money(approval.grossMinor), 'total'],
        ]}
      />
      {current ? (
        <>
          {/* Phase H (O1): the invoice's current settlement, then the acceptance charge as history. */}
          {current.kind === 'paid' ? (
            <p>
              <Badge tone="success" className="booth-invoice-pill">
                Paid
              </Badge>{' '}
              The invoice is paid.
            </p>
          ) : current.kind === 'payment' ? (
            <p>
              <CollectionPill state={current.state} reason={current.reason} />{' '}
              {collectionStateText(current.state, current.reason)}
              {unresolvedPaymentStates.includes(current.state) &&
                ' Wait for this payment to finish before collecting again.'}
            </p>
          ) : (
            <p>
              <Badge tone="warning" className="booth-invoice-pill">
                Outstanding
              </Badge>{' '}
              {moneyLabel(current.outstandingMinor, current.currency)}{' '}
              outstanding on this invoice.
            </p>
          )}
          {acceptanceCharge && (
            <p className="markets-muted">
              Charge at acceptance: {acceptanceCharge}
            </p>
          )}
        </>
      ) : (
        approval.status === 'ACCEPTED' &&
        state && (
          <p>
            <CollectionPill state={state} reason={approval.payment.reason} />{' '}
            {collectionStateText(state, approval.payment.reason)}
            {unresolvedPaymentStates.includes(state) &&
              ' Wait for this payment to finish before collecting again.'}
          </p>
        )
      )}
      {withdrawn && (
        <Alert severity="success" role="status">
          Request withdrawn. The vendor is notified.
        </Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {canManage && api && approval.status === 'PENDING' && !withdrawn && (
        <div className="ui-actions">
          <FarmstandButton
            variant="secondary"
            loading={busy}
            onClick={() => void withdraw()}
          >
            Withdraw request
          </FarmstandButton>
        </div>
      )}
      {canManage && onRequestAgain && (
        <div className="ui-actions">
          <FarmstandButton variant="secondary" onClick={onRequestAgain}>
            Request approval again
          </FarmstandButton>
        </div>
      )}
    </section>
  );
}

type Stage =
  | { kind: 'form' }
  | { kind: 'review'; preview: ExpenseApprovalPreview }
  | { kind: 'sent'; approval: ExpenseApproval }
  | { kind: 'uncertain' };

/**
 * Request approval for the uncovered part of a per-unit draft, or request it
 * again on an open per-unit invoice. The manager supplies only the approval
 * type, the reason and, on a mixed draft, whether covered expenses wait too.
 */
export function ExpenseApprovalRequest({
  api,
  invoiceId,
  reissue = false,
  mixed = false,
  continuedAvailable,
  customExpenses = false,
  correctionMinor = 0,
  currency,
  onBack,
  onBusy,
  onStep,
  onSent,
  onDone,
}: {
  api: MarketOperationsApi;
  /** The vendor's per-unit draft, or the open invoice for a new request. */
  invoiceId: number;
  /** An open invoice: no split, so covered expenses are not offered. */
  reissue?: boolean;
  /** The draft also has covered expenses (decision C). */
  mixed?: boolean;
  continuedAvailable: boolean;
  /** The request holds custom expenses, which are approved for this date only. */
  customExpenses?: boolean;
  correctionMinor?: number;
  currency: string;
  onBack: () => void;
  onBusy?: (busy: boolean) => void;
  /** Called before the stage changes, so the dialog can ease its height. */
  onStep?: (stage: string) => void;
  /** The request may have reached the server: the caller refreshes when it closes. */
  onSent: (approval?: ExpenseApproval) => void;
  onDone: () => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<ExpenseApprovalKind>('ONE_TIME');
  const [includeCovered, setIncludeCovered] = useState(false);
  const [reason, setReason] = useState('');
  const [stage, setStage] = useState<Stage>({ kind: 'form' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const sent = useRef(false);
  const wait = mixed && !reissue && includeCovered;
  const trimmed = reason.trim();
  const move = (next: Stage) => {
    onStep?.(next.kind);
    setStage(next);
  };
  const input = () => ({
    invoiceId,
    kind,
    includeCovered: wait,
    // Sent with the preview too, so the reviewed hash covers the reason shown to the vendor.
    reason: trimmed,
  });
  async function send(work: () => Promise<void>) {
    if (lock.current || sent.current) return;
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      await work();
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  const preview = () =>
    send(async () => {
      if (trimmed.length < 5) {
        setError('Enter a reason of at least 5 characters for the vendor.');
        return;
      }
      try {
        move({
          kind: 'review',
          preview: await expenseCommand<ExpenseApprovalPreview>(
            api,
            'PREVIEW_EXPENSE_APPROVAL',
            input(),
          ),
        });
      } catch (failure) {
        setError(safeError(failure).message);
      }
    });
  const request = (reviewed: ExpenseApprovalPreview) =>
    send(async () => {
      try {
        const approval = await expenseCommand<ExpenseApproval>(
          api,
          'REQUEST_EXPENSE_APPROVAL',
          { ...input(), contentHash: reviewed.contentHash, confirm: true },
        );
        sent.current = true;
        onSent(approval);
        move({ kind: 'sent', approval });
      } catch (failure) {
        const issue = safeError(failure);
        if (uncertainFailure(failure)) {
          // It may have been issued; never send it again from this review.
          sent.current = true;
          onSent();
          move({ kind: 'uncertain' });
        } else if (issue.code === 'EXPENSE_APPROVAL_CHANGED') {
          move({ kind: 'form' });
          setError(issue.message);
        } else setError(issue.message);
      }
    });
  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    setError('');
    set(value);
  };

  if (stage.kind === 'sent')
    return (
      <CollectionOutcomeView
        outcome={{
          kind: 'success',
          title: 'Approval requested',
          message: `${reissue ? `The vendor owner was asked again to approve invoice ${stage.approval.invoiceId}.` : `Invoice ${stage.approval.invoiceId} was issued for these expenses and the vendor owner was asked to approve it.`} Their saved card is charged ${moneyLabel(stage.approval.snapshot.quote.gross, stage.approval.snapshot.currency)} only when they accept.`,
        }}
        onDone={onDone}
      />
    );
  if (stage.kind === 'uncertain')
    return (
      <CollectionOutcomeView
        outcome={{
          ...collectionOutcome('UNCONFIRMED'),
          title: 'Request not confirmed',
          message:
            'The request may have been sent. Close this window and reopen the invoice to see whether it was issued before requesting again.',
        }}
        onDone={onDone}
      />
    );
  if (stage.kind === 'review') {
    const { preview: reviewed } = stage;
    return (
      <div className="booth-invoice-stage">
        <ExpenseApprovalItems snapshot={reviewed.snapshot} />
        {reviewed.corrections.length > 0 && (
          <>
            <MoneyRows
              title="Stays on the draft: needs correction"
              label="Items needing correction"
              rows={reviewed.corrections.map((row): [string, string] => [
                `${row.description} · ${correctionLabels[row.reason]}`,
                moneyLabel(row.lineMinor, reviewed.snapshot.currency),
              ])}
            />
            <p>{correctionInstruction}</p>
          </>
        )}
        {reviewed.kind === 'CONTINUED' && reviewed.futureAgreement && (
          <section
            className="booth-invoice-section"
            aria-labelledby={`${id}-terms`}
          >
            <h3 id={`${id}-terms`}>Updated terms for future dates</h3>
            <p>
              Accepting also accepts these terms, built from your current booth
              and rental prices with the vendor’s current discounts.
            </p>
            {reviewed.futureAgreement.diff ? (
              <FinancialTermsChanges
                diff={reviewed.futureAgreement.diff}
                currency={reviewed.futureAgreement.currency}
                proposed={reviewed.futureAgreement.terms}
                pricing="per-market"
              />
            ) : (
              <FinancialTermsSummary
                terms={reviewed.futureAgreement.terms}
                timeZone={reviewed.snapshot.timezone}
                showParties={false}
                pricing="per-market"
              />
            )}
          </section>
        )}
        <p>
          Sending issues an invoice for these expenses and asks the vendor
          owner to approve it. Nothing is charged until they accept; they can
          also decline.
        </p>
        {error && <Alert severity="error">{error}</Alert>}
        <div className="ui-actions ui-modal-actions booth-invoice-actions">
          <FarmstandButton
            variant="tertiary"
            disabled={busy}
            onClick={() => {
              setError('');
              move({ kind: 'form' });
            }}
          >
            Back
          </FarmstandButton>
          <FarmstandButton loading={busy} onClick={() => void request(reviewed)}>
            Send request
          </FarmstandButton>
        </div>
      </div>
    );
  }
  return (
    <form
      className="booth-invoice-stage farmstand-controls"
      onSubmit={(event) => {
        event.preventDefault();
        void preview();
      }}
    >
      <fieldset disabled={busy}>
        <legend>Approval type</legend>
        {(
          [
            [
              'ONE_TIME',
              'This date only',
              'The vendor approves these expenses for this market date.',
            ],
            [
              'CONTINUED',
              'Also update terms for future dates',
              continuedAvailable
                ? 'The vendor also receives updated terms from your current prices, so these booths and rentals are covered on future dates.'
                : customExpenses
                  ? 'Custom expenses are approved for this date only, so a request that includes one can’t update future terms.'
                  : 'Only booth and rental expenses outside the terms can update future terms.',
            ],
          ] as const
        ).map(([value, label, hint]) => (
          <div key={value}>
            <label className="payment-arrangement-choice">
              <Radio
                name={`${id}-kind`}
                value={value}
                checked={kind === value}
                disabled={value === 'CONTINUED' && !continuedAvailable}
                aria-describedby={`${id}-${value}`}
                onChange={() => edit(setKind)(value)}
              />{' '}
              {label}
            </label>
            <p id={`${id}-${value}`}>{hint}</p>
          </div>
        ))}
      </fieldset>
      {mixed && !reissue && (
        <CheckboxOption
          long
          checked={includeCovered}
          disabled={busy}
          onChange={(event) => edit(setIncludeCovered)(event.target.checked)}
        >
          Include the covered expenses in this request, so the vendor pays
          everything together when they accept. Leave this unchecked to keep
          them on the draft, where you can collect them now. Covered expenses
          already collected are never included.
        </CheckboxOption>
      )}
      <Field label="Reason shown to the vendor" id={`${id}-reason`}>
        <Textarea
          id={`${id}-reason`}
          required
          minLength={5}
          maxLength={1000}
          value={reason}
          disabled={busy}
          onChange={(event) => edit(setReason)(event.target.value)}
        />
      </Field>
      {correctionMinor > 0 && (
        <Alert severity="warning">
          {moneyLabel(correctionMinor, currency)} needs correction and is not
          part of this request. {correctionInstruction}
        </Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      <div className="ui-actions ui-modal-actions booth-invoice-actions">
        <FarmstandButton
          variant="tertiary"
          type="button"
          disabled={busy}
          onClick={onBack}
        >
          Back
        </FarmstandButton>
        <FarmstandButton type="submit" loading={busy}>
          Review request
        </FarmstandButton>
      </div>
    </form>
  );
}
