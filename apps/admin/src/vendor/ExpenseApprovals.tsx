import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  safeError,
  type ApplicantApplicationsApi,
  type AutomaticCollectionState,
  type ExpenseApproval,
  type ExpenseApprovalAcceptInput,
  type ExpenseApprovalAcceptResult,
  type ExpenseApprovalDeclineInput,
  type ExpenseApprovalStatus,
  type FinancialTerms,
  type VendorExpenseApprovals as VendorExpenseApprovalsData,
} from '@market/api';
import {
  Alert,
  Badge,
  CheckboxOption,
  Dialog,
  FinancialAgreementDropdown,
  FinancialTermsChanges,
  FinancialTermsSummary,
} from '@market/ui';
import { FarmstandButton, FarmstandTable } from '@market/ui/farmstand';
import type { AlertSeverity, StatusTone } from '@market/ui/presentation';
import '@market/ui/financial-terms.css';
import {
  ExpenseApprovalItems,
  expenseApprovalStatusLabels,
} from '../market/phase14/ExpenseApprovalItems';
import { moneyLabel } from '../market/phase14/common';
import {
  acceptanceChargeLabel,
  approvalSettlement,
} from '../market/phase14/ExpenseApprovalRequest';
import {
  CollectionOutcomeView,
  type CollectionOutcome,
} from '../market/phase14/AutomaticCollection';
import { useWizardDialogHeight } from '../WizardProgress';
import { ReadState, useRead } from './common';
import { Panel } from './application-detail';
import { AgreementStatusBadge } from './application-booth-fees';
import { useRefreshBoothFeesOnFocus } from './membership-agreements';

/**
 * Phase G.5 vendor view of per-unit expense approval requests (`#expense-approvals`).
 * A new component because `VendorAdditionalCharges` is bound to the legacy
 * additional-charge record (ChargeTerms, ADDITIONAL_CHARGE_* commands) and has no
 * charge outcome: G.5 acceptance charges the saved card at once. It follows that
 * component's pattern and composes Panel, FarmstandTable, Badge, Dialog, Alert,
 * CheckboxOption, the shared ExpenseApprovalItems table and the FinancialTerms
 * components used for membership terms acceptance. The server keeps authority.
 */
export const EXPENSE_APPROVALS_ANCHOR = 'expense-approvals';
/** Link to a market page's approvals section. Carries the `channel` and `account`
 * selection of the current URL, as vendor email links do, when present. */
export function expenseApprovalsHref(membershipId: number | string) {
  const current = new URLSearchParams(
    typeof window === 'undefined' ? '' : window.location.search,
  );
  const params = new URLSearchParams();
  for (const key of ['channel', 'account']) {
    const value = current.get(key);
    if (value) params.set(key, value);
  }
  const query = params.toString() ? `?${params}` : '';
  return `/vendor/markets/${encodeURIComponent(String(membershipId))}${query}#${EXPENSE_APPROVALS_ANCHOR}`;
}
const DISCLOSURE_VERSION = 'market-expense-approval/v1' as const;

const statusTones: Record<ExpenseApprovalStatus, StatusTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'neutral',
  WITHDRAWN: 'neutral',
  INVALIDATED: 'neutral',
};

const blockedReasons: Record<string, string> = {
  RECENT_SIGN_IN_REQUIRED:
    'Sign in again to respond. Approving or declining needs a recent sign-in by the business owner.',
  PAYMENT_METHOD_REQUIRED:
    'A saved card is needed to approve and pay. Add one in Payment method, then approve. You can still decline without one.',
};

const invalidatedReasons: Record<string, string> = {
  INVOICE_CHANGED: 'The invoice changed after the request was sent.',
  INVOICE_CANCELED: 'The invoice was cancelled.',
  INVOICE_PAID: 'The invoice was paid another way.',
  UNIT_RELEASED: 'A booth or rental in the request was released.',
};

/** Plain result of the card payment started by approval. Never offers another attempt here. */
const paymentOutcomes: Record<
  AutomaticCollectionState,
  { severity: AlertSeverity; text: string }
> = {
  SUCCEEDED: {
    severity: 'success',
    text: 'Approved and paid. Your saved card was charged and the invoice is paid.',
  },
  REQUESTED: {
    severity: 'info',
    text: 'Your approval is recorded and the card payment has started. The invoice updates when the payment completes.',
  },
  PROCESSING: {
    severity: 'info',
    text: 'Your approval is recorded and the card payment is processing. The invoice updates when your bank confirms it.',
  },
  AUTHENTICATION_REQUIRED: {
    severity: 'warning',
    text: 'Payment pending. This payment hasn’t completed yet. Nothing more is needed from you right now.',
  },
  FAILED: {
    severity: 'error',
    text: 'Your approval is recorded, but the card payment did not go through. The invoice stays open and the market will follow up about payment.',
  },
  RECONCILIATION_REQUIRED: {
    severity: 'warning',
    text: 'Your approval is recorded. The payment result is not confirmed yet, so do not pay this invoice again. The market will confirm the payment.',
  },
};

const DECLINE_NOTE =
  'Declining does not change your market participation. The invoice stays open, and you can still pay it from the invoice.';

const requestDate = (approval: ExpenseApproval) =>
  new Date(approval.snapshot.startsAt).toLocaleDateString(undefined, {
    dateStyle: 'medium',
    timeZone: approval.snapshot.timezone,
  });
const gross = (approval: ExpenseApproval) =>
  moneyLabel(
    approval.snapshot.quote.gross,
    approval.snapshot.quote.currency || approval.snapshot.currency,
  );

/** Phase G.5.1: the in-dialog result after approving, worded for the vendor. */
const outcomeTitles: Record<
  AutomaticCollectionState,
  [CollectionOutcome['kind'], string]
> = {
  SUCCEEDED: ['success', 'Approved and paid'],
  REQUESTED: ['pending', 'Payment still processing'],
  PROCESSING: ['pending', 'Payment still processing'],
  AUTHENTICATION_REQUIRED: ['pending', 'Payment pending'],
  FAILED: ['declined', 'Payment didn’t go through'],
  RECONCILIATION_REQUIRED: ['pending', 'Payment being confirmed'],
};
const PROCESSING_OUTCOME: CollectionOutcome = {
  kind: 'processing',
  title: 'Processing payment',
  message:
    'Recording your approval and charging your saved card. Keep this window open until the result appears.',
};
function approvalOutcome(state: AutomaticCollectionState): CollectionOutcome {
  const [kind, title] = outcomeTitles[state];
  return { kind, title, message: paymentOutcomes[state].text };
}
/** Re-reads while the charge settles: 20 tries, 3 seconds apart. */
const POLL_LIMIT = 20;

function PaymentOutcome({ state }: { state: AutomaticCollectionState | null }) {
  if (!state) return null;
  const outcome = paymentOutcomes[state];
  return <Alert severity={outcome.severity}>{outcome.text}</Alert>;
}

/** Short history wording for the charge made at acceptance. */
const acceptanceLabels: Record<AutomaticCollectionState, string> = {
  SUCCEEDED: 'Paid',
  REQUESTED: 'Processing',
  PROCESSING: 'Processing',
  AUTHENTICATION_REQUIRED: 'Pending',
  RECONCILIATION_REQUIRED: 'Pending',
  FAILED: 'Failed',
};

/**
 * Phase H (O1): an accepted request's current payment status comes from its
 * invoice's settlement, with the acceptance charge kept as a history line.
 * Without settlement it falls back to the acceptance charge.
 */
function SettlementOutcome({
  approval,
  fallback,
}: {
  approval: ExpenseApproval;
  fallback: AutomaticCollectionState | null;
}) {
  const current = approvalSettlement(approval);
  const acceptanceCharge = acceptanceChargeLabel(approval, acceptanceLabels);
  if (!current) return <PaymentOutcome state={fallback} />;
  return (
    <>
      {current.kind === 'paid' ? (
        <Alert severity="success">Paid. The invoice is paid.</Alert>
      ) : current.kind === 'payment' ? (
        <PaymentOutcome state={current.state} />
      ) : (
        <Alert severity="info">
          {`${moneyLabel(current.outstandingMinor, current.currency)} is outstanding on this invoice. You can pay it from the invoice.`}
        </Alert>
      )}
      {acceptanceCharge && (
        <p className="markets-muted">
          Charge at acceptance: {acceptanceCharge}
        </p>
      )}
    </>
  );
}

export function VendorExpenseApprovals({
  api,
  membershipId,
  vendorId,
  occurrenceId,
  currentTerms,
  anchor = false,
  onChanged,
}: {
  api: ApplicantApplicationsApi;
  membershipId: string;
  vendorId: string;
  occurrenceId?: string;
  /** The terms in effect, for the CONTINUED comparison. */
  currentTerms?: FinancialTerms | null;
  /** Market page only: carries `id="expense-approvals"` and scrolls to it on arrival. */
  anchor?: boolean;
  onChanged?: (approval: ExpenseApproval) => void;
}) {
  const read = useCallback(
    () =>
      api.command<VendorExpenseApprovalsData>('EXPENSE_APPROVAL_READ', {
        membershipId: Number(membershipId),
        vendorId: Number(vendorId),
        ...(occurrenceId && { occurrenceId: Number(occurrenceId) }),
      }),
    [api, membershipId, vendorId, occurrenceId],
  );
  const state = useRead(
    `vendor-expense-approvals:${vendorId}:${membershipId}:${occurrenceId ?? ''}`,
    read,
    true,
    { retainPreviousData: true },
  );
  useRefreshBoothFeesOnFocus(state.refresh);
  const [selectedId, setSelectedId] = useState<number>();
  const [decided, setDecided] = useState<{
    approval: ExpenseApproval;
    collection?: ExpenseApprovalAcceptResult['collection'];
  }>();
  const [confirmed, setConfirmed] = useState(false);
  const [feesAccepted, setFeesAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  // Phase G.5.1: Approve moves the dialog to a processing stage, then to the result.
  const [approving, setApproving] = useState(false);
  const [pollExpired, setPollExpired] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const termsId = useId();
  const data = state.data;
  const requests =
    data?.requests?.filter(
      (request) =>
        !occurrenceId || request.occurrenceId === Number(occurrenceId),
    ) ?? [];
  const ready = !!data;
  useEffect(() => {
    if (
      anchor &&
      ready &&
      window.location.hash === `#${EXPENSE_APPROVALS_ANCHOR}`
    )
      document
        .getElementById(EXPENSE_APPROVALS_ANCHOR)
        ?.scrollIntoView?.({ block: 'start' });
  }, [anchor, ready]);

  // Fresh data wins once it shows the decision; until then the command result does.
  const fresh = requests.find((request) => request.id === selectedId);
  const result = decided?.approval.id === selectedId ? decided : undefined;
  const selected =
    result && (!fresh || fresh.status === 'PENDING') ? result.approval : fresh;
  const paymentState =
    (selected?.status === 'ACCEPTED' && selected.payment.state) ||
    result?.collection?.state ||
    null;
  // The charge is dispatched after the decision commits: re-read briefly until it settles.
  const inFlight = paymentState === 'REQUESTED' || paymentState === 'PROCESSING';
  const refresh = state.refresh;
  useEffect(() => {
    if (!inFlight) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      refresh();
      if (tries >= POLL_LIMIT) {
        window.clearInterval(timer);
        setPollExpired(true);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [inFlight, refresh]);
  // Processing until the request returns and the charge settles (or polling ends); then the result.
  const stage = !approving
    ? 'review'
    : busy || (inFlight && !pollExpired) || !paymentState
      ? 'processing'
      : 'result';
  const capture = useWizardDialogHeight(root, stage);
  const pending = selected?.status === 'PENDING' && !result;
  // Owner with a recent sign-in may decide; approving also needs a usable saved card.
  const canDecide = pending && !!data?.canDecide;
  const canAccept =
    canDecide && data?.blockedReason !== 'PAYMENT_METHOD_REQUIRED';
  const future =
    selected?.kind === 'CONTINUED' ? selected.futureAgreement : undefined;
  const futureMissing = selected?.kind === 'CONTINUED' && !future;

  function review(approval: ExpenseApproval) {
    setSelectedId(approval.id);
    setConfirmed(false);
    setFeesAccepted(false);
    setTermsAccepted(false);
    setError('');
    setApproving(false);
    setPollExpired(false);
  }
  function close() {
    setSelectedId(undefined);
    setApproving(false);
  }
  async function decide(accept: boolean) {
    if (!selected || lock.current) return;
    lock.current = true;
    capture();
    setBusy(true);
    setError('');
    if (accept) {
      setPollExpired(false);
      setApproving(true);
    }
    const base = {
      membershipId: Number(membershipId),
      vendorId: Number(vendorId),
      approvalId: selected.id,
      contentHash: selected.contentHash,
    };
    try {
      if (accept) {
        const input = {
          ...base,
          disclosureVersion: DISCLOSURE_VERSION,
          confirm: true as const,
          ...(future && {
            futureContentHash: future.contentHash,
            acceptanceVersion: future.terms.acceptance.version,
            feesAccepted,
            termsAccepted,
          }),
        } satisfies ExpenseApprovalAcceptInput;
        const outcome = await api.command<ExpenseApprovalAcceptResult>(
          'EXPENSE_APPROVAL_ACCEPT',
          input,
        );
        setDecided({
          approval: outcome.approval,
          collection: outcome.collection,
        });
        onChanged?.(outcome.approval);
      } else {
        const input = base satisfies ExpenseApprovalDeclineInput;
        const approval = await api.command<ExpenseApproval>(
          'EXPENSE_APPROVAL_DECLINE',
          input,
        );
        setDecided({ approval });
        onChanged?.(approval);
      }
    } catch (failure) {
      // Back to the review with the reason; the server re-read below shows any change.
      capture();
      setApproving(false);
      setError(safeError(failure).message);
    } finally {
      // A changed request is invalidated by the server: re-read either way.
      state.refresh();
      lock.current = false;
      setBusy(false);
    }
  }

  const blocked = !pending
    ? ''
    : data?.canDecide
      ? data.blockedReason
        ? (blockedReasons[data.blockedReason] ?? '')
        : ''
      : data?.blockedReason
        ? (blockedReasons[data.blockedReason] ??
          'The business owner cannot respond to this request yet.')
        : 'The business owner can respond to this request.';

  return (
    <div id={anchor ? EXPENSE_APPROVALS_ANCHOR : undefined}>
      <ReadState loading={false} error={state.error} retry={state.refresh} />
      {!!requests.length && (
        <Panel icon={{ farmstand: 'credit-card' }} title="Expense approvals">
          <FarmstandTable
            label="Expense approval requests"
            headings={['Request', 'Market date', 'Status', 'Card payment', '']}
          >
            {requests.map((request) => (
              <tr key={request.id}>
                <th scope="row">
                  {request.kind === 'CONTINUED'
                    ? 'Expenses and updated terms'
                    : 'One-time expenses'}
                  <br />
                  {request.reason}
                </th>
                <td>{requestDate(request)}</td>
                <td>
                  <Badge tone={statusTones[request.status]}>
                    {expenseApprovalStatusLabels[request.status]}
                  </Badge>
                </td>
                <td>
                  {gross(request)} · Invoice #{request.invoiceId}
                </td>
                <td>
                  <FarmstandButton
                    variant="secondary"
                    onClick={() => review(request)}
                  >
                    {request.status === 'PENDING' ? 'Review' : 'View'}
                  </FarmstandButton>
                </td>
              </tr>
            ))}
          </FarmstandTable>
        </Panel>
      )}
      {selected && (
        <Dialog
          open
          size={stage === 'review' ? 'wide' : 'standard'}
          title={
            selected.kind === 'CONTINUED'
              ? 'Expenses and updated terms'
              : 'Expenses for approval'
          }
          busy={busy}
          onClose={close}
          actions={
            stage === 'review' &&
            canDecide && (
              <>
                <FarmstandButton
                  variant="destructive-outline"
                  disabled={busy}
                  onClick={() => void decide(false)}
                >
                  Decline
                </FarmstandButton>
                <FarmstandButton
                  loading={busy}
                  disabled={
                    busy ||
                    !canAccept ||
                    !confirmed ||
                    futureMissing ||
                    (!!future && (!feesAccepted || !termsAccepted))
                  }
                  onClick={() => void decide(true)}
                >
                  {`Approve and pay ${gross(selected)}`}
                </FarmstandButton>
              </>
            )
          }
        >
          <div ref={root} className="booth-invoice-stage">
            {stage !== 'review' ? (
              <CollectionOutcomeView
                outcome={
                  stage === 'processing' || !paymentState
                    ? PROCESSING_OUTCOME
                    : approvalOutcome(paymentState)
                }
                onDone={close}
              />
            ) : (
              <>
            {error && <Alert severity="error">{error}</Alert>}
            <p>
              <Badge tone={statusTones[selected.status]}>
                {expenseApprovalStatusLabels[selected.status]}
              </Badge>
              {selected.decidedAt &&
                ` ${new Date(selected.decidedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
              {selected.decidedBy && ` by ${selected.decidedBy}`}
            </p>
            {selected.status === 'ACCEPTED' && (
              <SettlementOutcome approval={selected} fallback={paymentState} />
            )}
            {selected.status === 'DECLINED' && <p>{DECLINE_NOTE}</p>}
            {selected.status === 'WITHDRAWN' && (
              <p>The market withdrew this request. Nothing was charged.</p>
            )}
            {selected.status === 'INVALIDATED' && (
              <p>
                {(selected.invalidatedReason &&
                  invalidatedReasons[selected.invalidatedReason]) ??
                  'The expenses changed after the request was sent.'}{' '}
                Nothing was charged. The market can send a new request.
              </p>
            )}
            <ExpenseApprovalItems snapshot={selected.snapshot} />
            {future && (
              // Phase G.5.1: laid out like Updated financial terms in Booth fees and agreements:
              // the changes in a table, the unchanged terms in a dropdown below it.
              <section
                className="booth-fees-pending"
                aria-labelledby={`${termsId}-terms`}
              >
                <h3 id={`${termsId}-terms`}>
                  {future.previousTerms || currentTerms
                    ? 'Updated financial terms'
                    : 'Financial terms to review'}{' '}
                  <AgreementStatusBadge status={future.status} />
                </h3>
                {pending && (future.previousTerms || currentTerms) && (
                  <p className="application-detail-note">
                    Your current agreement stays in effect for future market
                    dates until you approve this request. Declining leaves it
                    unchanged.
                  </p>
                )}
                {future.diff ? (
                  <FinancialTermsChanges
                    diff={future.diff}
                    current={future.previousTerms ?? currentTerms}
                    proposed={future.terms}
                    currency={future.currency}
                    pricing="per-market"
                  />
                ) : (
                  <FinancialTermsSummary
                    terms={future.terms}
                    pricing="per-market"
                    showScope
                  />
                )}
                {canAccept && (
                  <div className="financial-terms-agreements">
                    <FinancialAgreementDropdown
                      title="Fees & Taxes"
                      label={
                        future.terms.acceptance.feesText ??
                        'I agree to the Fees & Taxes.'
                      }
                      checked={feesAccepted}
                      disabled={busy}
                      onChange={setFeesAccepted}
                    >
                      <FinancialTermsSummary
                        terms={future.terms}
                        pricing="per-market"
                        sections="fees"
                        showScope
                      />
                    </FinancialAgreementDropdown>
                    <FinancialAgreementDropdown
                      title="Terms & Conditions"
                      label={future.terms.acceptance.text}
                      checked={termsAccepted}
                      disabled={busy}
                      onChange={setTermsAccepted}
                    >
                      <FinancialTermsSummary
                        terms={future.terms}
                        pricing="per-market"
                        sections="terms"
                      />
                      <p className="financial-terms-note">
                        {future.terms.acceptance.paymentAuthorization}
                      </p>
                    </FinancialAgreementDropdown>
                  </div>
                )}
              </section>
            )}
            {futureMissing && pending && (
              <Alert severity="warning">
                The updated terms for this request are not available. Reload the
                page before responding.
              </Alert>
            )}
            {canAccept && (
              <>
                <CheckboxOption
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                >
                  {`I approve these expenses and the card payment of ${gross(selected)}.`}
                </CheckboxOption>
                <p>Approving charges your saved card now. {DECLINE_NOTE}</p>
              </>
            )}
            {blocked &&
              (canDecide ? (
                <Alert severity="warning">{blocked}</Alert>
              ) : (
                <p>{blocked}</p>
              ))}
            {canDecide && !canAccept && <p>{DECLINE_NOTE}</p>}
              </>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
