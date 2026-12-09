import { useCallback, useEffect, useState } from 'react';
import type { ApplicantApplicationsApi } from '@market/api';
import {
  Alert,
  BoothCardAuthorizationDialog,
  boothCardDevelopmentNote,
  boothCardError,
  Dialog,
  Dropdown,
  type BoothCardOffer,
  type BoothCardSetup,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { ReadState, useRead } from './common';
import { Panel } from './application-detail';

type Authorization = {
  version: number;
  card: { brand: string; last4: string; expMonth: number; expYear: number };
  authorizedAt: string;
  endReason: 'WITHDRAWN' | 'REPLACED' | 'INVALIDATED' | null;
};
type PaymentMethodView = {
  canManage: boolean;
  needsAttention?: boolean;
  /** The saved card is still valid; the owner only needs to consent to the current terms again. */
  renewable?: boolean;
  current?: Authorization | null;
  history?: Authorization[];
  offer?: BoothCardOffer | null;
};

type PaymentMethodProps = {
  api: ApplicantApplicationsApi;
  id: string;
  vendorId: string;
  agreementRevision: number;
  /**
   * Content hash of terms the owner has just accepted that still need payment authorization. When the
   * panel's offer is for exactly those terms, it opens the card (or consent renewal) dialog once.
   */
  autoOpen?: string;
  /** Called once the auto-open request has been acted on, so it is never repeated. */
  onAutoOpenHandled?: () => void;
  /**
   * Called after an authorization is saved, renewed or withdrawn, so the page re-reads the agreements
   * those commands activate or end (the server activates accepted terms in the same transaction).
   */
  onAuthorized?: () => void;
  /** Membership page: collapsed unless the card needs the owner's attention. */
  collapsible?: boolean;
};

/** Stripe reports lowercase brand codes ("visa", "mastercard"). */
function cardBrand(brand: string) {
  return brand ? brand[0]!.toUpperCase() + brand.slice(1) : 'Card';
}

/** Membership-held authorization. Kept as the existing export for membership consumers. */
export function MembershipPaymentMethod(props: PaymentMethodProps) {
  return <BoothPaymentMethod {...props} holder="membership" />;
}

/** Application-held authorization: an owner-accepted application whose membership is not yet verified. */
export function ApplicationPaymentMethod(props: PaymentMethodProps) {
  return <BoothPaymentMethod {...props} holder="application" />;
}

/**
 * Owner-only saved-card authorization for one holder, over the shared Booth card dialog. Staff see nothing:
 * the server returns `canManage: false` for anyone but the authenticated business owner.
 */
function BoothPaymentMethod({
  api,
  id,
  vendorId,
  agreementRevision,
  holder,
  autoOpen,
  onAutoOpenHandled,
  onAuthorized,
  collapsible = false,
}: PaymentMethodProps & { holder: 'membership' | 'application' }) {
  const command = useCallback(
    <T,>(action: string, data = {}) =>
      api.command<T>(`BOOTH_PAYMENT_${action}`, {
        ...(holder === 'membership'
          ? { membershipId: Number(id) }
          : { submissionId: Number(id) }),
        vendorId: Number(vendorId),
        ...data,
      }),
    [api, id, vendorId, holder],
  );
  const load = useCallback(
    () => command<PaymentMethodView | null>('READ'),
    [command],
  );
  const view = useRead(
    `${holder}-payment:${vendorId}:${id}:${agreementRevision}`,
    load,
  );
  const [open, setOpen] = useState<'setup' | 'renew' | 'withdraw'>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const data = view.data;
  // After acceptance, open the existing dialog for the newly accepted terms only. A stale read still offers
  // the previous terms, so the hash must match. Closing the dialog leaves the button and the urgent request.
  const autoTarget =
    autoOpen && data?.offer?.agreementHash === autoOpen ? autoOpen : undefined;
  const [autoOpened, setAutoOpened] = useState<string>();
  if (data && autoTarget && autoTarget !== autoOpened) {
    setAutoOpened(autoTarget);
    if (!data.current || data.needsAttention)
      setOpen(data.renewable ? 'renew' : 'setup');
  }
  useEffect(() => {
    if (autoTarget) onAutoOpenHandled?.();
  }, [autoTarget, onAutoOpenHandled]);
  if (data === null || data?.canManage === false) return null;
  const current = data?.current;
  const offer = data?.offer;
  const finished = (message: string) => {
    setNotice(message);
    view.refresh();
    onAuthorized?.();
  };
  return (
    <>
      <Panel
        icon={{ farmstand: 'tag' }}
        title="Payment method"
        collapsible={collapsible}
        // Opens when the card needs the owner, and again to show a result.
        openKey={
          [
            data &&
              (data.needsAttention || (offer && !current)) &&
              `attention:${offer?.consentHash ?? ''}`,
            notice,
          ]
            .filter(Boolean)
            .join('|') || undefined
        }
        closedSummary={
          data &&
          (current
            ? `${cardBrand(current.card.brand)} ending in ${current.card.last4}, expires ${current.card.expMonth}/${current.card.expYear}`
            : 'No card authorized')
        }
      >
        <div className="booth-fees-body farmstand-controls">
          <ReadState
            loading={view.loading}
            error={view.error}
            retry={view.refresh}
          />
          {data && (
            <>
              <p>
                Your market collects booth fees from the authorized card for the
                participation your agreement covers. {boothCardDevelopmentNote}
              </p>
              {current && (
                <p>
                  {`${cardBrand(current.card.brand)} ending in ${current.card.last4}, expires ${current.card.expMonth}/${current.card.expYear}`}
                </p>
              )}
              {data.needsAttention && (
                <Alert severity="warning">
                  {data.renewable
                    ? 'Your booth fee terms changed. Renew this authorization to keep automatic payments; your saved card can be reused.'
                    : 'This authorization no longer covers your current booth fee terms. Authorize a card again.'}
                </Alert>
              )}
              {notice && <Alert severity="success">{notice}</Alert>}
              {error && !open && <Alert severity="error">{error}</Alert>}
              {!offer && (
                <p>
                  Card setup is unavailable. You need accepted booth fee terms
                  that use automatic payments and a market that can accept card
                  payments.
                </p>
              )}
              {(offer || current) && (
                <div className="application-detail-panel-actions">
                  {offer && data.renewable && (
                    <FarmstandButton onClick={() => setOpen('renew')}>
                      Renew authorization
                    </FarmstandButton>
                  )}
                  {offer && (
                    <FarmstandButton
                      variant={data.renewable ? 'secondary' : undefined}
                      onClick={() => setOpen('setup')}
                    >
                      {current ? 'Replace card' : 'Authorize payment method'}
                    </FarmstandButton>
                  )}
                  {current && (
                    <FarmstandButton
                      variant="destructive-outline"
                      onClick={() => setOpen('withdraw')}
                    >
                      Stop automatic payments
                    </FarmstandButton>
                  )}
                </div>
              )}
              {!!data.history?.length && (
                <Dropdown label="Authorization history">
                  <ul>
                    {data.history.map((entry) => (
                      <li key={entry.version}>
                        {new Date(entry.authorizedAt).toLocaleDateString()} ·{' '}
                        {cardBrand(entry.card.brand)} ending in{' '}
                        {entry.card.last4}
                        {entry.endReason &&
                          ` · ${entry.endReason.toLowerCase()}`}
                      </li>
                    ))}
                  </ul>
                </Dropdown>
              )}
            </>
          )}
        </div>
      </Panel>
      {/* Outside the panel body, so they open while the panel is collapsed. */}
      {(open === 'setup' || open === 'renew') && offer && (
        <BoothCardAuthorizationDialog
          key={`${open}:${offer.consentHash}`}
          offer={offer}
          start={(consents) =>
            command<BoothCardSetup>('START', {
              consentHash: offer.consentHash,
              agreementHash: offer.agreementHash,
              ...consents,
            })
          }
          finish={(attemptId) =>
            command<{ status: string }>('FINISH', {
              consentHash: offer.consentHash,
              agreementHash: offer.agreementHash,
              attemptId,
            })
          }
          cancel={(attemptId) => command('CANCEL', { attemptId })}
          renew={
            open === 'renew'
              ? (consents) =>
                  command<{ status: string }>('RENEW', {
                    consentHash: offer.consentHash,
                    agreementHash: offer.agreementHash,
                    ...consents,
                  })
              : undefined
          }
          close={() => setOpen(undefined)}
          completed={() => {
            setOpen(undefined);
            finished(
              open === 'renew'
                ? 'Automatic payment authorization renewed.'
                : 'Payment method authorized.',
            );
          }}
        />
      )}
      {open === 'withdraw' && (
        <Dialog
          open
          title="Stop automatic payments?"
          busy={busy}
          onClose={() => {
            setOpen(undefined);
            setError('');
          }}
          className="farmstand-controls"
          actions={
            <FarmstandButton
              variant="destructive-outline"
              loading={busy}
              onClick={() => {
                setBusy(true);
                setError('');
                void command('WITHDRAW')
                  .then(() => {
                    setOpen(undefined);
                    finished('Automatic payment authorization withdrawn.');
                  })
                  .catch((failure: unknown) =>
                    setError(boothCardError(failure)),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Stop automatic payments
            </FarmstandButton>
          }
        >
          <p>
            This stops new saved-card payments. Your market participation and
            invoices stay in place. Pay any outstanding invoices separately.
          </p>
          {error && <Alert severity="error">{error}</Alert>}
        </Dialog>
      )}
    </>
  );
}
