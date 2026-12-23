import {
  safeError,
  type AssistantAction,
  type AssistantActionDecision,
  type AssistantRenderedEmail,
} from '@market/api';
import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Badge, Input, Spinner } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { SandboxedEmailFrame } from '../email/SandboxedEmailFrame';
import { RouteLink } from '../vendor/common';
import { routeId } from './links';
import { riskLabel } from './risk';
import { when } from './when';
import {
  LayoutProposalControls,
  layoutPlan,
  layoutProposalTool,
} from './layout-proposal';
import {
  TeamChangeFacts,
  teamChangeOf,
  automationsPage,
  automationTool,
  emailTemplatesPage,
  emailTemplateTool,
  teamPage,
  teamTool,
} from './team-change';
import { DashboardChangeFacts, dashboardLayoutOf } from './dashboard-change';
import {
  WebsiteChangeFacts,
  WebsiteProposalControls,
  isWebsiteProposal,
  websiteChangeOf,
} from './website-proposal';
import {
  RentalImageFacts,
  RentalPictureChoose,
  RentalPictureRights,
  attachesPicture,
  rentalImageOf,
} from './rental-image';
import type { CardPictures } from './card-picture';

/**
 * Server-generated preview of one prepared action. New composition: no existing
 * approval-preview component exists in @market/ui or the admin app. Only the two
 * authenticated buttons decide an action; chat text never does.
 */
const states: Record<
  string,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }
> = {
  pending: { label: 'Waiting for approval', tone: 'info' },
  executing: { label: 'Processing', tone: 'info' },
  queued: { label: 'Queued', tone: 'info' },
  // P13-9: an approved provider refund that the payment provider has not finished yet; it settles on its own.
  refund_pending: { label: 'Refund pending', tone: 'info' },
  // An approved saved-card charge the provider has not finished yet; the per-minute sweep settles it.
  collection_pending: { label: 'Payment processing', tone: 'info' },
  uncertain: { label: 'Needs reconciliation', tone: 'warning' },
  expired: { label: 'Expired', tone: 'neutral' },
  succeeded: { label: 'Approved', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  rejected: { label: 'Declined', tone: 'neutral' },
};

/**
 * The card's status label and tone. Shared with Settings, Assistant, Activity (permission slider
 * S0), which has no result and so passes no headline. Permission modes S1: a succeeded action
 * whose `approvedBy` is `automatic` reads "Ran automatically"; S2 adds "(Full access)" when it ran
 * under Full access (`automaticMode`). Every other state is unchanged.
 */
export function actionState(
  status: string,
  outcomeCode: string | null,
  headline?: unknown,
  approvedBy?: string | null,
  automaticMode?: string | null,
) {
  if (status === 'succeeded' && approvedBy === 'automatic')
    return {
      label:
        automaticMode === 'full'
          ? 'Ran automatically (Full access)'
          : 'Ran automatically',
      tone: 'success' as const,
    };
  if (status === 'failed' && outcomeCode === 'REFUND_FAILED')
    return { label: 'Refund failed', tone: 'danger' as const };
  if (status === 'failed' && outcomeCode === 'COLLECTION_FAILED')
    return {
      label:
        typeof headline === 'string' && !headline.startsWith('Payment failed')
          ? 'Not collected'
          : 'Payment failed',
      tone: 'danger' as const,
    };
  return states[status] ?? { label: status, tone: 'neutral' as const };
}

/** `unchecked`: an approval was sent and no result is known yet. */
export type Confirmation = 'unchecked' | 'checked';

/**
 * Permission modes S2: the calls behind "Change it back" and "Report a problem" on a card that ran
 * on its own (the assistant API satisfies it). Pressing Change it back runs the change back. Only one
 * that needs typed confirmation comes back as an ordinary pending card, approved or declined through
 * the same approveAssistantAction and rejectAssistantAction mutations as any card.
 */
export interface AutomaticFollowUp {
  changeBack: (id: string) => Promise<AssistantAction>;
  report: (id: string) => Promise<AssistantAction>;
  approve: (
    id: string,
    previewHash: string,
    confirmation?: string,
  ) => Promise<AssistantActionDecision>;
  reject: (id: string) => Promise<AssistantActionDecision>;
}

/** The decided change-back card when the server could not read the action back. */
const decidedStatus: Record<string, string> = {
  SUCCEEDED: 'succeeded',
  ALREADY_COMPLETED: 'succeeded',
  FAILED: 'failed',
  REJECTED: 'rejected',
  UNCERTAIN: 'uncertain',
};

/**
 * Permission modes S2: "Change it back" and "Report a problem" under a card that ran on its own.
 * Change it back runs the native inverse at once; one that needs typed confirmation is shown under
 * this card as an ordinary `ActionPreview`, decided here. Report flags the action for the owner.
 * Errors use the shared safe messages.
 */
function AutomaticControls({
  action,
  followUp,
  loadEmailPreview,
}: {
  action: AssistantAction;
  followUp: AutomaticFollowUp;
  loadEmailPreview?: EmailPreviewLoader;
}) {
  const [busy, setBusy] = useState<'back' | 'report' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportedAt, setReportedAt] = useState<string | null>(null);
  const [inverse, setInverse] = useState<AssistantAction | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [inverseError, setInverseError] = useState<string | null>(null);
  const reported = !!(reportedAt ?? action.reportedAt);
  // Offered again when the prepared change-back was declined, expired or failed.
  const canRetry =
    !inverse || ['rejected', 'expired', 'failed'].includes(inverse.status);
  const changedBack = !!action.changedBack || inverse?.status === 'succeeded';
  const backShown = !!action.canChangeBack && canRetry && !changedBack;
  const changeBack = async () => {
    if (busy) return;
    setBusy('back');
    setError(null);
    try {
      const next = await followUp.changeBack(action.id);
      setInverse(next);
      if (next.status === 'failed')
        setError(
          'This could not be changed back, so nothing was changed. The record may have moved on since.',
        );
      else if (next.status === 'uncertain')
        setError(
          'Open the record to check whether it changed back before trying again.',
        );
    } catch (e) {
      setError(safeError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const report = async () => {
    if (busy) return;
    setBusy('report');
    setError(null);
    try {
      const next = await followUp.report(action.id);
      setReportedAt(next.reportedAt ?? new Date().toISOString());
    } catch (e) {
      setError(safeError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const decide = async (
    card: AssistantAction,
    approve: boolean,
    confirmation?: string,
  ) => {
    if (deciding || (approve && !card.previewHash)) return;
    setDeciding(card.id);
    setInverseError(null);
    try {
      const decision = approve
        ? await followUp.approve(card.id, card.previewHash!, confirmation)
        : await followUp.reject(card.id);
      setInverse(
        decision.action ?? {
          ...card,
          status: decidedStatus[decision.status] ?? card.status,
          previewHash: null,
        },
      );
    } catch (e) {
      setInverseError(safeError(e).message);
    } finally {
      setDeciding(null);
    }
  };
  return (
    <>
      {changedBack ? (
        <p className="assistant-muted" role="status">
          Changed back.
        </p>
      ) : action.canChangeBack ? null : (
        <p className="assistant-muted">
          There is no automatic way to change this back. Open the record to
          change it by hand.
        </p>
      )}
      {reported && (
        <p className="assistant-muted" role="status">
          Your report has been sent.
        </p>
      )}
      {(backShown || !reported) && (
        <div className="assistant-action-buttons">
          {backShown && (
            <FarmstandButton
              variant="secondary"
              loading={busy === 'back'}
              disabled={!!busy}
              onClick={() => void changeBack()}
            >
              Change it back
            </FarmstandButton>
          )}
          {!reported && (
            <FarmstandButton
              variant="tertiary"
              loading={busy === 'report'}
              disabled={!!busy}
              onClick={() => void report()}
            >
              Report a problem
            </FarmstandButton>
          )}
        </div>
      )}
      {error && (
        <Alert severity="error" role="alert">
          {error}
        </Alert>
      )}
      {inverse?.preview?.confirmText && inverse.status !== 'succeeded' && (
        <div className="assistant-action-follow-up">
          <ActionPreview
            action={inverse}
            deciding={deciding}
            confirmation={undefined}
            onDecide={(card, approve, confirmation) =>
              void decide(card, approve, confirmation)
            }
            // No single-action read exists: the record itself shows whether it changed back.
            onCheck={() =>
              setInverseError(
                'Open the record to check whether it changed back before trying again.',
              )
            }
            loadEmailPreview={loadEmailPreview}
          />
          {inverseError && (
            <Alert severity="error" role="alert">
              {inverseError}
            </Alert>
          )}
        </div>
      )}
    </>
  );
}

function outcome(action: AssistantAction) {
  if (action.status === 'expired')
    return 'This preview can no longer be approved. Ask again to get a fresh one.';
  const draft = action.tool === 'vendor.product.createDraft';
  if (action.status === 'rejected')
    return draft
      ? 'Declined. Nothing was created.'
      : 'Declined. Nothing was changed.';
  // An approved refund that failed for good: the server's plain reason, which says no money was returned.
  if (action.status === 'failed' && action.outcomeCode === 'REFUND_FAILED')
    return typeof action.result?.headline === 'string'
      ? action.result.headline
      : 'The refund failed. No money was returned.';
  // An approved saved-card charge that failed or was not started: the server's plain reason.
  if (action.status === 'failed' && action.outcomeCode === 'COLLECTION_FAILED')
    return typeof action.result?.headline === 'string'
      ? action.result.headline
      : 'The payment failed. Nothing was charged.';
  if (action.status === 'failed')
    return action.outcomeCode === 'VALIDATION_FAILED'
      ? 'Validation rejected these details. Nothing was changed. Ask again with corrected details.'
      : action.outcomeCode === 'STALE'
        ? 'The record changed after this preview, so nothing was changed. Ask again for a fresh preview.'
        : 'Nothing was changed. Ask again to get a new preview.';
  if (action.status === 'pending' && !action.previewHash)
    return 'This preview cannot be approved from this session. Ask again to get a new one.';
  return null;
}

/** The saved record, only when the server confirms an unpublished product. */
function draftProduct(action: AssistantAction) {
  if (
    action.tool !== 'vendor.product.createDraft' ||
    action.status !== 'succeeded' ||
    action.result?.enabled !== false
  )
    return null;
  const id = routeId(action.result.id);
  if (!id) return null;
  const { name, slug } = action.result;
  return {
    id,
    name: typeof name === 'string' ? name : '',
    slug: typeof slug === 'string' ? slug : '',
  };
}

/** Loads the rendered email of a pending email template action (`assistantActionEmailPreview`). */
export type EmailPreviewLoader = (
  actionId: string,
) => Promise<AssistantRenderedEmail>;

/**
 * P13-6: the email an email template action would save or publish, rendered by the server with
 * sample data. It reuses the campaign Review step's `SandboxedEmailFrame` (sandbox="", srcdoc), so
 * the HTML never reaches this document. Mounted per action only while it can still be approved;
 * any refusal shows "Preview unavailable" once, with no retry, and leaves the card working.
 */
function EmailPreview({
  actionId,
  contentHash,
  load,
}: {
  actionId: string;
  contentHash: string;
  load: EmailPreviewLoader;
}) {
  // Callers may pass a new loader on each render; only a different action or revision reloads.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const key = `${actionId}:${contentHash}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    email: AssistantRenderedEmail | null;
  } | null>(null);
  useEffect(() => {
    let live = true;
    loadRef.current(actionId).then(
      (email) => live && setLoaded({ key, email }),
      () => live && setLoaded({ key, email: null }),
    );
    return () => {
      live = false;
    };
  }, [actionId, key]);
  const current = loaded?.key === key ? loaded : null;
  if (!current)
    return (
      <div className="assistant-email-preview">
        <Spinner label="Loading email preview" />
      </div>
    );
  if (!current.email)
    return <p className="assistant-muted">Preview unavailable.</p>;
  return (
    <div className="assistant-email-preview">
      <strong>{current.email.subject}</strong>
      <SandboxedEmailFrame
        className="assistant-email-frame"
        title={`Email preview: ${current.email.subject}`}
        html={current.email.html}
      />
    </div>
  );
}

export function ActionPreview({
  action,
  deciding,
  confirmation,
  onDecide,
  onCheck,
  loadEmailPreview,
  pictures,
  collapsed = false,
  followUp,
}: {
  action: AssistantAction;
  /**
   * Permission modes S2: "Change it back" and "Report a problem" on a card that ran on its own.
   * Without it those controls are not shown.
   */
  followUp?: AutomaticFollowUp;
  /**
   * Experiment 2026-12-13 (saved-card charge only): the decided request card shows just its title
   * and status; the outcome follows as a chat message.
   */
  collapsed?: boolean;
  deciding: string | null;
  confirmation: Confirmation | undefined;
  onDecide: (
    action: AssistantAction,
    approve: boolean,
    confirmation?: string,
  ) => void;
  onCheck: (action: AssistantAction) => void;
  /** P13-6: required to show the rendered email of email template actions. */
  loadEmailPreview?: EmailPreviewLoader;
  /**
   * P13-11b and P09-C: the card's picture dialog (choose, upload, then bind to this action); never
   * via the model.
   */
  pictures?: CardPictures;
}) {
  const preview = action.preview!;
  const state = actionState(
    action.status,
    action.outcomeCode,
    action.result?.headline,
    action.approvedBy,
    action.automaticMode,
  );
  // Permission modes S1: it already ran under the person's setting, so it has no Approve or Decline.
  const automatic =
    action.status === 'succeeded' && action.approvedBy === 'automatic';
  const open = action.status === 'pending';
  const collection = action.tool === 'market.collection.collect';
  const invoice = action.tool.startsWith('market.invoice.') || collection;
  const checking =
    action.status === 'executing' || action.status === 'uncertain';
  const unchecked = open && confirmation === 'unchecked';
  const plan = layoutPlan(action);
  // Layout proposals are approved only by the editor that applies them, never by a generic Approve.
  const layoutProposal = action.tool === layoutProposalTool;
  // P09-A: website proposals likewise, only by the website editor's Write with AI panel.
  const websiteProposal = isWebsiteProposal(action);
  const websiteChange = websiteChangeOf(action);
  const approvable =
    open &&
    !!action.previewHash &&
    !unchecked &&
    !layoutProposal &&
    !websiteProposal;
  const closed = unchecked ? null : outcome(action);
  const product = draftProduct(action);
  const teamChange = teamChangeOf(action);
  const dashboardLayout = dashboardLayoutOf(action);
  const rentalImage = rentalImageOf(action);
  // P13-11b: Approve waits for a requested picture and for an upload or attach in flight.
  const [attaching, setAttaching] = useState(false);
  const [pictureError, setPictureError] = useState<string | null>(null);
  const awaitingPicture = !!rentalImage?.awaiting;
  const teamTo = teamTool(action.tool) ? teamPage() : null;
  const automationsTo = automationTool(action.tool) ? automationsPage() : null;
  const templatesTo = emailTemplateTool(action.tool)
    ? emailTemplatesPage()
    : null;
  // The native page of a team, automation or email template action, in the workspace this chat is shown in.
  const page = teamTo
    ? { to: teamTo, label: 'Open Team' }
    : automationsTo
      ? { to: automationsTo, label: 'Open Automations' }
      : templatesTo
        ? { to: templatesTo, label: 'Open Email templates' }
        : null;
  // Only while this session can still approve it: decided, expired or consumed actions never load.
  const email =
    preview.email && open && !!action.previewHash && !unchecked
      ? preview.email
      : null;
  // R4: the server compares the typed text; this check only keeps Approve disabled until it matches.
  const [typed, setTyped] = useState('');
  const confirmId = useId();
  const confirmText = preview.confirmText ?? null;
  const typedMatches =
    !confirmText ||
    typed.normalize('NFKC').trim().toLowerCase() ===
      confirmText.normalize('NFKC').trim().toLowerCase();
  // Permission slider S0: every card names its risk class next to its status.
  const risk = riskLabel(preview.risk);
  const badge = (
    <span className="assistant-action-badges">
      {risk && <Badge>{risk}</Badge>}
      <Badge tone={unchecked ? 'warning' : state.tone}>
        {unchecked ? 'Result not confirmed' : state.label}
      </Badge>
    </span>
  );
  if (collapsed)
    return (
      <div className="assistant-action" role="group" aria-label={preview.title}>
        <div className="assistant-action-head">
          <h3>{preview.title}</h3>
          {badge}
        </div>
      </div>
    );
  const headline =
    !plan &&
    !websiteChange &&
    (action.status === 'succeeded' ||
      action.status === 'refund_pending' ||
      action.status === 'collection_pending') &&
    typeof action.result?.headline === 'string'
      ? action.result.headline
      : null;
  return (
    <div className="assistant-action" role="group" aria-label={preview.title}>
      <div className="assistant-action-head">
        <h3>{preview.title}</h3>
        {badge}
      </div>
      {automatic && (
        <p className="assistant-muted">
          Your Assistant made this change on its own because your permission
          setting allows it.
        </p>
      )}
      <p className="assistant-muted">{preview.effect}</p>
      {preview.notes && preview.notes.length > 0 && (
        <Alert severity={preview.risk === 'R4' ? 'warning' : 'info'}>
          {preview.notes.join(' ')}
        </Alert>
      )}
      {teamChange ? (
        <TeamChangeFacts change={teamChange} />
      ) : websiteChange ? (
        <WebsiteChangeFacts change={websiteChange} notes={preview.notes} />
      ) : dashboardLayout ? (
        <DashboardChangeFacts layout={dashboardLayout} />
      ) : (
        <dl className="assistant-facts">
          {preview.fields.map((field) => (
            <div key={field.label}>
              <dt>{field.label}</dt>
              <dd>{field.value || '—'}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Alongside the fields list: a rental save can also carry price changes. */}
      {rentalImage && <RentalImageFacts change={rentalImage} />}
      {email && loadEmailPreview && (
        <EmailPreview
          key={action.id}
          actionId={action.id}
          contentHash={email.contentHash}
          load={loadEmailPreview}
        />
      )}
      {(unchecked || checking) && (
        <>
          <Alert severity="warning">
            {action.tool === 'market.invoice.refund'
              ? 'The refund result is not confirmed. Check the invoice history for reconciliation before taking another action.'
              : collection
                ? 'The payment result is being checked. Do not collect again until the invoice updates.'
                : 'The approval was sent, but the result is not confirmed. Check the status before taking another action.'}
          </Alert>
          <div className="assistant-action-buttons">
            {invoice ? (
              <RouteLink to="/market/finances/invoices">
                Open Booth invoices
              </RouteLink>
            ) : action.tool === 'vendor.product.createDraft' ? (
              <RouteLink to="/vendor/products">Open Products</RouteLink>
            ) : page ? (
              <RouteLink to={page.to}>{page.label}</RouteLink>
            ) : null}
            <FarmstandButton
              variant="primary"
              loading={deciding === action.id}
              disabled={!!deciding}
              onClick={() => onCheck(action)}
            >
              Check status
            </FarmstandButton>
          </div>
        </>
      )}
      {action.status === 'refund_pending' && !unchecked && (
        <>
          <Alert severity="info">
            The payment provider has not finished this refund yet. It completes
            on its own; use Check status to see the latest result.
          </Alert>
          <div className="assistant-action-buttons">
            {invoice ? (
              <RouteLink to="/market/finances/invoices">
                Open Booth invoices
              </RouteLink>
            ) : action.tool.startsWith('vendor.order.') ? (
              <RouteLink to="/vendor/orders">Open Orders</RouteLink>
            ) : null}
            <FarmstandButton
              variant="secondary"
              loading={deciding === action.id}
              disabled={!!deciding}
              onClick={() => onCheck(action)}
            >
              Check status
            </FarmstandButton>
          </div>
        </>
      )}
      {action.status === 'collection_pending' && !unchecked && (
        <>
          <Alert severity="info">
            The payment provider has not finished this payment yet. It finishes
            on its own. Do not collect again; use Check status to see the latest
            result.
          </Alert>
          <div className="assistant-action-buttons">
            {invoice ? (
              <RouteLink to="/market/finances/invoices">
                Open Booth invoices
              </RouteLink>
            ) : null}
            <FarmstandButton
              variant="secondary"
              loading={deciding === action.id}
              disabled={!!deciding}
              onClick={() => onCheck(action)}
            >
              Check status
            </FarmstandButton>
          </div>
        </>
      )}
      {approvable && (
        <>
          {confirmation === 'checked' && (
            <Alert severity="warning">
              This request is still waiting for approval. Approving again reuses
              the same request and cannot apply it twice.
            </Alert>
          )}
          {confirmText && (
            <label className="assistant-confirm" htmlFor={confirmId}>
              <span>
                Type <strong>{confirmText}</strong> to approve
              </span>
              <Input
                id={confirmId}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setTyped(event.currentTarget.value)}
              />
            </label>
          )}
          {awaitingPicture && (
            <p className="assistant-muted">Choose a picture to approve.</p>
          )}
          {pictures && attachesPicture(rentalImage) && (
            <RentalPictureRights error={pictureError} />
          )}
          <div className="assistant-action-buttons">
            {action.expiresAt && (
              <span className="assistant-muted">
                Approve before {when(action.expiresAt)}
              </span>
            )}
            {pictures && attachesPicture(rentalImage) && (
              <RentalPictureChoose
                action={action}
                pictures={pictures}
                disabled={!!deciding}
                onBusyChange={setAttaching}
                onError={setPictureError}
              />
            )}
            <FarmstandButton
              variant="secondary"
              disabled={!!deciding}
              onClick={() => onDecide(action, false)}
            >
              Decline
            </FarmstandButton>
            <FarmstandButton
              variant="primary"
              loading={deciding === action.id}
              disabled={
                (!!deciding && deciding !== action.id) ||
                !typedMatches ||
                awaitingPicture ||
                attaching
              }
              onClick={() =>
                onDecide(action, true, confirmText ? typed : undefined)
              }
            >
              Approve
            </FarmstandButton>
          </div>
        </>
      )}
      {plan && !unchecked && !checking && (
        <LayoutProposalControls
          action={action}
          plan={plan}
          deciding={deciding}
          onDecline={() => onDecide(action, false)}
        />
      )}
      {websiteChange && !unchecked && !checking && (
        <WebsiteProposalControls
          action={action}
          change={websiteChange}
          deciding={deciding}
          pictures={pictures}
          onDecline={() => onDecide(action, false)}
        />
      )}
      {websiteProposal &&
        !websiteChange &&
        open &&
        !!action.previewHash &&
        !unchecked && (
          <>
            <Alert severity="warning">
              This website proposal cannot be shown. Decline it and ask the
              assistant for a new proposal.
            </Alert>
            <div className="assistant-action-buttons">
              <FarmstandButton
                variant="secondary"
                disabled={!!deciding}
                onClick={() => onDecide(action, false)}
              >
                Decline
              </FarmstandButton>
            </div>
          </>
        )}
      {layoutProposal &&
        !plan &&
        open &&
        !!action.previewHash &&
        !unchecked && (
          <>
            <Alert severity="warning">
              This layout proposal cannot be shown. Decline it and ask the
              assistant for a new proposal.
            </Alert>
            <div className="assistant-action-buttons">
              <FarmstandButton
                variant="secondary"
                disabled={!!deciding}
                onClick={() => onDecide(action, false)}
              >
                Decline
              </FarmstandButton>
            </div>
          </>
        )}
      {closed && <p className="assistant-muted">{closed}</p>}
      {headline && !product && <p className="assistant-muted">{headline}</p>}
      {action.status === 'succeeded' && invoice && (
        <div className="assistant-link-row">
          <RouteLink to="/market/finances/invoices">
            Open Booth invoices
          </RouteLink>
        </div>
      )}
      {action.status === 'succeeded' && page && (
        <div className="assistant-link-row">
          <RouteLink to={page.to}>{page.label}</RouteLink>
        </div>
      )}
      {product && (
        <>
          <p className="assistant-muted">
            Created as an unpublished draft
            {product.name ? `: “${product.name}”` : ''}
            {product.slug ? ` (URL slug “${product.slug}”)` : ''}.
          </p>
          <div className="assistant-link-row">
            <RouteLink to={`/vendor/products/${product.id}/setup`}>
              Open draft product
            </RouteLink>
          </div>
        </>
      )}
      {automatic && followUp && (
        <AutomaticControls
          action={action}
          followUp={followUp}
          loadEmailPreview={loadEmailPreview}
        />
      )}
    </div>
  );
}
