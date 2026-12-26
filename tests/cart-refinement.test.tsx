import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import {
  AppError,
  type CartCoupon,
  type CheckoutView,
  type PublicCart,
} from '@market/api';
import {
  CheckoutCoupons,
  CouponEntry,
} from '../apps/storefront/src/components/CouponEntry';
import { VendorCart } from '../apps/storefront/src/components/VendorCart';
import { VendorPreorderBanner } from '../apps/storefront/src/components/VendorPreorderBanner';
import { cartRelatedProducts } from '@market/storefront-core';
import { cartCheckoutIssue } from '../apps/storefront/src/lib/vendor-cart';
import type { VendorPreorderState } from '../apps/storefront/src/lib/vendor-preorder';
import { shopCall } from '../apps/storefront/src/components/shop-client';
vi.mock('../apps/storefront/src/components/shop-client', () => ({
  shopCall: vi.fn(),
}));
vi.mock('../apps/storefront/src/components/CheckoutLoyalty', () => ({
  default: () => null,
}));
const call = vi.mocked(shopCall);
const occurrence = {
  id: '7',
  marketId: '3',
  marketName: 'Garden Market',
  scheduleDate: '2026-10-30',
  startsAt: '2026-10-30T14:00:00Z',
  endsAt: '2026-10-30T19:00:00Z',
  timezone: 'America/Chicago',
  venue: 'Garden',
  pickupInstructions: 'Collect at the booth.',
};
const preorder: VendorPreorderState = {
  selected: occurrence,
  orderOccurrence: occurrence,
  occurrences: [
    occurrence,
    { ...occurrence, id: '8', marketName: 'Next Market' },
  ],
  unavailable: false,
  availability: [
    { variantId: '109', available: true, quantity: 20, reason: 'Available' },
  ],
};
const cart: PublicCart = {
  id: '1',
  code: 'TEST',
  state: 'AddingItems',
  currencyCode: 'USD',
  subTotalWithTax: 1285,
  totalWithTax: 1199,
  shippingWithTax: 0,
  discounts: [
    { description: 'Existing adjustment', amount: -80, amountWithTax: -86 },
  ],
  surcharges: [],
  taxSummary: [{ description: 'Sales tax', taxTotal: 85 }],
  lines: [
    {
      id: '10',
      quantity: 2,
      unitPrice: 650,
      unitPriceWithTax: 650,
      discountedLinePrice: 1285,
      discountedLinePriceWithTax: 1285,
      featuredAsset: { preview: '/assets/greens.jpg' },
      productVariant: {
        id: '109',
        name: 'Large bag',
        product: {
          name: 'Fresh greens with a long product name',
          slug: 'greens',
        },
      },
    },
  ],
};
/** The cart's own reread: on mount, on focus and before checkout. */
const reread = ['5', 'cart', { includePreorder: true, recoverCheckout: true }];
/**
 * Mounts the cart and waits for the reread it makes on mount (which also
 * recovers an interrupted checkout). Queue a test's own responses after this.
 */
async function mount(current = cart, state = preorder) {
  call.mockResolvedValueOnce({ cart: current, preorder: state });
  const result = render(
    <VendorCart
      storefrontId="5"
      initialCart={current}
      initialPreorder={state}
    />,
  );
  await waitFor(() => expect(call).toHaveBeenCalledExactlyOnceWith(...reread));
  await waitFor(() =>
    expect(result.container.querySelector('.vendor-cart')).toHaveAttribute(
      'aria-busy',
      'false',
    ),
  );
  call.mockClear();
  const picker = screen.queryByText('Change Market');
  if (picker) fireEvent.click(picker);
  return result;
}
/** Replaces only `window.location.assign`, keeping the real window otherwise. */
function stubLocationAssign() {
  const original = window;
  const assign = vi.fn();
  vi.stubGlobal(
    'window',
    new Proxy(original, {
      get(target, key) {
        if (key === 'location') return { assign };
        if (key === 'addEventListener' || key === 'removeEventListener')
          return target[key].bind(target);
        return Reflect.get(target, key, target);
      },
    }),
  );
  return assign;
}
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
describe('vendor cart commerce presentation', () => {
  it('renders native unit, line and order amounts independently and keeps exact product/variant/context links', async () => {
    const { container } = await mount();
    expect(
      screen.getByRole('link', {
        name: cart.lines[0]!.productVariant.product.name,
      }),
    ).toHaveAttribute('href', '/products/greens?variant=109&occurrence=7');
    expect(screen.getByText('$6.50 each')).toBeVisible();
    expect(screen.getByLabelText('Subtotal for Large bag')).toHaveTextContent(
      '$12.85',
    );
    expect(container.querySelector('[data-cart-total]')).toHaveTextContent(
      '$11.99',
    );
    // Totals rows: Subtotal, Discount, Tax, Preorder fee and Total due.
    expect(screen.getByText('Tax').nextElementSibling).toHaveTextContent(
      '$0.85',
    );
    expect(container.querySelector('[data-cart-discount]')).toHaveTextContent(
      '-$0.80',
    );
    expect(screen.getByText('Subtotal').nextElementSibling).toHaveTextContent(
      '$11.94',
    );
    expect(container.querySelector('.vendor-cart-pickup')).toHaveTextContent(
      'Oct 30, 2026, 9:00 AM to 2:00 PM',
    );
    expect(container.querySelector('.shop-market-banner')).toHaveTextContent(
      'Oct 30, 2026, 9:00 AM to 2:00 PM',
    );
    expect(screen.queryByText(/^Market hours:/)).toBeNull();
    expect(screen.queryByText('Shipping')).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue Shopping' })).toHaveClass(
      'ui-button',
    );
    expect(
      screen.getByRole('link', { name: 'Continue Shopping' }),
    ).not.toHaveClass('secondary');
    expect(
      screen
        .getByRole('link', { name: 'Continue Shopping' })
        .querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent('←');
    expect(
      screen.getByRole('button', { name: 'Remove Large bag' }),
    ).toHaveClass('button-destructive-outline');
    expect(
      screen.getByRole('button', { name: 'Continue to Checkout' }),
    ).toBeEnabled();
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/assets/greens.jpg',
    );
  });
  it.each([
    ['Increase', 3],
    ['Decrease', 1],
  ] as const)(
    'handles %s with one mutation, disables conflicts, and replaces amounts from the refreshed order',
    async (direction, quantity) => {
      const { container } = await mount();
      let complete!: (value: unknown) => void;
      call.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          }),
      );
      const changed = {
        ...cart,
        totalWithTax: 7777,
        lines: [
          {
            ...cart.lines[0]!,
            quantity,
            discountedLinePrice: 7001,
            discountedLinePriceWithTax: 7001,
          },
        ],
      };
      call.mockResolvedValueOnce({ cart: changed, preorder });
      const button = screen.getByRole('button', {
        name: `${direction} quantity for Large bag`,
      });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(call).toHaveBeenCalledTimes(1);
      expect(call).toHaveBeenCalledWith('5', 'adjust', {
        lineId: '10',
        quantity,
      });
      expect(
        screen.getByRole('button', { name: 'Remove Large bag' }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: /^Next Market/ }),
      ).toBeDisabled();
      complete({ cart: changed });
      await waitFor(() =>
        expect(container.querySelector('[data-cart-total]')).toHaveTextContent(
          '$77.77',
        ),
      );
      expect(screen.getByLabelText('Quantity for Large bag')).toHaveValue(
        quantity,
      );
      // A successful change shows only in the cart, with no status message.
      expect(screen.queryByRole('status')).toBeNull();
    },
  );
  it.each(['-1', '0', '1.5', '2147483648'])(
    'rejects invalid quantity %s before sending a mutation',
    async (value) => {
      await mount();
      fireEvent.change(screen.getByLabelText('Quantity for Large bag'), {
        target: { value },
      });
      fireEvent.blur(screen.getByLabelText('Quantity for Large bag'));
      expect(call).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a positive whole quantity.',
      );
    },
  );
  it.each(['blur', 'Enter'])(
    'automatically saves a typed quantity on %s without an Update button or duplicate requests',
    async (trigger) => {
      const changed = { ...cart, lines: [{ ...cart.lines[0]!, quantity: 4 }] };
      await mount();
      call
        .mockResolvedValueOnce({ cart: changed })
        .mockResolvedValueOnce({ cart: changed, preorder });
      expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
      const input = screen.getByLabelText('Quantity for Large bag');
      fireEvent.change(input, { target: { value: '4' } });
      expect(call).not.toHaveBeenCalled();
      if (trigger === 'Enter') fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.blur(input);
      expect(call).toHaveBeenCalledTimes(1);
      expect(call).toHaveBeenCalledWith('5', 'adjust', {
        lineId: '10',
        quantity: 4,
      });
      await waitFor(() =>
        expect(screen.getByLabelText('Quantity for Large bag')).toHaveValue(4),
      );
      expect(screen.queryByRole('status')).toBeNull();
    },
  );
  it('does not send unchanged quantities when the input loses focus', async () => {
    await mount();
    fireEvent.blur(screen.getByLabelText('Quantity for Large bag'));
    expect(call).not.toHaveBeenCalled();
  });
  it('uses the typed quantity when stepping without racing a blur save', async () => {
    const changed = { ...cart, lines: [{ ...cart.lines[0]!, quantity: 5 }] };
    await mount();
    call
      .mockResolvedValueOnce({ cart: changed })
      .mockResolvedValueOnce({ cart: changed, preorder });
    const input = screen.getByLabelText('Quantity for Large bag');
    const increase = screen.getByRole('button', {
      name: 'Increase quantity for Large bag',
    });
    fireEvent.change(input, { target: { value: '4' } });
    fireEvent.blur(input, { relatedTarget: increase });
    expect(call).not.toHaveBeenCalled();
    fireEvent.click(increase);
    expect(call).toHaveBeenCalledWith('5', 'adjust', {
      lineId: '10',
      quantity: 5,
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Quantity for Large bag')).toHaveValue(5),
    );
  });
  it('removes the final line in place and retains the selected market in the empty cart Shop link', async () => {
    await mount();
    call
      .mockResolvedValueOnce({ cart: null })
      .mockResolvedValueOnce({ cart: null, preorder });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Large bag' }));
    await waitFor(() =>
      expect(screen.getByText('Your basket is waiting')).toBeVisible(),
    );
    expect(call).toHaveBeenNthCalledWith(1, '5', 'remove', {
      lineId: '10',
      quantity: undefined,
    });
    expect(
      screen.getByRole('link', { name: 'Continue Shopping' }),
    ).toHaveAttribute('href', '/products?occurrence=7');
    expect(screen.queryByRole('heading', { name: 'Order Summary' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Continue to Checkout' }),
    ).toBeNull();
  });
  it('reports native stock rejection at the affected item and uses a native partial result on reread', async () => {
    await mount();
    call
      .mockRejectedValueOnce(
        new AppError('validation', 'INSUFFICIENT_STOCK_ERROR'),
      )
      .mockResolvedValueOnce({
        cart: { ...cart, lines: [{ ...cart.lines[0]!, quantity: 1 }] },
        preorder,
      });
    fireEvent.click(
      screen.getByRole('button', { name: 'Increase quantity for Large bag' }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Quantity for Large bag')).toHaveValue(1),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Review the updated cart',
    );
    expect(screen.getAllByText(/Review the updated cart/)).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Decrease quantity for Large bag' }),
    ).toBeDisabled();
  });
  it('preserves visible cart items if a failed mutation cannot be reread and never opens checkout on an unconfirmed cart', async () => {
    const assign = stubLocationAssign();
    await mount();
    call.mockRejectedValue(new AppError('network'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Large bag' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    const checkout = screen.getByRole('button', {
      name: 'Continue to Checkout',
    });
    await waitFor(() => expect(checkout).toBeEnabled());
    expect(
      screen.getByText(cart.lines[0]!.productVariant.product.name),
    ).toBeVisible();
    expect(screen.queryByText('Your basket is waiting')).toBeNull();
    // There is no manual refresh: the cart keeps rereading by itself, and
    // checkout rereads first and stays put while that reread fails.
    expect(screen.queryByRole('button', { name: 'Refresh cart' })).toBeNull();
    call.mockClear();
    fireEvent.click(checkout);
    await waitFor(() =>
      expect(call).toHaveBeenCalledExactlyOnceWith(...reread),
    );
    await waitFor(() => expect(checkout).toBeEnabled());
    expect(assign).not.toHaveBeenCalled();
  });
  it.each([
    { ...preorder, selected: undefined },
    { ...preorder, unavailable: true },
    { ...preorder, availability: [] },
    {
      ...preorder,
      availability: [
        {
          variantId: '109',
          available: false,
          quantity: 0,
          reason: 'Preorder window closed',
        },
      ],
    },
    {
      ...preorder,
      availability: [
        { variantId: '109', available: true, quantity: 1, reason: 'Available' },
      ],
    },
  ])(
    'blocks checkout for unconfirmed market, missing facts, closed windows or exhausted capacity',
    async (state) => {
      await mount(cart, state);
      expect(
        screen.getByRole('button', { name: 'Continue to Checkout' }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'Remove Large bag' }),
      ).toBeEnabled();
      expect(screen.getByLabelText('Quantity for Large bag')).toHaveAttribute(
        'aria-describedby',
        'availability-10',
      );
    },
  );
  it('blocks changes to an order already in payment but lets the customer return to checkout', async () => {
    await mount({ ...cart, state: 'PaymentAuthorized' });
    expect(
      screen.getByRole('button', { name: 'Remove Large bag' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Continue to Checkout' }),
    ).toBeEnabled();
  });
  it('refreshes eligibility before checkout and stops navigation for newly unavailable items', async () => {
    await mount();
    call.mockResolvedValue({
      cart,
      preorder: { ...preorder, availability: [] },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to Checkout' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Continue to Checkout' }),
      ).toBeDisabled(),
    );
    expect(call).toHaveBeenCalledWith(...reread);
    await waitFor(() =>
      expect(
        screen.getByText('Availability is temporarily unavailable.'),
      ).toBeVisible(),
    );
  });
  it('navigates once to the existing checkout after an authoritative reread and retains cookie session transport', async () => {
    const assign = stubLocationAssign();
    await mount();
    call.mockResolvedValue({ cart, preorder });
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to Checkout' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to Checkout' }),
    );
    await waitFor(() =>
      expect(assign).toHaveBeenCalledExactlyOnceWith('/checkout'),
    );
    expect(call).toHaveBeenCalledTimes(1);
  });
  it('refreshes actual market and cart on return from another tab', async () => {
    call.mockResolvedValue({
      cart,
      preorder: {
        ...preorder,
        selected: { ...occurrence, id: '8', marketName: 'Next Market' },
      },
    });
    await mount();
    fireEvent(window, new Event('focus'));
    await waitFor(() =>
      expect(screen.getByText('Preordering for Next Market')).toBeVisible(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change Market' }));
    expect(
      screen.getByRole('button', { name: /^Next Market \(current\)/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});
describe('coupon codes in the order summary', () => {
  const coupon: CartCoupon = {
    code: 'SPRING10',
    vendorId: '3',
    vendorName: 'Green Farm',
    state: 'APPLIED',
    minimum: 2000,
    eligibleSubtotal: 2500,
    discount: 250,
  };
  const entry = (coupons: CartCoupon[] | null = [], disabled = false) => {
    const onChanged = vi.fn(async () => {});
    render(
      <CouponEntry
        storefrontId="5"
        cart={{
          couponCodes: [...(coupons ?? [coupon]).map((c) => c.code), 'LR_free'],
          coupons,
          currencyCode: 'USD',
        }}
        disabled={disabled}
        onChanged={onChanged}
        onBusyChange={() => {}}
      />,
    );
    return onChanged;
  };
  const submit = (code: string) => {
    fireEvent.change(screen.getByLabelText('Vendor coupon code'), {
      target: { value: code },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply coupon' }));
  };
  it.each([
    [{}, '-$2.50'],
    [
      { state: 'MINIMUM_NOT_MET', eligibleSubtotal: 1500, discount: 0 },
      'Add $5.00 more from Green Farm to use this code.',
    ],
    [
      {
        state: 'MINIMUM_NOT_MET',
        minimum: 0,
        eligibleSubtotal: 0,
        discount: 0,
      },
      "This code doesn't apply to anything in your cart.",
    ],
    [
      { state: 'UNAVAILABLE', discount: 0 },
      'No longer available. Remove it to continue.',
    ],
  ] as [Partial<CartCoupon>, string][])(
    'shows the state %o as text beside its Remove button',
    (state, text) => {
      entry([{ ...coupon, ...state }]);
      expect(screen.getByRole('listitem')).toHaveTextContent(text);
      expect(screen.getByRole('listitem')).toHaveTextContent('Green Farm');
      expect(
        screen.getByRole('button', { name: 'Remove coupon SPRING10' }),
      ).toBeEnabled();
      expect(screen.queryByText(/LR_free|\$0\.00/)).toBeNull();
    },
  );
  it('sends the code once, clears the field and rereads the cart', async () => {
    call.mockResolvedValue({ cart });
    const onChanged = entry();
    submit(' spring10 ');
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(call).toHaveBeenCalledExactlyOnceWith('5', 'apply-coupon', {
      code: 'SPRING10',
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Vendor coupon code')).toHaveValue(''),
    );
  });
  it.each([
    ['UNSUPPORTED_COUPON', "This code isn't valid here."],
    [
      'NO_ELIGIBLE_OWNED_MERCHANDISE',
      "This code doesn't apply to anything in your cart.",
    ],
    [
      'ONE_COUPON_PER_VENDOR',
      'Only one code or reward per vendor. Remove the current one first.',
    ],
    ['COUPON_ATTEMPTS_LIMITED', 'Too many tries. Wait a few minutes.'],
  ])('words %s beside the field and keeps the code', async (code, text) => {
    call.mockRejectedValue(new AppError('validation', code));
    const onChanged = entry();
    submit('SPRING10');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    const input = screen.getByLabelText('Vendor coupon code');
    expect(input).toHaveValue('SPRING10');
    expect(input).toHaveAccessibleDescription(text);
    expect(onChanged).not.toHaveBeenCalled();
  });
  it('rereads the cart when the outcome is unknown', async () => {
    call.mockRejectedValue(new AppError('network'));
    const onChanged = entry();
    submit('SPRING10');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(onChanged).toHaveBeenCalledOnce();
  });
  it('removes a code and returns focus to the field', async () => {
    call.mockResolvedValue({ cart });
    // Details could not be read: the code is still listed and removable.
    const onChanged = entry(null);
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove coupon SPRING10' }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(call).toHaveBeenCalledWith('5', 'remove-coupon', {
      code: 'SPRING10',
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Vendor coupon code')).toHaveFocus(),
    );
  });
  it('blocks a vendor checkout only while a code is unavailable', () => {
    const state = (value: CartCoupon['state']) => ({
      ...cart,
      coupons: [{ ...coupon, state: value }],
    });
    expect(cartCheckoutIssue(state('UNAVAILABLE'), preorder)).toMatch(
      /Remove it to continue/,
    );
    expect(cartCheckoutIssue(state('MINIMUM_NOT_MET'), preorder)).toBe('');
  });
  it('lists checkout codes read-only, without sales or loyalty rewards', () => {
    const discount = (name: string, total: number) => ({
      name,
      total,
      totalBeforeTax: total,
    });
    render(
      <CheckoutCoupons
        view={
          {
            currency: 'USD',
            discounts: [
              discount('SPRING10', -250),
              discount('Product sale', -100),
              discount('LR_free', -300),
            ],
          } as unknown as CheckoutView
        }
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Coupon SPRING10 saves $2.50',
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
describe('shared market banner', () => {
  it('distinguishes market hours from pickup instructions and blocks preview selection', () => {
    render(
      <VendorPreorderBanner storefrontId="5" preorder={preorder} preview />,
    );
    fireEvent.click(screen.getByText('Change Market'));
    expect(screen.getByText(/^Market hours:/)).toBeVisible();
    expect(screen.getByText('Collect at the booth.')).toBeVisible();
    expect(
      screen.getByRole('button', { name: /^Garden Market \(current\)/ }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /^Friday, October 30/ }),
    ).toBeDisabled();
  });
  it('surfaces protected switching and links to the actual cart while retaining the banner context', async () => {
    await mount();
    call.mockRejectedValueOnce(
      new AppError('conflict', 'NONEMPTY_CONTEXT_SWITCH_DENIED'),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Next Market/ }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Remove the current items',
      ),
    );
    expect(
      screen.getByRole('link', { name: 'Review your cart' }),
    ).toHaveAttribute('href', '/cart');
    expect(screen.getByText('Preordering for Garden Market')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Remove Large bag' }),
    ).toBeEnabled();
  });
  it('retains a genuine empty state with no eligible dates', async () => {
    expect(cartCheckoutIssue(null, preorder)).toMatch(/empty/);
    await mount(
      { ...cart, lines: [] },
      {
        ...preorder,
        selected: undefined,
        orderOccurrence: undefined,
        occurrences: [],
      },
    );
    expect(screen.getByText('No upcoming pickup markets')).toBeVisible();
    expect(screen.queryByText('Change Market')).toBeNull();
  });
  it('uses a single banner composition and scoped responsive styles without changing the shared shell or preview navigation', () => {
    // The shop page's body is the Harvest shop composition; the product
    // page composes its own. Each places the one shared banner first.
    for (const [file, next] of [
      ['apps/storefront/src/components/home/HarvestShop.astro', '<aside'],
      ['apps/storefront/src/pages/products/[slug].astro', '<ProductGallery'],
    ] as const) {
      const source = readFileSync(file, 'utf8');
      expect(source.match(/<VendorPreorderBanner/g)).toHaveLength(1);
      expect(source.indexOf(next)).toBeGreaterThan(-1);
      expect(source.indexOf('<VendorPreorderBanner')).toBeLessThan(
        source.indexOf(next),
      );
    }
    for (const file of [
      'apps/storefront/src/pages/products/index.astro',
      'apps/storefront/src/pages/products/[slug].astro',
    ]) {
      const source = readFileSync(file, 'utf8');
      expect(source).toContain('SiteLayout');
      // The pages never add a second, separate market picker of their own.
      expect(source).not.toContain('<ShopMarketSelection');
    }
    const css = readFileSync(
      'apps/storefront/src/styles/vendor-cart.css',
      'utf8',
    );
    expect(css).toContain('minmax(0, 2fr) minmax(0, 1fr)');
    expect(css).toContain('@media (max-width: 900px)');
    expect(css).toContain('var(--storefront-card-radius)');
    expect(css).toContain('var(--brand-primary)');
    expect(
      readFileSync('apps/storefront/src/pages/cart.astro', 'utf8'),
    ).toContain('Cart is intentionally outside editor preview');
  });
});

it('ranks cart suggestions using existing categories and excludes every product already in the cart', () => {
  const product = (id: string, category: string) => ({
    id,
    name: id,
    slug: id,
    description: '',
    featuredAsset: null,
    variants: [],
    facetValues: [
      {
        id: category,
        name: category,
        facet: { code: 'farmstand-category', id: 'category', name: 'Category' },
      },
    ],
  });
  const catalog = [
    product('1', 'produce'),
    product('2', 'bakery'),
    product('3', 'produce'),
    product('4', 'bakery'),
    product('5', 'produce'),
    product('6', 'bakery'),
    product('7', 'bakery'),
  ];
  expect(cartRelatedProducts(['1', '3'], catalog).map((p) => p.id)).toEqual([
    '5',
    '2',
    '4',
    '6',
  ]);
  expect(cartRelatedProducts([], catalog).map((p) => p.id)).toEqual([
    '1',
    '2',
    '3',
    '4',
  ]);
  expect(
    cartRelatedProducts(['1', '2', '3', '4', '5', '6', '7'], catalog),
  ).toEqual([]);
});
it('refreshes totals after a suggested-product add and ignores another storefront’s events', async () => {
  const { container } = await mount();
  call.mockResolvedValue({ cart: { ...cart, totalWithTax: 9900 }, preorder });
  fireEvent(
    window,
    new CustomEvent('vendor-cart-updated', {
      detail: { storefrontId: 'other' },
    }),
  );
  expect(call).not.toHaveBeenCalled();
  fireEvent(
    window,
    new CustomEvent('vendor-cart-updated', { detail: { storefrontId: '5' } }),
  );
  await waitFor(() =>
    expect(container.querySelector('[data-cart-total]')).toHaveTextContent(
      '$99.00',
    ),
  );
});
it('keeps suggestions below the cart, reuses product cards and omits the account prompt', () => {
  const source = readFileSync('apps/storefront/src/pages/cart.astro', 'utf8');
  expect(source).not.toContain('ShopSignIn');
  // One product-card component for every theme; the theme picks the look.
  expect(source.match(/<ProductCards/g)).toHaveLength(1);
  expect(source).toContain('theme={storefront.appearance?.theme}');
  expect(
    source.indexOf('class="product-related cart-suggestions"'),
  ).toBeGreaterThan(source.indexOf('<VendorCart'));
  expect(source).toContain('relatedEnabled !== false');
  expect(source).toContain('availability={preorder.availability}');
});
it('queues a suggested-product refresh behind an in-flight quantity update', async () => {
  const { container } = await mount();
  let complete!: (value: unknown) => void;
  const changed = { ...cart, lines: [{ ...cart.lines[0]!, quantity: 3 }] };
  call
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce({ cart: changed, preorder })
    .mockResolvedValueOnce({
      cart: { ...changed, totalWithTax: 8800 },
      preorder,
    });
  fireEvent.click(
    screen.getByRole('button', { name: 'Increase quantity for Large bag' }),
  );
  fireEvent(
    window,
    new CustomEvent('vendor-cart-updated', { detail: { storefrontId: '5' } }),
  );
  expect(call).toHaveBeenCalledTimes(1);
  complete({ cart: changed });
  await waitFor(() =>
    expect(container.querySelector('[data-cart-total]')).toHaveTextContent(
      '$88.00',
    ),
  );
  expect(call).toHaveBeenCalledTimes(3);
});
