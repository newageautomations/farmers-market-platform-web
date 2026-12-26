import { applicationErrorMessages } from './application-rules';
import { financialErrorMessages } from './financial-agreements';

const marketGenerationMessages: Record<string, string> = {
  MARKET_GENERATION_INVALID_DATE: 'Enter valid start and end dates.',
  MARKET_GENERATION_INVALID_SELECTION:
    'Choose between one and 20 repeating schedules.',
  MARKET_GENERATION_REVERSED_RANGE:
    'Choose an end date on or after the start date.',
  MARKET_GENERATION_RANGE_TOO_LONG:
    'Choose a shorter date range and try again.',
  MARKET_GENERATION_OUTSIDE_HORIZON:
    'Choose dates closer to today and try again.',
  MARKET_GENERATION_INACTIVE:
    'The market must be active before dates can be generated.',
  MARKET_GENERATION_SCHEDULE_UNAVAILABLE:
    'A selected repeating schedule is no longer available. Reopen Generate occurrences and select the current schedules.',
  MARKET_GENERATION_LOCAL_TIME_EXCEPTION:
    'A schedule time is skipped or repeated during a clock change. Adjust the hours or leave that date out of this run.',
  MARKET_GENERATION_INVALID_SAVED_SCHEDULE:
    'Review the saved schedule dates, hours and market time zone, then try again.',
  MARKET_GENERATION_INVALID_HOURS:
    'Review the schedule hours and make sure the market ends after it starts.',
};

export const marketGenerationValidationCodes = Object.keys(
  marketGenerationMessages,
);

const emailAutomationMessages: Record<string, string> = {
  EMAIL_AUTOMATION_NOT_FOUND:
    'This automation is unavailable in the current business.',
  EMAIL_AUTOMATION_VERSION_CONFLICT:
    'This automation changed. Refresh and reopen it before saving.',
  EMAIL_AUTOMATION_PUBLISH_PERMISSION_REQUIRED:
    'Publishing requires permission to manage the source and send the selected email.',
  EMAIL_AUTOMATION_NAME_OR_DESCRIPTION_INVALID:
    'Enter a name up to 100 characters and a description up to 500 characters.',
  EMAIL_AUTOMATION_CONFIGURATION_INVALID:
    'Review the selected trigger, recipients and email actions.',
  EMAIL_AUTOMATION_FIELDS_INVALID:
    'Check the values for the selected trigger and conditions.',
  EMAIL_AUTOMATION_TIMING_INVALID: 'Choose a valid delay or sending time.',
  EMAIL_AUTOMATION_ENABLED_LIMIT:
    'Disable an existing automation before enabling another. Each business can have 20 enabled automations.',
  EMAIL_AUTOMATION_ACTION_INVALID:
    'Choose a supported email action and timing.',
  EMAIL_AUTOMATION_CONDITION_INVALID: 'Choose a supported condition.',
  EMAIL_AUTOMATION_RECURRENCE_INVALID: 'Choose a valid recurrence schedule.',
  EMAIL_AUTOMATION_PAGE_INVALID: 'Choose a valid history page.',
  EMAIL_AUDIENCE_FILTER_INVALID: 'Check the filter values and try again.',
  EMAIL_AUDIENCE_QUERY_INVALID: 'Choose a supported audience filter.',
  EMAIL_AUDIENCE_SEGMENT_INVALID:
    'Check the segment name and membership settings.',
  EMAIL_AUDIENCE_SEGMENT_CHANGED:
    'This segment changed. Reopen it and try again.',
  EMAIL_CAMPAIGN_DRAFT_INVALID:
    'Check the bulk email name, delivery time and recipient selection.',
  EMAIL_CAMPAIGN_CONTENT_INVALID:
    'Enter a meaningful subject and a plain-text message. Check for unsupported formatting or links.',
  EMAIL_CAMPAIGN_SCHEDULE_INVALID:
    'Choose an unambiguous local time within the next 90 days.',
  EMAIL_CAMPAIGN_DESIGN_UNAVAILABLE:
    'Choose a published email design. Saved designs must be published before a bulk email can use them.',
  EMAIL_TEMPLATE_CHANGED:
    'This email template changed in another session. Reload it before saving again.',
  EMAIL_TEMPLATE_NAME_REQUIRED: 'Enter a name for the bulk email design.',
  EMAIL_TEMPLATE_RENDER_FAILED:
    'The approved bulk email design could not be rendered, so the email was not sent.',
  EMAIL_CAMPAIGN_CHANGED:
    'The bulk email changed. Reload it before taking another action.',
  EMAIL_CAMPAIGN_REVIEW_CHANGED:
    'The audience, sender or sending configuration changed. Review the updated bulk email and confirm again.',
  EMAIL_CAMPAIGN_QUIET_HOURS_CONFIRMATION_REQUIRED:
    'The requested delivery is outside recommended marketing hours. Review the bulk email again to confirm.',
  EMAIL_CAMPAIGN_RELEASE_UNAVAILABLE:
    'This bulk email no longer has emails waiting for quiet hours to end. Refresh the bulk email for its current status.',
  EMAIL_CAMPAIGN_RELEASE_CHANGED:
    'The worker is processing this bulk email. Refresh the bulk email before trying again.',
  EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE:
    'Choose a smaller audience. A bulk email can approve up to 5,000 recipients from up to 20,000 matching contacts.',
  EMAIL_CAMPAIGN_NO_ELIGIBLE_RECIPIENTS:
    'No eligible recipients match this selection.',
  EMAIL_CAMPAIGN_CREDITS_UNAVAILABLE:
    'Discretionary email credits are unavailable for this business.',
  EMAIL_CAMPAIGN_INSUFFICIENT_CREDITS:
    'The bulk email exceeds the available discretionary email credits.',
  MARKETING_MAILING_ADDRESS_REQUIRED:
    'Confirm a marketing mailing address in Email Settings.',
  MARKETING_MAILING_ADDRESS_INVALID:
    'Enter a complete mailing address with valid address lines.',
  MARKETING_MAILING_ADDRESS_CHANGED:
    'The mailing address settings changed. Reload before editing.',
  MARKETING_MAILING_ADDRESS_CONFIRMATION_REQUIRED:
    'Confirm that this address can appear publicly in marketing emails.',
  MARKETING_SENDER_REQUIRED:
    'Save an active business sender in Email Settings.',
  MARKETING_DELIVERY_UNAVAILABLE:
    'Marketing delivery is unavailable in this environment.',
  EMAIL_AUTOMATION_SEARCH_INVALID:
    'Use a search term of 100 characters or fewer.',
  // P13-13 Direct email.
  DIRECT_EMAIL_EMAIL_UNAVAILABLE:
    'Email sending is not available right now. Try again later.',
  DIRECT_EMAIL_RECIPIENT_UNAVAILABLE:
    'This recipient can no longer be emailed from your business. Choose another recipient.',
  DIRECT_EMAIL_SENDER_REQUIRED:
    'Set up a verified sender and reply address first.',
  DIRECT_EMAIL_SUPPRESSED:
    'Emails to this address are blocked because an earlier email bounced or was reported.',
  DIRECT_EMAIL_UNSUBSCRIBED_FROM_ALL:
    'This customer unsubscribed from all emails from your business.',
  DIRECT_EMAIL_NO_EMAIL_CREDITS:
    'Your business has no email credits left. Add credits to send this email.',
  DIRECT_EMAIL_RETRY_CHANGED:
    'An earlier try of this message was already sent with different wording. Check your sent direct emails, then close this message and start a new one if you still need to send it.',
  DIRECT_EMAIL_CHANGED:
    'The recipient or your sender settings changed. Review the updated details and send again.',
  DIRECT_EMAIL_REPLY_INVALID:
    'This reply no longer matches the website message. Open the message again and reply from there.',
  DIRECT_EMAIL_SUBJECT_INVALID:
    'Enter a subject of up to 160 characters on one line.',
  DIRECT_EMAIL_TEXT_INVALID:
    'Enter a plain-text message of up to 5,000 characters.',
  DIRECT_EMAIL_INPUT_INVALID: 'Enter a subject and a message.',
  DIRECT_EMAIL_IDEMPOTENCY_KEY_INVALID:
    'This message could not be prepared. Close it and start a new message.',
  DIRECT_EMAIL_RECIPIENT_KIND_INVALID: 'Choose who you want to email.',
  DIRECT_EMAIL_PAGE_INVALID:
    'Use a search term of 100 characters or fewer and try again.',
};

export const emailAutomationValidationCodes = Object.keys(
  emailAutomationMessages,
);

const emailCreditPurchaseMessages: Record<string, string> = {
  PLATFORM_PACKAGE_INVALID:
    'Check the package code, price, quantity and business types.',
  PLATFORM_PACKAGE_REVISION_CONFLICT:
    'This package changed or the code is already in use. Reload the catalog before saving.',
  PLATFORM_PACKAGE_PLAN_INVALID: 'Choose current subscription plans.',
  PLATFORM_PACKAGE_UNAVAILABLE:
    'This package changed or is unavailable. Choose from the current packages.',
  PLATFORM_PURCHASE_INVALID: 'Choose a current credit package.',
  PLATFORM_PURCHASE_REQUEST_CONFLICT:
    'This request was already used for another package.',
  PLATFORM_CHECKOUT_DISABLED:
    'Stripe checkout is unavailable in this environment.',
  PLATFORM_CUSTOMER_CONFIGURATION_CONFLICT:
    'The business billing account needs a configuration review before purchase.',
  EMAIL_CREDIT_METRIC_UNAVAILABLE:
    'Email credit billing is unavailable for this business.',
};
export const emailCreditPurchaseValidationCodes = Object.keys(
  emailCreditPurchaseMessages,
);

/** Settings, Assistant: refusals of saveAssistantBusinessNote (UserInputError message is the code). */
const assistantNoteMessages: Record<string, string> = {
  ASSISTANT_NOTE_TOO_LONG: 'This note is too long.',
  ASSISTANT_NOTE_INVALID_CHARACTERS:
    "This note contains characters that can't be saved.",
  ASSISTANT_NOTE_CARD_NUMBER:
    'This note looks like it contains a card number. Remove it and save again.',
  ASSISTANT_NOTE_STALE: 'Someone changed this note. Reload to see it.',
};
export const assistantNoteValidationCodes = Object.keys(assistantNoteMessages);

/** Settings, Assistant and Team: refusals of setAssistantAutonomy (permission modes S1; UserInputError message is the code). */
const assistantModeMessages: Record<string, string> = {
  ASSISTANT_MODE_ABOVE_BUSINESS:
    "You can't choose more than your business or your owner allows.",
  ASSISTANT_MODE_UNAVAILABLE: "This mode isn't available.",
  // S2: the typed business name for Full access does not match.
  ASSISTANT_MODE_CONFIRMATION:
    'The business name does not match. Type it exactly as shown.',
};
export const assistantModeValidationCodes = Object.keys(assistantModeMessages);

/** Assistant cards that ran on their own: refusals of changeBackAssistantAction (permission modes S2; UserInputError message is the code). */
const assistantActionMessages: Record<string, string> = {
  ASSISTANT_NO_INVERSE: 'There is no automatic way to change this back.',
};
export const assistantActionValidationCodes = Object.keys(
  assistantActionMessages,
);

/** Settings, Profile: refusals of business name and storefront display name changes (UserInputError message is the code). */
const businessProfileMessages: Record<string, string> = {
  BUSINESS_NAME_CHANGE_TOO_SOON: "You can't change your business name yet.",
  BUSINESS_NAME_INVALID:
    'Enter a business name of 2 to 200 characters, without line breaks or the characters < > @.',
  BUSINESS_NAME_RESERVED:
    "That name can't be used. Choose a different business name.",
  BUSINESS_PROFILE_STALE:
    'These details changed since you opened them. Reload and try again.',
  STOREFRONT_DISPLAY_NAME_LOCKED:
    'Change your business name in Settings › Profile.',
};
export const businessProfileValidationCodes = Object.keys(
  businessProfileMessages,
);

/** Vendor coupon codes: refusals in the vendor editor and in both carts (UserInputError message is the code). */
const couponMessages: Record<string, string> = {
  // One answer for unknown, disabled, ended or not valid at this shop, so guessing reveals nothing.
  UNSUPPORTED_COUPON: "This code isn't valid here.",
  INVALID_COUPON_CODE:
    'Use 4 to 30 letters, numbers, hyphens or underscores. Codes cannot start with LR_.',
  NO_ELIGIBLE_OWNED_MERCHANDISE:
    "This code doesn't apply to anything in your cart.",
  ONE_COUPON_PER_VENDOR:
    'Only one code or reward per vendor. Remove the current one first.',
  LOYALTY_CANNOT_STACK_WITH_VENDOR_COUPON:
    'Only one code or reward per vendor. Remove the coupon code first.',
  COUPON_ATTEMPTS_LIMITED: 'Too many tries. Wait a few minutes.',
  COUPON_NO_LONGER_AVAILABLE:
    'A coupon code in your cart is no longer available. Remove it to continue.',
  COUPON_CODE_TAKEN: 'That code is already in use. Choose a different code.',
  COUPON_EDIT_CONFLICT:
    'This coupon changed since you opened it. Close this window and open it again.',
  COUPON_VALUE_INVALID:
    'Enter a whole percentage from 1 to 99 or a positive fixed amount.',
  COUPON_MINIMUM_INVALID: 'Enter a minimum purchase of $0 or more.',
  COUPON_MINIMUM_TOO_LOW:
    'For a fixed amount, the minimum purchase must be at least $1.00 more than the discount.',
  COUPON_END_DATE_INVALID:
    'Choose a valid end date, time and time zone. Check whether the time falls during a daylight-saving change.',
  COUPON_END_DATE_PAST: 'Choose an end date in the future.',
};
export const couponValidationCodes = Object.keys(couponMessages);

const catalogMessages: Record<string, string> = {
  ...marketGenerationMessages,
  ...emailAutomationMessages,
  ...emailCreditPurchaseMessages,
  ...assistantNoteMessages,
  ...assistantModeMessages,
  ...assistantActionMessages,
  ...businessProfileMessages,
  ...couponMessages,
  STOREFRONT_ADDRESS_IN_USE:
    'That storefront address is already in use. Choose a different address.',
  STOREFRONT_ADDRESS_INVALID:
    'Use lowercase letters, numbers and single hyphens, up to 63 characters.',
  STOREFRONT_ADDRESS_RESERVED:
    'That address is reserved by the platform. Choose a different address.',
  STOREFRONT_ALREADY_CONFIGURED:
    'A storefront is already enabled for this business. Reload the page.',
  STOREFRONT_ADDRESSES_UNAVAILABLE:
    'Storefront addresses are not available in this environment.',
  VENDOR_TERMS_ACCEPTANCE_REQUIRED:
    'Review and accept the seller terms before placing your order.',
  VENDOR_TERMS_CHANGED:
    'The sellers or purchase terms changed. Review the updated terms and check the box again.',
  FINANCIAL_RECENT_SIGN_IN_REQUIRED:
    'Sign in again before accepting financial terms.',
  FINANCIAL_SECTIONS_REQUIRED:
    'Agree to Fees & Taxes and Terms & Conditions before continuing.',
  FINANCIAL_BOOTH_TYPE_NOT_COVERED:
    'The vendor’s current terms do not cover this booth type. Ask the vendor to approve it.',
  FINANCIAL_BOOTH_TYPE_REQUIRED:
    'This booth has no booth type. Edit the booth and select its type before assigning a vendor whose fees are charged per booth.',
  FINANCIAL_APPROVAL_REQUIRED:
    'The booth price exceeds the accepted maximum. Additional approval is required.',
  ADDITIONAL_CHARGE_PREVIEW_CHANGED:
    'The expense or proposed terms changed. Review the latest amounts before continuing.',
  ADDITIONAL_CHARGE_NOT_PENDING: 'This request no longer awaits approval.',
  ADDITIONAL_CHARGE_DUPLICATE:
    'There is already an approval request or invoice for this expense. Review its history before continuing.',
  ADDITIONAL_CHARGE_ALREADY_AUTHORIZED:
    'The saved booth and rental fees are within the vendor’s accepted terms.',
  ADDITIONAL_CHARGE_OBLIGATION_REQUIRED:
    'This expense needs a verified vendor with a confirmed date and saved booth.',
  ADDITIONAL_CHARGE_ADJUSTMENT_REQUIRED:
    'Resolve the balance on the issued invoice before revising this expense.',
  ADDITIONAL_CHARGE_DESCRIPTION_REQUIRED:
    'Enter a description that identifies the market expense.',
  ADDITIONAL_CHARGE_REASON_REQUIRED:
    'Explain why the vendor is being asked to approve the expense.',
  ADDITIONAL_CHARGE_EXPENSE_INVALID: 'Choose a supported market expense.',
  ADDITIONAL_CHARGE_PAID_INVOICE_REQUIRED:
    'Additional rentals use this option once the original booth invoice is paid.',
  ADDITIONAL_CHARGE_RENTAL_UNAVAILABLE:
    'No unbilled units are available for this rental allocation.',
  ADDITIONAL_CHARGE_AMOUNT_UNAVAILABLE:
    'The current balance or fee policy cannot support a card payment for this expense.',
  ADDITIONAL_CHARGE_BUNDLED_REVIEW_REQUIRED:
    'Review the current charge and future agreement together in Additional charges.',
  // Phase G.5 expense approvals and custom expenses (manager and vendor).
  EXPENSE_APPROVAL_UNAVAILABLE:
    'Expense approval requests are only available for vendors whose fees are charged per booth in markets using Automatic payments.',
  EXPENSE_APPROVAL_NOTHING_TO_APPROVE:
    'Nothing on this invoice needs the vendor’s approval. Items needing correction must be fixed first, and covered items can be collected directly.',
  EXPENSE_APPROVAL_CHANGED:
    'The expenses changed since this request was reviewed. Review the current expenses before continuing.',
  EXPENSE_APPROVAL_PENDING_EXISTS:
    'This invoice already has a request awaiting the vendor’s approval.',
  EXPENSE_APPROVAL_CUSTOM_ONE_TIME:
    'Custom expenses can only be approved for this date. Choose This date only to request approval.',
  EXPENSE_APPROVAL_NOT_PENDING:
    'This request no longer awaits approval. Reload to see its current status.',
  EXPENSE_APPROVAL_NOT_FOUND:
    'This approval request could not be found. Reload to see the current requests.',
  EXPENSE_APPROVAL_REASON_REQUIRED:
    'Enter a reason of at least 5 characters for the vendor.',
  EXPENSE_APPROVAL_CONFIRMATION_REQUIRED:
    'Review the itemized expenses and confirm before continuing.',
  CUSTOM_EXPENSE_INVALID:
    'Enter a description of 3 to 120 characters, a positive amount and a reason of at least 5 characters, on a booth assigned to a vendor charged per booth.',
  CUSTOM_EXPENSE_CLAIMED:
    'This custom expense is already on an issued invoice, so it can’t be removed. Adjust or cancel that invoice instead.',
  CURRENT_SETUP_UNAVAILABLE:
    'The market’s connected payment account is currently unavailable.',
  FINANCIAL_COMMITMENT_REQUIRED:
    'Confirmed participation and applicable accepted terms are required before invoicing.',
  FINANCIAL_CURRENCY_MISMATCH:
    'The booth price and accepted agreement use different currencies.',
  FINANCIAL_SINGLE_BOOTH_REQUIRED:
    'The current financial agreement covers one booth per market date.',
  FINANCIAL_OCCURRENCE_ALREADY_INVOICED:
    'This vendor already has an invoice for this market date.',
  FINANCIAL_INVOICE_DUE_TOO_EARLY:
    'Choose a due date that allows the payment period in the accepted agreement.',
  INVOICE_FINANCIAL_OPERATION_PENDING:
    'A payment or refund is unresolved. Wait for reconciliation before changing this invoice.',
  REFUND_REQUIRED_BEFORE_REDUCTION:
    'Return and record the excess payment before reducing the invoice below its net settled payments.',
  INVOICE_IDEMPOTENCY_CONFLICT:
    'This request reference already belongs to a different invoice change. Check the invoice history before starting another request.',
  REFUND_EXCEEDS_AVAILABLE_PAYMENT:
    'The refund exceeds the original payment remaining available, or an earlier refund is unresolved.',
  REFUND_ATTESTATION_REQUIRED:
    'Confirm the refund, its actual date and original payment method. Offline funds must already have been returned.',
  INVOICE_CANCELLATION_PENDING:
    'Finish returning the original payments before this cancellation can complete.',
  NON_MONETARY_SETTLEMENT_REQUIRES_REVIEW:
    'This invoice contains a waiver or complimentary settlement. It needs a separate non-monetary correction before cancellation.',

  INVOICE_ONLINE_PAYMENT_PENDING:
    'An online payment is reserved or being verified. Wait for it to resolve before recording a manual payment or replacing the invoice.',
  INVOICE_MARKET_ACCOUNT_NOT_READY:
    'The market must complete Stripe setup before this invoice can be paid online.',
  INVOICE_ORIGINAL_MARKET_ACCOUNT_NOT_READY:
    'The original market payment account is unavailable. Contact the market before making another payment.',
  INVOICE_NOT_PAYABLE:
    'This invoice is not eligible for an online payment. Check its issued status and remaining balance.',
  INVOICE_PAYMENT_PROCESSING:
    'This invoice payment is already being checked. Wait for the original payment result.',
  ONLY_UNPAID_MANUAL_INVOICE_CAN_BE_REPLACED:
    'Only an unpaid invoice without an unresolved online payment can be replaced. Recorded payments require an approved invoice credit policy.',
  ORIGINAL_REFUND_ACCOUNT_AUTHORITY_UNAVAILABLE:
    'The original payment account authority is unavailable. This refund needs operational review.',
  ORIGINAL_STRIPE_CHARGE_OR_FEE_ID_MISSING:
    'The original charge or application fee reference is missing. This refund needs operational review.',
  PREVIOUS_REFUND_RECONCILIATION_REQUIRED:
    'A previous refund is still being reconciled. Wait for its status before requesting another refund.',
  ORIGINAL_UNIT_ALREADY_RESERVED:
    'These purchased units already belong to a refund request. Check the original refund status.',
  CHECKOUT_COMPENSATION_CONFLICT:
    'This payment has checkout recovery activity. Resolve it before requesting another refund.',
  EXTERNAL_OR_MISMATCHED_STRIPE_REFUND_REVIEW_REQUIRED:
    'Stripe has refund activity that needs operational review before another refund can proceed.',

  PREORDER_FEE_REQUOTE_REQUIRED:
    'Your cart changed. Retry checkout to update its totals.',
  CART_PRICE_REQUOTE_REQUIRED:
    'The order price changed. Review the updated total before paying.',
  SALE_NAME_INVALID: 'Enter a sale name of up to 100 characters.',
  SALE_SCOPE_INVALID:
    'Choose the products, variants, categories or pickup dates for this sale.',
  SALE_CURRENCY_UNSUPPORTED:
    'Use the sales currency configured for this Vendor.',
  SALE_DISCOUNT_INVALID:
    'Enter a whole percentage from 1 to 99 or a positive fixed amount.',
  SALE_DATE_INVALID: 'Enter both a start and an end date and time.',
  SALE_DATE_OR_TIMEZONE_INVALID:
    'Choose a valid date, time and time zone. Check whether the time falls during a daylight-saving change.',
  SALE_DATE_RANGE_INVALID: 'The sale must end after it starts.',
  SALE_NO_VALID_PRICE_OR_END_DATE:
    'Choose a future end date and a discount that leaves a positive price on eligible products.',
  SALE_EDIT_CONFLICT:
    'The sale changed or is no longer editable. Refresh the sales list.',
  ACCOUNT_NOT_READY:
    'A vendor cannot accept online payments yet. The vendor must complete Stripe setup and refresh their payment account status before checkout can continue.',
  OAUTH_RECONCILIATION_REQUIRED:
    'Stripe authorization could not be confirmed. Start a fresh connection with Connect existing Stripe account. The previous authorization will not be submitted again.',
  ORGANIZATION_ALREADY_CONNECTED:
    'This business already has a Stripe connection. Refresh the list to see its current status.',
  PLATFORM_STRIPE_ONBOARDING_DISABLED:
    'Platform Stripe Sandbox onboarding is unavailable in this environment.',
  STRIPE_BUSINESS_UNAVAILABLE:
    'This business is unavailable for managed Stripe setup. Refresh the list to check its status.',
  STRIPE_REFRESH_DISABLED:
    'Stripe status refresh is unavailable in this environment.',
  INVALID_OAUTH_STATE:
    'This Stripe authorization is unavailable. Start a fresh connection for the intended business.',
  PAYMENT_ACCOUNT_NOT_CONNECTED:
    'This business has no active Stripe connection. Reload the list for its current status.',
  ACCOUNT_REFRESH_UNAVAILABLE:
    'Stripe status could not be refreshed. Check the connection and try again.',
  OAUTH_STATE_ALREADY_USED:
    'This Stripe authorization has already been checked. Refresh the account status or start a fresh connection.',
  OAUTH_STATE_EXPIRED:
    'This Stripe authorization expired. Start a fresh connection with Connect existing Stripe account.',
  CHECKOUT_CONTACT_UNAVAILABLE:
    'This email can’t be used for guest checkout. Enter a different email address for your order.',
  VENDOR_PICKUP_COVERAGE_REQUIRED:
    'Select pickup for every vendor to calculate your total.',
  STRIPE_ONBOARDING_NOT_CONFIGURED:
    'Stripe test onboarding is not configured. Ask an administrator to configure the platform identity, test keys and return origin.',
  STRIPE_ACCOUNT_CONFIGURATION_BLOCKED:
    'Stripe did not accept the Express account configuration. Ask support to check sandbox Connect provisioning.',
  STRIPE_ONBOARDING_UNAVAILABLE:
    'Stripe setup could not be completed. Try resuming setup.',
  ONBOARDING_CREATION_REVIEW_REQUIRED:
    'The original account creation needs reconciliation before another account can be created. Ask support to review the attempt.',
  ONBOARDING_STATE_EXPIRED_OR_USED:
    'This setup return has expired or was already checked. Open Stripe setup again to get a fresh link.',
  STRIPE_DASHBOARD_UNAVAILABLE:
    'The Stripe Express Dashboard is unavailable for this connection. Finish setup or refresh the account status.',
  STRIPE_SHARED_ACCOUNT_MANAGED_BY_SOURCE:
    'Open payment settings in the business that owns this shared Stripe account.',
  STRIPE_SHARED_ACCOUNT_REATTACH_UNAVAILABLE:
    'This business previously disconnected that shared account. Ask support to review the connection history.',
  ONBOARDING_ACCOUNT_CHANGED:
    'The connected account changed. Return to the original workspace and refresh its status.',
  DISCONNECT_PENDING_OPERATIONS:
    'Resolve pending payments, refunds or reconciliation work before disconnecting Stripe.',
  STRIPE_PLATFORM_MISMATCH:
    'The configured Stripe platform does not match this connection. Ask support to review it.',
  INVALID_REWARD_FIELD:
    'The reward form sent an unsupported field. Your progress is preserved. Return to Reward details and try saving again.',
  INVALID_REWARD_CONFIGURATION:
    'Check Reward details for the name, reward value and eligible product, then check Redemption rules for points, limits and dates.',
  REWARD_PRODUCT_UNAVAILABLE:
    'The selected product is disabled or unavailable. Return to Reward details and choose an enabled product and variant.',
  REWARD_NOT_EDITABLE:
    'This reward can no longer be edited. Close the editor and check its current status.',
  INVALID_VARIANT_SLUG:
    'Use lowercase letters, numbers and hyphens for the variant slug.',
  VARIANT_SLUG_ALREADY_EXISTS:
    'Another variant of this product already uses that slug. Choose a different slug.',
  PRODUCT_CATEGORY_REQUIRED:
    'Select a valid leaf category before enabling or publishing this product. If classification could not be loaded, retry the classification read first.',
  PRODUCT_CLASSIFICATION_PENDING:
    'Wait for category and tag checks to finish before saving.',
};
export type ErrorKind =
  | 'network'
  | 'graphql'
  | 'authentication'
  | 'forbidden'
  | 'validation'
  | 'conflict'
  | 'unavailable'
  | 'not-found'
  | 'entitlement'
  | 'unknown';
export const safeMessages: Record<ErrorKind, string> = {
  network: 'The connection was interrupted. Please try again.',
  graphql: 'The request could not be completed.',
  authentication: 'Sign in to continue.',
  forbidden: 'You do not have access to this area.',
  validation: 'Please check your information and try again.',
  conflict: 'This information has changed. Refresh and try again.',
  unavailable: 'The service is unavailable. Please try again later.',
  'not-found': 'This storefront could not be found.',
  entitlement: 'This optional feature is unavailable.',
  unknown: 'Something went wrong. Please try again.',
};
const taxMessages: Record<string, string> = {
  BOUNDED_SCHEDULE_RANGE_REQUIRED:
    'Choose a valid bounded date range. Recurring rules can cover up to one year.',
  SCHEDULE_RANGE_TOO_LARGE:
    'Choose a shorter range. Recurring rule previews support up to 128 market dates.',
  SCHEDULE_CONFIRM_REQUIRED:
    'Review and confirm the proposed scheduling change.',
  SCHEDULE_PREVIEW_CHANGED:
    'Scheduling information changed. Review a fresh preview before confirming.',
  RECURRING_RULE_CONFLICT:
    'Another recurring rule already covers this vendor or physical booth in the selected range.',
  RESOLVE_RULE_CONFLICTS_FIRST:
    'Resolve the blocked changes to existing assignments before changing this recurring rule.',
  RULE_VENDOR_IMMUTABLE:
    'Choose the existing rule’s vendor, or create a separate recurring assignment.',
  BOOTH_ABSENT_FROM_LAYOUT:
    'This booth does not exist in the selected date’s layout.',
  RESOLVE_ISSUED_INVOICES_FIRST:
    'Resolve issued or paid invoices through Booth billing before releasing this assignment or cancelling participation. No refund is automatic.',
  EXPLICIT_DRAFT_INVOICE_VOID_REQUIRED:
    'A draft invoice must be explicitly voided before releasing this booth. A manager with billing permission can confirm that option.',
  HISTORICAL_DATE_DECISION_IMMUTABLE:
    'This market date has started or attendance is frozen. Use the existing attendance correction workflow.',
  CONFIRMED_DATE_REQUIRED:
    'Confirm the vendor’s participation for this market date before assigning a booth.',
  INVOICE_NOT_OVERCHARGED:
    'This invoice no longer has a paid amount for removed items. Refresh the invoice and use Refund payment instead.',
  OVERCHARGE_REFUND_TOO_LARGE:
    'The refund is larger than the amount paid for removed items. Lower the amount and review again.',
  BOOTH_ALREADY_ASSIGNED:
    'This booth is now assigned to another vendor. Review its current occupant, then replace them or choose another booth.',
  BOOTH_SIZE_CONFLICT:
    'This booth does not meet the vendor’s space requirements.',
  BOOTH_AMENITY_CONFLICT:
    'This booth does not provide the vendor’s required amenities.',
  RENTAL_CAPACITY_CONFLICT:
    'The requested rentals exceed capacity for this market date.',
  PLATFORM_PARTICIPATION_UNAVAILABLE:
    'This vendor needs approved market membership and confirmed participation for this date.',
  CONFIRMED_CANONICAL_PARTICIPATION_REQUIRED:
    'This vendor has not confirmed attendance for this market date. Approve them after they confirm.',
  APPROVED_PLATFORM_MEMBERSHIP_REQUIRED:
    'This vendor needs an approved market membership before it can be approved for a date.',
  PLATFORM_PARTICIPATION_CANCELLED:
    'This vendor cancelled attendance for this market date.',
  PHYSICAL_BOOTH_IDENTITY_AUTOMATIC:
    'Booth identity is managed automatically. Refresh the layout before saving.',
  PHYSICAL_BOOTH_CONFIRMATION_REQUIRED:
    'Confirm the physical booth identity change before saving.',
  PHYSICAL_BOOTH_ALREADY_IN_LAYOUT:
    'This physical booth already has a representation in this layout. Remove the duplicate before saving.',
  ASSIGNED_BOOTH_IDENTITY_IMMUTABLE:
    'This booth has assignment history. Keep its identity and resolve the replacement separately.',
  ASSIGNED_BOOTH_CANNOT_BE_RETIRED:
    'Resolve active booth assignments before retiring this physical booth.',
  PHYSICAL_BOOTH_RETIRED:
    'This physical booth is retired. Use an active booth or create a new booth.',
  BOOTH_CATEGORY_REQUIRED:
    'Select an active booth type for each booth. For a free booth, select a type with a zero rate.',
  BOOTH_CATEGORY_UNAVAILABLE:
    'This booth type is unavailable. Select an active type from this market.',
  INVALID_BOOTH_PRICING_INPUT:
    'Booth pricing comes from its booth type. Refresh the editor and select a booth type.',

  INVALID_PACKING_QUANTITY:
    'Enter a whole number from zero to one million. Reusing packed units cannot exceed the available quantity.',
  PACKING_CHECKLIST_INCOMPLETE:
    'Check every required item before marking this customer packed.',
  PACKING_OCCURRENCE_CANCELLED:
    'This market occurrence is cancelled. Packing cannot be changed.',
  PACKING_LIST_NAME_INVALID: 'Enter a list name of 1 to 80 characters.',
  PACKING_LIST_NAME_TAKEN:
    'You already have a saved list with this name. Choose another name.',
  PACKING_LIST_ITEMS_INVALID:
    'Add 1 to 500 different products you sell, each once.',
  PACKING_LIST_LIMIT:
    'You can keep up to 50 saved lists. Delete one to add another.',
  PACKING_LIST_NOT_FOUND:
    'This saved list no longer exists. Refresh your saved lists.',
  ATTENDANCE_MARKET_NOT_ENDED:
    'Attendance can be finalized after the market ends in its configured time zone.',
  ATTENDANCE_WINDOW_CLOSED:
    'Self check-in is available only during the scheduled market hours.',
  ATTENDANCE_ALREADY_RECORDED:
    'Attendance has already been recorded. Refresh to see the current status.',
  ATTENDANCE_UNRESOLVED:
    'Resolve each awaiting arrival record before finalizing attendance.',
  ATTENDANCE_FINALIZED:
    'Attendance is finalized. Use the correction workflow and enter a reason.',
  ATTENDANCE_NOT_SCHEDULED:
    'This vendor is no longer scheduled for this occurrence. Refresh attendance.',
  OCCURRENCE_CANCELLED:
    'This market occurrence is cancelled. Attendance cannot be changed.',
  OCCURRENCE_NOT_STARTED:
    'Attendance can be recorded once the market occurrence starts.',

  PREORDER_CONFIGURATION_CHANGED:
    'These fee settings changed. Reload before saving again.',
  PREORDER_CUSTOM_AMOUNT_INVALID:
    'Enter a nonnegative USD amount with at most two decimal places.',
  PREORDER_CUSTOM_AMOUNT_TOO_LARGE:
    'The custom amount exceeds the platform configuration limit.',
  VENDOR_TAX_RATE_REQUIRED:
    'A taxable product has no configured rate. The vendor must set a default, market rate, or product override before checkout.',
  VENDOR_TAX_RATE_INVALID:
    'Enter a tax percentage from 0 to 100 with at most two decimal places.',
  VENDOR_TAX_VERSION_CONFLICT: 'Tax settings changed. Reload and try again.',
  VENDOR_STRIPE_SETUP_REQUIRED:
    'This vendor cannot accept online orders right now.',
};
export class AppError extends Error {
  constructor(
    public readonly kind: ErrorKind,
    public readonly code?: string,
  ) {
    super(
      (code &&
        ((code.startsWith('APPLICATION_') && applicationErrorMessages[code]) ||
          financialErrorMessages[code] ||
          taxMessages[code] ||
          catalogMessages[code])) ||
        safeMessages[kind],
    );
    this.name = 'AppError';
  }
  /** Phase G.4: plain server explanation for INVOICE_RECONCILIATION_REQUIRED, when supplied. */
  reasonMessage?: string;
}
const codes: Record<string, ErrorKind> = {
  ASSISTANT_NOTE_TOO_LONG: 'validation',
  ASSISTANT_NOTE_INVALID_CHARACTERS: 'validation',
  ASSISTANT_NOTE_CARD_NUMBER: 'validation',
  ASSISTANT_NOTE_STALE: 'conflict',
  ASSISTANT_MODE_ABOVE_BUSINESS: 'validation',
  ASSISTANT_MODE_UNAVAILABLE: 'validation',
  ASSISTANT_MODE_CONFIRMATION: 'validation',
  ASSISTANT_NO_INVERSE: 'validation',
  ...Object.fromEntries(
    businessProfileValidationCodes.map((code) => [code, 'validation']),
  ),
  BUSINESS_PROFILE_STALE: 'conflict',
  ...Object.fromEntries(
    couponValidationCodes.map((code) => [code, 'validation']),
  ),
  COUPON_EDIT_CONFLICT: 'conflict',
  COUPON_NO_LONGER_AVAILABLE: 'conflict',
  AUTOMATIC_COLLECTION_PREVIEW_CHANGED: 'conflict',
  AUTOMATIC_COLLECTION_CONFIRM_REQUIRED: 'validation',
  // Phase G.4 per-unit collection.
  AUTOMATIC_COLLECTION_CHOICE_REQUIRED: 'validation',
  AUTOMATIC_COLLECTION_CHOICE_INVALID: 'validation',
  INVOICE_RECONCILIATION_REQUIRED: 'conflict',
  AUTOMATIC_INVOICE_UNITS_CHANGED: 'conflict',
  AUTOMATIC_ISSUED_INVOICE_OUTSIDE_TERMS: 'validation',
  AUTOMATIC_INVOICE_REFUNDED: 'conflict',
  // Phase G.4 assignment corrections.
  FINANCIAL_BOOTH_TYPE_REQUIRED: 'validation',
  // Phase G.4 refund of removed items.
  INVOICE_NOT_OVERCHARGED: 'conflict',
  OVERCHARGE_REFUND_TOO_LARGE: 'validation',
  ADDITIONAL_CHARGE_PREVIEW_CHANGED: 'conflict',
  ADDITIONAL_CHARGE_NOT_PENDING: 'conflict',
  ADDITIONAL_CHARGE_DUPLICATE: 'conflict',
  ADDITIONAL_CHARGE_ALREADY_AUTHORIZED: 'validation',
  ADDITIONAL_CHARGE_OBLIGATION_REQUIRED: 'validation',
  ADDITIONAL_CHARGE_ADJUSTMENT_REQUIRED: 'validation',
  ADDITIONAL_CHARGE_DESCRIPTION_REQUIRED: 'validation',
  ADDITIONAL_CHARGE_REASON_REQUIRED: 'validation',
  ADDITIONAL_CHARGE_EXPENSE_INVALID: 'validation',
  ADDITIONAL_CHARGE_PAID_INVOICE_REQUIRED: 'validation',
  ADDITIONAL_CHARGE_RENTAL_UNAVAILABLE: 'validation',
  ADDITIONAL_CHARGE_AMOUNT_UNAVAILABLE: 'validation',
  ADDITIONAL_CHARGE_BUNDLED_REVIEW_REQUIRED: 'validation',
  // Phase G.5 expense approvals and custom expenses.
  EXPENSE_APPROVAL_UNAVAILABLE: 'validation',
  EXPENSE_APPROVAL_NOTHING_TO_APPROVE: 'validation',
  EXPENSE_APPROVAL_CHANGED: 'conflict',
  EXPENSE_APPROVAL_PENDING_EXISTS: 'conflict',
  EXPENSE_APPROVAL_CUSTOM_ONE_TIME: 'validation',
  EXPENSE_APPROVAL_NOT_PENDING: 'conflict',
  EXPENSE_APPROVAL_NOT_FOUND: 'conflict',
  EXPENSE_APPROVAL_REASON_REQUIRED: 'validation',
  EXPENSE_APPROVAL_CONFIRMATION_REQUIRED: 'validation',
  CUSTOM_EXPENSE_INVALID: 'validation',
  CUSTOM_EXPENSE_CLAIMED: 'conflict',
  CURRENT_SETUP_UNAVAILABLE: 'unavailable',
  AUTOMATIC_COLLECTION_DISABLED: 'unavailable',
  // Phase H: an unexpected failure confirming a bulk collection; nothing was reserved or charged.
  AUTOMATIC_COLLECTION_FAILED: 'unavailable',
  // Phase H: specific reasons a bulk confirmation can now report instead of "preview changed"; messages exist above.
  INVOICE_ONLINE_PAYMENT_PENDING: 'conflict',
  INVOICE_NOT_PAYABLE: 'validation',
  AUTOMATIC_BATCH_SELECTION_INVALID: 'validation',
  AUTOMATIC_BATCH_CURRENCY_MISMATCH: 'validation',
  FINANCIAL_RECENT_SIGN_IN_REQUIRED: 'validation',
  FINANCIAL_SECTIONS_REQUIRED: 'validation',
  ...Object.fromEntries(
    Object.keys(financialErrorMessages).map((code) => [code, 'validation']),
  ),
  ...Object.fromEntries(
    emailCreditPurchaseValidationCodes.map((code) => [code, 'validation']),
  ),
  PLATFORM_PACKAGE_REVISION_CONFLICT: 'conflict',
  STOREFRONT_ADDRESS_IN_USE: 'conflict',
  STOREFRONT_ADDRESS_INVALID: 'validation',
  STOREFRONT_ADDRESS_RESERVED: 'validation',
  STOREFRONT_ALREADY_CONFIGURED: 'conflict',
  STOREFRONT_ADDRESSES_UNAVAILABLE: 'unavailable',
  VENDOR_TERMS_ACCEPTANCE_REQUIRED: 'validation',
  VENDOR_TERMS_CHANGED: 'conflict',
  VENDOR_STRIPE_SETUP_REQUIRED: 'conflict',
  PREORDER_FEE_REQUOTE_REQUIRED: 'conflict',
  CART_PRICE_REQUOTE_REQUIRED: 'conflict',
  SALE_NAME_INVALID: 'validation',
  SALE_SCOPE_INVALID: 'validation',
  SALE_CURRENCY_UNSUPPORTED: 'validation',
  SALE_DISCOUNT_INVALID: 'validation',
  SALE_DATE_INVALID: 'validation',
  SALE_DATE_OR_TIMEZONE_INVALID: 'validation',
  SALE_DATE_RANGE_INVALID: 'validation',
  SALE_NO_VALID_PRICE_OR_END_DATE: 'validation',
  SALE_EDIT_CONFLICT: 'conflict',
  ACCOUNT_NOT_READY: 'validation',
  OAUTH_RECONCILIATION_REQUIRED: 'conflict',
  ORGANIZATION_ALREADY_CONNECTED: 'conflict',
  PLATFORM_STRIPE_ONBOARDING_DISABLED: 'unavailable',
  STRIPE_BUSINESS_UNAVAILABLE: 'conflict',
  STRIPE_REFRESH_DISABLED: 'unavailable',
  INVALID_OAUTH_STATE: 'conflict',
  PAYMENT_ACCOUNT_NOT_CONNECTED: 'conflict',
  ACCOUNT_REFRESH_UNAVAILABLE: 'unavailable',
  OAUTH_STATE_ALREADY_USED: 'conflict',
  OAUTH_STATE_EXPIRED: 'conflict',
  CHECKOUT_CONTACT_UNAVAILABLE: 'validation',
  VENDOR_PICKUP_COVERAGE_REQUIRED: 'validation',
  STRIPE_ONBOARDING_NOT_CONFIGURED: 'unavailable',
  STRIPE_ACCOUNT_CONFIGURATION_BLOCKED: 'unavailable',
  STRIPE_ONBOARDING_UNAVAILABLE: 'unavailable',
  ONBOARDING_CREATION_REVIEW_REQUIRED: 'conflict',
  ONBOARDING_STATE_EXPIRED_OR_USED: 'conflict',
  STRIPE_DASHBOARD_UNAVAILABLE: 'unavailable',
  STRIPE_SHARED_ACCOUNT_MANAGED_BY_SOURCE: 'conflict',
  STRIPE_SHARED_ACCOUNT_REATTACH_UNAVAILABLE: 'conflict',
  ONBOARDING_ACCOUNT_CHANGED: 'conflict',
  DISCONNECT_PENDING_OPERATIONS: 'conflict',
  STRIPE_PLATFORM_MISMATCH: 'conflict',
  PREORDER_CONFIGURATION_CHANGED: 'conflict',
  PREORDER_CUSTOM_AMOUNT_INVALID: 'validation',
  PREORDER_CUSTOM_AMOUNT_TOO_LARGE: 'validation',
  PREORDER_CONFIGURATION_INVALID: 'validation',
  INVALID_REWARD_FIELD: 'validation',
  INVALID_REWARD_CONFIGURATION: 'validation',
  REWARD_PRODUCT_UNAVAILABLE: 'validation',
  REWARD_NOT_EDITABLE: 'conflict',
  INVALID_VARIANT_SLUG: 'validation',
  VARIANT_SLUG_ALREADY_EXISTS: 'validation',
  INVALID_PACKING_QUANTITY: 'validation',
  PACKING_CHECKLIST_INCOMPLETE: 'validation',
  PACKING_OCCURRENCE_CANCELLED: 'validation',
  INVALID_PACKING_ACTION: 'validation',
  PACKING_LIST_NAME_INVALID: 'validation',
  PACKING_LIST_NAME_TAKEN: 'validation',
  PACKING_LIST_ITEMS_INVALID: 'validation',
  PACKING_LIST_LIMIT: 'validation',
  PACKING_LIST_NOT_FOUND: 'conflict',
  ATTENDANCE_MARKET_NOT_ENDED: 'validation',
  ATTENDANCE_WINDOW_CLOSED: 'validation',
  ATTENDANCE_ALREADY_RECORDED: 'conflict',
  ATTENDANCE_UNRESOLVED: 'validation',
  ATTENDANCE_FINALIZED: 'conflict',
  ATTENDANCE_NOT_SCHEDULED: 'validation',
  OCCURRENCE_CANCELLED: 'validation',
  OCCURRENCE_NOT_STARTED: 'validation',

  APPLICATION_CLOSED: 'validation',
  APPLICATION_NOT_YET_OPEN: 'validation',
  APPLICATION_CONDITION_INVALID: 'validation',
  APPLICATION_SCHEDULE_INVALID: 'validation',
  PREORDER_UNAVAILABLE: 'validation',
  NONEMPTY_CONTEXT_SWITCH_DENIED: 'conflict',
  PREORDER_OCCURRENCE_REQUIRED: 'validation',
  VENDOR_TAX_RATE_REQUIRED: 'validation',
  VENDOR_TAX_RATE_INVALID: 'validation',
  VENDOR_TAX_VERSION_CONFLICT: 'conflict',
  QBO_BUSY: 'conflict',
  QBO_PREVIEW_EXPIRED: 'conflict',
  QBO_SETTINGS_INVALID: 'validation',
  QBO_MAPPING_INVALID: 'validation',
  QBO_CONFIRM_REQUIRED: 'validation',
  QBO_ACTIVATION_REQUIRED: 'validation',
  QBO_RANGE_INVALID: 'validation',
  QBO_USE_SMALLER_RANGE: 'validation',
  QBO_CALLBACK_INVALID: 'validation',
  QBO_STATE_INVALID: 'validation',
  QBO_COMPANY_CHANGE_BLOCKED: 'validation',
  QBO_COMPANY_ALREADY_ASSIGNED: 'validation',
  QBO_US_COMPANY_REQUIRED: 'validation',
  QBO_USD_COMPANY_REQUIRED: 'validation',
  QBO_RECONNECT: 'unavailable',
  QBO_NOT_CONFIGURED: 'unavailable',
  QBO_PRODUCTION_DISABLED: 'unavailable',
  QBO_RATE_LIMIT: 'unavailable',
  QBO_NETWORK_UNCERTAIN: 'unavailable',
  QBO_PROVIDER_UNAVAILABLE: 'unavailable',
  QBO_OPERATION_FAILED: 'unavailable',
  FINANCE_INPUT_INVALID: 'validation',
  FINANCE_DATE_INVALID: 'validation',
  FINANCE_RANGE_INVALID: 'validation',
  FINANCE_SCOPE_INVALID: 'validation',
  FINANCE_USE_SHORTER_RANGE: 'validation',
  FINANCE_AMOUNT_OUT_OF_RANGE: 'validation',
  FINANCE_DUPLICATE_KEY: 'conflict',
  FINANCE_VERSION_CONFLICT: 'conflict',
  NOTIFICATION_INPUT_INVALID: 'validation',
  NOTIFICATION_VERSION_CONFLICT: 'conflict',
  DOCUMENT_INPUT_INVALID: 'validation',
  DOCUMENT_EXPIRATION_REQUIRED: 'validation',
  COMPLIANCE_EXPORT_LIMIT: 'validation',
  DOCUMENT_FORMAT_INVALID: 'validation',
  DOCUMENT_TOO_LARGE: 'validation',
  DOCUMENT_SENSITIVE_TYPE_PROHIBITED: 'validation',
  DOCUMENT_SCAN_FAILED: 'unavailable',
  DOCUMENT_MALWARE_DETECTED: 'validation',
  DOCUMENT_SCANNER_BUSY: 'unavailable',
  DOCUMENT_RATE_LIMIT: 'unavailable',
  DOCUMENT_VERSION_CONFLICT: 'conflict',
  DOCUMENT_FILE_UNAVAILABLE: 'validation',
  DOCUMENT_SERVICE_UNAVAILABLE: 'unavailable',
  DOCUMENT_EXPIRED: 'validation',
  DOCUMENT_REQUIREMENT_LIMIT: 'validation',
  DOCUMENT_ASSIGNMENT_LIMIT: 'validation',
  APPLICATION_DOCUMENTS_REQUIRED: 'validation',
  ASSISTANT_IMAGE_FORMAT: 'validation',
  ASSISTANT_IMAGE_UNREADABLE: 'validation',
  ASSISTANT_IMAGE_TOO_SMALL: 'validation',
  ASSISTANT_IMAGE_TOO_LARGE: 'validation',
  ASSISTANT_IMAGE_RATE_LIMIT: 'unavailable',
  ASSISTANT_RENTAL_IMAGE_RATE_LIMIT: 'unavailable',
  ASSISTANT_RENTAL_IMAGE_NOT_FOUND: 'validation',
  ASSISTANT_PICTURE_REQUIRED: 'validation',
  UNAUTHENTICATED: 'authentication',
  UNAUTHORIZED: 'authentication',
  FORBIDDEN: 'forbidden',
  SHOP_CONTEXT_REQUIRED: 'forbidden',
  MARKET_OCCURRENCE_REQUIRED: 'validation',
  MARKET_COMMERCE_NOT_ENABLED: 'forbidden',
  BAD_USER_INPUT: 'validation',
  INVALID_CREDENTIALS_ERROR: 'authentication',
  NOT_VERIFIED_ERROR: 'authentication',
  ENTITLEMENT_DENIED: 'entitlement',
  VERSION_CONFLICT: 'conflict',
  STALE_DOMAIN_VERSION: 'conflict',
  BOUNDED_SCHEDULE_RANGE_REQUIRED: 'validation',
  SCHEDULE_RANGE_TOO_LARGE: 'validation',
  SCHEDULE_CONFIRM_REQUIRED: 'validation',
  SCHEDULE_PREVIEW_CHANGED: 'validation',
  RECURRING_RULE_CONFLICT: 'validation',
  RESOLVE_RULE_CONFLICTS_FIRST: 'validation',
  RULE_VENDOR_IMMUTABLE: 'validation',
  BOOTH_ABSENT_FROM_LAYOUT: 'validation',
  RESOLVE_ISSUED_INVOICES_FIRST: 'validation',
  EXPLICIT_DRAFT_INVOICE_VOID_REQUIRED: 'validation',
  HISTORICAL_DATE_DECISION_IMMUTABLE: 'validation',
  CONFIRMED_DATE_REQUIRED: 'validation',
  PLATFORM_PARTICIPATION_UNAVAILABLE: 'validation',
  CONFIRMED_CANONICAL_PARTICIPATION_REQUIRED: 'validation',
  APPROVED_PLATFORM_MEMBERSHIP_REQUIRED: 'validation',
  PLATFORM_PARTICIPATION_CANCELLED: 'validation',
  MARKET_OPERATIONS_UNAVAILABLE: 'unavailable',
  MARKET_OPERATIONS_INPUT_INVALID: 'validation',
  PHYSICAL_BOOTH_IDENTITY_AUTOMATIC: 'validation',
  PHYSICAL_BOOTH_CONFIRMATION_REQUIRED: 'validation',
  PHYSICAL_BOOTH_ALREADY_IN_LAYOUT: 'conflict',
  ASSIGNED_BOOTH_IDENTITY_IMMUTABLE: 'conflict',
  ASSIGNED_BOOTH_CANNOT_BE_RETIRED: 'conflict',
  PHYSICAL_BOOTH_RETIRED: 'validation',
  BOOTH_CATEGORY_REQUIRED: 'validation',
  BOOTH_CATEGORY_UNAVAILABLE: 'validation',
  INVALID_BOOTH_PRICING_INPUT: 'validation',
  BOOTH_ALREADY_ASSIGNED: 'conflict',
  BOOTH_AMENITY_CONFLICT: 'validation',
  BOOTH_SIZE_CONFLICT: 'validation',
  RENTAL_CAPACITY_CONFLICT: 'conflict',
  CAPACITY_BELOW_COMMITTED_ALLOCATION: 'conflict',
  MULTIPLE_SPACES_REQUIRE_CONFIRMATION: 'validation',
  APPROVED_OCCURRENCE_AND_PLAN_REQUIRED: 'validation',
  APPLICATION_VERSION_CHANGED: 'conflict',
  PAYMENT_ARRANGEMENT_CHANGED: 'conflict',
  PAYMENT_ARRANGEMENT_CONFIRM_REQUIRED: 'validation',
  AUTOMATIC_PAYMENT_ARRANGEMENT_REQUIRED: 'conflict',
  AUTOMATIC_PAYMENT_ARRANGEMENT_UNAVAILABLE: 'unavailable',
  MARKET_PAYMENT_ARRANGEMENT_PERMISSION_REQUIRED: 'forbidden',
  APPLICATION_FINANCIAL_SETUP_REQUIRED: 'validation',
  APPLICATION_REQUIRED_ANSWER: 'validation',
  APPLICATION_DATE_INVALID: 'validation',
  APPLICATION_RATE_LIMIT: 'unavailable',
  INVOICE_FINANCIAL_OPERATION_PENDING: 'conflict',
  REFUND_REQUIRED_BEFORE_REDUCTION: 'validation',
  INVOICE_IDEMPOTENCY_CONFLICT: 'conflict',
  REFUND_EXCEEDS_AVAILABLE_PAYMENT: 'validation',
  REFUND_ATTESTATION_REQUIRED: 'validation',
  INVOICE_CANCELLATION_PENDING: 'conflict',
  NON_MONETARY_SETTLEMENT_REQUIRES_REVIEW: 'conflict',
  MANUAL_PAYMENT_INVALID: 'validation',
  PAYMENT_IDEMPOTENCY_CONFLICT: 'conflict',
  ISSUED_INVOICE_REQUIRES_EXPLICIT_KEEP: 'conflict',
  MARKET_INVOICE_PROVIDER_NOT_CONFIGURED: 'unavailable',
  CONFLICT: 'conflict',
};
export function backendError(code: unknown, status?: number): AppError {
  if (
    typeof code === 'string' &&
    (Object.hasOwn(marketGenerationMessages, code) ||
      Object.hasOwn(emailAutomationMessages, code))
  )
    return new AppError('validation', code);
  if (typeof code === 'string' && codes[code])
    return new AppError(codes[code], code);
  if (status === 401) return new AppError('authentication');
  if (status === 403) return new AppError('forbidden');
  if (status === 409) return new AppError('conflict');
  if (status && status >= 500) return new AppError('unavailable');
  return new AppError('graphql');
}
export function safeError(error: unknown) {
  return error instanceof AppError ? error : new AppError('unknown');
}
