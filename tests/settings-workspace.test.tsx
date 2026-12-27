import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  canonicalSettingsPath,
  routeAllowed,
  settingsHref,
  settingsView,
  settingsViews,
  visibleNavigation,
  type AdminContext,
} from '@market/admin-core';
import { fixtureContexts } from '../apps/admin/src/FixtureAdmin';
import { AdminShell } from '../apps/admin/src/AdminShell';
import { createFixtureVendorService } from '../apps/admin/src/vendor/fixture';
import { createFixtureMarketService } from '../apps/admin/src/market/fixture';
import { AdminApp } from '../apps/admin/src/AdminApp';
import { SettingsWorkspace } from '../apps/admin/src/settings/SettingsWorkspace';
import type { BusinessProfile } from '@market/api';

const vendor = (
  permissions: string[],
  membershipRole: 'owner' | 'staff' = 'owner',
) =>
  ({
    ...fixtureContexts.VENDOR,
    membershipRole,
    permissions: ['ReadOwnVendorIdentity', ...permissions],
  }) as unknown as AdminContext;

describe('Settings route model', () => {
  it('maps former Integrations routes to their Settings tabs', () => {
    expect(canonicalSettingsPath('/vendor/integrations')).toBe(
      '/vendor/settings',
    );
    expect(canonicalSettingsPath('/vendor/integrations/payments')).toBe(
      '/vendor/settings/payments',
    );
    expect(canonicalSettingsPath('/vendor/integrations/pos')).toBe(
      '/vendor/settings/pos',
    );
    expect(canonicalSettingsPath('/platform/integrations')).toBe(
      '/platform/settings/integrations',
    );
    // Sales tax rates moved into Payments; the former Taxes tab opens it.
    expect(canonicalSettingsPath('/vendor/settings/taxes')).toBe(
      '/vendor/settings/payments',
    );
    expect(settingsViews.VENDOR).not.toContain('taxes');
    expect(canonicalSettingsPath('/vendor/settings/payments')).toBe(
      '/vendor/settings/payments',
    );
  });

  it('names each tab by one route, with the first tab at the bare base', () => {
    for (const scope of ['VENDOR', 'MARKET', 'PLATFORM'] as const)
      for (const view of settingsViews[scope])
        expect(settingsView(scope, settingsHref(scope, view))).toBe(view);
    expect(settingsHref('VENDOR', 'preferences')).toBe('/vendor/settings');
    expect(settingsHref('MARKET', 'market')).toBe('/market/settings');
    expect(settingsHref('MARKET', 'preferences')).toBe(
      '/market/settings/preferences',
    );
    // The default tab has no second address, and OAuth returns are not tabs.
    expect(settingsView('VENDOR', '/vendor/settings/preferences')).toBe(
      undefined,
    );
    expect(settingsView('VENDOR', '/vendor/settings/clover-return')).toBe(
      undefined,
    );
    expect(settingsView('MARKET', '/market/settings/taxes')).toBe(undefined);
  });

  it('removes the Integrations sidebar entries', () => {
    const items = visibleNavigation(
      vendor(['ReadOwnPaymentAccount', 'ReadOwnPosIntegrations']),
    ).map((item) => item.path);
    expect(items).toContain('/vendor/settings');
    expect(items.some((path) => path.startsWith('/vendor/integrations'))).toBe(
      false,
    );
    expect(
      visibleNavigation(fixtureContexts.PLATFORM).map((item) => item.path),
    ).not.toContain('/platform/integrations');
  });

  it('gates each vendor tab by its own grant', () => {
    const owner = vendor([
      'ManageOwnCatalog',
      'ReadOwnPaymentAccount',
      'ReadOwnPosIntegrations',
      'ManageOwnPosIntegrations',
    ]);
    for (const view of settingsViews.VENDOR)
      expect(routeAllowed(owner, settingsHref('VENDOR', view))).toBe(true);
    const basic = vendor([]);
    expect(routeAllowed(basic, '/vendor/settings')).toBe(true);
    expect(routeAllowed(basic, '/vendor/settings/notifications')).toBe(true);
    expect(routeAllowed(basic, '/vendor/settings/payments')).toBe(false);
    // Catalog managers reach Payments for their sales tax rates.
    expect(
      routeAllowed(vendor(['ManageOwnCatalog']), '/vendor/settings/payments'),
    ).toBe(true);
    expect(routeAllowed(basic, '/vendor/settings/pos')).toBe(false);
    // Stripe reads open Payments for staff; Square/Clover need an owner.
    expect(
      routeAllowed(
        vendor(['ReadOwnPaymentAccount'], 'staff'),
        '/vendor/settings/payments',
      ),
    ).toBe(true);
    expect(
      routeAllowed(
        vendor(['ManageOwnPosIntegrations'], 'staff'),
        '/vendor/settings/payments',
      ),
    ).toBe(false);
    expect(
      routeAllowed(
        vendor(['ManageOwnPosIntegrations']),
        '/vendor/settings/clover-return',
      ),
    ).toBe(true);
    expect(
      routeAllowed(
        { ...owner, permissions: [] } as AdminContext,
        '/vendor/settings',
      ),
    ).toBe(false);
  });

  it('gates market and platform tabs', () => {
    const market = fixtureContexts.MARKET;
    expect(routeAllowed(market, '/market/settings')).toBe(true);
    expect(routeAllowed(market, '/market/settings/preferences')).toBe(true);
    expect(routeAllowed(market, '/market/settings/notifications')).toBe(true);
    expect(routeAllowed(market, '/market/settings/payments')).toBe(false);
    expect(
      routeAllowed(fixtureContexts.PLATFORM, '/platform/settings/integrations'),
    ).toBe(true);
    expect(
      routeAllowed(
        { ...fixtureContexts.PLATFORM, permissions: [] },
        '/platform/settings/integrations',
      ),
    ).toBe(false);
  });
});

describe('Settings workspace', () => {
  it('redirects a former Integrations route and shows the vendor tabs', async () => {
    const context = vendor(['ManageOwnCatalog', 'ManageOwnPosIntegrations']);
    window.history.replaceState(null, '', '/vendor/integrations?keep=1');
    render(
      <AdminShell
        context={context}
        vendorService={createFixtureVendorService(context)}
        onLogout={() => {}}
      />,
    );
    expect(window.location.pathname + window.location.search).toBe(
      '/vendor/settings?keep=1',
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Settings' });
    const links = within(menu).getAllByRole('link');
    // The fixture supplies no notification, POS or management services, so
    // those tabs stay hidden. Payments shows because it hosts sales tax rates.
    expect(links.map((link) => link.textContent)).toEqual([
      'Preferences',
      'Payments',
    ]);
    expect(
      within(menu).getByRole('link', { name: 'Preferences' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Dashboard colors' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Account time zone' }),
    ).toBeInTheDocument();
    // One page heading: the shell's generic header is not rendered.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    await userEvent.click(within(menu).getByRole('link', { name: 'Payments' }));
    expect(window.location.pathname).toBe('/vendor/settings/payments');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Sales tax rates' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeInTheDocument();
    window.history.replaceState(null, '', '/');
  });

  it('opens Payments, with sales tax rates, from the former Taxes address', async () => {
    const context = vendor(['ManageOwnCatalog']);
    window.history.replaceState(null, '', '/vendor/settings/taxes');
    render(
      <AdminShell
        context={context}
        vendorService={createFixtureVendorService(context)}
        onLogout={() => {}}
      />,
    );
    expect(window.location.pathname).toBe('/vendor/settings/payments');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Sales tax rates' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Settings' })).getByRole(
        'link',
        { name: 'Payments' },
      ),
    ).toHaveAttribute('aria-current', 'page');
    window.history.replaceState(null, '', '/');
  });

  it('keeps the POS tab visible but switched off until POS launches', async () => {
    const context = vendor(['ReadOwnPosIntegrations']);
    const pos = vi.fn();
    window.history.replaceState(null, '', '/vendor/settings/pos');
    render(
      <SettingsWorkspace
        context={context}
        path="/vendor/settings/pos"
        management={
          { context, pos } as unknown as NonNullable<
            Parameters<typeof SettingsWorkspace>[0]['management']
          >
        }
      />,
    );
    expect(
      screen.getByText(
        'In-person checkout settings will be available when POS launches.',
      ),
    ).toBeInTheDocument();
    // The working POS controls are not rendered and nothing is read.
    expect(pos).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('heading', { name: 'POS connections' }),
    ).toBeNull();
    const menu = screen.getByRole('navigation', { name: 'Settings' });
    const tab = within(menu).getByRole('link', { name: 'POS' });
    await waitFor(() => expect(tab).toHaveAttribute('aria-disabled', 'true'));
    window.history.replaceState(null, '', '/vendor/settings');
    await userEvent.click(tab);
    expect(window.location.pathname).toBe('/vendor/settings');
    window.history.replaceState(null, '', '/');
  });

  it('opens the Market configuration tab by default for market managers', async () => {
    const context = fixtureContexts.MARKET;
    window.history.replaceState(null, '', '/market/settings');
    render(
      <AdminShell
        context={context}
        marketService={createFixtureMarketService(context)}
        onLogout={() => {}}
      />,
    );
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Market configuration',
      }),
    ).toBeInTheDocument();
    // The name moved to Profile: text and a link here, not a field.
    expect(await screen.findByLabelText('Default venue')).toBeInTheDocument();
    expect(screen.queryByLabelText('Market name')).toBeNull();
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute(
      'href',
      '/market/settings/profile',
    );
    const menu = screen.getByRole('navigation', { name: 'Settings' });
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Market', 'Preferences']);
    await userEvent.click(
      within(menu).getByRole('link', { name: 'Preferences' }),
    );
    expect(window.location.pathname).toBe('/market/settings/preferences');
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Dashboard colors' }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByLabelText('Default venue')).toBeNull();
    window.history.replaceState(null, '', '/');
  });

  it('redirects platform Integrations into Settings', async () => {
    window.history.replaceState(null, '', '/platform/integrations');
    render(
      <AdminShell context={fixtureContexts.PLATFORM} onLogout={() => {}} />,
    );
    expect(window.location.pathname).toBe('/platform/settings/integrations');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeInTheDocument();
    window.history.replaceState(null, '', '/');
  });
});

const connection = {
  endpoint: 'http://localhost/admin-api',
  channelToken: 'x',
};
const profile = (changes: Partial<BusinessProfile> = {}): BusinessProfile => ({
  kind: 'vendor',
  name: 'Manna Roots',
  description: 'Fresh juice.',
  email: 'hello@manna.example',
  phone: '+18302491234',
  version: 3,
  canEdit: true,
  canRename: true,
  nameChangedAt: null,
  nameChangeAvailableAt: null,
  webAddress: 'manna.example',
  ...changes,
});
type Reply = { data: unknown } | { error: string } | { pending: true };
/** Answers each profile operation from its own queue; the last reply repeats. */
function mockProfile(replies: Record<string, Reply[]>) {
  const calls: { operation: string; variables: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    const operation = /(?:query|mutation) (\w+)/.exec(body.query)![1]!;
    calls.push({ operation, variables: body.variables });
    const queue = replies[operation];
    const reply: Reply =
      (queue && queue.length > 1 ? queue.shift() : queue?.[0]) ??
      ({ error: `Unexpected ${operation}` } as const);
    if ('pending' in reply) return new Promise<Response>(() => {});
    return new Response(
      JSON.stringify(
        'data' in reply
          ? { data: reply.data }
          : {
              errors: [
                {
                  message: reply.error,
                  extensions: { code: 'BAD_USER_INPUT' },
                },
              ],
            },
      ),
    );
  });
  const of = (operation: string) =>
    calls.filter((call) => call.operation === operation);
  return { of };
}
const own = (changes?: Partial<BusinessProfile>): Reply => ({
  data: { ownBusinessProfile: profile(changes) },
});
const renamedTo = (changes: Partial<BusinessProfile>): Reply => ({
  data: { renameOwnBusiness: profile(changes) },
});
const detailsSaved = (changes: Partial<BusinessProfile>): Reply => ({
  data: { saveOwnBusinessDetails: profile(changes) },
});
function openProfile(
  context: AdminContext = vendor(['ManageOwnEmailSender']),
  onRenamed?: (name: string) => void,
) {
  const base = context.scope === 'MARKET' ? '/market' : '/vendor';
  return render(
    <SettingsWorkspace
      context={context}
      path={`${base}/settings/profile`}
      connection={connection}
      onRenamed={onRenamed}
    />,
  );
}
/** The panel under one heading. */
const panel = async (name: string) =>
  within(
    (
      await screen.findByRole('heading', { level: 2, name })
    ).closest<HTMLElement>('.settings-panel')!,
  );
const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'long' });

describe('Settings, Profile: business name and details', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it.each(['VENDOR', 'MARKET'] as const)(
    'shows both panels above the profile picture for %s',
    async (scope) => {
      mockProfile({
        OwnBusinessProfile: [own()],
        OwnBusinessProfileImage: [{ data: { ownBusinessProfileImage: null } }],
      });
      const context = fixtureContexts[scope];
      const profileImage = {
        own: async () => null,
        images: async () => [],
      } as unknown as NonNullable<
        ReturnType<typeof createFixtureVendorService>['profileImage']
      >;
      render(
        <SettingsWorkspace
          context={context}
          path={`/${scope.toLowerCase()}/settings/profile`}
          connection={connection}
          vendor={
            scope === 'VENDOR'
              ? { ...createFixtureVendorService(context), profileImage }
              : undefined
          }
          market={
            scope === 'MARKET'
              ? { ...createFixtureMarketService(context), profileImage }
              : undefined
          }
        />,
      );
      await screen.findByRole('heading', { level: 2, name: 'Business name' });
      expect(
        screen
          .getAllByRole('heading', { level: 2 })
          .map((heading) => heading.textContent),
      ).toEqual([
        'Business name',
        'Description and contact',
        'Profile picture',
      ]);
      expect(
        within(screen.getByRole('navigation', { name: 'Settings' })).getByRole(
          'link',
          { name: 'Profile' },
        ),
      ).toHaveAttribute('aria-current', 'page');
    },
  );

  it('shows a loading state', () => {
    mockProfile({ OwnBusinessProfile: [{ pending: true }] });
    openProfile();
    expect(screen.getByText('Loading business profile')).toBeInTheDocument();
    expect(screen.queryByLabelText('Business name')).toBeNull();
  });

  it('retries a failed read', async () => {
    const api = mockProfile({
      OwnBusinessProfile: [{ error: 'private details' }, own()],
    });
    openProfile();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Refresh records' }),
    );
    expect(
      await screen.findByRole('textbox', { name: 'Business name' }),
    ).toHaveValue('Manna Roots');
    expect(api.of('OwnBusinessProfile')).toHaveLength(2);
    expect(document.body).not.toHaveTextContent('private details');
  });

  it('renames after confirming the old name, new name and next change date', async () => {
    const available = '2027-01-23T12:00:00.000Z';
    const api = mockProfile({
      OwnBusinessProfile: [own()],
      RenameOwnBusiness: [
        renamedTo({
          name: 'Manna Farm',
          version: 4,
          nameChangeAvailableAt: available,
        }),
      ],
      SaveOwnBusinessDetails: [detailsSaved({ version: 5 })],
    });
    const onRenamed = vi.fn();
    openProfile(vendor(['ManageOwnEmailSender']), onRenamed);
    const names = await panel('Business name');
    const save = names.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(
      names.getByText(
        'You can change your business name once every 30 days. Your web address stays the same.',
      ),
    ).toBeInTheDocument();
    // An unsaved description survives the rename.
    await userEvent.type(screen.getByLabelText('Description'), ' Daily.');
    const input = names.getByLabelText('Business name');
    await userEvent.clear(input);
    await userEvent.type(input, '  Manna   Farm ');
    await userEvent.click(save);

    const cancelled = within(
      await screen.findByRole('dialog', { name: 'Change business name?' }),
    );
    expect(cancelled.getByText('Manna Roots')).toBeInTheDocument();
    expect(cancelled.getByText('Manna Farm')).toBeInTheDocument();
    expect(
      cancelled.getByText(/You can't change it again until/),
    ).toHaveTextContent(
      day(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()),
    );
    await userEvent.click(cancelled.getByRole('button', { name: 'Cancel' }));
    expect(api.of('RenameOwnBusiness')).toHaveLength(0);
    expect(input).toHaveValue('  Manna   Farm ');

    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change name' }),
    );
    expect(
      await names.findByText(
        /Your email sender name and Stripe account keep the old name\./,
      ),
    ).toBeInTheDocument();
    expect(api.of('RenameOwnBusiness')[0]!.variables).toEqual({
      name: 'Manna Farm',
      expectedVersion: 3,
    });
    expect(onRenamed).toHaveBeenCalledExactlyOnceWith('Manna Farm');
    expect(names.getByRole('link', { name: 'Email settings' })).toHaveAttribute(
      'href',
      '/vendor/email/settings',
    );
    // Now blocked: text and the date instead of a field.
    expect(names.queryByRole('textbox')).toBeNull();
    expect(
      names.getByText(`You can change this again on ${day(available)}.`),
    ).toBeInTheDocument();
    // The other panel keeps its text and sends the new version.
    const details = await panel('Description and contact');
    expect(details.getByLabelText('Description')).toHaveValue(
      'Fresh juice. Daily.',
    );
    await userEvent.click(details.getByRole('button', { name: 'Save' }));
    await details.findByText('Description and contact saved.');
    expect(api.of('SaveOwnBusinessDetails')[0]!.variables).toEqual({
      input: { description: 'Fresh juice. Daily.', expectedVersion: 4 },
    });
  });

  it('keeps an invalid or reserved name in the field with its reason', async () => {
    const api = mockProfile({
      OwnBusinessProfile: [own()],
      RenameOwnBusiness: [{ error: 'BUSINESS_NAME_RESERVED' }],
    });
    openProfile();
    const names = await panel('Business name');
    const input = names.getByLabelText('Business name');
    const save = names.getByRole('button', { name: 'Save' });
    await userEvent.clear(input);
    await userEvent.type(input, 'a@b');
    await userEvent.click(save);
    expect(names.getByRole('alert')).toHaveTextContent('Use 2 to 200');
    expect(input).toHaveValue('a@b');
    expect(input).toBeInvalid();
    expect(api.of('RenameOwnBusiness')).toHaveLength(0);

    await userEvent.clear(input);
    await userEvent.type(input, 'Farmerlane');
    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change name' }),
    );
    expect(await names.findByRole('alert')).toHaveTextContent(
      "That name can't be used.",
    );
    expect(input).toHaveValue('Farmerlane');
  });

  it('offers Reload when someone else changed the profile', async () => {
    mockProfile({
      OwnBusinessProfile: [own(), own({ name: 'Newer name', version: 9 })],
      RenameOwnBusiness: [{ error: 'BUSINESS_PROFILE_STALE' }],
    });
    openProfile();
    const names = await panel('Business name');
    await userEvent.type(names.getByLabelText('Business name'), ' Farm');
    await userEvent.click(names.getByRole('button', { name: 'Save' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change name' }),
    );
    expect(await names.findByRole('alert')).toHaveTextContent(
      'Someone changed these details.',
    );
    expect(names.getByLabelText('Business name')).toHaveValue(
      'Manna Roots Farm',
    );
    expect(names.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.click(names.getByRole('button', { name: 'Reload' }));
    expect(
      await screen.findByRole('textbox', { name: 'Business name' }),
    ).toHaveValue('Newer name');
  });

  it('lets an administrator edit details but not the name', async () => {
    mockProfile({ OwnBusinessProfile: [own({ canRename: false })] });
    openProfile();
    const names = await panel('Business name');
    expect(names.queryByRole('textbox')).toBeNull();
    expect(names.getByText('Manna Roots')).toBeInTheDocument();
    expect(
      names.getByText('Only the owner can change the business name.'),
    ).toBeInTheDocument();
    const details = await panel('Description and contact');
    expect(details.getByLabelText('Email')).toBeEnabled();
  });

  it('shows other members read-only values', async () => {
    mockProfile({
      OwnBusinessProfile: [
        own({ canRename: false, canEdit: false, email: null }),
      ],
    });
    openProfile();
    const details = await panel('Description and contact');
    expect(details.queryByRole('textbox')).toBeNull();
    expect(details.queryByRole('button')).toBeNull();
    expect(details.getByText('Fresh juice.')).toBeInTheDocument();
    expect(details.getByText('Not provided')).toBeInTheDocument();
    expect(details.getByText('+1 (830) 249-1234')).toBeInTheDocument();
    expect(
      details.getByText('Only an Owner or Administrator can change this.'),
    ).toBeInTheDocument();
  });

  it('checks details first, then sends only changed fields with an E.164 phone', async () => {
    const api = mockProfile({
      OwnBusinessProfile: [own()],
      SaveOwnBusinessDetails: [
        detailsSaved({ email: null, phone: '+15125550123', version: 4 }),
      ],
    });
    openProfile();
    const details = await panel('Description and contact');
    const email = details.getByLabelText('Email');
    const phone = details.getByLabelText('Phone');
    const save = details.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await userEvent.clear(email);
    await userEvent.type(email, 'not-an-email');
    await userEvent.click(save);
    expect(details.getByRole('alert')).toHaveTextContent(
      'Enter a valid email address.',
    );
    expect(email).toHaveValue('not-an-email');
    await userEvent.clear(email);
    await userEvent.clear(phone);
    await userEvent.type(phone, '512555');
    await userEvent.click(save);
    expect(
      details.getByText('Enter a valid phone number for the selected country.'),
    ).toBeVisible();
    expect(phone).toHaveFocus();
    expect(api.of('SaveOwnBusinessDetails')).toHaveLength(0);
    await userEvent.type(phone, '0123');
    await userEvent.click(save);
    await details.findByText('Description and contact saved.');
    expect(api.of('SaveOwnBusinessDetails')[0]!.variables).toEqual({
      input: { email: null, phone: '+15125550123', expectedVersion: 3 },
    });
  });

  it('refuses a description over 1000 characters without shortening it', async () => {
    mockProfile({ OwnBusinessProfile: [own({ description: '' })] });
    openProfile();
    const details = await panel('Description and contact');
    const description = details.getByLabelText('Description');
    await userEvent.click(description);
    await userEvent.paste('x'.repeat(1002));
    expect(description).toHaveValue('x'.repeat(1002));
    expect(details.getByText('2 characters over.')).toBeInTheDocument();
    expect(details.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('sends the current market name when the Market form is saved', async () => {
    const context = fixtureContexts.MARKET;
    const service = createFixtureMarketService(context);
    const configure = vi.spyOn(service, 'configure');
    render(
      <SettingsWorkspace
        context={{
          ...context,
          permissions: [...context.permissions, 'ManageOwnMarketSchedule'],
        }}
        path="/market/settings"
        market={service}
      />,
    );
    const { name } = await service.configuration(service.marketId);
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(configure).toHaveBeenCalledOnce());
    expect(configure.mock.calls[0]![0]).toMatchObject({ name });
  });

  it('updates the dashboard header without reloading the workspace', async () => {
    const permissions = ['ReadOwnMarket'];
    const api = mockProfile({
      AdminSession: [
        {
          data: {
            me: {
              id: '90',
              identifier: 'owner',
              channels: [
                { id: '1', code: 'm', token: 'market-1', permissions },
              ],
            },
          },
        },
      ],
      OwnPlatformAccountContexts: [
        {
          data: {
            ownPlatformAccountContexts: {
              affiliations: [
                {
                  mode: 'MARKET_MANAGER',
                  channelId: '1',
                  name: 'Boerne Market',
                },
              ],
            },
          },
        },
      ],
      MarketIdentity: [
        {
          data: {
            ownMarketIdentity: {
              id: '1',
              name: 'Boerne Market',
              slug: 'boerne',
              status: 'active',
              version: 1,
              channelId: '1',
              permissions,
              membership: {
                id: '199',
                marketId: '1',
                principalId: '90',
                status: 'active',
                role: 'owner',
              },
            },
          },
        },
      ],
      OwnBusinessProfile: [own({ kind: 'market', name: 'Boerne Market' })],
      RenameOwnBusiness: [renamedTo({ kind: 'market', name: 'Hill Market' })],
    });
    window.history.replaceState(null, '', '/market/settings/profile');
    render(<AdminApp endpoint={connection.endpoint} />);
    const input = await screen.findByRole('textbox', { name: 'Business name' });
    expect(screen.getAllByText('Boerne Market').length).toBeGreaterThan(0);
    const sessions = api.of('AdminSession').length;
    await userEvent.clear(input);
    await userEvent.type(input, 'Hill Market');
    await userEvent.click(
      (await panel('Business name')).getByRole('button', { name: 'Save' }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change name' }),
    );
    await waitFor(() =>
      expect(document.querySelector('.admin-topbar')).toHaveTextContent(
        'Hill Market',
      ),
    );
    expect(document.body).not.toHaveTextContent('Boerne Market');
    expect(input).toBeInTheDocument();
    expect(api.of('AdminSession')).toHaveLength(sessions);
  });
});
