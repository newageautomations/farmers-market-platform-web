import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type ApplicantApplicationsApi,
  type MarketOperationsApi,
  type MarketPaymentAutomation,
  type OccurrencePaymentAutomation,
} from '@market/api';
import { expect, it, vi } from 'vitest';
import {
  OccurrenceScheduledCollection,
  ScheduledCollectionSettings,
} from '../apps/admin/src/market/phase14/ScheduledCollection';
import { MembershipPaymentMethod } from '../apps/admin/src/vendor/MembershipPaymentMethod';

const off: MarketPaymentAutomation = {
  available: true,
  automaticPayments: true,
  timeZone: 'America/Chicago',
  revision: 0,
  enabled: false,
  schedule: null,
  summary: null,
  suspended: null,
  nextCollection: null,
};

it('stays hidden for Manual invoicing and unavailable without the server capability', () => {
  const { container, rerender } = render(
    <ScheduledCollectionSettings
      automation={{ ...off, automaticPayments: false, available: false }}
      canManage
      run={vi.fn()}
    />,
  );
  expect(container).toBeEmptyDOMElement();
  rerender(
    <ScheduledCollectionSettings
      automation={{ ...off, available: false }}
      canManage
      run={vi.fn()}
    />,
  );
  expect(
    screen.getByText(
      'Scheduled collection is unavailable in this environment.',
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).toBeNull();
});

it('confirms before enabling and sends only the reviewed schedule', async () => {
  const user = userEvent.setup();
  const run = vi.fn().mockResolvedValue({});
  render(<ScheduledCollectionSettings automation={off} canManage run={run} />);
  expect(screen.getByText(/Nobody is charged automatically/)).toBeVisible();
  await user.click(
    screen.getByRole('checkbox', { name: 'Collect booth fees on a schedule' }),
  );
  const days = screen.getByLabelText('Calendar days');
  await user.clear(days);
  await user.type(days, '2');
  const time = screen.getByLabelText('Collection time');
  await user.clear(time);
  await user.type(time, '08:30');
  expect(
    screen.getByText(
      'Collection starts 2 days before market day at 8:30 AM, America/Chicago time, for each market date.',
    ),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'Save scheduled collection' }),
  );
  expect(run).not.toHaveBeenCalled();
  const dialog = within(
    screen.getByRole('dialog', { name: 'Turn on scheduled collection?' }),
  );
  expect(dialog.getByText(/Saving does not charge anyone/)).toBeVisible();
  await user.click(dialog.getByRole('button', { name: 'Confirm schedule' }));
  expect(run).toHaveBeenCalledWith({
    action: 'SAVE_PAYMENT_AUTOMATION',
    expectedRevision: 0,
    data: {
      enabled: true,
      schedule: { timing: 'BEFORE', offsetDays: 2, localTime: '08:30' },
      confirm: true,
    },
  });
  expect(
    await screen.findByText('Scheduled collection saved. Nobody was charged.'),
  ).toBeInTheDocument();
});

it('rejects out-of-range days and turns off without confirmation', async () => {
  const user = userEvent.setup();
  const run = vi.fn().mockResolvedValue({});
  const on: MarketPaymentAutomation = {
    ...off,
    revision: 3,
    enabled: true,
    schedule: { timing: 'ON', offsetDays: 0, localTime: '07:00' },
    summary: 'on market day at 7:00 AM',
    nextCollection: { occurrenceId: 9, scheduledFor: '2026-12-12T13:00:00Z' },
  };
  render(<ScheduledCollectionSettings automation={on} canManage run={run} />);
  expect(screen.getByText(/not a guarantee/)).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Collection day'), 'AFTER');
  const days = screen.getByLabelText('Calendar days');
  await user.clear(days);
  await user.type(days, '31');
  expect(
    screen.getByRole('button', { name: 'Save scheduled collection' }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: 'Collect booth fees on a schedule' }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Save scheduled collection' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(run).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'SAVE_PAYMENT_AUTOMATION',
      expectedRevision: 3,
      data: expect.objectContaining({ enabled: false, confirm: false }),
    }),
  );
});

it('explains a suspended schedule and is read-only without billing and settings permission', () => {
  render(
    <ScheduledCollectionSettings
      automation={{
        ...off,
        enabled: true,
        revision: 2,
        schedule: { timing: 'BEFORE', offsetDays: 1, localTime: '09:00' },
        suspended: {
          at: '2026-12-01T00:00:00Z',
          reason: 'AUTOMATION_AUTHORITY_INVALID',
        },
      }}
      canManage={false}
      run={vi.fn()}
    />,
  );
  expect(
    screen.getByText(/no longer has billing permission/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('checkbox', { name: 'Collect booth fees on a schedule' }),
  ).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Save scheduled collection' }),
  ).toBeNull();
});

function occurrenceView(
  patch: Partial<OccurrencePaymentAutomation> = {},
): OccurrencePaymentAutomation {
  return {
    occurrenceId: 102,
    timeZone: 'America/Chicago',
    market: {
      available: true,
      enabled: true,
      schedule: { timing: 'BEFORE', offsetDays: 1, localTime: '09:00' },
      summary: '1 day before market day at 9:00 AM',
      suspended: null,
    },
    override: { revision: 0, mode: 'INHERIT', schedule: null },
    effective: {
      enabled: true,
      source: 'MARKET',
      schedule: { timing: 'BEFORE', offsetDays: 1, localTime: '09:00' },
      summary: '1 day before market day at 9:00 AM',
    },
    status: 'SCHEDULED',
    reason: null,
    scheduledFor: '2026-12-11T15:00:00Z',
    windowEndsAt: '2026-12-11T16:00:00Z',
    run: null,
    ...patch,
  };
}

function occurrenceApi(view: OccurrencePaymentAutomation) {
  const read = vi.fn<MarketOperationsApi['read']>(async () => ({
    marketId: 1,
    occurrences: [],
    providerState: 'NOT_CONFIGURED',
    fundsFlowPolicy: 'NOT_CONFIGURED',
    paymentAutomation: view,
  }));
  const command = vi.fn<MarketOperationsApi['command']>(async () => ({}));
  return {
    api: { read, command } as unknown as MarketOperationsApi,
    read,
    command,
  };
}

it('shows the inherited schedule and saves a custom one only after confirmation', async () => {
  const user = userEvent.setup();
  const { api, read, command } = occurrenceApi(occurrenceView());
  render(
    <OccurrenceScheduledCollection api={api} occurrenceId={102} canManage />,
  );
  expect(
    await screen.findByText(
      'Market default: 1 day before market day at 9:00 AM',
    ),
  ).toBeInTheDocument();
  expect(read).toHaveBeenCalledWith('BILLING', 102, {
    mode: 'PAYMENT_AUTOMATION',
  });
  expect(screen.getByText('Scheduled')).toBeInTheDocument();
  expect(screen.getByText(/Dec 11, 2026, 9:00 AM CST/)).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('This date'), 'CUSTOM');
  await user.selectOptions(screen.getByLabelText('Collection day'), 'ON');
  await user.click(screen.getByRole('button', { name: 'Save date schedule' }));
  expect(command).not.toHaveBeenCalled();
  await user.click(
    within(
      screen.getByRole('dialog', { name: 'Collect this date on a schedule?' }),
    ).getByRole('button', { name: 'Confirm schedule' }),
  );
  expect(command).toHaveBeenCalledWith({
    action: 'SAVE_OCCURRENCE_PAYMENT_AUTOMATION',
    expectedRevision: 0,
    data: {
      occurrenceId: 102,
      mode: 'CUSTOM',
      schedule: { timing: 'ON', offsetDays: 0, localTime: '09:00' },
      confirm: true,
    },
  });
});

it('disables one date without a confirmation and reports missed and completed runs', async () => {
  const user = userEvent.setup();
  const { api, command } = occurrenceApi(occurrenceView());
  const { unmount } = render(
    <OccurrenceScheduledCollection api={api} occurrenceId={102} canManage />,
  );
  await user.selectOptions(
    await screen.findByLabelText('This date'),
    'DISABLED',
  );
  await user.click(screen.getByRole('button', { name: 'Save date schedule' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(command).toHaveBeenCalledWith(
    expect.objectContaining({
      data: { occurrenceId: 102, mode: 'DISABLED', confirm: false },
    }),
  );
  unmount();

  const missed = occurrenceApi(
    occurrenceView({
      status: 'MISSED',
      reason: 'CONFIGURED_AFTER_SCHEDULED_TIME',
    }),
  );
  const second = render(
    <OccurrenceScheduledCollection
      api={missed.api}
      occurrenceId={102}
      canManage={false}
    />,
  );
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  expect(screen.getByText(/Nobody was charged/)).toBeInTheDocument();
  expect(screen.queryByLabelText('This date')).toBeNull();
  second.unmount();

  const completed = occurrenceApi(
    occurrenceView({
      status: 'COMPLETED',
      run: {
        batchId: 7,
        startedAt: '2026-12-11T15:00:10Z',
        completedAt: '2026-12-11T15:02:00Z',
        skipped: 1,
        collected: 2,
        failed: 1,
        unresolved: 0,
        queued: 0,
      },
    }),
  );
  render(
    <OccurrenceScheduledCollection
      api={completed.api}
      occurrenceId={102}
      canManage
    />,
  );
  expect(await screen.findByText('Completed with issues')).toBeInTheDocument();
  expect(
    screen.getByText('2 collected · 1 failed · 1 skipped'),
  ).toBeInTheDocument();
  expect(screen.getByText(/already started for this date/)).toBeInTheDocument();
});

it('renders nothing for an occurrence when scheduled collection is not available', async () => {
  const { api, read } = occurrenceApi(
    occurrenceView({
      market: { ...occurrenceView().market, available: false },
      status: 'DISABLED',
    }),
  );
  const { container } = render(
    <OccurrenceScheduledCollection api={api} occurrenceId={102} canManage />,
  );
  await waitFor(() => expect(read).toHaveBeenCalled());
  await waitFor(() => expect(container).toBeEmptyDOMElement());
});

const vendorSchedule = {
  enabled: true,
  timeZone: 'America/Chicago',
  summary: '1 day before market day at 9:00 AM',
  dates: [
    {
      occurrenceId: 102,
      startsAt: '2026-12-12T14:00:00Z',
      endsAt: '2026-12-12T18:00:00Z',
      scheduledFor: '2026-12-11T15:00:00Z',
      status: 'SCHEDULED',
      collected: false,
      outcome: null,
    },
    {
      occurrenceId: 101,
      startsAt: '2026-12-05T14:00:00Z',
      endsAt: '2026-12-05T18:00:00Z',
      scheduledFor: '2026-12-04T15:00:00Z',
      status: 'COMPLETED',
      collected: true,
      outcome: { state: 'SUCCEEDED', reason: null },
    },
    {
      occurrenceId: 100,
      startsAt: '2026-11-28T14:00:00Z',
      endsAt: '2026-11-28T18:00:00Z',
      scheduledFor: '2026-11-27T15:00:00Z',
      status: 'COMPLETED',
      collected: false,
      outcome: { state: 'FAILED', reason: 'AUTOMATIC_CARD_DECLINED' },
    },
  ],
};

it('omits schedule information from the vendor payment method even if an older response supplies it', async () => {
  const command = vi.fn(async () => ({
    canManage: true,
    scheduledCollection: vendorSchedule,
  }));
  render(
    <MembershipPaymentMethod
      api={{ command } as unknown as ApplicantApplicationsApi}
      id="4"
      vendorId="2"
      agreementRevision={0}
    />,
  );
  expect(
    await screen.findByText(/Your market collects booth fees from the authorized card/),
  ).toBeVisible();
  expect(screen.queryByText('Scheduled collection')).not.toBeInTheDocument();
  expect(screen.queryByText(/1 day before market day at 9:00 AM/)).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
