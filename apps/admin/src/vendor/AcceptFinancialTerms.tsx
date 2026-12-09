import { useEffect, useState } from 'react';
import {
  safeError,
  type ApplicantApplicationsApi,
  type FinancialAgreementView,
} from '@market/api';
import {
  Alert,
  boothCardDevelopmentNote,
  boothCardError,
  Checkbox,
  Dialog,
  Spinner,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';

/** Who holds the saved-card authorization for these terms. */
export type PaymentHolder = {
  kind: 'membership' | 'application';
  id: string;
  vendorId: string;
};

type CardPreview = {
  canManage: boolean;
  available?: boolean;
  consentHash?: string;
  agreementHash?: string;
  disclosure?: string;
  cardHolderConfirmation?: string;
  renewable?: boolean;
  current?: {
    card: { brand: string; last4: string; expMonth: number; expYear: number };
  } | null;
};

function cardLabel(card: NonNullable<CardPreview['current']>['card']) {
  const brand = card.brand
    ? card.brand[0]!.toUpperCase() + card.brand.slice(1)
    : 'Card';
  return `${brand} ending in ${card.last4}, expires ${card.expMonth}/${card.expYear}`;
}

/**
 * Phase G.3: the business owner accepts updated financial terms and, when the
 * saved card can be reused, authorizes it for those terms in the same dialog.
 * The two steps are separate server commands and separate records: the
 * acceptance first, then the authorization. If the authorization fails, the
 * acceptance stays saved, the previous terms stay in effect, and the owner can
 * authorize later from Payment method. Nothing here makes a payment.
 *
 * Why new: FinancialAgreementDropdown records the terms consent and
 * BoothCardAuthorizationDialog records the card consent, each on its own.
 * Combining them in one dialog needs explicit handling of a partial result,
 * which neither provides. Composes the shared Dialog, Checkbox, Alert, Spinner
 * and Farmstand button.
 */
export function AcceptFinancialTermsDialog({
  api,
  holder,
  agreement,
  accept,
  onClose,
  onFinished,
}: {
  api: ApplicantApplicationsApi;
  holder: PaymentHolder;
  agreement: FinancialAgreementView;
  /** Records the owner's acceptance of the terms (the panel's existing command). */
  accept: () => Promise<FinancialAgreementView>;
  onClose: () => void;
  /**
   * After the acceptance is saved. `authorized` is false when payment still
   * needs authorizing (no reusable card, or the authorization failed).
   */
  onFinished: (result: {
    accepted: FinancialAgreementView;
    authorized: boolean;
    message: string;
  }) => void;
}) {
  const [preview, setPreview] = useState<CardPreview | null>();
  const [authorize, setAuthorize] = useState(false);
  const [cardHolder, setCardHolder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState<FinancialAgreementView>();
  const holderInput =
    holder.kind === 'membership'
      ? { membershipId: Number(holder.id) }
      : { submissionId: Number(holder.id) };
  const holderKey = JSON.stringify(holder);
  useEffect(() => {
    let cancelled = false;
    void api
      .command<CardPreview | null>('BOOTH_PAYMENT_PREVIEW', {
        ...holderInput,
        vendorId: Number(holder.vendorId),
        agreementId: agreement.id,
      })
      .then((result) => !cancelled && setPreview(result))
      // Without a preview the owner can still accept and authorize separately.
      .catch(() => !cancelled && setPreview(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, holderKey, agreement.id]);
  const reuse =
    !!preview?.available &&
    !!preview.renewable &&
    !!preview.current &&
    !!preview.consentHash &&
    !!preview.agreementHash;
  async function submit() {
    setBusy(true);
    setError('');
    let saved = accepted;
    try {
      if (!saved) {
        saved = await accept();
        setAccepted(saved);
      }
    } catch (failure) {
      setError(safeError(failure).message);
      setBusy(false);
      return;
    }
    const needsAuthorization =
      saved.status === 'ACCEPTED' && !!saved.activation?.paymentAuthorization;
    if (!needsAuthorization) {
      setBusy(false);
      onFinished({
        accepted: saved,
        authorized: true,
        message: 'You accepted the updated financial terms.',
      });
      return;
    }
    if (!reuse) {
      setBusy(false);
      onFinished({
        accepted: saved,
        authorized: false,
        message:
          'You accepted the updated financial terms. Authorize a payment method to put them into effect.',
      });
      return;
    }
    try {
      const result = await api.command<{ status: string }>(
        'BOOTH_PAYMENT_RENEW',
        {
          ...holderInput,
          vendorId: Number(holder.vendorId),
          consentHash: preview!.consentHash,
          agreementHash: preview!.agreementHash,
          authorize: true,
          cardHolder: true,
        },
      );
      if (result?.status !== 'AUTHORIZED') throw new Error('NOT_AUTHORIZED');
      onFinished({
        accepted: saved,
        authorized: true,
        message:
          'You accepted the updated financial terms and authorized your saved card for them.',
      });
    } catch (failure) {
      const unavailable =
        safeError(failure).code === 'BOOTH_CARD_RENEWAL_UNAVAILABLE';
      setReplaceCard(unavailable);
      setError(
        unavailable
          ? 'Your acceptance has been saved. This card can no longer be used. Authorize another payment method to finish.'
          : `We couldn't authorize your saved payment method. Your acceptance has been saved. ${boothCardError(failure) === boothCardError(undefined) ? 'Please try again.' : boothCardError(failure)}`,
      );
    } finally {
      setBusy(false);
    }
  }
  const partial = !!accepted && !!error;
  const [replaceCard, setReplaceCard] = useState(false);
  return (
    <Dialog
      open
      title="Accept financial terms"
      busy={busy}
      className="farmstand-controls"
      onClose={() => {
        if (busy) return;
        if (accepted)
          onFinished({
            accepted,
            authorized: false,
            message:
              'You accepted the updated financial terms. Authorize a payment method to put them into effect.',
          });
        else onClose();
      }}
      actions={
        !replaceCard && (
          <FarmstandButton
            loading={busy}
            disabled={
              preview === undefined || (reuse && (!authorize || !cardHolder))
            }
            onClick={() => void submit()}
          >
            {partial
              ? 'Retry authorization'
              : reuse
                ? 'Accept and authorize'
                : 'Accept terms'}
          </FarmstandButton>
        )
      }
    >
      {preview === undefined ? (
        <Spinner label="Checking your payment method" />
      ) : (
        <>
          <p>
            You agreed to the Fees &amp; Taxes and the Terms &amp; Conditions
            for these updated terms. Your previous terms stay in effect until
            these terms are accepted and payment is authorized.
          </p>
          {reuse ? (
            <>
              <p>
                Your saved card can be used for these terms:{' '}
                <strong>{cardLabel(preview!.current!.card)}</strong>. Your
                acceptance and your payment authorization are recorded
                separately.
              </p>
              <div className="financial-terms-accept">
                <label>
                  <Checkbox
                    checked={authorize}
                    disabled={busy || !!accepted}
                    onChange={(event) => setAuthorize(event.target.checked)}
                  />
                  <span className="booth-card-disclosure">
                    {preview!.disclosure}
                  </span>
                </label>
                <label>
                  <Checkbox
                    checked={cardHolder}
                    disabled={busy || !!accepted}
                    onChange={(event) => setCardHolder(event.target.checked)}
                  />
                  <span>{preview!.cardHolderConfirmation}</span>
                </label>
              </div>
            </>
          ) : (
            <p>
              After you accept, you will be asked to authorize a payment method
              for these terms.
            </p>
          )}
          <p className="financial-terms-note">{boothCardDevelopmentNote}</p>
        </>
      )}
      {error && <Alert severity={partial ? 'warning' : 'error'}>{error}</Alert>}
    </Dialog>
  );
}
