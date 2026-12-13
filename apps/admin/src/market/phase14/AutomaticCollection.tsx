import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, UtilityIcon } from '@market/ui';
import { safeError } from '@market/api';
import { FarmstandButton } from '@market/ui/farmstand';
import type {
  AppError,
  AutomaticCollectionChoice,
  AutomaticCollectionPreview,
  AutomaticCollectionResult,
  AutomaticCollectionTarget,
  BoothInvoice,
  MarketOperationsApi,
  MarketOperationsData,
  PerUnitCollectionAmounts,
  PerUnitCollectionPreview,
} from '@market/api';
import { useRead } from '../../vendor/common';
import { MoneyRows } from './InvoiceActions';
import { moneyLabel } from './common';
import {
  approvableLine,
  correctionInstruction,
  correctionLine,
} from './ExpenseApprovalRequest';
import '../../vendor/loyalty-reward-wizard.css';
import './booth-invoices.css';

const reasons: Record<string, string> = {
  MEMBERSHIP_REQUIRED: 'The vendor needs an active, verified membership.',
  QUALIFYING_OBLIGATION_REQUIRED:
    'This date needs confirmed participation and an eligible booth assignment.',
  BOOTH_ASSIGNMENT_REQUIRED: 'Booth assignment required.',
  BOOTH_PRICE_UNAVAILABLE: 'The booth or rental price could not be resolved.',
  NO_MARKET_FEES_DUE: 'No market fees are due for this date.',
  FINANCIAL_AGREEMENT_REQUIRED: 'A financial agreement is required.',
  AUTHORIZATION_WITHDRAWN: 'The vendor withdrew payment authorization.',
  AUTHORIZATION_RENEWAL_REQUIRED:
    'The vendor owner needs to renew their payment authorization.',
  AUTHORIZATION_REQUIRED:
    'The vendor owner has no active saved-card authorization for these fees.',
  AUTHORIZATION_AMBIGUOUS:
    'More than one authorization applies. Review the vendor’s payment setup.',
  AUTHORIZATION_OBSOLETE:
    'The vendor owner needs to authorize a card for the current payment setup.',
  OWNER_AUTHORITY_ENDED: 'The current vendor owner needs to authorize payment.',
  DATE_OUTSIDE_AUTHORIZATION:
    'The vendor’s authorization does not cover this market date.',
  OUTSIDE_COLLECTION_WINDOW:
    'The timing in the vendor’s accepted terms prevents collection for this date.',
  OBLIGATION_OUTSIDE_AUTHORIZATION:
    'The booth fee or rental quantities are outside the vendor’s accepted terms.',
  ADDITIONAL_CHARGE_NOT_APPROVED:
    'This additional expense is awaiting owner approval.',
  ADDITIONAL_CHARGE_INVALIDATED:
    'The expense changed. Request a new approval before collecting.',
  AMOUNT_OUTSIDE_AUTHORIZATION:
    'The complete card amount is outside the supported authorization limits.',
  FEE_POLICY_UNSUPPORTED:
    'The vendor’s authorization does not support the current fee or tax policy.',
  CARD_BINDING_REQUIRED: 'The vendor owner needs to verify a saved card.',
  CARD_UNAVAILABLE: 'The authorized card is unavailable or expired.',
  CURRENT_SETUP_UNAVAILABLE:
    'The market’s connected payment account is unavailable.',
  AUTOMATIC_INVOICE_UNRELATED:
    'The invoice could not be matched to the authorized booth and rental fees.',
  AUTOMATIC_INVOICE_NOT_PAYABLE: 'There is no payable balance on this invoice.',
  AUTOMATIC_INVOICE_PAID: 'This invoice has already been paid.',
  AUTOMATIC_INVOICE_UNRECONCILED:
    'The invoice balance needs reconciliation before collection.',
  INVOICE_ONLINE_PAYMENT_PENDING:
    'An existing payment or refund is awaiting reconciliation.',
  AUTOMATIC_ALREADY_COLLECTED:
    'Automatic payment has already been collected for this date.',
  AUTOMATIC_COLLECTION_DISABLED:
    'Automatic payment collection is currently unavailable.',
  AUTOMATIC_CARD_DECLINED:
    'The saved card was declined. The invoice remains outstanding.',
  // Phase H: the card couldn't be charged off-session; the payment was cancelled and the invoice is payable again.
  AUTOMATIC_AUTHENTICATION_FAILED:
    'The card couldn’t be charged automatically. Ask the vendor to update their payment method, or they can pay the invoice.',
  // Phase H: an unexpected failure confirming a collection, before anything was reserved or charged.
  AUTOMATIC_COLLECTION_FAILED:
    'The collection couldn’t be started. Nothing was charged. Try again later.',
  AUTOMATIC_AUTHORITY_CHANGED:
    'The invoice or payment authorization changed before collection could start.',
  AUTOMATIC_COLLECTION_PREVIEW_CHANGED:
    'The eligible balance or payment authority changed. Review the current vendor status.',
  AUTOMATIC_PROVIDER_REQUEST_REJECTED:
    'Stripe rejected the request before creating a payment. The invoice remains outstanding.',
  AUTOMATIC_PAYMENT_CANCELED:
    'The card payment was canceled. The invoice remains outstanding.',
  // Phase F scheduled collection. Nothing was attempted for a vendor skipped for any of these reasons.
  SCHEDULED_PRIOR_ATTEMPT:
    'A payment was already attempted for this date. Scheduled collection does not retry.',
  SCHEDULED_WINDOW_EXPIRED:
    'The scheduled collection window ended before this payment started.',
  SCHEDULED_COLLECTION_CHANGED:
    'The schedule or market date changed before this payment started.',
  SCHEDULED_AUTOMATION_DISABLED:
    'Scheduled collection was turned off before this payment started.',
  SCHEDULED_AUTOMATION_SUSPENDED:
    'Scheduled collection was suspended before this payment started.',
  OCCURRENCE_CANCELLED: 'The market date was cancelled.',
  AUTOMATION_AUTHORITY_INVALID:
    'The manager who saved the schedule no longer has billing permission.',
  // Phase G.4: per-unit collection.
  SCHEDULED_AWAITING_APPROVAL:
    'Some items are awaiting the vendor’s approval, so the schedule did not charge this vendor. You can collect the covered amount from Collect payments.',
  AUTOMATIC_COLLECTION_CHOICE_REQUIRED:
    'Choose whether to collect the covered amount now or wait for approval.',
  AUTOMATIC_COLLECTION_CHOICE_INVALID:
    'That choice is no longer available for this invoice. Go back and review the current amounts.',
  INVOICE_RECONCILIATION_REQUIRED:
    'An earlier invoice for this date needs review before the saved card can be charged.',
  INVOICE_REVIEW_REQUIRED:
    'An invoice for this vendor needs review before the saved card can be charged.',
  AUTOMATIC_INVOICE_UNITS_CHANGED:
    'Booths or rentals on this invoice changed after it was issued. The vendor can pay it, or you can adjust it or void and replace it.',
  AUTOMATIC_ISSUED_INVOICE_OUTSIDE_TERMS:
    'This invoice includes charges outside the vendor’s accepted terms. The vendor can pay it, or you can adjust it or void and replace it.',
  AUTOMATIC_INVOICE_REFUNDED:
    'A payment on this invoice was refunded, so the saved card cannot be charged for it.',
};

/** Friendly reason for a collection code. A server `reasonMessage` explains a reconciliation block plainly. */
export function collectionReason(
  code?: string | null,
  reasonMessage?: string | null,
) {
  if (reasonMessage && code === 'INVOICE_RECONCILIATION_REQUIRED')
    return reasonMessage;
  return code
    ? (reasons[code] ?? 'Automatic collection is unavailable for this date.')
    : '';
}

/** Errors that do not prove the server rejected a collection before charging. */
const uncertainKinds: readonly string[] = [
  'network',
  'unavailable',
  'unknown',
  'graphql',
];

/**
 * Phase G.4 command errors with friendly copy; every other code keeps its existing safe message.
 * Phase H: bulk and single confirmation can also report collection disabled or an unexpected failure.
 */
const perUnitErrors = new Set([
  'AUTOMATIC_COLLECTION_DISABLED',
  'AUTOMATIC_COLLECTION_FAILED',
  'INVOICE_ONLINE_PAYMENT_PENDING',
  'AUTOMATIC_COLLECTION_CHOICE_REQUIRED',
  'AUTOMATIC_COLLECTION_CHOICE_INVALID',
  'INVOICE_RECONCILIATION_REQUIRED',
  'AUTOMATIC_INVOICE_UNITS_CHANGED',
  'AUTOMATIC_ISSUED_INVOICE_OUTSIDE_TERMS',
  'AUTOMATIC_INVOICE_REFUNDED',
]);
export function collectionError(issue: AppError) {
  return issue.code && perUnitErrors.has(issue.code)
    ? collectionReason(issue.code, issue.reasonMessage)
    : issue.message;
}

function lineLabel(
  line: NonNullable<AutomaticCollectionPreview['lines']>[number],
) {
  return line.sourceType === 'BOOTH'
    ? line.description || 'Booth fee'
    : `${line.quantity} × ${line.description}`;
}

export function collectionDate(preview: AutomaticCollectionPreview) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: preview.timezone,
  }).format(new Date(preview.startsAt));
}

export function useAutomaticCollection(
  api: MarketOperationsApi | undefined,
  target: AutomaticCollectionTarget,
) {
  const { membershipId, occurrenceId, invoiceId } = target;
  const read = useCallback(
    async () =>
      (
        await api?.read('BILLING', undefined, {
          mode: 'AUTOMATIC_COLLECTION',
          membershipId,
          occurrenceId,
          invoiceId,
        })
      )?.automaticCollection,
    [api, membershipId, occurrenceId, invoiceId],
  );
  return useRead(
    `automatic-collection:${membershipId}:${occurrenceId}:${invoiceId}`,
    read,
    !!api,
  );
}

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type CollectionPillLabel =
  | 'Processing'
  | 'Successful'
  | 'Declined'
  | 'Not collected'
  | 'Pending'
  | 'Skipped';
const pillStates: Record<string, [CollectionPillLabel, Tone]> = {
  QUEUED: ['Processing', 'info'],
  REQUESTED: ['Processing', 'info'],
  PROCESSING: ['Processing', 'info'],
  CAPTURED: ['Processing', 'info'],
  SUCCEEDED: ['Successful', 'success'],
  COMPLETED: ['Successful', 'success'],
  FAILED: ['Declined', 'danger'],
  CANCELED: ['Declined', 'danger'],
  AUTHENTICATION_REQUIRED: ['Pending', 'warning'],
  REVIEW: ['Pending', 'warning'],
  RECONCILIATION_REQUIRED: ['Pending', 'warning'],
  WAITING: ['Pending', 'warning'],
  WAITING_FOR_APPROVAL: ['Pending', 'warning'],
  SKIPPED: ['Skipped', 'neutral'],
  ELIGIBILITY_CHANGED: ['Skipped', 'neutral'],
};
/**
 * Phase G.4: the one status pill for a saved-card collection, shared by the
 * occurrence results and the individual collection outcome. Unknown states are
 * Pending, never Successful or Declined. A request Stripe rejected before any
 * card attempt is "Not collected", not a decline.
 */
export function collectionPill(state: string, reason?: string | null) {
  if (state === 'FAILED' && reason === 'AUTOMATIC_PROVIDER_REQUEST_REJECTED')
    return { label: 'Not collected' as const, tone: 'danger' as const };
  const [label, tone] = pillStates[state] ?? ['Pending', 'warning'];
  return { label, tone };
}
export function CollectionPill({
  state,
  reason,
}: {
  state: string;
  reason?: string | null;
}) {
  const { label, tone } = collectionPill(state, reason);
  return (
    <Badge
      tone={tone}
      className={
        label === 'Processing'
          ? 'booth-invoice-pill booth-invoice-pill-processing'
          : 'booth-invoice-pill'
      }
    >
      {label}
    </Badge>
  );
}

const cardReasons = new Set([
  'AUTHORIZATION_REQUIRED',
  'AUTHORIZATION_WITHDRAWN',
  'AUTHORIZATION_RENEWAL_REQUIRED',
  'AUTHORIZATION_OBSOLETE',
  'OWNER_AUTHORITY_ENDED',
  'CARD_BINDING_REQUIRED',
  'CARD_UNAVAILABLE',
]);
const approvalReasons = new Set([
  'ADDITIONAL_CHARGE_NOT_APPROVED',
  'ADDITIONAL_CHARGE_INVALIDATED',
  'SCHEDULED_AWAITING_APPROVAL',
  'OBLIGATION_OUTSIDE_AUTHORIZATION',
]);
const reviewReasons = new Set([
  'INVOICE_RECONCILIATION_REQUIRED',
  'INVOICE_REVIEW_REQUIRED',
  'AUTOMATIC_INVOICE_UNRECONCILED',
  'AUTOMATIC_INVOICE_UNRELATED',
  'AUTOMATIC_INVOICE_UNITS_CHANGED',
  'AUTOMATIC_ISSUED_INVOICE_OUTSIDE_TERMS',
  'AUTHORIZATION_AMBIGUOUS',
]);
/**
 * Phase G.4: short eligibility label for a vendor that cannot be charged, or
 * null when no short label is literally true (the reason sentence is shown alone).
 */
export function ineligibleLabel(reason?: string | null) {
  if (!reason) return null;
  if (cardReasons.has(reason)) return 'No card on file';
  if (approvalReasons.has(reason)) return 'Approval required';
  if (reviewReasons.has(reason)) return 'Needs review';
  return null;
}
/** Phase G.4: eligibility pill for a vendor that can be charged now: all or some of the outstanding amount. */
export function EligibilityPill({
  amounts,
  reason,
}: {
  amounts?: PerUnitCollectionAmounts;
  reason?: string | null;
}) {
  if (reason !== undefined) {
    const label = ineligibleLabel(reason);
    return label ? (
      <Badge tone="warning" className="booth-invoice-pill">
        {label}
      </Badge>
    ) : null;
  }
  return amounts?.awaitingApprovalMinor ? (
    <Badge tone="info" className="booth-invoice-pill">
      Partially
    </Badge>
  ) : (
    <Badge tone="success" className="booth-invoice-pill">
      Fully
    </Badge>
  );
}

/** A truthful in-dialog outcome for one saved-card collection. */
export type CollectionOutcome = {
  kind: 'processing' | 'success' | 'declined' | 'pending';
  title: string;
  message: string;
  state?: string;
  reason?: string | null;
};
export function collectionOutcome(
  state: string,
  reason?: string | null,
): CollectionOutcome {
  const base = { state, reason };
  switch (state) {
    case 'SUCCEEDED':
      return {
        ...base,
        kind: 'success',
        title: 'Payment collected',
        message:
          'The saved card was charged and the payment is recorded on this invoice.',
      };
    case 'FAILED':
      return {
        ...base,
        kind: 'declined',
        title:
          reason === 'AUTOMATIC_PROVIDER_REQUEST_REJECTED'
            ? 'Payment not collected'
            : reason === 'AUTOMATIC_PAYMENT_CANCELED'
              ? 'Payment canceled'
              : 'Payment declined',
        message: collectionStateText(state, reason),
      };
    case 'QUEUED':
    case 'REQUESTED':
    case 'PROCESSING':
      return {
        ...base,
        kind: 'pending',
        title: 'Payment still processing',
        message:
          'The card payment is still processing. It finishes even if you close this window, and the invoice updates when it does.',
      };
    case 'AUTHENTICATION_REQUIRED':
      return {
        ...base,
        kind: 'pending',
        title: 'Payment pending',
        message:
          'This payment hasn’t completed yet. The invoice stays outstanding; don’t collect again.',
      };
    case 'RECONCILIATION_REQUIRED':
      return {
        ...base,
        kind: 'pending',
        title: 'Payment being checked',
        message:
          'The payment result is being checked. Do not collect again until the invoice updates.',
      };
    case 'WAITING_FOR_APPROVAL':
      return {
        ...base,
        kind: 'pending',
        title: 'Nothing charged yet',
        message:
          'Some items are awaiting the vendor’s approval, so nothing was charged. The items stay on the vendor’s draft invoice.',
      };
    default:
      return {
        ...base,
        state: undefined,
        kind: 'pending',
        title: 'Result not confirmed',
        message:
          'The payment result could not be confirmed. It may still be processing. Close this window and reopen the invoice to see its current status before collecting again.',
      };
  }
}

/** Phase G.4: billing statuses with nothing left to collect. */
const settledStatuses: readonly string[] = [
  'PAID',
  'COMPLIMENTARY',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
];
export function invoiceSettled(
  invoice: Pick<BoothInvoice, 'status' | 'billingStatus'>,
) {
  return (
    invoice.status === 'PAID' ||
    settledStatuses.includes(
      (invoice.billingStatus ?? invoice.status) as string,
    )
  );
}
export type InvoiceCollectionStatus =
  /** Not applicable: no permission, no collection API, or a void, canceled or assignment draft invoice. */
  | { kind: 'none' }
  | { kind: 'settled' }
  /** A payment or refund on the invoice is processing or needs review. */
  | { kind: 'reserved' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'blocked';
      reason: string | null;
      reasonMessage?: string | null;
      preview?: PerUnitCollectionPreview;
    }
  | { kind: 'available'; preview: PerUnitCollectionPreview };
/**
 * Phase G.4: the one saved-card eligibility read for an invoice. Each mount
 * (each dialog opening) and each invoice change sends a fresh request; loading
 * and failures are reported instead of hiding Collect payment. Settled, reserved,
 * unauthorized and ineligible invoices are never collectable.
 */
export function useInvoiceCollection(
  api: MarketOperationsApi | undefined,
  invoice: Pick<
    BoothInvoice,
    | 'id'
    | 'status'
    | 'billingStatus'
    | 'scope'
    | 'revision'
    | 'paidMinor'
    | 'totalMinor'
    | 'refunds'
  >,
  {
    canManage,
    collections = [],
  }: {
    canManage: boolean;
    collections?: NonNullable<MarketOperationsData['invoiceCollections']>;
  },
) {
  const { id } = invoice;
  const settled = invoiceSettled(invoice);
  const collectable =
    invoice.status === 'OPEN' ||
    (invoice.status === 'DRAFT' && invoice.scope === 'OCCURRENCE_UNITS');
  const reserved =
    collections.some((c) => c.active || c.state === 'REVIEW') ||
    (invoice.refunds ?? []).some(
      (r) => r.state !== 'COMPLETED' && r.state !== 'FAILED',
    );
  const enabled = !!api && canManage && !settled && collectable && !reserved;
  const read = useCallback(
    async () =>
      (
        await api?.read('BILLING', undefined, {
          mode: 'AUTOMATIC_COLLECTION',
          membershipId: undefined,
          occurrenceId: undefined,
          invoiceId: id,
        })
      )?.automaticCollection as PerUnitCollectionPreview[] | undefined,
    [api, id],
  );
  const { data, error, loading, refresh } = useRead(
    `invoice-collection:${id}:${invoice.revision}:${invoice.status}:${invoice.paidMinor}:${invoice.totalMinor}`,
    read,
    enabled,
  );
  const preview = data?.[0];
  const status: InvoiceCollectionStatus =
    !api || !canManage
      ? { kind: 'none' }
      : settled
        ? { kind: 'settled' }
        : !collectable
          ? { kind: 'none' }
          : reserved
            ? { kind: 'reserved' }
            : error
              ? { kind: 'error', message: error.message }
              : loading
                ? { kind: 'loading' }
                : data === undefined
                  ? // The market doesn't collect saved cards (manual invoicing).
                    { kind: 'none' }
                  : preview?.previewKey
                    ? { kind: 'available', preview }
                    : {
                        kind: 'blocked',
                        reason: preview?.reason ?? null,
                        reasonMessage: preview?.reasonMessage,
                        preview,
                      };
  return { status, reserved, refresh };
}

/** States that can still change on their own; results keep refreshing while any row has one. */
export const pendingCollectionStates: readonly string[] = [
  'QUEUED',
  'REQUESTED',
  'PROCESSING',
  'RECONCILIATION_REQUIRED',
];

/** Plain explanation of a collection state for one invoice. */
export function collectionStateText(
  state: string,
  reason?: string | null,
  reasonMessage?: string | null,
) {
  switch (state) {
    case 'QUEUED':
      return 'The payment is being prepared.';
    case 'REQUESTED':
      return 'The payment is prepared and being sent to the card.';
    case 'PROCESSING':
      return 'The card payment is processing.';
    case 'SUCCEEDED':
      return 'The payment was collected.';
    case 'FAILED':
      return (
        collectionReason(reason, reasonMessage) ||
        'The payment failed. The invoice remains outstanding.'
      );
    case 'AUTHENTICATION_REQUIRED':
      return 'Payment pending. This payment hasn’t completed yet. The invoice stays outstanding; don’t collect again.';
    case 'RECONCILIATION_REQUIRED':
      return 'The payment outcome is awaiting reconciliation.';
    case 'ELIGIBILITY_CHANGED':
      return `Nothing was charged. ${collectionReason(reason, reasonMessage) || 'The vendor’s eligibility changed before the payment started.'}`;
    default:
      return 'The payment status is not available yet.';
  }
}

export function CollectionResult({
  result,
}: {
  result: Omit<AutomaticCollectionResult, 'state'> & {
    state:
      AutomaticCollectionResult['state'] | 'QUEUED' | 'ELIGIBILITY_CHANGED';
  };
}) {
  const { invoiceId, state, reason } = result;
  const pending = pendingCollectionStates.includes(state);
  return (
    <Alert
      severity={
        state === 'SUCCEEDED'
          ? 'success'
          : state === 'FAILED'
            ? 'error'
            : state === 'ELIGIBILITY_CHANGED' ||
                state === 'AUTHENTICATION_REQUIRED'
              ? 'warning'
              : 'info'
      }
      role="status"
    >
      <CollectionPill state={state} reason={reason} /> Invoice {invoiceId}:{' '}
      {collectionStateText(state, reason)}
      {pending &&
        ' It continues in the background; refresh to see the outcome.'}
    </Alert>
  );
}

/** Phase G.4: in-dialog processing stage and truthful result for one saved-card collection. */
export function CollectionOutcomeView({
  outcome,
  onDone,
}: {
  outcome: CollectionOutcome;
  onDone?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The confirm button is hidden behind this stage, so focus moves to its heading.
  useEffect(() => {
    heading.current?.focus();
  }, [outcome.kind]);
  const failure = outcome.kind === 'declined';
  const icon =
    outcome.kind === 'success' ? 'check' : failure ? 'close' : 'clock';
  return (
    <div
      className={`booth-invoice-outcome is-${failure ? 'failure' : outcome.kind}`}
    >
      <div role={failure ? 'alert' : 'status'}>
        {outcome.kind === 'processing' ? (
          <span className="generate-creating-ring" aria-hidden="true" />
        ) : (
          <span
            className="reward-published-check booth-invoice-outcome-mark"
            aria-hidden="true"
          >
            <UtilityIcon name={icon} />
          </span>
        )}
        <h3 ref={heading} tabIndex={-1}>
          {outcome.title}
        </h3>
        {outcome.state && (
          <p className="booth-invoice-outcome-pill">
            <CollectionPill state={outcome.state} reason={outcome.reason} />
          </p>
        )}
        <p>{outcome.message}</p>
      </div>
      {outcome.kind !== 'processing' && onDone && (
        <div className="ui-actions booth-invoice-outcome-actions">
          <FarmstandButton onClick={onDone}>Done</FarmstandButton>
        </div>
      )}
    </div>
  );
}

export function AutomaticCollectionReview({
  api,
  target,
  preview,
  onBack,
  onResult,
  onBusy,
  onDone,
  onUncertain,
  onStep,
  onRequestApproval,
}: {
  api: MarketOperationsApi;
  target: AutomaticCollectionTarget;
  preview: PerUnitCollectionPreview;
  onBack: () => void;
  /** Called as soon as the request returns a result. */
  onResult: (result: AutomaticCollectionResult) => void;
  onBusy: (busy: boolean) => void;
  /**
   * Phase G.4: opt in to the in-dialog processing stage and result. Called by
   * the result's Done button. Without it the caller closes on `onResult`.
   */
  onDone?: () => void;
  /** With `onDone`: the request may have reached the server but no result came back. */
  onUncertain?: () => void;
  /** Called with the next stage before it changes, so the dialog can animate its height. */
  onStep?: (stage: string) => void;
  /** Phase G.5: opens the host's approval request for the draft's items awaiting approval. */
  onRequestApproval?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [outcome, setOutcome] = useState<CollectionOutcome>();
  const submitting = useRef(false);
  // Latched once a request may have reached the card: the same review is never sent again.
  const sent = useRef(false);
  if (!preview.quote || !preview.previewKey)
    return (
      <Alert severity="warning">
        {collectionReason(preview.reason, preview.reasonMessage)}
      </Alert>
    );
  const { quote, previewKey } = preview;
  const money = (value: number) => moneyLabel(value, quote.currency);
  const uncovered = preview.uncoveredLines ?? [];
  // Phase G.5: items needing correction are never approvable; lines without a coverage keep the G.4 grouping.
  const awaiting = uncovered.filter((line) => !correctionLine(line));
  const corrections = uncovered.filter(correctionLine);
  const requestable =
    !!onRequestApproval &&
    !!preview.perUnit &&
    !!preview.invoiceId &&
    !preview.expenseApproval &&
    (preview.approvableMinor ??
      uncovered
        .filter(approvableLine)
        .reduce((n, line) => n + line.lineMinor, 0)) > 0;
  const mixed = !!preview.requiresChoice;

  async function collect(choice?: AutomaticCollectionChoice) {
    const key = choice === 'WAIT' ? preview.waitPreviewKey : previewKey;
    if (!key || submitting.current || sent.current || stale || waiting) return;
    submitting.current = true;
    // Waiting charges nothing, so it keeps the inline confirmation.
    const staged = !!onDone && choice !== 'WAIT';
    onBusy(true);
    setBusy(true);
    setError(undefined);
    if (staged) {
      onStep?.('processing');
      setOutcome({
        kind: 'processing',
        title: 'Processing payment',
        message:
          'Charging the saved card. Keep this window open until the result appears.',
      });
    }
    let result: AutomaticCollectionResult | undefined;
    try {
      const response = (await api.command({
        action: 'COLLECT_BOOTH_PAYMENT',
        data: {
          ...target,
          occurrenceId: preview.occurrenceId,
          ...(preview.additionalChargeId && {
            additionalChargeId: preview.additionalChargeId,
          }),
          // Per-unit reviews select the reviewed invoice; legacy payloads are unchanged.
          ...(preview.perUnit &&
            preview.invoiceId && { invoiceId: preview.invoiceId }),
          ...(choice && { choice }),
          previewKey: key,
          confirm: true,
        },
      })) as
        | AutomaticCollectionResult
        | { invoiceId: null; state: 'WAITING_FOR_APPROVAL'; reason: null };
      // Waiting charges nothing; the uncovered items stay on the vendor's draft.
      if (response?.state === 'WAITING_FOR_APPROVAL') {
        if (staged) {
          sent.current = true;
          onStep?.('waiting');
          setOutcome(collectionOutcome('WAITING_FOR_APPROVAL'));
        } else setWaiting(true);
      } else result = response;
    } catch (failure) {
      const issue = safeError(failure);
      // No answer the server could have given before charging (connection lost, timeout, server error):
      // the payment may still be processing, so it is never shown as declined or retried.
      const unconfirmed =
        staged && !issue.code && uncertainKinds.includes(issue.kind);
      if (staged) {
        onStep?.(unconfirmed ? 'unconfirmed' : 'review');
        setOutcome(unconfirmed ? collectionOutcome('UNCONFIRMED') : undefined);
      }
      if (unconfirmed) {
        sent.current = true;
        onUncertain?.();
      } else if (issue.code === 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED') {
        setStale(true);
        setError(
          'Nothing was charged. The invoice balance, price, or authorization changed. Review again to see the updated amount.',
        );
      } else if (issue.code === 'INVOICE_RECONCILIATION_REQUIRED') {
        setStale(true);
        setError(`Nothing was charged. ${collectionError(issue)}`);
      } else setError(collectionError(issue));
    } finally {
      onBusy(false);
      setBusy(false);
      submitting.current = false;
    }
    if (result) {
      if (staged) {
        sent.current = true;
        onStep?.(result.state);
        setOutcome(collectionOutcome(result.state, result.reason));
      }
      onResult(result);
    }
  }

  return (
    <>
      {outcome && <CollectionOutcomeView outcome={outcome} onDone={onDone} />}
      <div className="booth-invoice-stage" hidden={!!outcome}>
        <p>
          {preview.vendor} · {collectionDate(preview)}
          {preview.expenseLabel && ` · ${preview.expenseLabel}`}
          {preview.invoiceId ? ` · Invoice ${preview.invoiceId}` : ''}
        </p>
        {preview.perUnit && (
          <>
            <MoneyRows
              label="Covered items"
              title="Covered by the vendor’s terms"
              rows={(preview.coveredLines ?? []).map(
                (line): [string, string] => [
                  lineLabel(line),
                  money(line.lineMinor),
                ],
              )}
            />
            {awaiting.length > 0 && (
              <>
                <MoneyRows
                  label="Items awaiting approval"
                  title="Awaiting the vendor’s approval"
                  rows={awaiting.map((line): [string, string] => [
                    lineLabel(line),
                    money(line.lineMinor),
                  ])}
                />
                <p>
                  These items are outside the vendor’s accepted terms. They are
                  not charged to the card and stay on the vendor’s draft
                  invoice.
                  {requestable &&
                    ' Request approval to ask the vendor to approve them; their card is charged when they accept.'}
                </p>
              </>
            )}
            {corrections.length > 0 && (
              <>
                <MoneyRows
                  label="Items needing correction"
                  title="Needs correction"
                  rows={corrections.map((line): [string, string] => [
                    lineLabel(line),
                    money(line.lineMinor),
                  ])}
                />
                <p>{correctionInstruction}</p>
              </>
            )}
          </>
        )}
        <MoneyRows
          label="Collection breakdown"
          rows={[
            ...(preview.perUnit ? [] : (preview.lines ?? [])).map(
              (line): [string, string] => [
                line.sourceType === 'BOOTH'
                  ? 'Booth fee'
                  : `${line.quantity} × ${line.description}`,
                money(line.lineMinor),
              ],
            ),
            !!preview.adjustmentMinor && [
              'Invoice adjustments',
              money(preview.adjustmentMinor),
            ],
            [
              'Payments already received',
              money(preview.paidMinor ?? 0),
              'muted',
            ],
            ['Remaining market fees', money(quote.base)],
            ['Online payment fee', money(quote.fee)],
            ['Tax', money(quote.feeTax)],
            ['Total charged to the card', money(quote.gross), 'total'],
          ]}
        />
        {!(preview.perUnit && preview.maximumCardPaymentMinor == null) && (
          <p>
            The total is within the vendor’s authorized limit of{' '}
            {money(preview.maximumCardPaymentMinor ?? quote.gross)}.
          </p>
        )}
        {waiting && (
          <Alert severity="success" role="status">
            Nothing was charged. The items stay on the vendor’s draft invoice
            until they are approved.
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        <div className="ui-actions ui-modal-actions booth-invoice-actions">
          <FarmstandButton variant="tertiary" disabled={busy} onClick={onBack}>
            Back
          </FarmstandButton>
          {requestable && (
            <FarmstandButton
              variant="secondary"
              disabled={busy || waiting}
              onClick={onRequestApproval}
            >
              Request approval
            </FarmstandButton>
          )}
          {mixed && !!preview.waitPreviewKey && (
            <FarmstandButton
              variant="secondary"
              disabled={busy || stale || waiting}
              onClick={() => void collect('WAIT')}
            >
              Wait for approval
            </FarmstandButton>
          )}
          {stale ? (
            // Phase G.4: back to the current amounts without reloading the page.
            <FarmstandButton onClick={onBack}>Review again</FarmstandButton>
          ) : (
            <FarmstandButton
              loading={busy}
              disabled={waiting}
              onClick={() =>
                void collect(mixed ? 'COLLECT_COVERED_NOW' : undefined)
              }
            >
              {mixed
                ? `Collect ${money(preview.coveredMinor ?? quote.base)} now`
                : 'Collect payment'}
            </FarmstandButton>
          )}
        </div>
      </div>
    </>
  );
}
