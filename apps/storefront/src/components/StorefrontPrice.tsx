import {
  pricePresentation,
  type PricedVariant,
} from '@market/storefront-core/catalog';
import { formatMoney } from '@market/config';

/**
 * Shared price content for server-rendered cards and interactive variant
 * selection. A sale shows only the struck-through regular price and the sale
 * price; the sale price turns red through `[data-storefront-price]` in
 * vendor.css, which follows the `del`'s `hidden` state when the product page
 * swaps variants.
 */
export function StorefrontPrice({
  variants,
}: {
  variants: readonly PricedVariant[];
}) {
  const { current, regular } = pricePresentation(variants);
  return (
    <span data-storefront-price>
      <del hidden={!regular} data-regular-price>
        {regular}
      </del>{' '}
      <span data-current-price>{current}</span>
    </span>
  );
}

/** A cart or checkout amount, drawn like `StorefrontPrice` when on sale. */
export function CartLineAmount({
  current,
  currency,
  productSaleDiscount,
}: {
  current: number;
  currency: string;
  productSaleDiscount?: number | null;
}) {
  return (
    <span data-storefront-price>
      {!!productSaleDiscount && (
        <>
          <del data-regular-price>
            {formatMoney(current + productSaleDiscount, currency)}
          </del>{' '}
        </>
      )}
      <span data-current-price>{formatMoney(current, currency)}</span>
    </span>
  );
}
