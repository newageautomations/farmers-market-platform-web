import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  assistantLayoutReferenceMessages,
  createAssistantApi,
  type AssistantAction,
  type AssistantLayoutPlan,
} from '@market/api';
import {
  Alert,
  Button,
  compileLayoutRecipe,
  type Drawing,
  type LayoutRecipeResult,
} from '@market/ui';
import { ConversationView } from '../../assistant/AssistantChat';
import type { AssistantHost } from '../../assistant/assistant-host';
import { ImageAttach, type AttachedImage } from '../../assistant/image-attach';
import {
  LayoutProposalContext,
  layoutPlan,
  type LayoutProposalHost,
} from '../../assistant/layout-proposal';
import {
  useAssistantChat,
  type ConversationMemory,
} from '../../assistant/useAssistantChat';
import { PanelSection } from './LayoutEditorChrome';

/*
 * "Design with AI" drawer of the layout editor (P10/P11). New composition: no existing editor
 * panel holds a conversation, and the assistant's own surfaces (page, floating panel) cannot
 * preview or apply a plan on this editor's map. It reuses the shared ConversationView (composer,
 * credits, messages, ActionPreview cards), the shared assistant ImageAttach control (Field/Input),
 * PanelSection, Button and Alert. It adds no
 * map rendering: proposals preview on the editor's own MapCanvas and are built by
 * `compileLayoutRecipe` from the existing smart-design tools.
 *
 * Authority stays on the server: it validated each plan against the saved layout and binds the
 * approval to that revision. This panel only applies an approved plan once, as one undoable
 * editor change, and the manager keeps it with the ordinary Save.
 */

/** One open conversation per layout, in memory only (like the floating panel). */
const conversations = new Map<number, string | null>();
/** Actions this page applied, so one approval never becomes two edits. */
const appliedActions = new Set<string>();
/** The last applied proposal per layout: a refined proposal replaces it instead of stacking. */
const lastApplied = new Map<number, { base: Drawing; result: Drawing }>();

const starters = {
  image:
    'I attached a reference image of my market site. Describe what you see once, tell me whether it shows booths or open land, and ask me what you need before proposing a layout.',
  blank:
    'I want to design this layout from a blank site. Before proposing anything, ask me what you need to know: site size, booth count and size, walkways, entrances and amenities.',
  improve:
    'Make this layout look more organized and attractive without changing booth positions, sizes, labels, assignments or pricing. Ask me about style preferences first if you need to.',
} as const;

export interface LayoutAiDesignerProps {
  host: AssistantHost;
  layoutId: number;
  version: { id: number; revision: number };
  /** The editor's current drawing. */
  drawing: Drawing;
  /** The saved drawing the editor opened with. */
  saved: Drawing;
  dirty: boolean;
  editable: boolean;
  area: string;
  defaultBoothTypeId?: number;
  /** Booth element ids with vendor assignments on any market date. */
  protectedIds: string[];
  previewing: string | null;
  onPreview: (
    preview: { actionId: string; drawing: Drawing; highlight: string[] } | null,
  ) => void;
  /** Applies one drawing as a single undoable editor change. */
  onApply: (drawing: Drawing) => void;
}

/** An accepted proposal is applied to the open editor, so the chat does not go on by itself. */
const editorBinding = { continues: false };

export function LayoutAiDesigner(props: LayoutAiDesignerProps) {
  const { host, layoutId } = props;
  const memory = useMemo<ConversationMemory>(
    () => ({
      initial: () => conversations.get(layoutId) ?? null,
      remember: (id) => conversations.set(layoutId, id),
    }),
    [layoutId],
  );
  const chat = useAssistantChat(
    host.connection,
    memory,
    host.preferences,
    editorBinding,
  );
  const api = useMemo(
    () => createAssistantApi(host.connection),
    [host.connection],
  );
  const [reference, setReference] = useState<AttachedImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  // The accept flow awaits the approval, then applies to the editor state current at that moment.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  /** The saved drawing a proposal applies to, or why it cannot apply now. */
  const base = (p: LayoutAiDesignerProps): Drawing | string => {
    if (!p.dirty) return p.drawing;
    const previous = lastApplied.get(layoutId);
    if (
      previous &&
      JSON.stringify(previous.result) === JSON.stringify(p.drawing)
    )
      return previous.base;
    return 'You have unsaved changes. Save or undo them, then ask the assistant for an updated proposal.';
  };
  const compile = (
    plan: AssistantLayoutPlan,
    actionId: string,
    p: LayoutAiDesignerProps,
  ): LayoutRecipeResult | string => {
    if (!p.editable) return 'You can view this layout but not edit it.';
    if (
      plan.versionId !== p.version.id ||
      plan.expectedRevision !== p.version.revision
    )
      return 'This proposal was prepared for an earlier version of this layout. Ask the assistant for an updated proposal.';
    const from = base(p);
    if (typeof from === 'string') return from;
    return compileLayoutRecipe(from, plan, {
      seed: actionId,
      areaId: p.area,
      defaultBoothTypeId: p.defaultBoothTypeId,
      protectedIds: p.protectedIds,
    });
  };
  const describe = (result: LayoutRecipeResult | string) =>
    typeof result === 'string'
      ? result
      : result.ok
        ? null
        : `${result.step === null ? '' : `Step ${result.step + 1}: `}${result.message} Nothing was changed. Ask the assistant for a corrected proposal.`;

  const accept = async (action: AssistantAction) => {
    const plan = layoutPlan(action);
    if (!plan || busy) return;
    setApplyError(null);
    const check = describe(compile(plan, action.id, latest.current));
    if (check) return setApplyError(check);
    setBusy(true);
    try {
      if (action.status === 'pending') {
        // The human approval: single-use, bound to the server-validated preview and revision.
        const status = await chat.decide(action, true);
        if (status !== 'SUCCEEDED' && status !== 'ALREADY_COMPLETED') return;
      }
      if (appliedActions.has(action.id)) return;
      const now = latest.current,
        from = base(now),
        result = compile(plan, action.id, now);
      if (typeof from === 'string' || typeof result === 'string' || !result.ok)
        return setApplyError(describe(result));
      appliedActions.add(action.id);
      lastApplied.set(layoutId, { base: from, result: result.drawing });
      now.onPreview(null);
      now.onApply(result.drawing);
    } finally {
      setBusy(false);
    }
  };

  const proposals: LayoutProposalHost = {
    layoutId,
    blocked: (action) => {
      const plan = layoutPlan(action);
      return plan ? describe(compile(plan, action.id, props)) : null;
    },
    applied: (id) => appliedActions.has(id),
    previewing: props.previewing,
    busy,
    togglePreview: (action) => {
      const plan = layoutPlan(action);
      if (!plan) return;
      if (props.previewing === action.id) return props.onPreview(null);
      const result = compile(plan, action.id, props);
      if (typeof result === 'string' || !result.ok)
        return setApplyError(describe(result));
      props.onPreview({
        actionId: action.id,
        drawing: result.drawing,
        highlight: [...result.added, ...result.changed],
      });
    },
    accept: (action) => void accept(action),
  };

  // A preview never outlives its conversation card.
  useEffect(() => () => latest.current.onPreview(null), []);

  /** The server's filename is the caption, as before the control was shared. */
  const upload = async (file: File) => {
    const uploaded = await api.uploadLayoutReference(file);
    return { id: uploaded.id, name: uploaded.filename };
  };
  const view = (id: string) => api.layoutReference(id);
  const start = (kind: keyof typeof starters) =>
    void chat
      .send({
        text: starters[kind],
        ...(kind === 'image' && reference ? { referenceId: reference.id } : {}),
      })
      .then((accepted) => accepted && kind === 'image' && setReference(null));

  const locked = chat.sending || !!chat.deciding || busy || uploading;
  return (
    <div className="designer-ai">
      <p className="designer-ai-intro">
        Proposals use this editor’s own booths, decorations, paths and styles.
        Nothing changes until you accept one, and nothing is saved until you
        press Save.
      </p>
      <PanelSection title="Start" defaultOpen={!chat.conversation}>
        <ImageAttach
          layout="field"
          label="Reference image (JPG, PNG or WebP; private, up to 10 MB)"
          accept=".jpg,.jpeg,.png,.webp"
          disabled={locked || !props.editable}
          upload={upload}
          view={view}
          value={reference}
          onChange={setReference}
          onUploadingChange={setUploading}
          uploadingText="Uploading and scanning. The image stays private to this workspace."
          messages={assistantLayoutReferenceMessages}
          forbiddenText="Only managers who can edit layouts in this market can upload a reference image."
          failedText="The image could not be uploaded. Nothing was sent to the assistant."
          imageAlt="Uploaded reference"
          caption={(name) => `${name} is attached to your next message.`}
          statusClassName="designer-ai-status"
          previewClassName="designer-ai-reference"
        />
        <div className="designer-ai-starters">
          <Button
            variant="secondary"
            size="compact"
            disabled={locked || !reference}
            onClick={() => start('image')}
          >
            Design from this image
          </Button>
          <Button
            variant="secondary"
            size="compact"
            disabled={locked || !props.editable}
            onClick={() => start('blank')}
          >
            Start from a blank site
          </Button>
          <Button
            variant="secondary"
            size="compact"
            disabled={locked || !props.editable}
            onClick={() => start('improve')}
          >
            Improve this layout
          </Button>
        </div>
      </PanelSection>
      {applyError && <Alert severity="warning">{applyError}</Alert>}
      <div className="designer-ai-chat">
        <LayoutProposalContext.Provider value={proposals}>
          <ConversationView
            chat={chat}
            financeConnection={host.connection}
            allowed={host.allowed}
            rows={2}
            sendOptions={reference ? { referenceId: reference.id } : undefined}
            onSent={(accepted) => accepted && setReference(null)}
            empty={
              <p>
                Upload a site photo or plan, start from a blank site, or ask for
                a tidier version of this layout. The assistant asks what it
                needs first, then proposes changes you can preview, accept or
                reject.
              </p>
            }
          />
        </LayoutProposalContext.Provider>
      </div>
    </div>
  );
}
