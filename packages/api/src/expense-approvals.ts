/**
 * Phase G.5: per-unit expense approvals and custom expenses (shared API contract).
 *
 * A manager requests approval for expenses outside a per-unit (v5) vendor's accepted terms under
 * Automatic payments. The request is an issued invoice plus an immutable `market_expense_approval`
 * record. The vendor owner's acceptance charges the saved card immediately through the G.4 admission
 * path. Legacy v1-v4 vendors keep the additional-charge flow in `additional-charges.ts`.
 */
import type {
  AutomaticCollectionResult,
  AutomaticCollectionState,
  BoothInvoiceFee,
} from './booth-invoice';
import type { FinancialAgreementView } from './financial-agreements';

/** ONE_TIME approves this invoice only. CONTINUED also proposes updated per-unit terms from the current catalog. */
export type ExpenseApprovalKind = 'ONE_TIME' | 'CONTINUED';

export type ExpenseApprovalStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'WITHDRAWN'
  | 'INVALIDATED';

/** Why a line is in the approval. WITHIN_TERMS lines appear only when the manager chose to wait (decision C). */
export type ExpenseApprovalCoverage =
  | 'WITHIN_TERMS'
  | 'TYPE_NOT_COVERED'
  | 'ABOVE_MAXIMUM'
  | 'CUSTOM_EXPENSE';

/** Lines that can never be approved; the manager must correct the booth type, price or currency first. */
export type ExpenseCorrectionReason =
  | 'TYPE_UNKNOWN'
  | 'PRICE_UNKNOWN'
  | 'CURRENCY_MISMATCH';

export interface ExpenseApprovalLine {
  unitIds: number[];
  kind: 'BOOTH' | 'RENTAL' | 'CUSTOM';
  assignmentId: number;
  description: string;
  quantity: number;
  unitMinor: number;
  lineMinor: number;
  /** The vendor's current accepted maximum for this type; null for custom expenses and uncovered types. */
  maximumUnitMinor: number | null;
  coverage: ExpenseApprovalCoverage;
  currency: string;
}

/** The frozen, itemized evidence the vendor approves. `contentHash` is the sha256 of this snapshot. */
export interface ExpenseApprovalSnapshot {
  marketName: string;
  vendorName: string;
  occurrenceId: number;
  startsAt: string;
  timezone: string;
  lines: ExpenseApprovalLine[];
  /** Sum of the lines outside the terms. */
  approvalMinor: number;
  /** Sum of the covered lines included because the manager chose to wait. */
  coveredMinor: number;
  /** approvalMinor + coveredMinor: the invoice total to be applied. */
  totalMinor: number;
  currency: string;
  /** Card fee quote for totalMinor; `gross` is what the card is charged. */
  quote: BoothInvoiceFee;
  reason: string;
  /** Approved wording: "Accepting authorizes {market} to charge {total} to your saved card now for the expenses listed." */
  disclosure: string;
  disclosureVersion: 'market-expense-approval/v1';
}

/** Payment outcome of the charge started by acceptance. Later collections appear in `settlement`. */
export interface ExpenseApprovalPayment {
  state: AutomaticCollectionState | null;
  reason: string | null;
}

/**
 * Phase H (O1): the approval-request invoice's current settlement. `latestPayment` is the newest
 * collection on that invoice, which may be a later manager collection rather than the acceptance charge.
 */
export interface ExpenseApprovalSettlement {
  invoiceStatus: string;
  /** 0 when the invoice is paid, cancelled or cancel-pending. */
  outstandingMinor: number;
  currency: string;
  latestPayment: ExpenseApprovalPayment;
}

export interface ExpenseApproval {
  id: number;
  marketId: number;
  vendorId: number;
  membershipId: number;
  occurrenceId: number;
  /** The issued approval-request invoice. */
  invoiceId: number;
  kind: ExpenseApprovalKind;
  status: ExpenseApprovalStatus;
  reason: string;
  contentHash: string;
  snapshot: ExpenseApprovalSnapshot;
  createdAt: string;
  /** When the vendor accepted or declined, the manager withdrew, or the system invalidated it. */
  decidedAt: string | null;
  /** Display name of the vendor owner who accepted or declined; null otherwise. */
  decidedBy: string | null;
  /** Set when INVALIDATED: INVOICE_CHANGED | UNIT_RELEASED | INVOICE_CANCELED | INVOICE_PAID. */
  invalidatedReason: string | null;
  /** The charge started by acceptance, kept as history. */
  payment: ExpenseApprovalPayment;
  /**
   * Phase H (O1): the invoice's current settlement; the current payment status comes from here.
   * Null when the request invoice isn't found under the approval's market: show `payment` instead.
   */
  settlement: ExpenseApprovalSettlement | null;
  /**
   * CONTINUED only: the per-unit terms proposal accepted together with this approval. Phase G.5.1: `diff`
   * compares it with the version it replaces, whose terms are `previousTerms` (null for a first version).
   */
  futureAgreement?: FinancialAgreementView & {
    previousTerms?: FinancialAgreementView['terms'] | null;
  };
}

/** Compact form on a manager invoice (`BoothInvoice.expenseApproval`): the latest request for that invoice. */
export type ExpenseApprovalSummary = Pick<
  ExpenseApproval,
  | 'id'
  | 'kind'
  | 'status'
  | 'reason'
  | 'createdAt'
  | 'decidedAt'
  | 'decidedBy'
  | 'invalidatedReason'
  | 'payment'
  | 'settlement'
> & {
  approvalMinor: number;
  totalMinor: number;
  grossMinor: number;
  currency: string;
};

// ---- Manager commands: marketOperationsCommand(action, data); all need the manageBilling permission ----

/** PREVIEW_EXPENSE_APPROVAL data. `invoiceId` is the vendor's per-unit DRAFT, or an OPEN per-unit invoice with uncovered lines, nothing paid and no PENDING/ACCEPTED request (re-request). */
export interface ExpenseApprovalPreviewInput {
  invoiceId: number;
  kind: ExpenseApprovalKind;
  /** Decision C "wait": include the draft's covered lines in the same request. Ignored for OPEN invoices. */
  includeCovered: boolean;
  /** At least 5 characters. Part of the snapshot, so it is part of `contentHash`. */
  reason: string;
}

/** PREVIEW_EXPENSE_APPROVAL result. */
export interface ExpenseApprovalPreview {
  invoiceId: number;
  occurrenceId: number;
  vendorId: number;
  membershipId: number;
  kind: ExpenseApprovalKind;
  contentHash: string;
  snapshot: ExpenseApprovalSnapshot;
  /** Lines that stay on the draft because they need correction, not approval. */
  corrections: Array<{
    description: string;
    lineMinor: number;
    reason: ExpenseCorrectionReason;
  }>;
  /** CONTINUED only. */
  futureAgreement?: FinancialAgreementView;
}

/** REQUEST_EXPENSE_APPROVAL data. Result: `ExpenseApproval` (its `invoiceId` is the issued request invoice). */
export interface ExpenseApprovalRequestInput extends ExpenseApprovalPreviewInput {
  contentHash: string;
  confirm: true;
}

/** WITHDRAW_EXPENSE_APPROVAL data. Result: `ExpenseApproval` (WITHDRAWN). */
export interface ExpenseApprovalWithdrawInput {
  approvalId: number;
}

/** ADD_CUSTOM_EXPENSE data: a persisted CUSTOM chargeable unit on the vendor's booth assignment. */
export interface CustomExpenseInput {
  assignmentId: number;
  /** 3-120 characters. */
  description: string;
  /** Positive, in the market currency. */
  amountMinor: number;
  /** At least 5 characters. */
  reason: string;
}

/** ADD_CUSTOM_EXPENSE result. REMOVE_CUSTOM_EXPENSE ({ unitId }) returns the same shape with `removed: true`. */
export interface CustomExpenseResult {
  unitId: number;
  assignmentId: number;
  occurrenceId: number;
  /** The vendor's per-unit draft that now shows (or no longer shows) the expense. */
  draftInvoiceId: number | null;
  removed?: boolean;
}

/** A custom expense as listed on the assignment (BOOTH_PRICING / ASSIGNMENTS reads: `customExpenses`). */
export interface CustomExpense {
  unitId: number;
  assignmentId: number;
  description: string;
  amountMinor: number;
  currency: string;
  reason: string;
  createdAt: string;
  /** Issued invoice that claims it; claimed expenses cannot be removed. */
  invoiceId: number | null;
}

// ---- Vendor commands: ApplicantApplicationsApi.command(action, input); owner with a recent sign-in to decide ----

/** EXPENSE_APPROVAL_READ input: { membershipId, vendorId, occurrenceId? }. */
export interface VendorExpenseApprovals {
  requests: ExpenseApproval[];
  /** True when the signed-in user is the vendor owner with a recent sign-in and a usable saved card. */
  canDecide: boolean;
  /** Why the owner cannot decide yet, e.g. RECENT_SIGN_IN_REQUIRED or PAYMENT_METHOD_REQUIRED. */
  blockedReason?: string | null;
}

/** EXPENSE_APPROVAL_ACCEPT input. */
export interface ExpenseApprovalAcceptInput {
  membershipId: number;
  vendorId: number;
  approvalId: number;
  contentHash: string;
  disclosureVersion: 'market-expense-approval/v1';
  confirm: true;
  /** CONTINUED only: the proposal's hash and acceptance version, as for ACCEPT_MEMBERSHIP_FINANCIAL_TERMS. */
  futureContentHash?: string;
  acceptanceVersion?: string;
  feesAccepted?: boolean;
  termsAccepted?: boolean;
}

/** EXPENSE_APPROVAL_ACCEPT result: the approval and the charge outcome. */
export interface ExpenseApprovalAcceptResult {
  approval: ExpenseApproval;
  collection: AutomaticCollectionResult;
}

/** EXPENSE_APPROVAL_DECLINE input. Result: `ExpenseApproval` (DECLINED). */
export interface ExpenseApprovalDeclineInput {
  membershipId: number;
  vendorId: number;
  approvalId: number;
  contentHash: string;
}

/** Error codes (MarketOperationsError / applicant errors), in addition to existing owner, card and collection errors. */
export type ExpenseApprovalErrorCode =
  | 'EXPENSE_APPROVAL_UNAVAILABLE'
  | 'EXPENSE_APPROVAL_NOTHING_TO_APPROVE'
  | 'EXPENSE_APPROVAL_CHANGED'
  | 'EXPENSE_APPROVAL_PENDING_EXISTS'
  | 'EXPENSE_APPROVAL_NOT_PENDING'
  | 'EXPENSE_APPROVAL_NOT_FOUND'
  | 'EXPENSE_APPROVAL_REASON_REQUIRED'
  | 'EXPENSE_APPROVAL_CONFIRMATION_REQUIRED'
  | 'CUSTOM_EXPENSE_INVALID'
  | 'CUSTOM_EXPENSE_CLAIMED';
