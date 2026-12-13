import type { CustomExpense, ExpenseApprovalSummary } from './expense-approvals';
import { createAttendanceApi, type AttendanceApi } from './attendance';
import type {
  AdditionalChargeContext,
  AdditionalChargeRequest,
} from './additional-charges';
import { createVendorFlagsApi, type VendorFlagsApi } from './vendor-flags';
import { transport, type TransportOptions } from './transport';
import { AppError } from './errors';
import type {
  AutomaticBatchPreview,
  AutomaticBatchProjection,
  AutomaticBatchRead,
  AutomaticBatchResult,
  AutomaticBatchVendor,
  AutomaticCollectionPreview,
  AutomaticCollectionTarget,
} from './booth-invoice';
import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import {
  OwnMarketOperationsDocument,
  MarketOperationsCommandDocument,
  OwnVendorBoothAssignmentsDocument,
  OwnVendorLinkRequestsDocument,
  RespondToVendorLinkDocument,
  VendorRequestMarketRelationshipDocument,
  OwnPlatformAccountContextsDocument,
  PlatformSignOutDocument,
  ExchangePlatformAdminHandoffDocument,
} from './generated/admin';
import {
  PublicMarketApplicationDocument,
  PublicMarketOccurrenceMapDocument,
  SubmitMarketApplicationDocument,
  MarketApplicationApplicantDocument,
  MarketApplicationFinancialQuoteDocument,
} from './generated/shop';
import type {
  ApplicationFinancial,
  BoothFinancialPolicy,
  BoothPricingCategory,
  MarketPaymentArrangement,
  MarketPaymentAutomation,
  OccurrencePaymentAutomation,
  FinancialOffer,
  FinancialQuote,
  SubmissionFinancialInput,
} from './financial-agreements';

export type OperationsSection =
  | 'PAYMENT_ARRANGEMENT'
  | 'APPLICATIONS'
  | 'DIRECTORY'
  | 'LAYOUTS'
  | 'ASSIGNMENTS'
  | 'BILLING'
  | 'DAY'
  | 'SCHEDULE';
export type OperationsAction =
  | 'PREVIEW_SCHEDULE_RULE'
  | 'SAVE_SCHEDULE_RULE'
  | 'SCHEDULE_CHANGE'
  | 'CANCEL_PARTICIPATION'
  | 'CREATE_APPLICATION'
  | 'SAVE_APPLICATION'
  | 'CLONE_APPLICATION'
  | 'PUBLISH_APPLICATION'
  | 'RETIRE_APPLICATION'
  | 'ARCHIVE_APPLICATION'
  | 'UNARCHIVE_APPLICATION'
  | 'REVIEW_APPLICATION'
  | 'SEND_INFORMATION_REQUEST'
  | 'RESOLVE_INFORMATION_REQUEST'
  | 'CANCEL_INFORMATION_REQUEST'
  | 'ACCEPT_ASSIGN'
  | 'SAVE_DIRECTORY'
  | 'SAVE_VENDOR_NOTES'
  | 'REQUEST_VENDOR_LINK'
  | 'CONVERT_OCCURRENCE_IDENTITY'
  | 'REVIEW_OCCURRENCE'
  | 'SAVE_RENTAL'
  | 'SAVE_PAYMENT_ARRANGEMENT'
  | 'SAVE_PAYMENT_AUTOMATION'
  | 'SAVE_OCCURRENCE_PAYMENT_AUTOMATION'
  | 'SAVE_BOOTH_CATEGORY'
  | 'REORDER_BOOTH_CATEGORIES'
  | 'SAVE_BOOTH_FINANCIAL_POLICY'
  | 'PROPOSE_FINANCIAL_TERMS'
  | 'PROPOSE_MEMBERSHIP_FINANCIAL_TERMS'
  | 'WITHDRAW_FINANCIAL_PROPOSAL'
  | 'CREATE_LAYOUT'
  | 'RETIRE_PHYSICAL_BOOTH'
  | 'SAVE_LAYOUT'
  | 'CLONE_LAYOUT'
  | 'PUBLISH_LAYOUT'
  | 'ARCHIVE_LAYOUT'
  | 'UNARCHIVE_LAYOUT'
  | 'SET_LAYOUT_FAVORITE'
  | 'SET_PLAN'
  | 'APPROVE_OCCURRENCE'
  | 'ASSIGN'
  /** Phase G.4: release one booth placement; the vendor stays approved for the date. */
  | 'UNASSIGN_BOOTH'
  | 'COPY_ASSIGNMENTS'
  | 'PUBLISH_MAP'
  | 'ISSUE_INVOICE'
  | 'VOID_REISSUE'
  | 'ADJUST_INVOICE'
  | 'CANCEL_INVOICE'
  | 'PREVIEW_INVOICE_REFUND'
  | 'PREVIEW_INVOICE_REMINDERS'
  | 'QUEUE_INVOICE_REMINDERS'
  | 'REFUND_PAYMENT'
  | 'RECORD_PAYMENT'
  | 'COLLECT_BOOTH_PAYMENT'
  | 'PREVIEW_ADDITIONAL_CHARGE'
  | 'SEND_ADDITIONAL_CHARGE'
  | 'WITHDRAW_ADDITIONAL_CHARGE'
  | 'PREVIEW_EXPENSE_APPROVAL'
  | 'REQUEST_EXPENSE_APPROVAL'
  | 'WITHDRAW_EXPENSE_APPROVAL'
  | 'ADD_CUSTOM_EXPENSE'
  | 'REMOVE_CUSTOM_EXPENSE'
  | 'CONFIRM_AUTOMATIC_COLLECTION_BATCH'
  | 'DAY_UPDATE'
  | 'CLOSE_DAY';
export const applicationQuestionTypes = [
  'SHORT_TEXT',
  'LONG_TEXT',
  'BOOLEAN',
  'NUMBER',
  'SINGLE_SELECT',
  'DROPDOWN',
  'MULTI_SELECT',
  'DATE',
  'TIME',
  'EMAIL',
  'PHONE',
  'URL',
  'INFO',
] as const;
export type QuestionType = (typeof applicationQuestionTypes)[number];
export interface ApplicationQuestion {
  id: string;
  semantic?: string;
  section: string;
  label: string;
  help: string;
  type: QuestionType;
  required: boolean;
  hidden: boolean;
  options: string[];
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  condition?: {
    questionId: string;
    comparison: 'IS' | 'INCLUDES';
    value: string | boolean;
  };
}
export interface ApplicationDefinition {
  schedule?: { timeZone: string; opensAt?: string; closesAt?: string };
  sections: string[];
  questions: ApplicationQuestion[];
  occurrenceIds: number[];
  rentalIds: number[];
  /** Booth pricing categories offered on the form. Absent or empty keeps the unpriced flow. */
  boothCategoryIds?: number[];
}
export interface MapElement {
  id: string;
  areaId: string;
  type:
    'SPACE' | 'RECTANGLE' | 'CIRCLE' | 'TRIANGLE' | 'LINE' | 'TEXT' | 'IMAGE';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  text: string;
  fill: string;
  imageUrl?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'left' | 'center' | 'right';
  /** Optional canvas wording for a SPACE. The operational label is SpaceDetails.label. */
  displayText?: string;
  textColor?: string;
  locked?: boolean;
  /** Authoring visibility only. Read-only maps always render this element. */
  editorHidden?: boolean;
  /** Decorations only; every member retains absolute domain geometry. */
  groupId?: string;
  /** LINE paths: at most 512 normalized x,y pairs within [0,1]. */
  points?: number[];
  /** Trusted bundled illustration reference, only meaningful on IMAGE objects. */
  assetId?: string;
  strokePattern?: 'solid' | 'dashed' | 'dotted';
  cornerRadius?: number;
  shadow?: 'none' | 'soft';
  /** Existing LINE geometry can be a smooth walkway or closed landscape region. */
  closed?: boolean;
  curved?: boolean;
  outlineColor?: string;
  outlineWidth?: number;
  fontFamily?: 'sans' | 'serif' | 'mono';
  labelBackground?: string;
  labelPadding?: number;
  /** Reference IMAGE objects are never part of published content. */
  referenceOnly?: boolean;
}
/** World-unit rectangle that limits how far an area's map can be panned or
 *  zoomed out. Without one, viewers use an automatic margin around content. */
export interface MapBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface MapDefinition {
  pixelsPerFoot: number;
  areas: Array<{ id: string; name: string; bounds?: MapBounds }>;
  elements: MapElement[];
  background?: { color: string; gridColor?: string; gridOpacity?: number };
}
export interface SpaceDetails {
  label: string;
  widthFeet: number;
  depthFeet: number;
  spaceType: string;
  description: string;
  amenities: string[];
  feeMinor: number;
  currency: string;
  preferredDirectoryId: number | null;
  managerNotes: string;
  feeConfigured?: boolean;
  pricingCategoryId?: number | null;
  pricingSource?: 'CATALOG' | 'UNRESOLVED';
  boothRate?: {
    categoryId: number;
    revision: number;
    unitMinor: number;
    currency: string;
  };
}

/** Typed booth writes contain a category ID and omit server-owned pricing. */
export function layoutSpaceInputs(spaces: Record<string, SpaceDetails>) {
  return Object.fromEntries(
    Object.entries(spaces).map(([id, details]) => {
      const { pricingSource, feeMinor, feeConfigured, currency, ...space } =
        details;
      delete space.boothRate;
      return [
        id,
        pricingSource ? space : { ...space, feeMinor, feeConfigured, currency },
      ];
    }),
  );
}
export interface RentalDetails {
  name: string;
  description: string;
  /** Optional media metadata stored with the existing rental details JSON. */
  imageAssetId?: string | null;
  imageStockId?: string | null;
  image?: string | null;
  enabled: boolean;
  priceMinor: number;
  currency: string;
  defaultQuantity: number;
  maxQuantity: number;
  capacity: number | null;
  requiredAmenity: string | null;
  sortOrder: number;
}
export interface ApplicantContact {
  businessName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  description: string;
  category: string;
}
export interface RentalSnapshot {
  optionId: number;
  quantity: number;
  unitMinor: number;
  currency: string;
  name: string;
  requiredAmenity: string | null;
}
export interface OperationsRecord {
  id: number;
  revision: number;
  marketId: number;
}
export interface ApplicationTemplate extends OperationsRecord {
  name: string;
  slug: string;
  visibility: 'PUBLIC' | 'PRIVATE' | 'RETIRED';
  advertised: boolean;
  /** Set while archived: closed to applicants and hidden from the active list. */
  archivedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}
/** Submitted (non-draft) applications received through one template. */
export interface ApplicationActivity {
  templateId: number;
  total: number;
  /** Submitted or under review. */
  awaiting: number;
  latestSubmittedAt: string | null;
}
export interface ApplicationVersion extends OperationsRecord {
  templateId: number;
  versionNumber: number;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
  definition: ApplicationDefinition;
  createdAt?: string;
  updatedAt?: string;
}
export interface ApplicationSubmission extends OperationsRecord {
  createdAt?: string;
  templateName?: string;
  history?: ApplicationHistoryEvent[];
  onboarding?: ApplicationOnboardingSummary | null;
  informationRequests?: import('./applicant-applications').ApplicationInformationRequest[];
  responseVendorId?: number | null;
  documentOptions?: Array<{ id: string; title: string; status: string }>;
  documentation?: import('./documents').DocumentationReadiness;
  conditionalAcceptance?: boolean;
  accountAnswer?: 'YES' | 'NO' | null;
  identityMode?:
    'LEGACY_UNKNOWN' | 'ANONYMOUS' | 'ACCOUNT_ONLY' | 'AUTHORIZED_VENDOR';
  applicantVendorId?: number | null;
  status: string;
  applicant: ApplicantContact;
  answers: Record<string, unknown>;
  definitionSnapshot: ApplicationDefinition;
  requestedOccurrenceIds: number[];
  approvedOccurrenceIds: number[];
  rentalRequests: RentalSnapshot[];
  managerNotes: string;
  directoryId: number | null;
  requirements: {
    widthFeet: number;
    depthFeet: number;
    electricity: boolean;
    vehicle: boolean;
    foodTruck: boolean;
  };
}
export interface ApplicationHistoryEvent {
  id: string;
  at: string;
  event: string;
  status: string;
  actorId: number | null;
  occurrenceId?: number | null;
}
export interface ApplicationOnboardingSummary {
  platformVendorId: number | null;
  membershipStatus: string | null;
  consentVerified: boolean;
  steps: Array<{
    key: string;
    label: string;
    state: string;
    detail: string;
    href: string | null;
  }>;
}
export interface ApplicationReviewInput {
  flag?: import('./vendor-flags').VendorFlagFilter;
  quickView?: 'ALL' | 'REVIEW' | 'VENDOR';
  mode: 'CONTEXT' | 'PAGE' | 'DETAIL';
  submissionId?: number;
  search?: string;
  status?: string;
  templateId?: number;
  category?: string;
  occurrenceId?: number;
  sort?: 'NEWEST' | 'OLDEST' | 'BUSINESS';
  skip?: number;
  take?: number;
}
export interface ApplicationSubmissionPage {
  items: Array<{
    id: number;
    businessName: string;
    status: string;
    /** When the application was submitted (absent from older backends). */
    createdAt?: string;
    category?: string | null;
    vendorFlag?: import('./vendor-flags').VendorFlagSummary;
  }>;
  totalItems: number;
  skip: number;
  take: number;
  templates: Array<{ id: number; name: string }>;
  categories: string[];
  dates: Array<{ id: number; startsAt: string; venue: string }>;
}
export interface DirectoryEntry extends OperationsRecord {
  status?: 'ACTIVE' | 'INACTIVE';
  linkState?:
    | 'EXTERNAL'
    | 'LINK_PENDING'
    | 'LINK_VERIFIED'
    | 'LEGACY_UNVERIFIED'
    | 'LINK_REVOKED';
  contact: ApplicantContact;
  kind: 'EXTERNAL' | 'PLATFORM_LINKED';
  linkedVendorId: number | null;
  managerNotes: string;
}
export interface VendorNote extends OperationsRecord {
  vendorId: number;
  notes: string;
}
export interface RentalOption extends OperationsRecord {
  details: RentalDetails;
}
export interface Layout extends OperationsRecord {
  name: string;
  /** Starred layouts lead the saved layout library. */
  favorite?: boolean;
  deletedAt?: string | null;
}
export interface LayoutVersion extends OperationsRecord {
  layoutId: number;
  occurrenceId?: number | null;
  versionNumber: number;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
  definition: MapDefinition;
  /** Saving a layout always rewrites its current version. */
  updatedAt?: string;
}
export interface PhysicalBooth extends OperationsRecord {
  name: string;
  retiredAt: string | null;
}
export interface MarketSpace extends OperationsRecord {
  physicalBoothId?: number;
  layoutVersionId: number;
  elementId: string;
  details: SpaceDetails;
}
export interface OccurrencePlan extends OperationsRecord {
  occurrenceId: number;
  layoutVersionId: number;
  state: 'DRAFT' | 'PUBLISHED';
  operationsComplete: boolean;
  publicInstructions: string;
}
export interface OccurrenceApproval extends OperationsRecord {
  decision?: 'PENDING' | 'CONFIRMED' | 'WAITLISTED' | 'DECLINED' | 'CANCELLED';
  participationId?: number | null;
  occurrenceId: number;
  directoryId: number;
  submissionId: number | null;
  /** Booth needs copied from the application (size and amenities). */
  requirements?: ApplicationSubmission['requirements'];
  checkIn: 'CHECKED_IN' | 'NOT_CHECKED_IN';
  attendance:
    | 'ATTENDED'
    | 'APPROVED_ABSENCE'
    | 'UNAPPROVED_ABSENCE'
    | 'NO_SHOW'
    | 'NOT_RECORDED';
  managerNotes: string;
}
export interface SpaceAssignment extends OperationsRecord {
  recurringRuleId?: number | null;
  verifiedVendorId?: number | null;
  occurrenceId: number;
  spaceId: number;
  directoryId: number;
  approvalId: number;
  spaceSnapshot: SpaceDetails;
  businessSnapshot: Pick<
    ApplicantContact,
    'businessName' | 'description' | 'category'
  >;
}
export interface RentalAllocation extends OperationsRecord {
  assignmentId: number;
  occurrenceId: number;
  optionId: number;
  quantity: number;
  snapshot: RentalSnapshot;
}
export interface InvoiceAdjustment {
  id: number;
  amountMinor: number;
  reason: string;
  createdAt: string;
  actorId: number;
}
export interface InvoiceRefund {
  id: number;
  paymentId: number;
  amountMinor: number;
  method: string;
  reason: string;
  returnedAt: string;
  createdAt: string;
  /**
   * Manager reads include REVIEW (invoice frozen) and FAILED (no money returned,
   * invoice not frozen). FAILED reviewCode: INVOICE_REFUND_PROVIDER_FAILED,
   * INVOICE_REFUND_PAYMENT_ACCOUNT_CHANGED
   * or INVOICE_REFUND_NEVER_SENT. REFUND_PAYMENT may return a FAILED row directly.
   */
  state: string;
  reviewCode: string | null;
  shares: {
    principal: number;
    platform: number;
    recovery: number;
    feeTax: number;
    gross: number;
  };
}
export interface BoothInvoice extends OperationsRecord {
  originalTotalMinor?: number;
  remainingMinor?: number;
  adjustments?: InvoiceAdjustment[];
  refunds?: InvoiceRefund[];
  /** Vendor read `ownBoothInvoice` only: card refunds that failed (no money returned). Absent on older APIs. */
  failedRefunds?: Array<{
    id: number;
    amountMinor: number;
    currency: string;
    createdAt: string;
    reviewCode: string | null;
  }>;
  /** Phase G.4: null for vendor-owned per-unit invoices; find the booth through `lines[].assignmentId`. */
  assignmentId: number | null;
  /** Phase G.4: per-unit invoices belong to the vendor for one occurrence. Legacy invoices are `ASSIGNMENT`. */
  scope?: 'ASSIGNMENT' | 'OCCURRENCE_UNITS';
  vendorId?: number | null;
  occurrenceId: number;
  directoryId: number;
  status: 'DRAFT' | 'OPEN' | 'PAID' | 'VOID' | 'CANCEL_PENDING' | 'CANCELED';
  billingStatus?:
    | 'DRAFT'
    | 'OPEN'
    | 'PAID'
    | 'VOID'
    | 'PAST_DUE'
    | 'COMPLIMENTARY'
    | 'CANCEL_PENDING'
    | 'CANCELED'
    /** Phase G.4: paid for items since removed; the stored `status` is unchanged (e.g. PAID). */
    | 'OVERCHARGED'
    /** Phase G.4: paid, then refunded so nothing remains paid. Settled like PAID. */
    | 'REFUNDED'
    /** Phase G.4: paid with a completed partial refund; money is still retained. Settled like PAID. */
    | 'PARTIALLY_REFUNDED';
  /**
   * Phase G.4: how the recorded payments were collected, from payment evidence only.
   * Null when nothing real was paid or the method is unknown (never inferred from agreements).
   */
  collectionMethod?: InvoiceCollectionMethod | null;
  /** Phase G.4: market date of the invoice, returned by the membership BILLING read. */
  occurrenceStartsAt?: string | null;
  /** Phase G.4: display label for the invoice's market date, when the read supplies one. */
  occurrenceLabel?: string | null;
  /** Phase G.4: amount paid for units released after billing that is still refundable. */
  overchargedMinor?: number;
  /** Phase G.5: the latest expense approval request for this invoice (approval-request invoices only). */
  expenseApproval?: ExpenseApprovalSummary | null;
  lines: Array<{
    description: string;
    quantity: number;
    unitMinor: number;
    lineMinor: number;
    currency: string;
    sourceType?: 'BOOTH' | 'RENTAL' | 'CUSTOM';
    sourceId?: number;
    /** Phase G.4: chargeable units billed on this line (per-unit invoices). */
    unitIds?: number[];
    assignmentId?: number;
    coverage?: InvoiceLineCoverage;
  }>;
  /** Phase C: the accepted booth fee agreement these charges were billed from, if any. */
  agreementId?: number | null;
  agreementContentHash?: string | null;
  currency: string;
  totalMinor: number;
  paidMinor: number;
  dueAt: string | null;
  recipientSnapshot: ApplicantContact;
}
/** Phase G.4: how an invoice's (or payment's) money was collected. */
export type InvoiceCollectionMethod =
  'CHARGED' | 'INVOICE' | 'SCHEDULED' | 'OFFLINE' | 'MIXED';
/** Phase G.4: whether a per-unit line is within the vendor's accepted terms. */
export type InvoiceLineCoverage =
  | 'WITHIN_TERMS'
  | 'TYPE_UNKNOWN'
  | 'TYPE_NOT_COVERED'
  | 'PRICE_UNKNOWN'
  | 'CURRENCY_MISMATCH'
  | 'ABOVE_MAXIMUM'
  /** Phase G.5: a manager-entered custom expense; always needs a one-time approval under Automatic payments. */
  | 'CUSTOM_EXPENSE';
/** Phase G.4: whether an invoice bills this booth assignment, including vendor-owned per-unit invoices. */
export function invoiceBillsAssignment(
  invoice: Pick<BoothInvoice, 'assignmentId' | 'lines'>,
  assignmentId: number | null | undefined,
) {
  if (assignmentId == null) return false;
  return invoice.assignmentId == null
    ? invoice.lines.some((line) => line.assignmentId === assignmentId)
    : invoice.assignmentId === assignmentId;
}
/** Phase G.4: the manager's choice for a mixed per-unit invoice. */
export type AutomaticCollectionChoice = 'COLLECT_COVERED_NOW' | 'WAIT';
/** Phase G.4: covered and awaiting-approval amounts for a per-unit vendor, in minor units. */
export interface PerUnitCollectionAmounts {
  currency?: string;
  coveredMinor?: number;
  awaitingApprovalMinor?: number;
}
type CollectionLine = NonNullable<AutomaticCollectionPreview['lines']>[number] &
  Pick<BoothInvoice['lines'][number], 'unitIds' | 'assignmentId' | 'coverage'>;
/** Phase G.4: individual review row. Per-unit rows add covered and uncovered sections. */
export type PerUnitCollectionPreview = AutomaticCollectionPreview &
  PerUnitCollectionAmounts & {
    perUnit?: boolean;
    coveredLines?: CollectionLine[];
    uncoveredLines?: CollectionLine[];
    /** A mixed draft: the manager collects the covered part now or waits. */
    requiresChoice?: boolean;
    /** Sent as `previewKey` with `choice: 'WAIT'`. */
    waitPreviewKey?: string;
    /** Plain reason for INVOICE_RECONCILIATION_REQUIRED. */
    reasonMessage?: string;
    /** Phase G.5: uncovered lines that can be approved (TYPE_NOT_COVERED, ABOVE_MAXIMUM, CUSTOM_EXPENSE). */
    approvableMinor?: number;
    /** Phase G.5: uncovered lines that need correction (TYPE_UNKNOWN, PRICE_UNKNOWN, CURRENCY_MISMATCH); never approvable. */
    correctionMinor?: number;
    /** Phase G.5: set when this invoice is an approval-request invoice. */
    expenseApproval?: ExpenseApprovalSummary | null;
    /** Phase G.4: issued, non-void invoices for this vendor and occurrence (including legacy ones). */
    invoices?: Array<{
      id: number;
      status: BoothInvoice['status'];
      billingStatus?: BoothInvoice['billingStatus'];
      totalMinor: number;
      paidMinor: number;
      currency: string;
    }>;
  };
export type PerUnitBatchVendor = AutomaticBatchVendor &
  PerUnitCollectionAmounts & {
    collectableInvoiceCount?: number;
    reasonMessage?: string;
    /** Phase G.5: approval-request invoices for this vendor and occurrence, with their latest status. */
    expenseApprovals?: Array<{
      invoiceId: number;
      status: ExpenseApprovalSummary['status'];
    }>;
  };
export type PerUnitBatchPreview = Omit<AutomaticBatchPreview, 'rows'> & {
  /** Phase G.4: send these keys to confirm; one row per charge, grouped by `vendorObligationKey`. */
  obligationKeys?: string[];
  rows: Array<
    AutomaticBatchPreview['rows'][number] & { vendorObligationKey?: string }
  >;
  vendors?: Array<
    PerUnitCollectionAmounts & {
      obligationKey: string;
      vendor: string;
      collectableInvoiceCount?: number;
    }
  >;
};
export type PerUnitBatchResult = Omit<AutomaticBatchResult, 'skipped'> & {
  skipped?: Array<
    NonNullable<AutomaticBatchResult['skipped']>[number] &
      PerUnitCollectionAmounts & {
        membershipId?: number;
        reasonMessage?: string;
      }
  >;
};
export type PerUnitBatchProjection = Omit<
  AutomaticBatchProjection,
  'rows' | 'preview' | 'result'
> & {
  rows?: PerUnitBatchVendor[];
  preview?: PerUnitBatchPreview;
  result?: PerUnitBatchResult;
};
/** Phase G.4: an amount billed for a unit that was released after billing (refund or adjust it). */
export interface RemovedAfterBilling {
  unitId: number;
  occurrenceId: number;
  directoryId: number;
  vendorId: number | null;
  assignmentId: number | null;
  kind: string;
  description: string;
  amountMinor: number;
  currency: string;
  releasedAt: string;
  reason: string | null;
}
/** Phase G.4: a vendor's balance for one occurrence (BILLING read). Payable = issued unpaid + covered unissued. */
export interface VendorOccurrenceBalance {
  vendorId: number | null;
  directoryId: number;
  occurrenceId: number;
  payableMinor: number;
  awaitingApprovalMinor: number;
  currency: string;
}
/** Phase G.4: the current occupant of a booth, from the BOOTH_PRICING read. */
export interface BoothOccupant {
  assignmentId: number;
  revision: number;
  vendorName: string;
  directoryId: number;
}
/** Phase G.4: an occurrence whose earlier invoices need review before collection. */
export interface InvoiceReconciliationReview {
  id?: number;
  occurrenceId: number;
  directoryId: number;
  reason: string;
  reasonMessage: string;
}
export interface BoothRecurringRule extends OperationsRecord {
  directoryId: number;
  physicalBoothId: number;
  fromDate: string;
  throughDate: string;
}
export interface ScheduleCell {
  physicalBoothId: number;
  occurrenceId: number;
  spaceId: number | null;
  label: string;
  assignmentId: number | null;
  status: 'ASSIGNED' | 'AVAILABLE' | 'UNAVAILABLE';
  reason: string | null;
}
export interface SchedulePreview {
  previewToken: string;
  preview: Array<{
    occurrenceId: number;
    startsAt: string;
    status: string;
    change: string;
  }>;
}
/** Why a verified platform Vendor can or cannot be approved for a date. */
export type PlatformEligibilityState =
  | 'ELIGIBLE'
  | 'MEMBERSHIP_REQUIRED'
  | 'PARTICIPATION_REQUIRED'
  | 'PARTICIPATION_CANCELLED';
export interface MarketOperationsData {
  paymentArrangement?: MarketPaymentArrangement;
  /** Phase G.5 (ASSIGNMENTS read): active custom expenses of the occurrence. */
  customExpenses?: CustomExpense[];
  /** Phase G.5 (ASSIGNMENTS read): booth assignments of per-unit vendors under Automatic payments that can take a custom expense. */
  customExpenseAssignmentIds?: number[];
  /**
   * Scheduled collection (Phase F): the market default with PAYMENT_ARRANGEMENT, or one occurrence with the
   * BILLING `PAYMENT_AUTOMATION` mode. Null where the server has no scheduled collection installed.
   */
  paymentAutomation?:
    MarketPaymentAutomation | OccurrencePaymentAutomation | null;
  /** Membership-backed booth fee series (Phase D.1): terms proposed from the membership page. */
  membershipFinancial?: {
    membershipId: number;
    vendorId: number;
    verified: boolean;
    financial: ApplicationFinancial;
    boothCategories: BoothPricingCategory[];
    rentals: Array<Omit<RentalSnapshot, 'requiredAmenity'>>;
    /** Phase G.3: saved allocations checked against the vendor's per-unit terms. */
    unitReview?: import('./financial-agreements').PerUnitReview | null;
  };
  /** Phase G.3: the manager's review of market-wide per-unit terms before sending them. */
  financialTermsPreview?: import('./financial-agreements').FinancialTermsPreview;
  /** Phase G.3: whether saving a catalog price sends updated financial terms to vendors. */
  pricingChange?: import('./financial-agreements').PricingChange;
  membershipPaymentStatus?:
    | 'AWAITING_ACCEPTANCE'
    | 'AWAITING_AUTHORIZATION'
    | 'AGREEMENT_REQUIRED'
    | 'AUTHORIZED'
    | 'NEEDS_ATTENTION'
    | 'WITHDRAWN'
    | 'CARD_REQUIRED'
    | null;
  assignmentPricing?: {
    blocked: string | null;
    currency: string;
    spaceCurrency: string;
    baseBoothMinor?: number;
    configuredBoothMinor?: number | null;
    maximumBoothMinor?: number;
    actualBoothMinor?: number | null;
  } | null;
  invoiceCollections?: import('./booth-invoice').BoothInvoiceCollection[];
  automaticCollection?: PerUnitCollectionPreview[];
  additionalChargeContext?: AdditionalChargeContext;
  additionalCharges?: AdditionalChargeRequest[];
  automaticCollectionBatch?: PerUnitBatchProjection;
  /** Phase G.4: amounts billed for units released after billing. */
  removedAfterBilling?: RemovedAfterBilling[];
  invoiceReconciliationReviews?: InvoiceReconciliationReview[];
  /** Phase G.4: BILLING read only. */
  vendorOccurrenceBalances?: VendorOccurrenceBalance[];
  /** Phase G.4: BOOTH_PRICING read; another assignment currently holding the booth. */
  occupant?: BoothOccupant | null;
  payments?: Array<{
    id: number;
    invoiceId: number;
    amountMinor: number;
    currency: string;
    method: string;
    paidAt: string;
    /** Phase G.4: how this payment was collected, when known. */
    collectionMethod?: InvoiceCollectionMethod | null;
  }>;
  /** Selected-date approval eligibility for verified platform Vendors. */
  platformEligibility?: Array<{
    directoryId: number;
    vendorId: number;
    membershipId: number | null;
    state: PlatformEligibilityState;
    participationStatus?: string | null;
  }>;
  rules?: BoothRecurringRule[];
  cells?: ScheduleCell[];
  exceptions?: Array<{
    occurrenceId: number;
    directoryId: number;
    kind: string;
    note: string;
  }>;
  ruleResults?: Array<{ ruleId: number; occurrenceId: number; status: string }>;
  billingRestrictions?: Array<{
    assignmentId: number | null;
    issued: boolean;
    draft: boolean;
    /** Phase G.4 */
    scope?: 'ASSIGNMENT' | 'OCCURRENCE_UNITS';
    occurrenceId?: number;
    directoryId?: number;
  }>;

  applicationPage?: ApplicationSubmissionPage;
  submissionDetail?: ApplicationSubmission & {
    vendorFlags?: import('./vendor-flags').ApplicationVendorFlags;
    /** Phase C agreement history with current category prices (manager view). */
    financial?: ApplicationFinancial | null;
    boothCategories?: BoothPricingCategory[];
  };
  timeZone?: string;
  linkRequests?: Array<
    OperationsRecord & {
      directoryId: number;
      vendorId: number;
      status: string;
      reason: string;
    }
  >;
  selectedOccurrenceId?: number | null;
  marketId: number;
  providerState: 'NOT_CONFIGURED';
  fundsFlowPolicy: 'NOT_CONFIGURED';
  occurrences: Array<{
    id: number;
    scheduleDate?: string;
    startsAt: string;
    endsAt: string;
    venue: string;
    status: string;
  }>;
  templates?: ApplicationTemplate[];
  versions?: ApplicationVersion[];
  /** Default definition for a new, not yet saved application. */
  applicationDefaults?: ApplicationDefinition;
  /** Server-owned origin of the Market's active storefront; published applications are live at `/apply/<slug>`. */
  storefrontOrigin?: string | null;
  applicationActivity?: ApplicationActivity[];
  submissions?: ApplicationSubmission[];
  directory?: DirectoryEntry[];
  /** Private manager notes about platform Vendors (their details are Vendor-owned). */
  vendorNotes?: VendorNote[];
  rentals?: RentalOption[];
  /** Phase C booth pricing categories, including retired ones (never deleted once used). */
  boothCategories?: BoothPricingCategory[];
  /** Latest payment, cancellation and refund terms version; null until first saved. */
  boothFinancialPolicy?: BoothFinancialPolicy | null;
  boothFinancialDefaults?: {
    paymentTerms: string;
    cancellationTerms: string;
    refundTerms: string;
  };
  eligibleVendors?: Array<{ id: number; name: string; slug: string }>;
  layouts?: Layout[];
  archivedLayouts?: Layout[];
  layoutVersions?: LayoutVersion[];
  physicalBooths?: PhysicalBooth[];
  spaces?: MarketSpace[];
  plans?: OccurrencePlan[];
  assignments?: SpaceAssignment[];
  approvals?: OccurrenceApproval[];
  allocations?: RentalAllocation[];
  invoices?: BoothInvoice[];
  daySummary?: {
    expected: number;
    assigned: number;
    unassigned: number;
    checkedIn: number;
    notCheckedIn: number;
    attendance: Record<string, number>;
    rentalQuantities: Record<string, number>;
    notes: number;
  };
  billingSummary?: {
    paid: number;
    open: number;
    draft: number;
    complimentary: number;
    pastDue: number;
    byCurrency: Record<
      string,
      {
        expectedMinor: number;
        collectedMinor: number;
        waivedMinor: number;
        outstandingMinor: number;
      }
    >;
  };
}
export interface PublicOccurrenceMap {
  occurrenceId: number;
  publicInstructions: string;
  definition: MapDefinition;
  spaces: Array<{
    elementId: string;
    label: string;
    widthFeet: number;
    depthFeet: number;
    amenities: string[];
    vendor:
      | (Pick<ApplicantContact, 'businessName' | 'description' | 'category'> & {
          vendorId?: string | null;
        })
      | null;
  }>;
}
/** An open public application listed on the market website. */
export interface PublicApplicationSummary {
  slug: string;
  name: string;
  advertised: boolean;
  availability: NonNullable<PublicApplication['availability']>;
  occurrenceCount: number;
  firstOccurrence: { startsAt: string; venue: string } | null;
  lastOccurrence: { startsAt: string } | null;
}
const PublicMarketApplicationsDocument = parse(
  'query PublicMarketApplications { publicMarketApplications }',
) as TypedDocumentNode<
  { publicMarketApplications: unknown },
  Record<string, never>
>;
export interface PublicApplication {
  availability?: {
    state: 'OPEN' | 'CLOSED' | 'NOT_YET_OPEN';
    timeZone?: string;
    opensAt: string | null;
    closesAt: string | null;
  };
  marketId: number;
  documentRequirements?: Array<{
    id: string;
    title: string;
    instructions: string;
    required: boolean;
    submission_blocking: boolean;
  }>;
  accountPreamble?: {
    semantic: 'platformAccount';
    required: true;
    options: ['YES', 'NO'];
  };
  slug: string;
  name: string;
  versionId: number;
  definition: ApplicationDefinition;
  occurrences: Array<{
    id: number;
    startsAt: string;
    endsAt: string;
    venue: string;
  }>;
  rentals: Array<{
    id: number;
    name: string;
    priceMinor: number;
    currency: string;
    maxQuantity: number;
    defaultQuantity: number;
  }>;
  /** Present when the form offers booth pricing categories. */
  financialOffer?: FinancialOffer | null;
  paymentArrangementVersion?: number;
  financialSetupRequired?: boolean;
}
export interface VendorBoothAssignment {
  boothPricing?: {
    blocked: string | null;
    currency: string;
    actualBoothMinor: number | null;
  } | null;
  /** Market owning the date; absent from backends older than the booth list filters. */
  marketId?: number;
  /** Phase G.5: the vendor's membership in that market, for links to the market page. */
  membershipId?: number;
  marketName?: string;
  occurrenceId: number;
  occurrenceStatus?: 'scheduled' | 'cancelled';
  startsAt: string;
  space: {
    label: string;
    widthFeet: number;
    depthFeet: number;
    amenities: string[];
  };
  elementId: string;
  map: PublicOccurrenceMap | null;
  publicInstructions: string;
  rentals: RentalSnapshot[];
  invoices: Array<{
    id: number;
    status: string;
    currency: string;
    totalMinor: number;
    paidMinor: number;
    /** Phase G.5: the latest expense approval request for this invoice (approval-request invoices only). */
    expenseApproval?: ExpenseApprovalSummary | null;
  }>;
}
export interface OperationsCommand {
  action: OperationsAction;
  id?: number;
  expectedRevision?: number;
  data: Record<string, unknown>;
}
function object<T>(value: unknown): T {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new AppError('graphql');
  return value as T;
}
export function createMarketOperationsApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    attendance: createAttendanceApi(options),
    vendorFlags: createVendorFlagsApi(options),
    requestRelationship: async (marketId: string, expectedVersion?: number) =>
      (
        await execute(
          { api: 'admin', document: VendorRequestMarketRelationshipDocument },
          { marketId, expectedVersion },
        )
      ).requestOwnMarketMembership,
    vendorLinkRequests: async () =>
      (
        await execute(
          { api: 'admin', document: OwnVendorLinkRequestsDocument },
          {},
        )
      ).ownVendorLinkRequests as Array<{
        id: number;
        revision: number;
        marketName: string;
        businessName: string;
        reason: string;
      }>,
    respondToVendorLink: async (
      id: number,
      expectedRevision: number,
      confirm: boolean,
    ) =>
      (
        await execute(
          { api: 'admin', document: RespondToVendorLinkDocument },
          { id, expectedRevision, confirm },
        )
      ).respondToVendorLink,
    read: async (
      section: OperationsSection,
      occurrenceId?: number,
      input?:
        | ApplicationReviewInput
        | { mode: 'MEMBERSHIP_PAYMENT_STATUS'; membershipId: number }
        | { mode: 'MEMBERSHIP_FINANCIAL'; membershipId: number }
        | {
            mode: 'FINANCIAL_TERMS_PREVIEW';
            membershipId?: number;
            submissionId?: number;
            discounts?: Array<{ key: string; discountMinor: number }>;
          }
        | {
            mode: 'PRICING_CHANGE';
            kind: 'BOOTH' | 'RENTAL';
            id?: number;
            priceMinor: number;
            active?: boolean;
          }
        /** Phase G.4: BILLING read of one vendor membership's invoices across all market dates (no occurrenceId). */
        | { membershipId: number }
        | ({ mode: 'AUTOMATIC_COLLECTION' } & AutomaticCollectionTarget)
        | {
            mode: 'ADDITIONAL_CHARGES';
            membershipId?: number;
            assignmentId?: number;
            invoiceApprovalOnly?: boolean;
          }
        | AutomaticBatchRead
        | { mode: 'PAYMENT_AUTOMATION' }
        | {
            mode: 'BOOTH_PRICING';
            directoryId: number;
            spaceId: number;
            assignmentId?: number;
          }
        | { mode: 'SCHEDULE'; from: string; through: string },
    ) =>
      object<MarketOperationsData>(
        (
          await execute(
            { api: 'admin', document: OwnMarketOperationsDocument },
            { section, occurrenceId: occurrenceId ?? null, input },
          )
        ).ownMarketOperations,
      ),
    command: async (input: OperationsCommand) =>
      (
        await execute(
          { api: 'admin', document: MarketOperationsCommandDocument },
          {
            input: {
              ...input,
              id: input.id ?? null,
              expectedRevision: input.expectedRevision ?? null,
            },
          },
        )
      ).marketOperationsCommand,
    vendorAssignments: async () => {
      const value = (
        await execute(
          { api: 'admin', document: OwnVendorBoothAssignmentsDocument },
          {},
        )
      ).ownVendorBoothAssignments;
      if (!Array.isArray(value)) throw new AppError('graphql');
      return value as VendorBoothAssignment[];
    },
  };
}
export type MarketOperationsApi = Pick<
  ReturnType<typeof createMarketOperationsApi>,
  'read' | 'command' | 'vendorAssignments'
> & { attendance?: AttendanceApi; vendorFlags?: VendorFlagsApi };
export function createPublicMarketOperationsApi(options: TransportOptions) {
  const execute = transport('shop', options);
  return {
    applicant: async () =>
      object<ApplicationApplicant>(
        (
          await execute(
            { api: 'shop', document: MarketApplicationApplicantDocument },
            {},
          )
        ).marketApplicationApplicant,
      ),
    applications: async () => {
      const value = (
        await execute(
          { api: 'shop', document: PublicMarketApplicationsDocument },
          {},
        )
      ).publicMarketApplications;
      if (!Array.isArray(value)) throw new AppError('graphql');
      return value as PublicApplicationSummary[];
    },
    application: async (slug?: string) =>
      object<PublicApplication>(
        (
          await execute(
            { api: 'shop', document: PublicMarketApplicationDocument },
            { slug: slug ?? null },
          )
        ).publicMarketApplication,
      ),
    /** Server-priced terms for a selection; its hash must accompany the submission. */
    financialQuote: async (input: {
      slug: string;
      versionId: number;
      accountAnswer: 'YES' | 'NO';
      vendorId?: number | null;
      categoryId: number;
      occurrenceIds: number[];
      rentals: Array<{ optionId: number; quantity: number }>;
    }) =>
      object<FinancialQuote>(
        (
          await execute(
            { api: 'shop', document: MarketApplicationFinancialQuoteDocument },
            { input },
          )
        ).marketApplicationFinancialQuote,
      ),
    map: async (occurrenceId: number) =>
      object<PublicOccurrenceMap>(
        (
          await execute(
            { api: 'shop', document: PublicMarketOccurrenceMapDocument },
            { occurrenceId },
          )
        ).publicMarketOccurrenceMap,
      ),
    submit: async (input: {
      claimSecret?: string;
      accountAnswer: 'YES' | 'NO';
      vendorId?: number | null;
      slug: string;
      versionId: number;
      answers: Record<string, unknown>;
      occurrenceIds: number[];
      rentals: Array<{ optionId: number; quantity: number }>;
      idempotencyKey: string;
      /** Version of the acknowledgement the applicant accepted. */
      acknowledgement?: string;
      paymentArrangementVersion?: number;
      /** Booth choice, reviewed offer hash and the owner's separate acceptance. */
      financial?: SubmissionFinancialInput;
    }) =>
      object<{ submitted: boolean; submissionId: number }>(
        (
          await execute(
            { api: 'shop', document: SubmitMarketApplicationDocument },
            { input },
          )
        ).submitMarketApplication,
      ),
  };
}
export interface ApplicationApplicant {
  authenticated: true;
  principalId: string;
  profile: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
  vendors: Array<{ id: number; name: string; channelId?: string }>;
}
export interface PlatformAccountContexts {
  customer: true;
  platformAdministrator?: boolean;
  principalId?: string;
  affiliations: Array<{
    mode: 'VENDOR' | 'MARKET_MANAGER';
    id: number;
    name: string;
    channelId: string;
    canApply: boolean;
  }>;
  onboarding: Array<{ role: string; state: string; provenance: string }>;
}
export function createPlatformAccountApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    contexts: async () =>
      object<PlatformAccountContexts>(
        (
          await execute(
            { api: 'admin', document: OwnPlatformAccountContextsDocument },
            {},
          )
        ).ownPlatformAccountContexts,
      ),
    signOut: async (everywhere = false) =>
      (
        await execute(
          { api: 'admin', document: PlatformSignOutDocument },
          { everywhere },
        )
      ).platformSignOut,
    handoff: async (code: string, correlation: string) =>
      (
        await execute(
          { api: 'admin', document: ExchangePlatformAdminHandoffDocument },
          { code, correlation },
        )
      ).exchangePlatformAdminHandoff,
  };
}
