import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Alert } from '@market/ui';
import { FarmstandButton, FarmstandSelect } from '@market/ui/farmstand';
import {
  settledOnlineCharges,
  type BoothInvoice,
  type BoothInvoiceCollection,
  type MarketOperationsData,
  type OperationsCommand,
} from '@market/api';
import { MinorPriceInput } from '../../PriceInput';
import { WizardProgress } from '../../WizardProgress';
import { Check, Control, Entry, moneyLabel } from './common';
import {
  paymentMethodLabel,
  refundFailureMessage,
  refundUnconfirmedMessage,
} from './InvoiceHistory';

type Payment = NonNullable<MarketOperationsData['payments']>[number];
type Preview = {
  shares: {
    principal: number;
    platform: number;
    recovery: number;
    feeTax: number;
    gross: number;
  };
};
export type InvoiceSuccess = { title: string; message: string };
/** A command that reached the server but must not read as a success. */
export type InvoiceResultNotice = {
  kind: 'failure' | 'pending';
  title: string;
  message: string;
};
/** Runs one financial command; the dialog owns busy state and the animated result.
 * `check` may turn a returned record into a failure or pending notice. */
export type InvoiceSubmit = (
  command: OperationsCommand,
  success: InvoiceSuccess,
  failureTitle: string,
  check?: (result: unknown) => InvoiceResultNotice | undefined,
) => Promise<void>;
type ActionProps = {
  invoice: BoothInvoice;
  busy: boolean;
  submit: InvoiceSubmit;
  onBack: () => void;
};

const localNow = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
export const outstanding = (i: BoothInvoice) =>
  i.remainingMinor ?? i.totalMinor - i.paidMinor;

/** Payments that still have principal left to return, with that remainder. */
export function refundablePayments(i: BoothInvoice, payments: Payment[]) {
  return payments
    .filter((p) => !['WAIVED', 'COMPLIMENTARY'].includes(p.method))
    .map((p) => {
      const refunded = (i.refunds ?? [])
        // A failed refund returned no money, so its amount stays refundable.
        .filter((r) => r.paymentId === p.id && r.state !== 'FAILED')
        .reduce((n, r) => n + r.amountMinor, 0);
      return { ...p, refunded, refundable: p.amountMinor - refunded };
    })
    .filter((p) => p.refundable > 0);
}

/** Heading, body and Back/submit row shared by every invoice action view. */
function ActionForm({
  title,
  intro,
  onSubmit,
  onBack,
  busy,
  submitLabel,
  disabled,
  destructive,
  children,
  backLabel = 'Back to invoice',
}: {
  title: string;
  intro?: ReactNode;
  onSubmit: () => void;
  onBack: () => void;
  busy: boolean;
  submitLabel: string;
  disabled?: boolean;
  destructive?: boolean;
  children?: ReactNode;
  backLabel?: string;
}) {
  return (
    <form
      className="booth-invoice-action"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!disabled && !busy) onSubmit();
      }}
    >
      <div className="booth-invoice-action-heading">
        <h3>{title}</h3>
        {intro && <p>{intro}</p>}
      </div>
      <div className="booth-invoice-action-fields">{children}</div>
      <div className="ui-actions ui-modal-actions booth-invoice-action-buttons">
        <FarmstandButton variant="tertiary" onClick={onBack} disabled={busy}>
          {backLabel}
        </FarmstandButton>
        <FarmstandButton
          type="submit"
          variant={destructive ? 'destructive' : 'primary'}
          loading={busy}
          disabled={disabled}
        >
          {submitLabel}
        </FarmstandButton>
      </div>
    </form>
  );
}

/** Label/value money rows; `total` marks the emphasised last row. */
export function MoneyRows({
  rows,
  label,
  title,
  tone,
}: {
  rows: Array<[string, string, ('total' | 'muted')?] | false>;
  label: string;
  /** Visible caption above the rows; `label` names the list either way. */
  title?: string;
  /** `owed`: the danger card of the invoice balance's Outstanding amount. */
  tone?: 'owed';
}) {
  const list = (
    <dl className="booth-invoice-money" data-tone={tone} aria-label={label}>
      {rows
        .filter((r): r is [string, string, ('total' | 'muted')?] => !!r)
        .map(([dt, dd, tone]) => (
          <div key={dt} data-tone={tone}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
    </dl>
  );
  return title ? (
    <div className="booth-invoice-money-group">
      <h4>{title}</h4>
      {list}
    </div>
  ) : (
    list
  );
}

/** Settled online payments: applied to the invoice + online processing fee =
 * total charged to the card. Shared by the manager and vendor invoice views. */
export function CardChargeRows({
  collections,
}: {
  collections?: ReadonlyArray<Pick<BoothInvoiceCollection, 'state' | 'quote'>>;
}) {
  const charges = settledOnlineCharges(collections);
  if (!charges) return null;
  const money = (minor: number) => moneyLabel(minor, charges.currency);
  return (
    <MoneyRows
      title="Card payments"
      label="Card payments"
      rows={[
        ['Applied to invoice', money(charges.base)],
        ['Online processing fee', money(charges.fee)],
        ['Total charged to card', money(charges.gross), 'total'],
      ]}
    />
  );
}

export function PaymentAction({
  invoice: i,
  busy,
  submit,
  onBack,
}: ActionProps) {
  const [method, setMethod] = useState('CASH'),
    [amount, setAmount] = useState(outstanding(i)),
    [note, setNote] = useState(''),
    [paidAt, setPaidAt] = useState(localNow),
    [key] = useState(() => crypto.randomUUID());
  const after = outstanding(i) - amount;
  return (
    <ActionForm
      title="Record a payment"
      intro="Record money the vendor paid outside the platform, in full or in part."
      busy={busy}
      onBack={onBack}
      submitLabel={`Record ${moneyLabel(amount, i.currency)} payment`}
      disabled={amount <= 0 || !paidAt}
      onSubmit={() =>
        void submit(
          {
            action: 'RECORD_PAYMENT',
            id: i.id,
            expectedRevision: i.revision,
            data: {
              idempotencyKey: key,
              amountMinor: amount,
              method,
              note,
              paidAt: new Date(paidAt).toISOString(),
            },
          },
          {
            title: 'Payment recorded',
            message: `${moneyLabel(amount, i.currency)} ${paymentMethodLabel(method).toLowerCase()} payment from ${i.recipientSnapshot.businessName} was added to invoice ${i.id}.`,
          },
          'Payment not recorded',
        )
      }
    >
      <div className="booth-invoice-field-grid">
        <Control label="Payment method">
          {(id) => (
            <FarmstandSelect
              id={id}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {[
                'CASH',
                'CHECK',
                'EXTERNAL',
                'COMPLIMENTARY',
                'WAIVED',
                'OTHER',
              ].map((m) => (
                <option key={m} value={m}>
                  {paymentMethodLabel(m)}
                </option>
              ))}
            </FarmstandSelect>
          )}
        </Control>
        <Control label="Amount received">
          {(id) => (
            <MinorPriceInput
              id={id}
              valueMinor={amount}
              currency={i.currency}
              onMinorChange={setAmount}
              required
            />
          )}
        </Control>
        <Entry
          label="Payment date and time"
          type="datetime-local"
          value={paidAt}
          onChange={setPaidAt}
          required
        />
        <Entry
          label="Payment note"
          maxLength={2000}
          value={note}
          onChange={setNote}
        />
      </div>
      <MoneyRows
        label="Balance after this payment"
        rows={[
          ['Outstanding now', moneyLabel(outstanding(i), i.currency)],
          ['This payment', `−${moneyLabel(amount, i.currency)}`],
          [
            after < 0 ? 'Overpaid by' : 'Outstanding after',
            moneyLabel(Math.abs(after), i.currency),
            'total',
          ],
        ]}
      />
    </ActionForm>
  );
}

export function AdjustAction({
  invoice: i,
  busy,
  submit,
  onBack,
}: ActionProps) {
  const [direction, setDirection] = useState('increase'),
    [amount, setAmount] = useState(0),
    [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    request = useRef({ key: crypto.randomUUID(), returnedAt: localNow() });
  const delta = direction === 'increase' ? amount : -amount;
  const blocked = i.totalMinor + delta < i.paidMinor;
  return (
    <ActionForm
      title="Adjust invoice"
      intro="Add a charge or reduce what the vendor owes. Adjustments never issue refunds."
      busy={busy}
      onBack={onBack}
      submitLabel="Confirm adjustment"
      disabled={!amount || blocked || !reason.trim() || !confirmed}
      onSubmit={() =>
        void submit(
          {
            action: 'ADJUST_INVOICE',
            id: i.id,
            expectedRevision: i.revision,
            data: {
              idempotencyKey: request.current.key,
              reason,
              amountMinor: delta,
              paymentId: 0,
              confirmed,
              fundsReturned: confirmed,
              method: undefined,
              returnedAt: new Date(request.current.returnedAt).toISOString(),
            },
          },
          {
            title: 'Invoice adjusted',
            message: `Invoice ${i.id} now totals ${moneyLabel(i.totalMinor + delta, i.currency)}.`,
          },
          'Adjustment not saved',
        )
      }
    >
      <div className="booth-invoice-field-grid">
        <Control label="Change">
          {(id) => (
            <FarmstandSelect
              id={id}
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="increase">Add or increase a charge</option>
              <option value="decrease">Remove or reduce a charge</option>
            </FarmstandSelect>
          )}
        </Control>
        <Control label="Adjustment amount">
          {(id) => (
            <MinorPriceInput
              id={id}
              valueMinor={amount}
              currency={i.currency}
              onMinorChange={(v) => {
                setAmount(v);
                setConfirmed(false);
              }}
            />
          )}
        </Control>
      </div>
      <Entry
        label="Reason and charge description"
        value={reason}
        maxLength={2000}
        required
        onChange={setReason}
      />
      <MoneyRows
        label="Adjustment summary"
        rows={[
          ['Current total', moneyLabel(i.totalMinor, i.currency)],
          [
            'Adjustment',
            `${delta < 0 ? '−' : '+'}${moneyLabel(Math.abs(delta), i.currency)}`,
          ],
          ['Paid so far', moneyLabel(i.paidMinor, i.currency), 'muted'],
          [
            'Outstanding after',
            moneyLabel(i.totalMinor + delta - i.paidMinor, i.currency),
            'total',
          ],
        ]}
      />
      {blocked && (
        <Alert severity="error">
          Refund the excess payment before reducing this invoice below what has
          been paid.
        </Alert>
      )}
      <Check
        animated
        label="I authorize this invoice change"
        checked={confirmed}
        onChange={setConfirmed}
      />
    </ActionForm>
  );
}

export function CancelAction({
  invoice: i,
  busy,
  submit,
  onBack,
}: ActionProps) {
  const [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    request = useRef({ key: crypto.randomUUID(), returnedAt: localNow() });
  return (
    <ActionForm
      title="Cancel invoice"
      intro="Stop collecting this invoice. No future credit is created."
      busy={busy}
      onBack={onBack}
      destructive
      submitLabel="Cancel invoice"
      disabled={!reason.trim() || !confirmed}
      onSubmit={() =>
        void submit(
          {
            action: 'CANCEL_INVOICE',
            id: i.id,
            expectedRevision: i.revision,
            data: {
              idempotencyKey: request.current.key,
              reason,
              amountMinor: 0,
              paymentId: 0,
              confirmed,
              fundsReturned: confirmed,
              method: undefined,
              returnedAt: new Date(request.current.returnedAt).toISOString(),
            },
          },
          {
            title: i.paidMinor ? 'Cancellation started' : 'Invoice canceled',
            message: i.paidMinor
              ? `Return each payment with Refund payment. Invoice ${i.id} closes once ${moneyLabel(i.paidMinor, i.currency)} is refunded.`
              : `Invoice ${i.id} is no longer collected.`,
          },
          'Invoice not canceled',
        )
      }
    >
      {i.paidMinor > 0 && (
        <Alert severity="warning">
          {moneyLabel(i.paidMinor, i.currency)} has been paid. Cancellation
          stays pending until every payment is returned through its original
          payment method.
        </Alert>
      )}
      <Entry
        label="Reason"
        value={reason}
        maxLength={2000}
        required
        onChange={setReason}
      />
      <Check
        animated
        label="I authorize this invoice change"
        checked={confirmed}
        onChange={setConfirmed}
      />
    </ActionForm>
  );
}

export function IssueAction({ invoice: i, busy, submit, onBack }: ActionProps) {
  const [dueAt, setDueAt] = useState('');
  return (
    <ActionForm
      title="Issue invoice"
      intro={`Send this ${moneyLabel(i.totalMinor, i.currency)} invoice to ${i.recipientSnapshot.businessName}.`}
      busy={busy}
      onBack={onBack}
      submitLabel="Issue invoice"
      onSubmit={() =>
        void submit(
          {
            action: 'ISSUE_INVOICE',
            id: i.id,
            expectedRevision: i.revision,
            data: {
              online: false,
              dueAt: dueAt ? new Date(dueAt).toISOString() : null,
            },
          },
          {
            title: 'Invoice issued',
            message: `${i.recipientSnapshot.businessName} can now pay invoice ${i.id}.`,
          },
          'Invoice not issued',
        )
      }
    >
      <Entry
        label="Due date, optional"
        type="date"
        value={dueAt}
        onChange={setDueAt}
      />
    </ActionForm>
  );
}

export function VoidAction({ invoice: i, busy, submit, onBack }: ActionProps) {
  return (
    <ActionForm
      title="Void and replace"
      intro="Void this unpaid invoice and issue a replacement invoice with the same charges."
      busy={busy}
      onBack={onBack}
      destructive
      submitLabel="Void and issue replacement"
      onSubmit={() =>
        void submit(
          {
            action: 'VOID_REISSUE',
            id: i.id,
            expectedRevision: i.revision,
            data: {},
          },
          {
            title: 'Invoice voided',
            message: `Invoice ${i.id} was voided and a replacement invoice was issued.`,
          },
          'Invoice not voided',
        )
      }
    />
  );
}

/** Card refunds the server could not confirm either way; they keep the invoice frozen. */
export const unconfirmedCardRefunds = (i: BoothInvoice) =>
  (i.refunds ?? []).filter(
    (r) => r.method === 'STRIPE' && r.state === 'REVIEW',
  );

/** Reads a REFUND_PAYMENT result: a FAILED card refund returned no money and a
 * REVIEW one is unconfirmed, so neither may be shown as a success. */
export function refundResultNotice(
  result: unknown,
  fallbackAmount: string,
  currency: string,
): InvoiceResultNotice | undefined {
  const row = result as {
    state?: unknown;
    reviewCode?: unknown;
    amountMinor?: unknown;
  } | null;
  if (!row || typeof row !== 'object') return undefined;
  const code = typeof row.reviewCode === 'string' ? row.reviewCode : null;
  const amount =
    typeof row.amountMinor === 'number'
      ? moneyLabel(row.amountMinor, currency)
      : fallbackAmount;
  if (row.state === 'FAILED')
    return {
      kind: 'failure',
      title: 'Refund failed · money not returned',
      message: refundFailureMessage(code),
    };
  if (row.state === 'REVIEW')
    return {
      kind: 'pending',
      title: 'Refund not confirmed',
      message: refundUnconfirmedMessage(amount),
    };
  return undefined;
}

/** Two-step refund: choose the payment and amount, then review the server's
 * calculation and confirm. */
export function RefundAction({
  invoice: i,
  payments,
  run,
  busy,
  submit,
  onBack,
  onStep,
  overchargedMinor,
}: ActionProps & {
  payments: Payment[];
  run: (c: OperationsCommand) => Promise<unknown>;
  /** Called before the step changes so the dialog can ease its height. */
  onStep: () => void;
  /**
   * Phase G.4 "Refund removed items": the server's overcharged amount. The
   * refund is capped at it and sent with `resolveOvercharge`, so the server
   * lowers the invoice by the same amount and it stays paid.
   */
  overchargedMinor?: number;
}) {
  const id = useId();
  const refundable = refundablePayments(i, payments);
  const resolving = overchargedMinor != null && overchargedMinor > 0;
  // In resolve mode the default is the smaller of the overcharge and what the payment has left.
  const startAmount = (available: number) =>
    resolving ? Math.min(overchargedMinor, available) : available;
  const [step, setStep] = useState(0),
    [paymentId, setPaymentId] = useState(
      refundable.length === 1 ? String(refundable[0]!.id) : '',
    ),
    [amount, setAmount] = useState(
      refundable.length === 1 ? startAmount(refundable[0]!.refundable) : 0,
    ),
    [reason, setReason] = useState(''),
    [returnedAt, setReturnedAt] = useState(localNow),
    [confirmed, setConfirmed] = useState(false),
    [preview, setPreview] = useState<Preview | null>(null),
    [previewing, setPreviewing] = useState(false),
    [problem, setProblem] = useState(0);
  // One idempotency key per refund attempt, so a retry is never applied twice.
  const [request] = useState(() => ({
    key: crypto.randomUUID(),
    date: new Date().toISOString(),
  }));
  const payment = refundable.find((p) => String(p.id) === paymentId);
  const stripe = payment?.method === 'STRIPE';
  const tooMuch = !!payment && amount > payment.refundable;
  const overLimit = resolving && amount > overchargedMinor;
  const pending = i.status === 'CANCEL_PENDING';
  const data = {
    idempotencyKey: request.key,
    reason,
    amountMinor: amount,
    paymentId: Number(paymentId),
    confirmed,
    fundsReturned: confirmed,
    method: payment?.method,
    returnedAt:
      stripe || !returnedAt ? request.date : new Date(returnedAt).toISOString(),
  };
  const change = () => {
    setPreview(null);
    setConfirmed(false);
  };
  const review = async () => {
    if (previewing) return;
    setPreviewing(true);
    try {
      const result = (await run({
        action: 'PREVIEW_INVOICE_REFUND',
        id: i.id,
        expectedRevision: i.revision,
        data,
      })) as Preview | undefined;
      if (result?.shares) {
        onStep();
        setPreview(result);
        setStep(1);
      } else setProblem((n) => n + 1);
    } catch {
      setProblem((n) => n + 1);
    } finally {
      setPreviewing(false);
    }
  };
  const working = busy || previewing;
  return (
    <div className="reward-wizard booth-invoice-refund">
      <WizardProgress
        steps={['Choose payment', 'Review and confirm']}
        step={step}
        label="Refund progress"
      />
      <div className="booth-invoice-stage" key={step}>
        {step === 0 ? (
          <ActionForm
            title="Which payment are you refunding?"
            intro={
              resolving
                ? `Refunds ${moneyLabel(amount > 0 ? amount : overchargedMinor, i.currency)} for items removed after payment and lowers this invoice by the same amount. The invoice stays paid.`
                : pending
                  ? 'Return each original payment to finish cancelling this invoice.'
                  : 'A refund corrects a payment and adds the amount back to what the vendor owes. To stop collecting entirely, cancel the invoice instead.'
            }
            busy={working}
            onBack={onBack}
            submitLabel="Review refund"
            disabled={
              !payment ||
              amount <= 0 ||
              tooMuch ||
              overLimit ||
              !reason.trim() ||
              (!stripe && !returnedAt)
            }
            onSubmit={() => void review()}
          >
            <Control label="Original payment">
              {(cid) => (
                <FarmstandSelect
                  id={cid}
                  value={paymentId}
                  onChange={(e) => {
                    const next = refundable.find(
                      (p) => String(p.id) === e.target.value,
                    );
                    setPaymentId(e.target.value);
                    setAmount(next ? startAmount(next.refundable) : 0);
                    change();
                  }}
                >
                  <option value="">Choose a payment</option>
                  {refundable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {paymentMethodLabel(p.method)} ·{' '}
                      {moneyLabel(p.amountMinor, p.currency)} ·{' '}
                      {new Date(p.paidAt).toLocaleDateString()}
                    </option>
                  ))}
                </FarmstandSelect>
              )}
            </Control>
            {payment && (
              <MoneyRows
                label="Selected payment"
                rows={[
                  [
                    'Paid',
                    `${moneyLabel(payment.amountMinor, i.currency)} on ${new Date(payment.paidAt).toLocaleDateString()}`,
                  ],
                  payment.refunded > 0 && [
                    'Already refunded',
                    moneyLabel(payment.refunded, i.currency),
                    'muted',
                  ],
                  [
                    'Available to refund',
                    moneyLabel(payment.refundable, i.currency),
                    'total',
                  ],
                ]}
              />
            )}
            <div className="booth-invoice-field-grid">
              <Control label="Amount to refund">
                {(cid) => (
                  <div className="booth-invoice-amount">
                    <MinorPriceInput
                      id={cid}
                      valueMinor={amount}
                      currency={i.currency}
                      aria-describedby={
                        tooMuch || overLimit ? `${id}-limit` : undefined
                      }
                      onMinorChange={(v) => {
                        setAmount(v);
                        change();
                      }}
                    />
                    {payment && amount !== startAmount(payment.refundable) && (
                      <FarmstandButton
                        variant="tertiary"
                        size="compact"
                        onClick={() => {
                          setAmount(startAmount(payment.refundable));
                          change();
                        }}
                      >
                        Refund all
                      </FarmstandButton>
                    )}
                  </div>
                )}
              </Control>
              {payment && !stripe && (
                <Entry
                  label="Date the money was returned"
                  type="datetime-local"
                  value={returnedAt}
                  required
                  onChange={(v) => {
                    setReturnedAt(v);
                    change();
                  }}
                />
              )}
            </div>
            {tooMuch && (
              <p id={`${id}-limit`} className="booth-invoice-field-error">
                This payment has {moneyLabel(payment!.refundable, i.currency)}{' '}
                left to refund.
              </p>
            )}
            {!tooMuch && overLimit && (
              <p id={`${id}-limit`} className="booth-invoice-field-error">
                Refund up to {moneyLabel(overchargedMinor, i.currency)}, the
                amount paid for items since removed.
              </p>
            )}
            <Entry
              label="Reason"
              value={reason}
              maxLength={2000}
              required
              onChange={(v) => {
                setReason(v);
                change();
              }}
            />
            {payment && !stripe && (
              <Alert severity="info">
                Give the money back first (for example, cash or a check).
                Recording this refund documents that you returned it; it does
                not move money.
              </Alert>
            )}
            {problem > 0 && (
              <div key={problem} className="booth-invoice-shake">
                <Alert severity="error">
                  The refund could not be calculated. Check the details and try
                  again.
                </Alert>
              </div>
            )}
          </ActionForm>
        ) : (
          preview && (
            <ActionForm
              title="Review and confirm"
              intro={`Refunding ${paymentMethodLabel(payment?.method ?? '').toLowerCase()} payment ${paymentId} to ${i.recipientSnapshot.businessName}.`}
              busy={busy}
              backLabel="Edit refund"
              onBack={() => {
                onStep();
                setStep(0);
                setConfirmed(false);
              }}
              submitLabel={`Confirm ${moneyLabel(preview.shares.gross, i.currency)} refund`}
              disabled={!confirmed}
              onSubmit={() =>
                void submit(
                  {
                    action: 'REFUND_PAYMENT',
                    id: i.id,
                    expectedRevision: i.revision,
                    data: resolving
                      ? { ...data, resolveOvercharge: true }
                      : data,
                  },
                  {
                    title: 'Refund recorded',
                    message: `${moneyLabel(preview.shares.gross, i.currency)} returned to ${i.recipientSnapshot.businessName} by ${paymentMethodLabel(payment?.method ?? '').toLowerCase()}.`,
                  },
                  'Refund not recorded',
                  // A FAILED or unconfirmed card refund is never shown as returned.
                  (result) =>
                    refundResultNotice(
                      result,
                      moneyLabel(preview.shares.gross, i.currency),
                      i.currency,
                    ),
                )
              }
            >
              <MoneyRows
                title="Refund"
                label="Refund calculated by the server"
                rows={[
                  [
                    'Invoice amount',
                    moneyLabel(preview.shares.principal, i.currency),
                  ],
                  preview.shares.platform > 0 && [
                    'Online payment fee',
                    moneyLabel(preview.shares.platform, i.currency),
                    'muted',
                  ],
                  preview.shares.recovery > 0 && [
                    'Processing recovery',
                    moneyLabel(preview.shares.recovery, i.currency),
                    'muted',
                  ],
                  preview.shares.feeTax > 0 && [
                    'Fee tax',
                    moneyLabel(preview.shares.feeTax, i.currency),
                    'muted',
                  ],
                  [
                    'Vendor receives',
                    moneyLabel(preview.shares.gross, i.currency),
                    'total',
                  ],
                ]}
              />
              {preview.shares.platform > 0 && (
                <p className="markets-muted">
                  The platform fee is returned to the market separately and is
                  counted once in the vendor total.
                </p>
              )}
              <MoneyRows
                title="Invoice after this refund"
                label="Invoice after the refund"
                rows={[
                  resolving && [
                    'Invoice total',
                    moneyLabel(
                      i.totalMinor - preview.shares.principal,
                      i.currency,
                    ),
                  ],
                  [
                    'Paid',
                    moneyLabel(
                      i.paidMinor - preview.shares.principal,
                      i.currency,
                    ),
                  ],
                  [
                    'Outstanding',
                    // Resolving an overcharge lowers the total by the same amount, so nothing becomes due.
                    pending || resolving
                      ? moneyLabel(
                          Math.max(0, pending ? 0 : outstanding(i)),
                          i.currency,
                        )
                      : moneyLabel(
                          outstanding(i) + preview.shares.principal,
                          i.currency,
                        ),
                    'total',
                  ],
                ]}
              />
              <Check
                animated
                label={
                  stripe
                    ? 'I authorize this refund'
                    : 'I confirm the money was returned using the original payment method'
                }
                checked={confirmed}
                onChange={setConfirmed}
              />
            </ActionForm>
          )
        )}
      </div>
    </div>
  );
}

type ReminderReview = {
  token: string;
  recipients: {
    id: number;
    invoiceNumber: string;
    vendor: string;
    destination: string;
    amount: number;
    currency: string;
    purpose: string;
  }[];
};
type ReminderResult = {
  queued: number;
  skipped: number;
  failed: number;
  uncertain: number;
};

/** Reuses the native invoice action form for the reviewed reminder recipient. */
export function ReminderAction({
  invoice,
  run,
  onBack,
}: {
  invoice: BoothInvoice;
  run: (command: OperationsCommand) => Promise<unknown>;
  onBack: () => void;
}) {
  const [review, setReview] = useState<ReminderReview | null>(null);
  const [result, setResult] = useState<ReminderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const lock = useRef(false);
  async function act() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      if (review) {
        const value = (await run({
          action: 'QUEUE_INVOICE_REMINDERS',
          data: { token: review.token },
        })) as ReminderResult | undefined;
        if (value) setResult(value);
        else
          setProblem(
            'The queue result is unconfirmed. Check Email Activity before making another request.',
          );
      } else {
        const value = (await run({
          action: 'PREVIEW_INVOICE_REMINDERS',
          data: { invoiceIds: [invoice.id] },
        })) as ReminderReview | undefined;
        if (value?.recipients.length) setReview(value);
        else
          setProblem(
            'This invoice is unavailable for a reminder. Check the invoice, email credit balance, and Email Activity.',
          );
      }
    } catch {
      setProblem(
        'The reminder result could not be confirmed. Check Email Activity.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const recipient = review?.recipients[0];
  return (
    <ActionForm
      title="Invoice reminder"
      intro="Review the recipient and balance before queueing the reminder."
      onSubmit={() => void act()}
      onBack={onBack}
      busy={busy}
      disabled={!!result || !!(review && problem)}
      submitLabel={review ? 'Queue reminder' : 'Get reminder preview'}
    >
      {recipient && (
        <MoneyRows
          label="Reminder details"
          rows={[
            ['Recipient', recipient.destination],
            ['Invoice', recipient.invoiceNumber || '#' + recipient.id],
            ['Outstanding', moneyLabel(recipient.amount, recipient.currency)],
            [
              'Purpose',
              recipient.purpose === 'INVOICE_OVERDUE'
                ? 'Overdue reminder'
                : 'Invoice due notice',
            ],
          ]}
        />
      )}
      {problem && <Alert severity="warning">{problem}</Alert>}
      {result && (
        <Alert severity={result.queued ? 'success' : 'info'}>
          {result.queued} queued, {result.skipped} skipped, {result.failed}{' '}
          failed, {result.uncertain} need reconciliation. Check Email Activity
          for delivery status.
        </Alert>
      )}
    </ActionForm>
  );
}
