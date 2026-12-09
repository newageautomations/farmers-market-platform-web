import { render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { ApplicantApplicationsApi, FinancialTerms } from '@market/api';
import { agreementStatusLabel } from '@market/api';
import {
  ApplicationPaymentMethod,
  MembershipPaymentMethod,
} from '../apps/admin/src/vendor/MembershipPaymentMethod';

const stripe = vi.hoisted(() => {
  const confirm = vi.fn(async () => ({}));
  const destroy = vi.fn();
  const factory = vi.fn(() => ({
    confirmCardSetup: confirm,
    elements: () => ({
      create: () => ({
        destroy,
        mount: () => undefined,
        on: (_event: string, changed: (event: { complete: boolean }) => void) =>
          changed({ complete: true }),
      }),
    }),
  }));
  return { confirm, destroy, factory };
});
vi.mock('@market/ui/stripe-card', () => ({
  loadStripeSdk: async () => stripe.factory,
}));

it('requires both owner confirmations and waits for server verification before showing a saved card', async () => {
  const user = userEvent.setup();
  const terms: FinancialTerms = {
    schema: 'booth-financial-terms-v2',
    market: { id: 1, name: 'Juniper Grove' },
    vendor: { id: 2, name: 'Cedar Bend' },
    application: { templateVersionId: 3, name: 'Vendor application' },
    currency: 'USD',
    occurrences: [],
    lines: [],
    totals: {
      oneTimeMinor: 0,
      perOccurrenceMinor: 0,
      occurrenceCount: 0,
      totalMinor: 0,
    },
    payment: { policyId: null, policyVersion: null, terms: '', dueDays: null },
    cancellation: { terms: '', refundTerms: '' },
    onlinePaymentFee: {
      available: true,
      estimate: true,
      policy: 'fixture',
      assumption: 'fixture',
      description: 'Fixture payment fee',
      perOccurrence: [],
      totalFeeMinor: 0,
      totalGrossMinor: 0,
    },
    tax: { treatment: 'NOT_APPLIED', description: 'No tax' },
    conditions: [],
    acceptance: { version: '1', text: '', paymentAuthorization: '' },
  };
  const offer = {
    agreementHash: 'agreement',
    consentHash: 'payment',
    disclosure: 'I authorize Juniper Grove to charge my card.',
    cardHolderConfirmation: 'I am authorized to use this card.',
    terms,
  };
  let saved = false;
  const command = vi.fn(async (action: string) => {
    if (action === 'BOOTH_PAYMENT_READ')
      return {
        canManage: true,
        offer,
        current: saved
          ? {
              card: {
                brand: 'visa',
                last4: '4242',
                expMonth: 12,
                expYear: 2035,
              },
            }
          : null,
      };
    if (action === 'BOOTH_PAYMENT_START')
      return {
        status: 'IN_PROGRESS',
        attemptId: 'attempt',
        clientSecret: 'fixture-secret',
        publishableKey: 'pk_test_fixture',
        connectedAccount: 'acct_Express',
      };
    if (action === 'BOOTH_PAYMENT_FINISH') {
      saved = true;
      return { status: 'AUTHORIZED' };
    }
    if (action === 'BOOTH_PAYMENT_WITHDRAW') {
      saved = false;
      return { withdrawn: true };
    }
    throw new Error(action);
  });
  const authorized = vi.fn();
  const { container } = render(
    <MembershipPaymentMethod
      id="4"
      vendorId="2"
      agreementRevision={0}
      api={{ command } as unknown as ApplicantApplicationsApi}
      onAuthorized={authorized}
      collapsible
    />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Authorize payment method' }),
  );
  // Collapsible card: opened because no card is authorized yet.
  expect(container.querySelector('details')).toHaveProperty('open', true);
  const dialog = screen.getByRole('dialog', {
    name: 'Authorize a payment method',
  });
  const advance = within(dialog).getByRole('button', {
    name: 'Continue to secure card entry',
  });
  expect(advance).toBeDisabled();
  await user.click(
    within(dialog).getByRole('checkbox', { name: offer.disclosure }),
  );
  expect(advance).toBeDisabled();
  await user.click(
    within(dialog).getByRole('checkbox', {
      name: offer.cardHolderConfirmation,
    }),
  );
  await user.click(advance);
  expect(command).toHaveBeenCalledWith('BOOTH_PAYMENT_START', {
    vendorId: 2,
    membershipId: 4,
    authorize: true,
    cardHolder: true,
    consentHash: 'payment',
    agreementHash: 'agreement',
  });
  await user.click(
    await within(dialog).findByRole('button', {
      name: 'Save and authorize card',
    }),
  );
  expect(stripe.factory).toHaveBeenCalledWith('pk_test_fixture', {
    stripeAccount: 'acct_Express',
  });
  expect(stripe.confirm).toHaveBeenCalledOnce();
  expect(command).toHaveBeenCalledWith('BOOTH_PAYMENT_FINISH', {
    vendorId: 2,
    membershipId: 4,
    attemptId: 'attempt',
    consentHash: 'payment',
    agreementHash: 'agreement',
  });
  expect(
    await screen.findByText('Visa ending in 4242, expires 12/2035'),
  ).toBeVisible();
  expect(stripe.destroy).toHaveBeenCalledOnce();
  // The page re-reads the agreements the authorization activated.
  expect(authorized).toHaveBeenCalledOnce();
  // Closed, the heading summarizes the saved card.
  await user.click(screen.getByText('Payment method'));
  expect(
    container.querySelector('.application-detail-closed-summary'),
  ).toHaveTextContent('Visa ending in 4242, expires 12/2035');
  await user.click(screen.getByText('Payment method'));
  await user.click(
    screen.getByRole('button', { name: 'Stop automatic payments' }),
  );
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Stop automatic payments',
    }),
  );
  expect(
    await screen.findByText('Automatic payment authorization withdrawn.'),
  ).toBeVisible();
  expect(authorized).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/visa ending in 4242/i)).not.toBeInTheDocument();
});

it('renews changed terms with the saved card for an application-held authorization, without card entry', async () => {
  const user = userEvent.setup();
  stripe.factory.mockClear();
  const card = { brand: 'visa', last4: '4242', expMonth: 12, expYear: 2035 };
  let renewed = false;
  const command = vi.fn(
    async (action: string, input: Record<string, unknown>) => {
      // An application holds the authorization until its membership is verified.
      expect(input).toMatchObject({ submissionId: 9, vendorId: 2 });
      expect(input).not.toHaveProperty('membershipId');
      if (action === 'BOOTH_PAYMENT_READ')
        return {
          canManage: true,
          needsAttention: !renewed,
          renewable: !renewed,
          current: {
            version: renewed ? 2 : 1,
            card,
            authorizedAt: '2026-12-01T00:00:00Z',
            endReason: null,
          },
          offer: {
            agreementHash: 'agreement-v2',
            consentHash: 'consent-v2',
            disclosure:
              'Market: Boerne Farmers Market. Maximum per covered date: $43.48.',
            cardHolderConfirmation: 'I am authorized to use this card.',
          },
        };
      if (action === 'BOOTH_PAYMENT_RENEW') {
        expect(input).toMatchObject({
          consentHash: 'consent-v2',
          agreementHash: 'agreement-v2',
          authorize: true,
          cardHolder: true,
        });
        renewed = true;
        return { status: 'AUTHORIZED' };
      }
      throw new Error(action);
    },
  );
  render(
    <ApplicationPaymentMethod
      id="9"
      vendorId="2"
      agreementRevision={5}
      api={{ command } as unknown as ApplicantApplicationsApi}
    />,
  );
  expect(
    await screen.findByText(/Your booth fee terms changed\. Renew/),
  ).toBeVisible();
  expect(
    screen.getByText(/Authorizing a card does not make a payment/),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Renew authorization' }));
  const dialog = screen.getByRole('dialog', {
    name: 'Renew automatic payment authorization',
  });
  const renew = within(dialog).getByRole('button', {
    name: 'Renew with saved card',
  });
  expect(renew).toBeDisabled();
  await user.click(
    within(dialog).getByRole('checkbox', { name: /Maximum per covered date/ }),
  );
  await user.click(
    within(dialog).getByRole('checkbox', {
      name: 'I am authorized to use this card.',
    }),
  );
  await user.click(renew);
  expect(
    await screen.findByText('Automatic payment authorization renewed.'),
  ).toBeVisible();
  expect(stripe.factory).not.toHaveBeenCalled();
  expect(command).not.toHaveBeenCalledWith(
    'BOOTH_PAYMENT_START',
    expect.anything(),
  );
});

const autoOpenOffer = (agreementHash: string) => ({
  agreementHash,
  consentHash: `consent-${agreementHash}`,
  disclosure: 'I authorize Juniper Grove to charge my card.',
  cardHolderConfirmation: 'I am authorized to use this card.',
});

function AutoOpenHarness({
  hash,
  read,
}: {
  hash: string;
  read: () => Record<string, unknown>;
}) {
  // Mirrors MarketDetail: the accepted hash is held once, then cleared when handled.
  const [autoOpen, setAutoOpen] = useState<string | undefined>(hash);
  const command = vi.fn(async (action: string) => {
    if (action === 'BOOTH_PAYMENT_READ') return read();
    throw new Error(action);
  });
  return (
    <MembershipPaymentMethod
      id="4"
      vendorId="2"
      agreementRevision={1}
      api={{ command } as unknown as ApplicantApplicationsApi}
      autoOpen={autoOpen}
      onAutoOpenHandled={() => setAutoOpen(undefined)}
    />
  );
}

it('opens card setup once for just-accepted terms and does not reopen after the vendor closes it', async () => {
  const user = userEvent.setup();
  const read = vi.fn(() => ({
    canManage: true,
    offer: autoOpenOffer('accepted-v1'),
    current: null,
  }));
  render(<AutoOpenHarness hash="accepted-v1" read={read} />);
  const dialog = await screen.findByRole('dialog', {
    name: 'Authorize a payment method',
  });
  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  // The acceptance stands: the vendor can resume from the page without accepting again.
  expect(
    screen.getByRole('button', { name: 'Authorize payment method' }),
  ).toBeVisible();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('opens the saved-card renewal for revised terms when a verified card can be reused', async () => {
  render(
    <AutoOpenHarness
      hash="accepted-v2"
      read={() => ({
        canManage: true,
        needsAttention: true,
        renewable: true,
        current: {
          version: 1,
          card: { brand: 'visa', last4: '4242', expMonth: 12, expYear: 2035 },
          authorizedAt: '2026-12-01T00:00:00Z',
          endReason: null,
        },
        offer: autoOpenOffer('accepted-v2'),
      })}
    />,
  );
  expect(
    await screen.findByRole('dialog', {
      name: 'Renew automatic payment authorization',
    }),
  ).toBeVisible();
});

it('does not open for a stale offer that does not match the accepted terms', async () => {
  const read = vi.fn(() => ({
    canManage: true,
    offer: autoOpenOffer('older-terms'),
    current: null,
  }));
  render(<AutoOpenHarness hash="accepted-v3" read={read} />);
  expect(
    await screen.findByRole('button', { name: 'Authorize payment method' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('labels accepted terms by what still keeps them from taking effect', () => {
  expect(
    agreementStatusLabel({
      status: 'ACCEPTED',
      activation: { marketApproval: false, paymentAuthorization: true },
    }),
  ).toBe('Awaiting payment authorization');
  expect(
    agreementStatusLabel({
      status: 'ACCEPTED',
      activation: { marketApproval: true, paymentAuthorization: true },
    }),
  ).toBe('Accepted · awaiting approval and payment authorization');
  expect(
    agreementStatusLabel({
      status: 'ACCEPTED',
      activation: { marketApproval: true, paymentAuthorization: false },
    }),
  ).toBe('Accepted · awaiting approval');
  expect(agreementStatusLabel({ status: 'EFFECTIVE', activation: null })).toBe(
    'In effect',
  );
});
