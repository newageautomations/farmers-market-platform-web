import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppError,
  createVendorCouponsApi,
  type ProductSalesApi,
  type VendorCoupon,
  type VendorCouponsApi,
} from '@market/api';
import { routeAllowed } from '@market/admin-core';
import { fixtureContexts } from '../apps/admin/src/FixtureAdmin';
import { createFixtureVendorService } from '../apps/admin/src/vendor/fixture';
import { ProductSales } from '../apps/admin/src/vendor/ProductSales';
import { VendorRoutes } from '../apps/admin/src/vendor/VendorRoutes';

const spring: VendorCoupon = {
  id: '7',
  code: 'SPRING10',
  kind: 'PERCENTAGE',
  value: 10,
  minimum: 2500,
  eligibleVariantIds: [],
  status: 'ACTIVE',
  version: 3,
  endsAt: null,
  timezone: null,
  state: 'ACTIVE',
};
const expired: VendorCoupon = {
  ...spring,
  id: '8',
  code: 'OLD-5',
  kind: 'FIXED',
  value: 500,
  minimum: 600,
  eligibleVariantIds: ['1', '2'],
  endsAt: '2026-01-02T18:00:00.000Z',
  timezone: 'America/Chicago',
  state: 'EXPIRED',
};
const disabled: VendorCoupon = {
  ...spring,
  id: '9',
  code: 'PAUSED',
  status: 'DISABLED',
  state: 'DISABLED',
};
const context = {
  ...fixtureContexts.VENDOR,
  permissions: [
    ...fixtureContexts.VENDOR.permissions,
    'ManageOwnCoupon' as const,
  ],
};

function setup(items: VendorCoupon[] = [spring, expired, disabled]) {
  const service = createFixtureVendorService(context);
  const api = {
    list: vi.fn<VendorCouponsApi['list']>(async () => ({
      items,
      totalItems: items.length,
    })),
    create: vi.fn<VendorCouponsApi['create']>(async (input) => ({
      ...spring,
      code: input.code,
    })),
    edit: vi.fn<VendorCouponsApi['edit']>(async (coupon) => coupon),
  };
  service.vendorCoupons = api;
  service.productSales = {
    list: vi.fn(async () => ({ items: [], totalItems: 0 })),
    choices: vi.fn(async () => ({ currency: 'USD', occurrences: [] })),
  } as unknown as ProductSalesApi;
  return { service, api };
}
const row = async (code: string) =>
  (await screen.findByRole('rowheader', { name: code })).closest('tr')!;
async function choose(code: string, action: string) {
  fireEvent.click(
    within(await row(code)).getByRole('button', {
      name: action,
      hidden: true,
    }),
  );
}
async function newCoupon() {
  const button = screen.getAllByRole('button', { name: 'New discount' })[0]!;
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  // Both kinds are available, so the page asks which one to create.
  fireEvent.click(await screen.findByRole('button', { name: /^Coupon code/ }));
  await screen.findByLabelText('Code *');
}
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = (name = 'Create coupon') =>
  fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.stubGlobal('navigator', {
    ...window.navigator,
    clipboard: { writeText: vi.fn(async () => {}) },
  });
});

describe('Coupon codes in the merged Discounts list', () => {
  it('uses the Discounts access rule and presets the Type filter from the coupons URL', async () => {
    const path = '/vendor/products/sales/coupons';
    expect(routeAllowed(context, path)).toBe(true);
    expect(
      routeAllowed(
        {
          ...context,
          permissions: context.permissions.filter(
            (permission) => permission !== 'ManageOwnCoupon',
          ),
        },
        path,
      ),
    ).toBe(false);
    expect(
      routeAllowed({ ...context, permissions: ['ManageOwnCoupon'] }, path),
    ).toBe(false);
    expect(routeAllowed(context, `${path}/7`)).toBe(false);

    const { service, api } = setup();
    const view = render(<VendorRoutes service={service} path={path} />);
    expect(await row('SPRING10')).toHaveTextContent('Coupon code');
    expect(screen.getByLabelText('Discount type')).toHaveValue('coupon');
    // The two-view menu is gone: one list, one more filter.
    expect(screen.queryByRole('link', { name: 'Coupon codes' })).toBeNull();
    expect(service.productSales!.list).not.toHaveBeenCalled();
    view.rerender(
      <VendorRoutes service={service} path="/vendor/products/sales" />,
    );
    expect(
      await screen.findByRole('button', { name: 'New discount' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByLabelText('Discount type')).toHaveValue(''),
    );
    // With every type shown, both backend lists are read.
    await row('SPRING10');
    expect(service.productSales!.list).toHaveBeenCalledWith('', null, 0);
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('merges automatic discounts and coupon codes and filters by type', async () => {
    const { service, api } = setup();
    const sale = {
      id: '3',
      revision: 1,
      name: 'Berry week',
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
    const sales = vi.mocked(service.productSales!.list);
    sales.mockResolvedValue({ items: [sale], totalItems: 1 } as never);
    render(<ProductSales service={service} />);
    expect(await row('Berry week')).toHaveTextContent('Automatic');
    expect(await row('SPRING10')).toHaveTextContent('Coupon code');
    expect(screen.queryByText(/Customers see the sale price/)).toBeNull();
    // A status only automatic discounts have leaves the coupon list out.
    const calls = api.list.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Discount status'), {
      target: { value: 'SCHEDULED' },
    });
    await waitFor(() =>
      expect(sales).toHaveBeenLastCalledWith('', 'SCHEDULED', 0),
    );
    await row('Berry week');
    expect(screen.queryByRole('rowheader', { name: 'SPRING10' })).toBeNull();
    expect(api.list).toHaveBeenCalledTimes(calls);
    // Choosing the other type clears a status that type does not have.
    fireEvent.change(screen.getByLabelText('Discount type'), {
      target: { value: 'coupon' },
    });
    await row('SPRING10');
    expect(screen.getByLabelText('Discount status')).toHaveValue('');
    expect(screen.queryByRole('rowheader', { name: 'Berry week' })).toBeNull();
    expect(
      screen.queryByRole('option', { name: 'Scheduled' }),
    ).not.toBeInTheDocument();
  });

  it('lists terms and states, and filters through the backend', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} type="coupon" />);
    const active = await row('SPRING10');
    expect(active).toHaveTextContent('10% off');
    expect(active).toHaveTextContent('$25.00');
    expect(active).toHaveTextContent('All products');
    expect(active).toHaveTextContent('No end date');
    expect(active).toHaveTextContent('Active');
    const ended = await row('OLD-5');
    expect(ended).toHaveTextContent('$5.00 off');
    expect(ended).toHaveTextContent('Selected products (2)');
    expect(ended).toHaveTextContent('Expired');
    expect(await row('PAUSED')).toHaveTextContent('Disabled');
    fireEvent.change(screen.getByLabelText('Discount status'), {
      target: { value: 'EXPIRED' },
    });
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith('', 'EXPIRED', 0),
    );
  });

  it('separates a first visit from a search without results', async () => {
    const { service } = setup([]);
    render(<ProductSales service={service} type="coupon" />);
    // The coupons URL presets a filter, so an empty list is a filtered one.
    expect(
      await screen.findByRole('heading', { name: 'No discounts match' }),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText('Discount type'), {
      target: { value: '' },
    });
    expect(
      await screen.findByRole('heading', { name: 'No discounts yet' }),
    ).toBeVisible();
    expect(
      screen.getAllByRole('button', { name: 'New discount' }),
    ).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Search discounts'), {
      target: { value: 'nope' },
    });
    expect(
      await screen.findByRole('heading', { name: 'No discounts match' }),
    ).toBeVisible();
  });

  it('creates a percentage coupon with an uppercase code and an end date', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} type="coupon" />);
    await newCoupon();
    type('Code *', 'lr_reward');
    type('Percentage off *', '100');
    save();
    expect(
      await screen.findByText(/Codes cannot start with LR_/),
    ).toBeVisible();
    expect(
      screen.getByText('Enter a whole percentage from 1 to 99.'),
    ).toBeVisible();
    expect(screen.getByLabelText('Code *')).toHaveFocus();
    expect(api.create).not.toHaveBeenCalled();

    type('Code *', 'honey20');
    type('Percentage off *', '20');
    type('End date (optional)', '2030-04-08T17:00');
    save();
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledExactlyOnceWith({
        code: 'HONEY20',
        kind: 'PERCENTAGE',
        value: 20,
        minimum: 0,
        eligibleVariantIds: [],
        localEnd: '2030-04-08T17:00',
        timezone: 'America/Chicago',
      }),
    );
    expect(await screen.findByText('HONEY20 created.')).toBeVisible();
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });

  it('requires a fixed coupon minimum of the discount plus $1.00', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} type="coupon" />);
    await newCoupon();
    fireEvent.click(screen.getByLabelText('Fixed amount off the order'));
    type('Code *', 'FIVE');
    type('Amount off (USD) *', '5');
    type('Minimum purchase (USD) *', '5.99');
    save();
    expect(await screen.findByText(/Enter at least \$6\.00/)).toBeVisible();
    type('Minimum purchase (USD) *', '6');
    save();
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'FIXED', value: 500, minimum: 600 }),
      ),
    );
  });

  it('shows a taken code beside the field and stops after an unconfirmed save', async () => {
    const { service, api } = setup();
    api.create
      .mockRejectedValueOnce(new AppError('validation', 'COUPON_CODE_TAKEN'))
      .mockRejectedValueOnce(new AppError('network'));
    render(<ProductSales service={service} type="coupon" />);
    await newCoupon();
    type('Code *', 'SPRING10');
    type('Percentage off *', '10');
    save();
    expect(
      await screen.findByText(
        'That code is already in use. Choose a different code.',
      ),
    ).toBeVisible();
    expect(screen.getByLabelText('Code *')).toBeInvalid();
    type('Code *', 'SPRING11');
    save();
    expect(
      await screen.findByText(/The save could not be confirmed/),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Create coupon' }),
    ).toBeDisabled();
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it('edits terms without the code or type and leaves an unchanged end date alone', async () => {
    const { service, api } = setup();
    render(<ProductSales service={service} type="coupon" />);
    await choose('OLD-5', 'Edit');
    expect(await screen.findByLabelText('Code')).toHaveAttribute('readonly');
    expect(screen.queryByRole('radio')).toBeNull();
    type('Minimum purchase (USD) *', '10');
    save('Save changes');
    await waitFor(() => expect(api.edit).toHaveBeenCalledTimes(1));
    expect(api.edit).toHaveBeenLastCalledWith(expired, {
      value: 500,
      minimum: 1000,
      status: 'ACTIVE',
      eligibleVariantIds: ['1', '2'],
      end: undefined,
    });
    await choose('OLD-5', 'Edit');
    fireEvent.change(await screen.findByLabelText('End date (optional)'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Products'), {
      target: { value: 'ALL' },
    });
    save('Save changes');
    await waitFor(() => expect(api.edit).toHaveBeenCalledTimes(2));
    expect(api.edit.mock.calls[1]![1]).toMatchObject({
      eligibleVariantIds: [],
      end: null,
    });
  });

  it('confirms disabling, explains a stale version and re-enables', async () => {
    const { service, api } = setup();
    api.edit.mockRejectedValueOnce(
      new AppError('conflict', 'COUPON_EDIT_CONFLICT'),
    );
    render(<ProductSales service={service} type="coupon" />);
    await choose('SPRING10', 'Disable');
    expect(
      screen.getByText(
        'Customers who have not paid yet will lose this discount.',
      ),
    ).toBeVisible();
    expect(api.edit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Disable coupon' }));
    expect(
      await screen.findByText(/changed since you opened it/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Disable coupon' }));
    expect(await screen.findByText('SPRING10 disabled.')).toBeVisible();
    expect(api.edit).toHaveBeenLastCalledWith(spring, {
      value: 10,
      minimum: 2500,
      status: 'DISABLED',
    });
    await choose('PAUSED', 'Enable');
    fireEvent.click(screen.getByRole('button', { name: 'Enable coupon' }));
    await waitFor(() =>
      expect(api.edit).toHaveBeenLastCalledWith(
        disabled,
        expect.objectContaining({ status: 'ACTIVE' }),
      ),
    );
  });

  it('copies a code and says when the browser refuses', async () => {
    const { service } = setup();
    render(<ProductSales service={service} type="coupon" />);
    await choose('SPRING10', 'Copy code');
    expect(await screen.findByText('SPRING10 copied.')).toBeVisible();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('SPRING10');
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error());
    await choose('SPRING10', 'Copy code');
    expect(
      await screen.findByText(/SPRING10 could not be copied/),
    ).toBeVisible();
  });
});

describe('Vendor coupon API client', () => {
  it('sends the version read with the coupon, clears an end date and reports lost access', async () => {
    const onAuthorityFailure = vi.fn();
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({ data: { editOwnVendorCoupon: spring } }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const api = createVendorCouponsApi({
      endpoint: 'http://127.0.0.1/admin-api',
      channelToken: 'vendor-a',
      onAuthorityFailure,
      fetch: fetcher,
    });
    await api.edit(spring, {
      value: 10,
      minimum: 0,
      status: 'ACTIVE',
      end: null,
    });
    expect(
      JSON.parse(String(fetcher.mock.calls[0]![1]!.body)).variables,
    ).toEqual({
      id: '7',
      value: 10,
      minimum: 0,
      status: 'ACTIVE',
      expectedVersion: 3,
      clearEnd: true,
    });
    for (const [message, kind] of [
      ['COUPON_MINIMUM_TOO_LOW', 'validation'],
      ['COUPON_EDIT_CONFLICT', 'conflict'],
    ]) {
      fetcher.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            errors: [{ message, extensions: { code: 'USER_INPUT_ERROR' } }],
          }),
        ),
      );
      await expect(
        api.edit(spring, { value: 1, minimum: 0, status: 'ACTIVE' }),
      ).rejects.toMatchObject({ kind, code: message });
    }
    expect(onAuthorityFailure).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ errors: [{ extensions: { code: 'FORBIDDEN' } }] }),
      ),
    );
    await expect(api.list('', null, 0)).rejects.toMatchObject({
      kind: 'forbidden',
    });
    expect(onAuthorityFailure).toHaveBeenCalledOnce();
  });
});
