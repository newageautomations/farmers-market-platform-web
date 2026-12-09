import { useId, useState } from 'react';
import {
  agreementStatusLabel,
  isPerUnitTerms,
  safeError,
  usesSavedCard,
  type ApplicantApplicationDetail,
  type ApplicantApplicationsApi,
  type FinancialAgreementView,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  Dropdown,
  FinancialAgreementDropdown,
  FinancialTermsChanges,
  FinancialTermsSummary,
  Textarea,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import type { StatusTone } from '@market/ui/presentation';
import { formatMoney } from '@market/config';
import '@market/ui/financial-terms.css';
import { Panel, VendorLink } from './application-detail';
import { useBoothFeesAnchor } from './membership-agreements';
import { ApplicationPaymentMethod } from './MembershipPaymentMethod';
import {
  AcceptFinancialTermsDialog,
  type PaymentHolder,
} from './AcceptFinancialTerms';

/**
 * Phase C vendor view of an application's booth fees (`#booth-fees`): the
 * agreement in effect and any fees awaiting the business owner, who alone can
 * accept or decline them. Composes the shared Panel, Dropdown, Dialog and
 * FinancialTerms components; acceptance is checked again by the server.
 */
const tones: Record<FinancialAgreementView['status'], StatusTone> = {
  PROPOSED: 'warning',
  ACCEPTED: 'info',
  EFFECTIVE: 'success',
  DECLINED: 'danger',
  SUPERSEDED: 'neutral',
  VOID: 'neutral',
  CANCELLED: 'neutral',
};
export function AgreementStatusBadge({
  status,
  activation,
}: {
  status: FinancialAgreementView['status'];
  /** For ACCEPTED terms: what they still wait for before taking effect. */
  activation?: FinancialAgreementView['activation'];
}) {
  return (
    <Badge
      tone={
        status === 'ACCEPTED' && activation?.paymentAuthorization
          ? 'warning'
          : tones[status]
      }
    >
      {agreementStatusLabel({ status, activation })}
    </Badge>
  );
}

export function ApplicationBoothFees({
  detail,
  api,
  onChanged,
}: {
  detail: ApplicantApplicationDetail;
  api: ApplicantApplicationsApi;
  onChanged: () => void;
}) {
  const historyOnly =
    new URLSearchParams(window.location.search).get('section') ===
    'agreement-history';
  const financial = detail.financial;
  const shown =
    !!financial &&
    (historyOnly
      ? !!financial.versions.length
      : financial.arrangement === 'AUTOMATIC_PAYMENTS' &&
        (!!financial.booth || !!financial.versions.length));
  // Set once by a successful acceptance that still needs payment authorization, then consumed by the
  // payment panel when it has loaded the newly accepted terms. Never persisted, so it never reopens.
  const [authorizeAccepted, setAuthorizeAccepted] = useState<string>();
  useBoothFeesAnchor(shown);
  if (!shown) return null;
  // Until the membership is verified, the application itself holds the saved-card authorization.
  const unverified = detail.onboarding?.consentVerified !== true;
  const applicationHeld =
    !historyOnly &&
    unverified &&
    usesSavedCard(financial?.current?.terms) &&
    ['ACCEPTED', 'EFFECTIVE'].includes(financial!.current!.status);
  return (
    <div id="booth-fees">
      <VendorBoothFees
        detail={detail}
        api={api}
        onChanged={onChanged}
        onAccepted={setAuthorizeAccepted}
        historyOnly={historyOnly}
        paymentHolder={
          unverified
            ? {
                kind: 'application',
                id: String(detail.id),
                vendorId: String(detail.vendorId),
              }
            : undefined
        }
      />
      {applicationHeld && (
        <ApplicationPaymentMethod
          api={api}
          id={String(detail.id)}
          vendorId={String(detail.vendorId)}
          agreementRevision={financial.current!.id}
          autoOpen={authorizeAccepted}
          onAutoOpenHandled={() => setAuthorizeAccepted(undefined)}
          onAuthorized={onChanged}
        />
      )}
    </div>
  );
}

export function VendorBoothFees({
  detail,
  api,
  onChanged,
  title = 'Booth fees',
  membership = false,
  membershipSeries = false,
  historyOnly = false,
  collapsible = false,
  onAccepted,
  paymentHolder,
}: {
  detail: Pick<
    ApplicantApplicationDetail,
    | 'id'
    | 'financial'
    | 'financialAcceptance'
    | 'vendorChannelId'
    | 'definition'
  >;
  api: ApplicantApplicationsApi;
  onChanged: () => void;
  title?: string;
  membership?: boolean;
  /** Membership-backed agreement series: `detail.id` is the membership id. */
  membershipSeries?: boolean;
  historyOnly?: boolean;
  /**
   * Membership page: the card is collapsed unless a proposal awaits the
   * owner, and its body uses the compact Farmstand controls.
   */
  collapsible?: boolean;
  /**
   * Called once after the owner's acceptance succeeds and the accepted terms still need payment
   * authorization, with their content hash, so the page can open the payment dialog for exactly those terms.
   */
  onAccepted?: (agreementHash: string) => void;
  /**
   * Phase G.3: who holds the saved card. With it, accepting per-unit terms
   * opens one dialog that also authorizes the saved card when it can be reused.
   */
  paymentHolder?: PaymentHolder;
}) {
  const f = detail.financial;
  const acceptance = detail.financialAcceptance;
  const current = historyOnly ? null : (f?.current ?? null);
  const zone = detail.definition.schedule?.timeZone;
  const reasonId = useId();
  const historyId = useId();
  const [historyOpen, setHistoryOpen] = useState(historyOnly);
  // Each agreement is bound to the exact proposal it was given for, so a
  // revised proposal needs both again.
  const [feesAgreedHash, setFeesAgreedHash] = useState(''),
    [termsAgreedHash, setTermsAgreedHash] = useState(''),
    [declining, setDeclining] = useState(false),
    [reason, setReason] = useState(''),
    [pendingAction, setPendingAction] = useState(false),
    [accepting, setAccepting] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState<{
      text: string;
      /** Asks for payment authorization: hidden once nothing awaits it. */
      authorization?: boolean;
    }>();
  if (
    !f ||
    (historyOnly
      ? !f.versions.length
      : f.arrangement !== 'AUTOMATIC_PAYMENTS' ||
        (!f.booth && !f.versions.length))
  )
    return null;
  const pendingTerms = f.pending?.terms;
  const pending =
    historyOnly ||
    (pendingTerms &&
      !isPerUnitTerms(pendingTerms) &&
      pendingTerms.additionalChargeScope?.includesOccurrence)
      ? null
      : f.pending;
  const perUnit = !!pending && isPerUnitTerms(pending.terms);
  const feesLabel = perUnit ? 'financial terms' : 'booth fees';
  const awaiting = historyOnly ? null : (f.awaiting ?? null);
  const historical = f.versions.filter(
    ({ id }) => id !== current?.id && id !== pending?.id && id !== awaiting?.id,
  );
  const offerKey = pending && `${pending.id}:${pending.contentHash}`;
  const feesAgreed = !!pending && feesAgreedHash === offerKey;
  const termsAgreed = !!pending && termsAgreedHash === offerKey;
  // Per-unit terms use their own acceptance wording version.
  const supportedVersion = perUnit
    ? acceptance?.perUnitVersion
    : acceptance?.version;
  const canAccept =
    feesAgreed &&
    termsAgreed &&
    pending?.terms.acceptance.version === supportedVersion;
  const awaitingAuthorization =
    !!awaiting ||
    (current?.status === 'ACCEPTED' &&
      !!current.activation?.paymentAuthorization);
  const clearAgreements = () => {
    setFeesAgreedHash('');
    setTermsAgreedHash('');
  };
  function decide(
    action: 'ACCEPT_FINANCIAL_TERMS' | 'DECLINE_FINANCIAL_TERMS',
  ) {
    if (
      !pending ||
      pendingAction ||
      acceptance?.role !== 'OWNER' ||
      (action === 'ACCEPT_FINANCIAL_TERMS' && !canAccept)
    )
      return;
    setPendingAction(true);
    setError('');
    void send(action)
      .then((result) => {
        setDeclining(false);
        setReason('');
        clearAgreements();
        const authorizationNeeded =
          action === 'ACCEPT_FINANCIAL_TERMS' &&
          result?.status === 'ACCEPTED' &&
          !!result.activation?.paymentAuthorization;
        setNotice(
          action === 'ACCEPT_FINANCIAL_TERMS'
            ? authorizationNeeded
              ? {
                  text: `You accepted these ${feesLabel}. Authorize a payment method to put them into effect.`,
                  authorization: true,
                }
              : { text: `You accepted these ${feesLabel}.` }
            : { text: `You declined these ${feesLabel}.` },
        );
        onChanged();
        if (authorizationNeeded) onAccepted?.(result.contentHash);
      })
      .catch(failed)
      .finally(() => setPendingAction(false));
  }
  function failed(failure: unknown) {
    const safe = safeError(failure);
    setError(safe.message);
    if (
      [
        'FINANCIAL_OFFER_CHANGED',
        'FINANCIAL_OFFER_NOT_PENDING',
        'AUTOMATIC_PAYMENT_ARRANGEMENT_REQUIRED',
      ].includes(safe.code ?? '')
    ) {
      clearAgreements();
      onChanged();
    }
  }
  /** One acceptance or decline command for the reviewed proposal. */
  function send(action: 'ACCEPT_FINANCIAL_TERMS' | 'DECLINE_FINANCIAL_TERMS') {
    if (!pending)
      return Promise.reject(new Error('FINANCIAL_OFFER_NOT_PENDING'));
    const command = membershipSeries
      ? action === 'ACCEPT_FINANCIAL_TERMS'
        ? 'ACCEPT_MEMBERSHIP_FINANCIAL_TERMS'
        : 'DECLINE_MEMBERSHIP_FINANCIAL_TERMS'
      : action;
    return api.command<FinancialAgreementView>(command, {
      ...(membershipSeries ? { membershipId: detail.id } : { id: detail.id }),
      agreementId: pending.id,
      contentHash: pending.contentHash,
      ...(action === 'ACCEPT_FINANCIAL_TERMS'
        ? {
            acceptanceVersion: pending.terms.acceptance.version,
            feesAccepted: feesAgreed,
            termsAccepted: termsAgreed,
          }
        : { reason: reason.trim() }),
    });
  }
  return (
    <>
      <Panel
        icon={{ farmstand: 'tag' }}
        title={historyOnly ? 'Historical booth agreements' : title}
        collapsible={collapsible}
        openKey={offerKey || (awaiting ? `awaiting:${awaiting.id}` : undefined)}
        aside={
          current && (
            <AgreementStatusBadge
              status={current.status}
              activation={current.activation}
            />
          )
        }
      >
        <div
          className={`booth-fees-body${membership || collapsible ? ' farmstand-controls' : ''}`}
        >
          {notice && (!notice.authorization || awaitingAuthorization) && (
            <Alert severity="success">{notice.text}</Alert>
          )}
          {error && !declining && <Alert severity="error">{error}</Alert>}
          {!historyOnly && f.conflictingSeries && (
            <Alert severity="warning">
              Ask the market to confirm which financial terms apply to your
              membership.
            </Alert>
          )}
          {!historyOnly && f.booth && !current && !pending && (
            <p>
              Requested booth type: <strong>{f.booth.name}</strong> ·{' '}
              {f.booth.priceMinor === 0
                ? 'no booth fee'
                : `${formatMoney(f.booth.priceMinor, f.booth.currency)} per market`}
              . The market confirms fees with you.
            </p>
          )}
          {current && (
            <>
              {isPerUnitTerms(current.terms) ? (
                <p>
                  {current.status === 'EFFECTIVE'
                    ? 'These financial terms are in effect.'
                    : current.activation?.paymentAuthorization
                      ? 'You accepted these financial terms. They take effect once the business owner authorizes a payment method.'
                      : 'You accepted these financial terms. They take effect if the market approves your application.'}{' '}
                  Prices apply to each booth and rental item you are assigned.
                </p>
              ) : (
                <p>
                  {current.status === 'EFFECTIVE'
                    ? 'These booth fees are in effect.'
                    : current.activation?.paymentAuthorization
                      ? current.activation.marketApproval
                        ? 'You accepted these booth fees. They take effect once the market approves your application and the business owner authorizes a payment method.'
                        : 'You accepted these booth fees. They take effect once the business owner authorizes a payment method.'
                      : 'You accepted these booth fees. They take effect if the market approves your application.'}{' '}
                  {current.terms.boothLimit?.allowanceMinor
                    ? 'Your expected price is '
                    : 'Your price is '}
                  {formatMoney(
                    current.terms.totals.perOccurrenceMinor,
                    current.currency,
                  )}{' '}
                  per market.
                </p>
              )}
              <Dropdown label="Your agreed fees and terms">
                <FinancialTermsSummary
                  terms={current.terms}
                  timeZone={zone}
                  pricing="per-market"
                  showScope
                />
                <p className="financial-terms-note">
                  {current.terms.acceptance.paymentAuthorization}
                </p>
              </Dropdown>
              {!isPerUnitTerms(current.terms) && !current.terms.scope && (
                <Dropdown label="Original agreement wording">
                  <p>{current.terms.onlinePaymentFee.description}</p>
                  <p>{current.terms.acceptance.text}</p>
                </Dropdown>
              )}
            </>
          )}
          {awaiting && (
            <section
              className="booth-fees-pending"
              aria-label="Revised booth fees awaiting payment authorization"
            >
              <h3>
                Revised booth fees{' '}
                <AgreementStatusBadge
                  status={awaiting.status}
                  activation={awaiting.activation}
                />
              </h3>
              <p className="application-detail-note">
                You accepted these revised fees. Your current agreement stays in
                effect until the business owner authorizes payment for them.
              </p>
              {awaiting.diff && (
                <FinancialTermsChanges
                  diff={awaiting.diff}
                  current={current?.terms}
                  proposed={awaiting.terms}
                  currency={awaiting.currency}
                  pricing="per-market"
                />
              )}
              {(!awaiting.diff || !isPerUnitTerms(awaiting.terms)) && (
                <Dropdown label="Revised fees and terms">
                  <FinancialTermsSummary
                    terms={awaiting.terms}
                    timeZone={zone}
                    pricing="per-market"
                    showScope
                  />
                </Dropdown>
              )}
            </section>
          )}
          {pending && (
            <section
              className="booth-fees-pending"
              aria-label="Booth fees awaiting acceptance"
            >
              <h3>
                {perUnit
                  ? current
                    ? 'Updated financial terms'
                    : 'Financial terms to review'
                  : current
                    ? 'Revised booth fees'
                    : 'Booth fees to review'}{' '}
                <AgreementStatusBadge status="PROPOSED" />
              </h3>
              {pending.reason && <p>From the market: {pending.reason}</p>}
              {current && (
                <p className="application-detail-note">
                  Your current agreement stays in effect until the owner accepts
                  these {perUnit ? 'updated terms' : 'revised fees'}
                  {usesSavedCard(pending.terms) &&
                    ' and authorizes payment for them'}
                  . Declining leaves it unchanged.
                </p>
              )}
              {pending.diff && (
                <FinancialTermsChanges
                  diff={pending.diff}
                  current={current?.terms}
                  proposed={pending.terms}
                  currency={pending.currency}
                  pricing="per-market"
                />
              )}
              {acceptance?.role === 'OWNER' ? (
                <>
                  <div className="financial-terms-agreements">
                    <FinancialAgreementDropdown
                      title="Fees & Taxes"
                      label={
                        pending.terms.acceptance.feesText ??
                        'I agree to the Fees & Taxes.'
                      }
                      checked={feesAgreed}
                      disabled={pendingAction}
                      onChange={(checked) =>
                        setFeesAgreedHash(checked ? offerKey || '' : '')
                      }
                    >
                      <FinancialTermsSummary
                        terms={pending.terms}
                        timeZone={zone}
                        pricing="per-market"
                        sections="fees"
                        showScope
                      />
                    </FinancialAgreementDropdown>
                    <FinancialAgreementDropdown
                      title="Terms & Conditions"
                      label={pending.terms.acceptance.text}
                      checked={termsAgreed}
                      disabled={pendingAction}
                      onChange={(checked) =>
                        setTermsAgreedHash(checked ? offerKey || '' : '')
                      }
                    >
                      <FinancialTermsSummary
                        terms={pending.terms}
                        pricing="per-market"
                        sections="terms"
                      />
                      <p className="financial-terms-note">
                        {pending.terms.acceptance.paymentAuthorization}
                      </p>
                    </FinancialAgreementDropdown>
                  </div>
                  <div className="application-detail-panel-actions">
                    <FarmstandButton
                      disabled={!canAccept}
                      loading={pendingAction && !declining}
                      onClick={() =>
                        perUnit && paymentHolder
                          ? setAccepting(true)
                          : decide('ACCEPT_FINANCIAL_TERMS')
                      }
                    >
                      {perUnit ? 'Accept financial terms' : 'Accept booth fees'}
                    </FarmstandButton>
                    <FarmstandButton
                      variant="destructive-outline"
                      disabled={pendingAction}
                      onClick={() => setDeclining(true)}
                    >
                      Decline
                    </FarmstandButton>
                  </div>
                  {pending.terms.acceptance.version !== supportedVersion && (
                    <Alert severity="info">
                      Ask the market to send an updated proposal before you
                      accept these fees.
                    </Alert>
                  )}
                </>
              ) : (
                <>
                  <Dropdown label="Fees & Taxes">
                    <FinancialTermsSummary
                      terms={pending.terms}
                      timeZone={zone}
                      pricing="per-market"
                      sections="fees"
                      showScope
                    />
                  </Dropdown>
                  <Dropdown label="Terms & Conditions">
                    <FinancialTermsSummary
                      terms={pending.terms}
                      pricing="per-market"
                      sections="terms"
                    />
                  </Dropdown>
                  <Alert severity="info">
                    Only the business owner can accept or decline {feesLabel}.
                    {membership
                      ? ' Ask the owner to review this proposal.'
                      : ' Ask the owner to open this application.'}
                  </Alert>
                </>
              )}
            </section>
          )}
          {historical.length > 0 && (
            <>
              <FarmstandButton
                variant="tertiary"
                size="compact"
                aria-expanded={historyOpen}
                aria-controls={historyId}
                onClick={() => setHistoryOpen((open) => !open)}
              >
                {historyOpen
                  ? 'Hide agreement history'
                  : 'View agreement history'}
              </FarmstandButton>
              <div id={historyId} hidden={!historyOpen}>
                {historical.map((version) => (
                  <Dropdown
                    key={version.id}
                    label={`Agreement version ${version.versionNumber} · ${agreementStatusLabel(version)}`}
                  >
                    {version.acceptedAt && (
                      <p>
                        Accepted{' '}
                        {new Date(version.acceptedAt).toLocaleDateString()}
                      </p>
                    )}
                    <FinancialTermsSummary
                      terms={version.terms}
                      pricing="per-market"
                      historical
                      showScope
                      timeZone={zone}
                    />
                    {version.accepted && (
                      <p className="financial-terms-note">
                        {version.terms.acceptance.feesText}{' '}
                        {version.terms.acceptance.text}{' '}
                        {version.terms.acceptance.paymentAuthorization}
                      </p>
                    )}
                  </Dropdown>
                ))}
              </div>
            </>
          )}
          {f.invoices
            .filter((invoice) => invoice.status !== 'DRAFT')
            .map((invoice) => (
              <VendorLink
                key={invoice.id}
                href={`/vendor/booths?channel=${encodeURIComponent(detail.vendorChannelId ?? '')}&occurrence=${invoice.occurrenceId}&invoice=${invoice.id}`}
              >
                Invoice #{invoice.id} ·{' '}
                {formatMoney(invoice.totalMinor, invoice.currency)}
              </VendorLink>
            ))}
        </div>
      </Panel>
      <Dialog
        open={!!pending && declining}
        size="standard"
        title={
          perUnit ? 'Decline updated financial terms?' : 'Decline booth fees?'
        }
        busy={pendingAction}
        onClose={() => {
          if (!pendingAction) {
            setDeclining(false);
            setError('');
          }
        }}
        actions={
          <>
            <FarmstandButton
              variant="secondary"
              disabled={pendingAction}
              onClick={() => setDeclining(false)}
            >
              Keep reviewing
            </FarmstandButton>
            <FarmstandButton
              variant="destructive-outline"
              loading={pendingAction}
              onClick={() => decide('DECLINE_FINANCIAL_TERMS')}
            >
              {perUnit ? 'Decline terms' : 'Decline booth fees'}
            </FarmstandButton>
          </>
        }
      >
        {error && <Alert severity="error">{error}</Alert>}
        <p>
          {current
            ? perUnit
              ? 'Your current terms stay in effect. The market may contact you about the updated prices.'
              : 'Your current agreement stays in effect and your fees do not increase.'
            : 'No booth fees will be agreed for this application. The market may contact you or propose different fees.'}
        </p>
        <div className="ops-field">
          <label htmlFor={reasonId}>Reason for the market (optional)</label>
          <Textarea
            id={reasonId}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </Dialog>
      {accepting && pending && paymentHolder && (
        <AcceptFinancialTermsDialog
          api={api}
          holder={paymentHolder}
          agreement={pending}
          accept={async () => {
            if (!canAccept) throw new Error('FINANCIAL_ACCEPTANCE_REQUIRED');
            try {
              return await send('ACCEPT_FINANCIAL_TERMS');
            } catch (failure) {
              failed(failure);
              throw failure;
            }
          }}
          onClose={() => setAccepting(false)}
          onFinished={({ accepted, authorized, message }) => {
            setAccepting(false);
            clearAgreements();
            setNotice({ text: message, authorization: !authorized });
            onChanged();
            if (!authorized && accepted.status === 'ACCEPTED')
              onAccepted?.(accepted.contentHash);
          }}
        />
      )}
    </>
  );
}
