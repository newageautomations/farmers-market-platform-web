import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AppError,
  type AutomaticBatchPreview,
  type MarketOperationsApi,
  type MarketOperationsData,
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

function setup(allowed = true, available = true, scheduled = false) {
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
            rows: selection,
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
        return { ...response, automaticCollectionBatch: { preview } };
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
                  skipped: [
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
            rows: [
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
  await dialog.findByText('The vendor withdrew payment authorization.');
  expect(
    dialog.getByRole('checkbox', { name: 'Select Clover' }),
  ).toBeDisabled();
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
    await results.findByText(/1 collected.*1 awaiting reconciliation/),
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
    await screen.findByText(/1 collected.*1 awaiting reconciliation/),
  ).toBeInTheDocument();
});

it('requires a new review after the server rejects the reviewed amounts', async () => {
  const user = userEvent.setup();
  const { command } = setup();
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
    'eligibility changed',
  );
  expect(
    screen.queryByRole('button', { name: 'Collect payments (2)' }),
  ).toBeNull();
  expect(
    await screen.findByRole('button', { name: 'Review payments' }),
  ).toBeEnabled();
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
    results.getByText(/2 included · 1 not included · 0 not yet processed/),
  ).toBeInTheDocument();
  const clover = results.getByRole('row', { name: /Clover/ });
  expect(within(clover).getByText('Not included')).toBeInTheDocument();
  expect(
    within(clover).getByText(
      'The vendor owner has no active saved-card authorization for these fees.',
    ),
  ).toBeInTheDocument();
  expect(command).not.toHaveBeenCalled();
});
