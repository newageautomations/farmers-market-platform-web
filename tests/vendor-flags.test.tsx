import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  ApplicationVendorFlags,
  MarketOperationsApi,
  VendorFlagsApi,
} from '@market/api';
import {
  ApplicationFlagControl,
  ApplicationFlags,
  VendorFlagControl,
  flagLabels,
} from '../apps/admin/src/market/VendorFlags';
import { VendorsWorkspace } from '../apps/admin/src/market/VendorsWorkspace';
import type { MarketService } from '../apps/admin/src/market/service';
import { VendorNotesDialog } from '../apps/admin/src/market/VendorNotes';
import { ApplicationSubmissions } from '../apps/admin/src/market/phase14/ApplicationSubmissions';
import { managerData } from './fixtures/market-dashboard-data';

afterEach(cleanup);

it('shows direct flags separately and retains every potential association', () => {
  const now = '2026-12-05T12:00:00Z';
  const data: ApplicationVendorFlags = {
    target: { kind: 'application', id: 22 },
    assessments: [
      {
        target: { kind: 'vendor', id: 5 },
        businessName: 'Primary Farm',
        status: 'GREEN',
        reason: 'Reliable attendance.',
        updatedAt: now,
        direct: true,
        fields: [],
      },
      {
        target: { kind: 'vendor', id: 6 },
        businessName: 'Other Orchard',
        status: 'BLACK',
        reason: 'Private note.',
        updatedAt: now,
        direct: false,
        fields: [
          {
            field: 'fullName',
            value: 'James Miller',
            sources: [
              {
                kind: 'application',
                id: 11,
                href: '/market/application-submissions/11',
              },
            ],
          },
        ],
      },
      {
        target: { kind: 'directory', id: 8 },
        businessName: 'Little Orchard',
        status: 'RED',
        reason: null,
        updatedAt: now,
        direct: false,
        fields: [{ field: 'phone', value: '+15125550132', sources: [] }],
      },
    ],
  };
  render(
    <ApplicationFlags
      data={data}
      businessName="Primary Farm"
      canManage={false}
      onSaved={vi.fn()}
    />,
  );
  expect(screen.getByText('Green · Direct')).toBeVisible();
  expect(screen.getByText('Reliable attendance.')).toBeVisible();
  expect(screen.getByText('Potential match with Other Orchard')).toBeVisible();
  expect(screen.getByText('Potential match with Little Orchard')).toBeVisible();
  expect(screen.getByText('A shared name may be coincidental.')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Historical application' }),
  ).toHaveAttribute('href', '/market/application-submissions/11');
  expect(
    screen.queryByText('Potential match with Primary Farm'),
  ).not.toBeInTheDocument();
});

it('maps the existing status values to the new presentation colors', () => {
  expect(flagLabels).toEqual({
    UNFLAGGED: 'Unflagged',
    GREEN: 'Green',
    RED: 'Orange',
    BLACK: 'Red',
  });
});

const flagApi = () => ({
  list: vi.fn<VendorFlagsApi['list']>().mockResolvedValue([]),
  detail: vi.fn<VendorFlagsApi['detail']>().mockResolvedValue({
    assessment: {
      status: 'GREEN',
      reason: null,
      updatedAt: '2026-12-05T12:00:00Z',
      revision: 7,
    },
    history: [],
    evidence: [],
  }),
  save: vi.fn<VendorFlagsApi['save']>().mockResolvedValue({ saved: true }),
});

async function chooseStatus(label: string) {
  const control = await screen.findByRole('combobox', { name: 'Flag status' });
  fireEvent.focus(control);
  const option = await screen.findByRole('option', { name: label });
  expect(option.querySelector('.vendor-flag-glyph')).toBeInTheDocument();
  if (control instanceof HTMLSelectElement) {
    fireEvent.change(control, {
      target: { value: (option as HTMLOptionElement).value },
    });
  } else {
    fireEvent.click(option);
  }
}

it('uses a compact icon, keeps row selection separate and closes after a confirmed save', async () => {
  const api = flagApi();
  const target = { kind: 'participation', id: 27 } as const;
  const onSaved = vi.fn();
  const onSelect = vi.fn();
  let confirm!: (value: { saved: boolean }) => void;
  api.save.mockReturnValueOnce(
    new Promise((resolve) => {
      confirm = resolve;
    }),
  );
  render(
    <div role="presentation" onClick={onSelect}>
      <VendorFlagControl
        api={api}
        target={target}
        name="Primary Farm"
        canManage
        compact
        onSaved={onSaved}
      />
    </div>,
  );
  expect(api.detail).not.toHaveBeenCalled();
  const trigger = screen.getByRole('button', {
    name: 'Set vendor flag for Primary Farm (Unflagged)',
  });
  expect(trigger).toHaveTextContent(/^$/);
  expect(trigger.querySelector('[data-status]')).toHaveAttribute(
    'data-status',
    'UNFLAGGED',
  );
  fireEvent.click(trigger);
  await chooseStatus('Orange');
  expect(api.detail).toHaveBeenCalledWith(target);
  fireEvent.change(screen.getByLabelText('Private reason (required)'), {
    target: { value: 'Repeated no-shows.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
  await waitFor(() =>
    expect(api.save).toHaveBeenCalledWith({
      target,
      expectedRevision: 7,
      status: 'RED',
      reason: 'Repeated no-shows.',
    }),
  );
  expect(screen.getByRole('dialog', { name: 'Vendor flag' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
  expect(api.save).toHaveBeenCalledOnce();
  expect(onSaved).not.toHaveBeenCalled();
  expect(onSelect).not.toHaveBeenCalled();
  confirm({ saved: true });
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(
    screen.queryByRole('dialog', { name: 'Vendor flag' }),
  ).not.toBeInTheDocument();
});

it('shows the private reason on hover and retains the chosen color and reason after a failed save', async () => {
  const api = flagApi();
  api.detail.mockResolvedValue({
    assessment: {
      status: 'BLACK',
      reason: 'Existing reason',
      revision: 7,
      updatedAt: '2026-12-05T12:00:00Z',
    },
    history: [
      {
        id: 1,
        actorId: 5,
        createdAt: '2026-12-05T12:00:00Z',
        action: 'ASSESS',
        previousStatus: 'RED',
        status: 'BLACK',
        reason: 'Existing reason',
        previousReason: 'Previous reason',
        field: null,
      },
    ],
    evidence: [],
  });
  api.save.mockRejectedValueOnce(new Error('offline'));
  const onSaved = vi.fn();
  render(
    <VendorFlagControl
      api={api}
      target={{ kind: 'vendor', id: 5 }}
      name="Primary Farm"
      status="BLACK"
      canManage
      compact
      onSaved={onSaved}
    />,
  );
  const trigger = screen.getByRole('button', {
    name: 'View vendor flag for Primary Farm (Red)',
  });
  fireEvent.mouseEnter(trigger);
  await waitFor(() =>
    expect(screen.getByRole('tooltip')).toHaveTextContent('Existing reason'),
  );
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByText('Flag history'));
  expect(screen.getByText('Orange to Red')).toBeVisible();
  await chooseStatus('Orange');
  const reason = screen.getByLabelText('Private reason (required)');
  fireEvent.change(reason, { target: { value: 'Pending reason' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save flag' })).toBeEnabled(),
  );
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(reason).toHaveValue('Pending reason');
  expect(screen.getByRole('combobox', { name: 'Flag status' })).toHaveValue(
    'RED',
  );
  expect(onSaved).not.toHaveBeenCalled();
});

it('saves only the private notes when the flag is unchanged and closes the shared dialog', async () => {
  const api = flagApi();
  const run = vi.fn().mockResolvedValue({ saved: true });
  const onClose = vi.fn();
  render(
    <VendorNotesDialog
      open
      vendorId={27}
      name="Primary Farm"
      notes="Current private notes"
      revision={3}
      flagApi={api}
      run={run}
      onClose={onClose}
      onSaved={vi.fn()}
    />,
  );
  const note = screen.getByLabelText('Private manager notes');
  expect(note).toHaveValue('Current private notes');
  expect(
    await screen.findByRole('combobox', { name: 'Flag status' }),
  ).toHaveValue('GREEN');
  fireEvent.change(note, { target: { value: 'Updated private notes' } });
  expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save flag' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(run).toHaveBeenCalledWith({
    action: 'SAVE_VENDOR_NOTES',
    expectedRevision: 3,
    data: { vendorId: 27, notes: 'Updated private notes' },
  });
  expect(api.save).not.toHaveBeenCalled();
});

it('saves changed notes and a changed flag together with the one Save button', async () => {
  const api = flagApi();
  const run = vi.fn().mockResolvedValue({ saved: true });
  const onClose = vi.fn();
  render(
    <VendorNotesDialog
      open
      vendorId={27}
      name="Primary Farm"
      notes="Current private notes"
      revision={3}
      flagApi={api}
      run={run}
      onClose={onClose}
      onSaved={vi.fn()}
    />,
  );
  const status = await screen.findByRole('combobox', { name: 'Flag status' });
  fireEvent.change(screen.getByLabelText('Private manager notes'), {
    target: { value: 'Updated private notes' },
  });
  fireEvent.change(status, { target: { value: 'UNFLAGGED' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(run).toHaveBeenCalledOnce();
  expect(api.save).toHaveBeenCalledOnce();
  expect(api.save).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'UNFLAGGED' }),
  );
});

it('saves only a changed flag when the notes are untouched', async () => {
  const api = flagApi();
  const run = vi.fn().mockResolvedValue({ saved: true });
  const onClose = vi.fn();
  render(
    <VendorNotesDialog
      open
      vendorId={27}
      name="Primary Farm"
      notes="Current private notes"
      revision={3}
      flagApi={api}
      run={run}
      onClose={onClose}
      onSaved={vi.fn()}
    />,
  );
  fireEvent.change(
    await screen.findByRole('combobox', { name: 'Flag status' }),
    { target: { value: 'UNFLAGGED' } },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(run).not.toHaveBeenCalled();
  expect(api.save).toHaveBeenCalledOnce();
});

it('uses a plain native select, not a search field, where native rich options are unavailable', async () => {
  vi.spyOn(CSS, 'supports').mockReturnValue(false);
  const api = flagApi();
  const run = vi.fn();
  const onClose = vi.fn();
  render(
    <VendorNotesDialog
      open
      vendorId={27}
      name="Primary Farm"
      notes="Current private notes"
      flagApi={api}
      run={run}
      onClose={onClose}
      onSaved={vi.fn()}
    />,
  );
  const select = await screen.findByRole('combobox', { name: 'Flag status' });
  expect(select.tagName).toBe('SELECT');
  fireEvent.change(select, { target: { value: 'BLACK' } });
  expect(select).toHaveValue('BLACK');
  fireEvent.change(screen.getByLabelText('Private reason (required)'), {
    target: { value: 'Final assessment' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(api.save).toHaveBeenCalledExactlyOnceWith({
    target: { kind: 'vendor', id: 27 },
    expectedRevision: 7,
    status: 'BLACK',
    reason: 'Final assessment',
  });
  expect(run).not.toHaveBeenCalled();
});

it('keeps the highest severity in the application row and opens only the historical assessment selected', async () => {
  const vendorFlags = flagApi();
  const data = managerData();
  const now = '2026-12-05T12:00:00Z';
  const detail: ApplicationVendorFlags = {
    target: { kind: 'application', id: 1 },
    assessments: [
      {
        status: 'BLACK',
        businessName: 'Red Orchard',
        target: { kind: 'vendor', id: 7 },
        updatedAt: now,
        reason: 'Red private reason',
        fields: [{ field: 'email', value: 'red@example.test', sources: [] }],
        direct: false,
      },
      {
        status: 'RED',
        businessName: 'Orange Orchard',
        target: { kind: 'directory', id: 35 },
        updatedAt: now,
        reason: 'Orange private reason',
        fields: [{ field: 'phone', value: '+15125550132', sources: [] }],
        direct: false,
      },
      {
        status: 'GREEN',
        businessName: 'Green Orchard',
        target: { kind: 'vendor', id: 12 },
        updatedAt: now,
        reason: null,
        fields: [{ field: 'fullName', value: 'James Miller', sources: [] }],
        direct: false,
      },
    ],
  };
  const api: MarketOperationsApi = {
    vendorFlags,
    read: vi.fn().mockResolvedValue({
      ...data,
      submissionDetail: { ...data.submissions?.[0], vendorFlags: detail },
    }),
    command: vi.fn(),
    vendorAssignments: vi.fn(),
  };
  render(
    <ApplicationFlagControl
      api={api}
      id={1}
      name="New Orchard"
      revision={0}
      summary={{
        status: 'BLACK',
        direct: false,
        potential: true,
        primaryDirect: false,
      }}
      canManage={false}
      onSaved={vi.fn()}
    />,
  );
  const trigger = screen.getByRole('button', {
    name: 'View vendor flag for New Orchard (Red)',
  });
  expect(trigger).toHaveTextContent(/^$/);
  fireEvent.focus(trigger);
  await waitFor(() =>
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Orange private reason',
    ),
  );
  expect(screen.getByRole('tooltip')).toHaveTextContent('red@example.test');
  fireEvent.click(trigger);
  expect(
    await screen.findByRole('dialog', { name: 'Vendor assessments' }),
  ).toBeVisible();
  expect(vendorFlags.detail).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'View assessment for Orange Orchard' }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Vendor flag' }),
  ).toHaveTextContent('Orange Orchard');
  expect(vendorFlags.detail).toHaveBeenCalledExactlyOnceWith({
    kind: 'directory',
    id: 35,
  });
  expect(
    screen.queryByRole('button', { name: 'Save flag' }),
  ).not.toBeInTheDocument();
});

it('sends the matching legacy filter codes from the orange and red application options', async () => {
  const data = managerData();
  const read = vi.fn<MarketOperationsApi['read']>().mockResolvedValue({
    ...data,
    applicationPage: {
      items: [],
      totalItems: 0,
      skip: 0,
      take: 20,
      categories: [],
      dates: [],
      templates: [],
    },
  });
  const api: MarketOperationsApi = {
    vendorFlags: flagApi(),
    read,
    command: vi.fn(),
    vendorAssignments: vi.fn(),
  };
  render(
    <ApplicationSubmissions
      api={api}
      data={data}
      run={vi.fn()}
      canManage
      canConfirmDates={false}
      canBilling={false}
      canRequestDocuments={false}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const filter = screen.getByLabelText('Vendor flag');
  expect(screen.getByRole('option', { name: 'Any orange flag' })).toHaveValue(
    'RED',
  );
  expect(screen.getByRole('option', { name: 'Any red flag' })).toHaveValue(
    'BLACK',
  );
  fireEvent.change(filter, { target: { value: 'RED' } });
  await waitFor(() =>
    expect(read).toHaveBeenCalledWith(
      'APPLICATIONS',
      undefined,
      expect.objectContaining({ flag: 'RED' }),
    ),
  );
  fireEvent.change(filter, { target: { value: 'BLACK' } });
  await waitFor(() =>
    expect(read).toHaveBeenCalledWith(
      'APPLICATIONS',
      undefined,
      expect.objectContaining({ flag: 'BLACK' }),
    ),
  );
});

it('filters the vendor directory by the displayed Yellow or Orange flag', async () => {
  const directory = managerData();
  const contact = directory.directory![0]!.contact;
  const read = vi.fn(async () => ({
    ...directory,
    directory: [
      {
        ...directory.directory![0],
        id: 101,
        linkedVendorId: 5,
        linkState: 'LINK_VERIFIED',
        contact: { ...contact, businessName: 'Yellow Farm' },
      },
      {
        ...directory.directory![0],
        id: 102,
        linkedVendorId: 6,
        linkState: 'LINK_VERIFIED',
        contact: { ...contact, businessName: 'Orange Farm' },
      },
    ],
  }));
  const list = vi.fn(async () => [
    { subject: 'vendor:5', status: 'GREEN', financial: 'AWAITING_ACCEPTANCE' },
    { subject: 'vendor:6', status: 'RED', financial: 'AWAITING_ACCEPTANCE' },
  ]);
  render(
    <VendorsWorkspace
      service={
        {
          readKey: 'flag-filter-test',
          marketId: '1',
          context: { permissions: ['ReadOwnMarketApplications'] },
          relationshipPage: vi.fn(async () => ({ items: [], totalItems: 0 })),
          phase14: { read, vendorFlags: { list } },
        } as unknown as MarketService
      }
    />,
  );
  await screen.findByText('Yellow Farm');
  const table = within(screen.getByRole('table'));
  expect(table.getByText('Orange Farm')).toBeVisible();
  const filter = screen.getByLabelText('Vendor flag');
  expect(screen.getByRole('option', { name: 'Yellow' })).toHaveValue('YELLOW');
  fireEvent.change(filter, { target: { value: 'YELLOW' } });
  const yellow = table.getByRole('row', { name: /Yellow Farm/ });
  expect(yellow.querySelector('[data-status="YELLOW"]')).toBeInTheDocument();
  expect(table.queryByText('Orange Farm')).toBeNull();
  fireEvent.change(filter, { target: { value: 'RED' } });
  expect(table.getByText('Orange Farm')).toBeVisible();
  expect(table.queryByText('Yellow Farm')).toBeNull();
});
