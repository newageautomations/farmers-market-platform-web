import type { BoothInvoiceFee } from './booth-invoice';
import type { FinancialAgreementView } from './financial-agreements';

export type AdditionalChargeExpense =
  | { kind: 'REVISED' }
  | { kind: 'RENTAL'; rentalOptionId: number }
  | { kind: 'CUSTOM'; description: string; amountMinor: number };

export interface AdditionalChargeReview {
  marketId: number;
  vendorId: number;
  membershipId: number;
  occurrenceId: number;
  contentHash: string;
  terms: {
    expense: AdditionalChargeExpense;
    marketName: string;
    vendorName: string;
    startsAt: string;
    timezone: string;
    agreementId: number;
    authorizedBoothMinor: number;
    authorizedRentals: Array<{
      name: string;
      sourceId: number;
      quantity: number;
      unitMinor: number;
    }>;
    lines: Array<{
      description: string;
      quantity: number;
      unitMinor: number;
      lineMinor: number;
      currency: string;
    }>;
    paidMinor: number;
    originalPaidMinor?: number;
    ordinaryInvoiceId?: number | null;
    totalMinor: number;
    quote: BoothInvoiceFee;
    reason: string;
    disclosure: string;
    disclosureVersion: string;
    collectionCloses: 'OCCURRENCE_START' | null;
  };
}

export interface AdditionalChargeRequest extends AdditionalChargeReview {
  id: number;
  invoiceId?: number | null;
  createdAt: string;
  decidedAt?: string | null;
  approvalStatus:
    | 'PENDING'
    | 'APPROVED'
    | 'DECLINED'
    | 'WITHDRAWN'
    | 'SUPERSEDED'
    | 'INVALIDATED';
  paymentStatus:
    | 'UNPAID'
    | 'PROCESSING'
    | 'FAILED'
    | 'AUTHENTICATION_REQUIRED'
    | 'RECONCILIATION'
    | 'COLLECTED';
  futureAgreement?: FinancialAgreementView;
}

export interface AdditionalChargeContext {
  enabled: boolean;
  canProposePermanent?: boolean;
  membershipId?: number;
  timezone: string;
  options: Array<{
    occurrenceId: number;
    startsAt: string;
    agreementId: number;
    submissionId: number | null;
    boothMinor: number;
    maximumBoothMinor: number;
    currency: string;
    rentals: Array<{ optionId: number; name: string; quantity: number }>;
    supplementalRentals?: Array<{
      optionId: number;
      name: string;
      quantity: number;
    }>;
    issuedInvoices: Array<{ id: number; status: string }>;
  }>;
}
