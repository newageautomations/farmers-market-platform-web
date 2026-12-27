import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AppError,
  directEmailKinds,
  directEmailRef,
  directEmailSubjectMax,
  directEmailTextMax,
  safeError,
  type DirectEmail,
  type DirectEmailBlockedReason,
  type DirectEmailDraft,
  type DirectEmailList,
  type DirectEmailRecipientKind,
  type DirectEmailRecipientList,
  type DirectEmailSendResult,
  type DirectEmailState,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  EmptyState,
  Field,
  Input,
  Textarea,
  UtilityIcon,
} from '@market/ui';
import type { StatusTone } from '@market/ui/presentation';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import '@market/ui/farmstand.css';
import '@market/ui/workspace-records.css';
import { DetailSheet, usePhoneRecords, usePhoneSheet } from '../market/mobile';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import { useWizardDialogHeight } from '../WizardProgress';
import { EmailTime, selectableRow } from './EmailActivity';
import { useDirectEmailHost, type DirectEmailHost } from './direct-email-host';
// The composer also opens on record pages outside the Email workspace.
import './email-workspace.css';

/**
 * P13-13 Direct email: a plain-text message from this business to one recipient record.
 * The list follows the Email Activity composition (Farmstand list, row selection, DetailSheet
 * side panel); the composer is a shared Dialog with Field, Input, Textarea, Alert and the
 * Farmstand controls. Its two steps slide into each other (local CSS, `useWizardDialogHeight`
 * eases the dialog size). No new primitive is introduced.
 */
const states: Record<DirectEmailState, [string, StatusTone]> = {
  QUEUED: ['Sending', 'info'],
  SENT: ['Sent', 'success'],
  NOT_DELIVERED: ['Not delivered', 'danger'],
};
/** Delivery state. A message still on its way reads "Sending" and pulses slowly. */
export function DirectEmailStateBadge({ state }: { state: DirectEmailState }) {
  const [label, tone] = states[state] ?? states.QUEUED;
  return (
    <Badge
      tone={tone}
      className={state === 'QUEUED' ? 'direct-email-sending' : ''}
    >
      {label}
    </Badge>
  );
}

const blockedCopy: Record<DirectEmailBlockedReason, string> = {
  SENDER_REQUIRED: 'Set up a verified sender and reply address first.',
  UNSUBSCRIBED_FROM_ALL:
    'This customer unsubscribed from all emails from your business.',
  NO_EMAIL_CREDITS:
    'Your business has no email credits left, so this message cannot be sent.',
  SUPPRESSED:
    'Emails to this address are blocked because an earlier email bounced or was reported.',
  RECIPIENT_UNAVAILABLE:
    'This recipient cannot be emailed from your business. They may no longer be linked to your business, or there is no address for them.',
  EMAIL_UNAVAILABLE:
    'Email sending is not available right now. Try again later.',
};

function Blocked({
  reason,
  host,
}: {
  reason: DirectEmailBlockedReason;
  host: DirectEmailHost;
}) {
  return (
    <Alert severity="warning">
      {blockedCopy[reason]}{' '}
      {reason === 'SENDER_REQUIRED' &&
        (host.settingsHref ? (
          <RouteLink variant="text" to={host.settingsHref}>
            Open Email sender settings
          </RouteLink>
        ) : (
          'Ask a team member who manages email settings to set one up.'
        ))}
      {reason === 'NO_EMAIL_CREDITS' &&
        (host.creditsHref ? (
          <RouteLink variant="text" to={host.creditsHref}>
            Add email credits
          </RouteLink>
        ) : (
          'Ask a team member who manages billing to add credits.'
        ))}
    </Alert>
  );
}

const receivedDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

/** The selected recipient and sender, then the message fields. */
function MessageStage({
  host,
  draft,
  subject,
  text,
  onSubject,
  onText,
  disabled,
}: {
  host: DirectEmailHost;
  draft: DirectEmailDraft;
  subject: string;
  text: string;
  onSubject: (value: string) => void;
  onText: (value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const recipient = draft.recipient;
  return (
    <>
      <dl className="market-application-facts email-modal-facts direct-email-facts">
        <div>
          <dt>To</dt>
          <dd>
            {recipient ? (
              <>
                <strong>{recipient.name}</strong>
                <span className="email-row-secondary">
                  {recipient.kindLabel}
                  {recipient.detail ? `, ${recipient.detail}` : ''}
                </span>
                <span className="email-row-secondary">
                  {recipient.addressLabel}
                </span>
              </>
            ) : (
              'Recipient unavailable'
            )}
          </dd>
        </div>
        <div>
          <dt>From</dt>
          <dd>
            {draft.sender ? (
              <>
                {draft.sender.fromName}
                <span className="email-row-secondary">
                  {draft.sender.fromAddress}
                </span>
              </>
            ) : (
              'No verified sender'
            )}
          </dd>
        </div>
        <div>
          <dt>Reply-To</dt>
          <dd>{draft.sender?.replyTo ?? 'No verified reply address'}</dd>
        </div>
      </dl>
      {recipient?.addressShown && !recipient.addressVerified && (
        <p className="email-list-description">
          This address has not been verified.
        </p>
      )}
      {draft.blockedReason && (
        <Blocked reason={draft.blockedReason} host={host} />
      )}
      {draft.warnings.map((warning) => (
        <Alert key={warning.code} severity="warning">
          {warning.message}
        </Alert>
      ))}
      <Field id={`${id}-subject`} label="Subject">
        <Input
          id={`${id}-subject`}
          value={subject}
          maxLength={directEmailSubjectMax}
          required
          disabled={disabled}
          onChange={(event) => onSubject(event.target.value)}
        />
      </Field>
      <Field id={`${id}-message`} label="Message">
        <Textarea
          id={`${id}-message`}
          rows={10}
          value={text}
          maxLength={directEmailTextMax}
          required
          disabled={disabled}
          aria-describedby={`${id}-count`}
          onChange={(event) => onText(event.target.value)}
        />
      </Field>
      <p id={`${id}-count`} className="email-list-description">
        Plain text only. {text.length.toLocaleString()} of{' '}
        {directEmailTextMax.toLocaleString()} characters.
      </p>
      {draft.original && (
        <p className="market-application-guidance">
          Your reply will include the original message from{' '}
          {draft.original.name}
          {draft.original.receivedAt
            ? `, ${receivedDate.format(new Date(draft.original.receivedAt))}`
            : ''}
          .
        </p>
      )}
      <p className="email-list-description">
        Uses {draft.creditCost} email credit{draft.creditCost === 1 ? '' : 's'}.
      </p>
    </>
  );
}

const recipientPage = 10;
type Recipient = { ref: string; contactSubmissionId?: string };
type RecipientPage = {
  kind: DirectEmailRecipientKind;
  search: string;
  skip: number;
  data: DirectEmailRecipientList;
};

/** What the composer opens on. It is read before the dialog shows, so no loading state appears. */
type Opening = { id: number; error?: AppError } & (
  | { mode: 'write'; recipient: Recipient; draft?: DirectEmailDraft }
  | { mode: 'pick'; page?: RecipientPage }
);
let openings = 0;
async function prepare(
  host: DirectEmailHost,
  preset?: Recipient,
): Promise<Opening> {
  const id = ++openings;
  try {
    if (preset)
      return {
        id,
        mode: 'write',
        recipient: preset,
        draft: await host.api.draft(preset.ref, preset.contactSubmissionId),
      };
    const kind = host.kinds[0];
    return {
      id,
      mode: 'pick',
      page: kind
        ? {
            kind,
            search: '',
            skip: 0,
            data: await host.api.recipients(kind, null, 0, recipientPage),
          }
        : undefined,
    };
  } catch (cause) {
    const error = safeError(cause);
    return preset
      ? { id, mode: 'write', recipient: preset, error }
      : { id, mode: 'pick', error };
  }
}

/**
 * Opens the composer once its first step has loaded. The trigger shows its own busy state
 * (`preparing`) meanwhile, so the dialog never opens on a spinner.
 */
export function useDirectEmailComposer(host: DirectEmailHost | null) {
  const [opening, setOpening] = useState<Opening>();
  const [preparing, setPreparing] = useState(false);
  const busy = useRef(false);
  const open = useCallback(
    async (preset?: Recipient) => {
      if (!host || busy.current) return;
      busy.current = true;
      setPreparing(true);
      const next = await prepare(host, preset);
      busy.current = false;
      setPreparing(false);
      setOpening(next);
    },
    [host],
  );
  const close = useCallback(() => setOpening(undefined), []);
  return { opening, preparing, open, close };
}

/** Recipient kind, then a search list of the records this business may email. */
function RecipientStage({
  host,
  kind,
  page,
  searchDraft,
  paging,
  choosing,
  onKind,
  onSearchDraft,
  onSearch,
  onPage,
  onChoose,
}: {
  host: DirectEmailHost;
  kind: DirectEmailRecipientKind | undefined;
  page: RecipientPage | undefined;
  searchDraft: string;
  paging: boolean;
  choosing: string | undefined;
  onKind: (kind: DirectEmailRecipientKind) => void;
  onSearchDraft: (value: string) => void;
  onSearch: (search: string) => void;
  onPage: (skip: number) => void;
  onChoose: (ref: string, contactSubmissionId?: string) => void;
}) {
  const id = useId();
  if (!kind)
    return (
      <EmptyState title="No one to email">
        <p>Your role cannot see any of the records this business can email.</p>
      </EmptyState>
    );
  const items = page?.data.items ?? [];
  const total = page?.data.totalItems ?? 0;
  const skip = page?.skip ?? 0;
  const choose = (index: number) => {
    const item = items[index];
    if (!item?.available || choosing) return;
    // A message to a website message sender answers that message.
    onChoose(
      item.ref,
      item.kind === 'WEBSITE_MESSAGE'
        ? item.ref.slice(item.ref.indexOf(':') + 1)
        : undefined,
    );
  };
  return (
    <>
      <Field id={`${id}-kind`} label="Who do you want to email?">
        <FarmstandSelect
          id={`${id}-kind`}
          value={kind}
          disabled={!!choosing}
          onChange={(event) =>
            onKind(event.target.value as DirectEmailRecipientKind)
          }
        >
          {host.kinds.map((value) => (
            <option key={value} value={value}>
              {directEmailKinds[value].label}
            </option>
          ))}
        </FarmstandSelect>
      </Field>
      <div className="email-filters">
        <form
          role="search"
          className="email-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(searchDraft.trim());
          }}
        >
          <FarmstandSearch
            aria-label="Search by name"
            placeholder="Search by name"
            maxLength={100}
            value={searchDraft}
            onChange={(event) => {
              onSearchDraft(event.target.value);
              if (!event.target.value && page?.search) onSearch('');
            }}
          />
          <FarmstandButton type="submit" variant="secondary">
            Search
          </FarmstandButton>
        </form>
      </div>
      {/* While another page or kind loads, the current list stays in place. */}
      <div className="direct-email-recipients" aria-busy={paging || undefined}>
        {page && !items.length && (
          <EmptyState title="No matching recipients">
            <p>
              {page.search
                ? 'Try another name.'
                : 'There is no one of this kind for your business to email yet.'}
            </p>
          </EmptyState>
        )}
        {!!items.length && (
          <FarmstandTable
            label="Recipients"
            headings={['Recipient', 'Email', '']}
          >
            {items.map((item, index) => (
              <tr
                key={item.ref}
                className={
                  choosing === item.ref
                    ? 'market-application-selected'
                    : undefined
                }
                {...(item.available ? selectableRow(() => choose(index)) : {})}
              >
                <th scope="row">
                  <span className="market-application-name">{item.name}</span>
                  {item.detail && (
                    <span className="email-row-secondary">{item.detail}</span>
                  )}
                </th>
                <td>
                  {item.available ? item.addressLabel : 'No reachable address'}
                </td>
                <td>
                  <div className="markets-row-actions">
                    <FarmstandButton
                      variant="secondary"
                      loading={choosing === item.ref}
                      disabled={
                        !item.available || (!!choosing && choosing !== item.ref)
                      }
                      aria-label={
                        item.available
                          ? `Choose ${item.name}`
                          : `${item.name} has no reachable address`
                      }
                      onClick={() => choose(index)}
                    >
                      Choose
                      <FarmstandIcon name="chevron-right" />
                    </FarmstandButton>
                  </div>
                </td>
              </tr>
            ))}
          </FarmstandTable>
        )}
        {page && (skip > 0 || total > recipientPage) && (
          <FarmstandPagination
            label="Recipient pages"
            summary={`Showing ${skip + 1} to ${skip + items.length} of ${total.toLocaleString()}`}
            hasPrevious={skip > 0 && !paging}
            hasNext={skip + recipientPage < total && !paging}
            onPrevious={() => onPage(Math.max(0, skip - recipientPage))}
            onNext={() => onPage(skip + recipientPage)}
          />
        )}
      </div>
    </>
  );
}

function ComposerBody({
  host,
  initial,
  dismiss,
  onDone,
  onBusy,
  onSent,
  onRefresh,
}: {
  host: DirectEmailHost;
  initial: Opening;
  dismiss: () => void;
  onDone: () => void;
  onBusy: (busy: boolean) => void;
  onSent?: (result: DirectEmailSendResult) => void;
  onRefresh?: () => void;
}) {
  // One key per composer open, reused on every retry so a message is never queued twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const preset = initial.mode === 'write';
  const [stage, setStage] = useState<'pick' | 'write'>(initial.mode);
  // No step animation on open: the dialog itself animates in.
  const [direction, setDirection] = useState<'forward' | 'back'>();
  const [recipient, setRecipient] = useState<Recipient | undefined>(
    initial.mode === 'write' ? initial.recipient : undefined,
  );
  const [draft, setDraft] = useState<DirectEmailDraft | undefined>(
    initial.mode === 'write' ? initial.draft : undefined,
  );
  const [page, setPage] = useState<RecipientPage | undefined>(
    initial.mode === 'pick' ? initial.page : undefined,
  );
  const [kind, setKind] = useState<DirectEmailRecipientKind | undefined>(
    initial.mode === 'pick' ? (initial.page?.kind ?? host.kinds[0]) : undefined,
  );
  const [searchDraft, setSearchDraft] = useState('');
  const [paging, setPaging] = useState(false);
  const [choosing, setChoosing] = useState<string>();
  const [reloading, setReloading] = useState(false);
  const [subject, setSubject] = useState(
    initial.mode === 'write' ? (initial.draft?.defaultSubject ?? '') : '',
  );
  const [subjectEdited, setSubjectEdited] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<AppError | undefined>(initial.error);
  const root = useRef<HTMLDivElement>(null);
  const pageRequest = useRef(0);
  // Eases the dialog between the two steps' sizes (the approved wizard behaviour).
  const capture = useWizardDialogHeight(root, stage);
  useEffect(() => onBusy(sending), [onBusy, sending]);

  async function loadPage(
    nextKind: DirectEmailRecipientKind,
    search: string,
    skip: number,
  ) {
    const request = ++pageRequest.current;
    setPaging(true);
    setError(undefined);
    try {
      const data = await host.api.recipients(
        nextKind,
        search || null,
        skip,
        recipientPage,
      );
      if (request === pageRequest.current)
        setPage({ kind: nextKind, search, skip, data });
    } catch (cause) {
      if (request === pageRequest.current) setError(safeError(cause));
    } finally {
      if (request === pageRequest.current) setPaging(false);
    }
  }
  async function choose(ref: string, contactSubmissionId?: string) {
    setChoosing(ref);
    setError(undefined);
    try {
      const next = await host.api.draft(ref, contactSubmissionId);
      capture();
      setRecipient({ ref, contactSubmissionId });
      setDraft(next);
      // A reply subject is filled in; a subject the person typed stays.
      if (!subjectEdited) setSubject(next.defaultSubject ?? '');
      setDirection('forward');
      setStage('write');
    } catch (cause) {
      setError(safeError(cause));
    } finally {
      setChoosing(undefined);
    }
  }
  function back() {
    capture();
    setError(undefined);
    setDirection('back');
    setStage('pick');
  }
  async function reloadDraft() {
    if (!recipient) return;
    setReloading(true);
    try {
      const next = await host.api.draft(
        recipient.ref,
        recipient.contactSubmissionId,
      );
      setDraft(next);
      if (!subjectEdited && next.defaultSubject)
        setSubject(next.defaultSubject);
      if (!draft) setError(undefined);
    } catch (cause) {
      setError(safeError(cause));
    } finally {
      setReloading(false);
    }
  }
  const ready =
    !!draft &&
    !draft.blockedReason &&
    !!draft.recipient &&
    !!subject.trim() &&
    !!text.trim() &&
    !reloading;
  async function send() {
    if (!recipient || !draft || !ready || sending) return;
    setSending(true);
    setError(undefined);
    try {
      const result = await host.api.send({
        recipientRef: recipient.ref,
        subject: subject.trim(),
        text,
        contactSubmissionId: recipient.contactSubmissionId ?? null,
        idempotencyKey,
        stamp: draft.stamp,
      });
      setSending(false);
      onSent?.(result);
      // The parent closes the dialog; the busy guard would refuse a dismissal in this tick.
      onDone();
    } catch (cause) {
      const safe = safeError(cause);
      setError(safe);
      setSending(false);
      // An earlier try with this key was queued; the sent list shows it.
      if (safe.code === 'DIRECT_EMAIL_RETRY_CHANGED') onRefresh?.();
      // A changed recipient, sender or blocked state: show the current details, keep the text.
      else if (safe.code?.startsWith('DIRECT_EMAIL_')) void reloadDraft();
    }
  }
  return (
    <div className="email-modal direct-email-composer" ref={root}>
      {error && <Alert severity="error">{error.message}</Alert>}
      <div
        key={stage}
        className="direct-email-stage"
        data-direction={direction}
      >
        {stage === 'pick' ? (
          <RecipientStage
            host={host}
            kind={kind}
            page={page}
            searchDraft={searchDraft}
            paging={paging}
            choosing={choosing}
            onKind={(next) => {
              setKind(next);
              void loadPage(next, page?.search ?? '', 0);
            }}
            onSearchDraft={setSearchDraft}
            onSearch={(search) => kind && void loadPage(kind, search, 0)}
            onPage={(skip) =>
              kind && void loadPage(kind, page?.search ?? '', skip)
            }
            onChoose={(ref, contactSubmissionId) =>
              void choose(ref, contactSubmissionId)
            }
          />
        ) : draft ? (
          <MessageStage
            host={host}
            draft={draft}
            subject={subject}
            text={text}
            disabled={sending}
            onSubject={(value) => {
              setSubjectEdited(true);
              setSubject(value);
            }}
            onText={setText}
          />
        ) : (
          <FarmstandButton
            variant="secondary"
            loading={reloading}
            onClick={() => void reloadDraft()}
          >
            Try again
          </FarmstandButton>
        )}
      </div>
      <div className="ui-actions ui-modal-actions">
        {stage === 'write' && !preset && (
          <FarmstandButton
            variant="secondary"
            disabled={sending}
            onClick={back}
          >
            <FarmstandIcon name="arrow-left" />
            Choose someone else
          </FarmstandButton>
        )}
        <FarmstandButton
          variant="secondary"
          disabled={sending}
          onClick={dismiss}
        >
          Cancel
        </FarmstandButton>
        {stage === 'write' && (
          <FarmstandButton
            loading={sending}
            disabled={!ready}
            onClick={() => void send()}
          >
            <UtilityIcon name="email" />
            Send
          </FarmstandButton>
        )}
      </div>
    </div>
  );
}

/**
 * The Direct email composer in the shared Dialog. Open it with `useDirectEmailComposer`, which
 * reads the first step before the dialog shows.
 */
export function DirectEmailComposer({
  host,
  opening,
  onClose,
  onSent,
  onRefresh,
}: {
  host: DirectEmailHost;
  opening: Opening | undefined;
  onClose: () => void;
  onSent?: (result: DirectEmailSendResult) => void;
  onRefresh?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // The last opening stays rendered while the dialog animates closed.
  const [shown, setShown] = useState(opening);
  if (opening && opening !== shown) setShown(opening);
  const reply =
    shown?.mode === 'write' && !!shown.recipient.contactSubmissionId;
  // A Vendor phone gets the shared bottom sheet instead of a centred dialog.
  const sheet = usePhoneSheet();
  return (
    <Dialog
      open={!!opening}
      busy={busy}
      drawer={sheet}
      dismissOnBackdrop={false}
      className={
        sheet
          ? 'market-detail-sheet direct-email-sheet farmstand-controls'
          : 'farmstand-controls'
      }
      title={reply ? 'Reply by email' : 'New direct email'}
      onClose={onClose}
    >
      {(dismiss) =>
        shown && (
          <ComposerBody
            key={shown.id}
            host={host}
            initial={shown}
            dismiss={dismiss}
            onDone={() => {
              setBusy(false);
              onClose();
            }}
            onBusy={setBusy}
            onSent={onSent}
            onRefresh={onRefresh}
          />
        )
      }
    </Dialog>
  );
}

/**
 * An Email (or Reply) button on a record page that opens the composer for that record.
 * Renders nothing unless the shell's Direct email host allows this recipient kind.
 */
export function DirectEmailButton({
  kind,
  recordId,
  contactSubmissionId,
  label = 'Email',
  variant = 'secondary',
  onSent,
}: {
  kind: DirectEmailRecipientKind;
  recordId: string;
  contactSubmissionId?: string;
  label?: string;
  variant?: 'primary' | 'secondary';
  /** Called after the message is queued, for example to show it in a list. */
  onSent?: (result: DirectEmailSendResult) => void;
}) {
  const host = useDirectEmailHost();
  const allowed = !!host && host.kinds.includes(kind);
  const composer = useDirectEmailComposer(allowed ? host : null);
  if (!allowed) return null;
  return (
    <>
      <FarmstandButton
        variant={variant}
        loading={composer.preparing}
        onClick={() =>
          void composer.open({
            ref: directEmailRef(kind, recordId),
            contactSubmissionId,
          })
        }
      >
        <UtilityIcon name="email" />
        {label}
      </FarmstandButton>
      {/* The dialog must not be a child of the caller's action row: rows that
          lay out every child (for example the Vendor phone page heading) would
          otherwise give the closed dialog a display value and show it, empty
          and impossible to close. This wrapper has no box of its own. */}
      <span style={{ display: 'contents' }}>
        <DirectEmailComposer
          host={host}
          opening={composer.opening}
          onClose={composer.close}
          onSent={onSent}
        />
      </span>
    </>
  );
}

/** Whether the current member may email this record kind (for pages that probe first). */
export function useDirectEmailKind(kind: DirectEmailRecipientKind) {
  const host = useDirectEmailHost();
  return host?.kinds.includes(kind) ? host : null;
}

/**
 * Re-reads every 8 seconds while something is still sending, only while the tab is visible,
 * and once more when the tab becomes visible again. Stops on unmount.
 */
export function useSendingPoll(active: boolean, refresh: () => void) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (timer === undefined && document.visibilityState === 'visible')
        timer = setInterval(() => latest.current(), 8000);
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') {
        latest.current();
        start();
      } else stop();
    };
    start();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [active]);
}

function DirectEmailDetail({ email }: { email: DirectEmail | undefined }) {
  return (
    <FarmstandPanel
      as="section"
      className="markets-next market-application-details email-details"
      aria-label="Direct email details"
    >
      <h2>
        <FarmstandIcon name="inbox" />
        Message
      </h2>
      <div className="markets-next-content">
        {email ? (
          <DirectEmailFacts email={email} />
        ) : (
          <EmptyState title="No message selected">
            <p>Choose a message to read it here.</p>
          </EmptyState>
        )}
      </div>
    </FarmstandPanel>
  );
}

function DirectEmailFacts({ email }: { email: DirectEmail }) {
  return (
    <>
      <div className="email-details-title">
        <h3>{email.subject}</h3>
        <DirectEmailStateBadge state={email.state} />
      </div>
      <dl className="market-application-facts direct-email-facts">
        <div>
          <dt>To</dt>
          <dd>
            {email.recipientName}
            <span className="email-row-secondary">
              {email.recipientKindLabel}
            </span>
          </dd>
        </div>
        <div>
          <dt>Sent by</dt>
          <dd>{email.sentBy}</dd>
        </div>
        <div>
          <dt>Sent</dt>
          <dd>
            <EmailTime value={email.createdAt} />
          </dd>
        </div>
        {email.contactSubmissionId && (
          <div>
            <dt>Reply to</dt>
            <dd>A website message</dd>
          </div>
        )}
      </dl>
      {email.state === 'NOT_DELIVERED' && email.reason && (
        <p className="market-application-guidance">{email.reason}</p>
      )}
      <h3 className="email-details-subheading">Message</h3>
      <p className="direct-email-text">{email.text}</p>
    </>
  );
}

const pageSize = 25;
/** The Direct email view of the Email workspace: sent messages and New message. */
export function DirectEmailView({ host }: { host: DirectEmailHost }) {
  const id = useId();
  const [skip, setSkip] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [detailOpen, setDetailOpen] = useState(false);
  const composer = useDirectEmailComposer(host);
  const load = useCallback(
    () => host.api.list(skip, pageSize),
    [host.api, skip],
  );
  const query = useRead(`direct-emails:${skip}`, load);
  // Background re-reads while a message is sending. They apply only to the list they started
  // from (a page change or refresh wins), and a failed one keeps the rows on screen.
  const [polled, setPolled] = useState<{
    base: DirectEmailList;
    data: DirectEmailList;
  }>();
  const list = polled && polled.base === query.data ? polled.data : query.data;
  const poll = useCallback(() => {
    const base = query.data;
    if (!base) return;
    host.api.list(skip, pageSize).then(
      (data) => setPolled({ base, data }),
      () => undefined,
    );
  }, [host.api, skip, query.data]);
  const records = usePhoneRecords();
  const items = list?.items ?? [];
  const total = list?.totalItems ?? 0;
  useSendingPoll(
    items.some((item) => item.state === 'QUEUED'),
    poll,
  );
  const current = items.find((item) => item.id === selected) ?? items[0];
  const choose = (email: string) => {
    setSelected(email);
    setDetailOpen(true);
  };
  return (
    <div className="markets-columns market-applications-columns">
      <FarmstandPanel
        as="section"
        className="markets-list market-applications-list email-list"
        aria-labelledby={`${id}-title`}
      >
        <div className="email-panel-heading">
          <h2 id={`${id}-title`}>Direct emails</h2>
          <FarmstandButton
            loading={composer.preparing}
            onClick={() => void composer.open()}
          >
            <FarmstandIcon name="plus" />
            New message
          </FarmstandButton>
        </div>
        <p className="email-list-description">
          Plain-text messages from your business to one person at a time.
        </p>
        <ReadState
          loading={query.loading && !query.data}
          error={query.data ? undefined : query.error}
          retry={query.refresh}
          label="Loading direct emails"
        />
        {list && !items.length && (
          <EmptyState title="No direct emails yet">
            <p>Messages you send to one person will appear here.</p>
          </EmptyState>
        )}
        {!!items.length && (
          <FarmstandTable
            label="Direct emails, newest first"
            headings={['Recipient', 'Subject', 'Sent by', 'Delivery', 'Sent']}
            sort={{ heading: 'Sent', direction: 'descending' }}
            recordDetails={records({
              status: 3,
              labels: items.map((item) => item.recipientName),
              onOpen: (index) => {
                const item = items[index];
                if (item) choose(item.id);
              },
            })}
          >
            {items.map((item) => (
              <tr
                key={item.id}
                className={
                  item.id === current?.id
                    ? 'market-application-selected'
                    : undefined
                }
                {...selectableRow(() => choose(item.id))}
              >
                <th scope="row">
                  <div className="markets-identity">
                    <span className="markets-identity-icon">
                      <FarmstandIcon name="user-round" />
                    </span>
                    <span>
                      <span className="market-application-name">
                        {item.recipientName}
                      </span>
                      <span className="email-row-secondary">
                        {item.recipientKindLabel}
                      </span>
                    </span>
                  </div>
                </th>
                <td>{item.subject}</td>
                <td>{item.sentBy}</td>
                <td>
                  <DirectEmailStateBadge state={item.state} />
                  {item.state === 'NOT_DELIVERED' && item.reason && (
                    <span className="email-row-secondary">{item.reason}</span>
                  )}
                </td>
                <td className="market-application-status-cell">
                  <div className="market-application-status-content">
                    <EmailTime value={item.createdAt} />
                    <FarmstandIcon name="chevron-right" />
                  </div>
                </td>
              </tr>
            ))}
          </FarmstandTable>
        )}
        {list && (skip > 0 || total > pageSize) && (
          <FarmstandPagination
            label="Direct email pages"
            summary={`Showing ${skip + 1} to ${skip + items.length} of ${total.toLocaleString()}`}
            hasPrevious={skip > 0}
            hasNext={skip + pageSize < total}
            onPrevious={() => {
              setSelected(undefined);
              setSkip(Math.max(0, skip - pageSize));
            }}
            onNext={() => {
              setSelected(undefined);
              setSkip(skip + pageSize);
            }}
          />
        )}
      </FarmstandPanel>
      <DetailSheet
        title="Message"
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
      >
        <DirectEmailDetail key={current?.id ?? 'none'} email={current} />
      </DetailSheet>
      <DirectEmailComposer
        host={host}
        opening={composer.opening}
        onClose={composer.close}
        onRefresh={query.refresh}
        onSent={(result) => {
          // The new message appears at the top of the list as Sending.
          setSkip(0);
          setSelected(result.email.id);
          query.refresh();
        }}
      />
    </div>
  );
}
