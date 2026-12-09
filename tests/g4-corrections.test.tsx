import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type BoothInvoice,
  type MarketOperationsApi,
  type MarketOperationsData,
  type OperationsCommand,
  type SpaceAssignment,
} from '@market/api';
import { describe, expect, it, vi } from 'vitest';
import { backendError } from '../packages/api/src/errors';
import { Invoice } from '../apps/admin/src/market/phase14/Billing';
import { InvoiceDialog } from '../apps/admin/src/market/phase14/InvoiceDialog';
import { MembershipCollectionEligibility } from '../apps/admin/src/market/phase14/MembershipInvoices';
import { AssignmentCard } from '../apps/admin/src/market/phase14/Assignments';
import {
  assignmentBalance,
  boothStatus,
} from '../apps/admin/src/market/phase14/booth-status';
import { boothData } from './fixtures/phase15b-data';

const invoice = (patch: Partial<BoothInvoice> = {}): BoothInvoice => ({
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
      unitMinor: 10000,
      lineMinor: 10000,
      currency: 'USD',
    },
  ],
  ...patch,
});
const payment = (invoiceId: number, amountMinor: number) => ({
  id: 8,
  invoiceId,
  amountMinor,
  currency: 'USD',
  method: 'CASH',
  paidAt: '2026-11-10T15:00:00Z',
});
const quote = {
  base: 6000,
  eligible: 6000,
  platform: 300,
  recovery: 220,
  fee: 520,
  feeTax: 0,
  gross: 6520,
  currency: 'USD',
  policy: 'test',
};
const base: MarketOperationsData = {
  marketId: 2,
  occurrences: [],
  providerState: 'NOT_CONFIGURED',
  fundsFlowPolicy: 'NOT_CONFIGURED',
};

describe('One invoice dialog everywhere', () => {
  it('the compact assignment entry point offers Collect payment and Refund with the list data', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => ({
      ...base,
      automaticCollection: [
        {
          occurrenceId: 5,
          startsAt: '2026-12-12T15:00:00.000Z',
          timezone: 'America/Chicago',
          invoiceId: 17,
          previewKey: 'frozen-preview',
          reason: null,
          paidMinor: 4000,
          quote,
        },
      ],
    }));
    const refresh = vi.fn();
    render(
      <Invoice
        invoice={invoice()}
        run={vi.fn()}
        canManage
        payments={[payment(17, 4000), { ...payment(99, 500), id: 9 }]}
        collections={[]}
        collectionApi={{ read } as unknown as MarketOperationsApi}
        refresh={refresh}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Open invoice' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(
      await dialog.findByRole('button', { name: 'Collect payment' }),
    ).toBeVisible();
    expect(
      dialog.getByRole('button', { name: 'Refund payment' }),
    ).toBeVisible();
    expect(read).toHaveBeenCalledWith('BILLING', undefined, {
      mode: 'AUTOMATIC_COLLECTION',
      membershipId: undefined,
      occurrenceId: undefined,
      invoiceId: 17,
    });
  });

  it('shows an overcharged invoice with its amount and Refund payment as the primary action', () => {
    render(
      <InvoiceDialog
        invoice={invoice({
          status: 'PAID',
          billingStatus: 'OVERCHARGED',
          paidMinor: 10000,
          overchargedMinor: 1000,
        })}
        payments={[payment(17, 10000)]}
        run={vi.fn()}
        canManage
        onClose={vi.fn()}
      />,
    );
    const row = screen.getByText('Overcharged', { selector: 'dt' });
    expect(row.nextElementSibling).toHaveTextContent('$10.00');
    expect(
      screen.getAllByText('Overcharged').some((n) => n.tagName === 'SPAN'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Refund removed items' }).className,
    ).not.toMatch(/secondary/);
    expect(
      screen.getByRole('button', { name: 'Refund payment' }).className,
    ).toMatch(/secondary/);
    expect(screen.getByRole('button', { name: 'Adjust' })).toBeVisible();
  });

  it('refunds removed items with a prefilled, capped amount and resolveOvercharge', async () => {
    const user = userEvent.setup();
    const run = vi.fn(async (c: OperationsCommand) =>
      c.action === 'PREVIEW_INVOICE_REFUND'
        ? {
            shares: {
              principal: 1000,
              platform: 0,
              recovery: 0,
              feeTax: 0,
              gross: 1000,
            },
          }
        : { id: 1 },
    );
    render(
      <InvoiceDialog
        invoice={invoice({
          status: 'PAID',
          billingStatus: 'OVERCHARGED',
          paidMinor: 10000,
          overchargedMinor: 1000,
        })}
        payments={[payment(17, 10000)]}
        run={run}
        canManage
        onClose={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole('button', { name: 'Refund removed items' }),
    );
    expect(
      screen.getByText(
        'Refunds $10.00 for items removed after payment and lowers this invoice by the same amount. The invoice stays paid.',
      ),
    ).toBeVisible();
    const amount = screen.getByLabelText('Amount to refund');
    // min(overcharged $10.00, payment refundable $100.00)
    expect(amount).toHaveValue('10.00');
    await user.type(screen.getByLabelText('Reason'), 'Table removed');
    await user.clear(amount);
    await user.type(amount, '20');
    expect(
      screen.getByText(
        /Refund up to \$10\.00, the amount paid for items since removed/,
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Review refund' }),
    ).toBeDisabled();
    await user.clear(amount);
    await user.type(amount, '10');
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PREVIEW_INVOICE_REFUND',
        data: expect.not.objectContaining({ resolveOvercharge: true }),
      }),
    );
    await user.click(
      await screen.findByLabelText(
        'I confirm the money was returned using the original payment method',
      ),
    );
    await user.click(
      screen.getByRole('button', { name: 'Confirm $10.00 refund' }),
    );
    await waitFor(() =>
      expect(run).toHaveBeenLastCalledWith(
        expect.objectContaining({
          action: 'REFUND_PAYMENT',
          id: 17,
          data: expect.objectContaining({
            paymentId: 8,
            amountMinor: 1000,
            resolveOvercharge: true,
          }),
        }),
      ),
    );
  });

  it('keeps an ordinary refund from an overcharged invoice without resolveOvercharge', async () => {
    const user = userEvent.setup();
    const run = vi.fn(async (c: OperationsCommand) =>
      c.action === 'PREVIEW_INVOICE_REFUND'
        ? {
            shares: {
              principal: 10000,
              platform: 0,
              recovery: 0,
              feeTax: 0,
              gross: 10000,
            },
          }
        : { id: 1 },
    );
    render(
      <InvoiceDialog
        invoice={invoice({
          status: 'PAID',
          billingStatus: 'OVERCHARGED',
          paidMinor: 10000,
          overchargedMinor: 1000,
        })}
        payments={[payment(17, 10000)]}
        run={run}
        canManage
        onClose={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Refund payment' }));
    expect(screen.getByLabelText('Amount to refund')).toHaveValue('100.00');
    expect(screen.queryByText(/lowers this invoice/)).toBeNull();
    await user.type(screen.getByLabelText('Reason'), 'Full refund');
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    await user.click(
      await screen.findByLabelText(
        'I confirm the money was returned using the original payment method',
      ),
    );
    await user.click(
      screen.getByRole('button', { name: 'Confirm $100.00 refund' }),
    );
    await waitFor(() =>
      expect(run).toHaveBeenLastCalledWith(
        expect.objectContaining({
          action: 'REFUND_PAYMENT',
          data: expect.not.objectContaining({ resolveOvercharge: true }),
        }),
      ),
    );
  });

  it('keeps Refund payment secondary on an ordinary paid invoice', () => {
    render(
      <InvoiceDialog
        invoice={invoice({ status: 'PAID', paidMinor: 10000 })}
        payments={[payment(17, 10000)]}
        run={vi.fn()}
        canManage
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Refund payment' }).className,
    ).toMatch(/secondary/);
    expect(screen.queryByText('Overcharged')).toBeNull();
  });
});

describe('Status presentation', () => {
  it('shows the paid invoice number in the membership Invoices eligibility table', async () => {
    const directory: MarketOperationsData = {
      ...base,
      paymentArrangement: {
        arrangement: 'AUTOMATIC_PAYMENTS',
        version: 1,
        automaticAvailable: true,
      },
    };
    const api = {
      command: vi.fn(),
      vendorAssignments: vi.fn(),
      read: vi.fn(async () => ({
        ...directory,
        membershipPaymentStatus: 'AUTHORIZED' as const,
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
      })),
    } as unknown as MarketOperationsApi;
    render(<MembershipCollectionEligibility api={api} membershipId={123} />);
    const table = await screen.findByRole('table', {
      name: 'Automatic payment eligibility by market date',
    });
    const row = within(table).getAllByRole('row')[1]!;
    const cell = within(row).getAllByRole('cell')[2]!;
    expect(within(cell).getByText(/#238/)).toBeVisible();
    expect(within(cell).getByText('Paid')).toBeVisible();
    expect(cell).not.toHaveTextContent('Unavailable');
  });

  it('keeps a booth unpaid while a draft rental for it is outstanding', () => {
    const assignment = boothData.assignments![0]!;
    const paid = boothData.invoices![0]!;
    const draft: BoothInvoice = {
      ...paid,
      id: 2,
      assignmentId: null,
      scope: 'OCCURRENCE_UNITS',
      status: 'DRAFT',
      billingStatus: 'DRAFT',
      paidMinor: 0,
      totalMinor: 1000,
      lines: [
        {
          description: 'Table',
          quantity: 1,
          unitMinor: 1000,
          lineMinor: 1000,
          currency: 'USD',
          assignmentId: assignment.id,
        },
      ],
    };
    expect(boothStatus(assignment, [paid])).toBe('paid');
    expect(boothStatus(assignment, [paid, draft])).toBe('assigned');
    expect(assignmentBalance(assignment, [paid, draft])).toMatchObject({
      paid: true,
      dueMinor: 1000,
    });
    // A draft line for another booth does not count against this one.
    const other = {
      ...draft,
      lines: [{ ...draft.lines[0]!, assignmentId: 99 }],
    };
    expect(boothStatus(assignment, [paid, other])).toBe('paid');
  });

  it('summarizes the paid invoice with the amount still due on the assignment card', () => {
    const data = structuredClone(boothData);
    data.invoices = [
      ...data.invoices!,
      {
        ...data.invoices![0]!,
        id: 2,
        status: 'OPEN',
        billingStatus: 'OPEN',
        paidMinor: 0,
        totalMinor: 1000,
      },
    ];
    render(
      <AssignmentCard
        data={data}
        approval={data.approvals![0]!}
        assignments={data.assignments!}
        run={vi.fn()}
        canAssign={false}
        canDay={false}
        canBill
      />,
    );
    expect(
      screen.getByText(/Invoice 1: paid · \$10\.00 due · 2 invoices/),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Open invoice' }),
    ).toHaveLength(2);
  });
});

describe('Assignment workflow', () => {
  const occupied = (): MarketOperationsData => {
    const data = structuredClone(boothData);
    data.approvals = [
      ...data.approvals!,
      { ...data.approvals![0]!, id: 2, directoryId: 2 },
    ];
    data.assignments = [
      ...data.assignments!,
      {
        ...data.assignments![0]!,
        id: 7,
        revision: 4,
        spaceId: 3,
        directoryId: 2,
        approvalId: 2,
        spaceSnapshot: { ...data.assignments![0]!.spaceSnapshot, label: 'A3' },
        businessSnapshot: {
          businessName: 'River Bakery',
          description: '',
          category: '',
        },
      },
    ];
    return data;
  };
  function card(
    data: MarketOperationsData,
    assignments: SpaceAssignment[],
    initialSpaceId?: number,
  ) {
    const run = vi.fn(async (_c: OperationsCommand) => ({}) as unknown);
    render(
      <AssignmentCard
        data={data}
        approval={data.approvals![0]!}
        assignments={assignments}
        run={run}
        canAssign
        canDay={false}
        canBill
        initialSpaceId={initialSpaceId}
      />,
    );
    return run;
  }

  it('asks to replace the occupant of an occupied booth and sends releaseOccupant', async () => {
    const user = userEvent.setup();
    const data = occupied();
    const run = card(
      data,
      data.assignments!.filter((a) => a.directoryId === 1),
      3,
    );
    expect(
      screen.getByText(/Booth A3 is assigned to River Bakery/),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Save booth and rental changes' }),
    );
    await user.click(
      within(
        screen.getByRole('dialog', { name: 'Vendor already has a booth' }),
      ).getByRole('button', { name: 'Move to this booth' }),
    );
    const replace = within(
      await screen.findByRole('dialog', {
        name: 'Booth A3 is already assigned',
      }),
    );
    expect(replace.getByText(/stay in the market/)).toBeVisible();
    expect(run).not.toHaveBeenCalled();
    await user.click(
      replace.getByRole('button', { name: 'Replace River Bakery' }),
    );
    expect(run).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        action: 'ASSIGN',
        id: 1,
        data: expect.objectContaining({
          spaceId: 3,
          releaseOccupant: { assignmentId: 7, expectedRevision: 4 },
        }),
      }),
    );
  });

  it('lets the manager choose another booth instead of replacing', async () => {
    const user = userEvent.setup();
    const data = occupied();
    const run = card(
      data,
      data.assignments!.filter((a) => a.directoryId === 1),
      3,
    );
    await user.click(
      screen.getByRole('button', { name: 'Save booth and rental changes' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Move to this booth' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Choose another booth' }),
    );
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Booth assignment')).toHaveValue('2');
  });

  it('unassigns a booth with UNASSIGN_BOOTH after a confirmation that keeps attendance', async () => {
    const user = userEvent.setup();
    const data = structuredClone(boothData);
    const run = card(data, data.assignments!);
    await user.click(screen.getByRole('button', { name: 'Unassign booth A2' }));
    const dialog = within(
      screen.getByRole('dialog', { name: 'Unassign booth A2' }),
    );
    expect(
      dialog.getByText(/does not cancel the vendor's attendance/),
    ).toBeVisible();
    await user.click(dialog.getByLabelText('Void affected draft invoices'));
    await user.click(dialog.getByRole('button', { name: 'Unassign booth' }));
    expect(run).toHaveBeenCalledExactlyOnceWith({
      action: 'UNASSIGN_BOOTH',
      data: { assignmentId: 1, expectedRevision: 1, voidDraftInvoices: true },
    });
  });

  it('asks which booth to move when the vendor holds several', async () => {
    const user = userEvent.setup();
    const data = structuredClone(boothData);
    const second = {
      ...data.assignments![0]!,
      id: 5,
      revision: 2,
      spaceId: 1,
      spaceSnapshot: { ...data.assignments![0]!.spaceSnapshot, label: 'A1' },
    };
    data.assignments = [...data.assignments!, second];
    data.allocations = [];
    const run = card(data, data.assignments, 3);
    await user.click(
      screen.getByRole('button', { name: 'Save booth and rental changes' }),
    );
    const dialog = within(
      screen.getByRole('dialog', { name: 'Vendor already has a booth' }),
    );
    const move = dialog.getByRole('button', { name: 'Move to this booth' });
    expect(move).toBeDisabled();
    await user.selectOptions(dialog.getByLabelText('Booth to move'), '5');
    expect(move).toBeEnabled();
    await user.click(move);
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ASSIGN',
          id: 5,
          expectedRevision: 2,
          data: expect.objectContaining({ spaceId: 3 }),
        }),
      ),
    );
  });
});

it('keeps the booth-type codes and explains them for assignments', () => {
  const typeRequired = backendError('FINANCIAL_BOOTH_TYPE_REQUIRED');
  expect(typeRequired.code).toBe('FINANCIAL_BOOTH_TYPE_REQUIRED');
  expect(typeRequired.message).toMatch(/no booth type/);
  expect(backendError('BOOTH_CATEGORY_REQUIRED').code).toBe(
    'BOOTH_CATEGORY_REQUIRED',
  );
  expect(backendError('BOOTH_ALREADY_ASSIGNED').message).toMatch(
    /replace them or choose another booth/,
  );
});

it('explains the removed-items refund errors', () => {
  const notOvercharged = backendError('INVOICE_NOT_OVERCHARGED');
  expect(notOvercharged.code).toBe('INVOICE_NOT_OVERCHARGED');
  expect(notOvercharged.kind).toBe('conflict');
  expect(notOvercharged.message).toMatch(
    /no longer has a paid amount for removed items/,
  );
  const tooLarge = backendError('OVERCHARGE_REFUND_TOO_LARGE');
  expect(tooLarge.code).toBe('OVERCHARGE_REFUND_TOO_LARGE');
  expect(tooLarge.message).toMatch(
    /larger than the amount paid for removed items/,
  );
});
