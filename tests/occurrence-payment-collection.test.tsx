import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AppError,
  type AutomaticBatchPreview,
  type MarketOperationsApi,
  type MarketOperationsData,
  type PerUnitBatchPreview,
  type PerUnitBatchResult,
  type PerUnitBatchVendor,
} from '@market/api';
import { expect, it, vi } from 'vitest';
import { MarketOccurrences } from '../apps/admin/src/market/occurrences';
import {
  createFixtureMarketService,
  marketFixtureContext,
} from '../apps/admin/src/market/fixture';
import { managerOverviewData } from './fixtures/manager-overview-data';

const keys = [
  '1:10:102:booth-rentals',
  '1:11:102:booth-rentals',
  '1:12:102:booth-rentals',
];
const totals = {
  base: 4000,
  fee: 357,
  feeTax: 0,
  gross: 4357,
  currency: 'USD',
};
const quote = {
  ...totals,
  eligible: 4000,
  platform: 200,
  recovery: 157,
  policy: 'test',
};
const selection = keys.map((obligationKey, index) => ({
  obligationKey,
  vendor: ['Alfalfa', 'Basil', 'Clover'][index]!,
  eligible: index < 2,
  lines: [],
  reason: index === 2 ? 'AUTHORIZATION_WITHDRAWN' : null,
}));
const preview: AutomaticBatchPreview = {
  previewKey: 'reviewed',
  totals: { ...totals, base: 8000, fee: 714, gross: 8714 },
  rows: selection.slice(0, 2).map(({ obligationKey, vendor }) => ({
    obligationKey,
    vendor,
    paidMinor: 500,
    quote,
  })),
};

function setup(
  allowed = true,
  available = true,
  scheduled = false,
  perUnit?: {
    rows: PerUnitBatchVendor[];
    preview: PerUnitBatchPreview;
    skipped?: PerUnitBatchResult['skipped'];
    results?: PerUnitBatchResult['rows'];
  },
) {
  const context = marketFixtureContext();
  const service = createFixtureMarketService({
    ...context,
    permissions: [
      ...context.permissions,
      'ReadOwnMarketBilling',
      ...(allowed ? ['ManageOwnMarketBilling' as const] : []),
    ],
  });
  const operations = managerOverviewData().operations;
  const read = vi.fn<MarketOperationsApi['read']>(
    async (...args): Promise<MarketOperationsData> => {
      const [section, occurrenceId, input] = args;
      if (section !== 'BILLING' || input?.mode !== 'AUTOMATIC_COLLECTION_BATCH')
        return operations.read(...args);
      expect(occurrenceId).toBe(102);
      const response: MarketOperationsData = {
        marketId: 1,
        occurrences: [],
        providerState: 'NOT_CONFIGURED',
        fundsFlowPolicy: 'NOT_CONFIGURED',
      };
      if (input.view === 'AVAILABILITY')
        return { ...response, automaticCollectionBatch: { available } };
      if (input.view === 'OVERVIEW')
        return {
          ...response,
          automaticCollectionBatch: {
            available,
            rows: perUnit?.rows ?? selection,
            maxBatchSize: 25,
            batches: [
              {
                id: 22,
                createdAt: '2026-12-04T12:00:00Z',
                source: scheduled ? 'SCHEDULED' : 'MANAGER',
              },
            ],
          },
        };
      if (input.view === 'PREVIEW')
        return {
          ...response,
          automaticCollectionBatch: { preview: perUnit?.preview ?? preview },
        };
      return {
        ...response,
        automaticCollectionBatch: {
          result: {
            batchId: 22,
            createdAt: '2026-12-04T12:00:00Z',
            ...(scheduled
              ? {
                  source: 'SCHEDULED' as const,
                  scheduled: {
                    scheduleId: 5,
                    scheduledFor: '2026-12-04T15:00:00Z',
                    state: 'PROCESSING',
                  },
                  skipped: perUnit?.skipped ?? [
                    {
                      obligationKey: keys[2]!,
                      vendor: 'Clover',
                      invoiceId: null,
                      reason: 'AUTHORIZATION_REQUIRED',
                      state: 'SKIPPED' as const,
                    },
                  ],
                }
              : { source: 'MANAGER' as const }),
            settledTotals: totals,
            reviewedTotals: preview.totals,
            rows: perUnit?.results ?? [
              { ...preview.rows[0]!, invoiceId: 99, state: 'SUCCEEDED' },
              { ...preview.rows[1]!, state: 'RECONCILIATION_REQUIRED' },
            ],
          },
        },
      };
    },
  );
  const command = vi.fn<MarketOperationsApi['command']>();
  service.phase14 = { ...operations, read, command };
  render(<MarketOccurrences service={service} id="102" />);
  return { read, command };
}

it('reviews only the chosen obligation keys and reloads independent results after closing', async () => {
  const user = userEvent.setup();
  const { read, command } = setup();
  let complete!: (result: unknown) => void;
  command.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Collect payments' }),
  );
  await dialog.findByRole('checkbox', { name: 'Select Alfalfa' });
  // Phase G.4: vendors that cannot be charged now are not listed.
  expect(dialog.queryByRole('checkbox', { name: 'Select Clover' })).toBeNull();
  expect(
    dialog.queryByText('The vendor withdrew payment authorization.'),
  ).toBeNull();
  expect(
    dialog.getByRole('button', { name: 'Review payments' }),
  ).toBeDisabled();
  await user.click(dialog.getByRole('checkbox', { name: 'Select Alfalfa' }));
  expect(
    dialog.getByRole('checkbox', { name: /Select all eligible/ }),
  ).toBePartiallyChecked();
  await user.click(dialog.getByRole('button', { name: 'Clear selection' }));
  expect(
    dialog.getByRole('checkbox', { name: 'Select Alfalfa' }),
  ).not.toBeChecked();
  await user.click(
    dialog.getByRole('checkbox', { name: /Select all eligible/ }),
  );
  expect(dialog.getByRole('checkbox', { name: 'Select Basil' })).toBeChecked();
  expect(command).not.toHaveBeenCalled();
  await user.click(dialog.getByRole('button', { name: 'Review payments' }));
  expect(read).toHaveBeenCalledWith('BILLING', 102, {
    mode: 'AUTOMATIC_COLLECTION_BATCH',
    view: 'PREVIEW',
    obligationKeys: keys.slice(0, 2),
  });
  expect(command).not.toHaveBeenCalled();
  expect(await screen.findByText('$87.14')).toBeInTheDocument();
  expect(
    screen.getByRole('dialog', { name: 'Review payments' }),
  ).toHaveAccessibleDescription(/Occurrence 102/);
  expect(screen.getAllByText('$43.57')).toHaveLength(2);
  const confirm = screen.getByRole('button', { name: 'Collect payments (2)' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(confirm).toBeDisabled();
  expect(command.mock.calls).toEqual([
    [
      {
        action: 'CONFIRM_AUTOMATIC_COLLECTION_BATCH',
        data: {
          occurrenceId: 102,
          obligationKeys: keys.slice(0, 2),
          previewKey: 'reviewed',
          confirm: true,
        },
      },
    ],
  ]);
  await act(async () => complete({ batchId: 22 }));
  const results = within(
    await screen.findByRole('dialog', { name: 'Collection results' }),
  );
  expect(
    await results.findByText(/1 successful.*1 pending/),
  ).toBeInTheDocument();
  expect(
    results.getByText(/Payments continue if you close this window/),
  ).toBeInTheDocument();
  expect(results.getByRole('link', { name: 'Invoice 99' })).toHaveAttribute(
    'href',
    '/market/finances/invoices?occurrence=102&invoice=99',
  );
  expect(results.queryByText('$87.14')).toBeNull();
  expect(
    results.getByText('Settled card payments').nextElementSibling,
  ).toHaveTextContent('$43.57');
  await user.click(results.getByRole('button', { name: 'Done' }));
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  await user.selectOptions(
    await screen.findByLabelText('Recent collections'),
    '22',
  );
  expect(
    await screen.findByText(/1 successful.*1 pending/),
  ).toBeInTheDocument();
});

it('requires a new review after the server rejects the reviewed amounts', async () => {
  const user = userEvent.setup();
  const { command, read } = setup();
  command.mockRejectedValueOnce(
    new AppError('conflict', 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED'),
  );
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  await user.click(
    await screen.findByRole('checkbox', { name: /Select all eligible/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Review payments' }));
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments (2)' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /Nothing was charged.*eligibility changed/,
  );
  expect(
    screen.queryByRole('button', { name: 'Collect payments (2)' }),
  ).toBeNull();
  const overviews = () =>
    read.mock.calls.filter(
      ([, , input]) =>
        input?.mode === 'AUTOMATIC_COLLECTION_BATCH' &&
        input.view === 'OVERVIEW',
    ).length;
  const before = overviews();
  // Phase G.4: Review again refreshes the vendors and starts a clean selection, without a page reload.
  await user.click(screen.getByRole('button', { name: 'Review again' }));
  expect(
    await screen.findByRole('dialog', { name: 'Collect payments' }),
  ).toBeVisible();
  await vi.waitFor(() => expect(overviews()).toBe(before + 1));
  expect(
    await screen.findByRole('checkbox', { name: 'Select Alfalfa' }),
  ).not.toBeChecked();
  expect(
    screen.getByRole('button', { name: 'Review payments' }),
  ).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: 'Select Alfalfa' }));
  expect(screen.getByRole('button', { name: 'Review payments' })).toBeEnabled();
});

it.each([
  [false, true],
  [true, false],
])(
  'hides the action for billing permission %s and server availability %s',
  async (allowed, available) => {
    const { read } = setup(allowed, available);
    await screen.findByRole('link', { name: 'View occurrence operations' });
    if (allowed)
      expect(read).toHaveBeenCalledWith('BILLING', 102, {
        mode: 'AUTOMATIC_COLLECTION_BATCH',
        view: 'AVAILABILITY',
      });
    else
      expect(
        read.mock.calls.some(
          ([, , input]) => input?.mode === 'AUTOMATIC_COLLECTION_BATCH',
        ),
      ).toBe(false);
    expect(
      screen.queryByRole('button', { name: 'Collect payments' }),
    ).toBeNull();
  },
);

it('labels scheduled collections and lists vendors the schedule did not include', async () => {
  const user = userEvent.setup();
  const { command } = setup(true, true, true);
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  const recent = await screen.findByLabelText('Recent collections');
  expect(
    within(recent).getByRole('option', { name: /Scheduled collection 22/ }),
  ).toBeInTheDocument();
  await user.selectOptions(recent, '22');
  const results = within(
    await screen.findByRole('dialog', { name: 'Collection results' }),
  );
  expect(
    await results.findByText(/Started by the market’s schedule/),
  ).toBeInTheDocument();
  expect(
    results.getByText('2 included · 1 not included · 1 successful · 1 pending'),
  ).toBeInTheDocument();
  const clover = results.getByRole('row', { name: /Clover/ });
  expect(within(clover).getByText('Skipped')).toBeInTheDocument();
  expect(
    within(clover).getByText(
      'The vendor owner has no active saved-card authorization for these fees.',
    ),
  ).toBeInTheDocument();
  expect(command).not.toHaveBeenCalled();
});

const perUnitRows: PerUnitBatchVendor[] = [
  {
    obligationKey: keys[0]!,
    vendor: 'Alfalfa',
    eligible: true,
    lines: [],
    currency: 'USD',
    eligibleMinor: 5000,
    coveredMinor: 5000,
    awaitingApprovalMinor: 6500,
    collectableInvoiceCount: 1,
  },
  {
    obligationKey: keys[1]!,
    vendor: 'Basil',
    eligible: true,
    lines: [],
    currency: 'USD',
    eligibleMinor: 4000,
    coveredMinor: 4000,
    awaitingApprovalMinor: 0,
    collectableInvoiceCount: 2,
  },
];
const perUnitPreview: PerUnitBatchPreview = {
  previewKey: 'units-reviewed',
  obligationKeys: [keys[0]!],
  totals,
  rows: [1, 2].map((id) => ({
    obligationKey: `1:10:102:units:review:${id}`,
    vendorObligationKey: keys[0]!,
    vendor: 'Alfalfa',
    paidMinor: 0,
    quote,
  })),
  vendors: [
    {
      obligationKey: keys[0]!,
      vendor: 'Alfalfa',
      currency: 'USD',
      coveredMinor: 5000,
      awaitingApprovalMinor: 6500,
      collectableInvoiceCount: 2,
    },
  ],
};

it('shows covered and awaiting amounts per vendor and confirms the reviewed charges', async () => {
  const user = userEvent.setup();
  const { command } = setup(true, true, false, {
    rows: perUnitRows,
    preview: perUnitPreview,
  });
  command.mockResolvedValue({ batchId: 22 });
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Collect payments' }),
  );
  const alfalfa = await dialog.findByRole('row', { name: /Alfalfa/ });
  // Phase G.4: eligibility is a pill; the amounts are shown in the review.
  expect(within(alfalfa).getByText('Partially')).toBeInTheDocument();
  expect(within(alfalfa).queryByText(/awaiting approval/)).toBeNull();
  const basil = dialog.getByRole('row', { name: /Basil/ });
  expect(within(basil).getByText('Fully')).toBeInTheDocument();
  await user.click(dialog.getByRole('checkbox', { name: 'Select Alfalfa' }));
  await user.click(dialog.getByRole('button', { name: 'Review payments' }));
  expect(
    await screen.findByText(/Only covered items are charged/),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'Collect payments (2)' }),
  );
  expect(command).toHaveBeenCalledWith({
    action: 'CONFIRM_AUTOMATIC_COLLECTION_BATCH',
    data: {
      occurrenceId: 102,
      obligationKeys: [keys[0]],
      previewKey: 'units-reviewed',
      confirm: true,
    },
  });
});

it('lists mixed vendors a scheduled run skipped with their covered and awaiting amounts', async () => {
  const user = userEvent.setup();
  setup(true, true, true, {
    rows: perUnitRows,
    preview: perUnitPreview,
    skipped: [
      {
        obligationKey: keys[2]!,
        vendor: 'Clover',
        membershipId: 12,
        invoiceId: 41,
        reason: 'SCHEDULED_AWAITING_APPROVAL',
        state: 'SKIPPED',
        currency: 'USD',
        coveredMinor: 5000,
        awaitingApprovalMinor: 6500,
      },
    ],
  });
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  await user.selectOptions(
    await screen.findByLabelText('Recent collections'),
    '22',
  );
  const results = within(
    await screen.findByRole('dialog', { name: 'Collection results' }),
  );
  const clover = await results.findByRole('row', { name: /Clover/ });
  expect(within(clover).getByText('Skipped')).toBeInTheDocument();
  expect(
    within(clover).getByText(/awaiting the vendor’s approval/),
  ).toBeInTheDocument();
  expect(
    within(clover).getByText('$50.00 covered · $65.00 awaiting approval'),
  ).toBeInTheDocument();
  expect(
    within(clover).getByRole('link', { name: 'Invoice 41' }),
  ).toBeInTheDocument();
});

it('lists only eligible vendors in three columns without an Additional charges button', async () => {
  const user = userEvent.setup();
  const { read } = setup(true, true, false, {
    rows: [
      ...perUnitRows,
      {
        obligationKey: keys[2]!,
        vendor: 'Clover',
        membershipId: 12,
        eligible: false,
        lines: [],
        currency: 'USD',
        coveredMinor: 0,
        awaitingApprovalMinor: 2000,
        reason: 'ADDITIONAL_CHARGE_NOT_APPROVED',
      },
    ],
    preview: perUnitPreview,
  });
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  const table = await screen.findByRole('table', {
    name: 'Vendors ready for collection',
  });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Select', 'Vendor', 'Invoice', 'Eligibility']);
  expect(within(table).queryByText('Clover')).toBeNull();
  // Phase G.4: the selection table sits directly in the dialog, without a card.
  expect(
    screen
      .getByRole('dialog', { name: 'Collect payments' })
      .querySelector('.farmstand-panel'),
  ).toBeNull();
  expect(
    within(table).getByRole('checkbox', { name: 'Select Alfalfa' }),
  ).toBeEnabled();
  expect(
    screen.queryByRole('button', { name: /Additional charges/ }),
  ).toBeNull();
  // The approval history is not loaded in the collection dialog at all.
  expect(
    read.mock.calls.some(([, , input]) => input?.mode === 'ADDITIONAL_CHARGES'),
  ).toBe(false);
});

it('starts a fresh overview and selection each time the dialog opens', async () => {
  const user = userEvent.setup();
  const { read } = setup();
  const overviews = () =>
    read.mock.calls.filter(
      ([, , input]) =>
        input?.mode === 'AUTOMATIC_COLLECTION_BATCH' &&
        input.view === 'OVERVIEW',
    ).length;
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  await user.click(
    await screen.findByRole('checkbox', { name: 'Select Alfalfa' }),
  );
  await user.click(screen.getByRole('button', { name: 'Review payments' }));
  await screen.findByRole('dialog', { name: 'Review payments' });
  expect(overviews()).toBe(1);
  await user.click(screen.getByRole('button', { name: /close/i }));
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Collect payments' }),
  ).toBeVisible();
  expect(
    await screen.findByRole('checkbox', { name: 'Select Alfalfa' }),
  ).not.toBeChecked();
  expect(overviews()).toBe(2);
});

it('shows each result state and that a blocked vendor was not charged, polling while payments continue', async () => {
  const user = userEvent.setup();
  const { read, command } = setup(true, true, false, {
    rows: perUnitRows,
    preview: perUnitPreview,
    results: [
      { ...preview.rows[0]!, state: 'QUEUED' },
      {
        ...preview.rows[1]!,
        state: 'ELIGIBILITY_CHANGED',
        reason: 'AUTOMATIC_COLLECTION_PREVIEW_CHANGED',
      },
    ],
  });
  command.mockResolvedValue({ batchId: 22 });
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments' }),
  );
  await user.click(
    await screen.findByRole('checkbox', { name: 'Select Alfalfa' }),
  );
  await user.click(screen.getByRole('button', { name: 'Review payments' }));
  await user.click(
    await screen.findByRole('button', { name: 'Collect payments (2)' }),
  );
  const results = within(
    await screen.findByRole('dialog', { name: 'Collection results' }),
  );
  const basil = await results.findByRole('row', { name: /Basil/ });
  expect(within(basil).getByText('Skipped')).toBeVisible();
  expect(within(basil).getByText(/Nothing was charged/)).toBeVisible();
  const alfalfa = results.getByRole('row', { name: /Alfalfa/ });
  expect(within(alfalfa).getByText('Processing')).toBeVisible();
  expect(
    results.getByText(/Payments continue if you close this window/),
  ).toBeVisible();
  expect(
    results.getByText('2 selected · 1 processing · 1 skipped'),
  ).toBeVisible();
  // Done stays available: the confirmed batch is durably accepted.
  expect(results.getByRole('button', { name: 'Done' })).toBeEnabled();
  const resultsReads = () =>
    read.mock.calls.filter(
      ([, , input]) =>
        input?.mode === 'AUTOMATIC_COLLECTION_BATCH' &&
        input.view === 'RESULTS',
    ).length;
  const before = resultsReads();
  await vi.waitFor(() => expect(resultsReads()).toBeGreaterThan(before), {
    timeout: 8000,
  });
}, 15000);
