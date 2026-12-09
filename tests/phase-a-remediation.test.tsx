import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { safeAdminDestination } from '@market/config';
import { AdminApp } from '../apps/admin/src/AdminApp';
import * as accountLogin from '../apps/admin/src/account-login';
import { authorizeUnifiedAccount } from '../apps/storefront/src/lib/account';
import { POST as shopPost } from '../apps/storefront/src/pages/api/shop';
import { MarketVendors } from '../apps/admin/src/market/vendors';
import {
  createFixtureMarketService,
  marketFixtureContext,
} from '../apps/admin/src/market/fixture';
import { PhoneInput } from '@market/ui';
import { vendorOrderStatus } from '../apps/admin/src/vendor/order-presentation';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
const wire = (data: unknown, cookie?: string) =>
  new Response(JSON.stringify({ data }), {
    headers: cookie ? { 'Set-Cookie': cookie } : {},
  });
const accountEnvironment = () => {
  vi.stubEnv('SHOP_API_URL', 'http://localhost:3000/shop-api');
  vi.stubEnv('PLATFORM_ACCOUNT_ORIGIN', 'http://auth.platform.localhost:4321');
  vi.stubEnv(
    'PLATFORM_ACCOUNT_BRIDGE_KEY',
    'synthetic-test-key-only'.repeat(3),
  );
  vi.stubEnv('ADMIN_ORIGIN', 'http://localhost:4322');
};
const correlation = 'a'.repeat(43);
describe('central platform sign-in routing', () => {
  const central = 'http://auth.platform.localhost:4321';
  const admin = 'http://localhost:4322';
  function renderAnonymousAdmin() {
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(wire({ me: null }));
    const redirect = vi
      .spyOn(accountLogin, 'platformAccountLogin')
      .mockImplementation(() => {});
    render(
      <AdminApp
        endpoint="http://localhost/admin-api"
        accountOrigin={central}
      />,
    );
    return { fetcher, redirect };
  }
  const expectNoCredentialForm = () => {
    expect(screen.queryByLabelText('Sign in with')).toBeNull();
    expect(screen.queryByLabelText(/password|username/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
  };
  const actions = (fetcher: { mock: { calls: unknown[][] } }) =>
    fetcher.mock.calls.map(
      (call) => JSON.parse(String((call[1] as RequestInit).body)).action,
    );
  const unavailable = () =>
    new Response(
      JSON.stringify({ code: 'ACCOUNT_LINK_INVALID_OR_UNAVAILABLE' }),
      { status: 400 },
    );
  const profile = (phoneVerified: boolean) =>
    new Response(
      JSON.stringify({
        profile: { phoneVerified },
        contexts: { affiliations: [] },
      }),
    );
  it('starts the existing handoff for an explicit workspace selection before reading any Admin session', async () => {
    window.history.replaceState(null, '', '/vendor?channel=9&account=1');
    const { fetcher, redirect } = renderAnonymousAdmin();
    await waitFor(() => expect(redirect).toHaveBeenCalledWith(central));
    expect(fetcher).not.toHaveBeenCalled();
    // The marker stays on this history entry so a reload cannot restore another
    // session; the destination returned to after sign-in drops it.
    expect(
      safeAdminDestination(window.location.pathname + window.location.search),
    ).toBe('/vendor?channel=9');
    expectNoCredentialForm();
  });
  it('sends an anonymous visitor to central sign-in without an Admin credential form', async () => {
    const { redirect } = renderAnonymousAdmin();
    await waitFor(() => expect(redirect).toHaveBeenCalledWith(central));
    expectNoCredentialForm();
    expect(screen.queryByText('Use my platform account')).toBeNull();
    expect(
      screen.queryByRole('link', { name: /Administrator sign.in/i }),
    ).toBeNull();
  });
  it('does not restore the retired native administrator form from an old address', async () => {
    window.history.replaceState(null, '', '/?native=1');
    const { fetcher, redirect } = renderAnonymousAdmin();
    await waitFor(() => expect(redirect).toHaveBeenCalledWith(central));
    expect(window.location.search).toBe('');
    expectNoCredentialForm();
    // Only the session read: no login attempt or identity probe.
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('offers the workspace chooser, not Admin access, when a requested handoff is denied', async () => {
    accountEnvironment();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(profile(true));
    expect(
      await authorizeUnifiedAccount(
        'valid-central-capability',
        admin,
        correlation,
        '/vendor?channel=9',
      ),
    ).toEqual({
      central: 'valid-central-capability',
      callback: '/account/workspaces?unavailable=1',
    });
    expect(actions(fetcher)).toEqual(['unifiedAuthorize', 'centralProfile']);
  });
  it('retains the existing workspace handoff for authorized multi-role accounts', async () => {
    accountEnvironment();
    const handoff = {
      central: 'rotated',
      callback: 'http://localhost:4322/auth/account?code=existing',
    };
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(handoff)));
    expect(
      await authorizeUnifiedAccount(
        'original',
        admin,
        correlation,
        '/vendor?channel=9',
      ),
    ).toEqual(handoff);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toMatchObject({
      action: 'unifiedAuthorize',
      central: 'original',
      origin: admin,
      correlation,
      destination: '/vendor?channel=9',
    });
  });
  it('sends an unverified phone to verification when no workspace was requested', async () => {
    accountEnvironment();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(profile(false));
    expect(
      await authorizeUnifiedAccount('restricted', admin, correlation),
    ).toEqual({ central: 'restricted', callback: '/account/phone' });
    expect(actions(fetcher)).toEqual(['centralProfile']);
  });
  it('issues no handoff for a denied workspace request from an unverified phone', async () => {
    accountEnvironment();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(profile(false));
    // The chooser page itself redirects an unverified phone to verification.
    expect(
      await authorizeUnifiedAccount(
        'restricted',
        admin,
        correlation,
        '/vendor?channel=9',
      ),
    ).toEqual({
      central: 'restricted',
      callback: '/account/workspaces?unavailable=1',
    });
    expect(actions(fetcher)).toEqual(['unifiedAuthorize', 'centralProfile']);
  });
  it.each(['/', '/vendor?channel=9'])(
    'rejects an invalid central session for destination %s',
    async (destination) => {
      accountEnvironment();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        unavailable(),
      );
      await expect(
        authorizeUnifiedAccount('expired', admin, correlation, destination),
      ).rejects.toThrow();
    },
  );
  it('does not redirect a denied merchant handoff or an unavailable backend into a success path', async () => {
    accountEnvironment();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(unavailable());
    await expect(
      authorizeUnifiedAccount(
        'central',
        'http://merchant.localhost:4321',
        correlation,
      ),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValue(
      new Response(JSON.stringify({ code: 'ACCOUNT_UNAVAILABLE' }), {
        status: 503,
      }),
    );
    await expect(
      authorizeUnifiedAccount(
        'central',
        admin,
        correlation,
        '/vendor?channel=9',
      ),
    ).rejects.toThrow();
    expect(actions(fetcher)).toEqual(['unifiedAuthorize', 'unifiedAuthorize']);
  });
});

describe('vendor order status presentation uses distinct domain meanings', () => {
  it('preserves paid, partial, refund and fulfillment distinctions', () => {
    expect(vendorOrderStatus('order', 'PaymentSettled')).toEqual({
      tone: 'success',
      label: 'Payment Settled',
    });
    expect(vendorOrderStatus('pickup', 'PARTIAL')).toEqual({
      tone: 'warning',
      label: 'Partial',
    });
    expect(vendorOrderStatus('pickup', 'COLLECTED').tone).toBe('success');
    expect(vendorOrderStatus('payment', 'REFUND_REQUIRED').tone).toBe('danger');
    expect(vendorOrderStatus('payment', 'PARTIALLY_REFUNDED').tone).toBe(
      'warning',
    );
    expect(vendorOrderStatus('fulfillment', 'Shipped').tone).toBe('info');
  });
  it('never borrows another domain or treats unknown states as success', () => {
    for (const status of [
      'Delivered',
      'APPROVED',
      'FutureState',
      'toString',
      '__proto__',
    ]) {
      expect(vendorOrderStatus('payment', status).tone).toBe('neutral');
    }
  });
});

describe('guest carts through the existing Shop BFF', () => {
  it('forwards anonymous session cookies, retains independent scopes and supports edit/read/remove without login', async () => {
    const carts = new Map<
      string,
      { id: string; totalQuantity: number; occurrence?: { id: string } }
    >();
    const seen: Array<{ channel: string; query: string; cookie: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const h = new Headers(init?.headers),
        channel = h.get('vendure-token')!;
      const { query, variables } = JSON.parse(String(init?.body));
      seen.push({ channel, query, cookie: h.get('cookie') ?? '' });
      const sessionCookie = `shop-session=${channel}-guest; Path=/; HttpOnly; SameSite=Lax`;
      if (query.includes('vendorPreorderAvailability'))
        return wire({
          vendorPreorderAvailability: [
            { variantId: '11', available: true, reason: null, quantity: null },
          ],
        });
      if (query.includes('addVendorPreorderItem')) {
        expect(channel).toBe('vendor-channel');
        expect(variables.occurrenceId).toBe('31');
        carts.set(channel, {
          id: channel,
          totalQuantity: variables.quantity,
          occurrence: { id: variables.occurrenceId },
        });
        return wire(
          { addVendorPreorderItem: { __typename: 'Order' } },
          sessionCookie,
        );
      }
      if (query.includes('selectCommerceContext')) {
        expect(channel).toBe('market-channel');
        carts.set(channel, {
          id: channel,
          totalQuantity: carts.get(channel)?.totalQuantity ?? 0,
          occurrence: { id: variables.occurrenceId },
        });
        return wire(
          {
            selectCommerceContext: {
              kind: 'MARKET_OCCURRENCE',
              marketId: '20',
              occurrenceId: variables.occurrenceId,
            },
          },
          sessionCookie,
        );
      }
      if (
        query.includes('addItemToOrder') ||
        query.includes('adjustOrderLine')
      ) {
        expect(h.get('cookie')).toContain(`${channel}-guest`);
        carts.get(channel)!.totalQuantity = variables.quantity;
        return wire({
          [query.includes('addItemToOrder')
            ? 'addItemToOrder'
            : 'adjustOrderLine']: { __typename: 'Order' },
        });
      }
      if (query.includes('removeOrderLine')) {
        expect(h.get('cookie')).toContain(`${channel}-guest`);
        carts.get(channel)!.totalQuantity = 0;
        return wire({ removeOrderLine: { __typename: 'Order' } });
      }
      if (query.includes('marketActiveCart'))
        return wire({ marketActiveCart: carts.get(channel) ?? null });
      if (query.includes('activeOrder'))
        return wire({ activeOrder: carts.get(channel) ?? null });
      if (query.includes('me'))
        return new Response(
          JSON.stringify({ errors: [{ extensions: { code: 'FORBIDDEN' } }] }),
        );
      throw new Error('Unexpected Shop request');
    });
    async function call(
      kind: 'VENDOR' | 'MARKET',
      action: string,
      data: Record<string, unknown> = {},
      cookie = '',
    ) {
      const origin =
        kind === 'VENDOR'
          ? 'http://vendor.localhost:4321'
          : 'http://market.localhost:4321';
      const storefrontId = kind === 'VENDOR' ? '1' : '2';
      const jar = new Map<string, string>();
      const context = {
        url: new URL('/api/shop', origin),
        cookies: {
          get: (name: string) =>
            jar.has(name) ? { value: jar.get(name)! } : undefined,
          set: (name: string, value: string) => void jar.set(name, value),
        },
        request: new Request(new URL('/api/shop', origin), {
          method: 'POST',
          headers: { origin, 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ storefrontId, action, ...data }),
        }),
        locals: {
          shopApiUrl: 'http://localhost:3000/shop-api',
          storefront: {
            source: 'backend',
            kind,
            storefrontId,
            canonicalOrigin: origin,
            subjectId: kind === 'VENDOR' ? '10' : '20',
            channelToken:
              kind === 'VENDOR' ? 'vendor-channel' : 'market-channel',
          },
        },
      } as unknown as Parameters<typeof shopPost>[0];
      const response = await shopPost(context);
      expect(response.status).toBe(200);
      return { response, ...(await response.json()) };
    }
    const direct = await call('VENDOR', 'add', {
      occurrenceId: '31',
      variantId: '11',
      quantity: 2,
    });
    const vendorCookie = direct.response.headers
      .get('set-cookie')!
      .split(';')[0];
    const market = await call('MARKET', 'add', {
      occurrenceId: '21',
      variantId: '22',
      quantity: 3,
    });
    const marketCookie = market.response.headers
      .get('set-cookie')!
      .split(';')[0];
    expect(direct.result.cart.totalQuantity).toBe(2);
    expect(market.result.cart.occurrence.id).toBe('21');
    expect(vendorCookie).not.toBe(marketCookie);
    expect(
      (await call('VENDOR', 'cart', {}, vendorCookie)).result,
    ).toMatchObject({ signedIn: false, cart: { totalQuantity: 2 } });
    expect(
      (await call('MARKET', 'cart', {}, marketCookie)).result,
    ).toMatchObject({ signedIn: false, cart: { totalQuantity: 3 } });
    expect(
      (
        await call(
          'VENDOR',
          'adjust',
          { lineId: '1', quantity: 4 },
          vendorCookie,
        )
      ).result.cart.totalQuantity,
    ).toBe(4);
    expect(
      (
        await call(
          'MARKET',
          'adjust',
          { lineId: '2', quantity: 5 },
          marketCookie,
        )
      ).result.cart.totalQuantity,
    ).toBe(5);
    await call('VENDOR', 'remove', { lineId: '1' }, vendorCookie);
    expect(
      (await call('MARKET', 'cart', {}, marketCookie)).result.cart
        .totalQuantity,
    ).toBe(5);
    await call('MARKET', 'remove', { lineId: '2' }, marketCookie);
    expect(seen.some((r) => /authenticate|\blogin\b/.test(r.query))).toBe(
      false,
    );
    expect(
      seen
        .filter((r) => r.cookie)
        .every((r) => r.cookie.includes(`${r.channel}-guest`)),
    ).toBe(true);
  });
});

it('searches the authoritative vendor directory beyond its initial page and submits the actual selected ID', async () => {
  const service = createFixtureMarketService(marketFixtureContext());
  service.eligibleVendors = vi.fn(async ({ search }) =>
    search === 'Far away'
      ? {
          items: [
            {
              id: '201',
              name: 'Far away farm',
              slug: 'far-away',
              status: 'active',
            },
          ],
          totalItems: 1,
        }
      : {
          items: [
            {
              id: '1',
              name: 'Initial farm',
              slug: 'initial',
              status: 'active',
            },
          ],
          totalItems: 200,
        },
  ) as typeof service.eligibleVendors;
  service.membershipStatus = vi.fn().mockResolvedValue({ id: 'created' });
  render(<MarketVendors service={service} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add business' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: /Next/ }));
  const picker = await within(dialog).findByRole('combobox', {
    name: 'Vendor business',
  });
  fireEvent.change(picker, { target: { value: 'Far away' } });
  fireEvent.click(
    await within(dialog).findByRole('option', { name: 'Far away farm' }),
  );
  expect(service.eligibleVendors).toHaveBeenCalledWith({
    take: 20,
    skip: 0,
    search: 'Far away',
  });
  expect(
    within(dialog).queryByRole('button', { name: 'Search directory' }),
  ).toBeNull();
  expect(
    within(dialog).queryByRole('navigation', { name: 'Eligible Vendor pages' }),
  ).toBeNull();
  expect(
    within(dialog).getByRole('button', { name: 'Close' }).parentElement,
  ).toHaveClass('ui-dialog-header');
  fireEvent.click(within(dialog).getByRole('button', { name: /Next/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: /Next/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add business' }));
  await waitFor(() =>
    expect(service.membershipStatus).toHaveBeenCalledWith(
      service.marketId,
      '201',
      'pending',
    ),
  );
});

it('shows only the phone prefix when closed while keyboard selection retains country identity', () => {
  render(<PhoneInput label="Phone" name="phone" />);
  const picker = screen.getByRole('combobox', {
    name: 'Country calling code for Phone',
  });
  expect(picker).toHaveValue('+1');
  fireEvent.focus(picker);
  fireEvent.change(picker, { target: { value: 'Canada' } });
  expect(screen.getByRole('option', { name: 'Canada +1' })).toBeInTheDocument();
  fireEvent.keyDown(picker, { key: 'Enter' });
  expect(picker).toHaveValue('+1');
  expect(
    document.getElementById(picker.getAttribute('aria-describedby')!)
      ?.textContent,
  ).toBe('Canada +1');
  fireEvent.change(screen.getByLabelText('Phone'), {
    target: { value: '4165550160' },
  });
  expect(document.querySelector('input[name="phone"]')).toHaveValue(
    '+14165550160',
  );
});
