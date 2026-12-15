import { useCallback, useId, useMemo, useState } from 'react';
import {
  createAssistantApi,
  safeError,
  type AppError,
  type AssistantAutonomy,
  type AssistantMode,
} from '@market/api';
import { Alert, ErrorState } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { EffortSlider } from '../assistant/EffortSlider';
import { ReadState, useRead } from '../vendor/common';
import { SettingsPanel } from './SettingsPanel';

/** Ordered lowest first (manual < auto < full); S1 offers only the modes the server lists. */
const order: readonly AssistantMode[] = ['manual', 'auto', 'full'];
/** Shared with the Team page's per-member limit. */
export const assistantModeLabels: Record<AssistantMode, string> = {
  manual: 'Manual approval',
  auto: 'Auto-approve',
  full: 'Full access',
};
export const assistantModeLabel = (mode: string) =>
  assistantModeLabels[mode as AssistantMode] ?? mode;
/** The modes this build offers, in order (`AssistantAutonomy.modes`). */
export const assistantModesOffered = (modes: readonly string[]) =>
  order.filter((mode) => modes.includes(mode));
const rank = (mode: string) => Math.max(0, order.indexOf(mode as AssistantMode));
const lower = (a: string, b: string | null) =>
  b !== null && rank(b) < rank(a) ? b : a;

/** Consequence of each mode, read after the slider's value by screen readers. */
const consequences: Record<string, string> = {
  manual:
    'Your Assistant prepares every change as a card. Nothing changes until you approve it.',
  auto: 'Your Assistant makes routine changes on its own: drafts, notes, dashboard layouts and internal updates. It still asks before anything is sent to other people, published, charged or refunded, and after it reads messages or answers written by people outside your business. At most 5 changes run on their own in one message. Every change is listed in Activity below.',
};

const aboveMessage =
  "You can't choose more than your business or your owner allows.";
const refusals: Record<string, string> = {
  ASSISTANT_MODE_ABOVE_BUSINESS: aboveMessage,
  ASSISTANT_MODE_UNAVAILABLE:
    "This setting isn't available here. Reload the page and try again.",
};

/**
 * Permission modes S1: Settings, Assistant, Permissions. The owner chooses the business mode; a
 * member may choose a lower mode for themselves (never above the business mode or the owner's
 * limit for them). Reuses `EffortSlider` (owner decision 10, plan section 5.2) with two stops,
 * Manual approval and Auto-approve; Full access arrives in S2. Composes `SettingsPanel`,
 * `FarmstandButton`, `Alert`, `ErrorState` and the shared read states. A FORBIDDEN read renders
 * nothing: the business panel above already says the assistant is unavailable. The backend
 * authorizes every read and change and applies the mode; this panel only shows it.
 */
export function AssistantPermission({
  connection,
}: {
  connection: { endpoint: string; channelToken: string };
}) {
  const api = useMemo(
    () =>
      createAssistantApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }),
    [connection.endpoint, connection.channelToken],
  );
  const read = useCallback(() => api.autonomy(), [api]);
  const query = useRead('assistant-autonomy', read);
  // The settings returned by the last change replace the read until the next reload.
  const [savedAutonomy, setSavedAutonomy] = useState<AssistantAutonomy>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const [aboveCap, setAboveCap] = useState(false);
  // The mode being saved, shown meanwhile so the thumb does not spring back and forth.
  const [pending, setPending] = useState<string>();
  const id = useId();
  const consequenceId = `${id}-consequence`;
  const capId = `${id}-cap`;
  const unavailableId = `${id}-unavailable`;
  const data = savedAutonomy ?? query.data;

  if (!data && query.error?.kind === 'forbidden') return null;
  if (!data)
    return (
      <ReadState
        skeleton="detail"
        label="Loading assistant permissions"
        {...query}
        retry={query.refresh}
      />
    );

  const owner = data.canEdit;
  // A member's choice is capped by the business mode and the owner's limit for them.
  const cap = owner ? null : lower(data.business, data.limit);
  const saved = owner ? data.business : (data.own ?? cap ?? data.business);
  const value = pending ?? saved;
  const levels = assistantModesOffered(data.modes).map((mode) => ({
    value: mode,
    label: assistantModeLabels[mode],
  }));
  const locked = cap !== null && rank(cap) === 0;
  const stopShown = owner
    ? data.business !== 'manual'
    : data.effective !== 'manual';
  // Only codes the shared transport keeps reach `code`; anything else shows the shared safe error.
  const refusal = refusals[error?.code ?? ''];

  const change = async (next: () => Promise<AssistantAutonomy>) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setAboveCap(false);
    try {
      setSavedAutonomy(await next());
    } catch (e) {
      setError(safeError(e));
    } finally {
      setPending(undefined);
      setBusy(false);
    }
  };
  const choose = (mode: string) => {
    if (busy) return;
    if (cap !== null && rank(mode) > rank(cap)) {
      // Not sent: the slider springs back to the saved value.
      setError(undefined);
      setAboveCap(true);
      return;
    }
    setPending(mode);
    void change(() => api.setAutonomy(mode as AssistantMode));
  };

  return (
    <SettingsPanel
      icon="sliders-horizontal"
      title="Permissions"
      description="Choose whether your Assistant asks before every change or makes routine changes on its own."
    >
      {!owner && (
        <>
          <p className="settings-note">
            Your business allows: {assistantModeLabel(data.business)}
          </p>
          {data.limit !== null && (
            <p className="settings-note">
              The owner set your limit to {assistantModeLabel(data.limit)}.
            </p>
          )}
        </>
      )}
      <EffortSlider
        label="Assistant permission"
        title="Mode"
        levels={levels}
        value={value}
        onChange={choose}
        recommended="manual"
        recommendedCaption="Default"
        ends={['Manual', 'Automatic']}
        help={null}
        showcaseLast={false}
        disabled={busy || !data.available || locked}
        describedBy={[
          consequenceId,
          locked || aboveCap ? capId : '',
          data.available ? '' : unavailableId,
        ]
          .filter(Boolean)
          .join(' ')}
      />
      <p className="settings-note" id={consequenceId}>
        {consequences[value] ?? ''}
      </p>
      {(locked || aboveCap) && (
        <p className="settings-note" id={capId}>
          {locked
            ? "Your business or your owner allows only Manual approval, so you can't choose more."
            : aboveMessage}
        </p>
      )}
      {!data.available && (
        <p className="settings-note" id={unavailableId}>
          Automatic actions are available only in development and test
          environments. Here every change asks for your approval.
        </p>
      )}
      <p className="settings-note">
        Now: {assistantModeLabel(data.effective)}
      </p>
      {(stopShown || (!owner && data.own !== null)) && (
        <div className="ui-actions">
          {!owner && data.own !== null && (
            <FarmstandButton
              variant="tertiary"
              disabled={busy}
              onClick={() => void change(() => api.setAutonomy(null))}
            >
              Use the business setting
            </FarmstandButton>
          )}
          {stopShown && (
            <FarmstandButton
              variant="destructive-outline"
              loading={busy}
              onClick={() => void change(() => api.stopAutomatic())}
            >
              Stop automatic actions
            </FarmstandButton>
          )}
        </div>
      )}
      {refusal ? (
        <Alert severity="error" role="alert">
          {refusal}
        </Alert>
      ) : (
        error && <ErrorState error={error} />
      )}
    </SettingsPanel>
  );
}
