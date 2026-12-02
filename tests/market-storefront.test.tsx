import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import {
  createMarketStorefrontApi,
  type MarketCart,
  cartMessage,
} from '@market/api';
import { marketCatalogInputs } from '@market/storefront-core';
import { MarketPurchase } from '../apps/storefront/src/components/MarketPurchase';
import { MarketCart as MarketCartView } from '../apps/storefront/src/components/MarketCart';
import { POST as shopPost } from '../apps/storefront/src/pages/api/shop';

const occurrence = {
  id: '1',
  scheduleDate: '2026-10-09',
  startsAt: '2026-10-09T15:00:00Z',
  endsAt: '2026-10-09T20:00:00Z',
  timezone: 'America/Chicago',
  venue: 'Synthetic venue',
};
const cart: MarketCart = {
  id: '5',
  kind: 'MARKET_OCCURRENCE',
  occurrence,
  state: 'AddingItems',
  currencyCode: 'USD',
  totalQuantity: 2,
  subTotalWithTax: 2000,
  totalWithTax: 1800,
  shippingWithTax: 0,
  couponCodes: ['A'],
  discounts: [{ description: 'A', amount: -200, amountWithTax: -200 }],
  taxSummary: [],
  groups: [
    {
      vendorId: '10',
      vendorName: 'Vendor A',
      lines: [
        {
          id: '6',
          variantId: '7',
          name: 'Harvest Standard',
          productName: 'Harvest',
          quantity: 1,
          unitPrice: 1000,
          unitPriceWithTax: 1000,
          discountedLinePrice: 900,
          discountedLinePriceWithTax: 900,
          featuredAsset: null,
        },
      ],
    },
    {
      vendorId: '20',
      vendorName: 'Vendor B',
      lines: [
        {
          id: '8',
          variantId: '9',
          name: 'Orchard Standard',
          productName: 'Orchard',
          quantity: 1,
          unitPrice: 1000,
          unitPriceWithTax: 1000,
          discountedLinePrice: 900,
          discountedLinePriceWithTax: 900,
          featuredAsset: null,
        },
      ],
    },
  ],
};
const wire = (data: unknown) =>
  new Response(JSON.stringify({ data }), {
    headers: { 'Content-Type': 'application/json' },
  });
describe('Market public contract boundaries', () => {
  it('bounds pages and filters and passes sorting to the backend', () => {
    expect(
      marketCatalogInputs(
        new URLSearchParams(
          'page=2&sort=PRICE_DESC&vendor=10&vendor=10&vendor=x&facet=2',
        ),
      ),
    ).toEqual({
      page: 2,
      options: {
        skip: 20,
        take: 20,
        distinctProducts: true,
        sort: 'PRICE_DESC',
        categoryIds: [],
        tagIds: [],
        search: '',
        vendorIds: ['10'],
        facetValueIds: ['2'],
      },
    });
    expect(
      marketCatalogInputs(new URLSearchParams('page=Infinity&sort=unsafe'))
        .page,
    ).toBe(1);
  });
  it('exact item lookup uses the occurrence predicate with bounded native paging', async () => {
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        wire({ marketOccurrenceCatalog: { items: [{ variantId: '7' }] } }),
    );
    const api = createMarketStorefrontApi({
      endpoint: 'http://127.0.0.1/shop-api',
      channelToken: 'approved-a',
      marketId: '1',
      fetch: fetcher,
    });
    await api.item('2', '7');
    const request = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(request.variables).toEqual({
      occurrenceId: '2',
      options: { variantIds: ['7'], skip: 0, take: 1 },
    });
    expect(request.query).toContain('marketOccurrenceCatalog');
    expect(request.query).not.toMatch(/\bproducts\(/);
  });
  it('nonempty occurrence mismatch prevents selection and mutation', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(wire({ me: { id: '1' } }))
      .mockResolvedValueOnce(wire({ marketActiveCart: cart }));
    const api = createMarketStorefrontApi({
      endpoint: 'http://127.0.0.1/shop-api',
      channelToken: 'approved-a',
      marketId: '1',
      fetch: fetcher,
    });
    await expect(api.add('2', '7', 1)).rejects.toMatchObject({
      kind: 'conflict',
      code: 'NONEMPTY_CONTEXT_SWITCH_DENIED',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('empty cart selection validates returned Market authority', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(wire({ me: { id: '1' } }))
      .mockResolvedValueOnce(wire({ marketActiveCart: null }))
      .mockResolvedValueOnce(
        wire({
          selectCommerceContext: {
            kind: 'MARKET_OCCURRENCE',
            marketId: 'FOREIGN',
            occurrenceId: '2',
          },
        }),
      );
    const api = createMarketStorefrontApi({
      endpoint: 'http://127.0.0.1/shop-api',
      channelToken: 'approved-a',
      marketId: '1',
      fetch: fetcher,
    });
    await expect(api.select('2')).rejects.toMatchObject({ kind: 'forbidden' });
  });
  it('public storefront source contains no placement/payment/pickup workflow', () => {
    const files = [
      'packages/api/src/market-storefront.ts',
      'apps/storefront/src/components/MarketCart.tsx',
      'apps/storefront/src/components/MarketPurchase.tsx',
      'apps/storefront/src/pages/api/shop.ts',
    ];
    for (const file of files)
      expect(readFileSync(file, 'utf8')).not.toMatch(
        /beginLocalCheckout|finalizeLocalCheckout|beginProviderCheckout|selectOwnedPickup|customerOrderTopology|createAdminApi|ownMarket|ownVendor/,
      );
  });
});
describe('Market date selection through /api/shop', () => {
  it.each([
    { name: 'no cart', marketCart: null, date: '2', status: 200 },
    {
      name: 'an empty cart for a previous date',
      marketCart: { ...cart, totalQuantity: 0, groups: [] },
      date: '2',
      status: 200,
    },
    { name: 'an unavailable date', marketCart: null, date: '3', status: 404 },
    { name: 'a populated cart', marketCart: cart, date: '2', status: 400 },
  ])('checks the date with $name', async ({ marketCart, date, status }) => {
    const origin = 'https://market.localhost';
    const url = new URL('/api/shop', origin);
    const set = vi.fn();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (_input, init) => {
        const { query, variables } = JSON.parse(String(init?.body));
        expect(new Headers(init?.headers).get('vendure-token')).toBe('market');
        if (query.includes('MarketActiveCartSnapshot'))
          return wire({ marketActiveCart: marketCart });
        if (query.includes('MarketStorefrontOccurrence'))
          return wire({
            marketStorefrontOccurrence:
              variables.id === '2' ? { ...occurrence, id: '2' } : null,
          });
        return new Response(
          JSON.stringify({ errors: [{ extensions: { code: 'FORBIDDEN' } }] }),
        );
      });
    const response = await shopPost({
      url,
      request: new Request(url, {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storefrontId: '26',
          action: 'select-occurrence',
          occurrenceId: date,
        }),
      }),
      cookies: { set },
      locals: {
        shopApiUrl: 'http://localhost/shop-api',
        storefront: {
          kind: 'MARKET',
          source: 'backend',
          canonicalOrigin: origin,
          storefrontId: '26',
          subjectId: '1',
          channelToken: 'market',
        },
      },
    } as unknown as Parameters<typeof shopPost>[0]);
    expect(response.status).toBe(status);
    expect(
      fetcher.mock.calls.some(([, init]) =>
        String(init?.body).includes('selectCommerceContext'),
      ),
    ).toBe(false);
    if (status === 200) {
      expect(await response.json()).toEqual({ result: { cart: null } });
      expect(set).toHaveBeenCalledExactlyOnceWith(
        'vendor-occurrence-26',
        date,
        expect.objectContaining({ path: '/', httpOnly: true, secure: true }),
      );
    } else {
      expect(await response.json()).toMatchObject({
        error:
          status === 400
            ? { kind: 'conflict', code: 'NONEMPTY_CONTEXT_SWITCH_DENIED' }
            : { kind: 'not-found' },
      });
      expect(set).not.toHaveBeenCalled();
    }
  });
});
describe('Market cart controls', () => {
  it('renders authoritative Vendor groups and total independently of current catalog', () => {
    const { container } = render(
      <MarketCartView
        storefrontId="1"
        marketName="Market A"
        initialCart={cart}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Vendor A' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Vendor B' })).toBeVisible();
    expect(container.querySelector('[data-cart-total]')).toHaveTextContent(
      '$18.00',
    );
    expect(screen.getByText('A', { selector: 'li' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /checkout/i })).toBeNull();
  });
  it('explains occurrence mismatch and leaves the cart intact', () => {
    render(
      <MarketPurchase
        storefrontId="1"
        occurrenceId="2"
        signedIn
        initialCart={cart}
        variantId="7"
      />,
    );
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeDisabled();
    expect(
      screen.getByText(/Remove the current items before switching/),
    ).toBeVisible();
    expect(cartMessage({ code: 'NONEMPTY_CONTEXT_SWITCH_DENIED' })).toContain(
      'Remove the current items',
    );
  });
  it('locks repeated add submissions and waits for the authoritative result', async () => {
    let complete!: (response: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const { container } = render(
      <MarketPurchase
        storefrontId="1"
        occurrenceId="1"
        signedIn
        initialCart={null}
        variantId="7"
      />,
    );
    fireEvent.submit(container.querySelector('form')!);
    fireEvent.submit(container.querySelector('form')!);
    expect(fetcher).toHaveBeenCalledTimes(1);
    complete(new Response(JSON.stringify({ result: { cart } })));
    await waitFor(() =>
      expect(screen.getByText('Added to your cart.')).toBeVisible(),
    );
  });
});
