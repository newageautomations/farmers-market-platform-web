import {
  act,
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
} from '@market/api';
import { describe, expect, it, vi } from 'vitest';
import { InvoiceDialog } from '../apps/admin/src/market/phase14/InvoiceDialog';
import { Billing } from '../apps/admin/src/market/phase14/Billing';
import {
  collectionPill,
  ineligibleLabel,
} from '../apps/admin/src/market/phase14/AutomaticCollection';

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
const base: MarketOperationsData = {
  marketId: 2,
  occurrences: [],
  providerState: 'NOT_CONFIGURED',
  fundsFlowPolicy: 'NOT_CONFIGURED',
};
const collectable = (patch: Record<string, unknown> = {}) => ({
  ...base,
  automaticCollection: [
    {
      occurrenceId: 5,
      startsAt: '2026-12-12T15:00:00.000Z',
      timezone: 'America/Chicago',
      vendor: 'Orchard',
      invoiceId: 17,
      previewKey: 'frozen-preview',
      reason: null,
      lines: [],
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
      ...patch,
    },
  ],
});

function dialog(
  command: MarketOperationsApi['command'],
  read: MarketOperationsApi['read'] = vi.fn(async () => collectable()),
  patch: Partial<BoothInvoice> = {},
) {
  const onCollection = vi.fn();
  const onClose = vi.fn();
  const api = {
    command,
    read,
    vendorAssignments: vi.fn(),
  } as unknown as MarketOperationsApi;
  render(
    <InvoiceDialog
      invoice={invoice(patch)}
      collectionApi={api}
      onCollection={onCollection}
      onClose={onClose}
      run={vi.fn()}
      canManage
    />,
  );
  return { onCollection, onClose, read };
}

async function review(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole('button', { name: 'Collect payment' }),
  );
  return screen.getByRole('button', { name: 'Collect payment' });
}

describe('Individual saved-card collection', () => {
  it('shows processing as soon as the manager confirms, sends one request, then shows the real result', async () => {
    const user = userEvent.setup();
    let complete!: (value: unknown) => void;
    const command = vi.fn(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const { onCollection, onClose } = dialog(command);
    const confirm = await review(user);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    const processing = screen.getByRole('heading', {
      name: 'Processing payment',
    });
    expect(processing).toBeVisible();
    expect(processing).toHaveFocus();
    expect(command).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    await act(async () =>
      complete({ invoiceId: 17, state: 'SUCCEEDED', reason: null }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Payment collected' }),
    ).toBeVisible();
    expect(screen.getByText('Successful')).toBeVisible();
    expect(command).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onCollection).toHaveBeenCalledExactlyOnceWith({
      invoiceId: 17,
      state: 'SUCCEEDED',
      reason: null,
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows a real decline as declined', async () => {
    const user = userEvent.setup();
    const command = vi.fn(async () => ({
      invoiceId: 17,
      state: 'FAILED',
      reason: 'AUTOMATIC_CARD_DECLINED',
    }));
    dialog(command);
    await user.click(await review(user));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Payment declined.*saved card was declined/,
    );
    expect(screen.getByText('Declined')).toBeVisible();
  });

  it.each([
    ['REQUESTED', 'Payment still processing', 'Processing'],
    ['PROCESSING', 'Payment still processing', 'Processing'],
    ['AUTHENTICATION_REQUIRED', 'Vendor confirmation needed', 'Pending'],
    ['RECONCILIATION_REQUIRED', 'Payment being checked', 'Pending'],
    ['WAITING_FOR_APPROVAL', 'Nothing charged yet', 'Pending'],
  ])('never shows %s as declined', async (state, title, pill) => {
    const user = userEvent.setup();
    const command = vi.fn(async () => ({
      invoiceId: state === 'WAITING_FOR_APPROVAL' ? null : 17,
      state,
      reason: null,
    }));
    dialog(command);
    await user.click(await review(user));
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByText(pill)).toBeVisible();
    expect(screen.queryByText(/declined/i)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
  });

  it('treats a lost connection as unconfirmed, never declined, and never resends it', async () => {
    const user = userEvent.setup();
    const command = vi.fn(async () => {
      throw new AppError('network');
    });
    const { onCollection, onClose } = dialog(command);
    await user.click(await review(user));
    expect(
      await screen.findByRole('heading', { name: 'Result not confirmed' }),
    ).toBeVisible();
    expect(screen.queryByText(/declined/i)).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Try again|Collect payment/ }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(command).toHaveBeenCalledOnce();
    // The caller still refreshes: the payment may have gone through.
    expect(onCollection).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('Collect payment eligibility', () => {
  it('offers Collect payment on an eligible incremental per-unit draft', async () => {
    const read = vi.fn(async () => collectable({ perUnit: true }));
    dialog(vi.fn(), read, {
      status: 'DRAFT',
      scope: 'OCCURRENCE_UNITS',
      assignmentId: null,
      paidMinor: 0,
    });
    expect(
      await screen.findByRole('button', { name: 'Collect payment' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Issue invoice' })).toBeVisible();
  });

  it('shows the check while loading and a retry when it fails, instead of hiding Collect payment', async () => {
    const user = userEvent.setup();
    let fail!: (error: unknown) => void;
    const read = vi
      .fn<MarketOperationsApi['read']>()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      )
      .mockResolvedValue(collectable());
    dialog(vi.fn(), read);
    expect(
      screen.getByRole('button', { name: /Checking saved card/ }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Collect payment' }),
    ).toBeNull();
    await act(async () => fail(new AppError('unavailable')));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Saved-card payment could not be checked/,
    );
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(
      await screen.findByRole('button', { name: 'Collect payment' }),
    ).toBeVisible();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('re-reads eligibility each time the dialog opens', async () => {
    const read = vi.fn(async () => collectable());
    const api = {
      read,
      command: vi.fn(),
      vendorAssignments: vi.fn(),
    } as unknown as MarketOperationsApi;
    const open = () =>
      render(
        <InvoiceDialog
          invoice={invoice()}
          collectionApi={api}
          onClose={vi.fn()}
          run={vi.fn()}
          canManage
        />,
      );
    open().unmount();
    open();
    await screen.findByRole('button', { name: 'Collect payment' });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('labels a blocked invoice with a short eligibility pill and the reason', async () => {
    const read = vi.fn(async () =>
      collectable({
        previewKey: undefined,
        quote: undefined,
        reason: 'CARD_UNAVAILABLE',
      }),
    );
    dialog(vi.fn(), read);
    expect(await screen.findByText('No card on file')).toBeVisible();
    expect(
      screen.getByText(/authorized card is unavailable or expired/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Collect payment' }),
    ).toBeNull();
  });

  it('explains when an automatic market returns no collection for the invoice', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => ({ ...base, automaticCollection: [] }));
    dialog(vi.fn(), read);
    expect(
      await screen.findByText(/isn't available for this invoice right now/),
    ).toBeVisible();
    const calls = read.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(read.mock.calls.length).toBeGreaterThan(calls));
  });

  it('shows nothing about saved cards in a manual-invoicing market', async () => {
    const read = vi.fn(async () => ({ ...base }));
    dialog(vi.fn(), read);
    await waitFor(() => expect(read).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Checking/ })).toBeNull(),
    );
    expect(screen.queryByText(/isn't available for this invoice/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Collect payment' }),
    ).toBeNull();
  });

  it.each([
    ['PAID', 'REFUNDED'],
    // Settled by billing status alone, even if the stored status lagged.
    ['OPEN', 'REFUNDED'],
    ['PAID', 'PARTIALLY_REFUNDED'],
  ] as const)(
    'never offers collection on a %s / %s invoice',
    (status, billingStatus) => {
      const read = vi.fn(async () => collectable());
      dialog(vi.fn(), read, {
        status,
        billingStatus: billingStatus as BoothInvoice['billingStatus'],
        paidMinor: 0,
      });
      expect(read).not.toHaveBeenCalledWith(
        'BILLING',
        undefined,
        expect.objectContaining({ mode: 'AUTOMATIC_COLLECTION' }),
      );
      expect(
        screen.queryByRole('button', { name: /Collect payment|Checking/ }),
      ).toBeNull();
    },
  );

  it('lists Refunded in the invoice status filter', () => {
    render(
      <Billing
        data={{ ...base, invoices: [] }}
        run={vi.fn()}
        canManage={false}
      />,
    );
    const filter = screen.getByLabelText('Invoice status');
    expect(
      within(filter).getByRole('option', { name: 'Refunded' }),
    ).toHaveValue('REFUNDED');
  });
});

describe('Collection pills', () => {
  it.each([
    ['QUEUED', 'Processing'],
    ['REQUESTED', 'Processing'],
    ['PROCESSING', 'Processing'],
    ['CAPTURED', 'Processing'],
    ['SUCCEEDED', 'Successful'],
    ['COMPLETED', 'Successful'],
    ['FAILED', 'Declined'],
    ['CANCELED', 'Declined'],
    ['AUTHENTICATION_REQUIRED', 'Pending'],
    ['REVIEW', 'Pending'],
    ['RECONCILIATION_REQUIRED', 'Pending'],
    ['WAITING_FOR_APPROVAL', 'Pending'],
    ['SKIPPED', 'Skipped'],
    ['ELIGIBILITY_CHANGED', 'Skipped'],
    ['SOMETHING_NEW', 'Pending'],
  ])('maps %s to %s', (state, label) => {
    expect(collectionPill(state).label).toBe(label);
  });

  it('does not call a request Stripe rejected a decline', () => {
    expect(
      collectionPill('FAILED', 'AUTOMATIC_PROVIDER_REQUEST_REJECTED').label,
    ).toBe('Not collected');
  });

  it('labels ineligible reasons only when the label is true', () => {
    expect(ineligibleLabel('AUTHORIZATION_REQUIRED')).toBe('No card on file');
    expect(ineligibleLabel('ADDITIONAL_CHARGE_NOT_APPROVED')).toBe(
      'Approval required',
    );
    expect(ineligibleLabel('INVOICE_RECONCILIATION_REQUIRED')).toBe(
      'Needs review',
    );
    expect(ineligibleLabel('NO_MARKET_FEES_DUE')).toBeNull();
    expect(ineligibleLabel('SCHEDULED_PRIOR_ATTEMPT')).toBeNull();
  });
});
