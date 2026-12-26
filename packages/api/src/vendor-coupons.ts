import * as g from './generated/admin';
import { AppError } from './errors';
import { transport, type Operation, type TransportOptions } from './transport';

export type VendorCouponKind = 'PERCENTAGE' | 'FIXED';
/** Derived by the backend: an active coupon whose end date passed is EXPIRED. */
export type VendorCouponState = 'ACTIVE' | 'EXPIRED' | 'DISABLED';
export type VendorCoupon = Omit<g.VendorCouponFragment, 'kind' | 'state'> & {
  /** PERCENTAGE values are whole percentages; FIXED values are cents. */
  kind: VendorCouponKind;
  state: VendorCouponState;
};
export type VendorCouponList = {
  items: readonly VendorCoupon[];
  totalItems: number;
};
export type VendorCouponInput = {
  code: string;
  kind: VendorCouponKind;
  value: number;
  minimum: number;
  /** Empty means every product. */
  eligibleVariantIds: readonly string[];
  /** Both or neither. `localEnd` is `YYYY-MM-DDTHH:mm`. */
  localEnd?: string;
  timezone?: string;
};
export type VendorCouponChange = {
  value: number;
  minimum: number;
  status: 'ACTIVE' | 'DISABLED';
  /** Omit to leave the products unchanged; empty means every product. */
  eligibleVariantIds?: readonly string[];
  /** Omit to leave the end date unchanged; `null` removes it. */
  end?: { localEnd: string; timezone: string } | null;
};

export function createVendorCouponsApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  const request = <R, V>(operation: Operation<'admin', R, V>, variables: V) =>
    run(operation, variables).catch((error: unknown) => {
      if (
        error instanceof AppError &&
        ['authentication', 'forbidden'].includes(error.kind)
      )
        options.onAuthorityFailure?.();
      throw error;
    });
  return {
    list: async (
      search: string,
      status: VendorCouponState | null,
      skip: number,
    ) =>
      (
        await request(
          { api: 'admin', document: g.VendorCouponsDocument },
          { search, status, skip },
        )
      ).ownVendorCoupons as VendorCouponList,
    create: async (input: VendorCouponInput) =>
      (
        await request(
          { api: 'admin', document: g.VendorCouponCreateDocument },
          {
            input: {
              ...input,
              localEnd: input.localEnd,
              timezone: input.timezone,
            },
          },
        )
      ).createOwnVendorCoupon as VendorCoupon,
    /** The version read with the coupon travels along, so a concurrent edit is refused. */
    edit: async (coupon: VendorCoupon, change: VendorCouponChange) =>
      (
        await request(
          { api: 'admin', document: g.VendorCouponEditDocument },
          {
            id: coupon.id,
            value: change.value,
            minimum: change.minimum,
            status: change.status,
            expectedVersion: coupon.version,
            eligibleVariantIds: change.eligibleVariantIds,
            localEnd: change.end?.localEnd,
            timezone: change.end?.timezone,
            clearEnd: change.end === null ? true : undefined,
          },
        )
      ).editOwnVendorCoupon as VendorCoupon,
  };
}
export type VendorCouponsApi = ReturnType<typeof createVendorCouponsApi>;
