import { Badge, Dropdown } from '@market/ui';
import type { StatusTone } from '@market/ui/presentation';
import type { BoothInvoice, MarketOperationsData } from '@market/api';
import { moneyLabel } from './common';
import './booth-invoices.css';

/** Manager payment records, or the vendor invoice detail's (string ids). */
type Payment = Omit<
  NonNullable<MarketOperationsData['payments']>[number],
  'id' | 'invoiceId'
> & { id: number | string };
type Collection = NonNullable<
  MarketOperationsData['invoiceCollections']
>[number];

export type InvoiceHistoryEntry = {
  key: string;
  at: string;
  message: string;
  detail?: string;
  /** A payment attempt's state, shown as a status badge beside the message. */
  status?: { label: string; tone: StatusTone };
  /** Effect on the balance due: negative settles it (green), positive raises it (red). */
  balance: number | null;
};

/** The state of a payment attempt, for its history status badge. */
function collectionStatus(c: Collection): { label: string; tone: StatusTone } {
  const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  if (c.reviewCode === 'INVOICE_REFUND_FAILED_AFTER_COMPLETION')
    return { label: 'Refund failed after completion', tone: 'danger' };
  if (c.automatic) {
    if (c.reviewCode === 'AUTOMATIC_CARD_DECLINED') return { label: 'Card declined', tone: 'danger' };
    if (c.reviewCode === 'AUTOMATIC_AUTHENTICATION_FAILED') return { label: 'Not charged', tone: 'danger' };
    if (c.state === 'CARD_REQUIRED') return { label: 'Payment pending', tone: 'warning' };
    if (c.state === 'CANCELED') return { label: 'Failed', tone: 'danger' };
    if (c.state === 'REVIEW' || c.reviewCode === 'INVOICE_RECOVERY_PENDING')
      return { label: 'Awaiting reconciliation', tone: 'warning' };
    if (c.state === 'CAPTURED') return { label: 'Processing', tone: 'info' };
    if (c.state === 'COMPLETED') return { label: 'Completed', tone: 'success' };
    return { label: sentence(c.state.toLowerCase().replaceAll('_', ' ')), tone: 'info' };
  }
  if (c.reviewCode) return { label: 'Requires reconciliation', tone: 'warning' };
  if (c.state === 'CARD_REQUIRED') return { label: 'Awaiting payment details', tone: 'warning' };
  if (c.state === 'COMPLETED') return { label: 'Completed', tone: 'success' };
  if (c.state === 'CANCELED') return { label: 'Canceled', tone: 'neutral' };
  return { label: sentence(c.state.toLowerCase().replaceAll('_', ' ')), tone: 'info' };
}

export const paymentMethodLabel = (method: string) =>
  method === 'STRIPE'
    ? 'Stripe'
    : method.charAt(0) + method.slice(1).toLowerCase().replaceAll('_', ' ');

/** Plain-language reason a card refund failed (no money was returned), for
 * managers. Unknown or missing codes fall back to the generic sentence. */
export function refundFailureMessage(reviewCode: string | null | undefined) {
  switch (reviewCode) {
    case 'INVOICE_REFUND_PROVIDER_FAILED':
      return "The card refund did not go through. The vendor's bank or card company could not accept it, so no money was returned. Return the money another way, such as cash or check.";
    case 'INVOICE_REFUND_PAYMENT_ACCOUNT_CHANGED':
      return "This payment can't be refunded to the card because the market's payment account was changed after this invoice was set up. No money was returned. Return the money another way, such as cash or check.";
    default:
      return 'The card refund could not be sent, so no money was returned. Return the money another way, such as cash or check.';
  }
}

/** A card refund that may still be in flight; the invoice stays frozen. */
export const refundUnconfirmedMessage = (amount: string) =>
  `We couldn't confirm whether the ${amount} card refund went through. This invoice can't be changed until that is settled. Contact support.`;

/** The vendor's sentence for a failed card refund; never the manager's reason. */
export const vendorRefundFailureMessage = (amount: string) =>
  `A ${amount} card refund from the market could not be completed. No money was returned to you. Contact the market to arrange your refund another way.`;

/** One newest-first ledger from the invoice's adjustments, payments, refunds
 * and unfinished online collections. Amounts are the server's records. */
export function invoiceHistory(
  i: BoothInvoice,
  payments: Payment[] = [],
  collections: Collection[] = [],
): InvoiceHistoryEntry[] {
  const entries: InvoiceHistoryEntry[] = [
    ...(i.adjustments ?? []).map((a) => ({
      key: `adjustment:${a.id}`,
      at: a.createdAt,
      message: a.amountMinor >= 0 ? 'Charge added' : 'Charge reduced',
      detail: a.reason,
      balance: a.amountMinor,
    })),
    ...payments.map((p) => ({
      key: `payment:${p.id}`,
      at: p.paidAt,
      message: ['WAIVED', 'COMPLIMENTARY'].includes(p.method)
        ? `${paymentMethodLabel(p.method)} by the market`
        : `Payment received · ${paymentMethodLabel(p.method)}`,
      detail: `Payment ${p.id}`,
      balance: -p.amountMinor,
    })),
    ...(i.refunds ?? []).map((r) =>
      r.state === 'FAILED'
        ? {
            key: `refund:${r.id}`,
            at: r.createdAt,
            message: 'Refund failed · money not returned',
            detail: `${moneyLabel(r.amountMinor, i.currency)} from payment ${r.paymentId}. ${refundFailureMessage(r.reviewCode)}`,
            // A failed refund returned no money, so the balance due is unchanged.
            balance: null,
          }
        : {
            key: `refund:${r.id}`,
            at: r.state === 'COMPLETED' ? r.returnedAt : r.createdAt,
            message: `Refund · ${paymentMethodLabel(r.method)}${
              r.state === 'REVIEW' || r.reviewCode
                ? ' · not confirmed'
                : r.state === 'COMPLETED'
                  ? ''
                  : ' · pending verification'
            }`,
            detail: [
              r.reason,
              `from payment ${r.paymentId}`,
              r.shares.gross !== r.amountMinor &&
                `vendor received ${moneyLabel(r.shares.gross, i.currency)} including fees`,
            ]
              .filter(Boolean)
              .join(' · '),
            balance: r.amountMinor,
          },
    ),
    // Vendor read only: failed card refunds, which `refunds` leaves out there.
    ...(i.failedRefunds ?? [])
      .filter((f) => !(i.refunds ?? []).some((r) => r.id === f.id))
      .map((f) => ({
        key: `refund:${f.id}`,
        at: f.createdAt,
        message: 'Refund failed · money not returned',
        detail: vendorRefundFailureMessage(
          moneyLabel(f.amountMinor, f.currency || i.currency),
        ),
        balance: null,
      })),
    // A completed online payment also appears as its payment record, which
    // carries the balance change; the attempt itself only explains the fees.
    ...collections.map((c) => ({
      key: `collection:${c.id}`,
      at: c.createdAt ?? '',
      message: c.automatic ? 'Automatic card payment' : 'Online payment',
      status: collectionStatus(c),
      detail: `Invoice principal ${moneyLabel(c.quote.base, c.quote.currency)} · Online charge ${moneyLabel(c.quote.gross, c.quote.currency)} · Online processing fee ${moneyLabel(c.quote.fee, c.quote.currency)}`,
      balance: null,
    })),
  ];
  // Newest first; anything without a usable date goes last.
  const time = (e: InvoiceHistoryEntry) => Date.parse(e.at) || -Infinity;
  return entries.sort((a, b) => time(b) - time(a));
}

/** Collapsible invoice history: date and time, message, then the balance change. */
export function InvoiceHistory({
  invoice: i,
  payments,
  collections,
  timezone,
}: {
  invoice: BoothInvoice;
  payments?: Payment[];
  collections?: Collection[];
  timezone?: string;
}) {
  const entries = invoiceHistory(i, payments, collections);
  return (
    <Dropdown
      className="booth-invoice-history"
      label={
        <span className="booth-invoice-history-label">
          History
          <span className="booth-invoice-history-count">
            {entries.length} {entries.length === 1 ? 'change' : 'changes'}
          </span>
        </span>
      }
    >
      {entries.length ? (
        <ol aria-label="Invoice history, newest first">
          {entries.map((e) => {
            const when = new Date(e.at);
            const valid = Number.isFinite(when.getTime());
            const tone =
              e.balance === null || e.balance === 0
                ? 'neutral'
                : e.balance < 0
                  ? 'settled'
                  : 'owed';
            return (
              <li key={e.key} data-tone={tone}>
                {valid ? (
                  <time dateTime={when.toISOString()}>
                    <span>
                      {when.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        timeZone: timezone,
                      })}
                    </span>
                    <span>
                      {when.toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                        timeZone: timezone,
                      })}
                    </span>
                  </time>
                ) : (
                  <span className="booth-invoice-history-time">
                    Date unavailable
                  </span>
                )}
                <div className="booth-invoice-history-message">
                  <strong>
                    {e.message}
                    {e.status && (
                      <>
                        {' '}
                        <Badge tone={e.status.tone} className="booth-invoice-pill">
                          {e.status.label}
                        </Badge>
                      </>
                    )}
                  </strong>
                  {e.detail && <span>{e.detail}</span>}
                </div>
                <span className="booth-invoice-history-change">
                  {e.balance === null ? (
                    'No change'
                  ) : (
                    <>
                      <span className="sr-only">
                        {e.balance < 0
                          ? 'Balance due decreased by'
                          : 'Balance due increased by'}{' '}
                      </span>
                      <span aria-hidden="true">
                        {e.balance < 0 ? '−' : '+'}
                      </span>
                      {moneyLabel(Math.abs(e.balance), i.currency)}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="markets-muted">No payments or changes yet.</p>
      )}
    </Dropdown>
  );
}
