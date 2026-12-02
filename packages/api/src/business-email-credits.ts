import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import type { BusinessEmailPurpose } from './business-email-activity';
import { AppError } from './errors';
import { createEmailCreditPurchaseApi } from './email-credit-purchases';
import { transport, type TransportOptions } from './transport';

export type EmailCreditCapacityState =
  'UNAVAILABLE' | 'AVAILABLE' | 'LOW' | 'EXHAUSTED';
export type EmailCreditFunding = 'INCLUDED' | 'PURCHASED';
export type EmailCreditActivityStatus =
  'GRANTED' | 'ADJUSTED' | 'RESERVED' | 'COMMITTED' | 'RELEASED';
export type EmailCreditActivityFilter = {
  skip?: number;
  take?: number;
  funding?: EmailCreditFunding;
};

export interface BusinessEmailCredits {
  enabled: boolean;
  configured: boolean;
  simulated: boolean;
  includedAllowance: number;
  includedConsumed: number;
  includedReserved: number;
  includedRemaining: number;
  purchasedAvailable: number;
  purchasedReserved: number;
  purchasedConsumed: number;
  purchasedAllowance: number;
  previousIncludedReserved: number;
  totalAvailable: number;
  totalRemaining: number;
  availableState: EmailCreditCapacityState;
  periodStart: string | null;
  periodEnd: string | null;
  nextRenewal: string | null;
}

export interface EmailCreditActivityItem {
  id: string;
  funding: EmailCreditFunding;
  status: EmailCreditActivityStatus;
  amount: number;
  date: string;
  purpose: BusinessEmailPurpose | null;
  activityId: string | null;
}

type EmailCreditUsageItem = Pick<
  EmailCreditActivityItem,
  'amount' | 'date' | 'purpose' | 'activityId'
>;

const balance = parse(`
  query OwnBusinessEmailCredits {
    ownBusinessEmailCredits {
      enabled configured simulated includedAllowance includedConsumed includedReserved
      includedRemaining purchasedAvailable purchasedReserved purchasedConsumed purchasedAllowance
      previousIncludedReserved totalAvailable totalRemaining availableState
      periodStart periodEnd nextRenewal
    }
  }
`) as TypedDocumentNode<
  { ownBusinessEmailCredits: BusinessEmailCredits },
  Record<string, never>
>;

const activity = parse(`
  query OwnBusinessEmailCreditActivity($filter: EmailCreditActivityFilter) {
    ownBusinessEmailCreditActivity(filter: $filter) {
      total
      items { id funding status amount date purpose activityId }
    }
  }
`) as TypedDocumentNode<
  {
    ownBusinessEmailCreditActivity: {
      total: number;
      items: EmailCreditActivityItem[];
    };
  },
  { filter: EmailCreditActivityFilter }
>;

export function createBusinessEmailCreditsApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  function handle(error: unknown): never {
    if (
      error instanceof AppError &&
      ['forbidden', 'authentication'].includes(error.kind)
    ) {
      options.onAuthorityFailure?.();
    }
    throw error;
  }
  const readActivity = (filter: EmailCreditActivityFilter) =>
    run({ api: 'admin', document: activity }, { filter })
      .then((result) => result.ownBusinessEmailCreditActivity)
      .catch(handle);

  return {
    ...createEmailCreditPurchaseApi(options),
    balance: () =>
      run({ api: 'admin', document: balance }, {})
        .then((result) => result.ownBusinessEmailCredits)
        .catch(handle),
    activity: readActivity,
    async usageHistory() {
      const emails = new Map<string, EmailCreditUsageItem>();
      const seen = new Set<string>();
      // The ledger API paginates before filtering. Group committed entries
      // across ledger pages before the UI paginates the resulting emails.
      let skip = 0;
      let total = Infinity;
      while (skip < total) {
        const page = await readActivity({ skip, take: 100 });
        if (!page.items.length) break;
        total = Math.min(total, page.total);
        skip += page.items.length;
        for (const {
          id,
          activityId,
          status,
          amount,
          date,
          purpose,
        } of page.items) {
          if (status !== 'COMMITTED' || seen.has(id)) continue;
          seen.add(id);
          const key = activityId ? `email:${activityId}` : `ledger:${id}`;
          const previous = emails.get(key);
          emails.set(key, {
            amount: (previous?.amount ?? 0) + amount,
            date:
              previous && Date.parse(previous.date) > Date.parse(date)
                ? previous.date
                : date,
            purpose: previous?.purpose ?? purpose,
            activityId,
          });
        }
      }
      return Array.from(emails, ([key, email]) => ({ key, ...email })).sort(
        (left, right) => Date.parse(right.date) - Date.parse(left.date),
      );
    },
  };
}
