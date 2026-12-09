import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { safeAdminDestination } from '@market/config';
import type {
  BoothInvoiceApi,
  BoothInvoiceDetail,
  VendorBoothAssignment,
} from '@market/api';
import { VendorBooths } from '../apps/admin/src/vendor/booths';
import type { VendorService } from '../apps/admin/src/vendor/service';

const { handoff, signIn } = vi.hoisted(() => ({
  handoff: vi.fn(),
  signIn: vi.fn(),
}));
// jsdom cannot navigate: capture the central sign-in address and turn the
// navigation into a hash change.
vi.mock('../apps/admin/src/remote-demo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apps/admin/src/remote-demo')>()),
  browserUrl: (href: string) => {
    signIn(href);
    return '#central-sign-in';
  },
}));
vi.mock('@market/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@market/api')>()),
  createPlatformAccountApi: () => ({ handoff }),
}));

afterEach(() => {
  window.history.replaceState(null, '', '/');
  document.cookie
    .split('; ')
    .filter(Boolean)
    .forEach((c) => {
      document.cookie = `${c.split('=')[0]}=; Max-Age=0; Path=/auth/account`;
    });
});

type ListInvoice = VendorBoothAssignment['invoices'][number] & {
  billingStatus?: string;
};
const listed = (
  id: number,
  status: string,
  totalMinor: number,
  paidMinor: number,
  billingStatus?: string,
): ListInvoice => ({
  id,
  status,
  currency: 'USD',
  totalMinor,
  paidMinor,
  ...(billingStatus ? { billingStatus } : {}),
});
const booth = (
  occurrenceId: number,
  label: string,
  invoices: ListInvoice[],
): VendorBoothAssignment => ({
  occurrenceId,
  marketId: 2,
  marketName: 'Boerne Market',
  startsAt: `2027-03-0${occurrenceId}T15:00:00Z`,
  space: { label, widthFeet: 10, depthFeet: 10, amenities: [] },
  elementId: `el-${label}`,
  map: null,
  publicInstructions: '',
  rentals: [],
  invoices,
});
const detail = (
  id: number,
  status: BoothInvoiceDetail['invoice']['status'],
  billingStatus?: string,
): BoothInvoiceDetail =>
  ({
    marketName: 'Boerne Market',
    eligible: status === 'OPEN',
    paymentQuote: null,
    unavailable: '',
    invoice: {
      id,
      marketId: 2,
      revision: 1,
      assignmentId: 4,
      occurrenceId: 2,
      directoryId: 6,
      status,
      billingStatus,
      totalMinor: 1000,
      paidMinor: status === 'PAID' && !billingStatus ? 1000 : 0,
      currency: 'USD',
      dueAt: null,
      lines: [
        {
          description: `Six-foot folding table ${id}`,
          quantity: 1,
          unitMinor: 1000,
          lineMinor: 1000,
          currency: 'USD',
        },
      ],
      recipientSnapshot: {
        businessName: 'Guadalupe',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        description: '',
        category: '',
      },
    },
    payments: [],
    collections: [],
  }) as unknown as BoothInvoiceDetail;

/** Booth 1 awaits payment; booth 2 holds paid invoice 258 (filtered out by
 * the default Awaiting payment filter); invoice 999 belongs to no listed booth. */
function setup(
  url: string,
  details: Record<number, BoothInvoiceDetail> = {
    11: detail(11, 'OPEN'),
    258: detail(258, 'PAID'),
  },
) {
  window.history.replaceState(null, '', url);
  const api: BoothInvoiceApi = {
    detail: vi.fn(async (id: number) => {
      const found = details[id];
      if (!found) throw new Error('forbidden');
      return found;
    }),
    prepare: vi.fn(),
    act: vi.fn(),
  } as unknown as BoothInvoiceApi;
  const boothAssignments = vi.fn(async () => [
    booth(1, 'A1', [listed(11, 'OPEN', 1000, 0)]),
    booth(2, 'B2', [listed(258, 'PAID', 1000, 1000)]),
  ]);
  const service = {
    vendorId: `deep-link-${Math.random()}`,
    boothAssignments,
    boothInvoices: api,
  } as unknown as VendorService;
  const view = render(<VendorBooths service={service} />);
  return { api, service, boothAssignments, user: userEvent.setup(), ...view };
}
const invoiceDialog = (id: number) =>
  screen.findByRole('dialog', { name: `Invoice ${id}` });

describe('vendor booth invoice deep links', () => {
  it('opens the linked invoice from an email link with occurrence and invoice', async () => {
    const f = setup('/vendor/booths?channel=150&occurrence=1&invoice=11');
    const dialog = await invoiceDialog(11);
    expect(
      await within(dialog).findByText('Six-foot folding table 11'),
    ).toBeInTheDocument();
    expect(f.api.detail).toHaveBeenCalledWith(11);
    expect(f.api.prepare).not.toHaveBeenCalled();
  });

  it('opens a paid invoice from an invoice-only link despite the default filter', async () => {
    const f = setup('/vendor/booths?invoice=258');
    const dialog = await invoiceDialog(258);
    expect(
      await within(dialog).findByText('Six-foot folding table 258'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Payment status')).toHaveValue('all');
    const details = screen.getByRole('region', { name: 'Booth details' });
    expect(
      within(details).getByRole('heading', { name: 'Booth B2' }),
    ).toBeInTheDocument();
    expect(f.api.detail).toHaveBeenCalledWith(258);
    expect(f.api.detail).not.toHaveBeenCalledWith(11);
  });

  it('shows the not-available message and no invoice data for an unknown or forbidden invoice', async () => {
    const f = setup('/vendor/booths?occurrence=1&invoice=999');
    expect(
      await screen.findByText(
        'This invoice could not be opened. Check your access and try again.',
      ),
    ).toBeInTheDocument();
    expect(f.api.detail).toHaveBeenCalledWith(999);
    expect(
      screen.queryByRole('dialog', { name: /Invoice/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Six-foot folding table/),
    ).not.toBeInTheDocument();
  });

  it('never probes a malformed invoice id', async () => {
    const f = setup('/vendor/booths?invoice=1%20OR%201');
    expect(
      await screen.findByText(
        'This invoice could not be opened. Check your access and try again.',
      ),
    ).toBeInTheDocument();
    expect(f.api.detail).not.toHaveBeenCalled();
  });

  it('opens a vendor invoice the server returns even when no listed booth holds it', async () => {
    setup('/vendor/booths?invoice=300', { 300: detail(300, 'OPEN') });
    const dialog = await invoiceDialog(300);
    expect(
      await within(dialog).findByText('Six-foot folding table 300'),
    ).toBeInTheDocument();
  });

  it('does not reopen the linked invoice after it is closed', async () => {
    const f = setup('/vendor/booths?occurrence=2&invoice=258');
    const dialog = await invoiceDialog(258);
    await within(dialog).findByText('Six-foot folding table 258');
    await f.user.click(within(dialog).getByRole('button', { name: /close/i }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Invoice 258' }),
      ).not.toBeInTheDocument(),
    );
    const calls = vi.mocked(f.api.detail).mock.calls.length;
    // A refresh and re-selecting the same booth must not reopen the link.
    f.rerender(<VendorBooths service={f.service} />);
    await f.user.click(screen.getByRole('row', { name: /B2/ }));
    await f.user.click(screen.getByRole('row', { name: /A1/ }));
    await f.user.click(screen.getByRole('row', { name: /B2/ }));
    expect(
      screen.queryByRole('dialog', { name: 'Invoice 258' }),
    ).not.toBeInTheDocument();
    expect(vi.mocked(f.api.detail).mock.calls.length).toBe(calls);
  });

  it('treats refunded invoices as settled with a refund label', async () => {
    window.history.replaceState(null, '', '/vendor/booths?invoice=253');
    const api = {
      detail: vi.fn(async () => ({
        ...detail(253, 'PAID', 'REFUNDED'),
        eligible: true,
      })),
      prepare: vi.fn(),
      act: vi.fn(),
    } as unknown as BoothInvoiceApi;
    render(
      <VendorBooths
        service={
          {
            vendorId: 'refunded-vendor',
            boothInvoices: api,
            boothAssignments: async () => [
              booth(3, 'C3', [
                listed(253, 'PAID', 1000, 0),
                listed(254, 'PAID', 1000, 400, 'PARTIALLY_REFUNDED'),
              ]),
            ],
          } as unknown as VendorService
        }
      />,
    );
    const dialog = await invoiceDialog(253);
    expect(await within(dialog).findByText('Refunded')).toBeInTheDocument();
    const balance = within(dialog).getByLabelText('Invoice balance');
    expect(within(balance).getByText('$0.00')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Pay Invoice' }),
    ).not.toBeInTheDocument();
    const invoices = screen.getByRole('list', { name: 'Booth invoices' });
    expect(
      within(invoices).getByText('Refunded · No payment due'),
    ).toBeInTheDocument();
    expect(
      within(invoices).getByText('Partially refunded · No payment due'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/in booth fees/)).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /C3/ })).toHaveTextContent('Paid');
  });
});

describe('invoice links through central sign-in', () => {
  const link = '/vendor/booths?channel=150&account=1&occurrence=2&invoice=258';

  it('keeps occurrence and invoice in the sanitized destination', () => {
    expect(safeAdminDestination(link)).toBe(
      '/vendor/booths?channel=150&occurrence=2&invoice=258',
    );
    expect(safeAdminDestination('/vendor/booths?invoice=258')).toBe(
      '/vendor/booths?invoice=258',
    );
  });

  async function roundTrip(echoReturnTo: boolean) {
    const real = await vi.importActual<
      typeof import('../apps/admin/src/account-login')
    >('../apps/admin/src/account-login');
    window.history.replaceState(null, '', link);
    signIn.mockClear();
    real.platformAccountLogin('http://auth.platform.localhost:4321');
    const entry = new URL(String(signIn.mock.calls[0]![0]));
    const destination = entry.searchParams.get('destination')!;
    expect(destination).toBe(
      '/vendor/booths?channel=150&occurrence=2&invoice=258',
    );
    // The account service returns to the Admin callback; its cookies are
    // scoped to that path.
    window.history.replaceState(
      null,
      '',
      '/auth/account?code=' +
        'a'.repeat(43) +
        (echoReturnTo ? '&returnTo=' + encodeURIComponent(destination) : ''),
    );
    handoff.mockResolvedValueOnce(undefined);
    await real.completePlatformAccountLogin('http://localhost:3000/admin-api');
    return new URL(window.location.href);
  }

  it('restores occurrence and invoice from the returned destination', async () => {
    const back = await roundTrip(true);
    expect(back.pathname).toBe('/vendor/booths');
    expect(back.searchParams.get('occurrence')).toBe('2');
    expect(back.searchParams.get('invoice')).toBe('258');
    expect(back.searchParams.get('channel')).toBe('150');
    expect(back.searchParams.has('account')).toBe(false);
  });

  it('restores occurrence and invoice from the stored destination', async () => {
    const back = await roundTrip(false);
    expect(back.pathname).toBe('/vendor/booths');
    expect(back.searchParams.get('occurrence')).toBe('2');
    expect(back.searchParams.get('invoice')).toBe('258');
    // The one-time `account=1` sign-in request is stripped on restore.
    expect(back.searchParams.has('account')).toBe(false);
  });
});
