import { useCallback, useId, useMemo, useState } from 'react';
import {
  assistantNoteWireBytes,
  createAssistantApi,
  normalizeAssistantNote,
  safeError,
  type AppError,
  type AssistantBusinessContext,
} from '@market/api';
import { Alert, EmptyState, ErrorState, Field, Textarea } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { when } from '../assistant/when';
import { ReadState, useRead } from '../vendor/common';
import { SettingsSection } from './SettingsSection';
import './providers.css';

/** Starter outline, shown as placeholder text only (plan section 2.2). */
const placeholder = [
  'Voice and tone: warm and plain, short sentences',
  'Our story: who we are, since when, where',
  'Specialties: what we are known for',
  'Always mention: bottle returns, how to find our booth',
  "Never say: don't call our juice organic, we are not certified",
].join('\n');

/** Plain messages for the note refusals; anything else uses the shared safe error. */
const refusals: Record<string, string> = {
  ASSISTANT_NOTE_TOO_LONG: 'This note is too long.',
  ASSISTANT_NOTE_INVALID_CHARACTERS:
    "This note contains characters that can't be saved.",
  ASSISTANT_NOTE_CARD_NUMBER:
    'This note looks like it contains a card number. Remove it and save again.',
};

/**
 * Settings, Assistant: the standing business context the assistant reads with every message.
 * "About your business" is the owner's note (owner edits, members read); "What the assistant
 * knows" lists the facts derived from the member's own records. Composes `SettingsPanel`,
 * `Field`/`Textarea`, `FarmstandButton`, `Alert`, the shared read states and the Settings
 * `provider-facts` rows. The backend authorizes every read and save.
 */
export function AssistantBusinessSettings({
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
  const read = useCallback(() => api.businessContext(), [api]);
  const query = useRead('assistant-business-context', read);
  // The context returned by the last save replaces the read until the next reload.
  const [savedContext, setSavedContext] = useState<AssistantBusinessContext>();
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const [saved, setSaved] = useState(false);
  const id = useId();
  const noteId = `${id}-note`;
  const counterId = `${id}-counter`;
  const helpId = `${id}-help`;
  const data = savedContext ?? query.data;

  const reload = () => {
    setSavedContext(undefined);
    setDraft(undefined);
    setError(undefined);
    setSaved(false);
    query.refresh();
  };

  if (!data && query.error?.kind === 'forbidden')
    return (
      <EmptyState title="Assistant settings unavailable" level={2}>
        <p>The assistant isn't available for your account in this workspace.</p>
      </EmptyState>
    );
  if (!data)
    return (
      <ReadState
        skeleton="detail"
        label="Loading assistant settings"
        {...query}
        retry={query.refresh}
      />
    );

  const text = draft ?? data.note;
  const normalized = normalizeAssistantNote(text);
  const left = data.limit - assistantNoteWireBytes(text);
  const over = left < 0;
  const changed = normalized !== data.note;
  const stale = error?.code === 'ASSISTANT_NOTE_STALE';
  const refusal = error?.code ? refusals[error.code] : undefined;

  const save = async () => {
    if (busy || over || !changed) return;
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      const next = await api.saveBusinessNote(normalized, data.version);
      setSavedContext(next);
      setDraft(undefined);
      setSaved(true);
    } catch (e) {
      setError(safeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="markets-columns settings-columns">
      <SettingsSection
        icon="file-text"
        title="About your business"
        description="The assistant reads this with every message, so its answers and writing sound like your business."
      >
        {data.canEdit ? (
          <>
            <Field
              id={noteId}
              label="Your note"
              error={over ? 'This note is too long.' : undefined}
            >
              <Textarea
                id={noteId}
                name="assistantBusinessNote"
                rows={9}
                value={text}
                placeholder={placeholder}
                disabled={busy}
                aria-invalid={over || undefined}
                aria-describedby={[
                  counterId,
                  helpId,
                  over ? `${noteId}-error` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setSaved(false);
                  if (!stale) setError(undefined);
                }}
              />
              <p className="settings-note" id={counterId}>
                {over
                  ? `About ${(-left).toLocaleString()} characters over.`
                  : `About ${left.toLocaleString()} characters left.`}{' '}
                Plain letters count as one; accents, curly quotes and line
                breaks count as more.
              </p>
            </Field>
            <p className="settings-note" id={helpId}>
              Sent to the AI model with every message. Don&apos;t include
              customer details, passwords, or account or card numbers.
            </p>
            <div className="ui-actions">
              <FarmstandButton
                onClick={() => void save()}
                disabled={!changed || over || stale}
                loading={busy}
              >
                {busy ? 'Saving' : 'Save'}
              </FarmstandButton>
            </div>
          </>
        ) : (
          <>
            {data.note ? (
              <Field id={noteId} label="Your note">
                <Textarea
                  id={noteId}
                  rows={9}
                  value={data.note}
                  readOnly
                  aria-describedby={helpId}
                />
              </Field>
            ) : (
              <p className="settings-note">
                The business owner hasn&apos;t written anything yet.
              </p>
            )}
            <p className="settings-note" id={helpId}>
              Only the business owner can change this.
            </p>
          </>
        )}
        {data.updatedAt && when(data.updatedAt) && (
          <p className="settings-note">Last changed {when(data.updatedAt)}</p>
        )}
        {saved && !busy && (
          <Alert severity="success">
            Saved. The assistant uses this from your next message.
          </Alert>
        )}
        {stale ? (
          <Alert severity="warning" role="alert">
            <p>Someone changed this note. Reload to see the latest version.</p>
            <div className="ui-actions">
              <FarmstandButton variant="secondary" onClick={reload}>
                Reload
              </FarmstandButton>
            </div>
          </Alert>
        ) : refusal ? (
          <Alert severity="error" role="alert">
            {refusal}
          </Alert>
        ) : (
          error && <ErrorState error={error} />
        )}
      </SettingsSection>
      <SettingsSection
        icon="clipboard-list"
        title="What the assistant knows"
        description="Facts the assistant reads from your records with every message. They update on their own."
      >
        {data.facts.length ? (
          <dl className="provider-facts">
            {data.facts.map((fact, index) => (
              <div key={`${index}:${fact.label}`}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="settings-note">
            No facts available for your permissions.
          </p>
        )}
      </SettingsSection>
    </div>
  );
}
