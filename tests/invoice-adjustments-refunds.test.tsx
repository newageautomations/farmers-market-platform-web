import { describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AppError,
  type BoothInvoice,
  type MarketOperationsApi,
  type MarketOperationsData,
  type OperationsCommand,
} from '@market/api';
import { Invoice } from '../apps/admin/src/market/phase14/Billing';
import { InvoiceDialog } from '../apps/admin/src/market/phase14/InvoiceDialog';
import { MembershipBoothFees } from '../apps/admin/src/market/phase14/MembershipBoothFees';
import { MembershipCollectionEligibility } from '../apps/admin/src/market/phase14/MembershipInvoices';

const invoice = (): BoothInvoice => ({
  id: 17,
  marketId: 2,
  revision: 3,
  assignmentId: 4,
  occurrenceId: 5,
  directoryId: 6,
  status: 'OPEN',
  totalMinor: 10000,
  paidMinor: 4000,
  currency: 'USD',
  dueAt: null,
  recipientSnapshot: {
    businessName: 'Orchard',
  } as BoothInvoice['recipientSnapshot'],
  lines: [
    {
      description: 'Booth',
      quantity: 1,
      unitMinor: 8000,
      lineMinor: 8000,
      currency: 'USD',
    },
    {
      description: 'Table',
      quantity: 1,
      unitMinor: 2000,
      lineMinor: 2000,
      currency: 'USD',
    },
  ],
});
const payments = [
  {
    id: 8,
    invoiceId: 17,
    amountMinor: 4000,
    currency: 'USD',
    method: 'CASH',
    paidAt: '2026-11-10T15:00:00Z',
  },
];

it('keeps issuing an authorized draft available without offering another approval', async () => {
  const read = vi.fn(async () => ({
    marketId: 2,
    occurrences: [],
    additionalChargeContext: {
      enabled: true,
      canProposePermanent: true,
      timezone: 'America/Chicago',
      options: [],
    },
  }));
  render(
    <InvoiceDialog
      invoice={{
        ...invoice(),
        status: 'DRAFT',
        agreementId: 27,
        totalMinor: 4800,
        paidMinor: 0,
      }}
      collectionApi={{ read } as unknown as MarketOperationsApi}
      run={vi.fn()}
      canManage
      onClose={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(read).toHaveBeenCalledWith(
      'BILLING',
      5,
      expect.objectContaining({
        mode: 'ADDITIONAL_CHARGES',
        assignmentId: 4,
        invoiceApprovalOnly: true,
      }),
    ),
  );
  expect(screen.getByRole('button', { name: 'Issue invoice' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Request one-time approval' }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Request permanent change' }),
  ).toBeNull();
});
const collectionApi = (command: MarketOperationsApi['command']) => ({
  command,
  vendorAssignments: vi.fn(),
  read: vi.fn(async () => ({
    marketId: 2,
    occurrences: [],
    providerState: 'NOT_CONFIGURED' as const,
    fundsFlowPolicy: 'NOT_CONFIGURED' as const,
    automaticCollection: [
      {
        occurrenceId: 5,
        startsAt: '2026-12-12T15:00:00.000Z',
        timezone: 'America/Chicago',
        vendor: 'Orchard',
        invoiceId: 17,
        previewKey: 'frozen-preview',
        reason: null,
        lines: [
          { ...invoice().lines[0]!, sourceType: 'BOOTH' as const },
          { ...invoice().lines[1]!, sourceType: 'RENTAL' as const },
        ],
        paidMinor: 4000,
        maximumCardPaymentMinor: 11000,
        quote: {
          base: 6000,
          eligible: 6000,
          platform: 300,
          recovery: 220,
          fee: 520,
          feeTax: 0,
          gross: 6520,
          currency: 'USD',
          policy: 'test',
        },
      },
    ],
  })),
});

describe('Automatic card collection', () => {
  it('distinguishes same-day occurrences and shows why each collection is blocked', async () => {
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
    const api: MarketOperationsApi = {
      command: vi.fn(),
      vendorAssignments: vi.fn(),
      read: vi.fn(async () => ({
        ...directory,
        membershipPaymentStatus: 'AUTHORIZED' as const,
        automaticCollection: [
          {
            occurrenceId: 167,
            startsAt: '2026-12-26T15:00:00Z',
            timezone: 'America/Chicago',
            reason: 'BOOTH_ASSIGNMENT_REQUIRED',
          },
          {
            occurrenceId: 171,
            startsAt: '2026-12-26T15:00:00Z',
            timezone: 'America/Chicago',
            reason: 'OBLIGATION_OUTSIDE_AUTHORIZATION',
          },
        ],
      })),
    };
    render(
      <>
        <MembershipBoothFees
          api={api}
          directory={directory}
          membership={{ id: '123', marketId: '2', vendorId: '94' }}
          canManage
          canReadInvoices
          canCollectCards
        />
        <MembershipCollectionEligibility api={api} membershipId={123} />
      </>,
    );
    expect(await screen.findByText('Payment method authorized')).toBeVisible();
    const unassigned = await screen.findByRole('row', {
      name: /Occurrence #167/,
    });
    const aboveLimit = screen.getByRole('row', { name: /Occurrence #171/ });
    expect(
      within(unassigned).getByText('Booth assignment required.'),
    ).toBeVisible();
    expect(
      within(aboveLimit).getByText(/outside the vendor’s accepted terms/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Collect payment' }),
    ).not.toBeInTheDocument();
  });

  it('reviews the remaining principal and submits only the server preview key after confirmation', async () => {
    const user = userEvent.setup();
    const command = vi.fn(async () => ({
      invoiceId: 17,
      state: 'PROCESSING',
      reason: null,
    }));
    const api = collectionApi(command);
    const onCollection = vi.fn();
    const onClose = vi.fn();
    render(
      <InvoiceDialog
        invoice={invoice()}
        collectionApi={api}
        onCollection={onCollection}
        onClose={onClose}
        run={vi.fn()}
        canManage
      />,
    );
    await user.click(
      await screen.findByRole('button', { name: 'Collect payment' }),
    );
    expect(screen.getByText('Total charged to the card')).toBeVisible();
    expect(screen.getByText('$65.20')).toBeVisible();
    expect(command).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Collect payment' }));
    // Phase G.4: the result is shown in the dialog; the caller refreshes once it closes.
    expect(
      await screen.findByRole('heading', { name: 'Payment still processing' }),
    ).toBeVisible();
    expect(screen.queryByText(/declined/i)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onCollection).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(command).toHaveBeenCalledExactlyOnceWith({
      action: 'COLLECT_BOOTH_PAYMENT',
      data: {
        invoiceId: 17,
        occurrenceId: 5,
        confirm: true,
        previewKey: 'frozen-preview',
      },
    });
    expect(onCollection).toHaveBeenCalledWith({
      invoiceId: 17,
      state: 'PROCESSING',
      reason: null,
    });
  });

  it('keeps a stale confirmation open and requires another review', async () => {
    const user = userEvent.setup();
    const command = vi.fn(async () => {
      throw new AppError('conflict', 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED');
    });
    const api = collectionApi(command);
    const onClose = vi.fn();
    render(
      <InvoiceDialog
        invoice={invoice()}
        collectionApi={api}
        onClose={onClose}
        run={vi.fn()}
        canManage
      />,
    );
    await user.click(
      await screen.findByRole('button', { name: 'Collect payment' }),
    );
    await user.click(screen.getByRole('button', { name: 'Collect payment' }));
    expect(
      await screen.findByText(/Nothing was charged.*Review again/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Collect payment' }),
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Review again' }));
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
  });
});
describe('Invoice amendments and refunds', () => {
  it('reviews a reduction after partial payment and requires explicit confirmation', async () => {
    const user = userEvent.setup(),
      run = vi.fn(async () => ({ id: 1 }));
    render(
      <Invoice invoice={invoice()} payments={payments} run={run} canManage />,
    );
    await user.click(screen.getByRole('button', { name: 'Open invoice' }));
    await user.click(screen.getByRole('button', { name: 'Adjust' }));
    await user.selectOptions(screen.getByLabelText('Change'), 'decrease');
    await user.clear(screen.getByLabelText('Adjustment amount'));
    await user.type(screen.getByLabelText('Adjustment amount'), '20');
    await user.type(
      screen.getByLabelText('Reason and charge description'),
      'Remove table rental',
    );
    expect(
      screen.getByRole('button', { name: 'Confirm adjustment' }),
    ).toBeDisabled();
    await user.click(screen.getByLabelText('I authorize this invoice change'));
    await user.click(
      screen.getByRole('button', { name: 'Confirm adjustment' }),
    );
    expect(await screen.findByText('Invoice adjusted')).toBeInTheDocument();
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADJUST_INVOICE',
        expectedRevision: 3,
        data: expect.objectContaining({
          amountMinor: -2000,
          reason: 'Remove table rental',
        }),
      }),
    );
  });
  it('previews offline refunds without claiming funds were returned and requires attestation', async () => {
    const user = userEvent.setup(),
      run = vi.fn(async (c: OperationsCommand) =>
        c.action === 'PREVIEW_INVOICE_REFUND'
          ? {
              shares: {
                principal: 4000,
                platform: 0,
                recovery: 0,
                feeTax: 0,
                gross: 4000,
              },
            }
          : { id: 1 },
      );
    render(
      <Invoice invoice={invoice()} payments={payments} run={run} canManage />,
    );
    await user.click(screen.getByRole('button', { name: 'Open invoice' }));
    await user.click(screen.getByRole('button', { name: 'Refund payment' }));
    await user.selectOptions(screen.getByLabelText('Original payment'), '8');
    await user.clear(screen.getByLabelText('Amount to refund'));
    await user.type(screen.getByLabelText('Amount to refund'), '40');
    await user.type(screen.getByLabelText('Reason'), 'Returned in cash');
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Confirm $40.00 refund' }),
      ).toBeDisabled(),
    );
    expect(run).toHaveBeenCalledTimes(1);
    await user.click(
      screen.getByLabelText(
        'I confirm the money was returned using the original payment method',
      ),
    );
    await user.click(
      screen.getByRole('button', { name: 'Confirm $40.00 refund' }),
    );
    expect(await screen.findByText('Refund recorded')).toBeInTheDocument();
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'REFUND_PAYMENT',
        data: expect.objectContaining({
          paymentId: 8,
          amountMinor: 4000,
          fundsReturned: true,
          method: 'CASH',
          confirmed: true,
        }),
      }),
    );
  });
  it('keeps vendor views read-only and shows pending history honestly', () => {
    const i = invoice();
    i.refunds = [
      {
        id: 1,
        paymentId: 8,
        amountMinor: 1000,
        method: 'STRIPE',
        reason: 'Correction',
        state: 'CUSTOMER_RETURNED',
        reviewCode: 'INVOICE_REFUND_RECONCILIATION_REQUIRED',
        createdAt: '2026-11-10T15:00:00Z',
        returnedAt: '2026-11-10T15:00:00Z',
        shares: {
          principal: 1000,
          platform: 50,
          recovery: 35,
          feeTax: 0,
          gross: 1085,
        },
      },
    ];
    render(
      <Invoice
        invoice={i}
        payments={payments}
        run={vi.fn()}
        canManage={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open invoice' }));
    expect(
      screen.queryByRole('button', { name: 'Refund payment' }),
    ).not.toBeInTheDocument();
    const history = screen.getByRole('list', {
      name: 'Invoice history, newest first',
      hidden: true,
    });
    expect(history).toHaveTextContent('requires reconciliation');
    expect(history).toHaveTextContent('pending verification');
  });
  it('blocks conflicting actions during unresolved refund operations', () => {
    const i = invoice();
    i.refunds = [
      {
        id: 1,
        paymentId: 8,
        amountMinor: 1000,
        method: 'CASH',
        reason: 'Pending',
        state: 'PENDING',
        reviewCode: null,
        createdAt: '2026-11-10T15:00:00Z',
        returnedAt: '2026-11-10T15:00:00Z',
        shares: {
          principal: 1000,
          platform: 0,
          recovery: 0,
          feeTax: 0,
          gross: 1000,
        },
      },
    ];
    render(<Invoice invoice={i} payments={payments} run={vi.fn()} canManage />);
    fireEvent.click(screen.getByRole('button', { name: 'Open invoice' }));
    expect(
      screen.getByText(/Changes and new payments are unavailable/),
    ).toBeInTheDocument();
    for (const name of ['Adjust', 'Refund payment', 'Record payment'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});
