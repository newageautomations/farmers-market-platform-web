import { useEffect, useRef, useState } from 'react';
import { safeError, type FinancialTerms } from '@market/api';
import { Alert, Button, Checkbox, Dialog, Dropdown } from './index';
import { FinancialTermsSummary } from './FinancialTerms';
import {
  loadStripeSdk,
  type StripeCard,
  type StripeClient,
} from './stripe-card';

/**
 * Saved-card authorization for market-initiated booth fee collection (Phase D.1).
 *
 * Extracted from the vendor membership payment-method dialog so the vendor dashboard (membership and application
 * holders) and the storefront application Booth & fees step share one consent and Stripe Card Element flow. The
 * caller supplies the server commands; this component never decides eligibility or computes amounts.
 */
export type BoothCardOffer = {
  consentHash: string;
  agreementHash: string;
  disclosure: string;
  cardHolderConfirmation: string;
  terms?: FinancialTerms;
};
export type BoothCardSetup = {
  attemptId: string;
  status: string;
  clientSecret?: string;
  publishableKey: string;
  connectedAccount: string;
};
type Consents = { authorize: true; cardHolder: true };
/** Final status from the server: AUTHORIZED (held) or VERIFIED (pending application, bound on submit). */
export type BoothCardResult = { status: string; attemptId?: string };

export const boothCardDevelopmentNote =
  'Authorizing a card does not make a payment. Under your accepted terms, the market may collect eligible fees manually or automatically according to its configured payment schedule.';

export function boothCardError(failure: unknown) {
  const error = safeError(failure);
  switch (error.code) {
    case 'FINANCIAL_RECENT_SIGN_IN_REQUIRED':
      return 'Sign in again with your credentials to authorize a payment method.';
    case 'BOOTH_CARD_TERMS_CHANGED':
    case 'FINANCIAL_OFFER_CHANGED':
      return 'Your payment terms changed. Reopen payment setup to review the new terms.';
    case 'BOOTH_CARD_SETUP_EXPIRED':
      return 'This setup expired. Close it and start again.';
    case 'BOOTH_CARD_SETUP_UNAVAILABLE':
      return 'This market cannot save a payment method right now.';
    case 'BOOTH_CARD_RENEWAL_UNAVAILABLE':
      return 'Your saved card cannot be reused. Authorize a card again.';
    case 'APPLICATION_ALREADY_SUBMITTED':
      return 'This application was already submitted. Reload to see its status.';
    default:
      return 'Payment setup could not be completed. Try again.';
  }
}

export function BoothCardAuthorizationDialog({
  offer,
  start,
  finish,
  cancel,
  renew,
  close,
  completed,
  title = 'Authorize a payment method',
}: {
  offer: BoothCardOffer;
  start: (consents: Consents) => Promise<BoothCardSetup>;
  finish: (attemptId: string) => Promise<BoothCardResult>;
  cancel: (attemptId: string) => Promise<unknown>;
  /** Renewed consent for the same, still-valid saved card. No card entry. */
  renew?: (consents: Consents) => Promise<BoothCardResult>;
  close: () => void;
  completed: (result: BoothCardResult) => void;
  title?: string;
}) {
  const [authorize, setAuthorize] = useState(false);
  const [cardHolder, setCardHolder] = useState(false);
  const [setup, setSetup] = useState<BoothCardSetup>();
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [stripeConfirmed, setStripeConfirmed] = useState(false);
  const [error, setError] = useState('');
  const mount = useRef<HTMLDivElement>(null);
  const hosted = useRef<{ stripe: StripeClient; card: StripeCard } | null>(
    null,
  );
  useEffect(() => {
    if (!setup?.clientSecret) return;
    let disposed = false;
    let card: StripeCard | undefined;
    void loadStripeSdk()
      .then((factory) => {
        if (disposed || !mount.current) return;
        const stripe = factory(setup.publishableKey, {
          stripeAccount: setup.connectedAccount,
        });
        card = stripe
          .elements()
          .create('card', { disableLink: true, hidePostalCode: false });
        card.on('change', (event) => {
          if (!disposed) setComplete(event.complete);
        });
        card.mount(mount.current);
        hosted.current = { stripe, card };
      })
      .catch(() => {
        if (!disposed)
          setError(
            'Secure card entry could not load. Close this window and try again.',
          );
      });
    return () => {
      disposed = true;
      card?.destroy();
      hosted.current = null;
    };
  }, [setup]);
  const done = (result: BoothCardResult) =>
    result.status === 'AUTHORIZED' || result.status === 'VERIFIED';
  async function advance() {
    setBusy(true);
    setError('');
    try {
      const consents = { authorize: true, cardHolder: true } as const;
      if (renew) {
        const result = await renew(consents);
        if (done(result)) completed(result);
        else setError(boothCardError(undefined));
        return;
      }
      if (!setup) {
        const attempt = await start(consents);
        if (!attempt.clientSecret && attempt.status !== 'VERIFIED')
          throw new Error('BOOTH_CARD_SETUP_EXPIRED');
        setSetup(attempt);
        return;
      }
      if (setup.status !== 'VERIFIED' && !stripeConfirmed) {
        const field = hosted.current;
        if (!field || !setup.clientSecret || !complete) return;
        // Stripe runs any bank authentication (3D Secure) challenge here.
        const result = await field.stripe.confirmCardSetup(setup.clientSecret, {
          payment_method: { card: field.card },
        });
        if (result.error) {
          setError(
            'Check your card details and complete any authentication requested by your bank.',
          );
          return;
        }
        setStripeConfirmed(true);
      }
      const result = await finish(setup.attemptId);
      if (done(result)) completed({ ...result, attemptId: setup.attemptId });
      else {
        if (result.status === 'FAILED' || result.status === 'REQUIRES_ACTION')
          setStripeConfirmed(false);
        setError(
          'Card setup is incomplete. Complete your bank’s authentication and try again.',
        );
      }
    } catch (failure) {
      setError(boothCardError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function dismiss() {
    if (!setup) {
      close();
      return;
    }
    setBusy(true);
    try {
      await cancel(setup.attemptId);
      close();
    } catch (failure) {
      setError(boothCardError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title={renew ? 'Renew automatic payment authorization' : title}
      busy={busy}
      onClose={() => void dismiss()}
      actions={
        <Button
          type="button"
          loading={busy}
          disabled={
            setup
              ? !complete && !stripeConfirmed && setup.status !== 'VERIFIED'
              : !authorize || !cardHolder
          }
          onClick={() => void advance()}
        >
          {renew
            ? 'Renew with saved card'
            : setup
              ? 'Save and authorize card'
              : 'Continue to secure card entry'}
        </Button>
      }
    >
      {offer.terms && (
        <Dropdown label="Review covered dates and fees">
          <FinancialTermsSummary terms={offer.terms} showParties />
        </Dropdown>
      )}
      {!setup && (
        <div className="financial-terms-accept">
          <label>
            <Checkbox
              checked={authorize}
              onChange={(event) => setAuthorize(event.target.checked)}
            />
            <span className="booth-card-disclosure">{offer.disclosure}</span>
          </label>
          <label>
            <Checkbox
              checked={cardHolder}
              onChange={(event) => setCardHolder(event.target.checked)}
            />
            <span>{offer.cardHolderConfirmation}</span>
          </label>
        </div>
      )}
      {setup?.clientSecret && (
        <div aria-label="Secure card details" ref={mount} />
      )}
      <p className="financial-terms-note">{boothCardDevelopmentNote}</p>
      {error && <Alert severity="error">{error}</Alert>}
    </Dialog>
  );
}
