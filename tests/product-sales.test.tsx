import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  ProductSaleInput,
  ProductSalesApi,
  VendorProductSale,
} from '@market/api';
import { visibleNavigation } from '@market/admin-core';
import { fixtureContexts } from '../apps/admin/src/FixtureAdmin';
import { createFixtureVendorService } from '../apps/admin/src/vendor/fixture';
import { ProductSales } from '../apps/admin/src/vendor/ProductSales';

const scheduled: VendorProductSale = {
  id: '7',
  revision: 3,
  name: 'Spring berries',
  label: 'Berry week',
  kind: 'PERCENTAGE',
  value: 25,
  currency: 'USD',
  context: 'ALL',
  scope: 'ALL',
  scopeIds: [],
  occurrenceIds: [],
  startsAt: '2030-04-01T15:00:00.000Z',
  endsAt: '2030-04-08T15:00:00.000Z',
  timezone: 'America/Chicago',
  status: 'SCHEDULED',
};

function setup() {
  const service = createFixtureVendorService({
    ...fixtureContexts.VENDOR,
    permissions: [...fixtureContexts.VENDOR.permissions, 'ManageOwnCoupon'],
  });
  const api = {
    list: vi.fn(async () => ({ items: [scheduled], totalItems: 1 })),
    choices: vi.fn(async () => ({ currency: 'USD', occurrences: [] })),
    preview: vi.fn(async () => ({
      invalid: 0,
      items: [
        {
          variantId: '1',
          name: 'Honey jar',
          regular: 1000,
          price: 800,
          currency: 'USD',
        },
      ],
    })),
    save: vi.fn(async () => scheduled),
    end: vi.fn(async () => scheduled),
  };
  service.productSales = api as unknown as ProductSalesApi;
  return { service, api };
}

async function toReview(
  name = 'Honey week',
  amount = '20',
  label = 'Honey savings',
) {
  fireEvent.change(screen.getByLabelText('Customer-facing name *'), {
    target: { value: label },
  });
  fireEvent.change(screen.getByLabelText('Internal name *'), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText('Percentage off *'), {
    target: { value: amount },
  });
  for (const heading of [
    'Choose products',
    'Set the schedule',
    'Review and publish',
  ]) {
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await screen.findByRole('heading', { name: heading });
  }
}

describe('Discounts (product sales)', () => {
  it('is its own Customers & Marketing page for vendors who manage coupons', () => {
    const allowed = visibleNavigation({
      ...fixtureContexts.VENDOR,
      permissions: [...fixtureContexts.VENDOR.permissions, 'ManageOwnCoupon'],
    });
    const sale = allowed.find((item) => item.label === 'Discounts');
    expect(sale).toMatchObject({ path: '/vendor/products/sales' });
    expect(sale?.parent).toBeUndefined();
    const paths = allowed.map((item) => item.path);
    expect(paths.indexOf('/vendor/products/sales')).toBe(
      paths.indexOf('/vendor/loyalty') + 1,
    );
    expect(
      visibleNavigation({
        ...fixtureContexts.VENDOR,
        permissions: fixtureContexts.VENDOR.permissions.filter(
          (permission) => permission !== 'ManageOwnCoupon',
        ),
      }).some((item) => item.path === '/vendor/products/sales'),
    ).toBe(false);
    expect(
      visibleNavigation({
        ...fixtureContexts.VENDOR,
        permissions: ['ManageOwnCoupon'],
      }).some((item) => item.path === '/vendor/products/sales'),
    ).toBe(false);
  });

  it('publishes a new sale through the wizard and refreshes the list', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} />);
    expect(
      screen.queryByRole('link', { name: /Products & Inventory/ }),
    ).not.toBeInTheDocument();
    const create = await screen.findByRole('button', { name: 'New discount' });
    await waitFor(() => expect(create).toBeEnabled());
    expect(create.querySelector('svg, .farmstand-icon')).toBeTruthy();
    fireEvent.click(create);
    expect(
      await screen.findByRole('heading', { name: 'Set up the discount' }),
    ).toBeInTheDocument();
    const fields = screen
      .getAllByRole('textbox')
      .map((field) => field.getAttribute('id'));
    expect(fields.indexOf('sale-label')).toBeLessThan(
      fields.indexOf('sale-name'),
    );
    expect(screen.getByLabelText('Customer-facing name *')).toBeRequired();
    fireEvent.change(screen.getByLabelText('Internal name *'), {
      target: { value: 'Honey week' },
    });
    fireEvent.change(screen.getByLabelText('Percentage off *'), {
      target: { value: '20' },
    });
    fireEvent.submit(screen.getByLabelText('Internal name *').closest('form')!);
    expect(
      await screen.findByText('Enter a customer-facing name.'),
    ).toBeInTheDocument();
    await toReview();
    expect(await screen.findByText('$8.00')).toBeInTheDocument();
    expect(screen.getByText('20% off')).toBeInTheDocument();
    expect(screen.getByText('Central')).toBeInTheDocument();
    const listReads = api.list.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Publish discount' }));
    expect(
      await screen.findByRole('heading', { name: 'Discount published' }),
    ).toBeInTheDocument();
    const [input, publish, prior] = api.save.mock.calls[0] as unknown as [
      ProductSaleInput,
      boolean,
      VendorProductSale | undefined,
    ];
    expect(input).toMatchObject({
      name: 'Honey week',
      label: 'Honey savings',
      kind: 'PERCENTAGE',
      value: 20,
      scope: 'ALL',
      scopeIds: [],
      timezone: 'America/Chicago',
    });
    expect(publish).toBe(true);
    expect(prior).toBeUndefined();
    await waitFor(() =>
      expect(api.list.mock.calls.length).toBeGreaterThan(listReads),
    );
  });

  it('saves a draft and closes, and keeps values when going back', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} />);
    const create = await screen.findByRole('button', { name: 'New discount' });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(create);
    await screen.findByRole('heading', { name: 'Set up the discount' });
    await toReview('Draft honey', '10');
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(screen.getByLabelText('Internal name *')).toHaveValue('Draft honey');
    expect(screen.getByLabelText('Percentage off *')).toHaveValue(10);
    await toReview('Draft honey', '10');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect(api.save.mock.calls[0]![1]).toBe(false);
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Review and publish' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('edits a scheduled sale with its saved terms', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} />);
    const actions = await screen.findByText('Actions for Spring berries');
    await waitFor(() => expect(api.choices).toHaveBeenCalled());
    fireEvent.click(actions.closest('summary')!);
    const menu = actions.closest('details')!;
    await waitFor(() =>
      expect(
        within(menu as HTMLElement).getByRole('button', { name: 'Edit' }),
      ).toBeEnabled(),
    );
    fireEvent.click(
      within(menu as HTMLElement).getByRole('button', { name: 'Edit' }),
    );
    expect(await screen.findByLabelText('Internal name *')).toHaveValue(
      'Spring berries',
    );
    expect(screen.getByLabelText('Percentage off *')).toHaveValue(25);
    await toReview('Spring berries', '25');
    expect(
      screen.queryByRole('button', { name: 'Save draft' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { name: 'Discount updated' }),
    ).toBeInTheDocument();
    expect(api.save.mock.calls[0]![2]).toBe(scheduled);
  });
});
