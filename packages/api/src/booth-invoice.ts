import * as g from './generated/admin';
import { transport, type TransportOptions } from './transport';
import type { BoothInvoice, MarketOperationsData } from './market-operations';
export interface BoothInvoiceFee {
  base: number;
  eligible: number;
  platform: number;
  recovery: number;
  fee: number;
  feeTax: number;
  gross: number;
  currency: string;
  policy: string;
}
export interface BoothInvoiceCollection {
  id: number | string;
  invoiceId: number;
  state:
    | 'PREPARED'
    | 'CARD_REQUIRED'
    | 'PROCESSING'
    | 'CAPTURED'
    | 'COMPLETED'
    | 'CANCELED'
    | 'REVIEW';
  active: boolean;
  quote: BoothInvoiceFee;
  reviewCode: string | null;
  createdAt?: string;
  automatic?: boolean;
  /** Phase G.4: a saved-card collection started by a scheduled collection. */
  scheduled?: boolean;
}
export type AutomaticCollectionState =
  | 'REQUESTED'
  | 'PROCESSING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'AUTHENTICATION_REQUIRED'
  | 'RECONCILIATION_REQUIRED';
export interface AutomaticCollectionResult {
  invoiceId: number;
  state: AutomaticCollectionState;
  reason: string | null;
}
export type AutomaticCollectionTarget = {
  membershipId?: number;
  occurrenceId?: number;
  invoiceId?: number;
  additionalChargeId?: number;
};
export interface AutomaticCollectionPreview {
  occurrenceId: number;
  additionalChargeId?: number;
  obligationKey?: string;
  expenseLabel?: string;
  startsAt: string;
  timezone: string;
  invoiceId?: number;
  invoiceStatus?: string;
  state?: AutomaticCollectionState | null;
  reason: string | null;
  previewKey?: string;
  vendor?: string;
  lines?: (BoothInvoice['lines'][number] & {
    sourceType: 'BOOTH' | 'RENTAL' | 'CUSTOM';
  })[];
  adjustmentMinor?: number;
  paidMinor?: number;
  quote?: BoothInvoiceFee;
  maximumCardPaymentMinor?: number;
}
export type AutomaticBatchRead = { mode: 'AUTOMATIC_COLLECTION_BATCH' } & (
  | { view: 'AVAILABILITY' | 'OVERVIEW' }
  | { view: 'PREVIEW'; obligationKeys: string[] }
  | { view: 'RESULTS'; batchId: number }
);
export interface AutomaticBatchVendor {
  obligationKey: string;
  membershipId?: number;
  vendor: string;
  booth?: string;
  invoiceId?: number;
  authorization?: MarketOperationsData['membershipPaymentStatus'];
  lines: Array<
    NonNullable<AutomaticCollectionPreview['lines']>[number] & {
      sourceId: number;
    }
  >;
  currency?: string;
  eligibleMinor?: number;
  outstandingMinor?: number;
  eligible: boolean;
  state?: AutomaticCollectionState | null;
  reason?: string | null;
}
/**
 * Settled online payments of one invoice: the amount applied to the invoice
 * (`base`), the online processing fee with any fee tax (`fee`) and the total
 * charged to the card (`gross`). The fee is never part of the invoice total,
 * paid or outstanding amounts. Null when nothing was paid online.
 */
export function settledOnlineCharges(
  collections: ReadonlyArray<Pick<BoothInvoiceCollection, 'state' | 'quote'>> = [],
): Pick<BoothInvoiceFee, 'base' | 'fee' | 'gross' | 'currency'> | null {
  const settled = collections.filter((c) => c.state === 'COMPLETED' && c.quote);
  if (!settled.length) return null;
  return settled.reduce(
    (total, { quote }) => ({
      ...total,
      base: total.base + quote.base,
      fee: total.fee + quote.fee + quote.feeTax,
      gross: total.gross + quote.gross,
    }),
    { base: 0, fee: 0, gross: 0, currency: settled[0]!.quote.currency },
  );
}
export type AutomaticBatchTotals = Pick<
  BoothInvoiceFee,
  'base' | 'fee' | 'feeTax' | 'gross' | 'currency'
>;
export interface AutomaticBatchPreview {
  previewKey: string;
  totals: AutomaticBatchTotals;
  rows: Array<{
    obligationKey: string;
    vendor: string;
    invoiceId?: number;
    paidMinor: number;
    quote: BoothInvoiceFee;
  }>;
}
/** Who started a collection: a market manager, or the market's schedule (Phase F). */
export type AutomaticBatchSource = 'MANAGER' | 'SCHEDULED';
export interface AutomaticBatchResult {
  batchId: number;
  createdAt: string;
  source?: AutomaticBatchSource;
  /** The scheduled run this collection belongs to. */
  scheduled?: {
    scheduleId: number;
    scheduledFor: string;
    state: string;
  } | null;
  /** Vendors a scheduled run did not include, with the reason. Nothing was attempted for them. */
  skipped?: Array<{
    obligationKey: string;
    vendor: string;
    invoiceId: number | null;
    reason: string;
    state: 'SKIPPED';
  }>;
  reviewedTotals: AutomaticBatchTotals;
  settledTotals: AutomaticBatchTotals;
  rows: Array<{
    obligationKey: string;
    vendor: string;
    invoiceId?: number | null;
    quote: BoothInvoiceFee;
    state: AutomaticCollectionState | 'QUEUED' | 'ELIGIBILITY_CHANGED';
    reason?: string | null;
  }>;
}
export interface AutomaticBatchProjection {
  available?: boolean;
  hasBatches?: boolean;
  maxBatchSize?: number;
  batches?: Array<{
    id: number;
    createdAt: string;
    source?: AutomaticBatchSource;
  }>;
  rows?: AutomaticBatchVendor[];
  preview?: AutomaticBatchPreview;
  result?: AutomaticBatchResult;
}
export interface BoothInvoicePayment extends BoothInvoiceCollection {
  publishableKey: string;
  account: string;
  consentPolicy: string;
  clientSecret?: string;
}
export interface BoothInvoiceDetail {
  occurrenceStatus?: 'scheduled' | 'cancelled';
  invoice: BoothInvoice;
  marketName: string;
  eligible: boolean;
  unavailable: string;
  /** Amounts shown before preparation, or the frozen quote for an active attempt. */
  paymentQuote?: BoothInvoiceFee | null;
  payments: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    method: string;
    paidAt: string;
  }>;
  collections: BoothInvoiceCollection[];
}
export function createBoothInvoiceApi(options: TransportOptions) {
  const run = transport('admin', options);
  return {
    detail: async (invoiceId: number) =>
      (
        await run(
          { api: 'admin', document: g.OwnBoothInvoiceDocument },
          { invoiceId },
        )
      ).ownBoothInvoice as unknown as BoothInvoiceDetail,
    prepare: async (invoiceId: number) =>
      (
        await run(
          { api: 'admin', document: g.PrepareBoothInvoicePaymentDocument },
          { invoiceId },
        )
      ).prepareBoothInvoicePayment as unknown as BoothInvoicePayment,
    act: async (
      invoiceId: number,
      action: 'CONFIRM' | 'STATUS' | 'CANCEL',
      consent?: string,
    ) =>
      (
        await run(
          { api: 'admin', document: g.BoothInvoicePaymentDocument },
          { invoiceId, action, consent },
        )
      ).boothInvoicePayment as unknown as BoothInvoicePayment | null,
  };
}
export type BoothInvoiceApi = ReturnType<typeof createBoothInvoiceApi>;
