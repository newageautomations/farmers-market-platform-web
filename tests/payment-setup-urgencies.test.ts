import { expect, it } from 'vitest';
import { paymentSetupUrgencies } from '../apps/admin/src/vendor/dashboard-data';

/** Phase D.1: owner-only urgent requests point at the authorization holder's Booth fees section. */
it('links membership and application holders to their booth fees sections', () => {
  const items = paymentSetupUrgencies(
    [
      {
        membershipId: 4,
        submissionId: null,
        marketName: 'Boerne Farmers Market',
        renew: true,
      },
      {
        membershipId: null,
        submissionId: 9,
        marketName: 'Boerne Farmers Market',
        renew: false,
      },
    ],
    '35',
  );
  expect(items.map((item) => [item.id, item.title, item.href])).toEqual([
    [
      'payment-setup:4',
      'Renew automatic payment authorization',
      '/vendor/markets/4?channel=35#booth-fees',
    ],
    [
      'payment-setup:application:9',
      'Authorize a payment method',
      '/vendor/applications/9?channel=35#booth-fees',
    ],
  ]);
});
