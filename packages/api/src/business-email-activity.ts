import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { AppError } from './errors';
import { transport, type TransportOptions } from './transport';

export type BusinessEmailPurpose =
  | 'PURCHASE_CONFIRMATION'
  | 'REFUND_SETTLED'
  | 'ORDER_CANCELLED'
  | 'PICKUP_STATUS'
  | 'PREORDER_WINDOW_OPEN'
  | 'RESTOCK'
  | 'VENDOR_ANNOUNCEMENT'
  | 'MARKET_ANNOUNCEMENT'
  | 'APPLICATION_OPPORTUNITY'
  | 'LOYALTY_NOTIFICATION'
  | 'PURCHASE_REMINDER'
  | 'SALES_AND_PROMOTIONS'
  | 'PICKUP_REMINDER'
  | 'INVOICE_ISSUED'
  | 'INVOICE_DUE_SOON'
  | 'INVOICE_OVERDUE'
  | 'INVOICE_PAYMENT'
  | 'INVOICE_PAID'
  | 'INVOICE_REFUNDED'
  | 'INVOICE_CANCELLED'
  | 'MARKET_REMINDER'
  | 'MARKET_RESCHEDULED'
  | 'MARKET_CANCELLED'
  | 'APPLICATION_SUBMITTED'
  | 'APPLICATION_ACCEPTED'
  | 'APPLICATION_DECLINED'
  | 'APPLICATION_INFO_REQUESTED'
  | 'FINANCIAL_AGREEMENT'
  | 'BOOTH_ASSIGNED'
  | 'BOOTH_CHANGED'
  | 'DOCUMENT_REQUESTED'
  | 'DIRECT_MESSAGE';
export type BusinessEmailStatus =
  | 'SCHEDULED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'CAPTURED'
  | 'ACCEPTED'
  | 'DELIVERED'
  | 'FAILED'
  | 'CREDIT_BLOCKED'
  | 'SUPPRESSED'
  | 'CANCELLED'
  | 'UNKNOWN'
  | 'RECONCILIATION_REQUIRED';
export type BusinessEmailCategory = 'TRANSACTIONAL' | 'MARKETING';
export type BusinessEmailDateRange = { from: string; through: string };
export interface BusinessEmailActivityFilter {
  range: BusinessEmailDateRange;
  search?: string;
  status?: BusinessEmailStatus;
  category?: BusinessEmailCategory;
  purpose?: BusinessEmailPurpose;
  take?: number;
  skip?: number;
}
export interface BusinessEmailActivityItem {
  id: string;
  purpose: BusinessEmailPurpose;
  label: string;
  category: BusinessEmailCategory;
  status: BusinessEmailStatus;
  createdAt: string;
}
export interface BusinessEmailVolume {
  date: string;
  transactional: number;
  marketing: number;
}
export interface BusinessEmailDetail extends BusinessEmailActivityItem {
  senderName: string | null;
  senderAddress: string | null;
  replyTo: string | null;
  scheduledAt: string;
  batchedAt: string | null;
  submittedAt: string | null;
  acceptedAt: string | null;
  deliveredAt: string | null;
  capturedAt: string | null;
  skippedAt: string | null;
  retryAt: string | null;
  submissions: number;
  creditUsage: 'INCLUDED' | 'MONTHLY' | 'PURCHASED' | null;
  explanation: string | null;
  automations: { automationId: string; executionId: string; name: string }[];
  related: {
    label: string;
    reference: string;
    vendorOrderId: string | null;
    /** Authorized Admin route for the related record, when one exists. */
    path: string | null;
  } | null;
}
export interface BusinessEmailOverview {
  total: number;
  delivered: number;
  captured: number;
  pending: number;
  failed: number;
  creditBlocked: number;
  transactional: number;
  marketing: number;
  captureMode: boolean;
  deliveryRate: number | null;
  grouping: 'DAY' | 'WEEK';
  volume: BusinessEmailVolume[];
}

const summary = 'id purpose label category status createdAt';
const overview = parse(`
  query OwnBusinessEmailOverview($range: BusinessEmailDateRange!, $recent: BusinessEmailActivityFilter!) {
    ownBusinessEmailOverview(range: $range) {
      total delivered captured pending failed creditBlocked transactional marketing captureMode deliveryRate grouping
      volume { date transactional marketing }
    }
    ownBusinessEmailActivity(filter: $recent) { items { ${summary} } }
  }
`) as TypedDocumentNode<
  {
    ownBusinessEmailOverview: BusinessEmailOverview;
    ownBusinessEmailActivity: { items: BusinessEmailActivityItem[] };
  },
  { range: BusinessEmailDateRange; recent: BusinessEmailActivityFilter }
>;
const activity = parse(`
  query OwnBusinessEmailActivity($filter: BusinessEmailActivityFilter!) {
    ownBusinessEmailActivity(filter: $filter) { total items { ${summary} } }
  }
`) as TypedDocumentNode<
  {
    ownBusinessEmailActivity: {
      total: number;
      items: BusinessEmailActivityItem[];
    };
  },
  { filter: BusinessEmailActivityFilter }
>;
const detail = parse(`
  query OwnBusinessEmailActivityDetail($id: String!) {
    ownBusinessEmailActivityDetail(id: $id) {
      ${summary}
      senderName senderAddress replyTo scheduledAt batchedAt submittedAt acceptedAt deliveredAt
      capturedAt skippedAt retryAt submissions creditUsage explanation
      related { label reference vendorOrderId path }
      automations { automationId executionId name }
    }
  }
`) as TypedDocumentNode<
  { ownBusinessEmailActivityDetail: BusinessEmailDetail | null },
  { id: string }
>;

export function createBusinessEmailActivityApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  function handle(error: unknown): never {
    if (
      error instanceof AppError &&
      (error.kind === 'forbidden' || error.kind === 'authentication')
    )
      options.onAuthorityFailure?.();
    throw error;
  }
  return {
    overview: (range: BusinessEmailDateRange) =>
      run(
        { api: 'admin', document: overview },
        { range, recent: { range, take: 5 } },
      )
        .then((result) => ({
          summary: result.ownBusinessEmailOverview,
          recent: result.ownBusinessEmailActivity.items,
        }))
        .catch(handle),
    activity: (filter: BusinessEmailActivityFilter) =>
      run({ api: 'admin', document: activity }, { filter })
        .then((result) => result.ownBusinessEmailActivity)
        .catch(handle),
    detail: (id: string) =>
      run({ api: 'admin', document: detail }, { id })
        .then((result) => result.ownBusinessEmailActivityDetail)
        .catch(handle),
  };
}
