import { AppError } from '@market/api';
import type { StorefrontSalePrice } from '@market/api';
import { formatMoney } from '@market/config';
export const SHOP_PAGE_SIZE = 20;

export function catalogInputs(params: URLSearchParams) {
  const raw = params.get('page') ?? '1',
    page = Number(raw);
  if (
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000
  )
    throw new AppError('validation');
  const search = (params.get('q') ?? '').trim().slice(0, 200),
    sort = params.get('sort') === 'desc' ? 'desc' : 'asc';
  return {
    page,
    search,
    sort,
    skip: (page - 1) * SHOP_PAGE_SIZE,
    take: SHOP_PAGE_SIZE,
  };
}
export function plainDescription(value: string) {
  // Render descriptions as escaped text. Never trust catalog HTML as executable markup.
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function safeAsset(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : undefined;
  } catch {
    return value.startsWith('/assets/') &&
      !value.startsWith('//') &&
      !/[?#\\]/.test(value)
      ? value
      : undefined;
  }
}
export interface PricedVariant {
  price: number;
  currencyCode: string;
  salePrice?: StorefrontSalePrice | null;
}

function applicableSale(variant: PricedVariant) {
  return variant.salePrice?.regular === variant.price &&
    variant.salePrice.currency === variant.currencyCode
    ? variant.salePrice
    : null;
}

export function priceLabel(variants: readonly PricedVariant[]) {
  if (!variants.length) return 'Price not listed';
  const currency = variants[0]!.currencyCode;
  if (
    variants.some(
      (v) => v.currencyCode !== currency || !Number.isSafeInteger(v.price),
    )
  )
    return 'View options for pricing';
  const prices = variants.map((v) =>
      BigInt(applicableSale(v)?.price ?? v.price),
    ),
    min = prices.reduce((a, b) => (a < b ? a : b)),
    max = prices.reduce((a, b) => (a > b ? a : b));
  return min === max
    ? formatMoney(min, currency)
    : `${formatMoney(min, currency)} to ${formatMoney(max, currency)}`;
}

export function pricePresentation(variants: readonly PricedVariant[]) {
  const sales = variants.map(applicableSale);
  const first = sales[0];
  const uniform =
    first &&
    sales.every(
      (sale) =>
        sale?.saleId === first.saleId &&
        sale.regular === first.regular &&
        sale.price === first.price &&
        sale.currency === first.currency,
    );
  return {
    current: priceLabel(variants),
    regular: uniform ? formatMoney(first.regular, first.currency) : '',
    indicator: uniform
      ? [
          first.label || 'Sale',
          first.percent
            ? `${first.percent}% off`
            : `Save ${formatMoney(first.discount, first.currency)}`,
        ].join(' · ')
      : sales.some(Boolean)
        ? 'Sale on select options'
        : '',
  };
}
