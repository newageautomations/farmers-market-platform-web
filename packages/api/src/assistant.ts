import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { AppError } from './errors';
import { uploadDocumentFile } from './document-upload';
import { transport, type TransportOptions } from './transport';

/**
 * Business-workspace assistant (Admin API only). Every operation is authorised by the backend
 * AssistantAccessGate against the authenticated session and the active workspace channel; the
 * browser never supplies identity, workspace, permissions or approval state beyond the human
 * approval of a server-generated preview.
 */
export interface AssistantPreview {
  title: string;
  effect: string;
  fields: Array<{ label: string; value: string }>;
  /** P07: risk class (R1-R4), consequences to read before approving, and for R4 the text the user must type. */
  risk?: string | null;
  notes?: string[] | null;
  confirmText?: string | null;
  /** P10/P11: the server-validated layout design plan, applied by the layout editor after approval. */
  layoutPlan?: AssistantLayoutPlan | null;
  /**
   * P13-6: present only for email template draft/publish actions. Identifies the template revision
   * the preview was prepared for; the card loads the rendered email with `actionEmailPreview`.
   */
  email?: AssistantPreviewEmail | null;
  /**
   * P13-7: present for team grant, preset and ceiling changes (not revoke). Raw permission codes,
   * sorted; the card labels and groups them like the Team page. Part of the hashed preview.
   */
  teamChange?: AssistantPreviewTeamChange | null;
  /**
   * P13-11a: present for dashboard layout saves (`vendor.dashboard.save`, `market.dashboard.save`).
   * The whole workspace's widgets before and after, plus the plain-language change lines. Part of
   * the hashed preview, never sent to the model.
   */
  dashboardLayout?: AssistantPreviewDashboardLayout | null;
  /**
   * P13-11b: present for `market.rental.image`, and for `market.rental.save` when its picture
   * changes. Part of the hashed preview, never sent to the model.
   */
  rentalImage?: AssistantPreviewRentalImage | null;
  /**
   * P09-A: present for website proposals (`vendor.website.propose`, `market.website.propose`).
   * Plain-language change lines, contact lines first. Part of the hashed preview, never sent to
   * the model. The website editor applies the approved candidate (`websiteCandidate`).
   */
  websiteChange?: AssistantPreviewWebsiteChange | null;
}
/** P09-A: the saved website version a proposal applies to, and its change lines. */
export interface AssistantPreviewWebsiteChange {
  websiteId: string;
  version: number;
  draftFingerprint: string;
  summary: string;
  lines: AssistantWebsiteChangeLine[];
}
/**
 * P09-A: one change line. `group` is contact, pages, text, structure or settings. `before` is null
 * when the value is added, `after` when it is removed.
 */
export interface AssistantWebsiteChangeLine {
  group: string;
  label: string;
  before: string | null;
  after: string | null;
  note: string | null;
}
/**
 * P09-A: the full candidate draft of a website proposal, rebuilt by the server from the saved
 * draft plus the approved steps. Refused once the website version or draft no longer matches.
 */
export interface AssistantWebsiteCandidate {
  websiteId: string;
  version: number;
  draft: unknown;
}
/**
 * P13-11b: a rental picture change. `rentalId` is null when `market.rental.save` creates a new
 * rental. `currentImageUrl` is the stored picture (server-built URL). `imageId` is the private
 * upload attached on the card (`attachActionImage`), shown through `assistantRentalImage`;
 * `remove` means the picture is removed.
 */
export interface AssistantPreviewRentalImage {
  rentalId: string | null;
  rentalName: string;
  currentImageUrl: string | null;
  imageId: string | null;
  remove: boolean;
  /** A picture is requested and none is attached yet: approval is refused until one is. */
  awaiting: boolean;
}
/** P13-11b: a private rental picture upload. The response never carries the file name. */
export interface AssistantRentalImageUpload {
  id: string;
  width: number;
  height: number;
  expiresAt: string;
}
/** P13-11b: the server's normalized copy of a rental picture upload. */
export interface AssistantRentalImageView {
  id: string;
  dataUrl: string;
}
/** P13-11a: one dashboard widget cell. `column` and `row` are 1-based. */
export interface AssistantPreviewDashboardCell {
  id: string;
  label: string;
  column: number;
  row: number;
  width: number;
  height: number;
  hidden: boolean;
}
/**
 * P13-11a: a dashboard layout change. `columns` is the grid width (8). `before` and `after` list
 * every widget (hidden ones with `hidden: true`) in grid reading order; `changes` are in the
 * order applied.
 */
export interface AssistantPreviewDashboardLayout {
  columns: number;
  before: AssistantPreviewDashboardCell[];
  after: AssistantPreviewDashboardCell[];
  changes: string[];
}
/** P13-7: the structured diff of one team member change. */
export interface AssistantPreviewTeamChange {
  /** Display name, the same text as `confirmText`. */
  employee: string;
  roleBefore: string;
  roleAfter: string;
  added: string[];
  removed: string[];
  /** Number of grants kept. */
  unchanged: number;
  /** 'none' | 'kept' | 'cleared' | 'set'. */
  ceilingEffect: string;
  /** 'set' only. */
  ceilingAdded: string[];
  ceilingRemoved: string[];
  /** Owner only: the ceiling after the change for 'kept' and 'set'; empty with 'set' delegates nothing. */
  ceilingAfter: string[];
  /** 'granted' | 'removed', or null when UseOwnAssistant does not change. */
  assistantAccess?: string | null;
}
export interface AssistantPreviewEmail {
  templateKey: string;
  draftRevision: number;
  contentHash: string;
}
/**
 * A server-rendered email with sample data. `html` starts with its own Content-Security-Policy and
 * must be shown only in a frame with `sandbox=""` (no scripts, no same-origin access) via srcdoc.
 */
export interface AssistantRenderedEmail {
  subject: string;
  html: string;
  text: string;
}
/**
 * One editor step of a layout design proposal. Positions and sizes are in feet; the layout editor
 * converts them with the layout scale and builds every element with its own smart-design tools.
 */
export interface AssistantLayoutStep {
  kind: string;
  [field: string]: unknown;
}
export interface AssistantLayoutPlan {
  layoutId: number;
  versionId: number;
  expectedRevision: number;
  pixelsPerFoot: number;
  mode: 'beautify' | 'modify' | 'create';
  summary: string;
  steps: AssistantLayoutStep[];
  assumptions: string[];
  unsupported: string[];
  scaleBasis: 'confirmed' | 'estimated' | 'conceptual';
  removalRequested: boolean;
  referenceId?: string;
  impact?: {
    boothsBefore: number;
    boothsAfter: number;
    newBoothLabels: string[];
    modifiedIds: string[];
    removedIds: string[];
  };
}
/** A private reference image uploaded for the layout designer (normalized JPEG, metadata removed). */
export interface AssistantLayoutReference {
  id: string;
  width: number;
  height: number;
  filename: string;
}
export const assistantLayoutReferenceMessages: Record<string, string> = {
  ASSISTANT_IMAGE_FORMAT: 'Choose a JPG, PNG or WebP image.',
  ASSISTANT_IMAGE_UNREADABLE:
    'This image could not be read. It may be damaged or too large to decode. Try another image.',
  ASSISTANT_IMAGE_TOO_SMALL:
    'This image is too small to show the site. Use an image at least 200 pixels on each side.',
  ASSISTANT_IMAGE_TOO_LARGE:
    'This image is still too large after resizing. Try a simpler or smaller image.',
  ASSISTANT_IMAGE_RATE_LIMIT:
    'This workspace has reached its reference image upload limit. Try again later.',
  DOCUMENT_FORMAT_INVALID:
    'Choose a JPG, PNG or WebP image with a matching file extension.',
  DOCUMENT_TOO_LARGE: 'Reference images must be 10 MB or smaller.',
  DOCUMENT_MALWARE_DETECTED: 'The scanner rejected this file.',
  DOCUMENT_SCAN_FAILED:
    'The scanner could not verify this file. Try again after the scanner is available.',
  DOCUMENT_SCANNER_BUSY: 'The scanner is busy. Wait a moment and try again.',
  DOCUMENT_SERVICE_UNAVAILABLE:
    'Private image storage or scanning is unavailable. Nothing was uploaded.',
};
/** P13-11b: rental picture upload refusals (the shared intake codes plus the rental ones). */
export const assistantRentalImageMessages: Record<string, string> = {
  ...assistantLayoutReferenceMessages,
  ASSISTANT_IMAGE_TOO_SMALL:
    'This picture is too small. Use an image at least 200 pixels on each side.',
  ASSISTANT_IMAGE_RATE_LIMIT:
    'This market has reached its picture upload limit. Try again later.',
  ASSISTANT_RENTAL_IMAGE_RATE_LIMIT:
    'This market has reached its picture upload limit. Try again later.',
  ASSISTANT_RENTAL_IMAGE_NOT_FOUND:
    'This picture is no longer available. Upload it again.',
  DOCUMENT_TOO_LARGE: 'Pictures must be 10 MB or smaller.',
};
/**
 * Compact hint about what is open, sent with one message. The backend treats it as untrusted,
 * checks it against its own route table and never lets it change tools or access.
 */
export interface AssistantPageContext {
  route: string;
  /** The market date selected on a page that keeps it in the query string. */
  occurrence?: string;
  editor?: AssistantEditorContext;
}
export interface AssistantEditorContext {
  type:
    | 'vendor-storefront'
    | 'market-storefront'
    | 'market-layout'
    | 'assignment-layout';
  template?:
    | 'harvest'
    | 'modern-farmhouse'
    | 'editorial-market'
    | 'meadow'
    | 'hearth'
    | 'pasture'
    | 'bloom';
  elementId?: string;
  selectedCount?: number;
  unsaved?: boolean;
}
/** Server-chosen reference to a reviewed guidance passage. `pages` are route keys, never URLs. */
export interface AssistantSource {
  id: string;
  version: number;
  title: string;
  reviewed: string;
  pages: string[];
}
export interface AssistantAction {
  id: string;
  tool: string;
  /** pending, expired, succeeded, failed, rejected or read. */
  status: string;
  preview: AssistantPreview | null;
  /** Present only while the action can still be approved by this session. */
  previewHash: string | null;
  expiresAt: string | null;
  outcomeCode: string | null;
  result: Record<string, unknown> | null;
}
export interface AssistantChatMessage {
  id: string;
  seq: number;
  role: 'user' | 'assistant' | 'tool' | 'notice';
  text: string;
  createdAt: string;
  toolName: string | null;
  toolOutcome: string | null;
  data: unknown;
  action: AssistantAction | null;
}
export interface AssistantConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}
export interface AssistantConversation {
  id: string;
  title: string;
  hasEarlier: boolean;
  activeRunId: string | null;
  messages: AssistantChatMessage[];
}
export interface AssistantActionDecision {
  /**
   * SUCCEEDED, ALREADY_COMPLETED, FAILED, REJECTED or UNCERTAIN. UNCERTAIN means the server
   * could not confirm whether the write committed; the browser must not prepare it again.
   */
  status: string;
  /** Null when the saved action could not be read back. */
  action: AssistantAction | null;
}
export interface AssistantTurn {
  status: string;
  code: string | null;
  conversationId: string | null;
  runId: string | null;
  messages: AssistantChatMessage[];
}
export interface AssistantToolInfo {
  name: string;
  version: number;
  risk: string;
  description: string;
}
export type AssistantEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface AssistantModelSelection {
  model: string;
  effort: AssistantEffort;
}
export interface AssistantProviderRates {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
}
export interface AssistantCatalogModel {
  id: string;
  apiModel: string;
  label: string;
  description: string;
  efforts: AssistantEffort[];
  defaultEffort: AssistantEffort;
  enabled: boolean;
  rateId: number | null;
  multiplier: number;
  pricing: {
    standard: AssistantProviderRates;
    longContext?: { above: number; rates: AssistantProviderRates };
    verifiedOn: string;
    source: string;
  } | null;
}
export interface AssistantModelCatalog {
  defaultModel: string;
  synthetic: boolean;
  models: AssistantCatalogModel[];
}
/** Amounts are integer thousandths of a credit. The backend authorizes and calculates the balance. */
export interface AssistantCreditBalance {
  config: boolean;
  allowance: number;
  consumed: number;
  reserved: number;
  available: number;
  availableCredits?: number;
  reservedCredits?: number;
  purchased: number;
  purchasedCredits?: number;
  includedCredits?: number;
  periodStart: string | null;
  periodEnd: string | null;
  rateId: number | null;
  recent: Array<{
    createdAt: string;
    rateId: number;
    reserved: number;
    charged: number;
    chargedCredits?: number;
    reservedCredits?: number;
    model?: string;
    effort?: AssistantEffort | null;
    status: 'SETTLED' | 'RESERVED' | 'RELEASED' | 'PENDING';
  }>;
}
export interface AssistantUsageRecord {
  runId: string;
  conversationId: string;
  status: string;
  outcome: string | null;
  errorCategory: string | null;
  provider: string;
  model: string;
  effort: AssistantEffort | null;
  providerRequestIds: string[];
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  estimated: boolean;
  iterations: number;
  retries: number;
  toolActivity: Array<{
    name: string;
    version: number | null;
    risk: string | null;
    outcome: string;
    durationMs: number;
  }>;
  startedAt: string;
  durationMs: number | null;
}

const document = <R, V>(s: string) => parse(s) as TypedDocumentNode<R, V>;
const action =
  'id tool status previewHash expiresAt outcomeCode result preview { title effect risk notes confirmText layoutPlan fields { label value } email { templateKey draftRevision contentHash } teamChange { employee roleBefore roleAfter added removed unchanged ceilingEffect ceilingAdded ceilingRemoved ceilingAfter assistantAccess } dashboardLayout { columns before { id label column row width height hidden } after { id label column row width height hidden } changes } rentalImage { rentalId rentalName currentImageUrl imageId remove awaiting } websiteChange { websiteId version draftFingerprint summary lines { group label before after note } } }';
const message = `id seq role text createdAt toolName toolOutcome data action { ${action} }`;
/** A turn may wait for the model provider; the backend bounds it well below this. */
const turnTimeoutMs = 150_000;

export function createAssistantApi(options: TransportOptions) {
  const execute = transport('admin', options);
  const run = <R, V>(source: string, variables: V, timeoutMs?: number) =>
    execute({ api: 'admin', document: document<R, V>(source) }, variables, {
      timeoutMs,
    });
  return {
    models: async () =>
      (
        await run<
          { assistantModelCatalog: AssistantModelCatalog },
          Record<string, never>
        >(
          'query AssistantModelCatalog { assistantModelCatalog { defaultModel synthetic models { id apiModel label description efforts defaultEffort enabled rateId pricing multiplier } } }',
          {},
        )
      ).assistantModelCatalog,
    balance: async () =>
      (
        await run<
          { assistantCreditBalance: AssistantCreditBalance },
          Record<string, never>
        >(
          'query AssistantCreditBalance { assistantCreditBalance { config allowance consumed reserved available availableCredits reservedCredits purchased purchasedCredits includedCredits periodStart periodEnd rateId recent { createdAt rateId reserved charged reservedCredits chargedCredits model effort status } } }',
          {},
        )
      ).assistantCreditBalance,
    /** True when the active workspace may use the assistant; false when the backend denies it. */
    availability: async () => {
      try {
        return (
          await run<{ assistantAvailability: boolean }, Record<string, never>>(
            'query AssistantAvailability { assistantAvailability }',
            {},
          )
        ).assistantAvailability;
      } catch (error) {
        if (error instanceof AppError && error.kind === 'forbidden')
          return false;
        throw error;
      }
    },
    tools: async () =>
      (
        await run<
          { assistantTools: AssistantToolInfo[] },
          Record<string, never>
        >(
          'query AssistantTools { assistantTools { name version risk description } }',
          {},
        )
      ).assistantTools,
    conversations: async (cursor?: string | null) =>
      (
        await run<
          {
            assistantConversations: {
              items: AssistantConversationSummary[];
              nextCursor: string | null;
            };
          },
          { cursor: string | null }
        >(
          'query AssistantConversations($cursor: String) { assistantConversations(cursor: $cursor, limit: 30) { items { id title createdAt updatedAt } nextCursor } }',
          { cursor: cursor ?? null },
        )
      ).assistantConversations,
    conversation: async (id: string, beforeSeq?: number) =>
      (
        await run<
          { assistantConversation: AssistantConversation },
          { id: string; beforeSeq: number | null }
        >(
          `query AssistantConversation($id: String!, $beforeSeq: Int) { assistantConversation(id: $id, beforeSeq: $beforeSeq, limit: 50) { id title hasEarlier activeRunId messages { ${message} } } }`,
          { id, beforeSeq: beforeSeq ?? null },
        )
      ).assistantConversation,
    createConversation: async () =>
      (
        await run<
          { createAssistantConversation: AssistantConversationSummary },
          Record<string, never>
        >(
          'mutation CreateAssistantConversation { createAssistantConversation { id title createdAt updatedAt } }',
          {},
        )
      ).createAssistantConversation,
    send: async (input: {
      conversationId?: string | null;
      text: string;
      clientMessageId: string;
      context?: AssistantPageContext | null;
      selection?: AssistantModelSelection;
      /** P10/P11: the caller's own private layout reference image for this turn. */
      referenceId?: string | null;
      /** P09-A: the website open in the editor; the server verifies it on every turn. */
      websiteId?: string | null;
    }) =>
      (
        await run<
          { sendAssistantMessage: AssistantTurn },
          {
            input: {
              conversationId: string | null;
              text: string;
              clientMessageId: string;
              context?: AssistantPageContext;
              model?: string;
              effort?: AssistantEffort;
              referenceId?: string;
              websiteId?: string;
            };
          }
        >(
          `mutation SendAssistantMessage($input: AssistantMessageInput!) { sendAssistantMessage(input: $input) { status code conversationId runId messages { ${message} } } }`,
          {
            input: {
              conversationId: input.conversationId ?? null,
              text: input.text,
              clientMessageId: input.clientMessageId,
              ...(input.context ? { context: input.context } : {}),
              ...(input.referenceId ? { referenceId: input.referenceId } : {}),
              ...(input.websiteId ? { websiteId: input.websiteId } : {}),
              ...(input.selection
                ? {
                    model: input.selection.model,
                    effort: input.selection.effort,
                  }
                : {}),
            },
          },
          turnTimeoutMs,
        )
      ).sendAssistantMessage,
    approve: async (id: string, previewHash: string, confirmation?: string) =>
      (
        await run<
          { approveAssistantAction: AssistantActionDecision },
          { id: string; previewHash: string; confirmation?: string }
        >(
          `mutation ApproveAssistantAction($id: String!, $previewHash: String!, $confirmation: String) { approveAssistantAction(id: $id, previewHash: $previewHash, confirmation: $confirmation) { status action { ${action} } } }`,
          { id, previewHash, confirmation },
          30_000,
        )
      ).approveAssistantAction,
    reject: async (id: string) =>
      (
        await run<
          { rejectAssistantAction: AssistantActionDecision },
          { id: string }
        >(
          `mutation RejectAssistantAction($id: String!) { rejectAssistantAction(id: $id) { status action { ${action} } } }`,
          { id },
        )
      ).rejectAssistantAction,
    cancel: async (runId: string) =>
      (
        await run<{ cancelAssistantRun: boolean }, { runId: string }>(
          'mutation CancelAssistantRun($runId: String!) { cancelAssistantRun(runId: $runId) }',
          { runId },
        )
      ).cancelAssistantRun,
    /** Private, scanned and normalized by the backend; never public market media. */
    uploadLayoutReference: async (file: File) =>
      (await uploadDocumentFile(
        options as { endpoint: string; channelToken: string },
        parse(
          'mutation UploadAssistantLayoutReference($file: Upload!) { uploadAssistantLayoutReference(file: $file) { id width height filename } }',
        ),
        'uploadAssistantLayoutReference',
        file,
        {},
      )) as AssistantLayoutReference,
    layoutReference: async (id: string) =>
      (
        await run<
          {
            assistantLayoutReference: AssistantLayoutReference & {
              dataUrl: string;
            };
          },
          { id: string }
        >(
          'query AssistantLayoutReference($id: String!) { assistantLayoutReference(id: $id) { id width height filename dataUrl } }',
          { id },
        )
      ).assistantLayoutReference,
    /**
     * P13-11b: a private rental picture, scanned and re-encoded by the backend, for a rental picture
     * card's Attach picture button. It stays private until an approved rental change publishes it.
     * Only the multipart body carries the file (and its name); the response has no file name.
     */
    uploadRentalImage: async (file: File) =>
      (await uploadDocumentFile(
        options as { endpoint: string; channelToken: string },
        parse(
          'mutation UploadAssistantRentalImage($file: Upload!) { uploadAssistantRentalImage(file: $file) { id width height expiresAt } }',
        ),
        'uploadAssistantRentalImage',
        file,
        {},
      )) as AssistantRentalImageUpload,
    /** P13-11b: the stored copy for the same user and market; null once expired or foreign. */
    rentalImage: async (id: string) =>
      (
        await run<
          { assistantRentalImage: AssistantRentalImageView | null },
          { id: string }
        >(
          'query AssistantRentalImage($id: String!) { assistantRentalImage(id: $id) { id dataUrl } }',
          { id },
        )
      ).assistantRentalImage,
    /**
     * P13-11b: binds a private rental picture upload to a pending rental picture card, never via
     * the model. The server re-plans the action and returns it with a new preview and preview
     * hash; the previous hash no longer approves. Calling it again swaps the picture.
     */
    attachActionImage: async (actionId: string, imageId: string) =>
      (
        await run<
          { attachAssistantActionImage: AssistantAction | null },
          { actionId: string; imageId: string }
        >(
          `mutation AttachAssistantActionImage($actionId: String!, $imageId: String!) { attachAssistantActionImage(actionId: $actionId, imageId: $imageId) { ${action} } }`,
          { actionId, imageId },
        )
      ).attachAssistantActionImage,
    /** P13-6: the rendered email of a pending email template action; FORBIDDEN once it is decided. */
    actionEmailPreview: async (actionId: string) =>
      (
        await run<
          { assistantActionEmailPreview: AssistantRenderedEmail },
          { actionId: string }
        >(
          'query AssistantActionEmailPreview($actionId: String!) { assistantActionEmailPreview(actionId: $actionId) { subject html text } }',
          { actionId },
        )
      ).assistantActionEmailPreview,
    /**
     * P09-A: the candidate draft of the caller's own website proposal (pending or approved), for
     * the website editor's preview and Accept. Refused when it is no longer current.
     */
    websiteCandidate: async (actionId: string) =>
      (
        await run<
          { assistantActionWebsiteCandidate: AssistantWebsiteCandidate | null },
          { actionId: string }
        >(
          'query AssistantActionWebsiteCandidate($actionId: ID!) { assistantActionWebsiteCandidate(actionId: $actionId) }',
          { actionId },
        )
      ).assistantActionWebsiteCandidate,
    usage: async (conversationId?: string | null) =>
      (
        await run<
          { assistantUsage: AssistantUsageRecord[] },
          { conversationId: string | null }
        >(
          'query AssistantUsage($conversationId: String) { assistantUsage(conversationId: $conversationId, limit: 20) { runId conversationId status outcome errorCategory provider model effort providerRequestIds inputTokens outputTokens cacheReadTokens cacheWriteTokens estimated iterations retries toolActivity { name version risk outcome durationMs } startedAt durationMs } }',
          { conversationId: conversationId ?? null },
        )
      ).assistantUsage,
  };
}
export type AssistantApi = ReturnType<typeof createAssistantApi>;

interface AssistantTestRate {
  id: number;
  provider: string;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  publishedAt: string;
}
interface AssistantCreditAuditRow {
  ordinal: number;
  rateId: number;
  reserved: number;
  charged: number | null;
  requestId: string | null;
  status: string;
  provider: string;
  model: string;
  effort: AssistantEffort | null;
  reservedExact: string | null;
  chargedExact: string | null;
  providerCostUsdBillionths: string | null;
  customerChargeUsdBillionths: string | null;
}

export function createAssistantCreditAdminApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    assistantTestRates: async () =>
      (
        await execute(
          {
            api: 'admin',
            document: document<
              { assistantTestRates: AssistantTestRate[] },
              Record<string, never>
            >(
              'query AssistantTestRates { assistantTestRates { id provider model input output cacheRead cacheWrite publishedAt } }',
            ),
          },
          {},
        )
      ).assistantTestRates,
    assistantCreditAudit: async (runId: string) =>
      (
        await execute(
          {
            api: 'admin',
            document: document<
              { assistantCreditAudit: AssistantCreditAuditRow[] },
              { runId: string }
            >(
              'query AssistantCreditAudit($runId: String!) { assistantCreditAudit(runId: $runId) }',
            ),
          },
          { runId },
        )
      ).assistantCreditAudit,
  };
}
