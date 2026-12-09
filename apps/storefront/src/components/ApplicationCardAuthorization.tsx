import { useEffect, useState } from 'react';
import { AppError } from '@market/api';
import {
  Alert,
  BoothCardAuthorizationDialog,
  boothCardError,
  Button,
  LoadingSkeleton,
  type BoothCardOffer,
  type BoothCardSetup,
} from '@market/ui';

/** The verified card for one pending application, bound to the exact reviewed offer and submission key. */
export type ApplicationCard = {
  attemptId: string;
  offerHash: string;
  binding: string;
  card: { brand: string; last4: string } | null;
};

type Offer = BoothCardOffer & {
  canAuthorize: boolean;
  reusableCard?: { brand: string; last4: string } | null;
  verified?: {
    attemptId: string;
    card: { brand: string; last4: string };
  } | null;
};

/** Posts one pending-application payment action through the storefront applicant proxy. */
async function pendingCommand<T>(
  action: string,
  input: Record<string, unknown>,
): Promise<T> {
  const response = await fetch('/api/applicant-applications', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, input }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new AppError('validation', result.code);
  return result as T;
}

/**
 * Phase D.1 Booth & fees card step. Automatic-payment markets need the business owner's verified saved-card
 * authorization before an owner-accepted application can be submitted; the server rejects a submission without it.
 * Nothing is charged here.
 */
export function ApplicationCardAuthorization({
  input,
  offerHash,
  binding,
  value,
  onChange,
}: {
  /** Application, selection and key (draftId or submissionKey) the server re-quotes and binds to. */
  input: Record<string, unknown>;
  offerHash: string;
  binding: string;
  value: ApplicationCard | null;
  onChange: (card: ApplicationCard | null) => void;
}) {
  const [loaded, setLoaded] = useState<{
    key: string;
    offer?: Offer;
    error?: string;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [reuseSavedCard, setReuseSavedCard] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const request = JSON.stringify({ ...input, offerHash });
  const loadKey = `${request}
${binding}`;
  // Only the result for the current request and binding counts; anything older reads as loading.
  const offer = loaded?.key === loadKey ? (loaded.offer ?? null) : null;
  const loadError = loaded?.key === loadKey ? (loaded.error ?? '') : '';
  useEffect(() => {
    let active = true;
    void pendingCommand<Offer>('APPLICATION_PAYMENT_OFFER', JSON.parse(request))
      .then((result) => {
        if (!active) return;
        setLoaded({ key: loadKey, offer: result });
        // A card verified earlier for these exact terms and this application is reused.
        if (result.verified)
          onChange({
            attemptId: result.verified.attemptId,
            offerHash,
            binding,
            card: result.verified.card,
          });
      })
      .catch((failure: unknown) => {
        if (active) setLoaded({ key: loadKey, error: boothCardError(failure) });
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey, loadAttempt]);
  const current =
    value && value.offerHash === offerHash && value.binding === binding
      ? value
      : null;
  const base = JSON.parse(request) as Record<string, unknown>;
  return (
    <section className="financial-terms-section" aria-label="Payment method">
      <h3>Payment method</h3>
      <p>
        {current
          ? 'Your card will not be charged when you submit this application.'
          : 'Authorize a payment method before submitting. Your card will not be charged when you submit this application.'}
      </p>
      {loadError && (
        <>
          <Alert severity="error">{loadError}</Alert>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setLoaded(null);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            Retry payment setup
          </Button>
        </>
      )}
      {!offer && !loadError && (
        <LoadingSkeleton
          variant="detail"
          rows={2}
          label="Preparing card authorization"
        />
      )}
      {offer && !offer.canAuthorize && (
        <Alert severity="info">
          Only the business owner can authorize a card.
        </Alert>
      )}
      {offer?.canAuthorize &&
        (current ? (
          <p role="status">
            Card authorized
            {current.card
              ? `: ${current.card.brand} ending in ${current.card.last4}`
              : ''}
            . It is saved with this application when you submit.
          </p>
        ) : (
          <>
            {offer.reusableCard && (
              <Button
                type="button"
                onClick={() => {
                  setReuseSavedCard(true);
                  setOpen(true);
                }}
              >
                Use saved {offer.reusableCard.brand} card ending in{' '}
                {offer.reusableCard.last4}
              </Button>
            )}
            <Button
              type="button"
              variant={offer.reusableCard ? 'secondary' : 'primary'}
              onClick={() => {
                setReuseSavedCard(false);
                setOpen(true);
              }}
            >
              {offer.reusableCard ? 'Add a card' : 'Authorize payment method'}
            </Button>
          </>
        ))}
      {current && offer?.canAuthorize && (
        <Button
          type="button"
          variant="tertiary"
          onClick={() => {
            setReuseSavedCard(false);
            setOpen(true);
          }}
        >
          Use a different card
        </Button>
      )}
      {open && offer && (
        <BoothCardAuthorizationDialog
          offer={offer}
          renew={
            reuseSavedCard
              ? async (consents) => {
                  const result = await pendingCommand<{
                    status: string;
                    attemptId: string;
                    card: ApplicationCard['card'];
                  }>('APPLICATION_PAYMENT_RENEW', {
                    ...base,
                    consentHash: offer.consentHash,
                    agreementHash: offer.agreementHash,
                    ...consents,
                  });
                  if (result.status === 'VERIFIED')
                    onChange({
                      attemptId: result.attemptId,
                      offerHash,
                      binding,
                      card: result.card,
                    });
                  return result;
                }
              : undefined
          }
          start={(consents) =>
            pendingCommand<BoothCardSetup>('APPLICATION_PAYMENT_START', {
              ...base,
              consentHash: offer.consentHash,
              agreementHash: offer.agreementHash,
              ...consents,
            })
          }
          finish={(attemptId) =>
            pendingCommand<{
              status: string;
              card?: { brand: string; last4: string } | null;
            }>('APPLICATION_PAYMENT_FINISH', {
              ...base,
              consentHash: offer.consentHash,
              agreementHash: offer.agreementHash,
              attemptId,
            }).then((result) => {
              if (result.status === 'VERIFIED')
                onChange({
                  attemptId,
                  offerHash,
                  binding,
                  card: result.card ?? null,
                });
              return result;
            })
          }
          cancel={(attemptId) =>
            pendingCommand('APPLICATION_PAYMENT_CANCEL', {
              ...base,
              attemptId,
            })
          }
          close={() => setOpen(false)}
          completed={() => setOpen(false)}
        />
      )}
    </section>
  );
}
