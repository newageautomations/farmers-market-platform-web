import { createContext, useContext } from 'react';
import type { AssistantAction, AssistantLayoutPlan } from '@market/api';
import { Alert } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { RouteLink } from '../vendor/common';

/**
 * P10/P11 layout design proposals. Approving one changes no market data on the server: the
 * layout editor that hosts the conversation applies the approved plan as one undoable edit, and
 * the manager keeps it with the editor's ordinary Save. Outside that editor the card can only be
 * declined or opened in the editor, so no surface can approve a plan it cannot apply.
 *
 * These controls extend ActionPreview for one tool; they reuse its card, Alert and FarmstandButton
 * rather than adding another approval component.
 */
export const layoutProposalTool = 'market.layoutDesign.propose';

export interface LayoutProposalHost {
  layoutId: number;
  /** Why this action cannot be applied to the editor now, or null when it can. */
  blocked(action: AssistantAction): string | null;
  /** True after this page applied the action to the editor. */
  applied(actionId: string): boolean;
  /** The action shown on the map, if any. */
  previewing: string | null;
  togglePreview(action: AssistantAction): void;
  /** Approves a pending proposal (the human decision) and applies it as one editor change. */
  accept(action: AssistantAction): void;
  /** An accept is in progress. */
  busy: boolean;
}
export const LayoutProposalContext = createContext<LayoutProposalHost | null>(
  null,
);

export function layoutPlan(action: AssistantAction) {
  return action.tool === layoutProposalTool
    ? (action.preview?.layoutPlan as AssistantLayoutPlan | null | undefined)
    : null;
}

export function LayoutProposalControls({
  action,
  plan,
  deciding,
  onDecline,
}: {
  action: AssistantAction;
  plan: AssistantLayoutPlan;
  deciding: string | null;
  onDecline: () => void;
}) {
  const host = useContext(LayoutProposalContext);
  const pending = action.status === 'pending' && !!action.previewHash;
  const succeeded = action.status === 'succeeded';
  const editorLink = (
    <RouteLink to={`/market/layouts/${plan.layoutId}/edit`}>
      Open in layout editor
    </RouteLink>
  );
  if (!host || host.layoutId !== plan.layoutId)
    return pending ? (
      <>
        <p className="assistant-muted">
          Layout proposals are previewed and accepted in the layout editor’s
          Design with AI panel.
        </p>
        <div className="assistant-action-buttons">
          {editorLink}
          <FarmstandButton
            variant="secondary"
            disabled={!!deciding}
            onClick={onDecline}
          >
            Decline
          </FarmstandButton>
        </div>
      </>
    ) : null;
  const reason = host.blocked(action);
  const applied = host.applied(action.id);
  const previewing = host.previewing === action.id;
  if (pending)
    return (
      <>
        {reason && <Alert severity="warning">{reason}</Alert>}
        <div className="assistant-action-buttons">
          <FarmstandButton
            variant="tertiary"
            disabled={!!reason || host.busy}
            aria-pressed={previewing}
            onClick={() => host.togglePreview(action)}
          >
            {previewing ? 'Hide preview' : 'Preview on map'}
          </FarmstandButton>
          <FarmstandButton
            variant="secondary"
            disabled={!!deciding || host.busy}
            onClick={onDecline}
          >
            Reject
          </FarmstandButton>
          <FarmstandButton
            variant="primary"
            loading={host.busy && deciding === action.id}
            disabled={!!reason || !!deciding || host.busy}
            onClick={() => host.accept(action)}
          >
            Accept
          </FarmstandButton>
        </div>
      </>
    );
  if (!succeeded) return null;
  if (applied)
    return (
      <p className="assistant-muted">
        Applied to the editor as one change. Undo removes it; press Save to keep
        it.
      </p>
    );
  // Approved but not applied on this page (for example after a reload): the
  // same approved plan may be applied once while the layout is unchanged.
  return reason ? null : (
    <div className="assistant-action-buttons">
      <span className="assistant-muted">Approved, not yet applied here.</span>
      <FarmstandButton
        variant="primary"
        disabled={host.busy}
        onClick={() => host.accept(action)}
      >
        Apply to editor
      </FarmstandButton>
    </div>
  );
}
