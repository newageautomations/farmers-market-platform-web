import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  createAssistantApi,
  safeError,
  type AppError,
  type AssistantAutonomy,
  type AssistantMode,
} from '@market/api';
import { Alert, Dialog, Input } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { EffortDropdown } from './EffortSlider';
import { when } from './when';
import type { AssistantConnection } from './useAssistantChat';

/** Ordered lowest first (manual < auto < full). */
const order: readonly AssistantMode[] = ['manual', 'auto', 'full'];
/** Shared with the Team page's per-member limit and Settings, Assistant, Activity. */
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
const rank = (mode: string) =>
  Math.max(0, order.indexOf(mode as AssistantMode));
const lower = (a: string, b: string | null) =>
  b !== null && rank(b) < rank(a) ? b : a;

/** What each mode lets the Assistant do; read after the slider's value by screen readers. */
const consequences: Record<AssistantMode, string> = {
  manual:
    'Every change your Assistant prepares waits for your approval. Reading and answering are not affected.',
  auto: 'Drafts, notes, layouts, read state and internal updates run on their own, up to 10 per message. Anything sent to people outside your business, money, team changes and published changes still ask. After your Assistant reads text from outside your business, only private changes run on their own in that conversation.',
  full: 'Business changes such as prices, stock, dates, settings and cancellations also run on their own, up to 100 actions and 10 high-risk actions a day. Charges and refunds, team and permission changes, and text sent or published to others always ask. Lasts 30 days unless renewed.',
};
/** Full access only: what still asks for this kind of business. */
const fullAccessNotes: Record<string, string> = {
  market:
    'Invoices, booth assignments and other changes to what vendors owe still ask on a market that collects booth payments automatically. After your Assistant reads vendor or customer names in a conversation, business changes in it ask.',
  vendor:
    "Your Assistant's business details list the markets you sell at, so in your conversations business changes always ask: Full access works like Auto-approve for vendors.",
};
const aboveMessage =
  "You can't choose more than your business or your owner allows.";
/** As the server's `sameConfirmation`: the button waits for a match; the server checks again. */
const normalized = (text: string) =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Permission modes in the Assistant composer (owner decision 2026-12-15: moved from Settings,
 * Assistant, Permissions to sit next to Effort). A third consumer of `EffortDropdown`: a
 * "Permissions: …" toggle whose panel holds the `EffortSlider` (Manual approval, Auto-approve,
 * Full access) and, under it, the selected mode's consequences, the member's limits, the Full
 * access expiry with Renew, "Use the business setting" and "Stop automatic actions". Choosing or
 * renewing Full access opens the shared DLG-02 `Dialog`, which asks for the business name as R4
 * cards ask for an object name (`.assistant-confirm`).
 *
 * Returns grid items for `.assistant-model-controls` (a fragment): the dropdown, the unavailable
 * note and the dialog. It renders nothing until `assistantAutonomy` answers, and nothing when the
 * read fails. The backend authorizes every read and change and applies the mode; this control
 * only shows and saves it.
 */
export function PermissionDropdown({
  connection,
}: {
  connection: AssistantConnection;
}) {
  const api = useMemo(
    () =>
      createAssistantApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }),
    [connection.endpoint, connection.channelToken],
  );
  // Keyed by the API, so a workspace change never shows the previous workspace's settings.
  const [loaded, setLoaded] = useState<{
    api: typeof api;
    data: AssistantAutonomy | null;
  }>();
  useEffect(() => {
    let live = true;
    api.autonomy().then(
      (data) => live && setLoaded({ api, data }),
      () => live && setLoaded({ api, data: null }),
    );
    return () => {
      live = false;
    };
  }, [api]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const [aboveCap, setAboveCap] = useState(false);
  // The mode being saved (or confirmed), shown meanwhile so the thumb does not spring back.
  const [pending, setPending] = useState<string>();
  const [confirming, setConfirming] = useState<'choose' | 'renew' | null>(
    null,
  );
  const [typed, setTyped] = useState('');
  const [confirmError, setConfirmError] = useState<AppError>();
  const id = useId();
  const consequenceId = `${id}-consequence`;
  const noteId = `${id}-note`;
  const capId = `${id}-cap`;
  const confirmId = `${id}-confirm`;
  const data = loaded?.api === api ? loaded.data : null;
  if (!data) return null;

  const owner = data.canEdit;
  // A member's choice is capped by the business mode and the owner's limit for them.
  const cap = owner ? null : lower(data.business, data.limit);
  const shown = owner
    ? data.business
    : data.available
      ? data.effective
      : (data.own ?? cap ?? data.business);
  const value = pending ?? shown;
  const levels = assistantModesOffered(data.modes).map((mode) => ({
    value: mode,
    label: assistantModeLabels[mode],
  }));
  const locked = cap !== null && rank(cap) === 0;
  const fullNote =
    value === 'full' ? fullAccessNotes[data.businessType ?? ''] : undefined;
  // Full access the caller chose: the business's for the owner, their own for a member.
  const fullSetting = owner ? data.business : data.own;
  const expiresAt = (owner ? data.businessExpiresAt : data.ownExpiresAt) ?? null;
  const fullOn = fullSetting === 'full' && expiresAt !== null;
  // The server returns the expiry only for a stored Full access; once it ended the setting reads lower.
  const fullEnded = !fullOn && expiresAt !== null;
  const stopShown = data.available && data.effective !== 'manual';
  const businessName = data.businessName ?? '';
  const typedMatches =
    businessName !== '' && normalized(typed) === normalized(businessName);

  const change = async (next: () => Promise<AssistantAutonomy>) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setAboveCap(false);
    try {
      setLoaded({ api, data: await next() });
    } catch (e) {
      setError(safeError(e));
    } finally {
      setPending(undefined);
      setBusy(false);
    }
  };
  const openConfirm = (reason: 'choose' | 'renew') => {
    setTyped('');
    setConfirmError(undefined);
    setError(undefined);
    setConfirming(reason);
  };
  const closeConfirm = () => {
    if (busy) return;
    setConfirming(null);
    setTyped('');
    setConfirmError(undefined);
    setPending(undefined);
  };
  const confirmFull = async () => {
    if (busy || !typedMatches) return;
    setBusy(true);
    setConfirmError(undefined);
    try {
      setLoaded({
        api,
        data: await api.setAutonomy('full', undefined, typed),
      });
      setConfirming(null);
      setTyped('');
      setPending(undefined);
    } catch (e) {
      // ASSISTANT_MODE_CONFIRMATION and other refusals keep the dialog open with the message.
      setConfirmError(safeError(e));
    } finally {
      setBusy(false);
    }
  };
  const choose = (mode: string) => {
    if (busy) return;
    if (cap !== null && rank(mode) > rank(cap)) {
      // Not sent: the slider springs back to the saved value, with the reason.
      setError(undefined);
      setAboveCap(true);
      return;
    }
    setAboveCap(false);
    if (mode === 'full') {
      setPending(mode);
      openConfirm('choose');
      return;
    }
    setPending(mode);
    void change(() => api.setAutonomy(mode as AssistantMode));
  };
  const onConfirmKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // The composer is a form: Enter here must never send the chat message.
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void confirmFull();
  };

  return (
    <>
      <EffortDropdown
        className="assistant-permission-dropdown effort-dropdown--wide"
        prefix="Permissions"
        label="Assistant permissions"
        title="Permissions"
        levels={levels}
        value={value}
        onChange={choose}
        recommended="manual"
        recommendedCaption="Default"
        ends={['Manual', 'Full']}
        help={null}
        showcaseLast={false}
        toggleDisabled={!data.available}
        disabled={busy || locked || !data.available}
        describedBy={[
          consequenceId,
          fullNote ? noteId : '',
          locked || aboveCap ? capId : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="assistant-permission-details">
          <p className="assistant-muted" id={consequenceId}>
            {consequences[value as AssistantMode] ?? ''}
          </p>
          {fullNote && (
            <p className="assistant-muted" id={noteId}>
              {fullNote}
            </p>
          )}
          {!owner && (
            <>
              {data.limit !== null && (
                <p className="assistant-muted">
                  Your owner limits you to {assistantModeLabel(data.limit)}.
                </p>
              )}
              <p className="assistant-muted">
                Business setting: {assistantModeLabel(data.business)}.
              </p>
            </>
          )}
          {(locked || aboveCap) && (
            <p className="assistant-muted" id={capId}>
              {aboveMessage}
            </p>
          )}
          {(fullOn || fullEnded) && expiresAt && (
            <p className="assistant-muted">
              {fullOn
                ? `Full access until ${when(expiresAt)}.`
                : `Full access ended on ${when(expiresAt)}; your Assistant is on ${assistantModeLabel(data.effective)}.`}
            </p>
          )}
          {(fullOn ||
            fullEnded ||
            stopShown ||
            (!owner && data.own !== null)) && (
            <div className="assistant-permission-actions">
              {(fullOn || fullEnded) && (
                <FarmstandButton
                  variant="secondary"
                  size="compact"
                  disabled={busy}
                  onClick={() => openConfirm('renew')}
                >
                  Renew
                </FarmstandButton>
              )}
              {!owner && data.own !== null && (
                <FarmstandButton
                  variant="tertiary"
                  size="compact"
                  disabled={busy}
                  onClick={() => void change(() => api.setAutonomy(null))}
                >
                  Use the business setting
                </FarmstandButton>
              )}
              {stopShown && (
                <FarmstandButton
                  variant="destructive-outline"
                  size="compact"
                  disabled={busy}
                  onClick={() => void change(() => api.stopAutomatic())}
                >
                  Stop automatic actions
                </FarmstandButton>
              )}
            </div>
          )}
          {error && (
            <Alert severity="error" role="alert">
              {error.message}
            </Alert>
          )}
        </div>
      </EffortDropdown>
      {!data.available && (
        <p className="assistant-muted assistant-permission-note">
          Automatic actions are available only in development and test.
        </p>
      )}
      {confirming && (
        // Escape closes only the dialog: the floating dock minimizes on Escape.
        <div
          className="assistant-permission-confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.stopPropagation();
          }}
        >
          <Dialog
            open
            size="standard"
            busy={busy}
            title={
              confirming === 'renew'
                ? 'Renew Full access'
                : 'Turn on Full access'
            }
            onClose={closeConfirm}
            actions={
              <>
                <FarmstandButton
                  variant="secondary"
                  disabled={busy}
                  onClick={closeConfirm}
                >
                  Cancel
                </FarmstandButton>
                <FarmstandButton
                  variant="primary"
                  loading={busy}
                  disabled={!typedMatches}
                  onClick={() => void confirmFull()}
                >
                  Confirm
                </FarmstandButton>
              </>
            }
          >
            <p>{consequences.full}</p>
            {fullAccessNotes[data.businessType ?? ''] && (
              <p>{fullAccessNotes[data.businessType ?? '']}</p>
            )}
            <label className="assistant-confirm" htmlFor={confirmId}>
              <span>
                Type <strong>{businessName}</strong> to confirm
              </span>
              <Input
                id={confirmId}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                onKeyDown={onConfirmKey}
                onChange={(event) => setTyped(event.currentTarget.value)}
              />
            </label>
            {confirmError && (
              <Alert severity="error" role="alert">
                {confirmError.message}
              </Alert>
            )}
          </Dialog>
        </div>
      )}
    </>
  );
}
