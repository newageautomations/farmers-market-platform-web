import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import {
  createMarketStorefrontApi,
  createStorefrontApi,
  type CartCoupon,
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
const coupon: CartCoupon = {
  code: 'A',
  vendorId: '10',
  vendorName: 'Vendor A',
  state: 'APPLIED',
  minimum: 0,
  eligibleSubtotal: 1000,
  discount: 200,
};
describe('Cart coupons in both storefront clients', () => {
  const order = {
    __typename: 'Order',
    id: '5',
    couponCodes: ['A'],
    lines: [],
  };
  const clients = [
    {
      kind: 'MARKET',
      create: (fetcher: typeof fetch) =>
        createMarketStorefrontApi({
          endpoint: 'http://127.0.0.1/shop-api',
          channelToken: 'approved-a',
          marketId: '1',
          fetch: fetcher,
        }),
    },
    {
      kind: 'VENDOR',
      create: (fetcher: typeof fetch) =>
        createStorefrontApi({
          endpoint: 'http://127.0.0.1/shop-api',
          channelToken: 'vendor-a',
          vendorId: '10',
          fetch: fetcher,
        }),
    },
  ];
  /** Answers the Shop operations a coupon command needs. */
  const shop = (codes: string[], answers: Record<string, () => unknown> = {}) =>
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { query } = JSON.parse(String(init?.body)) as { query: string };
      const name = /(?:query|mutation) (\w+)/.exec(query)![1]!;
      if (answers[name]) return answers[name]() as Response;
      return wire({
        me: null,
        applyCouponCode: order,
        removeCouponCode: { id: '5' },
        activeOrder: { ...order, couponCodes: codes },
        marketActiveCart: { ...cart, couponCodes: codes },
        cartCoupons: [coupon],
      });
    });
  const names = (fetcher: ReturnType<typeof shop>) =>
    fetcher.mock.calls.map(
      ([, init]) =>
        /(?:query|mutation) (\w+)/.exec(
          (JSON.parse(String(init?.body)) as { query: string }).query,
        )![1],
    );
  it.each(clients)(
    'applies a code and reads its state after the $kind cart',
    async ({ create }) => {
      const fetcher = shop(['A']);
      const result = await create(fetcher).applyCoupon('A');
      expect(result?.coupons).toEqual([coupon]);
      expect(names(fetcher)[0]).toBe('MarketApplyCoupon');
      expect(names(fetcher).at(-1)).toBe('CartCoupons');
    },
  );
  it.each(clients)(
    'skips the coupon read for a $kind cart without entered codes',
    async ({ create }) => {
      const fetcher = shop(['LR_reward']);
      const result = await create(fetcher).removeCoupon('A');
      expect(result?.couponCodes).toEqual(['LR_reward']);
      expect(names(fetcher)).not.toContain('CartCoupons');
    },
  );
  it.each(clients)(
    'still returns the $kind cart when coupon details fail',
    async ({ create }) => {
      const fetcher = shop(['A'], {
        CartCoupons: () =>
          new Response(JSON.stringify({ errors: [{ message: 'FAILED' }] })),
      });
      const { cart: current } = await create(fetcher).bootstrap();
      expect(current).toMatchObject({ couponCodes: ['A'], coupons: null });
    },
  );
  it.each(clients)(
    'gives one $kind answer for every code that is not valid',
    async ({ create }) => {
      for (const errorCode of [
        'COUPON_CODE_INVALID_ERROR',
        'COUPON_CODE_EXPIRED_ERROR',
        'COUPON_CODE_LIMIT_ERROR',
      ])
        await expect(
          create(
            shop([], {
              MarketApplyCoupon: () =>
                wire({
                  applyCouponCode: {
                    __typename: 'CouponCodeInvalidError',
                    errorCode,
                  },
                }),
            }),
          ).applyCoupon('A'),
        ).rejects.toMatchObject({
          kind: 'validation',
          code: 'UNSUPPORTED_COUPON',
        });
    },
  );
  it.each(['MARKET', 'VENDOR'])(
    'serves coupon commands for a %s storefront through /api/shop',
    async (kind) => {
      const origin = 'https://shop.localhost';
      const url = new URL('/api/shop', origin);
      const fetcher = shop(['A']);
      vi.spyOn(globalThis, 'fetch').mockImplementation(fetcher);
      const post = (action: string, code: unknown) =>
        shopPost({
          url,
          request: new Request(url, {
            method: 'POST',
            headers: { origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ storefrontId: '26', action, code }),
          }),
          cookies: { set: vi.fn() },
          locals: {
            shopApiUrl: 'http://localhost/shop-api',
            storefront: {
              kind,
              source: 'backend',
              canonicalOrigin: origin,
              storefrontId: '26',
              subjectId: '1',
              channelToken: 'shop',
            },
          },
        } as unknown as Parameters<typeof shopPost>[0]);
      for (const action of ['apply-coupon', 'remove-coupon']) {
        const response = await post(action, ' A ');
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({
          result: { cart: { couponCodes: ['A'], coupons: [coupon] } },
        });
      }
      const sent = fetcher.mock.calls.length;
      const refused = await post('apply-coupon', 'TEN PERCENT!');
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({
        error: { kind: 'validation', code: 'UNSUPPORTED_COUPON' },
      });
      expect(fetcher).toHaveBeenCalledTimes(sent);
    },
  );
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
    // The code stays visible and removable when its details are missing.
    expect(
      screen.getByRole('button', { name: 'Remove coupon A' }),
    ).toBeEnabled();
    expect(screen.queryByRole('button', { name: /checkout/i })).toBeNull();
  });
  it('blocks checkout while a code is no longer available', () => {
    render(
      <MarketCartView
        storefrontId="1"
        marketName="Market A"
        initialCart={{
          ...cart,
          coupons: [{ ...coupon, state: 'UNAVAILABLE', discount: 0 }],
        }}
      />,
    );
    expect(
      screen.getByText('No longer available. Remove it to continue.'),
    ).toBeVisible();
    const checkout = screen.getByRole('link', { name: 'Continue to checkout' });
    expect(checkout).toHaveAttribute('aria-disabled', 'true');
    expect(checkout).toHaveAccessibleDescription(/Remove it to continue/);
    expect(fireEvent.click(checkout)).toBe(false);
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
