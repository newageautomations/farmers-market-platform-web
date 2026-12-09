import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AppError,
  createMarketOperationsApi,
  type BoothInvoice,
  type MarketOperationsApi,
  type PerUnitCollectionPreview,
} from '@market/api';
import { expect, it, vi } from 'vitest';
import {
  AutomaticCollectionReview,
  collectionError,
} from '../apps/admin/src/market/phase14/AutomaticCollection';
import { InvoiceDialog } from '../apps/admin/src/market/phase14/InvoiceDialog';

const quote = {
  base: 5000,
  eligible: 5000,
  platform: 200,
  recovery: 157,
  fee: 357,
  feeTax: 0,
  gross: 5357,
  currency: 'USD',
  policy: 'test',
};
const line = (
  description: string,
  lineMinor: number,
  sourceType: 'BOOTH' | 'RENTAL' = 'BOOTH',
) => ({
  description,
  quantity: 1,
  unitMinor: lineMinor,
  lineMinor,
  currency: 'USD',
  sourceType,
});
const mixed: PerUnitCollectionPreview = {
  occurrenceId: 102,
  startsAt: '2026-12-12T15:00:00Z',
  timezone: 'America/Chicago',
  invoiceId: 41,
  invoiceStatus: 'DRAFT',
  reason: null,
  vendor: 'Manna Roots',
  perUnit: true,
  currency: 'USD',
  coveredLines: [line('Booth A1', 5000)],
  uncoveredLines: [line('Corner booth B2', 6500)],
  coveredMinor: 5000,
  awaitingApprovalMinor: 6500,
  requiresChoice: true,
  previewKey: 'collect-covered',
  waitPreviewKey: 'wait',
  paidMinor: 0,
  quote,
};

function review(preview: PerUnitCollectionPreview) {
  const command = vi.fn<MarketOperationsApi['command']>();
  const onResult = vi.fn();
  render(
    <AutomaticCollectionReview
      api={{ command } as unknown as MarketOperationsApi}
      target={{ membershipId: 12 }}
      preview={preview}
      onBack={vi.fn()}
      onResult={onResult}
      onBusy={vi.fn()}
    />,
  );
  return { command, onResult };
}

it('shows covered and uncovered items and collects only the covered part', async () => {
  const user = userEvent.setup();
  const { command, onResult } = review(mixed);
  const covered = screen.getByLabelText('Covered items');
  expect(within(covered).getByText('Booth A1')).toBeInTheDocument();
  const awaiting = screen.getByLabelText('Items awaiting approval');
  expect(within(awaiting).getByText('Corner booth B2')).toBeInTheDocument();
  expect(screen.getByText('$53.57')).toBeInTheDocument();
  expect(screen.queryByText(/authorized limit/)).toBeNull();
  command.mockResolvedValue({
    invoiceId: 77,
    state: 'REQUESTED',
    reason: null,
  });
  await user.click(screen.getByRole('button', { name: 'Collect $50.00 now' }));
  expect(command).toHaveBeenCalledWith({
    action: 'COLLECT_BOOTH_PAYMENT',
    data: {
      membershipId: 12,
      occurrenceId: 102,
      invoiceId: 41,
      choice: 'COLLECT_COVERED_NOW',
      previewKey: 'collect-covered',
      confirm: true,
    },
  });
  expect(onResult).toHaveBeenCalledWith({
    invoiceId: 77,
    state: 'REQUESTED',
    reason: null,
  });
});

it('waits for approval with the wait preview key and charges nothing', async () => {
  const user = userEvent.setup();
  const { command, onResult } = review(mixed);
  command.mockResolvedValue({
    invoiceId: null,
    state: 'WAITING_FOR_APPROVAL',
    reason: null,
  });
  await user.click(screen.getByRole('button', { name: 'Wait for approval' }));
  expect(command).toHaveBeenCalledWith({
    action: 'COLLECT_BOOTH_PAYMENT',
    data: {
      membershipId: 12,
      occurrenceId: 102,
      invoiceId: 41,
      choice: 'WAIT',
      previewKey: 'wait',
      confirm: true,
    },
  });
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Nothing was charged.',
  );
  expect(onResult).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Collect $50.00 now' }),
  ).toBeDisabled();
});

it('collects an all-covered per-unit invoice without a choice', async () => {
  const user = userEvent.setup();
  const { command } = review({
    ...mixed,
    uncoveredLines: [],
    awaitingApprovalMinor: 0,
    requiresChoice: false,
    waitPreviewKey: undefined,
  });
  expect(
    screen.queryByRole('button', { name: 'Wait for approval' }),
  ).toBeNull();
  command.mockResolvedValue({
    invoiceId: 41,
    state: 'REQUESTED',
    reason: null,
  });
  await user.click(screen.getByRole('button', { name: 'Collect payment' }));
  expect(command.mock.calls[0]![0].data).not.toHaveProperty('choice');
});

it('explains a reconciliation block with the server reason', () => {
  review({
    ...mixed,
    previewKey: undefined,
    quote: undefined,
    reason: 'INVOICE_RECONCILIATION_REQUIRED',
    reasonMessage: 'An earlier invoice billed booths that no longer match.',
  });
  expect(
    screen.getByText('An earlier invoice billed booths that no longer match.'),
  ).toBeInTheDocument();
});

const invoice = {
  id: 41,
  revision: 1,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  assignmentId: null,
  scope: 'OCCURRENCE_UNITS',
  vendorId: 7,
  occurrenceId: 102,
  directoryId: 9,
  status: 'PAID',
  lines: [
    { ...line('Booth A1', 5000), unitIds: [301], assignmentId: 55 },
    { ...line('Booth A2', 5000), unitIds: [302], assignmentId: 56 },
  ],
  currency: 'USD',
  totalMinor: 10000,
  paidMinor: 10000,
  dueAt: null,
  recipientSnapshot: {
    businessName: 'Manna Roots',
  } as BoothInvoice['recipientSnapshot'],
} as unknown as BoothInvoice;

it('shows paid for items since removed and the reconciliation reason on the invoice', () => {
  render(
    <InvoiceDialog
      invoice={invoice}
      payments={[
        {
          id: 5,
          invoiceId: 41,
          amountMinor: 10000,
          currency: 'USD',
          method: 'CARD',
          paidAt: '2026-12-02T00:00:00Z',
        },
      ]}
      run={vi.fn()}
      canManage
      removedAfterBilling={[
        {
          unitId: 302,
          occurrenceId: 102,
          directoryId: 9,
          vendorId: 7,
          assignmentId: 56,
          kind: 'BOOTH',
          description: 'Booth A2',
          amountMinor: 5000,
          currency: 'USD',
          releasedAt: '2026-12-05T00:00:00Z',
          reason: null,
        },
        {
          unitId: 999,
          occurrenceId: 102,
          directoryId: 9,
          vendorId: 7,
          assignmentId: 57,
          kind: 'BOOTH',
          description: 'Booth on another invoice',
          amountMinor: 2500,
          currency: 'USD',
          releasedAt: '2026-12-05T00:00:00Z',
          reason: null,
        },
      ]}
      reconciliationReviews={[
        {
          occurrenceId: 102,
          directoryId: 9,
          reason: 'LINES_MISMATCH',
          reasonMessage:
            'An earlier invoice billed booths that no longer match.',
        },
      ]}
      onClose={vi.fn()}
    />,
  );
  const totals = screen.getByLabelText('Invoice totals');
  expect(
    within(totals).getByText('Paid for items since removed').nextElementSibling,
  ).toHaveTextContent('$50.00');
  expect(
    screen.getByText(/Booth A2 was removed after this invoice was billed/),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Booth on another invoice/)).toBeNull();
  expect(
    screen.getByText('An earlier invoice billed booths that no longer match.'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Refund payment' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Adjust' })).toBeInTheDocument();
});

const graphqlError = (extensions: Record<string, unknown>) =>
  createMarketOperationsApi({
    endpoint: 'http://localhost/admin-api',
    fetch: vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          errors: [{ message: String(extensions.code), extensions }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ),
  });

it('carries G.4 error codes and the reconciliation reason to the UI', async () => {
  const blocked = await graphqlError({
    code: 'INVOICE_RECONCILIATION_REQUIRED',
    reasonMessage: 'An earlier invoice billed booths that no longer match.',
  })
    .command({ action: 'COLLECT_BOOTH_PAYMENT', data: {} })
    .catch((error: unknown) => error);
  expect(blocked).toBeInstanceOf(AppError);
  expect((blocked as AppError).code).toBe('INVOICE_RECONCILIATION_REQUIRED');
  expect(collectionError(blocked as AppError)).toBe(
    'An earlier invoice billed booths that no longer match.',
  );
  const choice = await graphqlError({
    code: 'AUTOMATIC_COLLECTION_CHOICE_REQUIRED',
    reasonMessage: 'ignored for other codes',
  })
    .command({ action: 'COLLECT_BOOTH_PAYMENT', data: {} })
    .catch((error: unknown) => error);
  expect((choice as AppError).code).toBe(
    'AUTOMATIC_COLLECTION_CHOICE_REQUIRED',
  );
  expect((choice as AppError).reasonMessage).toBeUndefined();
  expect(collectionError(choice as AppError)).toBe(
    'Choose whether to collect the covered amount now or wait for approval.',
  );
  expect(
    collectionError(
      new AppError('unavailable', 'AUTOMATIC_COLLECTION_DISABLED'),
    ),
  ).toBe(new AppError('unavailable', 'AUTOMATIC_COLLECTION_DISABLED').message);
});
