import { useEffect, useId, useState } from 'react';
import {
  agreementStatusLabels,
  isPerUnitTerms,
  safeError,
  type AdditionalChargeExpense,
  type ApplicationFinancial,
  type ApplicationSubmission,
  type BoothPricingCategory,
  type FinancialAgreementView,
  type FinancialTermsPreview,
  type MarketOperationsApi,
  type MarketOperationsData,
  type OperationsCommand,
} from '@market/api';
import {
  Alert,
  Button,
  Dialog,
  Dropdown,
  FinancialTermsChanges,
  FinancialTermsSummary,
  Input,
  Select,
  Table,
  TableBody,
  TableHead,
  Textarea,
  CheckboxOption,
} from '@market/ui';
import { FarmstandLink } from '@market/ui/farmstand';
import '@market/ui/financial-terms.css';
import { Panel } from '../../vendor/application-detail';
import { AgreementStatusBadge as AgreementStatus } from '../../vendor/application-booth-fees';
import { date } from '../common';
import { Control, moneyLabel } from './common';

/** Phase G.3: the server's review of per-unit terms for one vendor before a manager sends them. */
export type PreviewFinancialTerms = (input: {
  submissionId?: number;
  membershipId?: number;
  discounts?: Array<{ key: string; discountMinor: number }>;
}) => Promise<FinancialTermsPreview>;

export function financialTermsPreviewer(
  api: Pick<MarketOperationsApi, 'read'>,
): PreviewFinancialTerms {
  return async (input) => {
    const data = await api.read('APPLICATIONS', undefined, {
      mode: 'FINANCIAL_TERMS_PREVIEW',
      ...input,
    });
    if (!data.financialTermsPreview)
      throw new Error('These financial terms could not be loaded.');
    return data.financialTermsPreview;
  };
}

function boothRate(agreement: FinancialAgreementView) {
  if (isPerUnitTerms(agreement.terms)) {
    const discounted = agreement.terms.rates.filter((r) => r.discountMinor > 0);
    return (
      <p>
        Prices for every booth type and rental option at this market
        {discounted.length > 0 &&
          `, with ${discounted.length} vendor ${discounted.length === 1 ? 'discount' : 'discounts'}`}
        .
      </p>
    );
  }
  const booth = agreement.terms.lines.find((line) => line.kind === 'BOOTH');
  if (!booth) {
    return (
      <p>
        {moneyLabel(
          agreement.terms.totals.perOccurrenceMinor,
          agreement.currency,
        )}{' '}
        per market
      </p>
    );
  }
  return (
    <p>
      <strong>{booth.name}</strong> ·{' '}
      {moneyLabel(booth.perOccurrenceMinor, agreement.currency)} booth fee per
      market
    </p>
  );
}

/**
 * Phase C manager view of an application's booth fees: the vendor's booth
 * choice, the agreement in effect (with today's prices beside the agreed
 * ones), revised terms awaiting the owner, and the version history. Managers
 * can propose or withdraw revised terms; there is no manager acceptance path.
 * Composes the shared Panel, Dropdown, Dialog and FinancialTerms components.
 */
export function BoothFeesPanel({
  submission: s,
  data,
  canManage,
  busy,
  run,
  refresh,
  canReadInvoices = false,
  title = 'Booth fees',
  membershipId,
  previewTerms,
}: {
  submission: Pick<
    ApplicationSubmission,
    | 'id'
    | 'status'
    | 'applicantVendorId'
    | 'requestedOccurrenceIds'
    | 'rentalRequests'
  > & {
    financial?: ApplicationFinancial | null;
    boothCategories?: BoothPricingCategory[];
  };
  data: Pick<MarketOperationsData, 'timeZone' | 'occurrences' | 'approvals'>;
  canManage: boolean;
  busy: boolean;
  /** Runs one command and refreshes the application; undefined when cancelled. */
  run: (command: OperationsCommand) => Promise<unknown>;
  refresh: () => void;
  canReadInvoices?: boolean;
  title?: string;
  /**
   * Membership-backed series (Phase D.1). `submission` then adapts the membership: its dates are the market's
   * upcoming dates, and proposals go to the membership instead of an application.
   */
  membershipId?: number;
  /** Phase G.3: required to propose financial terms. */
  previewTerms?: PreviewFinancialTerms;
}) {
  const f = s.financial;
  const [proposing, setProposing] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{
    base: ApplicationFinancial;
    pending: ApplicationFinancial['pending'];
  }>();
  const historyOnly =
    new URLSearchParams(window.location.search).get('section') ===
    'agreement-history';
  if (
    !f ||
    (historyOnly ? !f.versions.length : f.arrangement !== 'AUTOMATIC_PAYMENTS')
  )
    return null;
  if (!f.booth && !f.versions.length && !s.applicantVendorId) return null;
  const current = historyOnly ? null : f.current;
  // Use the committed mutation result until the detail read catches up. History
  // and any later owner decision come from that read.
  const pending = historyOnly
    ? null
    : saved?.base === f
      ? saved.pending
      : f.pending;
  const timeZone = data.timeZone;
  const closed = ['DECLINED', 'WITHDRAWN'].includes(s.status);
  const canPropose =
    !historyOnly &&
    canManage &&
    !closed &&
    !f.conflictingSeries &&
    !!s.applicantVendorId &&
    !!previewTerms;
  const send = async (command: OperationsCommand) => {
    setError('');
    try {
      const result = (await run(command)) as FinancialAgreementView | undefined;
      if (!result) return false;
      if (
        membershipId != null
          ? Number(result.membershipId) === membershipId
          : Number(result.submissionId) === Number(s.id)
      ) {
        if (result.status === 'PROPOSED') {
          setSaved({ base: f, pending: { ...result, awaitingOwner: true } });
        } else if (result.status === 'VOID') {
          setSaved({ base: f, pending: null });
        }
      }
      return true;
    } catch (failure) {
      const safe = safeError(failure);
      setError(safe.message);
      if (
        safe.code === 'STALE_DOMAIN_VERSION' ||
        safe.code === 'FINANCIAL_OFFER_NOT_PENDING' ||
        safe.code === 'PAYMENT_ARRANGEMENT_CHANGED' ||
        safe.code === 'AUTOMATIC_PAYMENT_ARRANGEMENT_REQUIRED'
      )
        refresh();
      return false;
    }
  };
  return (
    <Panel
      icon={{ farmstand: 'tag' }}
      title={historyOnly ? 'Historical booth agreements' : title}
      className="booth-fees-panel"
      aside={
        current && (
          <AgreementStatus
            status={current.status}
            activation={current.activation}
          />
        )
      }
    >
      <div className="booth-fees-body">
        {error && !proposing && !withdrawing && (
          <Alert severity="error">{error}</Alert>
        )}
        {!historyOnly && f.booth && (
          <p>
            Requested booth type: <strong>{f.booth.name}</strong> ·{' '}
            {f.booth.priceMinor === 0
              ? 'no booth fee'
              : `${moneyLabel(f.booth.priceMinor, f.booth.currency)} per market date`}
          </p>
        )}
        {!historyOnly && f.pricingUpdateWaiting && (
          <Alert severity="warning">
            Market prices have changed since this vendor&apos;s terms were sent.
            Updated terms are sent automatically a few minutes after a price
            change. Any remaining updates will be sent once the vendor finishes
            reviewing and authorizing the earlier terms.
          </Alert>
        )}
        {!historyOnly && f.conflictingSeries && (
          <Alert severity="warning">
            More than one set of financial terms may apply. Contact support to
            review them before proposing new terms.
          </Alert>
        )}
        {!historyOnly && !f.conflictingSeries && !current && !pending && (
          <Alert severity="info">
            {s.applicantVendorId
              ? 'This vendor needs financial terms. Send a proposal for the business owner to review.'
              : 'This applicant applied without a Vendor business account, so booth fees cannot be accepted online. Confirm fees with the vendor directly.'}
          </Alert>
        )}
        {current && (
          <>
            <dl className="financial-terms-rows booth-fees-facts">
              <div>
                <dt>Agreement version</dt>
                <dd>{current.versionNumber}</dd>
              </div>
              {current.acceptedAt && (
                <div>
                  <dt>Accepted by the owner</dt>
                  <dd>{date(current.acceptedAt, timeZone)}</dd>
                </div>
              )}
            </dl>
            {boothRate(current)}
            {current.status === 'ACCEPTED' && (
              <p className="application-detail-note">
                {current.activation?.paymentAuthorization
                  ? current.activation.marketApproval
                    ? 'The vendor accepted these fees. They take effect when you accept the application and the business owner authorizes a payment method.'
                    : 'The vendor accepted these fees. Payment authorization is still outstanding: they take effect once the business owner authorizes a payment method.'
                  : 'These fees take effect when you accept the application.'}
              </p>
            )}
            {current.currentPrices
              ?.filter((p) => p.differs)
              .map((p) => (
                <Alert key={p.categoryId} severity="info">
                  {p.name} now costs{' '}
                  {moneyLabel(p.currentUnitMinor ?? 0, current.currency)} per
                  market date. This vendor keeps the agreed{' '}
                  {moneyLabel(p.agreedUnitMinor, current.currency)} unless they
                  accept revised fees.
                </Alert>
              ))}
            <Dropdown label="Current fees and terms">
              <FinancialTermsSummary
                terms={current.terms}
                timeZone={timeZone}
                pricing="per-market"
                showScope
              />
            </Dropdown>
          </>
        )}
        {!historyOnly && f.awaiting && (
          <section
            className="booth-fees-pending"
            aria-label="Revised fees awaiting payment authorization"
          >
            <h3>
              Revised fees{' '}
              <AgreementStatus
                status={f.awaiting.status}
                activation={f.awaiting.activation}
              />
            </h3>
            <p>
              The vendor accepted these revised fees
              {f.awaiting.acceptedAt &&
                ` on ${date(f.awaiting.acceptedAt, timeZone)}`}
              . Payment authorization is still outstanding, so the current
              agreement remains in effect until the business owner authorizes
              payment for them.
            </p>
            {boothRate(f.awaiting)}
            <Dropdown label="Revised fees and terms">
              <FinancialTermsSummary
                terms={f.awaiting.terms}
                timeZone={timeZone}
                pricing="per-market"
                showScope
              />
            </Dropdown>
          </section>
        )}
        {pending && (
          <section className="booth-fees-pending" aria-label="Revised fees">
            <h3>
              {current ? 'Revised fees' : 'Proposed fees'}{' '}
              <AgreementStatus status="PROPOSED" />
            </h3>
            <p className="application-detail-note">
              {pending.proposalSource === 'PRICING_UPDATE'
                ? `Sent automatically after a price change on ${date(pending.proposedAt, timeZone)}.`
                : `Proposed ${date(pending.proposedAt, timeZone)}.`}
            </p>
            <p>
              These proposed changes are awaiting vendor acceptance.
              {current?.status === 'EFFECTIVE' &&
                ' The current agreement remains in effect until the vendor accepts the revised terms.'}
            </p>
            {boothRate(pending)}
            {pending.reason && (
              <p>Reason for the proposal · {pending.reason}</p>
            )}
            {current && pending.diff && (
              <FinancialTermsChanges
                diff={pending.diff}
                currency={pending.currency}
                pricing="per-market"
              />
            )}
            <Dropdown label="Proposed fees and terms">
              <FinancialTermsSummary
                terms={pending.terms}
                timeZone={timeZone}
                pricing="per-market"
                showScope
              />
            </Dropdown>
            {canManage && (
              <Button
                variant="destructive-outline"
                disabled={busy}
                onClick={() => setWithdrawing(true)}
              >
                Withdraw proposal
              </Button>
            )}
          </section>
        )}
        {canPropose && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => setProposing(true)}
          >
            {pending ? 'Replace proposal' : 'Propose financial terms'}
          </Button>
        )}
        {f.versions.length > 0 && (
          <Dropdown label={`Agreement history (${f.versions.length})`}>
            <ol className="booth-fees-history">
              {f.versions.map((v) => (
                <li key={v.id}>
                  <span>
                    <strong>Version {v.versionNumber}</strong> ·{' '}
                    {isPerUnitTerms(v.terms)
                      ? 'Per booth and rental item'
                      : moneyLabel(v.totalMinor, v.currency)}{' '}
                    <AgreementStatus
                      status={v.status}
                      activation={v.activation}
                    />
                  </span>
                  {historyOnly && (
                    <Dropdown label={`Terms for version ${v.versionNumber}`}>
                      <FinancialTermsSummary
                        terms={v.terms}
                        timeZone={timeZone}
                        pricing="per-market"
                        historical
                        showScope
                      />
                    </Dropdown>
                  )}
                  <ul>
                    {v.events.map((e, i) => (
                      <li key={`${e.at}:${i}`}>
                        {date(e.at, timeZone)} ·{' '}
                        {agreementStatusLabels[e.toStatus]}
                        {e.reason && ` · ${e.reason}`}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {f.invoices.length > 0 &&
              (canReadInvoices ? (
                f.invoices.map((invoice) => (
                  <FarmstandLink
                    key={invoice.id}
                    variant="tertiary"
                    href={`/market/finances/invoices?occurrence=${invoice.occurrenceId}&invoice=${invoice.id}`}
                  >
                    Invoice #{invoice.id} ·{' '}
                    {moneyLabel(invoice.totalMinor, invoice.currency)}
                  </FarmstandLink>
                ))
              ) : (
                <p className="application-detail-note">
                  {f.invoices.length}{' '}
                  {f.invoices.length === 1 ? 'invoice uses' : 'invoices use'}{' '}
                  these agreements.
                </p>
              ))}
          </Dropdown>
        )}
      </div>
      {canPropose && proposing && previewTerms && (
        <FinancialTermsProposalDialog
          target={
            membershipId != null
              ? { membershipId }
              : { submissionId: Number(s.id) }
          }
          paymentArrangementVersion={s.financial?.paymentArrangementVersion}
          preview={previewTerms}
          busy={busy}
          error={error}
          onClose={() => {
            setProposing(false);
            setError('');
          }}
          onSend={async (command) => {
            const sent = await send(command);
            if (sent) setProposing(false);
            return sent;
          }}
        />
      )}
      <Dialog
        open={!!pending && withdrawing}
        size="standard"
        title="Withdraw proposed fees?"
        busy={busy}
        onClose={() => {
          if (!busy) {
            setWithdrawing(false);
            setError('');
          }
        }}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setWithdrawing(false)}
            >
              Keep proposal
            </Button>
            <Button
              variant="destructive-outline"
              disabled={busy}
              onClick={() => {
                if (!pending) return;
                void send({
                  action: 'WITHDRAW_FINANCIAL_PROPOSAL',
                  data: { agreementId: pending.id },
                }).then((ok) => ok && setWithdrawing(false));
              }}
            >
              Withdraw proposal
            </Button>
          </>
        }
      >
        {error && <Alert severity="error">{error}</Alert>}
        <p>
          The owner can no longer accept these fees.{' '}
          {current
            ? 'The current agreement stays in effect.'
            : 'The application has no accepted fees until you propose new ones.'}
        </p>
      </Dialog>
    </Panel>
  );
}

export function ProposeDialog({
  submission: s,
  membershipId,
  data,
  base,
  expectedAgreementId,
  busy,
  error,
  onClose,
  onSend,
  chargeContext,
}: {
  submission: Pick<
    ApplicationSubmission,
    'id' | 'requestedOccurrenceIds' | 'rentalRequests'
  > & {
    financial?: ApplicationFinancial | null;
    boothCategories?: BoothPricingCategory[];
  };
  membershipId?: number;
  data: Pick<MarketOperationsData, 'timeZone' | 'occurrences' | 'approvals'>;
  base: FinancialAgreementView | null;
  expectedAgreementId: number | null;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSend: (command: OperationsCommand) => Promise<void>;
  chargeContext?: {
    occurrenceId: number;
    dateLabel: string;
    membershipId: number;
    boothMinor: number;
    rentals: Array<{ optionId: number; quantity: number; name: string }>;
    currentExpenses: Array<{
      key: string;
      label: string;
      expense: AdditionalChargeExpense;
    }>;
    reviewCurrent: (
      reason: string,
      expense: AdditionalChargeExpense,
    ) => Promise<{ contentHash: string; summary: React.ReactNode }>;
  };
}) {
  const formId = useId();
  const categories = (s.boothCategories ?? []).filter(
    (c) => c.status === 'ACTIVE',
  );
  // Additional charges amend legacy booth agreements only; per-unit terms are
  // revised with FinancialTermsProposalDialog.
  const baseTerms = base && !isPerUnitTerms(base.terms) ? base.terms : null;
  const baseBooth = baseTerms?.lines.find((l) => l.kind === 'BOOTH');
  const [categoryId, setCategoryId] = useState(
    String(
      categories.find(
        (c) => chargeContext && c.priceMinor === chargeContext.boothMinor,
      )?.id ??
        categories.find(
          (c) =>
            c.id === (baseBooth?.sourceId ?? s.financial?.booth?.categoryId),
        )?.id ??
        '',
    ),
  );
  const dates = data.occurrences
    .filter((o) => s.requestedOccurrenceIds.includes(o.id))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const [occurrenceIds, setOccurrenceIds] = useState<number[]>(
    () =>
      baseTerms?.occurrences.map((o) => o.id) ??
      s.requestedOccurrenceIds.filter((id) => {
        const decision = data.approvals?.find(
          (a) => a.submissionId === s.id && a.occurrenceId === id,
        );
        return !['DECLINED', 'CANCELLED'].includes(decision?.decision ?? '');
      }),
  );
  // Rentals the vendor requested or already agreed to; quantities are editable.
  const rentalNames = new Map<number, string>();
  for (const r of s.rentalRequests) rentalNames.set(r.optionId, r.name);
  for (const l of baseTerms?.lines ?? [])
    if (l.kind === 'RENTAL') rentalNames.set(l.sourceId, l.name);
  for (const rental of chargeContext?.rentals ?? [])
    rentalNames.set(rental.optionId, rental.name);
  const [rentals, setRentals] = useState<Record<number, number>>(() =>
    Object.fromEntries(
      [...rentalNames.keys()].map((id) => [
        id,
        (baseTerms
          ? (baseTerms.lines.find(
              (l) => l.kind === 'RENTAL' && l.sourceId === id,
            )?.quantity ?? 0)
          : (s.rentalRequests.find((r) => r.optionId === id)?.quantity ?? 0)) +
          (chargeContext?.rentals.find((rental) => rental.optionId === id)
            ?.quantity ?? 0),
      ]),
    ),
  );
  const [reason, setReason] = useState('');
  const [chargeAmount, setChargeAmount] = useState(
    chargeContext ? (chargeContext.boothMinor / 100).toFixed(2) : '',
  );
  const [includeDate, setIncludeDate] = useState(false);
  const [currentExpenseKey, setCurrentExpenseKey] = useState(
    chargeContext?.currentExpenses[0]?.key ?? '',
  );
  const currentExpense = chargeContext?.currentExpenses.find(
    (option) => option.key === currentExpenseKey,
  )?.expense;
  const [currentReview, setCurrentReview] =
    useState<
      Awaited<ReturnType<NonNullable<typeof chargeContext>['reviewCurrent']>>
    >();
  const [checking, setChecking] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [scope, setScope] = useState(
    baseTerms?.scope ??
      (membershipId != null ? 'CONTINUING' : 'SELECTED_DATES'),
  );
  return (
    <Dialog
      open
      size="standard"
      title={base ? 'Propose revised booth fees' : 'Propose booth fees'}
      busy={busy || checking}
      onClose={() => {
        if (!busy) onClose();
      }}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={
              busy ||
              !categoryId ||
              (chargeContext
                ? includeDate && !currentReview
                : scope === 'SELECTED_DATES' && !occurrenceIds.length)
            }
          >
            Send to the owner
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="booth-fees-form"
        onSubmit={(event) => {
          event.preventDefault();
          const [dollars, cents = ''] = chargeAmount.split('.');
          void onSend({
            action:
              membershipId != null
                ? 'PROPOSE_MEMBERSHIP_FINANCIAL_TERMS'
                : 'PROPOSE_FINANCIAL_TERMS',
            data: {
              ...(membershipId != null
                ? { membershipId }
                : { submissionId: s.id }),
              categoryId: Number(categoryId),
              occurrenceIds,
              scope,
              rentals: Object.entries(rentals).map(([optionId, quantity]) => ({
                optionId: Number(optionId),
                quantity,
              })),
              reason: reason.trim(),
              expectedAgreementId,
              paymentArrangementVersion: s.financial?.paymentArrangementVersion,
              ...(chargeContext && {
                additionalCharge: {
                  membershipId: chargeContext.membershipId,
                  occurrenceId: chargeContext.occurrenceId,
                  boothMinor:
                    Number(dollars) * 100 + Number(cents.padEnd(2, '0')),
                  includesOccurrence: includeDate,
                  currentExpense: includeDate ? currentExpense : undefined,
                  currentContentHash: currentReview?.contentHash,
                },
              }),
            },
          });
        }}
      >
        {error && <Alert severity="error">{error}</Alert>}
        {chargeContext ? (
          <>
            <Control label="Apply this change to">
              {(id) => (
                <Select
                  id={id}
                  value={includeDate ? 'BOTH' : 'FUTURE'}
                  onChange={(event) =>
                    setIncludeDate(event.target.value === 'BOTH')
                  }
                >
                  <option value="FUTURE">
                    Future applicable occurrences only
                  </option>
                  <option
                    value="BOTH"
                    disabled={!chargeContext.currentExpenses.length}
                  >
                    Current occurrence and future applicable occurrences
                  </option>
                </Select>
              )}
            </Control>
            <p>
              Current occurrence {chargeContext.dateLabel}. Custom fees can be
              requested for a single occurrence.
            </p>
            {includeDate && chargeContext.currentExpenses.length > 1 && (
              <Control label="Current occurrence expense">
                {(id) => (
                  <Select
                    id={id}
                    value={currentExpenseKey}
                    onChange={(event) => {
                      setCurrentExpenseKey(event.target.value);
                      setCurrentReview(undefined);
                    }}
                  >
                    {chargeContext.currentExpenses.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Control>
            )}
            <Control label="Proposed booth fee">
              {(id) => (
                <Input
                  id={id}
                  value={chargeAmount}
                  required
                  pattern="[0-9]+([.][0-9]{1,2})?"
                  inputMode="decimal"
                  onChange={(event) => setChargeAmount(event.target.value)}
                />
              )}
            </Control>
          </>
        ) : (
          <Control label="Applies to">
            {(id) => (
              <Select
                id={id}
                value={scope}
                onChange={(event) =>
                  setScope(
                    event.target.value === 'CONTINUING'
                      ? 'CONTINUING'
                      : 'SELECTED_DATES',
                  )
                }
              >
                <option value="SELECTED_DATES">Selected market dates</option>
                <option value="CONTINUING">
                  Continuing confirmed participation
                </option>
              </Select>
            )}
          </Control>
        )}
        <p className="application-detail-note">
          The server prices these fees at today&apos;s booth type and rental
          prices. The business owner must accept them;{' '}
          {base
            ? 'until then the current agreement stays in effect, and declining leaves it unchanged.'
            : 'until then no fees apply.'}
        </p>
        <Control label="Booth type">
          {(id) => (
            <Select
              id={id}
              required
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                const selected = categories.find(
                  (category) => String(category.id) === e.target.value,
                );
                if (chargeContext && selected)
                  setChargeAmount((selected.priceMinor / 100).toFixed(2));
              }}
            >
              <option value="">Choose a booth type</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ·{' '}
                  {c.priceMinor === 0
                    ? 'Free'
                    : `${moneyLabel(c.priceMinor, c.currency)} per date`}
                </option>
              ))}
            </Select>
          )}
        </Control>
        {!chargeContext && (
          <fieldset className="booth-fees-dates">
            <legend>Market dates covered (from the dates requested)</legend>
            {dates.map((o) => (
              <CheckboxOption
                key={o.id}
                checked={occurrenceIds.includes(o.id)}
                onChange={(e) =>
                  setOccurrenceIds((ids) =>
                    e.target.checked
                      ? [...ids, o.id]
                      : ids.filter((id) => id !== o.id),
                  )
                }
              >
                {date(o.startsAt, data.timeZone)}
              </CheckboxOption>
            ))}
          </fieldset>
        )}
        {rentalNames.size > 0 && (
          <fieldset className="booth-fees-dates">
            <legend>Rentals for each date</legend>
            {[...rentalNames].map(([id, name]) => (
              <Control key={id} label={name}>
                {(inputId) => (
                  <Input
                    id={inputId}
                    type="number"
                    min={0}
                    max={1000}
                    step={1}
                    value={rentals[id] ?? 0}
                    onChange={(e) =>
                      setRentals((r) => ({
                        ...r,
                        [id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                )}
              </Control>
            ))}
          </fieldset>
        )}
        <Control
          label={
            includeDate
              ? 'Reason shown to the vendor'
              : 'Reason shown to the vendor (optional)'
          }
        >
          {(id) => (
            <Textarea
              id={id}
              maxLength={includeDate ? 1000 : 2000}
              value={reason}
              required={includeDate}
              onChange={(e) => {
                setReason(e.target.value);
                setCurrentReview(undefined);
              }}
            />
          )}
        </Control>
        {chargeContext && includeDate && (
          <>
            {reviewError && <Alert severity="error">{reviewError}</Alert>}
            {currentReview?.summary ?? (
              <Button
                variant="secondary"
                type="button"
                disabled={
                  checking || !currentExpense || reason.trim().length < 5
                }
                onClick={async () => {
                  if (!currentExpense) return;
                  setChecking(true);
                  setReviewError('');
                  try {
                    setCurrentReview(
                      await chargeContext.reviewCurrent(
                        reason.trim(),
                        currentExpense,
                      ),
                    );
                  } catch (failure) {
                    setReviewError(safeError(failure).message);
                  } finally {
                    setChecking(false);
                  }
                }}
              >
                Review current occurrence charge
              </Button>
            )}
          </>
        )}
      </form>
    </Dialog>
  );
}

/**
 * Phase G.3 "Propose financial terms": every active booth type and enabled
 * rental option at its current market price, with an optional fixed-dollar
 * discount per item for this vendor. The server prices the terms; the manager
 * reviews its before/after comparison and sends exactly what was reviewed
 * (the content hash), so a price change in between needs a fresh review.
 * There are no quantity, date or payment-count controls: these terms cover all
 * of the vendor's confirmed participation at the listed prices.
 *
 * Why new: the legacy ProposeDialog edits one booth type, dates and rental
 * quantities, which these terms no longer have. This composes the same Dialog,
 * Table, Input, Textarea, Alert and FinancialTerms components.
 */
export function FinancialTermsProposalDialog({
  target,
  paymentArrangementVersion,
  preview,
  busy,
  error,
  onClose,
  onSend,
}: {
  target: { submissionId: number } | { membershipId: number };
  paymentArrangementVersion?: number;
  preview: PreviewFinancialTerms;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSend: (command: OperationsCommand) => Promise<boolean | void>;
}) {
  const formId = useId();
  const [review, setReview] = useState<FinancialTermsPreview>();
  const [discounts, setDiscounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewError, setReviewError] = useState('');
  const targetKey = JSON.stringify(target);
  const fetchReview = (next?: Array<{ key: string; discountMinor: number }>) =>
    preview({
      ...(JSON.parse(targetKey) as typeof target),
      ...(next && { discounts: next }),
    });
  const show = (result: FinancialTermsPreview, preserve = false) => {
    setReview(result);
    const initial = Object.fromEntries(
      result.terms.rates.map((r) => [
        r.key,
        r.discountMinor ? (r.discountMinor / 100).toFixed(2) : '',
      ]),
    );
    setDiscounts((values) => (preserve ? { ...initial, ...values } : initial));
  };
  useEffect(() => {
    let cancelled = false;
    fetchReview()
      .then((result) => !cancelled && show(result))
      .catch(
        (failure) => !cancelled && setReviewError(safeError(failure).message),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Load once when opening for this vendor. Submission rechecks the current offer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);
  const rates = review?.terms.rates ?? [];
  // Entered discounts in minor units, or an error for the first invalid one.
  const entered: Array<{ key: string; discountMinor: number }> = [];
  let invalid = '';
  for (const rate of rates) {
    const value = (discounts[rate.key] ?? '').trim();
    if (!value || rate.free) continue;
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
      invalid = `Enter the ${rate.name} discount as an amount like 5.00.`;
      break;
    }
    const [dollars, cents = ''] = value.split('.');
    const minor = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
    if (!Number.isSafeInteger(minor) || minor > rate.marketUnitMinor) {
      invalid = `The ${rate.name} discount cannot be more than its market price.`;
      break;
    }
    if (minor > 0) entered.push({ key: rate.key, discountMinor: minor });
  }
  const enteredByKey = new Map(
    entered.map((discount) => [discount.key, discount.discountMinor]),
  );
  const flexibility = review?.terms.flexibility;
  const editedRates = rates.map((rate) => {
    const discountMinor = enteredByKey.get(rate.key) ?? 0;
    const unitMinor = rate.marketUnitMinor - discountMinor;
    const allowance =
      rate.kind !== 'BOOTH' || rate.free || !flexibility
        ? 0
        : flexibility.kind === 'FIXED'
          ? flexibility.value
          : Math.floor((unitMinor * flexibility.value + 5000) / 10000);
    return {
      ...rate,
      discountMinor,
      unitMinor,
      maximumUnitMinor: unitMinor + allowance,
    };
  });
  const editedByKey = new Map(editedRates.map((rate) => [rate.key, rate]));
  const terms = review && { ...review.terms, rates: editedRates };
  const diff = review && {
    ...review.diff,
    rates: review.diff.rates.map((row) => {
      const rate = editedByKey.get(row.key);
      if (!rate || !row.previous)
        return rate ? { ...row, proposed: rate } : row;
      const before = row.previous;
      const change =
        rate.unitMinor > before.unitMinor ||
        rate.maximumUnitMinor > before.maximumUnitMinor
          ? ('INCREASED' as const)
          : rate.unitMinor < before.unitMinor ||
              rate.maximumUnitMinor < before.maximumUnitMinor
            ? ('DECREASED' as const)
            : rate.marketUnitMinor !== before.marketUnitMinor ||
                rate.discountMinor !== before.discountMinor
              ? ('CHANGED' as const)
              : ('UNCHANGED' as const);
      return { ...row, proposed: rate, change };
    }),
  };
  const unchanged =
    !!review?.unchanged &&
    rates.every(
      (rate) => (enteredByKey.get(rate.key) ?? 0) === rate.discountMinor,
    );
  const money = (minor: number) =>
    moneyLabel(minor, review?.terms.currency ?? 'USD');
  async function submit() {
    if (!review || !terms || loading || busy || invalid || unchanged) return;
    setLoading(true);
    setReviewError('');
    const changed =
      'The terms have changed. Review the updated amounts and send again.';
    try {
      const authoritative = await fetchReview(entered).catch(
        async (failure: unknown) => {
          if (
            ![
              'FINANCIAL_DISCOUNT_INVALID',
              'FINANCIAL_DISCOUNT_TOO_LARGE',
            ].includes(safeError(failure).code ?? '')
          )
            throw failure;
          show(await fetchReview(), true);
          setReviewError(changed);
          return undefined;
        },
      );
      if (!authoritative) return;
      if (
        authoritative.expectedAgreementId !== review.expectedAgreementId ||
        authoritative.effectiveAgreementId !== review.effectiveAgreementId ||
        JSON.stringify(authoritative.terms) !== JSON.stringify(terms)
      ) {
        show(authoritative, true);
        setReviewError(changed);
        return;
      }
      const sent = await onSend({
        action:
          'membershipId' in target
            ? 'PROPOSE_MEMBERSHIP_FINANCIAL_TERMS'
            : 'PROPOSE_FINANCIAL_TERMS',
        data: {
          ...target,
          discounts: entered,
          expectedContentHash: authoritative.contentHash,
          expectedAgreementId: authoritative.expectedAgreementId,
          effectiveAgreementId: authoritative.effectiveAgreementId,
          reason: reason.trim(),
          paymentArrangementVersion:
            authoritative.terms.paymentArrangementVersion ??
            paymentArrangementVersion,
        },
      });
      if (sent === false) show(await fetchReview(), true);
    } catch (failure) {
      setReviewError(safeError(failure).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Dialog
      open
      size="wide"
      title="Propose financial terms"
      busy={busy || loading}
      onClose={() => {
        if (!busy) onClose();
      }}
      actions={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          disabled={busy || loading || !review || !!invalid || unchanged}
        >
          Send to the owner
        </Button>
      }
    >
      <form
        id={formId}
        className="booth-fees-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error && <Alert severity="error">{error}</Alert>}
        {reviewError && <Alert severity="error">{reviewError}</Alert>}
        <p className="application-detail-note">
          These terms cover every booth type and rental option at this market.
          The vendor is charged for the booths and rental items actually
          assigned to them on each confirmed market date. The business owner
          must accept the terms and authorize payment before they take effect;
          until then, any current terms stay in effect.
        </p>
        {review?.pending && (
          <Alert severity="info">
            {review.pending.source === 'PRICING_UPDATE'
              ? 'Updated terms sent after a price change are awaiting this vendor. Sending these terms replaces them.'
              : 'Terms you proposed earlier are awaiting this vendor. Sending these terms replaces them.'}
          </Alert>
        )}
        {review?.awaitingAuthorization && (
          <Alert severity="warning">
            This vendor accepted earlier terms and has not yet authorized
            payment for them. Sending new terms asks the owner to review again.
          </Alert>
        )}
        {review && (
          <>
            <Dropdown label="Discounts">
              <Table
                aria-label="Prices and discounts"
                className="financial-terms-lines"
              >
                <TableHead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Market price</th>
                    <th scope="col">Discount for this vendor</th>
                    <th scope="col">Vendor&apos;s price</th>
                  </tr>
                </TableHead>
                <TableBody>
                  {rates.map((r) => {
                    const discount = enteredByKey.get(r.key) ?? 0;
                    return (
                      <tr key={r.key}>
                        <th scope="row">
                          {r.name}
                          <small>
                            {r.kind === 'BOOTH'
                              ? 'Booth, per market date'
                              : 'Rental, per item per market date'}
                          </small>
                        </th>
                        <td>{r.free ? 'Free' : money(r.marketUnitMinor)}</td>
                        <td>
                          {r.free ? (
                            '—'
                          ) : (
                            <Input
                              className="booth-fees-discount"
                              aria-label={`Discount for ${r.name}`}
                              inputMode="decimal"
                              placeholder="0.00"
                              value={discounts[r.key] ?? ''}
                              disabled={busy || loading}
                              onChange={(e) =>
                                setDiscounts((d) => ({
                                  ...d,
                                  [r.key]: e.target.value,
                                }))
                              }
                            />
                          )}
                        </td>
                        <td>
                          {r.free
                            ? 'Free'
                            : invalid
                              ? '—'
                              : money(r.marketUnitMinor - discount)}
                        </td>
                      </tr>
                    );
                  })}
                </TableBody>
              </Table>
            </Dropdown>
            {invalid && <Alert severity="error">{invalid}</Alert>}
            {unchanged && (
              <Alert severity="info">
                These terms match the vendor&apos;s current terms. Change a
                discount to send updated terms.
              </Alert>
            )}
            {diff && terms && !invalid && (
              <FinancialTermsChanges
                diff={diff}
                currency={terms.currency}
                current={review.previousTerms}
                proposed={terms}
              />
            )}
          </>
        )}
        <Control label="Reason shown to the vendor (optional)">
          {(id) => (
            <Textarea
              id={id}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Control>
      </form>
    </Dialog>
  );
}
