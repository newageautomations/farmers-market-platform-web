import { useCallback, useRef, useState } from 'react';
import { Alert } from '@market/ui';
import { safeError } from '@market/api';
import { FarmstandButton } from '@market/ui/farmstand';
import type {
  AutomaticCollectionPreview,
  AutomaticCollectionResult,
  AutomaticCollectionTarget,
  MarketOperationsApi,
} from '@market/api';
import { useRead } from '../../vendor/common';
import { MoneyRows } from './InvoiceActions';
import { moneyLabel } from './common';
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
  // Phase G.3: collection under market-wide per-unit terms is not available yet.
  PER_UNIT_COLLECTION_UNAVAILABLE:
    'Saved-card payments are not available yet for vendors on the updated financial terms. Send the invoice for the vendor to pay instead.',
};

export function collectionReason(code?: string | null) {
  return code
    ? (reasons[code] ?? 'Automatic collection is unavailable for this date.')
    : '';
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

export function CollectionResult({
  result,
}: {
  result: AutomaticCollectionResult;
}) {
  const { invoiceId, state, reason } = result;
  const text = {
    REQUESTED: `Collection requested for invoice ${invoiceId}.`,
    PROCESSING: `Payment for invoice ${invoiceId} is processing.`,
    SUCCEEDED: `Payment collected for invoice ${invoiceId}.`,
    FAILED:
      collectionReason(reason) ||
      `Payment failed. Invoice ${invoiceId} remains outstanding.`,
    AUTHENTICATION_REQUIRED: `The vendor needs to authenticate the payment for invoice ${invoiceId}. The invoice is still outstanding.`,
    RECONCILIATION_REQUIRED: `The payment outcome for invoice ${invoiceId} is awaiting reconciliation.`,
  }[state];
  return (
    <Alert
      severity={
        state === 'SUCCEEDED'
          ? 'success'
          : state === 'FAILED'
            ? 'error'
            : 'info'
      }
      role="status"
    >
      {text}
    </Alert>
  );
}

export function AutomaticCollectionReview({
  api,
  target,
  preview,
  onBack,
  onResult,
  onBusy,
}: {
  api: MarketOperationsApi;
  target: AutomaticCollectionTarget;
  preview: AutomaticCollectionPreview;
  onBack: () => void;
  onResult: (result: AutomaticCollectionResult) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState(false);
  const submitting = useRef(false);
  if (!preview.quote || !preview.previewKey)
    return <Alert severity="warning">{collectionReason(preview.reason)}</Alert>;
  const { quote, previewKey } = preview;
  const money = (value: number) => moneyLabel(value, quote.currency);

  async function collect() {
    if (!previewKey || submitting.current || stale) return;
    submitting.current = true;
    onBusy(true);
    setBusy(true);
    setError(undefined);
    let result: AutomaticCollectionResult | undefined;
    try {
      result = (await api.command({
        action: 'COLLECT_BOOTH_PAYMENT',
        data: {
          ...target,
          occurrenceId: preview.occurrenceId,
          ...(preview.additionalChargeId && {
            additionalChargeId: preview.additionalChargeId,
          }),
          previewKey,
          confirm: true,
        },
      })) as AutomaticCollectionResult;
    } catch (failure) {
      const issue = safeError(failure);
      if (issue.code === 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED') {
        setStale(true);
        setError(
          'The invoice balance, price, or authorization changed. Go back and review the updated amount.',
        );
      } else setError(issue.message);
    } finally {
      onBusy(false);
      setBusy(false);
      submitting.current = false;
    }
    if (result) onResult(result);
  }

  return (
    <div className="booth-invoice-stage">
      <p>
        {preview.vendor} · {collectionDate(preview)}
        {preview.expenseLabel && ` · ${preview.expenseLabel}`}
        {preview.invoiceId ? ` · Invoice ${preview.invoiceId}` : ''}
      </p>
      <MoneyRows
        label="Collection breakdown"
        rows={[
          ...(preview.lines ?? []).map((line): [string, string] => [
            line.sourceType === 'BOOTH'
              ? 'Booth fee'
              : `${line.quantity} × ${line.description}`,
            money(line.lineMinor),
          ]),
          !!preview.adjustmentMinor && [
            'Invoice adjustments',
            money(preview.adjustmentMinor),
          ],
          ['Payments already received', money(preview.paidMinor ?? 0), 'muted'],
          ['Remaining market fees', money(quote.base)],
          ['Online payment fee', money(quote.fee)],
          ['Tax', money(quote.feeTax)],
          ['Total charged to the card', money(quote.gross), 'total'],
        ]}
      />
      <p>
        The total is within the vendor’s authorized limit of{' '}
        {money(preview.maximumCardPaymentMinor ?? quote.gross)}.
      </p>
      {error && <Alert severity="error">{error}</Alert>}
      <div className="ui-actions ui-modal-actions booth-invoice-actions">
        <FarmstandButton variant="tertiary" disabled={busy} onClick={onBack}>
          Back
        </FarmstandButton>
        <FarmstandButton
          loading={busy}
          disabled={stale}
          onClick={() => void collect()}
        >
          Collect payment
        </FarmstandButton>
      </div>
    </div>
  );
}
