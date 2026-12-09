import type {
  FinancialTermsPreview,
  PerUnitFinancialTerms,
  PerUnitTermsDiff,
} from '@market/api';

/** Phase G.3 per-unit financial terms shared by the frontend tests. */

export const rate = (
  key: string,
  kind: 'BOOTH' | 'RENTAL',
  name: string,
  marketUnitMinor: number,
  discountMinor = 0,
  maximumUnitMinor = marketUnitMinor - discountMinor,
) => ({
  key,
  kind,
  sourceId: Number(key.split(':')[1]),
  sourceRevision: 1,
  name,
  description: '',
  free: kind === 'BOOTH' && marketUnitMinor === 0,
  marketUnitMinor,
  discountMinor,
  unitMinor: marketUnitMinor - discountMinor,
  maximumUnitMinor,
});

export const terms: PerUnitFinancialTerms = {
  schema: 'market-financial-terms-v5',
  market: { id: 1, name: 'Boerne Farmers Market' },
  vendor: { id: 2, name: 'Hill Country Greens' },
  currency: 'USD',
  coverage: {
    scope: 'MARKET_WIDE',
    description:
      'These terms apply to all of your confirmed participation at this market.',
  },
  rates: [
    rate('BOOTH:1', 'BOOTH', 'Standard', 4000, 500, 4000),
    rate('BOOTH:2', 'BOOTH', 'Community table', 0),
    rate('RENTAL:3', 'RENTAL', 'Table', 1000),
  ],
  flexibility: { kind: 'FIXED', value: 500 },
  charges: {
    quantities: 'ACTUAL_ALLOCATIONS',
    payments: 'PER_OUTSTANDING_EXPENSE',
    description:
      'Prices are per booth and per rental item for each market date. There is no fixed total or payment count.',
  },
  payment: {
    policyId: 1,
    policyVersion: 1,
    terms: 'Pay each invoice by its due date.',
    dueDays: 7,
    collection: {
      method: 'MARKET_INITIATED',
      timing: 'The market may charge your saved card.',
    },
  },
  cancellation: {
    terms: 'Cancel 7 days ahead.',
    refundTerms: 'Refunds apply.',
  },
  onlinePaymentFee: {
    available: true,
    estimate: true,
    policy: 'p',
    assumption: 'a',
    description: 'Online payments typically include an additional fee.',
  },
  tax: { treatment: 'NOT_APPLIED', description: 'No sales tax is added.' },
  conditions: ['Your previous terms remain in effect until you accept.'],
  acceptance: {
    version: '2026-12-08-g3',
    text: 'I agree to the terms.',
    feesText: 'I agree to the prices.',
    paymentAuthorization: 'Accepting does not charge your card.',
  },
  transition: {
    fromSchema: 'booth-financial-terms-v4',
    description: 'These terms replace your previous booth fee agreement.',
  },
};

export const diff: PerUnitTermsDiff = {
  schema: 'PER_UNIT',
  initial: false,
  transition: {
    fromSchema: 'booth-financial-terms-v4',
    boothQuantity: 1,
    rentals: [{ name: 'Table', quantity: 2 }],
    maximumCardPaymentMinor: 6500,
    paymentsPerDate: 1,
    selectedDates: null,
  },
  rates: [
    {
      key: 'BOOTH:1',
      name: 'Standard',
      kind: 'BOOTH',
      change: 'INCREASED',
      previous: {
        marketUnitMinor: 4000,
        discountMinor: 0,
        unitMinor: 4000,
        maximumUnitMinor: 4000,
      },
      proposed: {
        marketUnitMinor: 4500,
        discountMinor: 0,
        unitMinor: 4500,
        maximumUnitMinor: 5000,
      },
    },
    {
      key: 'RENTAL:3',
      name: 'Table',
      kind: 'RENTAL',
      change: 'ADDED',
      previous: null,
      proposed: {
        marketUnitMinor: 1000,
        discountMinor: 0,
        unitMinor: 1000,
        maximumUnitMinor: 1000,
      },
    },
  ],
  flexibilityChanged: false,
  paymentTermsChanged: false,
  cancellationTermsChanged: false,
};

export const preview = (discountMinor = 500): FinancialTermsPreview => ({
  terms: {
    ...terms,
    rates: [
      rate(
        'BOOTH:1',
        'BOOTH',
        'Standard',
        4000,
        discountMinor,
        4500 - discountMinor,
      ),
      rate('BOOTH:2', 'BOOTH', 'Community table', 0),
      rate('RENTAL:3', 'RENTAL', 'Table', 1000),
    ],
  },
  contentHash: `hash-${discountMinor}`,
  diff,
  unchanged: false,
  expectedAgreementId: 9,
  pending: null,
  awaitingAuthorization: false,
  catalog: { booths: [], rentals: [] },
});
