import {
  createBusinessEmailCreditsApi,
  type EmailCreditActivityItem,
} from '@market/api';
import { expect, it, vi } from 'vitest';

it('totals committed credits by email across ledger pages', async () => {
  const firstDate = '2026-11-29T13:00:00Z';
  const lastDate = '2026-11-30T13:00:00Z';
  const item: EmailCreditActivityItem = {
    id: 'first-commit',
    activityId: 'email-1',
    status: 'COMMITTED',
    funding: 'INCLUDED',
    amount: 2,
    date: firstDate,
    purpose: 'VENDOR_ANNOUNCEMENT',
  };
  const entries: EmailCreditActivityItem[] = [
    { ...item, id: 'release', status: 'RELEASED', amount: 9 },
    item,
    { ...item, id: 'reserve', status: 'RESERVED', amount: 7 },
    {
      ...item,
      id: 'second-commit',
      funding: 'PURCHASED',
      amount: 3,
      date: lastDate,
    },
    { ...item, id: 'other-commit', activityId: 'email-2', amount: 1 },
  ];
  const offsets: number[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
    const {
      variables: {
        filter: { skip },
      },
    } = JSON.parse(String(init?.body)) as {
      variables: { filter: { skip: number } };
    };
    offsets.push(skip);
    return new Response(
      JSON.stringify({
        data: {
          ownBusinessEmailCreditActivity: {
            total: entries.length,
            items: entries.slice(skip, skip + 2),
          },
        },
      }),
    );
  });
  const api = createBusinessEmailCreditsApi({
    endpoint: 'http://localhost/admin-api',
    channelToken: 'fixture',
    fetch,
  });

  const usage = await api.usageHistory();

  expect(offsets).toEqual([0, 2, 4]);
  expect(
    usage.map(({ activityId, amount, date }) => ({ activityId, amount, date })),
  ).toEqual([
    { activityId: 'email-1', amount: 5, date: lastDate },
    { activityId: 'email-2', amount: 1, date: firstDate },
  ]);
});
