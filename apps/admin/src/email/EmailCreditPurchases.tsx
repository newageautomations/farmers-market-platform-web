import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  EmailCreditCheckout,
  EmailCreditOffer,
  EmailCreditPurchase,
  createEmailCreditPurchaseApi,
} from '@market/api';
import { safeError } from '@market/api';
import { formatMoney } from '@market/config';
import { Alert, Badge, Dialog, EmptyState, Field, Radio } from '@market/ui';
import {
  FarmstandButton,
  FarmstandLink,
  FarmstandPagination,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import { SettingsPanel } from '@market/ui/workspace';
import { usePhoneRecords } from '../market/mobile';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import { emailPurposeLabels } from './EmailActivity';
import { EmailCreditUsage, type EmailCreditClient } from './EmailCredits';

const pageSize = 15;
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const quantity = (value: number) => value.toLocaleString();
type CreditPurchaseClient = ReturnType<typeof createEmailCreditPurchaseApi>;

export function EmailCreditPurchases({
  api,
  queryString,
  activityHref,
}: {
  api: EmailCreditClient;
  queryString: string;
  activityHref?: string;
}) {
  const [open, setOpen] = useState<true | string | null>(null);
  const [revision, setRevision] = useState(0);
  const offers = useRead('email-credit-purchase-access', api.creditOffers);
  const params = new URLSearchParams(queryString);
  const reference = params.get('purchase');
  const checkout = params.get('checkout');
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return (
    <>
      {reference && (checkout === 'return' || checkout === 'cancel') && (
        <CheckoutReturn
          key={reference}
          api={api}
          reference={reference}
          cancelled={checkout === 'cancel'}
          onChange={refresh}
        />
      )}
      <EmailCreditUsage
        api={api}
        revision={revision}
        showDetails
        actions={
          offers.data?.canPurchase ? (
            <FarmstandButton variant="primary" onClick={() => setOpen(true)}>
              Buy credits
            </FarmstandButton>
          ) : undefined
        }
      />
      {offers.error && (
        <ReadState
          {...offers}
          retry={offers.refresh}
          label="Checking purchase availability"
        />
      )}
      {offers.data?.canManage && !offers.data.canPurchase && (
        <Alert severity="warning">
          Payment setup is currently unavailable for this business.
        </Alert>
      )}
      <PurchaseHistory
        api={api}
        revision={revision}
        onResume={offers.data?.canManage ? setOpen : undefined}
      />
      <UsageHistory api={api} revision={revision} activityHref={activityHref} />
      {open && (
        <BuyCreditsDialog
          api={api}
          reference={typeof open === 'string' ? open : undefined}
          onClose={() => setOpen(null)}
          onPurchase={refresh}
        />
      )}
    </>
  );
}

export function CheckoutReturn({
  api,
  reference,
  cancelled,
  onChange,
}: {
  api: CreditPurchaseClient;
  reference: string;
  cancelled: boolean;
  onChange: () => void;
}) {
  const load = useCallback(
    () => api.creditPurchase(reference),
    [api, reference],
  );
  const { data, loading, error, refresh } = useRead(reference, load, true, {
    retainPreviousData: true,
  });
  const status = data && purchaseStatus(data);
  const pending = status === 'Payment pending' || status === 'Grant pending';
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (status && !pending) onChange();
  }, [status, pending, onChange]);
  useEffect(() => {
    if (loading || !pending || cancelled || checks >= 24) return;
    const timeout = window.setTimeout(() => {
      setChecks((value) => value + 1);
      refresh();
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [loading, pending, cancelled, checks, refresh]);

  if (error)
    return (
      <Alert severity="warning">
        This purchase could not be loaded for the current business.
      </Alert>
    );
  if (!data) return <Alert>Checking the payment and credit grant.</Alert>;
  if (status === 'Credits granted')
    return (
      <Alert severity="success">
        {quantity(data.quantity)} additional credits were granted.
      </Alert>
    );
  if (status === 'Refunded' || status === 'In review')
    return (
      <Alert severity="warning">This purchase is {status.toLowerCase()}.</Alert>
    );
  if (status === 'Expired' || status === 'Failed')
    return (
      <Alert severity="warning">
        Checkout {status.toLowerCase()}. No credits were granted.
      </Alert>
    );
  if (cancelled && status === 'Payment pending')
    return (
      <Alert>
        Checkout was cancelled before payment was confirmed. You can resume an
        open session from Purchase history.
      </Alert>
    );
  return (
    <Alert>
      Payment or fulfillment is processing. Credits appear after verification.{' '}
      <FarmstandButton
        type="button"
        variant="tertiary"
        disabled={loading}
        onClick={refresh}
      >
        Check status
      </FarmstandButton>
    </Alert>
  );
}

const checkoutMessages = {
  RETRYABLE:
    'Checkout could not finish preparing. You can resume this purchase safely.',
  UNAVAILABLE:
    'Payment setup is currently unavailable. Contact Farmerlane support if this continues.',
  EXPIRED:
    'This checkout has expired. Open Buy credits to start a new purchase.',
  FAILED:
    'Checkout could not be prepared for this purchase. Check Purchase history before starting again.',
  INELIGIBLE: 'This business can no longer continue this purchase.',
  PROCESSING:
    'The payment is being checked. Follow its status in Purchase history.',
  REVIEW:
    'This purchase is under review. Follow its status in Purchase history.',
};

export async function waitForCreditCheckout(
  initial: EmailCreditCheckout,
  read: CreditPurchaseClient['creditCheckout'],
  signal: AbortSignal,
  onState: (state: EmailCreditCheckout['state']) => void = () => {},
) {
  let current = initial;
  while (
    (current.state === 'PREPARING' || current.state === 'RETRYABLE') &&
    !signal.aborted
  ) {
    onState(current.state);
    await new Promise<void>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = window.setTimeout(
        done,
        current.state === 'RETRYABLE' ? 5000 : 2000,
      );
      signal.addEventListener('abort', done, { once: true });
    });
    if (!signal.aborted) current = await read(initial.reference, signal);
  }
  return current;
}

export function BuyCreditsDialog({
  api,
  reference,
  onClose,
  onPurchase,
  ai = false,
}: {
  api: CreditPurchaseClient;
  reference?: string;
  onClose: () => void;
  onPurchase: () => void;
  ai?: boolean;
}) {
  const offers = useRead('select-credit-package', api.creditOffers, !reference);
  const [selection, select] = useState<string>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [closed, setClosed] = useState(false);
  const [intent, setIntent] = useState(reference);
  const active = useRef<AbortController | null>(null);
  const requests = useRef(new Map<string, string>());
  const current = offers.data?.packages.find((row) => row.id === selection);
  useEffect(
    () => () => {
      const controller = active.current;
      active.current = null;
      controller?.abort();
    },
    [],
  );

  async function start(row?: EmailCreditOffer) {
    if (active.current || (!intent && !row)) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(
      () => controller.abort('timeout'),
      75_000,
    );
    const { signal } = controller;
    setPending(true);
    setMessage('');
    let redirecting = false;
    try {
      let initial: EmailCreditCheckout;
      if (intent) initial = await api.resumeCreditCheckout(intent, signal);
      else {
        const { id, revision } = row!;
        const key = `${id}:${revision}`;
        const requestKey = requests.current.get(key) ?? crypto.randomUUID();
        requests.current.set(key, requestKey);
        initial = await api.startCreditPurchase(
          { packageId: id, packageRevision: revision, requestKey },
          signal,
        );
      }
      if (signal.aborted) return;
      setIntent(initial.reference);
      onPurchase();
      const result = await waitForCreditCheckout(
        initial,
        api.creditCheckout,
        signal,
        (state) =>
          setMessage(
            state === 'RETRYABLE'
              ? 'Checkout hit a temporary problem. We’re checking this purchase again.'
              : '',
          ),
      );
      if (signal.aborted) return;
      if (result.state === 'READY' && result.url) {
        window.location.assign(result.url);
        redirecting = true;
      } else if (result.state !== 'PREPARING' && result.state !== 'READY') {
        setMessage(checkoutMessages[result.state]);
        setClosed(!['RETRYABLE', 'UNAVAILABLE'].includes(result.state));
      } else {
        setMessage(checkoutMessages.RETRYABLE);
      }
    } catch (error) {
      if (signal.aborted) return;
      const safe = safeError(error);
      onPurchase();
      if (
        ['network', 'unavailable', 'graphql', 'unknown'].includes(safe.kind)
      ) {
        setMessage(
          'Payment preparation could not be confirmed. Check Purchase history to resume this attempt.',
        );
      } else {
        setMessage(safe.message);
        if (safe.kind === 'forbidden') setClosed(true);
        if (!intent && (safe.kind === 'validation' || safe.kind === 'conflict'))
          offers.refresh();
      }
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller && signal.reason === 'timeout') {
        setMessage(
          'Checkout is taking longer than expected. Check Purchase history to resume this purchase.',
        );
        onPurchase();
      }
      if (active.current === controller && !redirecting) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <Dialog
      open
      title={
        ai
          ? reference
            ? 'Resume TEST AI credit purchase'
            : 'Buy AI credits'
          : reference
            ? 'Resume email credit purchase'
            : 'Buy credits'
      }
      size="standard"
      description={
        ai
          ? 'Stripe TEST checkout. These packs use synthetic values and no real money.'
          : reference
            ? 'Continue with the price and credits saved for this purchase.'
            : 'One-time purchase. Additional credits carry over when your billing period renews.'
      }
      className="farmstand-controls"
      onClose={onClose}
      actions={
        <>
          <FarmstandButton variant="secondary" onClick={onClose}>
            {pending ? 'Close' : 'Cancel'}
          </FarmstandButton>
          <FarmstandButton
            variant="primary"
            loading={pending}
            disabled={closed || (!intent && (!current || offers.loading))}
            onClick={() => void start(current)}
          >
            {pending
              ? 'Preparing checkout'
              : intent
                ? 'Resume payment'
                : 'Continue to payment'}
          </FarmstandButton>
        </>
      }
    >
      {!reference && (
        <ReadState
          {...offers}
          retry={offers.refresh}
          skeleton="spinner"
          label="Loading credit packages"
        />
      )}
      {pending && <Alert>Preparing your secure Stripe Checkout.</Alert>}
      {message && <Alert severity="warning">{message}</Alert>}
      {!reference &&
        offers.data &&
        (!offers.data.packages.length ? (
          <EmptyState title="No packages available for this business" />
        ) : (
          <div
            role="radiogroup"
            aria-label="Credit package"
            className="form-grid"
          >
            {offers.data.packages.map((row) => (
              <label key={row.id}>
                <Radio
                  name={ai ? 'ai-credit-package' : 'email-credit-package'}
                  checked={selection === row.id}
                  disabled={pending}
                  onChange={() => {
                    select(row.id);
                    setIntent(undefined);
                    setClosed(false);
                    setMessage('');
                  }}
                />{' '}
                <strong>
                  {ai ? row.name : `${quantity(row.quantity)} credits`}
                </strong>
                {ai &&
                  ` · ${quantity(row.quantity)} ${row.quantity === 1 ? 'credit' : 'credits'}`}
                {' · '}
                {formatMoney(row.amount, row.currency)}
                {row.description && <span> · {row.description}</span>}
              </label>
            ))}
          </div>
        ))}
    </Dialog>
  );
}
export function purchaseStatus(row: EmailCreditPurchase) {
  if (row.reconciliation === 'REFUNDED') return 'Refunded';
  if (row.reconciliation !== 'CLEAR') return 'In review';
  if (row.fulfillmentStatus === 'GRANTED') return 'Credits granted';
  if (row.paymentStatus === 'PAID') return 'Grant pending';
  if (row.paymentStatus === 'FAILED') return 'Failed';
  if (row.paymentStatus === 'EXPIRED') return 'Expired';
  return 'Payment pending';
}

function PurchaseHistory({
  api,
  revision,
  onResume,
}: {
  api: EmailCreditClient;
  revision: number;
  onResume?: (reference: string) => void;
}) {
  const filterId = useId();
  const [skip, setSkip] = useState(0);
  const [paymentStatus, setPaymentStatus] =
    useState<EmailCreditPurchase['paymentStatus']>();
  const records = usePhoneRecords();
  const load = useCallback(
    () => api.creditPurchases(skip, pageSize, paymentStatus),
    [api, skip, paymentStatus],
  );
  const read = useRead(
    `credit-purchases:${skip}:${revision}:${paymentStatus}`,
    load,
  );
  return (
    <SettingsPanel icon="receipt-text" title="Purchase history">
      <div className="email-toolbar">
        <Field id={filterId} label="Payment status">
          <FarmstandSelect
            id={filterId}
            value={paymentStatus ?? ''}
            onChange={(event) => {
              setPaymentStatus(
                (event.target.value || undefined) as
                  EmailCreditPurchase['paymentStatus'] | undefined,
              );
              setSkip(0);
            }}
          >
            <option value="">All payments</option>
            <option value="PENDING">Pending</option>
            <option value="PAID">Paid</option>
            <option value="FAILED">Failed</option>
            <option value="EXPIRED">Expired</option>
          </FarmstandSelect>
        </Field>
      </div>
      <ReadState
        {...read}
        retry={read.refresh}
        label="Loading purchase history"
      />
      {read.data &&
        (read.data.items.length ? (
          <>
            <FarmstandTable
              label="Email credit purchases"
              headings={['Package', 'Date', 'Amount paid', 'Status', 'Actions']}
              recordDetails={records({ status: 3, action: 4 })}
            >
              {read.data.items.map((row) => {
                const status = purchaseStatus(row);
                return (
                  <tr key={row.reference}>
                    <th scope="row">
                      {row.packageName}
                      <br />
                      {quantity(row.quantity)} credits
                    </th>
                    <td>{date.format(new Date(row.createdAt))}</td>
                    <td>
                      {row.totalPaid == null
                        ? 'Unpaid'
                        : formatMoney(row.totalPaid, row.currency)}
                      {row.refundedAmount > 0 && (
                        <>
                          <br />
                          {formatMoney(row.refundedAmount, row.currency)}{' '}
                          refunded
                        </>
                      )}
                    </td>
                    <td>
                      <Badge
                        tone={
                          status === 'Credits granted'
                            ? 'success'
                            : status === 'In review' || pendingLabel(status)
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {status}
                      </Badge>
                      {row.paymentStatus === 'PAID' &&
                        row.fulfillmentStatus === 'WITHHELD' && (
                          <>
                            <br />
                            Credits withheld
                          </>
                        )}
                    </td>
                    <td>
                      {row.paymentStatus === 'PENDING' &&
                        row.reconciliation === 'CLEAR' &&
                        onResume && (
                          <FarmstandButton
                            variant="tertiary"
                            onClick={() => onResume(row.reference)}
                          >
                            Resume checkout
                          </FarmstandButton>
                        )}
                      {row.receiptUrl && (
                        <FarmstandLink
                          href={row.receiptUrl}
                          appearance="text"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          View receipt
                        </FarmstandLink>
                      )}
                    </td>
                  </tr>
                );
              })}
            </FarmstandTable>
            <CreditPagination
              label="Purchases"
              skip={skip}
              total={read.data.total}
              change={setSkip}
            />
          </>
        ) : (
          <EmptyState
            title={
              paymentStatus
                ? 'No purchases with this payment status'
                : 'No credit purchases yet'
            }
          />
        ))}
    </SettingsPanel>
  );
}

function pendingLabel(status: string) {
  return status === 'Payment pending' || status === 'Grant pending';
}

function UsageHistory({
  api,
  revision,
  activityHref,
}: {
  api: EmailCreditClient;
  revision: number;
  activityHref?: string;
}) {
  const [skip, setSkip] = useState(0);
  const read = useRead(`credit-usage:${revision}`, api.usageHistory);
  const total = read.data?.length ?? 0;
  const offset = Math.min(
    skip,
    Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize,
  );
  const rows = read.data?.slice(offset, offset + pageSize);
  return (
    <SettingsPanel icon="clipboard-list" title="Credit usage history">
      <ReadState {...read} retry={read.refresh} label="Loading credit usage" />
      {rows &&
        (rows.length ? (
          <>
            <FarmstandTable
              label="Credit usage"
              headings={['Date', 'Credits', 'Email']}
            >
              {rows.map((row) => {
                const label = row.purpose && emailPurposeLabels[row.purpose];
                return (
                  <tr key={row.key}>
                    <th scope="row">{date.format(new Date(row.date))}</th>
                    <td>{quantity(row.amount)}</td>
                    <td>
                      {row.activityId && activityHref ? (
                        <RouteLink
                          variant="text"
                          to={`${activityHref}?email=${encodeURIComponent(row.activityId)}`}
                        >
                          {label || 'View email'}
                        </RouteLink>
                      ) : (
                        label || 'Email details unavailable'
                      )}
                    </td>
                  </tr>
                );
              })}
            </FarmstandTable>
            <CreditPagination
              label="Usage records"
              skip={offset}
              total={total}
              change={setSkip}
            />
          </>
        ) : (
          <EmptyState title="No email credits used yet" />
        ))}
    </SettingsPanel>
  );
}

function CreditPagination({
  label,
  skip,
  total,
  change,
}: {
  label: string;
  skip: number;
  total: number;
  change: (skip: number) => void;
}) {
  return (
    <FarmstandPagination
      label={label}
      summary={`Showing ${skip + 1} to ${Math.min(skip + pageSize, total)} of ${quantity(total)}`}
      hasPrevious={skip > 0}
      hasNext={skip + pageSize < total}
      onPrevious={() => change(Math.max(0, skip - pageSize))}
      onNext={() => change(skip + pageSize)}
    />
  );
}
