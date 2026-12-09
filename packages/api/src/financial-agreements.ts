/**
 * Phase C booth pricing and financial agreements. Shapes mirror the backend `agreements.model.ts` and
 * `agreement.service.ts` projections. The server computes every amount; clients only display them and echo the
 * offer hash back when the vendor accepts.
 */
export type PricingBasis = 'PER_OCCURRENCE';
export type AgreementScope = 'SELECTED_DATES' | 'CONTINUING';
export type BoothFlexibility = { kind: 'FIXED' | 'PERCENT'; value: number };
export type AgreementStatus =
  | 'PROPOSED'
  | 'ACCEPTED'
  | 'EFFECTIVE'
  | 'DECLINED'
  | 'SUPERSEDED'
  | 'VOID'
  | 'CANCELLED';

export interface BoothPricingCategory {
  id: number;
  revision: number;
  name: string;
  description: string;
  priceMinor: number;
  currency: string;
  pricingBasis: PricingBasis;
  spaceRequirements: string;
  widthFeet: number | null;
  depthFeet: number | null;
  status: 'ACTIVE' | 'RETIRED';
  sortOrder: number;
  retiredAt: string | null;
}
export interface BoothFinancialPolicy {
  id: number;
  versionNumber: number;
  paymentTerms: string;
  dueDays: number | null;
  cancellationTerms: string;
  refundTerms: string;
  flexibility?: BoothFlexibility | null;
  createdAt: string;
}
export interface FinancialAcceptanceWording {
  version: string;
  text: string;
  feesText?: string;
  paymentAuthorization: string;
}
/** The pricing section of a published application form. Null when the form does not offer booth pricing. */
export interface FinancialOffer {
  categories: Array<
    Pick<
      BoothPricingCategory,
      | 'id'
      | 'name'
      | 'description'
      | 'priceMinor'
      | 'currency'
      | 'pricingBasis'
      | 'spaceRequirements'
      | 'widthFeet'
      | 'depthFeet'
    >
  >;
  paymentTerms: string;
  dueDays: number | null;
  cancellationTerms: string;
  refundTerms: string;
  acceptance: FinancialAcceptanceWording;
}
export interface FinancialLine {
  key: string;
  kind: 'BOOTH' | 'RENTAL';
  sourceId: number;
  sourceRevision: number;
  name: string;
  description: string;
  basis: PricingBasis;
  unitMinor: number;
  quantity: number;
  perOccurrenceMinor: number;
  occurrenceIds: number[];
  totalMinor: number;
  /** Booth line only: the category's space at the time the terms were made. */
  spaceRequirements?: string;
  widthFeet?: number | null;
  depthFeet?: number | null;
}
/** Quantity-based booth fee terms (v1–v4). Existing agreements keep this shape. */
export interface LegacyFinancialTerms {
  additionalChargeScope?: { occurrenceId: number; includesOccurrence: boolean };
  paymentArrangementVersion?: number;
  schema: string;
  scope?: AgreementScope;
  boothLimit?: {
    flexibility: BoothFlexibility | null;
    allowanceMinor: number;
    maximumBoothMinor: number;
    maximumPerOccurrenceMinor: number;
    description: string;
  };
  market: { id: number; name: string };
  vendor: { id: number; name: string } | null;
  /** Application series. Membership-backed agreements carry `membership` instead. */
  application?: { templateVersionId: number; name: string };
  membership?: { id: number };
  currency: string;
  occurrences: Array<{
    id: number;
    startsAt: string;
    endsAt: string;
    venue: string;
  }>;
  lines: FinancialLine[];
  totals: {
    oneTimeMinor: number;
    perOccurrenceMinor: number;
    occurrenceCount: number;
    totalMinor: number;
  };
  payment: {
    policyId: number | null;
    policyVersion: number | null;
    terms: string;
    dueDays: number | null;
    /**
     * Current automatic terms use market-initiated collection. Older stored terms may name a retired
     * method; they are shown as recorded and never re-interpreted.
     */
    collection?: { method: string; timing: string };
  };
  automaticPaymentLimits?: {
    /** CONTINUING covers future approved participation; SELECTED_DATES covers only `occurrenceIds`. */
    coverage?: AgreementScope;
    occurrenceIds: number[];
    /** At most one automatic payment for each covered market date. */
    maximumPaymentsPerOccurrence?: 1;
    collectionWindow?: {
      opens: 'PARTICIPATION_CONFIRMED';
      closes: 'OCCURRENCE_START' | 'NO_DATE_CUTOFF';
    };
    /** Finite (SELECTED_DATES) authorizations only. Not shown to vendors as a combined maximum. */
    maximumPayments?: number;
    maximumBoothMinor: number;
    maximumMarketFeesMinor: number;
    maximumCardPaymentMinor: number;
    maximumTotalCardPaymentsMinor?: number;
    feePolicy: string;
    processingAssumption: string;
    taxPolicy: 'EXPLICIT_NO_FEE_TAX_TEST';
    description: string;
  };
  cancellation: { terms: string; refundTerms: string };
  onlinePaymentFee: {
    available: boolean;
    estimate: true;
    policy: string;
    assumption: string;
    description: string;
    perOccurrence: Array<{
      occurrenceId: number;
      baseMinor: number;
      feeMinor: number;
      grossMinor: number;
    }>;
    totalFeeMinor: number;
    totalGrossMinor: number;
  };
  tax: { treatment: string; description: string };
  conditions: string[];
  acceptance: FinancialAcceptanceWording;
}
/** Phase G.3: one market-wide price per booth type and rental option. */
export interface UnitRate {
  key: string;
  kind: 'BOOTH' | 'RENTAL';
  sourceId: number;
  sourceRevision: number;
  name: string;
  description: string;
  /** An explicitly free booth type. */
  free: boolean;
  marketUnitMinor: number;
  discountMinor: number;
  unitMinor: number;
  maximumUnitMinor: number;
  spaceRequirements?: string;
  widthFeet?: number | null;
  depthFeet?: number | null;
}
/** Phase G.3 market-wide per-unit financial terms. */
export interface PerUnitFinancialTerms {
  schema: 'market-financial-terms-v5';
  paymentArrangementVersion?: number;
  market: { id: number; name: string };
  vendor: { id: number; name: string } | null;
  application?: { templateVersionId: number; name: string };
  membership?: { id: number };
  currency: string;
  coverage: { scope: 'MARKET_WIDE'; description: string };
  rates: UnitRate[];
  flexibility: BoothFlexibility | null;
  charges: {
    quantities: 'ACTUAL_ALLOCATIONS';
    payments: 'PER_OUTSTANDING_EXPENSE';
    description: string;
  };
  payment: {
    policyId: number | null;
    policyVersion: number | null;
    terms: string;
    dueDays: number | null;
    collection: { method: string; timing: string };
  };
  cancellation: { terms: string; refundTerms: string };
  onlinePaymentFee: {
    available: boolean;
    estimate: true;
    policy: string;
    assumption: string;
    description: string;
  };
  tax: { treatment: string; description: string };
  conditions: string[];
  acceptance: FinancialAcceptanceWording;
  transition?: { fromSchema: string; description: string };
}
export type FinancialTerms = LegacyFinancialTerms | PerUnitFinancialTerms;
export const perUnitTermsSchema = 'market-financial-terms-v5';
export function isPerUnitTerms(
  terms: FinancialTerms | null | undefined,
): terms is PerUnitFinancialTerms {
  return terms?.schema === perUnitTermsSchema;
}
/** Terms the market collects from a saved card: per-unit terms, or legacy terms with automatic payment limits. */
export function usesSavedCard(terms: FinancialTerms | null | undefined) {
  if (!terms) return false;
  return isPerUnitTerms(terms)
    ? terms.payment.collection.method === 'MARKET_INITIATED'
    : !!terms.automaticPaymentLimits;
}
/** Who may accept terms for the selected business: only its protected owner. */
export type FinancialAcceptanceRole =
  'OWNER' | 'TEAM_MEMBER' | 'NO_BUSINESS_ACCOUNT';
export interface FinancialQuote {
  terms: FinancialTerms;
  contentHash: string;
  acceptance: FinancialAcceptanceRole;
}
/** Sent with a submission: the reviewed offer and the owner's explicit, separate acceptance. */
export interface SubmissionFinancialInput {
  categoryId: number;
  offerHash: string;
  accept: boolean;
  acceptanceVersion?: string;
  feesAccepted?: boolean;
  termsAccepted?: boolean;
  /** Automatic-payment markets: the owner's verified card setup for this pending application. */
  paymentSetupId?: string;
}
export interface FinancialLineChange {
  key: string;
  name: string;
  change: 'ADDED' | 'REMOVED' | 'CHANGED' | 'UNCHANGED';
  previousUnitMinor: number | null;
  proposedUnitMinor: number | null;
  previousQuantity: number | null;
  proposedQuantity: number | null;
  previousTotalMinor: number;
  proposedTotalMinor: number;
}
export interface LegacyFinancialTermsDiff {
  schema?: 'LEGACY';
  previousTotalMinor: number;
  proposedTotalMinor: number;
  differenceMinor: number;
  lines: FinancialLineChange[];
  addedOccurrenceIds: number[];
  removedOccurrenceIds: number[];
  paymentTermsChanged: boolean;
  cancellationTermsChanged: boolean;
}
type RateFacts = {
  marketUnitMinor: number;
  discountMinor: number;
  unitMinor: number;
  maximumUnitMinor: number;
  quantity?: number;
};
export interface RateChange {
  key: string;
  name: string;
  kind: 'BOOTH' | 'RENTAL';
  change:
    'ADDED' | 'REMOVED' | 'INCREASED' | 'DECREASED' | 'CHANGED' | 'UNCHANGED';
  previous: RateFacts | null;
  proposed: RateFacts | null;
}
/** What per-unit terms change compared with the terms they would replace. */
export interface PerUnitTermsDiff {
  schema: 'PER_UNIT';
  initial: boolean;
  /** Present when the previous terms were quantity-based. */
  transition: {
    fromSchema: string;
    boothQuantity: number;
    rentals: Array<{ name: string; quantity: number }>;
    maximumCardPaymentMinor: number | null;
    paymentsPerDate: number | null;
    selectedDates: number | null;
  } | null;
  rates: RateChange[];
  flexibilityChanged: boolean;
  paymentTermsChanged: boolean;
  cancellationTermsChanged: boolean;
}
export type FinancialTermsDiff = LegacyFinancialTermsDiff | PerUnitTermsDiff;
export function isPerUnitDiff(
  diff: FinancialTermsDiff | null | undefined,
): diff is PerUnitTermsDiff {
  return diff?.schema === 'PER_UNIT';
}
/** The manager's review of per-unit terms before sending them. */
export interface FinancialTermsPreview {
  previousTerms?: FinancialTerms | null;
  effectiveAgreementId?: number | null;
  terms: PerUnitFinancialTerms;
  contentHash: string;
  diff: PerUnitTermsDiff;
  unchanged: boolean;
  expectedAgreementId: number | null;
  pending: { id: number; source: 'MANAGER' | 'PRICING_UPDATE' } | null;
  awaitingAuthorization: boolean;
  catalog: {
    booths: Array<{ key: string; priceMinor: number }>;
    rentals: Array<{ key: string; priceMinor: number }>;
  };
}
/** Whether a catalog price save sends updated financial terms to vendors. */
export interface PricingChange {
  kind: 'BOOTH' | 'RENTAL';
  id: number | null;
  priceMinor: number;
  active: boolean;
  previousPriceMinor: number | null;
  previousName: string | null;
  qualifying: boolean;
  affectedVendors: number;
  requiresConfirmation: boolean;
}
/** A manager's acknowledgment, bound to the price it confirms. */
export type FinancialTermsUpdateConfirmation = {
  confirmed: true;
  priceMinor: number;
};
/** Per-unit review of saved allocations against the vendor's current terms. */
export interface PerUnitReview {
  agreementId: number;
  versionNumber: number;
  currency: string;
  collection: 'UNAVAILABLE_PENDING_UNIT_ACCOUNTING';
  dates: Array<{
    occurrenceId: number;
    startsAt: string;
    withinTerms: boolean;
    items: Array<{
      kind: 'BOOTH' | 'RENTAL';
      label: string;
      name: string | null;
      quantity: number;
      unitMinor: number | null;
      maximumUnitMinor: number | null;
      status:
        | 'WITHIN_TERMS'
        | 'TYPE_UNKNOWN'
        | 'TYPE_NOT_COVERED'
        | 'PRICE_UNKNOWN'
        | 'CURRENCY_MISMATCH'
        | 'ABOVE_MAXIMUM';
    }>;
    invoices: Array<{
      id: number;
      status: string;
      totalMinor: number;
      paidMinor: number;
      agreementId: number | null;
      currentAgreement: boolean;
    }>;
  }>;
}
export interface FinancialAgreementView {
  id: number;
  /** Exactly one of submissionId (application series) and membershipId (membership series). */
  submissionId: number | null;
  membershipId?: number | null;
  vendorId: number;
  versionNumber: number;
  previousAgreementId: number | null;
  origin: 'APPLICATION' | 'AMENDMENT' | 'MEMBERSHIP';
  status: AgreementStatus;
  terms: FinancialTerms;
  contentHash: string;
  currency: string;
  totalMinor: number;
  reason: string;
  proposedAt: string;
  acceptedAt: string | null;
  acceptanceVersion: string | null;
  accepted: boolean;
  statusChangedAt: string;
  /** Phase G.3: a manager proposal or the consolidated update after market pricing changed. */
  proposalSource?: 'MANAGER' | 'PRICING_UPDATE';
  diff?: FinancialTermsDiff;
  /**
   * What an ACCEPTED version still waits for before it takes effect (null otherwise). Automatic-payment terms
   * need the owner's verified payment authorization; application terms also need market approval.
   */
  activation?: AgreementActivation | null;
}
export interface AgreementActivation {
  marketApproval: boolean;
  paymentAuthorization: boolean;
}
/** Agreement history for one application, as managers (with current prices) or vendors see it. */
export type PaymentArrangement = 'MANUAL_INVOICING' | 'AUTOMATIC_PAYMENTS';

export interface MarketPaymentArrangement {
  arrangement: PaymentArrangement;
  version: number;
  automaticAvailable: boolean;
}

/** Phase F: when scheduled collection starts, relative to an occurrence's local market date. */
export type CollectionTiming = 'BEFORE' | 'ON' | 'AFTER';
export interface CollectionSchedule {
  timing: CollectionTiming;
  /** 0 for ON; 1–30 calendar days for BEFORE and AFTER. */
  offsetDays: number;
  /** HH:mm in the market's time zone. */
  localTime: string;
}
export type OccurrenceAutomationMode = 'INHERIT' | 'CUSTOM' | 'DISABLED';
export type ScheduledCollectionStatus =
  | 'DISABLED'
  | 'SCHEDULED'
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'MISSED'
  | 'CANCELED'
  | 'SUSPENDED';

/** Market default for scheduled collection, read with the payment arrangement. */
export interface MarketPaymentAutomation {
  /** Automatic payments is selected and this environment can run scheduled collection. */
  available: boolean;
  automaticPayments: boolean;
  timeZone: string;
  revision: number;
  enabled: boolean;
  schedule: CollectionSchedule | null;
  summary: string | null;
  suspended: { at: string; reason: string | null } | null;
  nextCollection: { occurrenceId: number; scheduledFor: string } | null;
}

/** One occurrence's effective schedule and its run, if one started. */
export interface OccurrencePaymentAutomation {
  occurrenceId: number;
  timeZone: string;
  market: Pick<
    MarketPaymentAutomation,
    'available' | 'enabled' | 'schedule' | 'summary' | 'suspended'
  >;
  override: {
    revision: number;
    mode: OccurrenceAutomationMode;
    schedule: CollectionSchedule | null;
  };
  effective: {
    enabled: boolean;
    source: 'MARKET' | 'OCCURRENCE' | null;
    schedule: CollectionSchedule | null;
    summary: string | null;
  };
  status: ScheduledCollectionStatus;
  reason: string | null;
  scheduledFor: string | null;
  windowEndsAt: string | null;
  run: {
    batchId: number;
    startedAt: string | null;
    completedAt: string | null;
    skipped: number;
    collected?: number;
    failed?: number;
    unresolved?: number;
    queued?: number;
  } | null;
}

export interface ApplicationFinancial {
  /** Membership projection: application whose series governs this relationship. */
  proposalSubmissionId?: number | null;
  conflictingSeries?: boolean;
  arrangement?: PaymentArrangement;
  paymentArrangementVersion?: number;
  /** Manager only: market pricing the vendor's per-unit terms do not cover yet because a proposal is waiting. */
  pricingUpdateWaiting?: boolean;
  booth: {
    categoryId: number;
    name: string;
    priceMinor: number;
    currency: string;
  } | null;
  current:
    | (FinancialAgreementView & {
        currentPrices?: Array<{
          categoryId: number;
          name: string;
          agreedUnitMinor: number;
          currentUnitMinor: number | null;
          currentStatus: 'ACTIVE' | 'RETIRED' | null;
          differs: boolean;
        }>;
      })
    | null;
  pending: (FinancialAgreementView & { awaitingOwner: true }) | null;
  /** Revised terms the owner accepted that wait for payment authorization while `current` stays in effect. */
  awaiting?: FinancialAgreementView | null;
  versions: Array<
    FinancialAgreementView & {
      events: Array<{
        fromStatus: AgreementStatus | null;
        toStatus: AgreementStatus;
        reason: string;
        at: string;
      }>;
    }
  >;
  invoices: Array<{
    id: number;
    agreementId: number;
    occurrenceId: number;
    status: string;
    totalMinor: number;
    paidMinor: number;
    currency: string;
  }>;
}

export const agreementStatusLabels: Record<AgreementStatus, string> = {
  PROPOSED: 'Awaiting owner acceptance',
  ACCEPTED: 'Accepted · awaiting approval',
  EFFECTIVE: 'In effect',
  DECLINED: 'Declined',
  SUPERSEDED: 'Replaced',
  VOID: 'Void',
  CANCELLED: 'Cancelled',
};

/** The status label for one version, naming what accepted terms still wait for. */
export function agreementStatusLabel(
  agreement: Pick<FinancialAgreementView, 'status' | 'activation'>,
) {
  const waiting = agreement.status === 'ACCEPTED' && agreement.activation;
  if (waiting && waiting.paymentAuthorization)
    return waiting.marketApproval
      ? 'Accepted · awaiting approval and payment authorization'
      : 'Awaiting payment authorization';
  return agreementStatusLabels[agreement.status];
}

/** Friendly messages for Phase C error codes. */
export const financialErrorMessages: Record<string, string> = {
  AUTOMATIC_PAYMENT_ARRANGEMENT_UNAVAILABLE:
    'Automatic payments are unavailable in this environment.',
  PAYMENT_AUTOMATION_SCHEDULE_INVALID:
    'Choose when scheduled collection starts.',
  PAYMENT_AUTOMATION_TIME_INVALID: 'Enter a valid collection time.',
  PAYMENT_AUTOMATION_DAYS_INVALID: 'Enter between 1 and 30 days.',
  PAYMENT_AUTOMATION_CONFIRM_REQUIRED: 'Confirm the schedule before saving.',
  PAYMENT_AUTOMATION_REQUIRES_AUTOMATIC_PAYMENTS:
    'Scheduled collection is available only with Automatic payments.',
  PAYMENT_AUTOMATION_UNAVAILABLE:
    'Scheduled collection is unavailable in this environment.',
  PAYMENT_ARRANGEMENT_TIMING_UNSUPPORTED:
    'Collection timing is no longer configured. Choose Manual invoicing or Automatic payments.',
  AUTOMATIC_PAYMENTS_VENDOR_ACCOUNT_REQUIRED:
    'This market collects booth fees automatically. Create your account and business first, then apply from your vendor dashboard.',
  BOOTH_CARD_AUTHORIZATION_REQUIRED:
    'Authorize a card for automatic booth fee payment before submitting.',
  BOOTH_CARD_OWNER_REQUIRED:
    'Only the business owner can authorize a card. Submit the application; the owner can finish from the application page.',
  BOOTH_CARD_REAUTHENTICATION_REQUIRED:
    'For your security, sign in again before authorizing a card.',
  FINANCIAL_SERIES_EXISTS:
    'This vendor already has booth fee terms in progress. Update those terms instead.',
  MARKET_PAYMENT_ARRANGEMENT_PERMISSION_REQUIRED:
    'You do not have permission to change this market’s payment arrangement.',
  FINANCIAL_OFFER_CHANGED:
    'The booth fees or terms changed since you reviewed them. Review the updated fees and accept again.',
  FINANCIAL_ACCEPTANCE_REQUIRED:
    'Review the fees and check the acceptance box to submit.',
  FINANCIAL_ACCEPTANCE_OWNER_REQUIRED:
    'Only the business owner can accept booth fees. Submit without accepting, and the owner can accept from the application.',
  FINANCIAL_ACCEPTANCE_OUTDATED:
    'The acceptance wording changed. Reload and review the terms again.',
  FINANCIAL_ACCEPTANCE_REQUIRES_VENDOR_ACCOUNT:
    'Fees can only be accepted by a business on the platform. Submit without accepting; the market will confirm fees with you.',
  BOOTH_CATEGORY_REQUIRED: 'Choose a booth type.',
  BOOTH_CATEGORY_UNAVAILABLE:
    'That booth type is no longer offered. Choose another.',
  FINANCIAL_DATES_REQUIRED:
    'Choose at least one market date to see booth fees.',
  FINANCIAL_OFFER_NOT_PENDING:
    'These terms are no longer waiting for a decision. Reload to see the current terms.',
  FINANCIAL_TERMS_UNCHANGED:
    'These terms match the agreement already in place.',
  FINANCIAL_TERMS_UPDATE_CONFIRMATION_REQUIRED:
    'These prices have changed. Confirm that vendors will receive updated financial terms, then save again.',
  FINANCIAL_DISCOUNT_TOO_LARGE:
    'A discount cannot be more than the market price.',
  FINANCIAL_DISCOUNT_INVALID: 'Enter a valid discount for each item.',
  FINANCIAL_CATALOG_EMPTY:
    'Add an active booth type or rental before proposing financial terms.',
  MIXED_CURRENCY: 'All booth types and rentals must use the same currency.',
  ADDITIONAL_CHARGE_UNAVAILABLE:
    'This request is not available for vendors on market-wide financial terms yet.',
  PER_UNIT_COLLECTION_UNAVAILABLE:
    'Saved-card payments are not available yet for vendors on the new financial terms. Invoice the vendor instead.',
  FINANCIAL_TERMS_NOT_OFFERED: 'This application does not offer booth pricing.',
  FINANCIAL_TERMS_REQUIRE_VENDOR_ACCOUNT:
    'Revised fees can only be proposed to a business that applied with a platform account.',
  BOOTH_CATEGORY_NAME_IN_USE:
    'Another active booth type already uses that name.',
  BOOTH_CATEGORY_ORDER_INCOMPLETE:
    'Reload the booth types and try reordering again.',
  INVOICE_DRAFT_OUTDATED:
    'This draft no longer matches the vendor’s current agreement. Re-save the assignment to refresh it before issuing.',
};
