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
  /**
   * P09-C: each picture position the proposal asks for, in step order (null when none). Accept and
   * approval are refused until every one is chosen on the card (`attachWebsiteImage`).
   */
  pictures?: AssistantWebsitePicture[] | null;
}
/**
 * P09-C: one requested picture. `field` is the position id, `label` its editor label. `assetId`
 * and `url` are the picture the person chose on the card (server-derived URL), null while it waits.
 * `alt` is the alt text the candidate holds there (null where the editor has no alt text).
 */
export interface AssistantWebsitePicture {
  field: string;
  label: string;
  page: string;
  assetId: string | null;
  url: string | null;
  alt: string | null;
  chosen: boolean;
}
/** P09-C: a picture uploaded in a card's picture dialog, stored in the business's media library. */
export interface AssistantUploadedImage {
  id: string;
  name: string;
  preview: string;
}
/**
 * P09-A: one change line. `group` is contact, pages, text, structure, settings or (P09-C)
 * pictures. `before` is null when the value is added, `after` when it is removed.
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
 * rental. `currentImageUrl` is the stored picture (server-built URL). `imageId` is the picture
 * chosen on the card (P09-C decision 13: a media library asset id or a stock picture id, attached
 * with `attachActionImage`) and `imageUrl` its server-derived URL; `remove` means the picture is
 * removed.
 */
export interface AssistantPreviewRentalImage {
  rentalId: string | null;
  rentalName: string;
  currentImageUrl: string | null;
  imageId: string | null;
  remove: boolean;
  /** A picture is requested and none is attached yet: approval is refused until one is. */
  awaiting: boolean;
  imageUrl?: string | null;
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
/** Card picture refusals (P13-11b rental and P09-C website pictures: the intake codes plus their own). */
export const assistantRentalImageMessages: Record<string, string> = {
  ...assistantLayoutReferenceMessages,
  ASSISTANT_IMAGE_TOO_SMALL:
    'This picture is too small. Use an image at least 200 pixels on each side.',
  ASSISTANT_IMAGE_RATE_LIMIT:
    'This market has reached its picture upload limit. Try again later.',
  ASSISTANT_RENTAL_IMAGE_RATE_LIMIT:
    'This market has reached its picture upload limit. Try again later.',
  ASSISTANT_RENTAL_IMAGE_NOT_FOUND:
    'This picture is not available. Choose it again.',
  ASSISTANT_WEBSITE_IMAGE_NOT_FOUND:
    'This picture is not available for this website. Choose another one.',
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
  /**
   * Permission slider: who approved it, `person` or (S1) `automatic` when it ran on its own
   * under the caller's permission mode. null while pending, and for declined and expired actions.
   */
  approvedBy: string | null;
  /** Permission modes S1: the mode an automatic action ran under (`auto`, S2 also `full`); null otherwise. */
  automaticMode?: string | null;
  /**
   * Permission modes S2: true when this action ran on its own and a native inverse exists, so
   * "Change it back" can run it (`changeBack`).
   */
  canChangeBack?: boolean;
  /** True once "Change it back" undid this action. */
  changedBack?: boolean;
  /** Permission modes S2: when someone reported this automatic action to the owner; null otherwise. */
  reportedAt?: string | null;
}
/**
 * Permission slider S0: one decided Assistant action for Settings, Assistant, Activity
 * (`assistantActivity`). Metadata only. The business owner gets every member's actions; anyone
 * else only their own. `title` is null when the caller can no longer use the tool.
 */
export interface AssistantActivityRecord {
  id: string;
  tool: string;
  title: string | null;
  /** R1 to R4. */
  risk: string | null;
  /** As `AssistantAction.status`. */
  status: string;
  outcomeCode: string | null;
  /** `person`, or (S1) `automatic` when it ran on its own; null when nobody approved it. */
  approvedBy: string | null;
  /** Permission modes S2: the mode an automatic action ran under (`auto` or `full`); null otherwise. */
  automaticMode?: string | null;
  /** Permission modes S2: when the action was reported to the owner; null otherwise. */
  reportedAt?: string | null;
  /** Permission modes S2: as `AssistantAction.canChangeBack`. */
  canChangeBack?: boolean;
  member: string;
  mine: boolean;
  conversationId: string | null;
  createdAt: string;
  decidedAt: string | null;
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
/** Standing business context: one fact the assistant reads from the business's records. */
export interface AssistantBusinessFact {
  label: string;
  value: string;
}
/**
 * Standing business context (Settings, Assistant): the facts the assistant reads with every
 * message, limited to the member's own permissions, and the owner's note. `note` is "" and
 * `version` 0 when it was never saved. Only the business owner may edit (`canEdit`). `limit` is
 * in wire bytes (see `assistantNoteWireBytes`).
 */
export interface AssistantBusinessContext {
  kind: string;
  facts: AssistantBusinessFact[];
  note: string;
  version: number;
  updatedAt: string | null;
  canEdit: boolean;
  limit: number;
}
/** The note as the server stores it: line breaks normalized to `\n`, outer whitespace trimmed. */
export function normalizeAssistantNote(text: string) {
  return text.replace(/\r\n?/g, '\n').trim();
}
/**
 * The note's size as the server counts it: the bytes of the note rendered as a JSON string
 * inside the JSON request body, without its quotes. Same formula as the server's validation.
 */
export function assistantNoteWireBytes(text: string) {
  return (
    new TextEncoder().encode(
      JSON.stringify(JSON.stringify(normalizeAssistantNote(text))),
    ).length - 2
  );
}
/**
 * Permission modes: `manual` (every change asks), `auto` (Auto-approve, S1) and `full` (Full
 * access, S2), ordered manual < auto < full.
 */
export type AssistantMode = 'manual' | 'auto' | 'full';
/** Owner only: one member with a limit or an own setting, keyed by Team member id. */
export interface AssistantAutonomyMember {
  membershipId: string;
  limit: string | null;
  own: string | null;
}
/**
 * Permission modes S1 (Settings, Assistant; Team page). `available` is false outside development
 * and test configurations, where every mode behaves as `manual`. `business` is the owner's
 * setting; `limit` the owner's limit for the caller and `own` the caller's own lower setting (both
 * null when unset, and always null for the owner). `effective` is the lowest of the three.
 * `canEdit`: the caller is the business owner. `modes`: the modes this build lets anyone choose.
 * `members` is filled for the owner only. The backend authorizes every read and change.
 */
export interface AssistantAutonomy {
  available: boolean;
  business: string;
  limit: string | null;
  own: string | null;
  effective: string;
  canEdit: boolean;
  modes: string[];
  members: AssistantAutonomyMember[];
  /**
   * S2: when the business's Full access ends (or ended). A `full` business setting past this date
   * reads as `auto` in `business`, while the date is still returned. Null unless the stored
   * business setting is Full access.
   */
  businessExpiresAt?: string | null;
  /** S2: as `businessExpiresAt`, for the caller's own Full access (members only). */
  ownExpiresAt?: string | null;
  /** S2: what to type to choose or renew Full access (`setAutonomy` `confirmation`). */
  businessName?: string;
  /** S2: `vendor` or `market`. */
  businessType?: string;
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
  'id tool status previewHash expiresAt outcomeCode result approvedBy automaticMode canChangeBack changedBack reportedAt preview { title effect risk notes confirmText layoutPlan fields { label value } email { templateKey draftRevision contentHash } teamChange { employee roleBefore roleAfter added removed unchanged ceilingEffect ceilingAdded ceilingRemoved ceilingAfter assistantAccess } dashboardLayout { columns before { id label column row width height hidden } after { id label column row width height hidden } changes } rentalImage { rentalId rentalName currentImageUrl imageId remove awaiting imageUrl } websiteChange { websiteId version draftFingerprint summary lines { group label before after note } pictures { field label page assetId url alt chosen } } }';
const message = `id seq role text createdAt toolName toolOutcome data action { ${action} }`;
const businessContext =
  'kind facts { label value } note version updatedAt canEdit limit';
const autonomy =
  'available business limit own effective canEdit modes members { membershipId limit own } businessExpiresAt ownExpiresAt businessName businessType';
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
      /**
       * A turn the app starts after the person decided on this action (`text` is empty). Answers
       * NOT_NEEDED when no follow-up is due, for example while other cards still wait.
       */
      continueActionId?: string;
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
              continueActionId?: string;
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
              ...(input.continueActionId
                ? { continueActionId: input.continueActionId }
                : {}),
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
     * P09-C: the Upload tab of a card's picture dialog (a website proposal that asks for pictures,
     * or a rental picture card). The backend scans and re-encodes the picture and stores it in the
     * business's media library; the card then attaches its id. The response has no file name.
     */
    uploadImage: async (actionId: string, file: File) =>
      (await uploadDocumentFile(
        options as { endpoint: string; channelToken: string },
        parse(
          'mutation UploadAssistantImage($input: AssistantImageUploadInput!, $file: Upload!) { uploadAssistantImage(input: $input, file: $file) { id name preview } }',
        ),
        'uploadAssistantImage',
        file,
        { actionId },
      )) as AssistantUploadedImage,
    /**
     * P09-C: binds a picture chosen in a website card's picture dialog to one position the
     * proposal asks for, never via the model. Returns the re-planned action (new preview and
     * preview hash); calling it again swaps the picture.
     */
    attachWebsiteImage: async (
      actionId: string,
      position: string,
      assetId: string,
    ) =>
      (
        await run<
          { attachAssistantWebsiteImage: AssistantAction | null },
          { actionId: string; position: string; assetId: string }
        >(
          `mutation AttachAssistantWebsiteImage($actionId: String!, $position: String!, $assetId: String!) { attachAssistantWebsiteImage(actionId: $actionId, position: $position, assetId: $assetId) { ${action} } }`,
          { actionId, position, assetId },
        )
      ).attachAssistantWebsiteImage,
    /**
     * P13-11b: binds a chosen rental picture (P09-C: a media library asset id or a stock picture
     * id) to a pending rental picture card, never via the model. The server re-plans the action
     * and returns it with a new preview and preview hash; the previous hash no longer approves.
     * Calling it again swaps the picture.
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
    /**
     * Permission slider S0: decided Assistant actions of this workspace, newest first (limit 1 to
     * 100). `before` is the last row's `createdAt` for the next page. FORBIDDEN without Assistant
     * access.
     */
    activity: async (
      options: { limit?: number; before?: string | null } = {},
    ) =>
      (
        await run<
          { assistantActivity: AssistantActivityRecord[] },
          { limit: number; before: string | null }
        >(
          'query AssistantActivity($limit: Int, $before: DateTime) { assistantActivity(limit: $limit, before: $before) { id tool title risk status outcomeCode approvedBy automaticMode reportedAt canChangeBack member mine conversationId createdAt decidedAt } }',
          { limit: options.limit ?? 50, before: options.before ?? null },
        )
      ).assistantActivity,
    /** Standing business context for Settings, Assistant. FORBIDDEN without Assistant access. */
    businessContext: async () =>
      (
        await run<
          { assistantBusinessContext: AssistantBusinessContext },
          Record<string, never>
        >(
          `query AssistantBusinessContext { assistantBusinessContext { ${businessContext} } }`,
          {},
        )
      ).assistantBusinessContext,
    /**
     * Saves the owner's note (business owner only; FORBIDDEN otherwise). `expectedVersion` is the
     * loaded `version`; a newer saved version is refused with ASSISTANT_NOTE_STALE. Returns the
     * whole context after the save.
     */
    saveBusinessNote: async (text: string, expectedVersion: number) =>
      (
        await run<
          { saveAssistantBusinessNote: AssistantBusinessContext },
          { input: { text: string; expectedVersion: number } }
        >(
          `mutation SaveAssistantBusinessNote($input: AssistantBusinessNoteInput!) { saveAssistantBusinessNote(input: $input) { ${businessContext} } }`,
          { input: { text, expectedVersion } },
        )
      ).saveAssistantBusinessNote,
    /** Permission modes S1: the caller's mode settings. FORBIDDEN without Assistant access. */
    autonomy: async () =>
      (
        await run<
          { assistantAutonomy: AssistantAutonomy },
          Record<string, never>
        >(`query AssistantAutonomy { assistantAutonomy { ${autonomy} } }`, {})
      ).assistantAutonomy,
    /**
     * Without `membershipId`: the owner sets the business mode, a member their own lower mode
     * (null clears it). With a Team member id: the owner sets that member's limit (null clears
     * it; `full` needs no confirmation). S2: choosing `full` for the business or for oneself needs
     * `confirmation`, the business name typed (`businessName`); choosing it again while it is on
     * renews it for 30 days. Refusals: ASSISTANT_MODE_UNAVAILABLE, ASSISTANT_MODE_ABOVE_BUSINESS,
     * ASSISTANT_MODE_CONFIRMATION, FORBIDDEN.
     */
    setAutonomy: async (
      mode: AssistantMode | null,
      membershipId?: string,
      confirmation?: string,
    ) =>
      (
        await run<
          { setAssistantAutonomy: AssistantAutonomy },
          {
            mode: string | null;
            membershipId: string | null;
            confirmation: string | null;
          }
        >(
          `mutation SetAssistantAutonomy($mode: String, $membershipId: ID, $confirmation: String) { setAssistantAutonomy(mode: $mode, membershipId: $membershipId, confirmation: $confirmation) { ${autonomy} } }`,
          {
            mode,
            membershipId: membershipId ?? null,
            confirmation: confirmation ?? null,
          },
        )
      ).setAssistantAutonomy,
    /** Owner: the business mode back to `manual`. Member: their own back to `manual`. */
    stopAutomatic: async () =>
      (
        await run<
          { stopAssistantAutomatic: AssistantAutonomy },
          Record<string, never>
        >(
          `mutation StopAssistantAutomatic { stopAssistantAutomatic { ${autonomy} } }`,
          {},
        )
      ).stopAssistantAutomatic,
    /**
     * Permission modes S2, "Change it back": runs the native inverse of an action that ran on
     * its own as an ordinary pending card (with `previewHash`), decided with `approve`/`reject`
     * like any card. Refusals: ASSISTANT_NO_INVERSE, FORBIDDEN.
     */
    changeBack: async (id: string) =>
      (
        await run<
          { changeBackAssistantAction: AssistantAction },
          { id: string }
        >(
          `mutation ChangeBackAssistantAction($id: String!) { changeBackAssistantAction(id: $id) { ${action} } }`,
          { id },
        )
      ).changeBackAssistantAction,
    /**
     * Permission modes S2, "Report a problem": flags an action that ran on its own for the
     * business owner (idempotent). Returns the action with `reportedAt` set. FORBIDDEN otherwise.
     */
    report: async (id: string) =>
      (
        await run<{ reportAssistantAction: AssistantAction }, { id: string }>(
          `mutation ReportAssistantAction($id: String!) { reportAssistantAction(id: $id) { ${action} } }`,
          { id },
        )
      ).reportAssistantAction,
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

/** Hosted staging only: one business in the SuperAdmin sandbox AI plan list. */
export interface AssistantStagingBusiness {
  kind: 'VENDOR' | 'MARKET';
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  /** The business holds another subscription, so the sandbox plan cannot be switched on. */
  blocked: boolean;
  periodEnd: string | null;
}
export interface AssistantStagingAccess {
  available: boolean;
  monthlyCredits: number;
  businesses: AssistantStagingBusiness[];
}
const stagingBusinessFields = 'kind id name slug enabled blocked periodEnd';

export function createAssistantCreditAdminApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    assistantStagingAccess: async (search: string) =>
      (
        await execute(
          {
            api: 'admin',
            document: document<
              { platformAssistantStagingAccess: AssistantStagingAccess },
              { search: string }
            >(
              `query PlatformAssistantStagingAccess($search: String) { platformAssistantStagingAccess(search: $search) { available monthlyCredits businesses { ${stagingBusinessFields} } } }`,
            ),
          },
          { search },
        )
      ).platformAssistantStagingAccess,
    setAssistantStagingAccess: async (
      target: Pick<AssistantStagingBusiness, 'kind' | 'id'>,
      enabled: boolean,
    ) =>
      (
        await execute(
          {
            api: 'admin',
            document: document<
              { platformSetAssistantStagingAccess: AssistantStagingBusiness },
              { kind: string; id: string; enabled: boolean }
            >(
              `mutation PlatformSetAssistantStagingAccess($kind: String!, $id: ID!, $enabled: Boolean!) { platformSetAssistantStagingAccess(kind: $kind, id: $id, enabled: $enabled) { ${stagingBusinessFields} } }`,
            ),
          },
          { kind: target.kind, id: target.id, enabled },
        )
      ).platformSetAssistantStagingAccess,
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
