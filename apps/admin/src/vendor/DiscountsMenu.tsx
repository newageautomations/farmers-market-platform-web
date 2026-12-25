import { FarmstandIcon } from '@market/ui/farmstand';
import { WorkspaceMenu } from '../WorkspaceMenu';
import { go } from './common';

const paths = {
  automatic: '/vendor/products/sales',
  coupons: '/vendor/products/sales/coupons',
} as const;

/** The Discounts page's two views, in the shared segmented route menu. */
export function DiscountsMenu({ view }: { view: keyof typeof paths }) {
  return (
    <WorkspaceMenu
      className="discounts-menu"
      label="Discounts"
      value={view}
      onChange={(next) => go(paths[next])}
      items={[
        {
          value: 'automatic',
          label: 'Automatic discounts',
          href: paths.automatic,
          icon: <FarmstandIcon name="percent" />,
        },
        {
          value: 'coupons',
          label: 'Coupon codes',
          href: paths.coupons,
          icon: <FarmstandIcon name="tag" />,
        },
      ]}
    />
  );
}
