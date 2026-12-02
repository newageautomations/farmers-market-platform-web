import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { formatMoney } from '@market/config';
import { Alert, Button } from '@market/ui';
import {
  boothInvoiceElementOptions,
  loadStripeSdk,
  type StripePaymentClient,
  type StripePaymentElements,
} from '@market/ui/stripe-card';

export type GuestInvoiceCheckout =
  | {
      state: 'READY';
      quote: { currency: string; fee: number; feeTax: number; gross: number };
      quoteKey: string;
    }
  | { state: 'PROCESSING'; attemptId?: number }
  | { state: 'REVIEW' }
  | { state: 'PAID' };

type Payment = {
  id: number;
  state:
    | 'PREPARED'
    | 'CARD_REQUIRED'
    | 'PROCESSING'
    | 'CAPTURED'
    | 'COMPLETED'
    | 'CANCELED'
    | 'REVIEW';
  reviewCode: string | null;
  publishableKey: string;
  account: string;
  clientSecret?: string;
};
type Entry = Payment & { clientSecret: string };
const invoicePath = '/auth/invoice';
const returnKey = (id: number) => `guest-invoice-payment:${id}`;
const needsReview = (payment: Payment) =>
  payment.state === 'REVIEW' ||
  (!!payment.reviewCode &&
    payment.state !== 'PROCESSING' &&
    payment.state !== 'CAPTURED');

function reloadInvoice(capability: string) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = invoicePath;
  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'capability';
  input.value = capability;
  form.append(input);
  document.body.append(form);
  form.submit();
}

export function GuestBoothInvoicePayment({
  capability,
  checkout,
  returning,
}: {
  capability: string;
  checkout: Exclude<GuestInvoiceCheckout, { state: 'REVIEW' | 'PAID' }>;
  returning?: number;
}) {
  const [entry, setEntry] = useState<Entry>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState(false);
  const [changed, setChanged] = useState(false);
  const [pending, setPending] = useState<number | undefined>(
    returning ??
      (checkout.state === 'PROCESSING' ? checkout.attemptId : undefined),
  );
  const host = useRef<HTMLDivElement>(null);
  const form = useRef<{
    client: StripePaymentClient;
    elements: StripePaymentElements;
  }>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!entry || !host.current) return;
    let active = true;
    let destroy: (() => void) | undefined;
    void loadStripeSdk()
      .then((factory) => {
        if (!active || !host.current) return;
        const client = factory(entry.publishableKey, {
          stripeAccount: entry.account,
        });
        const elements = client.elements({ clientSecret: entry.clientSecret });
        const payment = elements.create('payment', boothInvoiceElementOptions);
        form.current = { client, elements };
        destroy = () => payment.destroy();
        payment.on('change', (event) => {
          if (active) setReady(event.complete && !event.error);
        });
        payment.mount(host.current);
      })
      .catch(() => {
        if (active) {
          setEntry(undefined);
          setError('The secure payment form could not load. Please try again.');
        }
      });
    return () => {
      active = false;
      destroy?.();
      form.current = null;
    };
  }, [entry]);

  async function request(
    action:
      | { action: 'START'; quoteKey: string }
      | { action: 'STATUS'; attemptId: string },
  ) {
    const response = await fetch(invoicePath, {
      method: 'POST',
      body: new URLSearchParams({ capability, ...action }),
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    const result = (await response.json()) as {
      state: string;
      payment?: Payment;
    };
    if (result.state === 'QUOTE_CHANGED') {
      setChanged(true);
      return;
    }
    if (!result.payment) throw new Error('Payment unavailable');
    return result.payment;
  }

  async function check(id: number, retryMessage = '') {
    const payment = await request({ action: 'STATUS', attemptId: String(id) });
    if (payment) applyStatus(payment, retryMessage);
  }

  function applyStatus(payment: Payment, retryMessage = '') {
    if (payment.state === 'COMPLETED') {
      setPending(undefined);
      reloadInvoice(capability);
    } else if (needsReview(payment)) {
      setReview(true);
      setEntry(undefined);
      setPending(undefined);
    } else if (
      payment.state === 'CANCELED' ||
      payment.state === 'CARD_REQUIRED'
    ) {
      setPending(undefined);
      if (payment.state === 'CANCELED' || checkout.state === 'PROCESSING') {
        setChanged(true);
        setEntry(undefined);
      }
      setError(
        retryMessage || 'The payment did not complete. Please try again.',
      );
    } else {
      setPending(payment.id);
      setEntry(undefined);
    }
  }

  async function run(task: () => Promise<void>, failure: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  function checkPayment(id: number) {
    return run(
      () => check(id),
      'The payment could not be verified yet. Please check its status again.',
    );
  }

  const checkInBackground = useEffectEvent((id: number) => {
    void checkPayment(id);
  });

  // Reconcile the original attempt after provider authentication or delayed settlement.
  useEffect(() => {
    if (!pending) return;
    const first =
      pending === returning
        ? window.setTimeout(() => checkInBackground(pending), 0)
        : undefined;
    let remaining = 5;
    const timer = window.setInterval(() => {
      if (busyRef.current) return;
      checkInBackground(pending);
      if (--remaining === 0) window.clearInterval(timer);
    }, 4500);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [pending, returning]);

  const start = () => {
    if (checkout.state !== 'READY') return;
    void run(async () => {
      const payment = await request({
        action: 'START',
        quoteKey: checkout.quoteKey,
      });
      if (!payment) return;
      if (payment.state === 'COMPLETED') {
        reloadInvoice(capability);
      } else if (needsReview(payment)) {
        setReview(true);
      } else if (payment.state === 'CARD_REQUIRED' && payment.clientSecret) {
        setReady(false);
        setEntry({ ...payment, clientSecret: payment.clientSecret });
      } else if (payment.state === 'CANCELED') {
        setChanged(true);
      } else {
        setPending(payment.id);
      }
    }, 'Secure payment could not be opened. Please try again.');
  };

  const submit = () => {
    if (!entry || !ready || !form.current) return;
    const { client, elements } = form.current;
    const confirmPayment = client.confirmPayment?.bind(client);
    if (!confirmPayment) return;
    void run(async () => {
      const current = await request({
        action: 'STATUS',
        attemptId: String(entry.id),
      });
      if (current?.state !== 'CARD_REQUIRED' || current.reviewCode) {
        if (current) applyStatus(current);
        return;
      }
      const returnUrl = new URL(invoicePath, window.location.origin);
      returnUrl.searchParams.set('payment', String(entry.id));
      try {
        sessionStorage.setItem(returnKey(entry.id), capability);
      } catch {
        // The original link can still recover payment status if browser storage is disabled.
      }
      const retry = 'Check your payment details and try again.';
      let message = '';
      try {
        const result = await confirmPayment({
          elements,
          redirect: 'if_required',
          confirmParams: {
            return_url: returnUrl.href,
            payment_method_data: { billing_details: {} },
          },
        });
        if (result.error) message = retry;
      } catch {
        message = retry;
      }
      try {
        sessionStorage.removeItem(returnKey(entry.id));
      } catch {
        // Storage may be unavailable.
      }
      setPending(entry.id);
      await check(entry.id, message);
    }, 'The payment result is being verified. Check its status before trying again.');
  };

  const quote = checkout.state === 'READY' ? checkout.quote : undefined;
  return (
    <div className="guest-invoice-payment">
      {quote && !review && (
        <dl className="customer-settings-facts guest-invoice-facts">
          <div>
            <dt>Online processing fee</dt>
            <dd>{formatMoney(quote.fee + quote.feeTax, quote.currency)}</dd>
          </div>
          <div>
            <dt>Total to pay</dt>
            <dd>{formatMoney(quote.gross, quote.currency)}</dd>
          </div>
        </dl>
      )}
      {review ? (
        <Alert severity="warning">
          This payment needs verification. Contact the market before paying
          again.
        </Alert>
      ) : changed ? (
        <>
          <Alert severity="warning">
            {error ||
              'The payment details changed. Review the current invoice before continuing.'}
          </Alert>
          <Button variant="secondary" onClick={() => reloadInvoice(capability)}>
            Review invoice
          </Button>
        </>
      ) : (
        <>
          {error && <Alert severity="error">{error}</Alert>}
          {pending || checkout.state === 'PROCESSING' ? (
            <>
              <p role="status">
                We’re verifying the payment. The invoice will update once the
                payment is recorded.
              </p>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  pending
                    ? void checkPayment(pending)
                    : reloadInvoice(capability)
                }
              >
                Check payment status
              </Button>
            </>
          ) : !entry ? (
            <Button onClick={start} disabled={busy}>
              Choose payment method
            </Button>
          ) : null}
          {entry && quote && (
            <form
              hidden={!!pending}
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
              className="guest-invoice-payment"
            >
              <div ref={host} aria-label="Secure payment details" />
              <Button type="submit" disabled={!ready || busy}>
                Pay invoice {formatMoney(quote.gross, quote.currency)}
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
