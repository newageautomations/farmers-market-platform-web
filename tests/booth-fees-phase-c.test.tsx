import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  FinancialQuote,
  LegacyFinancialTerms as FinancialTerms,
  PublicApplication,
} from '@market/api';
import {
  FinancialAcceptanceCheck,
  FinancialTermsChanges,
  FinancialTermsSummary,
} from '@market/ui';
import { MarketApplication } from '../apps/storefront/src/components/MarketApplication';

/** Phase C: booth type choice, server-priced fee review and the Fees & Taxes / Terms & Conditions agreements. */
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const acceptance = {
  version: 'booth-fees-2026-12',
  feesText:
    'I agree to the booth fees, rental fees, online payment fee and taxes described in Fees & Taxes.',
  text: 'I have reviewed and agree to the booth fees, rental fees, payment terms, and other financial obligations described above. I understand that these obligations apply according to the stated terms if my participation is approved.',
  paymentAuthorization:
    'Accepting saves no payment method and authorizes no automatic charges.',
};
const application: PublicApplication = {
  marketId: 1,
  slug: 'season',
  name: 'Season application',
  versionId: 1,
  definition: {
    sections: ['Business'],
    occurrenceIds: [1, 2],
    rentalIds: [],
    boothCategoryIds: [11, 12],
    questions: [
      {
        id: 'business',
        section: 'Business',
        label: 'Business name',
        help: '',
        type: 'SHORT_TEXT',
        required: true,
        hidden: false,
        options: [],
        semantic: 'businessName',
      },
    ],
  },
  occurrences: [
    {
      id: 1,
      startsAt: '2026-12-12T15:00:00Z',
      endsAt: '2026-12-12T20:00:00Z',
      venue: 'Town square',
    },
    {
      id: 2,
      startsAt: '2026-12-19T15:00:00Z',
      endsAt: '2026-12-19T20:00:00Z',
      venue: 'Main street',
    },
  ],
  rentals: [],
  financialOffer: {
    categories: [
      {
        id: 11,
        name: 'Standard',
        description: '10 × 10 space',
        priceMinor: 4000,
        currency: 'USD',
        pricingBasis: 'PER_OCCURRENCE',
        spaceRequirements: '',
        widthFeet: 10,
        depthFeet: 10,
      },
      {
        id: 12,
        name: 'Free community table',
        description: '',
        priceMinor: 0,
        currency: 'USD',
        pricingBasis: 'PER_OCCURRENCE',
        spaceRequirements: '',
        widthFeet: null,
        depthFeet: null,
      },
    ],
    paymentTerms: 'Each confirmed date is invoiced separately.',
    dueDays: 7,
    cancellationTerms: 'Cancel at least 7 days before a date.',
    refundTerms: 'Refunds follow the market policy.',
    acceptance,
  },
};

function terms(perDateMinor = 4000): FinancialTerms {
  return {
    schema: 'market-booth-terms/v1',
    market: { id: 1, name: 'Boerne Farmers Market' },
    vendor: { id: 4, name: 'Verified Orchard' },
    application: { templateVersionId: 1, name: 'Season application' },
    currency: 'USD',
    occurrences: [
      {
        id: 1,
        startsAt: '2026-12-12T15:00:00Z',
        endsAt: '2026-12-12T20:00:00Z',
        venue: 'Town square',
      },
    ],
    lines: [
      {
        key: 'BOOTH',
        kind: 'BOOTH',
        sourceId: 11,
        sourceRevision: 1,
        name: 'Standard',
        description: '',
        basis: 'PER_OCCURRENCE',
        unitMinor: perDateMinor,
        quantity: 1,
        perOccurrenceMinor: perDateMinor,
        occurrenceIds: [1],
        totalMinor: perDateMinor,
      },
    ],
    totals: {
      oneTimeMinor: 0,
      perOccurrenceMinor: perDateMinor,
      occurrenceCount: 1,
      totalMinor: perDateMinor,
    },
    payment: {
      policyId: null,
      policyVersion: null,
      terms: 'Each confirmed date is invoiced separately.',
      dueDays: 7,
    },
    cancellation: {
      terms: 'Cancel at least 7 days before a date.',
      refundTerms: 'Refunds follow the market policy.',
    },
    onlinePaymentFee: {
      available: true,
      estimate: true,
      policy: 'invoice-fee/v1',
      assumption: 'card-2.9-30',
      description:
        'If you pay an invoice online by card, an online payment fee is added at payment.',
      perOccurrence: [
        {
          occurrenceId: 1,
          baseMinor: perDateMinor,
          feeMinor: 348,
          grossMinor: perDateMinor + 348,
        },
      ],
      totalFeeMinor: 348,
      totalGrossMinor: perDateMinor + 348,
    },
    tax: {
      treatment: 'NOT_APPLIED',
      description: 'No sales tax is added to these booth and rental fees.',
    },
    conditions: ['Dates the market does not confirm are not charged.'],
    acceptance,
  };
}
const hashA = 'a'.repeat(64);
const hashB = 'b'.repeat(64);
const quote = (
  role: FinancialQuote['acceptance'],
  contentHash = hashA,
  perDateMinor = 4000,
): FinancialQuote => ({
  terms: terms(perDateMinor),
  contentHash,
  acceptance: role,
});
const profile = {
  authenticated: true,
  principalId: '7',
  profile: { email: 'owner@test.invalid' },
  vendors: [{ id: 4, name: 'Verified Orchard', channelId: '35' }],
};

function mockServer(
  quotes: FinancialQuote[],
  submit: (count: number) => Response,
) {
  let quoted = 0,
    submitted = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (url === '/api/application-applicant')
      return new Response(JSON.stringify(profile));
    if (url === '/api/market-application-quote')
      return new Response(
        JSON.stringify(quotes[Math.min(quoted++, quotes.length - 1)]),
      );
    if (url === '/api/market-application') return submit(++submitted);
    return new Response(null, { status: 204 });
  });
}

async function reachBoothFees(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByLabelText(/Town square/));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.type(
    screen.getByLabelText('Business name (required)'),
    'Orchard Farm',
  );
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(
    await screen.findByRole('heading', { name: 'Booth & fees' }),
  ).toBeVisible();
  await user.click(screen.getByRole('radio', { name: /Standard/ }));
  await screen.findByText('Fees & Taxes');
}
/** The agreement dropdown whose summary names `title`. */
const dropdown = (title: string) =>
  screen.getByText(title).closest('details') as HTMLDetailsElement;
async function open(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.click(dropdown(title).querySelector('summary')!);
  await waitFor(() => expect(dropdown(title).open).toBe(true));
}
const bodies = (fetcher: ReturnType<typeof mockServer>, path: string) =>
  fetcher.mock.calls
    .filter(([url]) => url === path)
    .map(([, init]) => JSON.parse(String(init?.body)));

it('quotes the selection on the server and requires the owner’s agreement to both dropdowns', async () => {
  const fetcher = mockServer(
    [quote('OWNER')],
    () => new Response(JSON.stringify({ submissionId: 9 })),
  );
  const user = userEvent.setup();
  render(<MarketApplication application={application} />);
  await reachBoothFees(user);
  expect(bodies(fetcher, '/api/market-application-quote').at(-1)).toEqual({
    slug: 'season',
    versionId: 1,
    accountAnswer: 'YES',
    vendorId: 4,
    categoryId: 11,
    occurrenceIds: [1],
    rentals: [],
  });
  // Both dropdowns start closed, and nothing can be submitted until agreed.
  expect(dropdown('Fees & Taxes').open).toBe(false);
  expect(dropdown('Terms & Conditions').open).toBe(false);
  const submit = screen.getByRole('button', { name: 'Submit application' });
  expect(submit).toBeDisabled();
  expect(screen.getByText('Check both boxes to continue.')).toBeVisible();
  // Fees & Taxes: a price per market, the fee as a range, no totals or fee amounts.
  await open(user, 'Fees & Taxes');
  expect(screen.getByText('Price per market')).toBeVisible();
  expect(screen.getByText(/5% to approximately 9%/)).toBeVisible();
  expect(screen.getByText(/higher for smaller payments/)).toBeVisible();
  expect(screen.getByText(/No sales tax is added/)).toBeVisible();
  expect(screen.queryByText('Total market fees')).toBeNull();
  expect(screen.queryByText('$3.48')).toBeNull();
  expect(screen.queryByText(/If every invoice is paid online/)).toBeNull();
  expect(screen.queryByText(/platform fee/)).toBeNull();
  await open(user, 'Terms & Conditions');
  expect(screen.getByText(/Cancel at least 7 days/)).toBeVisible();
  expect(screen.getByText(/saves no payment method/)).toBeVisible();
  const fees = screen.getByRole('checkbox', {
    name: /I agree to the booth fees, rental fees, online payment fee and taxes/,
  });
  const accept = screen.getByRole('checkbox', {
    name: /I have reviewed and agree to the booth fees/,
  });
  expect(fees).not.toBeChecked();
  expect(accept).not.toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  await user.click(fees);
  expect(submit).toBeDisabled();
  await user.click(accept);
  expect(submit).toBeEnabled();
  await user.click(submit);
  await screen.findByRole('heading', { name: 'Application submitted' });
  expect(bodies(fetcher, '/api/market-application')[0].financial).toEqual({
    categoryId: 11,
    offerHash: hashA,
    accept: true,
    feesAccepted: true,
    termsAccepted: true,
    acceptanceVersion: acceptance.version,
  });
});

it('asks a team member to confirm review only and explains the owner must accept', async () => {
  const fetcher = mockServer(
    [quote('TEAM_MEMBER')],
    () => new Response(JSON.stringify({ submissionId: 9 })),
  );
  const user = userEvent.setup();
  render(<MarketApplication application={application} />);
  await reachBoothFees(user);
  expect(
    screen.queryByRole('checkbox', { name: /I have reviewed and agree/ }),
  ).toBeNull();
  expect(
    screen.getByText(/Only the business owner can accept booth fees/),
  ).toBeVisible();
  await user.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  const submit = screen.getByRole('button', { name: 'Submit application' });
  expect(submit).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: 'I have reviewed the Fees & Taxes.' }),
  );
  await user.click(
    screen.getByRole('checkbox', {
      name: 'I have reviewed the Terms & Conditions.',
    }),
  );
  await user.click(submit);
  await screen.findByRole('heading', { name: 'Application submitted' });
  expect(bodies(fetcher, '/api/market-application')[0].financial).toEqual({
    categoryId: 11,
    offerHash: hashA,
    accept: false,
    feesAccepted: true,
    termsAccepted: true,
  });
});

it('re-quotes changed fees and clears both agreements before a retry', async () => {
  const fetcher = mockServer(
    [quote('OWNER'), quote('OWNER', hashB, 4500)],
    (n) =>
      n === 1
        ? new Response(
            JSON.stringify({
              code: 'FINANCIAL_OFFER_CHANGED',
              message:
                'The booth fees or terms changed since you reviewed them.',
            }),
            { status: 400 },
          )
        : new Response(JSON.stringify({ submissionId: 9 })),
  );
  const user = userEvent.setup();
  render(<MarketApplication application={application} />);
  await reachBoothFees(user);
  await user.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  await user.click(
    screen.getByRole('checkbox', { name: /I agree to the booth fees/ }),
  );
  await user.click(
    screen.getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Submit application' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /booth fees or terms changed/,
  );
  await waitFor(() =>
    expect(bodies(fetcher, '/api/market-application-quote')).toHaveLength(2),
  );
  const fees = await screen.findByRole('checkbox', {
    name: /I agree to the booth fees/,
  });
  const accept = screen.getByRole('checkbox', {
    name: /I have reviewed and agree/,
  });
  await waitFor(() => expect(accept).not.toBeChecked());
  expect(fees).not.toBeChecked();
  expect(
    screen.getByRole('button', { name: 'Submit application' }),
  ).toBeDisabled();
  await open(user, 'Fees & Taxes');
  await waitFor(() =>
    expect(
      within(screen.getByRole('table', { name: 'Booth fees' })).getAllByText(
        '$45.00',
      ).length,
    ).toBeGreaterThan(0),
  );
  await user.click(fees);
  await user.click(accept);
  await user.click(screen.getByRole('button', { name: 'Submit application' }));
  await screen.findByRole('heading', { name: 'Application submitted' });
  expect(bodies(fetcher, '/api/market-application')[1].financial).toEqual(
    expect.objectContaining({ offerHash: hashB, accept: true }),
  );
});

it('renders a standalone summary, acceptance and amendment diff', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(
    <>
      <FinancialTermsSummary terms={terms()} />
      <FinancialAcceptanceCheck
        wording={acceptance}
        checked={false}
        onChange={changed}
      />
      <FinancialTermsChanges
        currency="USD"
        diff={{
          previousTotalMinor: 4000,
          proposedTotalMinor: 7000,
          differenceMinor: 3000,
          lines: [
            {
              key: 'BOOTH',
              name: 'Double',
              change: 'CHANGED',
              previousUnitMinor: 4000,
              proposedUnitMinor: 7000,
              previousQuantity: 1,
              proposedQuantity: 1,
              previousTotalMinor: 4000,
              proposedTotalMinor: 7000,
            },
          ],
          addedOccurrenceIds: [],
          removedOccurrenceIds: [],
          paymentTermsChanged: false,
          cancellationTermsChanged: false,
        }}
      />
    </>,
  );
  expect(screen.getByText('Boerne Farmers Market')).toBeVisible();
  expect(screen.getByText('Total market fees')).toBeVisible();
  expect(screen.getByText('+$30.00')).toBeVisible();
  const accept = screen.getByRole('checkbox', {
    name: /I have reviewed and agree/,
  });
  expect(accept).not.toBeChecked();
  await user.click(accept);
  expect(changed).toHaveBeenCalledWith(true);
});

it('discloses a positive maximum per market and omits a zero allowance', () => {
  const financial = terms();
  financial.scope = 'CONTINUING';
  financial.boothLimit = {
    flexibility: { kind: 'FIXED', value: 500 },
    allowanceMinor: 500,
    maximumBoothMinor: 4500,
    maximumPerOccurrenceMinor: 4500,
    description:
      'Your final booth fee may vary depending on your assigned location.',
  };
  const view = render(
    <FinancialTermsSummary terms={financial} pricing="per-market" />,
  );
  expect(screen.getByText('Possible location adjustment')).toBeVisible();
  expect(screen.getByText('Expected price per market')).toBeVisible();
  expect(screen.getByText('Maximum price per market')).toBeVisible();
  expect(screen.getByText('Up to $5.00')).toBeVisible();
  expect(screen.queryByText('Total market fees')).toBeNull();
  view.rerender(
    <FinancialTermsSummary
      terms={{
        ...financial,
        boothLimit: { ...financial.boothLimit, allowanceMinor: 0 },
      }}
      pricing="per-market"
    />,
  );
  expect(screen.queryByText('Possible location adjustment')).toBeNull();
  expect(screen.queryByText('Maximum booth price')).toBeNull();
  expect(screen.queryByText('Maximum price per market')).toBeNull();
  expect(
    screen.queryByText(/may vary depending on your assigned location/),
  ).toBeNull();
});

/** Phase D.1: automatic-payment markets require the owner's verified saved card before an accepting submission. */
const automaticQuote = (role: FinancialQuote['acceptance']): FinancialQuote => {
  const base = quote(role);
  return {
    ...base,
    terms: {
      ...base.terms,
      scope: 'CONTINUING',
      automaticPaymentLimits: {
        coverage: 'CONTINUING',
        occurrenceIds: [1],
        maximumPaymentsPerOccurrence: 1,
        collectionWindow: {
          opens: 'PARTICIPATION_CONFIRMED',
          closes: 'OCCURRENCE_START',
        },
        maximumBoothMinor: 4000,
        maximumMarketFeesMinor: 4000,
        maximumCardPaymentMinor: 4348,
        feePolicy: 'invoice-fee/v1',
        processingAssumption: 'card-2.9-30',
        taxPolicy: 'EXPLICIT_NO_FEE_TAX_TEST',
        description: 'At most one payment for each covered market date.',
      },
    },
  };
};

it('requires the owner’s verified card in automatic markets and sends it with the submission', async () => {
  const offers: Array<Record<string, unknown>> = [];
  let verified = false;
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url, init) => {
      if (url === '/api/application-applicant')
        return new Response(JSON.stringify(profile));
      if (url === '/api/market-application-quote')
        return new Response(JSON.stringify(automaticQuote('OWNER')));
      if (url === '/api/applicant-applications') {
        const body = JSON.parse(String(init?.body));
        offers.push(body);
        return new Response(
          JSON.stringify({
            canAuthorize: true,
            consentHash: 'c'.repeat(64),
            agreementHash: hashA,
            disclosure:
              'Boerne Farmers Market may collect eligible fees manually or automatically according to its configured payment schedule.',
            cardHolderConfirmation: 'I am authorized to use this card.',
            verified: verified
              ? {
                  attemptId: '11111111-2222-4333-8444-555555555555',
                  card: { brand: 'visa', last4: '4242' },
                }
              : null,
          }),
        );
      }
      if (url === '/api/market-application')
        return new Response(JSON.stringify({ submissionId: 9 }));
      return new Response(null, { status: 204 });
    });
  const user = userEvent.setup();
  const view = render(<MarketApplication application={application} />);
  await reachBoothFees(user);
  await user.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  await user.click(
    screen.getByRole('checkbox', { name: /I agree to the booth fees, rental/ }),
  );
  await user.click(
    screen.getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  // The card step appears only after the owner agrees, and blocks Submit until verified.
  expect(
    await screen.findByRole('region', { name: 'Automatic booth fee payment' }),
  ).toBeVisible();
  expect(
    screen.getByText(
      /manually or automatically according to its configured payment schedule/,
    ),
  ).toBeVisible();
  expect(
    await screen.findByRole('button', { name: 'Authorize a card' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Submit application' }),
  ).toBeDisabled();
  const offer = offers.at(-1)!;
  expect(offer.action).toBe('APPLICATION_PAYMENT_OFFER');
  const key = (offer.input as { submissionKey: string }).submissionKey;
  expect(key).toMatch(/^[0-9a-f-]{36}$/);
  expect(offer.input).toMatchObject({
    vendorId: 4,
    marketId: 1,
    categoryId: 11,
    occurrenceIds: [1],
    offerHash: hashA,
  });
  // A card verified earlier for these exact terms and this key is reused.
  verified = true;
  view.unmount();
  fetcher.mockClear();
  render(<MarketApplication application={application} />);
  await reachBoothFees(user);
  await user.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  await user.click(
    screen.getByRole('checkbox', { name: /I agree to the booth fees, rental/ }),
  );
  await user.click(
    screen.getByRole('checkbox', { name: /I have reviewed and agree/ }),
  );
  expect(await screen.findByText(/visa ending in 4242/)).toBeVisible();
  const submit = screen.getByRole('button', { name: 'Submit application' });
  await waitFor(() => expect(submit).toBeEnabled());
  await user.click(submit);
  await screen.findByRole('heading', { name: 'Application submitted' });
  const sent = bodies(fetcher, '/api/market-application')[0];
  expect(sent.financial.paymentSetupId).toBe(
    '11111111-2222-4333-8444-555555555555',
  );
  expect(sent.idempotencyKey).toBe(
    (offers.at(-1)!.input as { submissionKey: string }).submissionKey,
  );
});
