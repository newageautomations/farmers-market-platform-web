import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  ApplicantApplicationsApi,
  ApplicationFinancial,
  MarketOperationsApi,
  MarketOperationsData,
  FinancialAgreementView,
} from '@market/api';
import { FinancialTermsChanges, FinancialTermsSummary } from '@market/ui';
import { FinancialTermsProposalDialog } from '../apps/admin/src/market/phase14/BoothFees';
import {
  type CheckPricingChange,
  PricingUpdateConfirmation,
  pricingUpdateAcknowledgment,
  usePricingConfirmation,
} from '../apps/admin/src/market/phase14/PricingUpdateConfirmation';
import { displayFlag } from '../apps/admin/src/market/VendorFlags';
import { MembershipBoothFees } from '../apps/admin/src/market/phase14/MembershipBoothFees';
import { VendorBoothFees } from '../apps/admin/src/vendor/application-booth-fees';
import { managerData } from './fixtures/market-dashboard-data';
import { AcceptFinancialTermsDialog } from '../apps/admin/src/vendor/AcceptFinancialTerms';
import { diff, preview, terms } from './fixtures/per-unit-terms';

/** Phase G.3: market-wide per-unit terms, the proposal dialog, the pricing acknowledgment and the yellow flag. */
afterEach(() => {
  vi.restoreAllMocks();
});

it('presents per-unit terms as prices per item without totals, quantities or payment limits', () => {
  render(
    <FinancialTermsSummary terms={terms} pricing="per-market" showScope />,
  );
  const table = screen.getByRole('table', { name: 'Booth and rental prices' });
  expect(within(table).getByText('Market price')).toBeVisible();
  expect(within(table).getByText('Your discount')).toBeVisible();
  expect(within(table).getByText('−$5.00')).toBeVisible();
  expect(within(table).getByText('$35.00')).toBeVisible();
  expect(within(table).getByText('Maximum price')).toBeVisible();
  expect(within(table).getAllByText('Free').length).toBeGreaterThan(0);
  expect(screen.getByText(/may vary by up to \$5\.00 per booth/)).toBeVisible();
  expect(screen.getByText('Replacing your previous terms')).toBeVisible();
  for (const legacy of [
    'Quantity',
    'Total market fees',
    'Maximum card payment per covered date',
    'Payments per covered date',
    'Market dates',
  ])
    expect(screen.queryByText(legacy)).toBeNull();
});

it('compares per-unit prices before and after and explains the replaced quantity limits', () => {
  render(
    <FinancialTermsChanges diff={diff} currency="USD" pricing="per-market" />,
  );
  expect(screen.getByText(/Price increase/)).toBeVisible();
  expect(screen.getByText('$45.00 (up to $50.00)')).toBeVisible();
  expect(screen.getByText(/Rental · New/)).toBeVisible();
  expect(
    screen.getByText(/Your previous terms covered 1 booth and 2 × Table/),
  ).toHaveTextContent(/more than one payment may be collected/i);
});

function PricingHarness({
  check,
  price,
}: {
  check: CheckPricingChange;
  price: number;
}) {
  const state = usePricingConfirmation(check, {
    kind: 'BOOTH',
    id: 1,
    priceMinor: price,
  });
  return (
    <>
      <PricingUpdateConfirmation state={state} />
      <button type="button" disabled={!state.ready}>
        Save
      </button>
      <output>{JSON.stringify(state.confirmation ?? null)}</output>
    </>
  );
}

it('requires an initially unchecked acknowledgment bound to the exact price, and resets it when the price changes', async () => {
  const user = userEvent.setup();
  const check = vi.fn(async (input: { priceMinor: number }) => ({
    kind: 'BOOTH' as const,
    id: 1,
    priceMinor: input.priceMinor,
    active: true,
    previousPriceMinor: 4000,
    previousName: 'Standard',
    qualifying: input.priceMinor > 4000,
    affectedVendors: input.priceMinor > 4000 ? 2 : 0,
    requiresConfirmation: input.priceMinor > 4000,
  }));
  const view = render(<PricingHarness check={check} price={4500} />);
  const box = await screen.findByRole('checkbox', {
    name: pricingUpdateAcknowledgment,
  });
  expect(box).not.toBeChecked();
  expect(
    screen.getByText(/sends updated financial terms to 2 vendors/),
  ).toBeVisible();
  expect(screen.getByText(/Price: \$40\.00 → \$45\.00\./)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await user.click(box);
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(
    screen.getByText('{"confirmed":true,"priceMinor":4500}'),
  ).toBeInTheDocument();
  view.rerender(<PricingHarness check={check} price={4600} />);
  const reset = await screen.findByRole('checkbox', {
    name: pricingUpdateAcknowledgment,
  });
  await waitFor(() => expect(reset).not.toBeChecked());
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  // A decrease asks for nothing.
  view.rerender(<PricingHarness check={check} price={3500} />);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled(),
  );
  expect(
    screen.queryByRole('checkbox', { name: pricingUpdateAcknowledgment }),
  ).toBeNull();
});

it('orders flags Red, Orange, derived yellow, Green, Unflagged', () => {
  expect(displayFlag('BLACK', 'DECLINED')).toBe('BLACK');
  expect(displayFlag('RED', 'AWAITING_ACCEPTANCE')).toBe('RED');
  expect(displayFlag('GREEN', 'AUTHORIZATION_REQUIRED')).toBe('YELLOW');
  expect(displayFlag('UNFLAGGED', 'DECLINED')).toBe('YELLOW');
  expect(displayFlag('GREEN', null)).toBe('GREEN');
  expect(displayFlag(undefined, null)).toBe('UNFLAGGED');
});

it('proposes financial terms from the catalog with per-item discounts and no quantity or date controls', async () => {
  const user = userEvent.setup();
  const load = vi.fn(
    async (input: { discounts?: Array<{ discountMinor: number }> }) =>
      preview(input.discounts?.[0]?.discountMinor ?? 500),
  );
  const onSend = vi.fn(async () => undefined);
  render(
    <FinancialTermsProposalDialog
      target={{ membershipId: 4 }}
      paymentArrangementVersion={2}
      preview={load}
      busy={false}
      error=""
      onClose={() => undefined}
      onSend={onSend}
    />,
  );
  const disclosure = await screen.findByText('Discounts', {
    selector: 'summary',
  });
  expect(disclosure.parentElement).not.toHaveAttribute('open');
  await user.click(disclosure);
  const discount = screen.getByRole('textbox', {
    name: 'Discount for Standard',
  });
  expect(discount).toHaveValue('5.00');
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.queryByText(/Market dates covered/)).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('radio')).toBeNull();
  await user.clear(discount);
  await user.type(discount, '7.50');
  const compare = screen.getByRole('table', {
    name: 'Financial terms changes',
  });
  expect(within(compare).getByText('$32.50 (up to $37.50)')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Review changes' })).toBeNull();
  await user.click(disclosure);
  await user.click(disclosure);
  expect(discount).toHaveValue('7.50');
  await user.click(screen.getByRole('button', { name: 'Send to the owner' }));
  expect(onSend).toHaveBeenCalledWith({
    action: 'PROPOSE_MEMBERSHIP_FINANCIAL_TERMS',
    data: {
      membershipId: 4,
      discounts: [{ key: 'BOOTH:1', discountMinor: 750 }],
      expectedContentHash: 'hash-750',
      expectedAgreementId: 9,
      effectiveAgreementId: undefined,
      reason: '',
      paymentArrangementVersion: 2,
    },
  });
});

const agreement = {
  id: 12,
  status: 'PROPOSED',
  contentHash: 'terms-hash',
  currency: 'USD',
  versionNumber: 2,
  terms,
} as unknown as FinancialAgreementView;

function cardApi(renew: () => Promise<unknown>) {
  const command = vi.fn(async (action: string) => {
    if (action === 'BOOTH_PAYMENT_PREVIEW')
      return {
        canManage: true,
        available: true,
        consentHash: 'consent',
        agreementHash: 'terms-hash',
        disclosure: 'I authorize the market to charge my saved card.',
        cardHolderConfirmation: 'I am authorized to use this card.',
        renewable: true,
        current: {
          card: { brand: 'visa', last4: '4242', expMonth: 4, expYear: 2040 },
        },
      };
    if (action === 'BOOTH_PAYMENT_RENEW') return renew();
    throw new Error(action);
  });
  return { command } as unknown as ApplicantApplicationsApi & {
    command: typeof command;
  };
}

it('accepts updated terms and authorizes the saved card as two separate steps in one dialog', async () => {
  const user = userEvent.setup();
  const api = cardApi(async () => ({ status: 'AUTHORIZED' }));
  const accepted = {
    ...agreement,
    status: 'ACCEPTED',
    activation: { marketApproval: false, paymentAuthorization: true },
  };
  const accept = vi.fn(async () => accepted as FinancialAgreementView);
  const onFinished = vi.fn();
  render(
    <AcceptFinancialTermsDialog
      api={api}
      holder={{ kind: 'membership', id: '4', vendorId: '2' }}
      agreement={agreement}
      accept={accept}
      onClose={() => undefined}
      onFinished={onFinished}
    />,
  );
  expect(
    await screen.findByText('Visa ending in 4242, expires 4/2040'),
  ).toBeVisible();
  const submit = screen.getByRole('button', { name: 'Accept and authorize' });
  expect(submit).toBeDisabled();
  await user.click(
    screen.getByRole('checkbox', { name: /charge my saved card/ }),
  );
  await user.click(
    screen.getByRole('checkbox', { name: /authorized to use this card/ }),
  );
  await user.click(submit);
  await waitFor(() => expect(onFinished).toHaveBeenCalled());
  expect(accept).toHaveBeenCalledTimes(1);
  expect(api.command).toHaveBeenCalledWith('BOOTH_PAYMENT_RENEW', {
    membershipId: 4,
    vendorId: 2,
    consentHash: 'consent',
    agreementHash: 'terms-hash',
    authorize: true,
    cardHolder: true,
  });
  expect(onFinished.mock.calls[0]![0].authorized).toBe(true);
});

it('keeps a saved acceptance when the card authorization fails and says the previous terms stay in effect', async () => {
  const user = userEvent.setup();
  const renew = vi
    .fn()
    .mockRejectedValueOnce(new Error('Temporary failure'))
    .mockResolvedValueOnce({ status: 'AUTHORIZED' });
  const api = cardApi(renew);
  const accepted = {
    ...agreement,
    status: 'ACCEPTED',
    activation: { marketApproval: false, paymentAuthorization: true },
  };
  const accept = vi.fn(async () => accepted as FinancialAgreementView);
  const onFinished = vi.fn();
  render(
    <AcceptFinancialTermsDialog
      api={api}
      holder={{ kind: 'membership', id: '4', vendorId: '2' }}
      agreement={agreement}
      accept={accept}
      onClose={() => undefined}
      onFinished={onFinished}
    />,
  );
  await screen.findByText('Visa ending in 4242, expires 4/2040');
  await user.click(
    screen.getByRole('checkbox', { name: /charge my saved card/ }),
  );
  await user.click(
    screen.getByRole('checkbox', { name: /authorized to use this card/ }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Accept and authorize' }),
  );
  expect(
    await screen.findByText(/Your acceptance has been saved/),
  ).toBeVisible();
  expect(accept).toHaveBeenCalledTimes(1);
  expect(onFinished).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Retry authorization' }));
  expect(accept).toHaveBeenCalledTimes(1);
  expect(onFinished).toHaveBeenCalledWith(
    expect.objectContaining({ authorized: true }),
  );
});

it('keeps historical application terms under the single current membership section', async () => {
  const financial: ApplicationFinancial = {
    arrangement: 'AUTOMATIC_PAYMENTS',
    paymentArrangementVersion: 1,
    proposalSubmissionId: null,
    booth: null,
    current: { ...agreement, id: 27, versionNumber: 4, status: 'EFFECTIVE' },
    pending: null,
    versions: [
      {
        ...agreement,
        id: 1,
        submissionId: 89,
        status: 'EFFECTIVE',
        events: [],
      },
      {
        ...agreement,
        id: 27,
        membershipId: 116,
        versionNumber: 4,
        status: 'EFFECTIVE',
        events: [],
      },
    ],
    invoices: [],
  };
  const directory: MarketOperationsData = {
    ...managerData(),
    marketId: 2,
    paymentArrangement: {
      arrangement: 'AUTOMATIC_PAYMENTS',
      version: 1,
      automaticAvailable: true,
    },
  };
  const read = vi.fn<MarketOperationsApi['read']>(
    async (_section, _id, input) => {
      if (input?.mode === 'FINANCIAL_TERMS_PREVIEW')
        return { ...directory, financialTermsPreview: preview() };
      return {
        ...directory,
        membershipFinancial: {
          membershipId: 116,
          vendorId: 86,
          verified: true,
          financial,
          boothCategories: [],
          rentals: [],
        },
      };
    },
  );
  render(
    <MembershipBoothFees
      api={{ read, command: vi.fn() } as unknown as MarketOperationsApi}
      membership={{ id: '116', marketId: '2', vendorId: '86' }}
      directory={directory}
      canManage
      canReadInvoices={false}
    />,
  );
  const propose = await screen.findByRole('button', {
    name: 'Propose financial terms',
  });
  expect(screen.getAllByRole('heading', { name: 'Booth fees' })).toHaveLength(
    1,
  );
  expect(screen.queryByText('Charges under the current terms')).toBeNull();
  await userEvent.click(propose);
  await waitFor(() =>
    expect(read).toHaveBeenCalledWith('APPLICATIONS', undefined, {
      mode: 'FINANCIAL_TERMS_PREVIEW',
      membershipId: 116,
    }),
  );
});

it('keeps a pending proposal and the effective agreement visible while history is closed', async () => {
  const user = userEvent.setup();
  const current: FinancialAgreementView = {
    ...agreement,
    id: 9,
    status: 'EFFECTIVE',
  };
  const changed = diff.rates[0]!;
  const same = diff.rates[1]!;
  const proposedDiff = {
    ...diff,
    transition: null,
    rates: [
      changed,
      { ...same, change: 'UNCHANGED' as const, previous: same.proposed },
    ],
  };
  render(
    <VendorBoothFees
      detail={{
        id: 116,
        definition: {
          occurrenceIds: [],
          rentalIds: [],
          questions: [],
          sections: [],
        },
        financial: {
          arrangement: 'AUTOMATIC_PAYMENTS',
          booth: null,
          current,
          pending: { ...agreement, diff: proposedDiff, awaitingOwner: true },
          versions: [{ ...current, id: 1, status: 'DECLINED', events: [] }],
          invoices: [],
        },
      }}
      api={cardApi(async () => ({ status: 'AUTHORIZED' }))}
      onChanged={() => undefined}
      membership
    />,
  );
  expect(
    screen.getByRole('heading', { name: /^Updated financial terms/ }),
  ).toBeVisible();
  const changes = screen.getByRole('table', {
    name: 'Financial terms changes',
  });
  expect(within(changes).getByText('Standard')).toBeVisible();
  expect(within(changes).queryByText('Table')).toBeNull();
  const unchanged = screen.getByText('Previous terms (unchanged)', {
    selector: 'summary',
  });
  expect(unchanged.parentElement).not.toHaveAttribute('open');
  await user.click(unchanged);
  expect(
    within(
      screen.getByRole('table', { name: 'Unchanged financial terms' }),
    ).getByText('Table'),
  ).toBeVisible();
  const history = screen.getByRole('button', {
    name: 'View agreement history',
  });
  expect(history).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText(/Agreement version .* Declined/)).not.toBeVisible();
  await user.click(history);
  expect(screen.getByText(/Agreement version .* Declined/)).toBeVisible();
});

it('keeps the entered discount and requires a second submission after a catalog change', async () => {
  const user = userEvent.setup();
  const load = vi.fn(
    async (input: { discounts?: Array<{ discountMinor: number }> }) =>
      preview(input.discounts?.[0]?.discountMinor ?? 500),
  );
  load.mockImplementationOnce(async () => preview());
  const changed = vi.fn(
    async (input: { discounts?: Array<{ discountMinor: number }> }) => {
      const data = preview(input.discounts?.[0]?.discountMinor ?? 500);
      return {
        ...data,
        terms: {
          ...data.terms,
          rates: data.terms.rates.map((rate) =>
            rate.key === 'BOOTH:1'
              ? {
                  ...rate,
                  marketUnitMinor: rate.marketUnitMinor + 100,
                  unitMinor: rate.unitMinor + 100,
                  maximumUnitMinor: rate.maximumUnitMinor + 100,
                }
              : rate,
          ),
        },
      };
    },
  );
  load.mockImplementationOnce(changed).mockImplementationOnce(changed);
  const send = vi.fn(async () => undefined);
  render(
    <FinancialTermsProposalDialog
      target={{ membershipId: 4 }}
      preview={load}
      onSend={send}
      onClose={() => undefined}
      busy={false}
      error=""
    />,
  );
  await user.click(
    await screen.findByText('Discounts', { selector: 'summary' }),
  );
  const discount = screen.getByRole('textbox', {
    name: 'Discount for Standard',
  });
  await user.clear(discount);
  await user.type(discount, '7.50');
  const submit = screen.getByRole('button', { name: 'Send to the owner' });
  await user.click(submit);
  expect(
    await screen.findByText(/Review the updated amounts and send again/),
  ).toBeVisible();
  expect(discount).toHaveValue('7.50');
  expect(send).not.toHaveBeenCalled();
  const changes = screen.getByRole('table', {
    name: 'Financial terms changes',
  });
  expect(within(changes).getByText('$33.50 (up to $38.50)')).toBeVisible();
  await user.click(submit);
  expect(send).toHaveBeenCalledTimes(1);
});
