import { useId, useRef, useState, type SubmitEvent } from 'react';
import {
  cartMessage,
  couponMessage,
  enteredCouponCodes,
  type CartCoupon,
  type CheckoutView,
  type MarketCart,
  type PublicCart,
} from '@market/api';
import { formatMoney } from '@market/config';
import { Alert, Button, Field, Input } from '@market/ui';
import { shopCall } from './shop-client';

const noEligibleItems = "This code doesn't apply to anything in your cart.";

/** What an applied code still needs. Empty when its discount is counted. */
export function couponNotice(coupon: CartCoupon, currency: string) {
  if (coupon.state === 'APPLIED') return '';
  if (coupon.state === 'UNAVAILABLE')
    return 'No longer available. Remove it to continue.';
  const remaining = coupon.minimum - coupon.eligibleSubtotal;
  // Without an eligible item there is no amount that would unlock the code.
  return coupon.eligibleSubtotal > 0 && remaining > 0
    ? `Add ${formatMoney(remaining, currency)} more from ${coupon.vendorName} to use this code.`
    : noEligibleItems;
}

/**
 * Vendor coupon codes in the order summary of both carts. The backend decides
 * every discount; this only sends the code and shows the returned state.
 */
export function CouponEntry({
  storefrontId,
  cart,
  disabled,
  onChanged,
  onBusyChange,
}: {
  storefrontId: string;
  cart: Pick<
    PublicCart | MarketCart,
    'couponCodes' | 'coupons' | 'currencyCode'
  >;
  disabled: boolean;
  /** Reads the cart again, so totals and coupon states come from the backend. */
  onChanged: () => Promise<unknown>;
  onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [code, setCode] = useState('');
  const [active, setActive] = useState('');
  const [error, setError] = useState('');
  const [removeError, setRemoveError] = useState('');
  const codes = enteredCouponCodes(cart.couponCodes);
  async function send(
    action: 'apply-coupon' | 'remove-coupon',
    value: string,
    fail: (message: string) => void,
  ) {
    if (lock.current || disabled) return;
    lock.current = true;
    setActive(value);
    onBusyChange(true);
    setError('');
    setRemoveError('');
    try {
      await shopCall(storefrontId, action, { code: value });
      if (action === 'apply-coupon') setCode('');
      await onChanged();
      // The row that held focus may be gone.
      if (action === 'remove-coupon') input.current?.focus();
    } catch (cause) {
      const refused = couponMessage(cause);
      fail(refused ?? cartMessage(cause as { kind?: string; code?: string }));
      // Without a clear refusal the change may have been saved.
      if (!refused) await onChanged().catch(() => {});
    } finally {
      lock.current = false;
      setActive('');
      onBusyChange(false);
    }
  }
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = code.trim().toUpperCase();
    if (value) void send('apply-coupon', value, setError);
  }
  return (
    <section className="cart-coupons" aria-label="Coupon codes">
      {codes.length > 0 && (
        <ul className="cart-coupon-list">
          {codes.map((applied) => {
            const coupon = cart.coupons?.find((row) => row.code === applied);
            const notice = coupon && couponNotice(coupon, cart.currencyCode);
            return (
              <li key={applied} data-coupon-state={coupon?.state}>
                <div className="cart-coupon-name">
                  <strong>{applied}</strong>
                  {coupon && <span>{coupon.vendorName}</span>}
                </div>
                {coupon?.state === 'APPLIED' && (
                  <span className="cart-coupon-amount">
                    -{formatMoney(coupon.discount, cart.currencyCode)}
                  </span>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  aria-label={`Remove coupon ${applied}`}
                  disabled={disabled}
                  loading={active === applied}
                  onClick={() =>
                    void send('remove-coupon', applied, setRemoveError)
                  }
                >
                  Remove
                </Button>
                {notice && (
                  <p
                    className={
                      coupon.state === 'UNAVAILABLE'
                        ? 'ui-alert ui-alert-error'
                        : 'ui-alert ui-alert-warning'
                    }
                  >
                    {notice}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {removeError && (
        <Alert severity="error" role="alert">
          {removeError}
        </Alert>
      )}
      <form
        className="ui-control-row ui-control-row-lookup"
        onSubmit={submit}
        noValidate
      >
        <Field id={id} label="Vendor coupon code" error={error}>
          {/* Stays editable while the cart refreshes, so typing keeps focus. */}
          <Input
            ref={input}
            id={id}
            className="cart-coupon-input"
            value={code}
            maxLength={30}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setCode(event.target.value);
              setError('');
            }}
          />
        </Field>
        <div className="ui-field-action">
          <Button
            type="submit"
            variant="secondary"
            aria-label="Apply coupon"
            disabled={disabled || !code.trim()}
          >
            Apply
          </Button>
        </div>
      </form>
    </section>
  );
}

/** Codes counted in a checkout, read-only. Loyalty rewards and sales are not codes. */
export function CheckoutCoupons({ view }: { view: CheckoutView }) {
  const saved = new Map<string, number>();
  for (const { name, total, totalBeforeTax } of view.discounts) {
    // The backend names a coupon discount by its code; other names have spaces.
    if (/^(?!LR_)[A-Z0-9_-]+$/i.test(name))
      saved.set(name, (saved.get(name) ?? 0) - (totalBeforeTax ?? total));
  }
  if (!saved.size) return null;
  return (
    <ul className="checkout-coupons" aria-label="Applied coupon codes">
      {[...saved].map(([name, amount]) => (
        <li key={name}>
          Coupon <strong>{name}</strong> saves{' '}
          {formatMoney(amount, view.currency)}
        </li>
      ))}
    </ul>
  );
}
