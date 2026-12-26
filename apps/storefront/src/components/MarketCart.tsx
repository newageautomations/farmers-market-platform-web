import { HarvestCartLine } from './HarvestCartLine';
import { MarketCartTotals } from './CartTotals';
import { VendorPreorderBanner } from './VendorPreorderBanner';
import type { VendorPreorderState } from '../lib/vendor-preorder';
import { buttonClassName } from '@market/ui/presentation';
import { Card } from '@market/ui';
import { useRef, useState } from 'react';
import {
  cartMessage,
  couponCheckoutIssue,
  type MarketCart as Cart,
  type MarketBootstrap,
} from '@market/api';
import { occurrenceLabel } from '@market/storefront-core/market';
import { shopCall } from './shop-client';
import CheckoutLoyalty from './CheckoutLoyalty';
import { CouponEntry } from './CouponEntry';

export function MarketCart({
  storefrontId,
  marketName,
  initialCart,
  initialPreorder,
  concise = false,
}: {
  storefrontId: string;
  marketName: string;
  initialCart: Cart | null;
  initialPreorder?: VendorPreorderState;
  /** Omit general preordering guidance from the market banner. */
  concise?: boolean;
}) {
  const [cart, setCart] = useState(initialCart),
    [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false);
  async function refreshRewards() {
    const next = (await shopCall<MarketBootstrap>(storefrontId, 'cart')).cart;
    setCart(next);
    window.dispatchEvent(
      new CustomEvent('market-cart-updated', {
        detail: { storefrontId, quantity: next?.totalQuantity ?? 0 },
      }),
    );
  }
  async function change(
    action: 'adjust' | 'remove',
    input: Record<string, unknown>,
  ) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const result = await shopCall<{ cart: Cart | null }>(
        storefrontId,
        action,
        input,
      );
      setCart(result.cart);
      window.dispatchEvent(
        new CustomEvent('market-cart-updated', {
          detail: { storefrontId, quantity: result.cart?.totalQuantity ?? 0 },
        }),
      );
    } catch (e) {
      setError(cartMessage(e as { kind?: string; code?: string }));
      try {
        const refreshed = (
          await shopCall<MarketBootstrap>(storefrontId, 'cart')
        ).cart;
        setCart(refreshed);
        window.dispatchEvent(
          new CustomEvent('market-cart-updated', {
            detail: { storefrontId, quantity: refreshed?.totalQuantity ?? 0 },
          }),
        );
      } catch {
        setCart(null);
        window.dispatchEvent(
          new CustomEvent('market-cart-updated', {
            detail: { storefrontId, quantity: null },
          }),
        );
      }
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const editable = cart?.state === 'AddingItems';
  const couponIssue = editable ? couponCheckoutIssue(cart.coupons) : '';
  return (
    <div className="vendor-cart" aria-busy={pending}>
      {initialPreorder && (
        <VendorPreorderBanner
          storefrontId={storefrontId}
          preorder={initialPreorder}
          scheduleFormat="compact"
          concise={concise}
          hasItems={!!cart?.totalQuantity}
          disabled={pending || (!!cart?.totalQuantity && !editable)}
          onBusyChange={(busy) => {
            lock.current = busy;
            setPending(busy);
          }}
        />
      )}
      {/* Only errors are announced here. A completed change shows in the
          cart itself, and aria-busy marks the cart while it updates. */}
      {error && (
        <p className="alert ui-alert ui-alert-error" role="alert">
          {error}
        </p>
      )}
      {!cart?.totalQuantity ? (
        <div className="empty-state">
          <h1>Your Cart</h1>
          <h2 className="ui-section-title-consumer">Your cart is empty</h2>
          <p>Browse products for your next market visit.</p>
          <a
            className={buttonClassName({
              variant: 'primary',
              className: 'button',
            })}
            href="/shop"
          >
            Shop products
          </a>
        </div>
      ) : (
        <>
          {!editable && (
            <p className="alert ui-alert ui-alert-error" role="alert">
              This cart cannot be edited in its current state.
            </p>
          )}
          <div className="vendor-cart-layout">
            <section
              className="vendor-cart-items"
              aria-labelledby="market-cart-title"
            >
              <header className="vendor-cart-heading">
                <h1 id="market-cart-title">Your Cart</h1>
                <p>
                  {cart.totalQuantity}{' '}
                  {cart.totalQuantity === 1 ? 'item' : 'items'}
                </p>
              </header>
              {cart.groups.map((group) => (
                <section
                  className="vendor-cart-group"
                  key={group.vendorId}
                  aria-labelledby={`vendor-${group.vendorId}`}
                  data-vendor-group={group.vendorId}
                >
                  <h2 id={`vendor-${group.vendorId}`}>{group.vendorName}</h2>
                  <ul className="vendor-cart-lines">
                    {group.lines.map((line) => (
                      <HarvestCartLine
                        key={line.id}
                        line={{
                          ...line,
                          productVariant: {
                            id: line.variantId,
                            name: line.name,
                            product: { name: line.productName, slug: '' },
                          },
                        }}
                        currency={cart.currencyCode}
                        productHref={`/shop/products/${line.variantId}?occurrence=${cart.occurrence.id}`}
                        disabled={pending || !editable}
                        change={(action, lineId, quantity) => {
                          if (
                            action === 'adjust' &&
                            (!Number.isSafeInteger(quantity) ||
                              quantity! < 1 ||
                              quantity! > 2147483647)
                          ) {
                            setError('Enter a valid quantity of at least 1.');
                            return;
                          }
                          if (action === 'adjust' && quantity === line.quantity)
                            return;
                          return change(action, {
                            lineId,
                            ...(action === 'adjust' ? { quantity } : {}),
                          });
                        }}
                      />
                    ))}
                  </ul>
                </section>
              ))}
              <a
                className={buttonClassName({ variant: 'primary' })}
                href={`/shop?occurrence=${cart.occurrence.id}`}
              >
                <span aria-hidden="true">←</span> Continue Shopping
              </a>
            </section>
            <Card
              as="section"
              spacing="contained"
              className="vendor-cart-summary"
              aria-label="Order summary"
            >
              <h2 className="ui-section-title-consumer">Order Summary</h2>
              <p>
                {cart.totalQuantity}{' '}
                {cart.totalQuantity === 1 ? 'item' : 'items'} for market pickup
              </p>
              <MarketCartTotals cart={cart} />
              <p className="vendor-cart-pickup" data-cart-occurrence>
                Pickup at {marketName}
                <br />
                {occurrenceLabel(cart.occurrence, 'compact')}
              </p>
              <CouponEntry
                storefrontId={storefrontId}
                cart={cart}
                disabled={pending || !editable}
                onChanged={refreshRewards}
                onBusyChange={(value) => {
                  lock.current = value;
                  setPending(value);
                }}
              />
              <CheckoutLoyalty
                earnedOnly
                vendors={cart.groups.map((group) => group.vendorId)}
                disabled={pending || !editable}
                revision={JSON.stringify(cart)}
                onApplied={refreshRewards}
                onBusyChange={(value) => {
                  lock.current = value;
                  setPending(value);
                }}
              />
              <p className="cart-boundary">
                Adding items does not reserve them.
              </p>
              {couponIssue && (
                <p
                  id="market-cart-blocked"
                  className="ui-alert ui-alert-warning"
                >
                  {couponIssue}
                </p>
              )}
              <a
                className={buttonClassName({
                  variant: 'primary',
                  className: 'button',
                })}
                href="/checkout"
                aria-disabled={pending || !!couponIssue}
                aria-describedby={
                  couponIssue ? 'market-cart-blocked' : undefined
                }
                onClick={(event) => {
                  if (lock.current || couponIssue) event.preventDefault();
                }}
              >
                Continue to checkout
              </a>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
