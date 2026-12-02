import type { CheckoutView, MarketCart, PublicCart } from '@market/api';
import { formatMoney } from '@market/config';

// Recognize historical descriptions without modifying stored financial records.
const isOnlinePaymentFee = (description: string) =>
  description === 'Preorder fee' || description === 'Online payment fee';

/**
 * The order summary's totals, the same on every market and vendor cart and
 * checkout: Subtotal, Discount (only when there is any), Tax (only when there
 * is any), Preorder fee and Total due. Pickup fees and the tax breakdown are
 * not itemized for the customer; the backend keeps that split.
 *
 * Subtotal is the order before discounts and tax: what remains of the total
 * after tax and the preorder fee, plus the discount, so the rows always add up
 * (pickup fees are inside it). Discount is every order discount (product
 * sales, coupons, loyalty) before tax, shown as a negative amount. The
 * preorder fee carries no tax, and it is only added to the order when payment
 * quotes it; until then its row says so instead of showing an amount.
 */
export function OrderTotals({
  total,
  tax,
  discount,
  preorderFee,
  currency,
  className,
}: {
  total: number;
  tax: number;
  /** Total discount before tax, as a positive amount. */
  discount: number;
  /** `null` until payment quotes the fee. */
  preorderFee: number | null;
  currency: string;
  className?: string;
}) {
  const subtotal = total - tax - (preorderFee ?? 0) + discount;
  return (
    <dl className={['order-totals', className].filter(Boolean).join(' ')}>
      <div>
        <dt>Subtotal</dt>
        <dd>{formatMoney(subtotal, currency)}</dd>
      </div>
      {discount > 0 && (
        <div>
          <dt>Discount</dt>
          <dd data-cart-discount>-{formatMoney(discount, currency)}</dd>
        </div>
      )}
      {tax !== 0 && (
        <div>
          <dt>Tax</dt>
          <dd>{formatMoney(tax, currency)}</dd>
        </div>
      )}
      <div>
        <dt>Preorder fee</dt>
        <dd>
          {preorderFee === null
            ? 'Calculated at payment'
            : formatMoney(preorderFee, currency)}
        </dd>
      </div>
      <div className="vendor-cart-total">
        <dt>Total due</dt>
        <dd data-cart-total>{formatMoney(total, currency)}</dd>
      </div>
    </dl>
  );
}

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);
/** Order discounts are negative adjustments; the summary shows their size. */
const discountTotal = (amounts: readonly number[]) =>
  Math.max(0, -sum(amounts));

/** A vendor cart (the Shop API's active order). */
export function CartTotals({ cart }: { cart: PublicCart }) {
  const fees = cart.surcharges.filter((s) => isOnlinePaymentFee(s.description));
  return (
    <OrderTotals
      total={cart.totalWithTax}
      tax={sum(cart.taxSummary.map((t) => t.taxTotal))}
      discount={discountTotal(cart.discounts.map((d) => d.amount))}
      preorderFee={fees.length ? sum(fees.map((s) => s.priceWithTax)) : null}
      currency={cart.currencyCode}
    />
  );
}

/** A market cart. Its fee is only known once payment quotes it. */
export function MarketCartTotals({ cart }: { cart: MarketCart }) {
  return (
    <OrderTotals
      total={cart.totalWithTax}
      tax={sum(cart.taxSummary.map((t) => t.taxTotal))}
      discount={discountTotal(cart.discounts.map((d) => d.amount))}
      preorderFee={null}
      currency={cart.currencyCode}
    />
  );
}

/** A checkout. Once quoted, the fee is already part of the order total. */
export function CheckoutTotals({
  view,
  className,
}: {
  view: CheckoutView;
  className?: string;
}) {
  return (
    <OrderTotals
      total={view.total}
      tax={sum(view.taxes.map((t) => t.total))}
      discount={discountTotal(
        view.discounts.map((d) => d.totalBeforeTax ?? d.total),
      )}
      preorderFee={view.preorderFee ? view.preorderFee.preorderFee : null}
      currency={view.currency}
      className={className}
    />
  );
}
