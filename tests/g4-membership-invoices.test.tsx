import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  BoothInvoice,
  MarketOperationsApi,
  MarketOperationsData,
} from '@market/api';
import { describe, expect, it, vi } from 'vitest';
import {
  MembershipCollectionEligibility,
  MembershipInvoices,
} from '../apps/admin/src/market/phase14/MembershipInvoices';
import {
  MembershipBoothFees,
  MembershipPaymentStatusBadge,
  useMembershipPaymentStatus,
} from '../apps/admin/src/market/phase14/MembershipBoothFees';
import { StatusBadge, statusTone } from '../apps/admin/src/market/presentation';

const invoice = (patch: Partial<BoothInvoice>): BoothInvoice => ({
  id: 1,
  marketId: 2,
  revision: 1,
  assignmentId: null,
  scope: 'OCCURRENCE_UNITS',
  occurrenceId: 166,
  directoryId: 126,
  status: 'OPEN',
  totalMinor: 1000,
  paidMinor: 0,
  currency: 'USD',
  dueAt: null,
  recipientSnapshot: {
    businessName: 'Guadalupe Gardens',
  } as BoothInvoice['recipientSnapshot'],
  lines: [
    {
      description: 'Six-foot folding table',
      quantity: 1,
      unitMinor: 1000,
      lineMinor: 1000,
      currency: 'USD',
      sourceType: 'RENTAL',
    },
  ],
  ...patch,
});
const directory: MarketOperationsData = {
  marketId: 2,
  occurrences: [],
  providerState: 'NOT_CONFIGURED',
  fundsFlowPolicy: 'NOT_CONFIGURED',
  paymentArrangement: {
    arrangement: 'AUTOMATIC_PAYMENTS',
    version: 1,
    automaticAvailable: true,
  },
};
const billing: MarketOperationsData = {
  ...directory,
  occurrences: [
    {
      id: 166,
      startsAt: '2026-12-26T15:00:00Z',
      endsAt: '2026-12-26T19:00:00Z',
      venue: 'Main',
      status: 'SCHEDULED',
    },
    {
      id: 170,
      startsAt: '2027-01-09T15:00:00Z',
      endsAt: '2027-01-09T19:00:00Z',
      venue: 'Main',
      status: 'SCHEDULED',
    },
  ],
  invoices: [
    invoice({
      id: 253,
      status: 'PAID',
      billingStatus: 'REFUNDED',
      paidMinor: 0,
      collectionMethod: 'CHARGED',
    }),
    // Several invoices for one market date: a paid booth and a later draft.
    invoice({
      id: 258,
      occurrenceId: 170,
      status: 'PAID',
      billingStatus: 'PAID',
      paidMinor: 1000,
      collectionMethod: 'INVOICE',
    }),
    invoice({
      id: 259,
      occurrenceId: 170,
      status: 'DRAFT',
      billingStatus: 'DRAFT',
      collectionMethod: null,
    }),
    invoice({
      id: 260,
      occurrenceId: 170,
      status: 'PAID',
      billingStatus: 'COMPLIMENTARY',
      paidMinor: 1000,
    }),
    invoice({
      id: 261,
      occurrenceId: 166,
      status: 'PAID',
      billingStatus: 'PAID',
      paidMinor: 1000,
      collectionMethod: 'OFFLINE',
    }),
  ],
  payments: [
    {
      id: 88,
      invoiceId: 258,
      amountMinor: 1000,
      currency: 'USD',
      method: 'STRIPE',
      paidAt: '2026-12-08T20:53:20Z',
      collectionMethod: 'INVOICE',
    },
  ],
  invoiceCollections: [],
};

function api(read = vi.fn(async () => billing)) {
  return {
    command: vi.fn(),
    vendorAssignments: vi.fn(),
    read,
  } as unknown as MarketOperationsApi & { read: typeof read };
}

describe('Vendor membership Invoices', () => {
  it('reads the membership BILLING view and lists every invoice with its method and status', async () => {
    const service = api();
    render(
      <MembershipInvoices
        api={service}
        membership={{ id: '116', marketId: '2' }}
        directory={{ ...directory, paymentArrangement: undefined }}
        canManage
      />,
    );
    const table = await screen.findByRole('table', { name: 'Vendor invoices' });
    expect(service.read).toHaveBeenCalledWith('BILLING', undefined, {
      membershipId: 116,
    });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    const row = (id: number) =>
      within(table).getByRole('row', {
        name: new RegExp(`invoice ${id},`),
      });
    // Drafts are labelled as drafts, never as unavailable.
    expect(
      within(row(259)).getByText('Draft', {
        selector: '.market-application-name',
      }),
    ).toBeVisible();
    expect(table).not.toHaveTextContent('Unavailable');
    expect(within(row(258)).getByText('Invoice 258')).toBeVisible();
    expect(
      within(row(258)).getByText('Invoice', { selector: '.ui-badge, span' }),
    ).toBeVisible();
    expect(within(row(253)).getByText('Charged')).toBeVisible();
    expect(within(row(261)).getByText('Offline')).toBeVisible();
    // No recorded collection method: an empty value, not a guess.
    expect(within(row(259)).getByText('Not collected')).toBeInTheDocument();
    expect(within(row(260)).getByText('Not collected')).toBeInTheDocument();
    expect(within(row(253)).getByText('Refunded')).toBeVisible();
    expect(within(row(260)).getByText('Complimentary')).toBeVisible();
    // Three invoices for the 9 January market date.
    expect(
      rows.filter((r) => /Jan 9, 2027/.test(r.textContent ?? '')),
    ).toHaveLength(3);
  });

  it('filters by Refunded', async () => {
    const user = userEvent.setup();
    render(
      <MembershipInvoices
        api={api()}
        membership={{ id: '116', marketId: '2' }}
        canManage
      />,
    );
    await screen.findByRole('table', { name: 'Vendor invoices' });
    await user.selectOptions(
      screen.getByLabelText('Invoice status'),
      'REFUNDED',
    );
    const table = screen.getByRole('table', { name: 'Vendor invoices' });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(1);
    expect(table).toHaveTextContent('Invoice 253');
  });

  it('opens the shared invoice dialog for a row', async () => {
    const user = userEvent.setup();
    render(
      <MembershipInvoices
        api={api()}
        membership={{ id: '116', marketId: '2' }}
        canManage
      />,
    );
    const table = await screen.findByRole('table', { name: 'Vendor invoices' });
    await user.click(within(table).getByRole('row', { name: /invoice 258,/ }));
    expect(
      await screen.findByRole('dialog', {
        name: /Invoice 258 · Guadalupe Gardens/,
      }),
    ).toBeVisible();
  });

  it('keeps per-date saved-card collection out of the Invoices and Booth fees tabs', async () => {
    const read = vi.fn(
      async (_section: string, _id?: number, input?: object) =>
        input && 'mode' in input && input.mode === 'AUTOMATIC_COLLECTION'
          ? {
              ...directory,
              automaticCollection: [
                {
                  occurrenceId: 166,
                  startsAt: '2026-12-26T15:00:00Z',
                  timezone: 'America/Chicago',
                  reason: 'AUTOMATIC_INVOICE_PAID',
                  invoices: [
                    {
                      id: 238,
                      status: 'PAID' as const,
                      billingStatus: 'PAID' as const,
                      totalMinor: 4500,
                      paidMinor: 4500,
                      currency: 'USD',
                    },
                  ],
                },
              ],
            }
          : { ...billing, membershipPaymentStatus: 'AUTHORIZED' as const },
    );
    const service = api(read as never);
    // The eligibility panel itself still renders the per-date table.
    const panel = render(
      <MembershipCollectionEligibility api={service} membershipId={116} />,
    );
    const table = await screen.findByRole('table', {
      name: 'Automatic payment eligibility by market date',
    });
    expect(within(table).getByText(/#238/)).toBeVisible();
    panel.unmount();
    // The Invoices tab no longer shows the Automatic payment panel.
    const invoices = render(
      <MembershipInvoices
        api={service}
        membership={{ id: '116', marketId: '2' }}
        directory={directory}
        canManage
        canCollectCards
      />,
    );
    await screen.findByRole('table', { name: 'Vendor invoices' });
    expect(
      screen.queryByRole('table', {
        name: 'Automatic payment eligibility by market date',
      }),
    ).toBeNull();
    invoices.unmount();
    // Booth fees shows neither the eligibility table nor the payment setup status.
    const fees = render(
      <MembershipBoothFees
        api={service}
        directory={directory}
        membership={{ id: '116', marketId: '2', vendorId: '86' }}
        canManage
        canReadInvoices
        canCollectCards
      />,
    );
    await waitFor(() =>
      expect(read).toHaveBeenCalledWith('APPLICATIONS', undefined, {
        mode: 'MEMBERSHIP_FINANCIAL',
        membershipId: 116,
      }),
    );
    expect(read).not.toHaveBeenCalledWith('APPLICATIONS', undefined, {
      mode: 'MEMBERSHIP_PAYMENT_STATUS',
      membershipId: 116,
    });
    expect(
      screen.queryByRole('table', {
        name: 'Automatic payment eligibility by market date',
      }),
    ).toBeNull();
    expect(screen.queryByText('Payment method authorized')).toBeNull();
    fees.unmount();
  });

  it('reads the membership payment setup status for the Vendor card badge', async () => {
    const read = vi.fn(async () => ({
      ...directory,
      membershipPaymentStatus: 'AUTHORIZED' as const,
    }));
    const service = api(read as never);
    function Status() {
      const status = useMembershipPaymentStatus(
        service,
        { id: '116', marketId: '2' },
        true,
      );
      const value = status.data?.membershipPaymentStatus;
      return value ? <MembershipPaymentStatusBadge status={value} /> : null;
    }
    render(<Status />);
    expect(await screen.findByText('Payment method authorized')).toBeVisible();
    expect(read).toHaveBeenCalledWith('APPLICATIONS', undefined, {
      mode: 'MEMBERSHIP_PAYMENT_STATUS',
      membershipId: 116,
    });
  });
});

describe('Refunded invoice status', () => {
  it('labels refunded invoices separately from complimentary ones', () => {
    render(
      <>
        <StatusBadge>REFUNDED</StatusBadge>
        <StatusBadge>PARTIALLY_REFUNDED</StatusBadge>
        <StatusBadge>COMPLIMENTARY</StatusBadge>
      </>,
    );
    expect(screen.getByText('Refunded')).toBeVisible();
    expect(screen.getByText('Partially refunded')).toBeVisible();
    expect(screen.getByText('Complimentary')).toBeVisible();
    expect(statusTone('REFUNDED')).toBe('info');
    expect(statusTone('PARTIALLY_REFUNDED')).toBe('info');
    expect(statusTone('COMPLIMENTARY')).toBe('neutral');
  });
});
