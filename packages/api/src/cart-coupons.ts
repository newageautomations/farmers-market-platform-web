import * as shop from './generated/shop';
import { AppError, couponValidationCodes } from './errors';
import type { transport } from './transport';

export type CartCoupon = Omit<
  shop.CartCouponsQuery['cartCoupons'][number],
  'state'
> & { state: 'APPLIED' | 'MINIMUM_NOT_MET' | 'UNAVAILABLE' };
/** `null` when the cart holds codes but their details could not be read. */
export type CartCouponDetails = {
  coupons?: readonly CartCoupon[] | null;
};

/** Loyalty rewards travel as coupon codes too; customers manage those as rewards. */
export function enteredCouponCodes(codes: readonly string[] = []) {
  return codes.filter((code) => !code.startsWith('LR_'));
}

/** Wording for a refused coupon, or nothing when the outcome is not a refusal. */
export function couponMessage(error: unknown) {
  return error instanceof AppError &&
    couponValidationCodes.includes(error.code ?? '')
    ? error.message
    : undefined;
}

/** Why the cart cannot continue to checkout while it holds a dead code. */
export function couponCheckoutIssue(coupons: CartCouponDetails['coupons']) {
  return coupons?.some((coupon) => coupon.state === 'UNAVAILABLE')
    ? new AppError('conflict', 'COUPON_NO_LONGER_AVAILABLE').message
    : '';
}

/** Coupon commands shared by the vendor and market storefront carts. */
export function cartCouponCommands(
  execute: ReturnType<typeof transport<'shop'>>,
) {
  return {
    /** Read after the cart, because reading the cart recalculates its discounts. */
    async withCoupons<T extends { couponCodes: readonly string[] }>(
      cart: T | null,
    ): Promise<(T & CartCouponDetails) | null> {
      if (!cart || !enteredCouponCodes(cart.couponCodes).length) return cart;
      try {
        const { cartCoupons } = await execute(
          { api: 'shop', document: shop.CartCouponsDocument },
          {},
        );
        return { ...cart, coupons: cartCoupons as readonly CartCoupon[] };
      } catch {
        // Coupon details never prevent viewing or correcting the cart.
        return { ...cart, coupons: null };
      }
    },
    async apply(code: string) {
      const { applyCouponCode: result } = await execute(
        { api: 'shop', document: shop.MarketApplyCouponDocument },
        { code },
      );
      if (result.__typename !== 'Order')
        throw new AppError(
          'validation',
          // The native answers would reveal whether a code exists.
          result.errorCode.startsWith('COUPON_CODE_')
            ? 'UNSUPPORTED_COUPON'
            : result.errorCode,
        );
    },
    async remove(code: string) {
      await execute(
        { api: 'shop', document: shop.MarketRemoveCouponDocument },
        { code },
      );
    },
  };
}
