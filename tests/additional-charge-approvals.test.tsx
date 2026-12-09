import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  AdditionalChargeRequest,
  ApplicantApplicationsApi,
  MarketOperationsData,
  MarketOperationsApi,
} from '@market/api';
import { expect, it, vi } from 'vitest';
import {
  ManagerAdditionalCharges,
  VendorAdditionalCharges,
} from '../apps/admin/src/market/phase14/AdditionalCharges';
import { MembershipBoothFees } from '../apps/admin/src/market/phase14/MembershipBoothFees';

const request: AdditionalChargeRequest = {
  id: 37,
  marketId: 2,
  membershipId: 118,
  occurrenceId: 171,
  vendorId: 85,
  contentHash: 'reviewed-server-terms',
  createdAt: '2026-12-15T15:00:00Z',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  terms: {
    expense: {
      kind: 'CUSTOM',
      description: 'Electrical service',
      amountMinor: 2000,
    },
    marketName: 'Boerne Farmers Market',
    vendorName: 'Cypress Hollow Honey',
    startsAt: '2026-12-26T15:00:00Z',
    timezone: 'America/Chicago',
    agreementId: 21,
    authorizedBoothMinor: 4500,
    authorizedRentals: [],
    lines: [
      {
        description: 'Electrical service',
        quantity: 1,
        unitMinor: 2000,
        lineMinor: 2000,
        currency: 'USD',
      },
    ],
    paidMinor: 0,
    totalMinor: 2000,
    reason: 'Additional outlet for the stall',
    collectionCloses: null,
    quote: {
      currency: 'USD',
      base: 2000,
      eligible: 2000,
      fee: 194,
      feeTax: 0,
      gross: 2194,
      platform: 100,
      recovery: 94,
      policy: 'booth-invoice-sandbox-5pct-v1',
    },
    disclosure:
      'I approve these fees and authorize collection using my saved card.',
    disclosureVersion: 'market-additional-charge/v1',
  },
};

it('requires a reviewed server total before a manager sends a custom approval', async () => {
  const user = userEvent.setup();
  const command = vi.fn(async () => request);
  const api = {
    command,
    read: async () => ({
      additionalChargeContext: {
        enabled: true,
        membershipId: 118,
        timezone: 'America/Chicago',
        options: [
          {
            occurrenceId: 171,
            startsAt: request.terms.startsAt,
            boothMinor: 4500,
            maximumBoothMinor: 4500,
            currency: 'USD',
            rentals: [],
            issuedInvoices: [{ id: 239, status: 'PAID' }],
          },
        ],
      },
    }),
  } as unknown as MarketOperationsApi;
  render(
    <ManagerAdditionalCharges api={api} assignmentId={250} occurrenceId={171} />,
  );
  expect(
    await screen.findByRole('button', { name: 'Request permanent change' }),
  ).toBeVisible();
  await user.click(
    screen.getByRole('button', { name: 'Request one-time approval' }),
  );
  const form = screen.getByRole('dialog');
  await user.type(
    within(form).getByLabelText('Description'),
    'Electrical service',
  );
  await user.type(within(form).getByLabelText('Amount'), '20.00');
  await user.type(
    within(form).getByLabelText('Reason'),
    'Additional outlet for the stall',
  );
  await user.click(
    within(form).getByRole('button', { name: 'Review charges' }),
  );
  expect(command).toHaveBeenCalledTimes(1);
  expect(command.mock.calls[0]).toEqual([
    {
      action: 'PREVIEW_ADDITIONAL_CHARGE',
      data: expect.objectContaining({
        occurrenceId: 171,
        expense: request.terms.expense,
      }),
    },
  ]);
  expect(await within(form).findByText('$21.94')).toBeVisible();
  await user.click(
    within(form).getByRole('button', { name: 'Send to the owner' }),
  );
  expect(command.mock.calls[1]).toEqual([
    {
      action: 'SEND_ADDITIONAL_CHARGE',
      data: expect.objectContaining({
        contentHash: request.contentHash,
        confirm: true,
      }),
    },
  ]);
});

it('keeps request history and approval status on the manager membership without request actions', async () => {
  const user = userEvent.setup();
  const api = {
    read: async (
      section: string,
      _occurrenceId: number,
      input: { mode: string },
    ) =>
      section === 'BILLING' && input.mode === 'ADDITIONAL_CHARGES'
        ? {
            additionalChargeContext: {
              enabled: true,
              canProposePermanent: true,
              membershipId: 118,
              timezone: 'America/Chicago',
              options: [{ occurrenceId: 171 }],
            },
            additionalCharges: [request],
          }
        : {},
  } as unknown as MarketOperationsApi;
  const directory = {
    marketId: 2,
    paymentArrangement: { arrangement: 'AUTOMATIC_PAYMENTS' },
  } as MarketOperationsData;
  render(
    <MembershipBoothFees
      api={api}
      membership={{ id: '118', marketId: '2', vendorId: '85' }}
      directory={directory}
      canManage
      canCollectCards
      canReadInvoices
    />,
  );
  const historyButton = await screen.findByRole('button', {
    name: 'Additional charges (1)',
  });
  expect(
    screen.queryByRole('button', { name: 'Request one-time approval' }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Request permanent change' }),
  ).toBeNull();
  await user.click(historyButton);
  const history = screen.getByRole('dialog', { name: 'Additional charges' });
  expect(within(history).getByText('Pending approval')).toBeVisible();
  await user.click(within(history).getByRole('button', { name: 'Review' }));
  expect(
    screen.getByRole('button', { name: 'Withdraw request' }),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Revise request' })).toBeNull();
});

it('gives staff a read-only review and requires the owner to confirm the exact charge', async () => {
  const user = userEvent.setup();
  const command = vi.fn(async () => request);
  const api = { command } as unknown as ApplicantApplicationsApi;
  const renderFor = (canDecide: boolean) => (
    <VendorAdditionalCharges
      api={api}
      membershipId="118"
      vendorId="85"
      initial={{ requests: [request], canDecide }}
    />
  );
  const { rerender } = render(renderFor(false));
  await user.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  rerender(renderFor(true));
  const approve = screen.getByRole('button', { name: 'Approve' });
  expect(approve).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: request.terms.disclosure }),
  );
  await user.click(approve);
  expect(command).toHaveBeenCalledExactlyOnceWith(
    'ADDITIONAL_CHARGE_APPROVE',
    expect.objectContaining({
      requestId: 37,
      confirm: true,
      disclosureVersion: request.terms.disclosureVersion,
      contentHash: request.contentHash,
    }),
  );
});

it('opens the existing amendment dialog with the assigned price and explicit scope choices', async () => {
  const user = userEvent.setup();
  const command = vi.fn(async () => ({}));
  const read = vi.fn(async (section: string) =>
    section === 'BILLING'
      ? {
          additionalChargeContext: {
            enabled: true,
            canProposePermanent: true,
            membershipId: 118,
            timezone: 'America/Chicago',
            options: [
              {
                occurrenceId: 171,
                startsAt: request.terms.startsAt,
                boothMinor: 7000,
                maximumBoothMinor: 4500,
                currency: 'USD',
                rentals: [],
                issuedInvoices: [],
              },
            ],
          },
        }
      : {
          occurrences: [],
          membershipFinancial: {
            membershipId: 118,
            rentals: [],
            boothCategories: [
              {
                id: 1,
                status: 'ACTIVE',
                name: 'Standard',
                priceMinor: 4000,
                currency: 'USD',
              },
            ],
            financial: {
              paymentArrangementVersion: 1,
              current: {
                id: 21,
                terms: {
                  lines: [
                    { kind: 'BOOTH', sourceId: 1 },
                    { kind: 'RENTAL', sourceId: 6, quantity: 2, name: 'Table' },
                  ],
                  occurrences: [],
                  scope: 'CONTINUING',
                },
              },
            },
          },
        },
  );
  const api = { command, read } as unknown as MarketOperationsApi;
  render(
    <ManagerAdditionalCharges api={api} assignmentId={250} occurrenceId={171} />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Request permanent change' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Propose revised booth fees',
  });
  expect(within(dialog).getByLabelText('Proposed booth fee')).toHaveValue(
    '70.00',
  );
  expect(within(dialog).getByLabelText('Table')).toHaveValue(2);
  expect(within(dialog).getByLabelText('Apply this change to')).toHaveValue(
    'FUTURE',
  );
  expect(
    within(dialog).getByRole('option', {
      name: 'Current occurrence and future applicable occurrences',
    }),
  ).toBeEnabled();
  await user.click(
    within(dialog).getByRole('button', { name: 'Send to the owner' }),
  );
  expect(command).toHaveBeenCalledExactlyOnceWith({
    action: 'PROPOSE_MEMBERSHIP_FINANCIAL_TERMS',
    data: expect.objectContaining({
      expectedAgreementId: 21,
      rentals: [{ optionId: 6, quantity: 2 }],
      additionalCharge: expect.objectContaining({
        boothMinor: 7000,
        includesOccurrence: false,
        occurrenceId: 171,
      }),
    }),
  });
});

it('keeps automatic approval actions out of a manual-invoicing market', async () => {
  const read = vi.fn(async () => ({
    additionalChargeContext: { enabled: false, options: [] },
  }));
  const api = { read } as unknown as MarketOperationsApi;
  const { container } = render(
    <ManagerAdditionalCharges api={api} assignmentId={250} />,
  );
  await act(async () => void 0);
  expect(read).toHaveBeenCalledTimes(1);
  expect(container).toBeEmptyDOMElement();
});
