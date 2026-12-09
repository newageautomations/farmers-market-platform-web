import { useCallback, useId, useState } from 'react';
import {
  safeError,
  type AdditionalChargeExpense,
  type AdditionalChargeRequest,
  type AdditionalChargeReview,
  type ApplicantApplicationsApi,
  type MarketOperationsApi,
} from '@market/api';
import {
  Alert,
  Badge,
  CheckboxOption,
  Dialog,
  Field,
  FinancialTermsSummary,
  Input,
  Textarea,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandPanel,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import { ReadState, useRead } from '../../vendor/common';
import { useRefreshBoothFeesOnFocus } from '../../vendor/membership-agreements';
import { moneyLabel } from './common';
import { MoneyRows } from './InvoiceActions';
import { ProposeDialog } from './BoothFees';
import './booth-invoices.css';

const approvalLabels = {
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
  SUPERSEDED: 'Superseded',
  INVALIDATED: 'Needs renewed approval',
};
const paymentLabels = {
  UNPAID: 'Unpaid',
  PROCESSING: 'Processing',
  FAILED: 'Payment failed',
  AUTHENTICATION_REQUIRED: 'Authentication required',
  RECONCILIATION: 'Awaiting reconciliation',
  COLLECTED: 'Collected',
};
const requestDate = (value: string, timezone: string) =>
  new Date(value).toLocaleDateString(undefined, {
    dateStyle: 'medium',
    timeZone: timezone,
  });
const expenseLabel = (request: AdditionalChargeReview) =>
  request.terms.expense.kind === 'REVISED'
    ? 'Revised booth and rental fees'
    : request.terms.lines.map((line) => line.description).join(', ');

function ChargeTerms({ review }: { review: AdditionalChargeReview }) {
  const { terms } = review;
  const { quote } = terms;
  const amount = (minor: number) => moneyLabel(minor, quote.currency);
  return (
    <>
      <p>
        <strong>{terms.marketName}</strong> ·{' '}
        {requestDate(terms.startsAt, terms.timezone)} · {terms.vendorName}
      </p>
      <p>{terms.reason}</p>
      <p>
        Agreement #{terms.agreementId} allows booth fees up to{' '}
        {amount(terms.authorizedBoothMinor)}.
        {terms.authorizedRentals.length > 0 &&
          ` Authorized rentals: ${terms.authorizedRentals.map((rental) => `${rental.quantity} × ${rental.name} at ${amount(rental.unitMinor)}`).join(', ')}.`}
      </p>
      <FarmstandTable
        label="Proposed expense"
        headings={['Expense', 'Quantity', 'Unit price', 'Amount']}
      >
        {terms.lines.map((line, index) => (
          <tr key={`${line.description}:${index}`}>
            <th scope="row">{line.description}</th>
            <td>{line.quantity}</td>
            <td>{amount(line.unitMinor)}</td>
            <td>{amount(line.lineMinor)}</td>
          </tr>
        ))}
      </FarmstandTable>
      <MoneyRows
        label="Proposed card payment"
        rows={[
          !!terms.originalPaidMinor && [
            `Paid on original invoice #${terms.ordinaryInvoiceId}`,
            amount(terms.originalPaidMinor),
            'muted',
          ],
          ['Market fees', amount(terms.totalMinor)],
          ['Already received', amount(terms.paidMinor)],
          ['Remaining due', amount(quote.base)],
          ['Online payment fee', amount(quote.fee)],
          ['Tax', amount(quote.feeTax)],
          ['Total card payment', amount(quote.gross), 'total'],
        ]}
      />
      <p>
        {terms.collectionCloses
          ? 'Collection is permitted before the market opens.'
          : 'Collection is permitted after confirmed participation.'}
      </p>
    </>
  );
}

function ChargeHistory({
  requests,
  onReview,
}: {
  requests: AdditionalChargeRequest[];
  onReview: (request: AdditionalChargeRequest) => void;
}) {
  return requests.length ? (
    <FarmstandTable
      label="Additional charges"
      headings={[
        'Vendor and expense',
        'Market date',
        'Approval',
        'Payment',
        '',
      ]}
    >
      {requests.map((request) => (
        <tr key={request.id}>
          <th scope="row">
            {request.terms.vendorName}
            <br />
            {expenseLabel(request)}
            {request.futureAgreement && ' and future terms'}
          </th>
          <td>{requestDate(request.terms.startsAt, request.terms.timezone)}</td>
          <td>
            <Badge
              tone={
                request.approvalStatus === 'APPROVED' ? 'success' : 'neutral'
              }
            >
              {approvalLabels[request.approvalStatus]}
            </Badge>
          </td>
          <td>
            {paymentLabels[request.paymentStatus]}
            {request.invoiceId && ` · Invoice #${request.invoiceId}`}
          </td>
          <td>
            <FarmstandButton
              variant="secondary"
              onClick={() => onReview(request)}
            >
              Review
            </FarmstandButton>
          </td>
        </tr>
      ))}
    </FarmstandTable>
  ) : null;
}

type ChargeContext = NonNullable<
  Awaited<ReturnType<MarketOperationsApi['read']>>['additionalChargeContext']
>;

export function ManagerAdditionalCharges({
  api,
  membershipId,
  assignmentId,
  occurrenceId,
  onChanged,
  canManage = true,
  allowRequests = true,
  invoiceApprovalOnly = false,
}: {
  api: MarketOperationsApi;
  membershipId?: number;
  assignmentId?: number;
  occurrenceId?: number;
  canManage?: boolean;
  allowRequests?: boolean;
  invoiceApprovalOnly?: boolean;
  onChanged?: () => void;
}) {
  const read = useCallback(
    () =>
      api.read('BILLING', occurrenceId, {
        mode: 'ADDITIONAL_CHARGES',
        membershipId,
        assignmentId,
        ...(invoiceApprovalOnly && { invoiceApprovalOnly: true }),
      }),
    [api, occurrenceId, membershipId, assignmentId, invoiceApprovalOnly],
  );
  const state = useRead(
    `additional-charges:${membershipId}:${assignmentId}:${occurrenceId}:${invoiceApprovalOnly}`,
    read,
    true,
    { retainPreviousData: true },
  );
  useRefreshBoothFeesOnFocus(state.refresh);
  const [view, setView] = useState<'new' | 'history' | 'permanent'>();
  const [selected, setSelected] = useState<AdditionalChargeRequest>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const context = state.data?.additionalChargeContext;
  const requests = state.data?.additionalCharges ?? [];
  if (!context?.enabled) return null;
  function changed() {
    setView(undefined);
    state.refresh();
    onChanged?.();
  }
  return (
    <>
      <div className="ui-actions">
        {allowRequests && canManage && !!context.options.length && (
          <>
            <FarmstandButton
              variant="secondary"
              onClick={() => {
                setSelected(undefined);
                setView('new');
              }}
            >
              Request one-time approval
            </FarmstandButton>
            {context.canProposePermanent !== false && (
              <FarmstandButton
                variant="secondary"
                onClick={() => {
                  setSelected(undefined);
                  setView('permanent');
                }}
              >
                Request permanent change
              </FarmstandButton>
            )}
          </>
        )}
        {!!requests.length && (
          <FarmstandButton
            variant="tertiary"
            onClick={() => {
              setSelected(undefined);
              setError('');
              setView('history');
            }}
          >
            Additional charges ({requests.length})
          </FarmstandButton>
        )}
      </div>
      {view === 'new' && (
        <ChargeRequestDialog
          api={api}
          context={context}
          previous={selected}
          onClose={() => setView(undefined)}
          onSaved={changed}
        />
      )}
      {view === 'permanent' && (
        <PermanentChargeDialog
          api={api}
          context={context}
          onClose={() => setView(undefined)}
          onSaved={changed}
        />
      )}
      {view === 'history' && (
        <Dialog
          open
          size="wide"
          busy={busy}
          title={selected ? expenseLabel(selected) : 'Additional charges'}
          onClose={() => setView(undefined)}
        >
          <div className="booth-invoice-stage">
            {error && <Alert severity="error">{error}</Alert>}
            {selected ? (
              <>
                <ChargeTerms review={selected} />
                {selected.futureAgreement && (
                  <>
                    <p>Future agreement #{selected.futureAgreement.id}</p>
                    <FinancialTermsSummary
                      terms={selected.futureAgreement.terms}
                      showParties={false}
                      showScope
                      pricing="per-market"
                    />
                  </>
                )}
                <p>
                  {approvalLabels[selected.approvalStatus]} ·{' '}
                  {paymentLabels[selected.paymentStatus]} · Sent{' '}
                  {requestDate(selected.createdAt, selected.terms.timezone)}
                </p>
                {selected.decidedAt && (
                  <p>
                    Decision recorded{' '}
                    {requestDate(selected.decidedAt, selected.terms.timezone)}.
                  </p>
                )}
                <div className="ui-actions ui-modal-actions">
                  <FarmstandButton
                    variant="tertiary"
                    disabled={busy}
                    onClick={() => setSelected(undefined)}
                  >
                    Back
                  </FarmstandButton>
                  {canManage && selected.approvalStatus === 'PENDING' && (
                    <FarmstandButton
                      variant="destructive-outline"
                      loading={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api.command({
                            action: 'WITHDRAW_ADDITIONAL_CHARGE',
                            data: { requestId: selected.id },
                          });
                          changed();
                        } catch (failure) {
                          setError(safeError(failure).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Withdraw request
                    </FarmstandButton>
                  )}
                  {allowRequests &&
                    canManage &&
                    !selected.futureAgreement &&
                    context.membershipId === selected.membershipId &&
                    context.options.some(
                      (option) => option.occurrenceId === selected.occurrenceId,
                    ) &&
                    [
                      'DECLINED',
                      'WITHDRAWN',
                      'INVALIDATED',
                      'PENDING',
                    ].includes(selected.approvalStatus) && (
                      <FarmstandButton
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setView('new')}
                      >
                        Revise request
                      </FarmstandButton>
                    )}
                </div>
              </>
            ) : (
              <ChargeHistory requests={requests} onReview={setSelected} />
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

function PermanentChargeDialog({
  api,
  context,
  onClose,
  onSaved,
}: {
  api: MarketOperationsApi;
  context: ChargeContext;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [occurrenceId, setOccurrenceId] = useState(
    context.options.length === 1 ? context.options[0]?.occurrenceId : undefined,
  );
  const selected = context.options.find(
    (option) => option.occurrenceId === occurrenceId,
  );
  const submissionId = Number(selected?.submissionId ?? 0);
  const membershipId = Number(context.membershipId ?? 0);
  const read = useCallback(
    () =>
      submissionId
        ? api.read('APPLICATIONS', undefined, {
            mode: 'DETAIL',
            submissionId,
          })
        : api.read('APPLICATIONS', undefined, {
            mode: 'MEMBERSHIP_FINANCIAL',
            membershipId,
          }),
    [api, membershipId, submissionId],
  );
  const state = useRead(
    `permanent-charge:${context.membershipId}:${occurrenceId}`,
    read,
    !!selected && !!context.membershipId,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const member = state.data?.membershipFinancial;
  const submission =
    state.data?.submissionDetail ??
    (member && {
      id: member.membershipId,
      requestedOccurrenceIds: [],
      rentalRequests: member.rentals.map((rental) => ({
        ...rental,
        requiredAmenity: null,
      })),
      financial: member.financial,
      boothCategories: member.boothCategories,
    });
  const series = submission?.financial;
  const base = series?.current;
  if (!selected || !submission || !base || !context.membershipId || !state.data)
    return (
      <Dialog open title="Request permanent change" onClose={onClose}>
        <div className="booth-invoice-stage farmstand-controls">
          {!selected ? (
            <Field label="Market date" id="permanent-charge-date">
              <FarmstandSelect
                id="permanent-charge-date"
                value=""
                onChange={(event) =>
                  setOccurrenceId(Number(event.target.value))
                }
              >
                <option value="">Choose a market date</option>
                {context.options.map((option) => (
                  <option key={option.occurrenceId} value={option.occurrenceId}>
                    {requestDate(option.startsAt, context.timezone)}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
          ) : (
            <ReadState
              loading={state.loading}
              error={state.error}
              retry={state.refresh}
            />
          )}
          {state.data && !base && (
            <Alert severity="warning">
              An active booth fee agreement is required to propose a permanent
              change.
            </Alert>
          )}
        </div>
      </Dialog>
    );
  const currentExpenses = selected.issuedInvoices.some(
    (invoice) => invoice.status === 'PAID',
  )
    ? (selected.supplementalRentals ?? []).map((rental) => ({
        key: `rental:${rental.optionId}`,
        label: `${rental.quantity} × ${rental.name}`,
        expense: { kind: 'RENTAL' as const, rentalOptionId: rental.optionId },
      }))
    : selected.boothMinor > selected.maximumBoothMinor ||
        selected.rentals.length > 0
      ? [
          {
            key: 'revised',
            label: 'Revised booth and rental fees',
            expense: { kind: 'REVISED' as const },
          },
        ]
      : [];
  return (
    <ProposeDialog
      submission={submission}
      membershipId={selected.submissionId ? undefined : context.membershipId}
      data={state.data}
      base={base}
      expectedAgreementId={series?.pending?.id ?? base.id}
      busy={busy}
      error={error}
      onClose={onClose}
      chargeContext={{
        membershipId: context.membershipId,
        occurrenceId: selected.occurrenceId,
        dateLabel: requestDate(selected.startsAt, context.timezone),
        boothMinor: selected.boothMinor,
        rentals: selected.rentals,
        currentExpenses,
        reviewCurrent: async (reason, expense) => {
          const review = (await api.command({
            action: 'PREVIEW_ADDITIONAL_CHARGE',
            data: {
              occurrenceId: selected.occurrenceId,
              membershipId: context.membershipId,
              expense,
              reason,
            },
          })) as AdditionalChargeReview;
          return {
            contentHash: review.contentHash,
            summary: <ChargeTerms review={review} />,
          };
        },
      }}
      onSend={async (command) => {
        setBusy(true);
        setError('');
        try {
          await api.command(command);
          onSaved();
        } catch (failure) {
          setError(safeError(failure).message);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

function ChargeRequestDialog({
  api,
  context,
  previous,
  onClose,
  onSaved,
}: {
  api: MarketOperationsApi;
  context: ChargeContext;
  previous?: AdditionalChargeRequest;
  onClose: () => void;
  onSaved: () => void;
}) {
  const form = useId();
  const [occurrenceId, setOccurrenceId] = useState(
    previous?.occurrenceId ?? context.options[0]?.occurrenceId,
  );
  const date = context.options.find((row) => row.occurrenceId === occurrenceId);
  const [kind, setKind] = useState(
    previous?.terms.expense.kind ??
      (date &&
      (date.boothMinor > date.maximumBoothMinor || date.rentals.length) &&
      !date.issuedInvoices.some((invoice) => invoice.status === 'PAID')
        ? 'REVISED'
        : 'CUSTOM'),
  );
  const initial = previous?.terms.expense;
  const [rentalId, setRentalId] = useState(
    initial?.kind === 'RENTAL'
      ? initial.rentalOptionId
      : date?.supplementalRentals?.[0]?.optionId,
  );
  const [description, setDescription] = useState(
    initial?.kind === 'CUSTOM' ? initial.description : '',
  );
  const [amount, setAmount] = useState(
    initial?.kind === 'CUSTOM' ? (initial.amountMinor / 100).toFixed(2) : '',
  );
  const [reason, setReason] = useState(previous?.terms.reason ?? '');
  const [review, setReview] = useState<AdditionalChargeReview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (busy) return;
    const [dollars, cents = ''] = amount.split('.');
    const expense: AdditionalChargeExpense =
      kind === 'CUSTOM'
        ? {
            kind,
            description,
            amountMinor: Number(dollars) * 100 + Number(cents.padEnd(2, '0')),
          }
        : kind === 'RENTAL'
          ? { kind, rentalOptionId: rentalId ?? 0 }
          : { kind };
    if (kind === 'CUSTOM' && !/^\d+(\.\d{1,2})?$/.test(amount)) {
      setError('Enter an amount with up to two decimal places.');
      return;
    }
    const data = {
      membershipId: context.membershipId,
      occurrenceId,
      expense,
      reason,
      previousRequestId: previous?.id,
    };
    setError('');
    setBusy(true);
    try {
      if (review) {
        await api.command({
          action: 'SEND_ADDITIONAL_CHARGE',
          data: { ...data, contentHash: review.contentHash, confirm: true },
        });
        onSaved();
      } else
        setReview(
          (await api.command({
            action: 'PREVIEW_ADDITIONAL_CHARGE',
            data,
          })) as AdditionalChargeReview,
        );
    } catch (failure) {
      setError(safeError(failure).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      size="wide"
      title={review ? 'Review one-time approval' : 'Request one-time approval'}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          {review && (
            <FarmstandButton
              variant="tertiary"
              disabled={busy}
              onClick={() => setReview(undefined)}
            >
              Back
            </FarmstandButton>
          )}
          <FarmstandButton form={form} type="submit" loading={busy}>
            {review ? 'Send to the owner' : 'Review charges'}
          </FarmstandButton>
        </>
      }
    >
      <form
        id={form}
        className="booth-invoice-stage farmstand-controls"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error && <Alert severity="error">{error}</Alert>}
        {review ? (
          <ChargeTerms review={review} />
        ) : (
          <>
            <Field label="Market date" id={`${form}-date`}>
              <FarmstandSelect
                id={`${form}-date`}
                value={occurrenceId ?? ''}
                disabled={!!previous || context.options.length === 1}
                onChange={(event) =>
                  setOccurrenceId(Number(event.target.value))
                }
              >
                {context.options.map((row) => (
                  <option key={row.occurrenceId} value={row.occurrenceId}>
                    {requestDate(row.startsAt, context.timezone)}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
            {date && (
              <p>
                Accepted booth maximum{' '}
                {moneyLabel(date.maximumBoothMinor, date.currency)} · Assigned
                booth {moneyLabel(date.boothMinor, date.currency)}.
                {date.rentals.length > 0 &&
                  ` Outside the agreement: ${date.rentals.map((rental) => `${rental.quantity} × ${rental.name}`).join(', ')}.`}
              </p>
            )}
            {kind === 'REVISED' &&
              date &&
              (date.boothMinor > date.maximumBoothMinor ||
                date.rentals.length > 0) && (
                <Alert severity="warning">
                  {date.boothMinor > date.maximumBoothMinor &&
                    `${moneyLabel(date.boothMinor - date.maximumBoothMinor, date.currency)} of the booth fee is outside the agreement. `}
                  Automatic collection needs the owner’s approval of the revised
                  fees.
                </Alert>
              )}
            <Field label="Expense" id={`${form}-kind`}>
              <FarmstandSelect
                id={`${form}-kind`}
                value={kind}
                disabled={!!previous}
                onChange={(event) =>
                  setKind(event.target.value as AdditionalChargeExpense['kind'])
                }
              >
                <option value="REVISED">Revised booth and rental fees</option>
                <option
                  value="RENTAL"
                  disabled={!date?.supplementalRentals?.length}
                >
                  Additional rental after payment
                </option>
                <option value="CUSTOM">Custom market fee</option>
              </FarmstandSelect>
            </Field>
            {kind === 'RENTAL' && (
              <Field label="Rental" id={`${form}-rental`}>
                <FarmstandSelect
                  id={`${form}-rental`}
                  value={rentalId ?? ''}
                  required
                  onChange={(event) => setRentalId(Number(event.target.value))}
                >
                  <option value="">Choose an allocated rental</option>
                  {date?.supplementalRentals?.map((rental) => (
                    <option key={rental.optionId} value={rental.optionId}>
                      {rental.name}
                    </option>
                  ))}
                </FarmstandSelect>
              </Field>
            )}
            {kind === 'CUSTOM' && (
              <>
                <Field label="Description" id={`${form}-description`}>
                  <Input
                    id={`${form}-description`}
                    required
                    minLength={5}
                    maxLength={160}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </Field>
                <Field label="Amount" id={`${form}-amount`}>
                  <Input
                    id={`${form}-amount`}
                    required
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </Field>
              </>
            )}
            <Field label="Reason" id={`${form}-reason`}>
              <Textarea
                id={`${form}-reason`}
                required
                minLength={5}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </>
        )}
      </form>
    </Dialog>
  );
}

export type VendorChargeState = {
  requests: AdditionalChargeRequest[];
  canDecide: boolean;
};

export function VendorAdditionalCharges({
  api,
  membershipId,
  vendorId,
  occurrenceId,
  initial,
  onChanged,
}: {
  api: ApplicantApplicationsApi;
  membershipId: string;
  vendorId: string;
  occurrenceId?: string;
  initial?: VendorChargeState;
  onChanged?: (result: AdditionalChargeRequest) => void;
}) {
  const input = {
    membershipId: Number(membershipId),
    vendorId: Number(vendorId),
  };
  const read = useCallback(
    () =>
      api.command<{ requests: AdditionalChargeRequest[]; canDecide: boolean }>(
        'ADDITIONAL_CHARGE_READ',
        { membershipId: Number(membershipId), vendorId: Number(vendorId) },
      ),
    [api, membershipId, vendorId],
  );
  const state = useRead(
    `vendor-additional-charges:${vendorId}:${membershipId}`,
    read,
    initial == null,
    { retainPreviousData: true },
  );
  useRefreshBoothFeesOnFocus(state.refresh, initial == null);
  const [selected, setSelected] = useState<AdditionalChargeRequest>();
  const [confirmed, setConfirmed] = useState(false);
  const [feesAccepted, setFeesAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const data = initial ?? state.data;
  const requests =
    data?.requests?.filter(
      (request) =>
        !occurrenceId || request.occurrenceId === Number(occurrenceId),
    ) ?? [];
  const canDecide = selected?.approvalStatus === 'PENDING' && data?.canDecide;
  const future = selected?.futureAgreement;
  async function decide(approve: boolean) {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.command<AdditionalChargeRequest>(
        approve ? 'ADDITIONAL_CHARGE_APPROVE' : 'ADDITIONAL_CHARGE_DECLINE',
        {
          ...input,
          requestId: selected.id,
          contentHash: selected.contentHash,
          confirm: confirmed,
          disclosureVersion: selected.terms.disclosureVersion,
          ...(future && {
            futureContentHash: future.contentHash,
            acceptanceVersion: future.terms.acceptance.version,
            feesAccepted,
            termsAccepted,
          }),
        },
      );
      setSelected(undefined);
      state.refresh();
      onChanged?.(result);
    } catch (failure) {
      setError(safeError(failure).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ReadState loading={false} error={state.error} retry={state.refresh} />
      {!!requests.length && (
        <FarmstandPanel className="markets-list">
          <ChargeHistory
            requests={requests}
            onReview={(request) => {
              setSelected(request);
              setConfirmed(false);
              setFeesAccepted(false);
              setTermsAccepted(false);
              setError('');
            }}
          />
        </FarmstandPanel>
      )}
      {selected && (
        <Dialog
          open
          size="wide"
          title={
            future
              ? 'Current charge and future booth fees'
              : 'One-time additional charge'
          }
          busy={busy}
          onClose={() => setSelected(undefined)}
          actions={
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
                    !confirmed ||
                    (!!future && (!feesAccepted || !termsAccepted))
                  }
                  onClick={() => void decide(true)}
                >
                  Approve
                </FarmstandButton>
              </>
            )
          }
        >
          <div className="booth-invoice-stage">
            {error && <Alert severity="error">{error}</Alert>}
            <ChargeTerms review={selected} />
            {canDecide ? (
              <CheckboxOption
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              >
                {selected.terms.disclosure}
              </CheckboxOption>
            ) : (
              <p>
                {selected.approvalStatus === 'PENDING'
                  ? 'The business owner can respond to this request.'
                  : approvalLabels[selected.approvalStatus]}
              </p>
            )}
            {future && (
              <>
                <p>
                  <strong>Future applicable occurrences</strong>
                </p>
                <FinancialTermsSummary
                  terms={future.terms}
                  showParties={false}
                  showScope
                  pricing="per-market"
                />
                {canDecide && (
                  <>
                    <CheckboxOption
                      checked={feesAccepted}
                      onChange={(event) =>
                        setFeesAccepted(event.target.checked)
                      }
                    >
                      {future.terms.acceptance.feesText ??
                        'I agree to the future fees and taxes shown.'}
                    </CheckboxOption>
                    <CheckboxOption
                      checked={termsAccepted}
                      onChange={(event) =>
                        setTermsAccepted(event.target.checked)
                      }
                    >
                      {future.terms.acceptance.text}
                    </CheckboxOption>
                    <p>
                      After accepting, renew your saved payment authorization
                      for the future agreement in Payment method.
                    </p>
                  </>
                )}
              </>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
