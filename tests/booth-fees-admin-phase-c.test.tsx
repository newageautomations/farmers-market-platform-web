import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AppError, createApplicantApplicationsApi } from '@market/api';
import type {
  ApplicantApplicationDetail,
  ApplicantApplicationsApi,
  BoothPricingCategory,
  FinancialAgreementView,
  LegacyFinancialTerms as FinancialTerms,
  ApplicationOnboardingSummary,
  MarketOperationsApi,
  MarketOperationsData,
} from '@market/api';
import { ApplicationBuilder } from '../apps/admin/src/market/phase14/ApplicationBuilder';
import { SettingsWorkspace } from '../apps/admin/src/settings/SettingsWorkspace';
import { Rentals } from '../apps/admin/src/market/phase14/Rentals';
import { ApplicationBoothFees } from '../apps/admin/src/vendor/application-booth-fees';
import { managerData } from './fixtures/market-dashboard-data';
import { preview } from './fixtures/per-unit-terms';
import { fixtureContexts } from '../apps/admin/src/FixtureAdmin';
import { createFixtureMarketService } from '../apps/admin/src/market/fixture';
import { createFixtureVendorService } from '../apps/admin/src/vendor/fixture';
import { MarketVendors } from '../apps/admin/src/market/vendors';
import { ApplicationSubmissionDetail } from '../apps/admin/src/market/phase14/ApplicationSubmissionDetail';
import { MarketDetailPage } from '../apps/admin/src/vendor/MarketDetail';
import { VendorApplicationDetail } from '../apps/admin/src/vendor/application-detail';
import { financialAgreementUrgencies } from '../apps/admin/src/vendor/dashboard-data';

afterEach(() => window.history.replaceState(null, '', '/'));

/** Phase C manager booth pricing and the vendor owner's decision on proposed fees. */
const category = (
  id: number,
  name: string,
  priceMinor: number,
  status: BoothPricingCategory['status'] = 'ACTIVE',
): BoothPricingCategory => ({
  id,
  revision: 3,
  name,
  description: '',
  priceMinor,
  currency: 'USD',
  pricingBasis: 'PER_OCCURRENCE',
  spaceRequirements: '',
  widthFeet: null,
  depthFeet: null,
  status,
  sortOrder: id * 10,
  retiredAt: null,
});

const automatic = {
  arrangement: 'AUTOMATIC_PAYMENTS',
  version: 1,
  automaticAvailable: true,
} as const;
const manual = {
  arrangement: 'MANUAL_INVOICING',
  version: 0,
  automaticAvailable: true,
} as const;
const activeAgreement = {
  arrangement: automatic.arrangement,
  paymentArrangementVersion: automatic.version,
};

function pricingData() {
  return {
    ...managerData(),
    paymentArrangement: automatic,
    boothCategories: [
      category(1, 'Standard', 4000),
      category(2, 'Double', 7000),
      category(3, 'Free community table', 0),
      category(4, 'Old corner', 5000, 'RETIRED'),
    ],
    boothFinancialPolicy: {
      id: 8,
      versionNumber: 2,
      paymentTerms: 'Pay each invoice by its due date.',
      dueDays: 7,
      cancellationTerms: 'Cancel 7 days ahead.',
      refundTerms: 'Refunds per market policy.',
      createdAt: '2026-12-01T00:00:00Z',
    },
    boothFinancialDefaults: {
      paymentTerms: 'Default payment',
      cancellationTerms: 'Default cancellation',
      refundTerms: 'Default refunds',
    },
  };
}

it('lists booth types, warns that price changes spare accepted agreements and saves with revisions', async () => {
  const user = userEvent.setup();
  const run = vi.fn().mockResolvedValue({});
  render(
    <Rentals data={pricingData()} run={run} canManage tab="booth-pricing" />,
  );
  expect(
    screen.getByText(
      /Accepted booth fees still govern automatic payment eligibility/,
    ),
  ).toBeVisible();
  const table = screen.getByRole('table', { name: 'Booth types' });
  expect(within(table).getByText('Free')).toBeVisible();
  expect(within(table).getByText('Retired')).toBeVisible();
  expect(screen.getByText(/online payment fee at payment/)).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Edit Standard' }));
  const price = screen.getByLabelText('Price per market date (USD)');
  await user.clear(price);
  await user.type(price, '45.00');
  expect(
    screen.getByText(
      /Existing invoices and agreements keep their recorded amounts/,
    ),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Save booth type' }));
  expect(run).toHaveBeenCalledWith({
    action: 'SAVE_BOOTH_CATEGORY',
    id: 1,
    expectedRevision: 3,
    data: {
      details: expect.objectContaining({
        name: 'Standard',
        priceMinor: 4500,
        currency: 'USD',
        pricingBasis: 'PER_OCCURRENCE',
      }),
    },
  });

  await user.click(screen.getByRole('button', { name: 'Retire Double' }));
  await user.click(screen.getByRole('button', { name: 'Retire booth type' }));
  expect(run).toHaveBeenCalledWith({
    action: 'SAVE_BOOTH_CATEGORY',
    id: 2,
    expectedRevision: 3,
    data: { status: 'RETIRED' },
  });

  await user.click(screen.getByRole('button', { name: 'Move Double up' }));
  expect(run).toHaveBeenCalledWith({
    action: 'REORDER_BOOTH_CATEGORIES',
    data: { order: [2, 1, 3, 4] },
  });

  await user.click(screen.getByRole('button', { name: 'Save terms' }));
  expect(run).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'SAVE_BOOTH_FINANCIAL_POLICY',
      expectedRevision: 2,
      data: expect.objectContaining({ dueDays: 7 }),
    }),
  );
});

function agreement(
  status: FinancialAgreementView['status'],
  id: number,
  totalMinor: number,
): FinancialAgreementView {
  const full: FinancialTerms = {
    schema: 'market-booth-terms/v1',
    market: { id: 2, name: 'Boerne Farmers Market' },
    vendor: { id: 7, name: 'Orchard' },
    application: { templateVersionId: 1, name: 'Season' },
    currency: 'USD',
    occurrences: [],
    lines: [],
    totals: {
      oneTimeMinor: 0,
      perOccurrenceMinor: totalMinor / 2,
      occurrenceCount: 2,
      totalMinor,
    },
    payment: { policyId: 8, policyVersion: 2, terms: 'Pay', dueDays: 7 },
    cancellation: { terms: 'Cancel', refundTerms: 'Refund' },
    onlinePaymentFee: {
      available: true,
      estimate: true,
      policy: 'p',
      assumption: 'a',
      description: 'Online fee applies only when paying online.',
      perOccurrence: [],
      totalFeeMinor: 0,
      totalGrossMinor: 0,
    },
    tax: { treatment: 'NOT_APPLIED', description: 'No tax.' },
    conditions: [],
    acceptance: {
      version: 'booth-fees-2026-12',
      text: 'I have reviewed and agree to the booth fees.',
      feesText:
        'I agree to the booth fees, rental fees, online payment fee and taxes described in Fees & Taxes.',
      paymentAuthorization: 'none',
    },
  };
  return {
    id,
    submissionId: 4,
    vendorId: 7,
    versionNumber: id,
    previousAgreementId: null,
    origin: 'AMENDMENT',
    status,
    terms: full,
    contentHash: String(id).repeat(64).slice(0, 64),
    currency: 'USD',
    totalMinor,
    reason: 'Moved to a double booth',
    proposedAt: '2026-12-02T00:00:00Z',
    acceptedAt: status === 'EFFECTIVE' ? '2026-11-20T00:00:00Z' : null,
    acceptanceVersion: null,
    accepted: status === 'EFFECTIVE',
    statusChangedAt: '2026-12-02T00:00:00Z',
  };
}
function detail(role: 'OWNER' | 'TEAM_MEMBER'): ApplicantApplicationDetail {
  const current = agreement('EFFECTIVE', 1, 8000);
  const pending = {
    ...agreement('PROPOSED', 2, 14000),
    awaitingOwner: true as const,
    diff: {
      previousTotalMinor: 8000,
      proposedTotalMinor: 14000,
      differenceMinor: 6000,
      lines: [
        {
          key: 'BOOTH',
          name: 'Double',
          change: 'CHANGED' as const,
          previousUnitMinor: 4000,
          proposedUnitMinor: 7000,
          previousQuantity: 1,
          proposedQuantity: 1,
          previousTotalMinor: 8000,
          proposedTotalMinor: 14000,
        },
      ],
      addedOccurrenceIds: [],
      removedOccurrenceIds: [],
      paymentTermsChanged: false,
      cancellationTermsChanged: false,
    },
  };
  return {
    id: 4,
    definition: { sections: [], questions: [] },
    financial: {
      ...activeAgreement,
      booth: {
        categoryId: 1,
        name: 'Standard',
        priceMinor: 4000,
        currency: 'USD',
      },
      current,
      pending,
      versions: [],
      invoices: [],
    },
    financialAcceptance: {
      role,
      version: 'booth-fees-2026-12',
      text: 'I have reviewed and agree to the booth fees.',
      paymentAuthorization: 'Accepting saves no payment method.',
    },
  } as unknown as ApplicantApplicationDetail;
}

it('lets only the owner accept revised per-market fees after agreeing to both dropdowns', async () => {
  const user = userEvent.setup();
  const command = vi.fn().mockResolvedValue({});
  const api = { read: vi.fn(), command } as unknown as ApplicantApplicationsApi;
  const changed = vi.fn();
  const view = render(
    <ApplicationBoothFees
      detail={detail('OWNER')}
      api={api}
      onChanged={changed}
    />,
  );
  // Prices per market, never totals for the dates.
  expect(screen.getByText(/Your price is \$40\.00 per market/)).toBeVisible();
  expect(screen.getByText('Difference per market')).toBeVisible();
  expect(screen.getByText('+$30.00')).toBeVisible();
  expect(screen.queryByText('+$60.00')).toBeNull();
  expect(screen.queryByText(/Total/)).toBeNull();
  expect(
    screen.getByText(/stays in effect until the owner accepts/),
  ).toBeVisible();
  const acceptButton = screen.getByRole('button', {
    name: 'Accept booth fees',
  });
  expect(acceptButton).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: /I agree to the booth fees, rental/ }),
  );
  expect(acceptButton).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  expect(acceptButton).toBeEnabled();
  await user.click(acceptButton);
  expect(command).toHaveBeenCalledWith('ACCEPT_FINANCIAL_TERMS', {
    id: 4,
    agreementId: 2,
    contentHash: '2'.repeat(64),
    acceptanceVersion: 'booth-fees-2026-12',
    feesAccepted: true,
    termsAccepted: true,
  });
  expect(changed).toHaveBeenCalled();

  view.rerender(
    <ApplicationBoothFees
      detail={detail('TEAM_MEMBER')}
      api={api}
      onChanged={changed}
    />,
  );
  expect(
    screen.queryByRole('button', { name: 'Accept booth fees' }),
  ).toBeNull();
  expect(
    screen.getByText(/Only the business owner can accept or decline/),
  ).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByText('Terms & Conditions')).toBeVisible();
});

function onboarding(
  vendorId: number,
  href: string,
  consentVerified = true,
): ApplicationOnboardingSummary {
  return {
    platformVendorId: vendorId,
    membershipStatus: 'approved',
    consentVerified,
    steps: [
      {
        key: 'membership',
        label: 'Membership',
        state: 'Complete',
        detail: '',
        href,
      },
    ],
  };
}

it('shows the saved manager proposal before the detail read settles, then replaces and withdraws it on membership details', async () => {
  const user = userEvent.setup();
  const service = createFixtureMarketService({
    ...fixtureContexts.MARKET,
    permissions: [
      ...fixtureContexts.MARKET.permissions,
      'ReadOwnMarketApplications',
      'ManageOwnMarketApplications',
    ],
  });
  const { membership } = await service.relationshipDetail('12');
  const data = pricingData();
  const original = {
    ...data.submissions![0]!,
    id: 4,
    status: 'ACCEPTED',
    applicantVendorId: Number(membership.vendorId),
  };
  const href = `/market/vendors/memberships/${membership.id}`;
  const financial = detail('OWNER').financial!;
  const booth = {
    key: 'BOOTH',
    kind: 'BOOTH',
    sourceId: 1,
    sourceRevision: 1,
    name: 'Standard',
    description: '',
    basis: 'PER_OCCURRENCE',
    unitMinor: 3000,
    quantity: 1,
    perOccurrenceMinor: 3000,
    occurrenceIds: [101, 102],
    totalMinor: 6000,
  } satisfies FinancialTerms['lines'][number];
  const current = {
    ...financial.current!,
    terms: {
      ...financial.current!.terms,
      lines: [
        booth,
        {
          ...booth,
          key: 'RENTAL:1',
          kind: 'RENTAL' as const,
          name: 'Folding table',
          unitMinor: 1000,
          perOccurrenceMinor: 1000,
          totalMinor: 2000,
        },
      ],
    },
  };
  let projection: NonNullable<MarketOperationsData['submissionDetail']> = {
    ...original,
    financial: {
      ...activeAgreement,
      ...financial,
      current,
      pending: null,
      versions: [{ ...current, events: [] }],
    },
    boothCategories: data.boothCategories,
    onboarding: onboarding(Number(membership.vendorId), `${href}?channel=1`),
  };
  const newer = { ...original, id: 7 };
  const unrelated = { ...original, id: 8, applicantVendorId: 12345 };
  let blockRead = false;
  let release = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = vi.fn<MarketOperationsApi['read']>(
    async (section, _date, input) => {
      if (section === 'DIRECTORY')
        return { ...data, submissions: [original, newer, unrelated] };
      if (input?.mode === 'FINANCIAL_TERMS_PREVIEW')
        return {
          ...data,
          financialTermsPreview: {
            ...preview(0),
            // The server names the version a new proposal replaces.
            expectedAgreementId: command.mock.calls.length
              ? proposed.id
              : current.id,
          },
        };
      if (input?.mode !== 'DETAIL') throw new Error('Unexpected read');
      if (input.submissionId === 7)
        return {
          ...data,
          submissionDetail: {
            ...projection,
            ...newer,
            onboarding: onboarding(
              Number(membership.vendorId),
              '/market/vendors/memberships/999',
            ),
          },
        };
      if (blockRead) await delayed;
      return { ...data, submissionDetail: projection };
    },
  );
  const proposed = {
    ...financial.pending!,
    reason: 'First membership proposal',
  };
  const replacement = { ...proposed, id: 3, reason: 'Replacement proposal' };
  const command = vi
    .fn<MarketOperationsApi['command']>()
    .mockResolvedValueOnce(proposed)
    .mockResolvedValueOnce(replacement)
    .mockResolvedValueOnce({ ...replacement, status: 'VOID' });
  service.phase14 = { read, command, vendorAssignments: vi.fn() };
  window.history.replaceState(null, '', href);
  const view = render(<MarketVendors service={service} id={membership.id} />);
  const panel = await screen.findByRole('region', { name: 'Booth fees' });
  expect(
    within(panel).getByRole('heading', { name: 'Booth fees' }).parentElement,
  ).toHaveTextContent('In effect');
  expect(
    within(panel).getByText(/\$30\.00 booth fee per market/),
  ).toBeVisible();
  expect(within(panel).getByText('Agreement history (1)')).toBeVisible();
  expect(
    read.mock.calls.some(
      ([, , input]) => input?.mode === 'DETAIL' && input.submissionId === 8,
    ),
  ).toBe(false);
  blockRead = true;
  async function propose(name: string, reason: string) {
    await user.click(within(panel).getByRole('button', { name }));
    const dialog = screen.getByRole('dialog', {
      name: 'Propose financial terms',
    });
    await user.type(
      await within(dialog).findByLabelText(/Reason shown/),
      reason,
    );
    const send = within(dialog).getByRole('button', {
      name: 'Send to the owner',
    });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
  }
  await propose('Propose financial terms', proposed.reason);
  const pendingPanel = await within(panel).findByRole('region', {
    name: 'Revised fees',
  });
  expect(
    within(pendingPanel).getByText(/First membership proposal/),
  ).toBeVisible();
  expect(
    within(panel).getByText(/current agreement remains in effect/i),
  ).toBeVisible();
  const proposedTerms = within(panel).getByText('Proposed fees and terms');
  await user.click(proposedTerms);
  expect(
    within(proposedTerms.closest('details')!).getByText('Agreement scope'),
  ).toBeVisible();
  expect(
    within(proposedTerms.closest('details')!).getByText('Payment timing'),
  ).toBeVisible();
  expect(command).toHaveBeenLastCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        submissionId: 4,
        expectedAgreementId: current.id,
      }),
    }),
  );
  await propose('Replace proposal', replacement.reason);
  expect(within(panel).getByText(/Replacement proposal/)).toBeVisible();
  expect(command).toHaveBeenLastCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ expectedAgreementId: proposed.id }),
    }),
  );
  await user.click(
    within(panel).getByRole('button', { name: 'Withdraw proposal' }),
  );
  await user.click(
    within(
      screen.getByRole('dialog', { name: 'Withdraw proposed fees?' }),
    ).getByRole('button', { name: 'Withdraw proposal' }),
  );
  expect(command).toHaveBeenLastCalledWith({
    action: 'WITHDRAW_FINANCIAL_PROPOSAL',
    data: { agreementId: replacement.id },
  });
  expect(within(panel).queryByText(/Replacement proposal/)).toBeNull();
  projection = {
    ...projection,
    financial: {
      ...activeAgreement,
      ...projection.financial!,
      versions: [
        { ...current, events: [] },
        { ...replacement, status: 'VOID', events: [] },
      ],
    },
  };
  release();
  expect(await within(panel).findByText('Agreement history (2)')).toBeVisible();
  const accepted = {
    ...replacement,
    status: 'EFFECTIVE' as const,
    accepted: true,
  };
  projection = {
    ...projection,
    financial: { ...projection.financial!, current: accepted },
  };
  fireEvent(window, new Event('focus'));
  expect(await within(panel).findByText('$70.00 per market')).toBeVisible();
  view.unmount();

  window.history.replaceState(null, '', '/market/application-submissions/4');
  render(
    <ApplicationSubmissionDetail
      api={service.phase14}
      id={4}
      run={command}
      canManage
      canConfirmDates={false}
      canBilling={false}
      canRequestDocuments={false}
    />,
  );
  const applicationPanel = await screen.findByRole('region', {
    name: 'Booth fees',
  });
  expect(within(applicationPanel).getByText('$70.00 per market')).toBeVisible();
  expect(
    within(applicationPanel).getByRole('button', {
      name: 'Propose financial terms',
    }),
  ).toBeEnabled();
});

async function vendorMembership(role: 'OWNER' | 'TEAM_MEMBER') {
  const service = createFixtureVendorService(fixtureContexts.VENDOR);
  const membership = (await service.memberships())[0]!;
  const vendorId = Number(membership.vendorId);
  const href = `/vendor/markets/${membership.id}`;
  const base = detail(role);
  const numbered = {
    ...base,
    name: 'Season application',
    marketId: Number(membership.marketId),
    vendorId,
    vendorChannelId: '151',
    status: 'ACCEPTED',
    dates: [],
    rentalRequests: [],
    history: [],
    answers: {},
    marketName: membership.market.name,
  };
  const current = base.financial!.current!;
  const pending = base.financial!.pending!;
  const agreement = {
    ...numbered,
    financial: {
      ...activeAgreement,
      ...base.financial!,
      versions: [
        { ...current, events: [] },
        { ...pending, events: [] },
      ],
    },
    onboarding: onboarding(vendorId, `${href}?channel=151`),
  } satisfies ApplicantApplicationDetail;
  const candidates = [
    agreement,
    {
      ...agreement,
      id: 5,
      onboarding: onboarding(vendorId, '/vendor/markets/999'),
    },
    { ...agreement, id: 6, vendorId: 12345 },
    { ...agreement, id: 7, onboarding: onboarding(vendorId, href, false) },
    { ...agreement, id: 8, marketId: 12345 },
  ];
  let state = agreement;
  const command = vi.fn();
  // Use the unchanged GraphQL command and transport to exercise the credentials error.
  const api = createApplicantApplicationsApi(
    {
      endpoint: 'http://localhost/admin-api',
      fetch: async (_url, init) => {
        const { variables } = JSON.parse(String(init?.body));
        // Phase D.1: no membership-backed series for this application-backed membership.
        if (variables.action === 'MEMBERSHIP_FINANCIAL_READ')
          return Response.json({
            data: { applicantApplicationCommand: null },
          });
        if (variables.action) return command(variables.action, variables.input);
        const { id, vendorId: requestedVendor } = variables.input;
        expect(requestedVendor).toBe(vendorId);
        const result = id
          ? id === agreement.id
            ? state
            : candidates.find((row) => row.id === id)
          : {
              drafts: [],
              automaticPaymentMarketIds: [agreement.marketId],
              items: candidates.map((row) => ({
                ...row,
                marketId: agreement.marketId,
                hasFinancialAgreement: true,
              })),
              totalItems: candidates.length,
            };
        return Response.json({ data: { applicantApplications: result } });
      },
    },
    'admin',
  );
  service.applications = api;
  return {
    service,
    api,
    membership,
    command,
    agreement,
    current,
    pending,
    save: (financial: typeof agreement.financial) => {
      state = { ...state, financial };
    },
  };
}

it('requires both confirmations and fresh owner authentication from vendor membership details', async () => {
  const user = userEvent.setup();
  const { service, membership, command, agreement, pending, save } =
    await vendorMembership('OWNER');
  command.mockResolvedValueOnce(
    Response.json({
      errors: [{ extensions: { code: 'FINANCIAL_RECENT_SIGN_IN_REQUIRED' } }],
    }),
  );
  command.mockImplementationOnce(() => {
    save({
      ...agreement.financial,
      current: { ...pending, status: 'EFFECTIVE', accepted: true },
      pending: null,
    });
    return Response.json({ data: { applicantApplicationCommand: pending } });
  });
  render(<MarketDetailPage service={service} id={membership.id} />);
  const panel = await screen.findByRole('region', {
    name: 'Booth fees and agreements',
  });
  expect(screen.getAllByText('Revised booth fees')).toHaveLength(1);
  expect(
    within(panel).getByText(/Your price is \$40\.00 per market/),
  ).toBeVisible();
  const accept = within(panel).getByRole('button', {
    name: 'Accept booth fees',
  });
  expect(accept).toBeDisabled();
  for (const title of ['Fees & Taxes', 'Terms & Conditions']) {
    expect(
      within(panel).getByText(title).closest('details'),
    ).not.toHaveAttribute('open');
  }
  await user.click(
    within(panel).getByRole('checkbox', { name: /I agree to the booth fees/ }),
  );
  expect(accept).toBeDisabled();
  await user.click(
    within(panel).getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  await user.click(accept);
  expect(await within(panel).findByText(/Sign in again/i)).toBeVisible();
  expect(within(panel).getByText('Revised booth fees')).toBeVisible();
  await user.click(accept);
  await waitFor(() =>
    expect(within(panel).queryByText('Revised booth fees')).toBeNull(),
  );
  expect(
    within(panel).getByText(/Your price is \$70\.00 per market/),
  ).toBeVisible();
  expect(command).toHaveBeenLastCalledWith('ACCEPT_FINANCIAL_TERMS', {
    id: 4,
    agreementId: pending.id,
    contentHash: pending.contentHash,
    acceptanceVersion: pending.terms.acceptance.version,
    feesAccepted: true,
    termsAccepted: true,
  });
});

it('opens payment authorization only after automatic-payment terms are accepted and saved', async () => {
  const user = userEvent.setup();
  const { service, membership, command, agreement, pending, save } =
    await vendorMembership('OWNER');
  const accepted = {
    ...pending,
    status: 'ACCEPTED' as const,
    accepted: true,
    activation: { marketApproval: false, paymentAuthorization: true },
    terms: {
      ...(pending.terms as FinancialTerms),
      automaticPaymentLimits: {
        coverage: 'CONTINUING' as const,
        occurrenceIds: [],
      },
    },
  };
  let acceptCalls = 0;
  command.mockImplementation(async (action: string) => {
    if (action === 'BOOTH_PAYMENT_READ')
      return Response.json({
        data: {
          applicantApplicationCommand: {
            canManage: true,
            current: null,
            offer: {
              agreementHash: pending.contentHash,
              consentHash: 'consent',
              disclosure: 'I authorize the market to charge my card.',
              cardHolderConfirmation: 'I am authorized to use this card.',
            },
          },
        },
      });
    if (action === 'ACCEPT_FINANCIAL_TERMS' && acceptCalls++ === 0)
      return Response.json({
        errors: [{ extensions: { code: 'FINANCIAL_RECENT_SIGN_IN_REQUIRED' } }],
      });
    if (action === 'ACCEPT_FINANCIAL_TERMS') {
      save({ ...agreement.financial, current: accepted, pending: null });
      return Response.json({ data: { applicantApplicationCommand: accepted } });
    }
    throw new Error(action);
  });
  render(<MarketDetailPage service={service} id={membership.id} />);
  const panel = await screen.findByRole('region', {
    name: 'Booth fees and agreements',
  });
  await user.click(
    within(panel).getByRole('checkbox', { name: /I agree to the booth fees/ }),
  );
  await user.click(
    within(panel).getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  const accept = within(panel).getByRole('button', {
    name: 'Accept booth fees',
  });
  await user.click(accept);
  // A failed acceptance never opens the payment dialog.
  expect(await within(panel).findByText(/Sign in again/i)).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(accept);
  expect(
    await screen.findByRole('dialog', { name: 'Authorize a payment method' }),
  ).toBeVisible();
  expect(
    within(panel).getAllByText('Awaiting payment authorization').length,
  ).toBeGreaterThan(0);
});

it('lets an owner decline from membership while staff can review the old deep link without owner controls', async () => {
  const user = userEvent.setup();
  const owner = await vendorMembership('OWNER');
  owner.command.mockImplementationOnce(() => {
    owner.save({ ...owner.agreement.financial, pending: null });
    return Response.json({
      data: {
        applicantApplicationCommand: { ...owner.pending, status: 'DECLINED' },
      },
    });
  });
  const view = render(
    <MarketDetailPage service={owner.service} id={owner.membership.id} />,
  );
  await user.click(await screen.findByRole('button', { name: 'Decline' }));
  await user.click(
    within(
      screen.getByRole('dialog', { name: 'Decline booth fees?' }),
    ).getByRole('button', { name: 'Decline booth fees' }),
  );
  expect(
    await screen.findByText('You declined these booth fees.'),
  ).toBeVisible();
  expect(owner.command).toHaveBeenCalledWith('DECLINE_FINANCIAL_TERMS', {
    id: 4,
    agreementId: owner.pending.id,
    contentHash: owner.pending.contentHash,
    reason: '',
  });
  expect(screen.getByText(/Your price is \$40\.00 per market/)).toBeVisible();
  view.unmount();

  const staff = await vendorMembership('TEAM_MEMBER');
  const membershipView = render(
    <MarketDetailPage service={staff.service} id={staff.membership.id} />,
  );
  expect(await screen.findByText(/Only the business owner/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Accept booth fees|^Decline$/ }),
  ).toBeNull();
  expect(staff.command).not.toHaveBeenCalled();
  membershipView.unmount();

  const [urgent, unlinked] = financialAgreementUrgencies(
    [
      {
        id: 2,
        submissionId: 4,
        membershipId: Number(staff.membership.id),
        marketName: 'Boerne',
      },
      { id: 3, submissionId: 5, membershipId: null, marketName: 'Boerne' },
    ],
    '151',
  );
  expect(urgent?.href).toBe(
    `/vendor/markets/${staff.membership.id}?channel=151#booth-fees`,
  );
  expect(unlinked?.href).toBe('/vendor/applications/5?channel=151#booth-fees');
  window.history.replaceState(
    null,
    '',
    '/vendor/applications/4?channel=151&account=1&section=booth-fees#booth-fees',
  );
  render(
    <VendorApplicationDetail
      api={staff.api}
      id={4}
      vendorId={staff.agreement.vendorId}
    />,
  );
  expect(await screen.findByText(/Only the business owner/)).toBeVisible();
  expect(document.getElementById('booth-fees')).toHaveTextContent(
    'Revised booth fees',
  );
});

it('omits financial panels for a manual membership', async () => {
  const { service, membership } = await vendorMembership('OWNER');
  service.applications!.read = vi.fn(async () => ({
    drafts: [],
    items: [],
    totalItems: 0,
  })) as ApplicantApplicationsApi['read'];
  render(<MarketDetailPage service={service} id={membership.id} />);
  await screen.findByRole('heading', { name: membership.market.name });
  expect(
    screen.queryByRole('region', { name: 'Booth fees and agreements' }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Accept booth fees' }),
  ).toBeNull();
});

it('does not expose agreements when the selected business cannot read the membership', async () => {
  const { service, membership } = await vendorMembership('OWNER');
  service.membership = vi.fn().mockRejectedValue(new AppError('forbidden'));
  render(<MarketDetailPage service={service} id={membership.id} />);
  expect(
    await screen.findByText('You do not have access to this area.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('region', { name: 'Booth fees and agreements' }),
  ).toBeNull();
});

it('reads and switches the same versioned setting from payments and the builder', async () => {
  const user = userEvent.setup();
  let saved: import('@market/api').MarketPaymentArrangement = manual;
  const data = () => ({ ...pricingData(), paymentArrangement: saved });
  const command = vi.fn(async () => {
    saved = automatic;
    return saved;
  });
  const read = vi.fn(async () => data());
  const api = { command, read } as unknown as MarketOperationsApi;
  const context = {
    ...fixtureContexts.MARKET,
    permissions: [
      ...fixtureContexts.MARKET.permissions,
      'ReadOwnMarketApplications',
      'ManageOwnMarketApplications',
    ],
  } satisfies typeof fixtureContexts.MARKET;
  const market = createFixtureMarketService(context);
  market.phase14 = api;
  const settings = render(
    <SettingsWorkspace
      path="/market/settings/payments"
      context={context}
      market={market}
    />,
  );
  const option = await screen.findByRole('radio', {
    name: 'Automatic payments',
  });
  expect(screen.getByRole('radio', { name: 'Manual invoicing' })).toBeChecked();
  expect(screen.queryByText('When should vendors pay?')).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Save payment arrangement' }),
  ).toBeDisabled();
  await user.click(option);
  // Phase D.1: two arrangements only; no collection timing is offered.
  expect(screen.queryByText('When should vendors pay?')).toBeNull();
  expect(screen.queryByRole('spinbutton')).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Save payment arrangement' }),
  );
  const confirmation = screen.getByRole('dialog', {
    name: 'Switch to automatic payments?',
  });
  expect(within(confirmation).getByText(/entire market/)).toBeVisible();
  expect(command).not.toHaveBeenCalled();
  await user.click(
    within(confirmation).getByRole('button', { name: 'Confirm change' }),
  );
  await waitFor(() =>
    expect(command).toHaveBeenCalledWith({
      action: 'SAVE_PAYMENT_ARRANGEMENT',
      expectedRevision: 0,
      data: {
        arrangement: 'AUTOMATIC_PAYMENTS',
        confirm: true,
      },
    }),
  );
  expect(read).toHaveBeenCalledWith('PAYMENT_ARRANGEMENT');
  settings.unmount();

  const template = data().templates?.[0];
  render(
    <ApplicationBuilder
      templateId={template?.id}
      data={data()}
      run={command}
      canManage
    />,
  );
  expect(
    screen.getByRole('radio', { name: 'Automatic payments' }),
  ).toBeChecked();
  expect(
    screen.queryByRole('radio', { name: 'Before each market date' }),
  ).toBeNull();
  expect(screen.getByText('Booth types and fees')).toBeVisible();
});

it('exposes booth types and rental equipment without automatic financial policy in manual mode', async () => {
  render(
    <Rentals
      data={{ ...pricingData(), paymentArrangement: manual }}
      run={vi.fn()}
      canManage
      tab="booth-pricing"
    />,
  );
  expect(screen.getByRole('heading', { name: 'Booth pricing' })).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Rental equipment' }),
  ).toHaveAttribute('href', '/market/rentals');
  expect(screen.getByRole('table', { name: 'Booth types' })).toBeVisible();
  expect(
    screen.queryByLabelText('Allow flexibility in booth pricing'),
  ).toBeNull();
});

it('shows historical booth terms by explicit application link in manual mode', async () => {
  const { api, agreement, save } = await vendorMembership('OWNER');
  save({
    ...agreement.financial,
    arrangement: manual.arrangement,
    current: null,
    pending: null,
  });
  const view = render(
    <VendorApplicationDetail api={api} id={4} vendorId={agreement.vendorId} />,
  );
  await screen.findByRole('region', { name: 'Application overview' });
  expect(screen.queryByRole('region', { name: 'Booth fees' })).toBeNull();
  view.unmount();

  window.history.replaceState(
    null,
    '',
    '/vendor/applications/4?section=agreement-history',
  );
  render(
    <VendorApplicationDetail api={api} id={4} vendorId={agreement.vendorId} />,
  );
  expect(
    await screen.findByRole('region', { name: 'Historical booth agreements' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Accept booth fees' }),
  ).toBeNull();
});
