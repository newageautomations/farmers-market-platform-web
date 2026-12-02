import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  CheckoutTotals,
  OrderTotals,
} from '../apps/storefront/src/components/CartTotals';
import type { CheckoutView } from '@market/api';

const rows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('dl > div')).map((row) => [
    row.querySelector('dt')!.textContent,
    row.querySelector('dd')!.textContent,
  ]);

describe('order summary totals', () => {
  it('shows Subtotal, Discount, Tax, Preorder fee and Total due that add up', () => {
    // $19.00 of goods and a $1.00 pickup fee less a $2.00 discount, $1.57 tax
    // and a $0.75 fee: Subtotal is before the discount, the pickup fee inside it.
    const { container } = render(
      <OrderTotals
        total={2032}
        tax={157}
        discount={200}
        preorderFee={75}
        currency="USD"
      />,
    );
    expect(rows(container)).toEqual([
      ['Subtotal', '$20.00'],
      ['Discount', '-$2.00'],
      ['Tax', '$1.57'],
      ['Preorder fee', '$0.75'],
      ['Total due', '$20.32'],
    ]);
  });

  it('leaves out Discount and Tax when there are none and says when the fee is not quoted yet', () => {
    const { container } = render(
      <OrderTotals
        total={1800}
        tax={0}
        discount={0}
        preorderFee={null}
        currency="USD"
      />,
    );
    expect(rows(container)).toEqual([
      ['Subtotal', '$18.00'],
      ['Preorder fee', 'Calculated at payment'],
      ['Total due', '$18.00'],
    ]);
  });

  it('adds every checkout tax into one row and takes the quoted fee', () => {
    const view = {
      total: 2032,
      currency: 'USD',
      taxes: [
        { name: 'State', total: 120 },
        { name: 'City', total: 37 },
      ],
      discounts: [],
      preorderFee: { quoteId: '1', total: 2032, preorderFee: 75, vendors: [] },
    } as unknown as CheckoutView;
    render(<CheckoutTotals view={view} />);
    const list = screen.getByText('Tax').closest('dl')!;
    expect(within(list).getByText('$1.57')).toBeTruthy();
    expect(within(list).getByText('$18.00')).toBeTruthy();
    expect(within(list).queryByText(/State|City|included/)).toBeNull();
    expect(within(list).queryByText('Discount')).toBeNull();
  });

  it('itemizes checkout discounts before tax so the rows add up', () => {
    // $20.00 of goods, a $2.00 sale and a $1.00 coupon, 8.25% tax on $17.00.
    const view = {
      total: 1840,
      currency: 'USD',
      taxes: [{ name: 'Sales tax', total: 140 }],
      discounts: [
        { name: 'Product sale', total: -217, totalBeforeTax: -200 },
        { name: 'SPRING', total: -108, totalBeforeTax: -100 },
      ],
      preorderFee: null,
    } as unknown as CheckoutView;
    const { container } = render(<CheckoutTotals view={view} />);
    expect(rows(container)).toEqual([
      ['Subtotal', '$20.00'],
      ['Discount', '-$3.00'],
      ['Tax', '$1.40'],
      ['Preorder fee', 'Calculated at payment'],
      ['Total due', '$18.40'],
    ]);
  });
});
