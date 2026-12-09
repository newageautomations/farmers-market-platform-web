import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { safeAdminDestination } from '@market/config';
import {
  safeAccountReturn,
  authorizeUnifiedAccount,
  defaultAccountDestination,
} from '../apps/storefront/src/lib/account';
import { POST } from '../apps/storefront/src/pages/api/account';
import { customerApi } from '../apps/storefront/src/lib/customer-dashboard';
import type { APIContext } from 'astro';
import type { SessionState } from '@market/auth';

const mocks = vi.hoisted(() => ({
  restore: vi.fn(),
  contexts: vi.fn(),
  handoff: vi.fn(),
  entry: vi.fn(),
  complete: vi.fn(),
}));
vi.mock('@market/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@market/auth')>()),
  createAdminSession: () => ({ restore: mocks.restore }),
}));
vi.mock('@market/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@market/api')>()),
  createPlatformAccountApi: () => ({
    contexts: mocks.contexts,
    handoff: mocks.handoff,
  }),
}));
vi.mock('../apps/admin/src/account-login', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apps/admin/src/account-login')>()),
  platformAccountLogin: mocks.entry,
  completePlatformAccountLogin: mocks.complete,
}));
import { AdminApp } from '../apps/admin/src/AdminApp';
import {
  forgetWorkspaces,
  selectAuthorizedAccountContext,
} from '../apps/admin/src/account-login';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});
function env() {
  vi.stubEnv('SHOP_API_URL', 'http://localhost:3000/shop-api');
  vi.stubEnv('PLATFORM_ACCOUNT_ORIGIN', 'http://auth.platform.localhost:4321');
  vi.stubEnv('ADMIN_ORIGIN', 'http://localhost:4322');
  vi.stubEnv(
    'PLATFORM_ACCOUNT_BRIDGE_KEY',
    'local-synthetic-bridge-key-32-characters',
  );
}
const profile = (
  affiliations: unknown[] = [],
  platformAdministrator = false,
) => ({
  profile: { phoneVerified: true },
  contexts: { affiliations, platformAdministrator },
});
const session = {
  status: 'authenticated',
  user: {
    id: '1',
    identifier: 'person@test.invalid',
    channels: [
      {
        id: '9',
        code: 'vendor',
        token: 'vendor',
        permissions: ['ReadOwnVendorIdentity'],
      },
    ],
  },
  channel: {
    id: '9',
    code: 'vendor',
    token: 'vendor',
    permissions: ['ReadOwnVendorIdentity'],
  },
} as SessionState;

describe('central authentication destinations', () => {
  it('accepts deep operational routes and rejects open redirects, duplicate channels and encoded separators', () => {
    expect(
      safeAdminDestination('/market/events/3?channel=9&tab=vendors&account=1'),
    ).toBe('/market/events/3?channel=9&tab=vendors');
    expect(safeAdminDestination('/platform/accounts')).toBe(
      '/platform/accounts',
    );
    for (const path of [
      'https://evil.invalid',
      '//evil.invalid',
      '/vendor/../platform',
      '/vendor/%2fplatform',
      '/market?channel=1&channel=2',
      '/vendor\\evil',
      '/vendor#code',
    ])
      expect(safeAdminDestination(path)).toBeNull();
    expect(safeAccountReturn('/account/orders/12')).toBe('/account/orders/12');
    expect(safeAccountReturn('//evil.invalid')).toBe('/account');
  });
  it('selects the Customer dashboard only for a Customer-only account', async () => {
    env();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(profile())),
    );
    expect(await defaultAccountDestination('central')).toBe('/account');
  });
  it('offers a chooser for operational or Platform affiliations', async () => {
    env();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify(profile([{ mode: 'VENDOR', channelId: '9' }])),
        ),
    );
    expect(await defaultAccountDestination('central')).toBe(
      '/account/workspaces',
    );
  });
  it('preserves central authentication when a requested workspace is unavailable', async () => {
    env();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 'ACCOUNT_LINK_INVALID_OR_UNAVAILABLE' }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(profile())));
    expect(
      await authorizeUnifiedAccount(
        'central',
        'http://localhost:4322',
        'c'.repeat(43),
        '/vendor?channel=99',
      ),
    ).toEqual({
      central: 'central',
      callback: '/account/workspaces?unavailable=1',
    });
    expect(
      JSON.parse(String(fetcher.mock.calls[0]![1]?.body)).destination,
    ).toBe('/vendor?channel=99');
  });
  it('does not substitute the first business for an explicit unavailable channel', async () => {
    window.history.replaceState(null, '', '/vendor?channel=99');
    mocks.contexts.mockResolvedValue({
      affiliations: [{ mode: 'VENDOR', channelId: '9' }],
    });
    await expect(
      selectAuthorizedAccountContext(
        'http://localhost:3000/admin-api',
        session,
      ),
    ).rejects.toThrow();
    expect(mocks.restore).not.toHaveBeenCalled();
  });
  it('requires explicit server authority before selecting Platform', async () => {
    window.history.replaceState(null, '', '/platform');
    mocks.contexts.mockResolvedValue({
      platformAdministrator: false,
      affiliations: [],
    });
    await expect(
      selectAuthorizedAccountContext(
        'http://localhost:3000/admin-api',
        session,
      ),
    ).rejects.toThrow();
  });
});
describe('authentication continuation recovery', () => {
  it('preserves a Customer order deep link through the central entry adapter', () => {
    env();
    const url = new URL(
      'http://auth.platform.localhost:4321/account/orders/12',
    );
    const account = customerApi({
      url,
      request: new Request(url),
      cookies: { get: () => undefined },
      locals: {},
    } as unknown as APIContext);
    expect(account.login).toBe(
      '/account/login?returnTo=%2Faccount%2Forders%2F12',
    );
  });
  it('requires a fresh central roundtrip after a failed Admin callback instead of restoring an existing cookie', async () => {
    const real = await vi.importActual<
      typeof import('../apps/admin/src/account-login')
    >('../apps/admin/src/account-login');
    window.history.replaceState(
      null,
      '',
      '/auth/account?code=' +
        'a'.repeat(43) +
        '&returnTo=' +
        encodeURIComponent('/vendor?channel=9&principal=1'),
    );
    document.cookie =
      'platform-admin-correlation=' + 'b'.repeat(43) + '; Path=/auth/account';
    mocks.handoff.mockRejectedValueOnce(new Error('Expired'));
    await expect(
      real.completePlatformAccountLogin('http://localhost:3000/admin-api'),
    ).rejects.toThrow('Expired');
    expect(new URL(window.location.href).searchParams.get('account')).toBe('1');
    expect(new URL(window.location.href).searchParams.get('principal')).toBe(
      '1',
    );
    expect(window.location.search).not.toContain('code=');
  });
  it('rejects a mismatched restored Admin identity before selecting a tenant', async () => {
    window.history.replaceState(null, '', '/vendor?channel=9&principal=2');
    await expect(
      selectAuthorizedAccountContext(
        'http://localhost:3000/admin-api',
        session,
      ),
    ).rejects.toThrow();
  });
});
describe('React central entry ordering', () => {
  it('processes explicit switching before restoring an unrelated or broken Admin session', async () => {
    window.history.replaceState(null, '', '/vendor?channel=9&account=1');
    render(
      <AdminApp
        endpoint="http://localhost:3000/admin-api"
        accountOrigin="http://auth.platform.localhost:4321"
      />,
    );
    await waitFor(() =>
      expect(mocks.entry).toHaveBeenCalledWith(
        'http://auth.platform.localhost:4321',
      ),
    );
    expect(mocks.restore).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });
  it('redirects an anonymous protected route without displaying another credential form', async () => {
    window.history.replaceState(null, '', '/market?channel=8');
    mocks.complete.mockResolvedValue(undefined);
    mocks.restore.mockResolvedValue({ status: 'anonymous' });
    render(
      <AdminApp
        endpoint="http://localhost:3000/admin-api"
        accountOrigin="http://auth.platform.localhost:4321"
      />,
    );
    await waitFor(() => expect(mocks.entry).toHaveBeenCalled());
    expect(
      screen.queryByLabelText(/password|username/i),
    ).not.toBeInTheDocument();
  });
});
describe('workspace restoration on a full-page load', () => {
  const endpoint = 'http://localhost:3000/admin-api';
  // The dedicated assistant owner: three vendor and three market workspaces.
  const vendors = ['103', '105', '107'];
  const markets = ['104', '106', '108'];
  const channels = [...vendors, ...markets].map((id) => ({
    id,
    code: id,
    token: id,
    permissions: vendors.includes(id)
      ? ['ReadOwnVendorIdentity']
      : ['ReadOwnMarket'],
  }));
  const restored = (id = vendors[0]!, principal = '161') =>
    ({
      status: 'authenticated',
      user: { id: principal, identifier: 'owner@test.invalid', channels },
      channel: channels.find((channel) => channel.id === id)!,
    }) as SessionState;
  const affiliations = (ids = [...vendors, ...markets]) => ({
    platformAdministrator: false,
    affiliations: ids.map((channelId) => ({
      mode: vendors.includes(channelId) ? 'VENDOR' : 'MARKET_MANAGER',
      channelId,
    })),
  });
  /** A full-page load of `path`; resolves to the channel that was selected. */
  async function load(path: string, principal = '161') {
    window.history.replaceState(null, '', path);
    mocks.restore.mockClear();
    await selectAuthorizedAccountContext(
      endpoint,
      restored(undefined, principal),
    );
    return mocks.restore.mock.calls[0]![0] as string;
  }
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.contexts.mockResolvedValue(affiliations());
    mocks.restore.mockImplementation(async (id?: string) => restored(id));
  });
  afterEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });
  it('stays closed when several workspaces match and none was ever opened', async () => {
    await expect(load('/vendor/products')).rejects.toThrow();
    expect(mocks.restore).not.toHaveBeenCalled();
  });
  it('keeps the opened workspace when deep routes without a channel are reloaded', async () => {
    expect(await load('/vendor?channel=103&principal=161')).toBe('103');
    for (const path of [
      '/vendor/assistant',
      '/vendor/products',
      '/vendor/assistant?conversation=a',
    ])
      expect(await load(path)).toBe('103');
  });
  it('opens a copied address in a new tab on the same workspace', async () => {
    await load('/vendor?channel=103');
    window.sessionStorage.clear();
    expect(await load('/vendor/assistant?conversation=a')).toBe('103');
  });
  it('lets each tab keep its own workspace, and a new tab take the latest', async () => {
    await load('/vendor?channel=103');
    const first = window.sessionStorage.getItem(
      'platform-admin-workspace:161:VENDOR',
    )!;
    window.sessionStorage.clear();
    await load('/vendor?channel=105');
    window.sessionStorage.setItem('platform-admin-workspace:161:VENDOR', first);
    expect(await load('/vendor/products')).toBe('103');
    window.sessionStorage.clear();
    // The reload above is now the latest use of a Vendor workspace.
    expect(await load('/vendor/orders')).toBe('103');
  });
  it('remembers Vendor and Market separately across a switch and back', async () => {
    await load('/vendor?channel=103');
    await load('/market?channel=104');
    expect(await load('/market/finances/invoices')).toBe('104');
    expect(await load('/vendor/products')).toBe('103');
    await load('/vendor?channel=105');
    expect(await load('/vendor/products')).toBe('105');
    expect(await load('/market/assistant')).toBe('104');
  });
  it('never uses memory for an address that names a workspace', async () => {
    await load('/vendor?channel=103');
    expect(await load('/vendor?channel=107')).toBe('107');
    for (const path of [
      '/vendor?channel=999',
      '/vendor?channel=104',
      '/vendor?channel=',
      '/vendor?channel=103&principal=999',
    ])
      await expect(load(path)).rejects.toThrow();
    expect(mocks.restore).not.toHaveBeenCalled();
  });
  it('does not substitute for a workspace the account can no longer open', async () => {
    await load('/vendor?channel=103');
    mocks.contexts.mockResolvedValue(affiliations(['105', '107']));
    await expect(load('/vendor/products')).rejects.toThrow();
    mocks.contexts.mockResolvedValue(affiliations(markets));
    await expect(load('/vendor/products')).rejects.toThrow();
    expect(mocks.restore).not.toHaveBeenCalled();
  });
  it('ignores another account and forgets everything on sign-out', async () => {
    window.localStorage.setItem('unrelated', 'kept');
    await load('/vendor?channel=103');
    await expect(load('/vendor/products', '162')).rejects.toThrow();
    forgetWorkspaces();
    await expect(load('/vendor/products')).rejects.toThrow();
    expect(window.localStorage.getItem('unrelated')).toBe('kept');
  });
  it('loads a copied assistant address without starting a new central sign-in', async () => {
    await load('/vendor?channel=103');
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/vendor/assistant?conversation=a');
    mocks.restore.mockClear();
    mocks.complete.mockResolvedValue(undefined);
    // Workspace reads after selection are outside this test and stay pending.
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
    render(
      <AdminApp
        endpoint={endpoint}
        accountOrigin="http://auth.platform.localhost:4321"
      />,
    );
    await waitFor(() => expect(mocks.restore).toHaveBeenCalledWith('103'));
    expect(
      await screen.findByText('Loading your workspace'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Access restricted')).not.toBeInTheDocument();
    expect(mocks.entry).not.toHaveBeenCalled();
    expect(mocks.handoff).not.toHaveBeenCalled();
  });
});
describe('retired account bridge actions', () => {
  it.each([
    'request',
    'authorize',
    'requestAdministratorPhone',
    'verifyAdministratorPhone',
  ])('rejects obsolete public action %s', async (action) => {
    env();
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const url = new URL('http://auth.platform.localhost:4321/api/account');
    const response = await POST({
      url,
      request: new Request(url, {
        method: 'POST',
        headers: { origin: url.origin },
        body: new URLSearchParams({ action }),
      }),
      clientAddress: '127.0.0.1',
      cookies: { get: () => undefined },
      locals: {},
    } as unknown as APIContext);
    expect(response.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
