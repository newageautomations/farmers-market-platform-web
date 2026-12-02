import type { APIContext } from 'astro';
import type { StorefrontSalePrice } from '@market/api';
import { requestShop } from './shop';

type SaleVariant = { id: string; salePrice?: StorefrontSalePrice | null };

export async function pickupSalePrices<
  T extends { variants: readonly SaleVariant[] },
>(
  context: Pick<APIContext, 'locals' | 'request'>,
  occurrenceId: string | undefined,
  products: readonly T[],
): Promise<readonly T[]> {
  const storefront = context.locals.storefront;
  if (
    !occurrenceId ||
    storefront?.kind !== 'VENDOR' ||
    storefront.source !== 'backend'
  )
    return products;
  const ids = [
    ...new Set(
      products.flatMap((product) =>
        product.variants.map((variant) => variant.id),
      ),
    ),
  ];
  const prices = new Map<string, StorefrontSalePrice>();
  const api = requestShop(context);
  try {
    for (let offset = 0; offset < ids.length; offset += 100) {
      for (const price of await api.salePrices(
        ids.slice(offset, offset + 100),
        occurrenceId,
      ))
        prices.set(price.variantId, price);
    }
  } catch {
    prices.clear();
  }
  return products.map((product) => ({
    ...product,
    variants: product.variants.map((variant) => ({
      ...variant,
      salePrice: prices.get(variant.id) ?? null,
    })),
  }));
}
