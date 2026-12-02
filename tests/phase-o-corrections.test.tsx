import { readFileSync } from 'node:fs';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildSchema, parse, validate } from 'graphql';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEmailAudienceApi,
  createEmailCampaignApi,
  createEmailCreditPurchaseApi,
  createPlatformEmailCreditCatalogApi,
  type BusinessEmailCredits,
  type CampaignReview,
  type CatalogRecord,
  type CatalogSection,
  type EmailCreditCheckout,
  type EmailAudienceContact,
  type EmailAudienceEntry,
  type PlatformEmailCreditPackage,
} from '@market/api';
import { AudienceContacts } from '../apps/admin/src/email/AudienceContacts';
import {
  CampaignQuietHoursDialog,
  EmailCampaignComposer,
} from '../apps/admin/src/email/EmailCampaignComposer';
import {
  EmailCreditUsage,
  type EmailCreditClient,
} from '../apps/admin/src/email/EmailCredits';
import { waitForCreditCheckout } from '../apps/admin/src/email/EmailCreditPurchases';
import { Catalog } from '../apps/admin/src/management/catalog';
import type { ManagementService } from '../apps/admin/src/management/service';

afterEach(() => vi.useRealTimers());

it('shows the campaign category email subscription in the contact picker', async () => {
  const entry: EmailAudienceEntry = {
    audience: 'CUSTOMERS',
    counts: { contacts: 1, subscribers: 1, withdrawn: 0 },
    purposes: ['VENDOR_ANNOUNCEMENT', 'SALES_AND_PROMOTIONS'],
    segments: 0,
    filters: [],
  };
  const buyer: EmailAudienceContact = {
    reference: 'customer:1',
    customerId: '1',
    name: 'QA Buyer',
    email: 'qa-buyer@example.test',
    kind: 'CUSTOMER',
    businessName: null,
    crmId: null,
    vendorId: null,
    directoryId: null,
    firstRelationshipAt: null,
    lastRelationshipAt: null,
    relationships: ['SUBSCRIPTION'],
    subscriptions: [
      {
        purpose: 'VENDOR_ANNOUNCEMENT',
        status: 'SUBSCRIBED',
        occurredAt: null,
        noticeVersion: '1',
      },
    ],
  };
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(
        JSON.stringify({
          data: {
            ownEmailAudience: {
              items: [buyer],
              totalItems: 1,
              eligibility: null,
            },
          },
        }),
      ),
  );
  const api = createEmailAudienceApi({
    endpoint: 'http://localhost/admin-api',
    channelToken: 'orchard',
    fetch,
  });
  const props = {
    api,
    entry,
    selection: { references: [], toggle: vi.fn(), limit: 20 },
  };
  const { rerender } = render(
    <AudienceContacts {...props} selectionPurpose="SALES_AND_PROMOTIONS" />,
  );
  expect(await screen.findByText('Not subscribed')).toBeVisible();
  expect(
    screen.getByRole('checkbox', { name: 'Select QA Buyer' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('columnheader', { name: 'Email subscription' }),
  ).toBeVisible();
  rerender(
    <AudienceContacts {...props} selectionPurpose="VENDOR_ANNOUNCEMENT" />,
  );
  expect(await screen.findByText('Subscribed')).toBeVisible();
  const checkbox = screen.getByRole('checkbox', { name: 'Select QA Buyer' });
  expect(checkbox).toBeEnabled();
  await userEvent.click(checkbox);
  expect(props.selection.toggle).toHaveBeenCalledWith(buyer.reference);

  rerender(
    <AudienceContacts
      {...props}
      selection={{ ...props.selection, references: [buyer.reference] }}
      selectionPurpose="SALES_AND_PROMOTIONS"
    />,
  );
  expect(await screen.findByText('Not subscribed')).toBeVisible();
  expect(
    screen.getByRole('checkbox', { name: 'Select QA Buyer' }),
  ).toBeEnabled();
});

it('explains why a campaign can have a matching contact and no eligible recipients', async () => {
  const api = createEmailCampaignApi({
    endpoint: 'http://localhost/admin-api',
  });
  const audience = createEmailAudienceApi({
    endpoint: 'http://localhost/admin-api',
  });
  vi.spyOn(audience, 'segments').mockResolvedValue({
    items: [],
    totalItems: 0,
  });
  vi.spyOn(api, 'save').mockResolvedValue({ id: 'draft', revision: 1 });
  const review: CampaignReview = {
    id: 'draft',
    reviewToken: 'token',
    available: 500,
    remaining: 500,
    blockers: ['EMAIL_CAMPAIGN_NO_ELIGIBLE_RECIPIENTS'],
    subject: 'Orchard news',
    message: 'The latest from the orchard.',
    footer: null,
    scheduledAt: null,
    quietHoursWarning: null,
    timezone: 'America/Chicago',
    design: 'DEFAULT',
    html: null,
    sender: null,
    counts: {
      matching: 1,
      eligible: 0,
      excluded: 1,
      withoutConsent: 0,
      withoutDestination: 0,
      withdrawnOrSuppressed: 0,
      duplicates: 0,
      other: 1,
    },
  };
  vi.spyOn(api, 'review').mockResolvedValue(review);
  const user = userEvent.setup();
  render(
    <EmailCampaignComposer
      api={api}
      audience={audience}
      categories={[
        {
          audience: 'CUSTOMERS',
          purpose: 'VENDOR_ANNOUNCEMENT',
          description: 'Send orchard news to subscribers.',
        },
      ]}
      timezone="America/Chicago"
      href="/vendor/email/campaigns"
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onSent={vi.fn()}
      onBusyChange={vi.fn()}
    />,
  );

  expect(screen.getByText(/checks current delivery eligibility/)).toBeVisible();
  await user.type(screen.getByLabelText('Bulk email name'), 'Orchard news');
  await user.click(
    screen.getByLabelText('Include all subscribers for this category'),
  );
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.type(screen.getByLabelText('Subject'), review.subject);
  await user.type(screen.getByLabelText('Message'), review.message);
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));

  expect(
    await screen.findByText(
      /Sending rules, such as recipient frequency limits/,
    ),
  ).toBeVisible();
  expect(
    screen.getByText(/0 eligible of 1 unique matching contacts/),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Send bulk email' })).toBeDisabled();
});

describe('Campaign quiet hours', () => {
  const warning = {
    recommendedStartHour: 7,
    recommendedEndHour: 22,
    timezone: 'America/Chicago',
  };

  it.each([
    [false, 'Schedule for later', 'Send now'],
    [true, 'Change scheduled time', 'Confirm schedule'],
  ] as const)(
    'requires a separate confirmation for scheduled=%s',
    async (scheduled, reschedule, confirm) => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      const onReschedule = vi.fn();
      render(
        <CampaignQuietHoursDialog
          busy={false}
          warning={warning}
          scheduled={scheduled}
          onClose={vi.fn()}
          onReschedule={onReschedule}
          onConfirm={onConfirm}
        />,
      );
      const dialog = screen.getByRole('dialog', {
        name: 'Sending outside recommended hours',
      });
      expect(dialog).toHaveTextContent('America/Chicago');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      expect(onConfirm).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: reschedule }));
      expect(onReschedule).toHaveBeenCalledOnce();
      expect(onConfirm).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: confirm }));
      expect(onConfirm).toHaveBeenCalledOnce();
    },
  );

  it('sends acknowledgment only through the campaign approval and release operations', async () => {
    const schema = buildSchema(
      readFileSync('packages/api/schema/admin.graphql', 'utf8'),
    );
    const variables: unknown[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      const request = JSON.parse(String(init?.body));
      expect(validate(schema, parse(request.query))).toEqual([]);
      variables.push(request.variables);
      return new Response(JSON.stringify({ data: {} }));
    });
    const options = { endpoint: 'http://localhost/admin-api', fetch };
    const campaigns = createEmailCampaignApi(options);
    await campaigns.detail('existing');
    await campaigns.review('draft', 2);
    await campaigns.confirm('draft', 2, 'token');
    await campaigns.confirm('draft', 2, 'token', true);
    await campaigns.releaseDeferred('existing', 1);
    expect(variables).toEqual([
      { id: 'existing', skip: 0, take: 20 },
      { id: 'draft', revision: 2 },
      {
        id: 'draft',
        revision: 2,
        reviewToken: 'token',
        quietHoursAcknowledged: false,
      },
      {
        id: 'draft',
        revision: 2,
        reviewToken: 'token',
        quietHoursAcknowledged: true,
      },
      { id: 'existing', revision: 1, quietHoursAcknowledged: true },
    ]);
  });
});

const preparing: EmailCreditCheckout = {
  reference: 'existing',
  state: 'PREPARING',
  url: null,
};
const ready: EmailCreditCheckout = {
  ...preparing,
  state: 'READY',
  url: 'https://checkout.stripe.com/pay/session#sandbox',
};

describe('Email credit usage', () => {
  it.each([0, 1])(
    'uses the full monthly allowance with %i purchased credits reserved',
    async (purchasedReserved) => {
      const balance: BusinessEmailCredits = {
        enabled: true,
        configured: true,
        simulated: false,
        includedAllowance: 1000,
        includedConsumed: 800,
        includedReserved: 0,
        includedRemaining: 200,
        purchasedAvailable: 0,
        purchasedReserved,
        purchasedConsumed: 4,
        purchasedAllowance: 4 + purchasedReserved,
        previousIncludedReserved: 0,
        totalAvailable: 200,
        totalRemaining: 200 + purchasedReserved,
        availableState: 'AVAILABLE',
        periodStart: null,
        periodEnd: null,
        nextRenewal: null,
      };
      const api = { balance: async () => balance } as EmailCreditClient;
      render(<EmailCreditUsage api={api} />);
      expect(
        await screen.findByRole('progressbar', {
          name: 'Monthly included email credits used',
        }),
      ).toHaveAttribute('value', '80');
      expect(screen.getByText('800 of 1,000 credits used')).toBeVisible();
      expect(
        screen.getByText(/Essential notifications.*do not use email credits/i),
      ).toBeVisible();
      expect(screen.queryAllByRole('progressbar')).toHaveLength(
        1 + purchasedReserved,
      );
    },
  );
});

describe('Email credit checkout preparation', () => {
  it('polls the same reference until the provider URL is ready', async () => {
    vi.useFakeTimers();
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ...preparing, state: 'RETRYABLE' })
      .mockResolvedValueOnce(ready);
    const signal = new AbortController().signal;
    const result = waitForCreditCheckout(preparing, read, signal);
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(result).resolves.toEqual(ready);
    expect(read.mock.calls).toEqual([
      ['existing', signal],
      ['existing', signal],
    ]);
  });

  it.each(['FAILED', 'EXPIRED', 'INELIGIBLE', 'UNAVAILABLE'] as const)(
    'stops reading on %s',
    async (state) => {
      vi.useFakeTimers();
      const response = { ...preparing, state };
      const read = vi.fn().mockResolvedValue(response);
      const result = waitForCreditCheckout(
        preparing,
        read,
        new AbortController().signal,
      );
      await vi.advanceTimersByTimeAsync(8_000);
      await expect(result).resolves.toEqual(response);
      expect(read).toHaveBeenCalledOnce();
    },
  );

  it.each(['timeout', 'close'])('stops reading after %s', async (reason) => {
    vi.useFakeTimers();
    const read = vi.fn().mockResolvedValue(preparing);
    const controller = new AbortController();
    const result = waitForCreditCheckout(preparing, read, controller.signal);
    await vi.advanceTimersByTimeAsync(2_000);
    controller.abort(reason);
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(result).resolves.toEqual(preparing);
    expect(read).toHaveBeenCalledOnce();
  });

  it('validates the eight purchase and package operations against the Admin schema', async () => {
    const schema = buildSchema(
      readFileSync('packages/api/schema/admin.graphql', 'utf8'),
    );
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      const { query } = JSON.parse(String(init?.body));
      expect(validate(schema, parse(query))).toEqual([]);
      return new Response(JSON.stringify({ data: {} }));
    });
    const options = { endpoint: 'http://localhost/admin-api', fetch };
    const purchase = createEmailCreditPurchaseApi(options);
    const catalog = createPlatformEmailCreditCatalogApi(options);
    const input = {
      id: packageRow.id,
      expectedRevision: packageRow.revision,
      code: packageRow.code,
      name: packageRow.name,
      description: packageRow.description,
      quantity: packageRow.quantity,
      amount: packageRow.amount,
      currency: packageRow.currency,
      status: packageRow.status,
      displayOrder: packageRow.displayOrder,
      businessTypes: packageRow.businessTypes,
      planIds: packageRow.planIds,
    };
    await Promise.all([
      purchase.creditOffers(),
      purchase.creditPurchase('existing'),
      purchase.creditPurchases(0, 15),
      purchase.startCreditPurchase({
        packageId: '1',
        packageRevision: 3,
        requestKey: 'local',
      }),
      purchase.creditCheckout('existing'),
      purchase.resumeCreditCheckout('existing'),
      catalog.emailCreditPackages(),
      catalog.saveEmailCreditPackage(input),
    ]);
    expect(fetch).toHaveBeenCalledTimes(8);
  });
});

const packageRow: PlatformEmailCreditPackage = {
  id: '1',
  code: 'private-package-code',
  name: 'Vendor email bundle',
  description: '',
  quantity: 500,
  amount: 500,
  currency: 'USD',
  revision: 3,
  status: 'ENABLED',
  displayOrder: 2,
  businessTypes: ['VENDOR'],
  planIds: ['21'],
  updatedAt: '2026-11-30',
};

const records: Partial<Record<CatalogSection, Partial<CatalogRecord>[]>> = {
  PLANS: [
    {
      id: '21',
      displayName: 'Growers',
      defaultPublishedVersionId: '31',
      status: 'ACTIVE',
    },
  ],
  VERSIONS: [
    { id: '31', planId: '21', versionNumber: 1, status: 'PUBLISHED' },
    { id: '32', planId: '21', versionNumber: 2, status: 'DRAFT' },
  ],
  FEATURES: [
    {
      id: '15',
      featureCode: 'communications.email.credits',
      valueKind: 'METERED_ALLOWANCE',
      vendorSupported: true,
      marketSupported: true,
    },
  ],
  METRICS: [
    { id: '51', metricCode: 'communications.email.recipient', unit: 'email' },
  ],
  RULES: [
    {
      id: '61',
      planVersionId: '31',
      featureId: '15',
      valueKind: 'METERED_ALLOWANCE',
      allowanceAmount: 500,
      windowPolicy: 'SUBSCRIPTION_PERIOD:v1',
    },
  ],
  OFFERS: [
    {
      id: '71',
      planVersionId: '31',
      amount: 1250,
      currency: 'USD',
      cadenceCount: 1,
      cadenceInterval: 'month',
      status: 'ACTIVE',
    },
  ],
};

const catalogService = () => ({
  catalog: vi.fn(async (section: CatalogSection) => {
    const items = records[section] ?? [];
    return { items, totalItems: items.length, registeredFeatures: [] };
  }),
  rule: vi.fn(async () => ({})),
  emailCreditPackages: vi.fn(async () => [packageRow]),
  saveEmailCreditPackage: vi.fn(async () => packageRow),
});

describe('Billing catalog workflows', () => {
  it('shows the published plan, current price and included email credits together', async () => {
    const service = catalogService();
    render(
      <Catalog
        service={service as unknown as ManagementService}
        path="/platform/billing/plans"
      />,
    );
    expect(
      await screen.findByRole('rowheader', { name: 'Growers' }),
    ).toBeVisible();
    expect(screen.getByText('$12.50 / month')).toBeVisible();
    expect(
      screen.getByText(/Included email credits · 500 · each billing period/i),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Email credit packages' }),
    ).toHaveAttribute('href', '/platform/billing/email-credits');
  });

  it('writes the draft email allowance using the existing metric and policy', async () => {
    const service = catalogService();
    const user = userEvent.setup();
    render(
      <Catalog
        service={service as unknown as ManagementService}
        path="/platform/billing/rules"
      />,
    );
    await screen.findByRole('rowheader', { name: 'Included email credits' });
    await user.click(screen.getByRole('button', { name: 'Set plan feature' }));
    await user.selectOptions(
      screen.getByLabelText('Feature or allowance'),
      '15',
    );
    await user.type(
      screen.getByLabelText('Included email credits per billing period'),
      '750',
    );
    expect(
      screen.queryByLabelText('Protected transactional credits'),
    ).toBeNull();
    await user.type(
      screen.getByLabelText('Low-credit warning threshold'),
      '25',
    );
    await user.click(screen.getByRole('button', { name: 'Save benefit' }));
    await waitFor(() =>
      expect(service.rule).toHaveBeenCalledWith(
        expect.objectContaining({
          planVersionId: '32',
          featureId: '15',
          metricId: '51',
          policyVersion: 'BUSINESS_EMAIL:v1',
          windowPolicy: 'SUBSCRIPTION_PERIOD:v1',
          allowanceAmount: 750,
          emailLowThreshold: 25,
        }),
      ),
    );
  });

  it('submits decimal package pricing with the existing business, plan and revision', async () => {
    const service = catalogService();
    const user = userEvent.setup();
    render(
      <Catalog
        service={service as unknown as ManagementService}
        path="/platform/billing/email-credits"
      />,
    );
    expect(
      await screen.findByRole('rowheader', { name: 'Vendor email bundle' }),
    ).toBeVisible();
    expect(screen.queryByText(/private-package-code/)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Edit Vendor email bundle' }),
    );
    const price = await screen.findByLabelText('Price (USD)');
    await user.clear(price);
    await user.type(price, '7.25');
    await user.click(screen.getByRole('button', { name: 'Save package' }));
    await waitFor(() =>
      expect(service.saveEmailCreditPackage).toHaveBeenCalledWith(
        expect.objectContaining({
          id: '1',
          expectedRevision: 3,
          amount: 725,
          currency: 'USD',
          quantity: 500,
          businessTypes: ['VENDOR'],
          planIds: ['21'],
        }),
      ),
    );
  });
});
