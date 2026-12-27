import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  createAssistantApi,
  type AssistantAction,
  type AssistantChatMessage,
  type AssistantEffort,
  type AssistantProviderRates,
} from '@market/api';
import { formatMoney } from '@market/config';
import {
  Alert,
  Badge,
  EmptyState,
  ErrorState,
  Field,
  LoadingSkeleton,
  SelectField,
  Textarea,
} from '@market/ui';
import { FarmstandButton, FarmstandLink } from '@market/ui/farmstand';
import {
  BuyCreditsDialog,
  CheckoutReturn,
  purchaseStatus,
} from '../email/EmailCreditPurchases';
import { RouteLink, useRead } from '../vendor/common';
import {
  ActionPreview,
  type AutomaticFollowUp,
  type Confirmation,
  type EmailPreviewLoader,
} from './ActionPreview';
import { AssistantStatus, type AssistantStatusProps } from './AssistantStatus';
import { EffortDropdown } from './EffortSlider';
import { FinanceExport, financeExportScope } from './finance-export';
import { FormattedText } from './formatted-text';
import { PermissionDropdown } from './PermissionDropdown';
import { InvoiceResults, invoiceResults } from './InvoiceResults';
import { ResultTable, resultTable } from './ResultTable';
import { guidanceSources } from './links';
import { effortLabels } from './preferences';
import type { CardPictures } from './card-picture';
import {
  collectionChatOutcome,
  collectionTool,
  collectionWaiting,
  maxChars,
  offeredEfforts,
  withoutMax,
  type AssistantChatState,
  type AssistantConnection,
  type AssistantTurn,
  type SendOptions,
} from './useAssistantChat';
import { when } from './when';

const credits = new Intl.NumberFormat(undefined, { maximumFractionDigits: 9 });
const amount = (millicredits: number, exact?: number) =>
  credits.format(exact ?? millicredits / 1000);
/** The Model select names models without the family prefix ("Claude Opus 5.5" reads "Opus 5.5"). */
const shortModelLabel = (label: string) => label.replace(/^Claude\s+/, '');
const dollars = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
});
function rateLine(rates: AssistantProviderRates) {
  return [
    ['Input', rates.input],
    ['Output', rates.output],
    ['Cache reads', rates.cacheRead],
    ['5-minute cache writes', rates.cacheWrite5m],
    ['1-hour cache writes', rates.cacheWrite1h],
  ]
    .map(([label, rate]) => `${label} ${dollars.format(Number(rate) / 1000)}`)
    .join(' · ');
}
const creditDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const mediumDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
function parsedDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
/** "Today", "Yesterday" or a medium date, for the transcript's day dividers. */
function dayName(date: Date) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return mediumDate.format(date);
}
/** The dashboard this chat is shown in, for its name and composer prompt. */
export function workspaceKind(): 'market' | 'vendor' | null {
  const path = window.location.pathname;
  if (path.startsWith('/market')) return 'market';
  if (path.startsWith('/vendor')) return 'vendor';
  return null;
}
const assistantNames = {
  market: 'Market assistant',
  vendor: 'Vendor assistant',
};
const composerPrompts = {
  market: 'Ask about your market…',
  vendor: 'Ask about your business…',
};
/** Progressive reveal is decoration: off without matchMedia or with reduced motion. */
function motionAllowed() {
  return (
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
/** Within this distance of the end, a growing reply keeps the transcript at the bottom. */
const pinDistance = 80;
/** How long the status pill shows "Done" after a turn finishes. */
const doneMs = 2500;
/** "12s", or "1m 05s" from a minute. */
function elapsedText(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;
const billingRoutes = ['/vendor/billing', '/market/billing'];
const creditActivity = {
  SETTLED: 'Used',
  RESERVED: 'Reserved',
  RELEASED: 'Released',
  PENDING: 'Pending review',
};
import './assistant.css';

/**
 * The conversation list and the conversation itself, used by the assistant page and the floating
 * panel. Model and tool text is rendered as text with light formatting only (never HTML or links); links come
 * only from fixed route tables and server tool projections.
 *
 * New compositions: no existing chat or transcript component exists in @market/ui or the admin
 * app. These reuse FarmstandButton, Field + Textarea (TXT-01), SelectField, Alert, Badge,
 * EmptyState, ErrorState and LoadingSkeleton; only the transcript and composer layout is new
 * (assistant.css): day dividers, bubbles, the avatar, tool snapshot cards and the composer card.
 * Reasoning effort uses EffortDropdown (an "Effort: …" button that opens EffortSlider); permission
 * modes (S2) use a second one beside it, PermissionDropdown ("Permissions: …"). The transcript's last row is an AssistantStatus pill
 * that shows only what the client knows: the send's phase (starting, thinking, finishing,
 * stopping) with its elapsed time, what is held behind a reply being revealed, and a brief
 * "Done" after an accepted turn (motion only). Replies to a send made here are revealed
 * progressively as plain text (RevealedText); history always renders complete.
 * P13-11b: the composer has no attach control; rental picture cards and (P09-C) website
 * proposals carry their own picture button (card-picture.tsx).
 */
export type PageAllowed = (path: string) => boolean;

export function ConversationList({
  chat,
  onPick,
  head = true,
}: {
  chat: AssistantChatState;
  onPick?: () => void;
  /**
   * The "Conversations" heading and its New conversation button. The Assistant page's side panel
   * turns it off: the panel has its own title and New chat button.
   */
  head?: boolean;
}) {
  const { conversations, listError, activeId, sending, nextCursor } = chat;
  const pick = (id: string | null) => {
    chat.select(id);
    onPick?.();
  };
  return (
    <>
      {head && (
        <div className="assistant-history-head">
          <h2>Conversations</h2>
          <FarmstandButton
            variant="secondary"
            size="compact"
            disabled={sending}
            onClick={() => pick(null)}
          >
            New conversation
          </FarmstandButton>
        </div>
      )}
      {conversations === null ? (
        <LoadingSkeleton
          variant="detail"
          rows={4}
          label="Loading conversations"
        />
      ) : (
        <>
          {listError !== null && <ErrorState error={listError} />}
          {conversations.length === 0 && listError === null ? (
            <p className="assistant-muted">No conversations yet.</p>
          ) : (
            <ul className="assistant-history-list">
              {conversations.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="assistant-history-item"
                    aria-current={item.id === activeId ? 'true' : undefined}
                    disabled={sending}
                    onClick={() => pick(item.id)}
                  >
                    <span className="assistant-history-title">
                      {item.title || 'Untitled conversation'}
                    </span>
                    <span className="assistant-muted">
                      {when(item.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {nextCursor && (
            <FarmstandButton
              variant="tertiary"
              size="compact"
              onClick={() => void chat.loadList(nextCursor)}
            >
              Load older conversations
            </FarmstandButton>
          )}
        </>
      )}
    </>
  );
}

export function ConversationView({
  chat,
  allowed,
  empty,
  rows = 3,
  visible = true,
  sendOptions,
  onSent,
  financeConnection,
  layout = 'classic',
}: {
  chat: AssistantChatState;
  /**
   * `focus` is the Assistant page (owner review, December 2026): no AI credit or pricing
   * disclosures, and one composer whose Model, Effort and Permissions controls show only while
   * the composer is in use. The floating dock and the editor drawers keep `classic`.
   */
  layout?: 'classic' | 'focus';
  /**
   * The workspace connection for the finance report's Download CSV control (P13-11a), the
   * Permissions control beside Effort and, on cards that ran on their own, Change it back and
   * Report a problem (permission modes S2). Without it those controls are not shown.
   */
  financeConnection?: AssistantConnection;
  /** Extra data for the next message only, such as a private layout reference image. */
  sendOptions?: SendOptions;
  /** Called after a composer send; `accepted` is false when the turn was blocked. */
  onSent?: (accepted: boolean) => void;
  /** Which guidance links this person may open. Pages are authorized again when opened. */
  allowed: PageAllowed;
  empty: ReactNode;
  rows?: number;
  visible?: boolean;
}) {
  const { conversation, draft, sending, notice, sendError, deciding, balance } =
    chat;
  const billing = billingRoutes.find(allowed);
  const [creditDetails, setCreditDetails] = useState(false);
  const [buy, setBuy] = useState<true | string | null>(null);
  const [purchaseRevision, setPurchaseRevision] = useState(0);
  const returnParams = new URLSearchParams(window.location.search);
  const returnReference = returnParams.get('purchase');
  const returnState = returnParams.get('checkout');
  const checkReturn =
    returnReference && (returnState === 'return' || returnState === 'cancel');
  const offers = useRead(
    'assistant-credit-offers',
    chat.purchaseApi.creditOffers,
    Boolean(billing && balance?.config && (creditDetails || chat.needsCredits)),
  );
  const readPurchases = useCallback(
    () => chat.purchaseApi.creditPurchases(0, 5),
    [chat.purchaseApi],
  );
  const purchases = useRead(
    `assistant-credit-purchases:${purchaseRevision}`,
    readPurchases,
    Boolean(billing && balance?.config && creditDetails),
  );
  const { loadBalance } = chat;
  const refreshPurchase = useCallback(() => {
    void loadBalance();
    setPurchaseRevision((revision) => revision + 1);
  }, [loadBalance]);
  const canBuy = offers.data?.canPurchase && offers.data.packages.length > 0;
  const transcriptRef = useRef<HTMLOListElement>(null);
  const focusLayout = layout === 'focus';
  // Focus layout: the composer is one line at rest and opens while it is in use.
  const formRef = useRef<HTMLFormElement>(null);
  const pressedInside = useRef(false);
  const [engaged, setEngaged] = useState(false);
  /** Closes the composer once focus has left it. An open dialog inside it keeps it open. */
  const settleComposer = useCallback(() => {
    const form = formRef.current;
    if (!form || form.contains(document.activeElement)) return;
    if (form.querySelector('dialog[open]')) return;
    setEngaged(false);
  }, []);
  useEffect(() => {
    if (!focusLayout) return;
    const pressed = (event: PointerEvent) => {
      const form = formRef.current;
      if (!form) return;
      if (event.target instanceof Node && form.contains(event.target)) {
        pressedInside.current = true;
        setEngaged(true);
      } else if (!form.querySelector('dialog[open]')) setEngaged(false);
    };
    // After the press's own blur, so a tap on the composer's padding does not close it.
    const released = () =>
      window.setTimeout(() => {
        pressedInside.current = false;
      }, 0);
    // A tap on the card's own padding goes to the message box.
    const tapped = (event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        event.target.classList.contains('assistant-composer-box')
      )
        formRef.current?.querySelector('textarea')?.focus();
    };
    document.addEventListener('click', tapped);
    document.addEventListener('pointerdown', pressed, true);
    window.addEventListener('pointerup', released);
    window.addEventListener('pointercancel', released);
    return () => {
      document.removeEventListener('click', tapped);
      document.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('pointerup', released);
      window.removeEventListener('pointercancel', released);
    };
  }, [focusLayout]);
  const composerId = useId();
  const effortHelp = useId();
  const { catalog, model, effort, selected, settingsLocked } = chat;
  const workspaceEndpoint = financeConnection?.endpoint;
  const workspaceToken = financeConnection?.channelToken;
  // Permission modes S2: the calls behind the buttons on cards that ran on their own.
  const followUp = useMemo<AutomaticFollowUp | undefined>(
    () =>
      workspaceEndpoint !== undefined && workspaceToken !== undefined
        ? createAssistantApi({
            endpoint: workspaceEndpoint,
            channelToken: workspaceToken,
          })
        : undefined,
    [workspaceEndpoint, workspaceToken],
  );
  const availableModels =
    catalog?.models.filter((entry) => entry.enabled) ?? [];
  const messages = conversation?.messages ?? [];
  const kind = workspaceKind();
  const name = kind ? assistantNames[kind] : 'Assistant';

  // Progressive reveal. Fresh = an assistant reply that arrived from a send made in this view.
  const { revealAfter } = chat;
  const [motion] = useState(motionAllowed);
  const isNew = (message: AssistantChatMessage) =>
    revealAfter !== null &&
    message.role === 'assistant' &&
    message.id !== 'pending' &&
    message.seq > revealAfter;
  const isFresh = (message: AssistantChatMessage) => motion && isNew(message);
  // Messages already present when this view mounts (for example after the dock's History
  // toggle) are complete; replies that finish (or are skipped) are added here.
  const [finished, setFinished] = useState<ReadonlySet<string>>(
    () => new Set(messages.map((message) => message.id)),
  );
  // Replies that were animated keep the same markup afterwards, so the live region does not
  // announce them a second time.
  const animated = useRef(new Set<string>());
  const freshKey = messages
    .filter(isFresh)
    .map((message) => message.id)
    .join(' ');
  const finishReveal = useCallback(() => {
    if (!freshKey) return;
    const ids = freshKey.split(' ');
    setFinished((current) =>
      ids.every((id) => current.has(id))
        ? current
        : new Set([...current, ...ids]),
    );
  }, [freshKey]);
  useEffect(() => {
    if (!visible) finishReveal();
  }, [visible, finishReveal]);

  // Pinned to the bottom unless the person scrolled up to read.
  const nearBottom = useRef(true);
  const onTranscriptScroll = () => {
    const list = transcriptRef.current;
    if (list)
      nearBottom.current =
        list.scrollHeight - list.scrollTop - list.clientHeight < pinDistance;
  };
  const followReply = useCallback(() => {
    const list = transcriptRef.current;
    if (list && nearBottom.current) list.scrollTop = list.scrollHeight;
  }, []);
  useEffect(() => {
    const list = transcriptRef.current;
    if (list && visible) {
      list.scrollTop = list.scrollHeight;
      nearBottom.current = true;
    }
  }, [messages.length, sending, visible]);
  // Messages held behind a reveal appear when it finishes.
  useEffect(() => {
    if (visible) followReply();
  }, [finished, visible, followReply]);

  // Experiment 2026-12-13 (collectionChatOutcome): each saved-card charge's outcome is shown once,
  // as a chat message, by the last message carrying that action (the result, the failure notice,
  // or the request card itself when the server appended nothing, as for needs review).
  const outcomeHosts = new Map<string, string>();
  for (const message of messages)
    if (
      chatOutcome(message.action) &&
      (message.role === 'tool'
        ? message.toolOutcome === 'APPROVAL_REQUIRED' ||
          message.toolOutcome === 'SUCCEEDED'
        : message.role === 'notice')
    )
      outcomeHosts.set(message.action.id, message.id);
  const watch =
    collectionChatOutcome &&
    chat.collectionWatch &&
    chat.collectionWatch.conversationId === conversation?.id
      ? chat.collectionWatch
      : null;
  const watched = watch
    ? (messages.find((message) => message.action?.id === watch.actionId)
        ?.action ?? null)
    : null;
  // Approved here and not finished: the thinking indicator stands in for the outcome message.
  const charging =
    !!watch &&
    (watch.phase === 'approving'
      ? !watched ||
        watched.status === 'pending' ||
        collectionWaiting(watched.status)
      : !!watched && collectionWaiting(watched.status));

  const items: ReactNode[] = [];
  let day: string | null = null;
  let run = false;
  let index = -1;
  let revealingNow = false;
  // Messages that wait behind the reply being revealed.
  let held: AssistantChatMessage[] = [];
  // Tool results followed by another tool result in the same reply show
  // their table folded, so a multi-step answer lists one open table (P13-12 QA H).
  const folded = new Set<string>();
  let later = false;
  for (const current of [...messages].reverse()) {
    if (current.role === 'user') later = false;
    else if (current.role === 'tool') {
      if (later) folded.add(current.id);
      later = true;
    }
  }
  for (const message of messages) {
    index += 1;
    const date = parsedDate(message.createdAt);
    if (date && date.toDateString() !== day) {
      day = date.toDateString();
      run = false;
      items.push(
        <li key={`day:${message.id}`} className="assistant-day">
          <span>{dayName(date)}</span>
        </li>,
      );
    }
    // Experiment: the saved-card charge whose outcome this message shows, if any.
    const outcome =
      message.action && outcomeHosts.get(message.action.id) === message.id
        ? message.action
        : null;
    // The result or failure notice is replaced by the outcome; the request card stays (collapsed).
    const replaced =
      !!outcome &&
      !(message.role === 'tool' && message.toolOutcome === 'APPROVAL_REQUIRED');
    const showOutcome = !!outcome && !(charging && watched?.id === outcome.id);
    const fromAssistant =
      message.role === 'assistant' || message.role === 'tool' || replaced;
    const revealing = visible && isFresh(message) && !finished.has(message.id);
    if (revealing) animated.current.add(message.id);
    if (!replaced)
      items.push(
        <Message
          key={message.id}
          message={message}
          name={name}
          head={fromAssistant && !run}
          fold={folded.has(message.id)}
          reveal={
            revealing
              ? 'active'
              : motion && animated.current.has(message.id)
                ? 'done'
                : undefined
          }
          onRevealed={() =>
            setFinished((current) => new Set([...current, message.id]))
          }
          onGrow={followReply}
          allowed={allowed}
          deciding={deciding}
          confirmations={chat.confirmations}
          onDecide={chat.decide}
          onCheck={chat.check}
          loadEmailPreview={chat.actionEmailPreview}
          pictures={chat.pictures}
          financeConnection={financeConnection}
          followUp={followUp}
        />,
      );
    if (outcome && showOutcome)
      items.push(
        <CollectionOutcome
          key={`outcome:${message.id}`}
          action={outcome}
          at={message.createdAt}
          name={name}
          // After the request card it continues that card's run; in place of a message it may lead one.
          head={replaced && !run}
          deciding={deciding}
          onCheck={chat.check}
        />,
      );
    // A replaced message hidden behind the indicator leaves the run as it was.
    if (!replaced || showOutcome) run = fromAssistant;
    // Later messages (tool cards, approvals) wait until this reply is fully shown.
    if (revealing) {
      revealingNow = true;
      held = messages.slice(index + 1);
      break;
    }
  }

  // Status pill: only what the client truly knows (the backend is request/response).
  const { activity, lastTurn } = chat;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!activity || !visible) return;
    // Catch up at once, for example when a hidden dock reopens mid-send.
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activity, visible]);
  // "Done" is only for a turn that ends while this view is mounted and shown, once.
  const [mountTurn] = useState(() => lastTurn);
  const [expiredTurn, setExpiredTurn] = useState<AssistantTurn | null>(null);
  useEffect(() => {
    if (!visible && lastTurn) setExpiredTurn(lastTurn);
  }, [visible, lastTurn]);
  const doneTurn =
    lastTurn &&
    lastTurn !== mountTurn &&
    lastTurn !== expiredTurn &&
    lastTurn.accepted &&
    !lastTurn.stopped &&
    motion &&
    visible &&
    !activity &&
    !revealingNow &&
    sendError === null &&
    !notice
      ? lastTurn
      : null;
  useEffect(() => {
    if (!doneTurn) return;
    const timer = window.setTimeout(() => setExpiredTurn(doneTurn), doneMs);
    return () => window.clearTimeout(timer);
  }, [doneTurn]);

  let status: AssistantStatusProps | null = null;
  if (revealingNow) {
    if (held.length > 0) {
      const tools = held.filter((message) => message.role === 'tool').length;
      status = tools
        ? {
            state: 'processing',
            tone: 'tool',
            title: `Preparing ${plural(tools, 'result', 'results')}`,
          }
        : { state: 'processing', tone: 'writing', title: 'Writing the reply' };
    }
  } else if (activity && !messages.some(isNew)) {
    // The reply can render while the send is still settling; then it replaces this row.
    const elapsed = Math.max(0, now - activity.since);
    const meta = elapsedText(elapsed);
    if (activity.phase === 'starting')
      status = { state: 'processing', title: 'Starting a conversation', meta };
    else if (activity.phase === 'finishing')
      status = {
        state: 'processing',
        tone: 'writing',
        title: 'Preparing the reply',
        meta,
      };
    else if (activity.phase === 'stopping')
      status = {
        state: 'processing',
        tone: 'stopping',
        title: 'Stopping',
        subtitle: 'Finishing the current step',
        meta,
      };
    else {
      const settings = [
        model?.label,
        selected && `${effortLabels[selected.effort]} effort`,
      ]
        .filter(Boolean)
        .join(' · ');
      status = {
        state: 'processing',
        title:
          elapsed < 8000
            ? sendOptions?.referenceId
              ? 'Looking at your reference image'
              : `${name} is thinking`
            : elapsed < 25000
              ? 'Working through it'
              : 'Still working',
        subtitle:
          elapsed < 25000
            ? settings || undefined
            : 'Higher effort can take longer',
        meta,
      };
    }
  } else if (charging) {
    // Experiment: a saved-card charge approved here, until its outcome is known or the cut-off.
    status = {
      state: 'processing',
      title: 'Processing payment',
      subtitle:
        watch?.phase === 'approving'
          ? 'Charging the saved card'
          : 'Waiting for the payment provider',
    };
  } else if (doneTurn) {
    const steps =
      revealAfter === null
        ? 0
        : messages.filter(
            (message) => message.role === 'tool' && message.seq > revealAfter,
          ).length;
    status = {
      state: 'complete',
      title: 'Done',
      subtitle: [
        elapsedText(doneTurn.ended - doneTurn.since),
        steps > 0 ? plural(steps, 'step', 'steps') : null,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }
  // Keep the pill in view as it appears or changes shape.
  const statusShape = status ? `${status.state}:${status.tone ?? ''}` : '';
  useEffect(() => {
    if (visible) followReply();
  }, [statusShape, visible, followReply]);
  // Canonical order without Max, which the UI never offers.
  const effortLevels = offeredEfforts(model).map((value) => ({
    value,
    label: effortLabels[value],
  }));
  const placeholder = kind ? composerPrompts[kind] : 'Ask the assistant…';

  const sendDraft = () =>
    void chat.send(sendOptions).then((accepted) => {
      onSent?.(!!accepted);
      // The textarea is disabled while sending, so focus has usually left the composer.
      settleComposer();
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    sendDraft();
  };
  const onComposerKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      sendDraft();
    }
  };
  const composerOpen = !focusLayout || engaged || draft.length > 0;
  const modelControls = (
    <div className="assistant-model-controls">
      <SelectField
        label="Model"
        value={model?.id ?? ''}
        disabled={settingsLocked}
        onChange={(event) => chat.chooseModel(event.target.value)}
      >
        {!model && (
          <option value="" disabled>
            Choose a model
          </option>
        )}
        {availableModels.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {shortModelLabel(entry.label)}
          </option>
        ))}
      </SelectField>
      <EffortDropdown
        prefix="Effort"
        label="Reasoning effort"
        levels={effortLevels}
        value={selected?.effort}
        recommended={withoutMax(model, model?.defaultEffort)}
        showcaseLast
        disabled={settingsLocked || !model}
        describedBy={effortHelp}
        onChange={(value) => chat.chooseEffort(value as AssistantEffort)}
      />
      {financeConnection && (
        <PermissionDropdown
          key={`${financeConnection.endpoint}:${financeConnection.channelToken}`}
          connection={financeConnection}
        />
      )}
    </div>
  );
  const modelsUnavailable = (chat.catalogError ||
    (catalog && availableModels.length === 0)) && (
    <Alert severity="warning">
      Model settings are unavailable.
      <FarmstandButton
        variant="tertiary"
        size="compact"
        onClick={() => void chat.loadModels()}
      >
        Retry
      </FarmstandButton>
    </Alert>
  );
  const stopButton = sending && (
    <FarmstandButton
      variant="secondary"
      size="compact"
      onClick={() => {
        finishReveal();
        void chat.cancel();
      }}
    >
      Stop
    </FarmstandButton>
  );
  const sendDisabled = !draft.trim() || !effort || !selected || settingsLocked;

  return (
    <>
      {checkReturn && visible && billing && (
        <CheckoutReturn
          key={returnReference}
          api={chat.purchaseApi}
          reference={returnReference}
          cancelled={returnState === 'cancel'}
          onChange={refreshPurchase}
        />
      )}
      {buy && (
        <BuyCreditsDialog
          ai
          api={chat.purchaseApi}
          reference={typeof buy === 'string' ? buy : undefined}
          onClose={() => setBuy(null)}
          onPurchase={refreshPurchase}
        />
      )}
      {focusLayout ? null : balance?.config ? (
        <details
          className="assistant-records assistant-credits"
          onToggle={(event) => setCreditDetails(event.currentTarget.open)}
        >
          <summary>
            {amount(balance.available, balance.availableCredits)} test AI
            credits available
          </summary>
          <ul>
            <li>
              Included credits available{' '}
              {amount(
                balance.available - balance.purchased,
                balance.includedCredits,
              )}{' '}
              of {amount(balance.allowance)}
            </li>
            <li>
              Purchased credits available{' '}
              {amount(balance.purchased, balance.purchasedCredits)}
            </li>
            {balance.reserved > 0 && (
              <li>
                Currently reserved{' '}
                {amount(balance.reserved, balance.reservedCredits)}
              </li>
            )}
            {balance.periodStart && balance.periodEnd && (
              <li>
                Current period began{' '}
                {creditDate.format(new Date(balance.periodStart))}. Renews{' '}
                {creditDate.format(new Date(balance.periodEnd))}.
              </li>
            )}
          </ul>
          {creditDetails && canBuy && (
            <FarmstandButton variant="secondary" onClick={() => setBuy(true)}>
              Buy AI credits
            </FarmstandButton>
          )}
          {offers.data?.canManage && offers.data.packages.length > 0 && (
            <ul aria-label="TEST AI credit packs">
              {offers.data.packages.map((pack) => (
                <li key={pack.id}>
                  {pack.name} · {pack.quantity}{' '}
                  {pack.quantity === 1 ? 'credit' : 'credits'} ·{' '}
                  {formatMoney(pack.amount, pack.currency)}
                </li>
              ))}
            </ul>
          )}
          {purchases.data?.items.length ? (
            <ul aria-label="Recent AI credit purchases">
              {purchases.data.items.map((purchase) => (
                <li key={purchase.reference}>
                  {when(purchase.createdAt)} · {purchase.packageName} ·{' '}
                  {purchaseStatus(purchase)}
                  {purchase.receiptUrl && (
                    <>
                      {' '}
                      <FarmstandLink
                        href={purchase.receiptUrl}
                        appearance="text"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View receipt
                      </FarmstandLink>
                    </>
                  )}
                  {offers.data?.canPurchase &&
                    purchase.paymentStatus === 'PENDING' &&
                    purchase.reconciliation === 'CLEAR' && (
                      <>
                        {' '}
                        <FarmstandButton
                          variant="tertiary"
                          onClick={() => setBuy(purchase.reference)}
                        >
                          Resume checkout
                        </FarmstandButton>
                      </>
                    )}
                </li>
              ))}
            </ul>
          ) : null}
          {(offers.error || purchases.error) && (
            <Alert severity="warning">
              AI credit purchase information is temporarily unavailable.
            </Alert>
          )}
          {balance.recent.length > 0 && (
            <ul aria-label="Recent AI credit activity">
              {balance.recent.map((entry, index) => (
                <li key={index}>
                  {when(entry.createdAt)} · {creditActivity[entry.status]}{' '}
                  {amount(
                    entry.status === 'SETTLED' ? entry.charged : entry.reserved,
                    entry.status === 'SETTLED'
                      ? entry.chargedCredits
                      : entry.reservedCredits,
                  )}{' '}
                  credits
                  {entry.effort &&
                    ` · ${catalog?.models.find((item) => item.apiModel === entry.model)?.label ?? entry.model} · ${effortLabels[entry.effort]}`}
                </li>
              ))}
            </ul>
          )}
          {billing && (
            <RouteLink to={billing} variant="text">
              Manage subscription
            </RouteLink>
          )}
        </details>
      ) : (
        (balance || chat.balanceError) && (
          <p className="assistant-muted">
            AI credit balance unavailable.
            {billing && (
              <>
                {' '}
                <RouteLink to={billing} variant="text">
                  Manage subscription
                </RouteLink>
              </>
            )}
          </p>
        )
      )}
      {chat.conversationError !== null && (
        <Alert severity="warning">
          That conversation is not available in this workspace. Start a new one.
        </Alert>
      )}
      {chat.loadingConversation && !conversation ? (
        <LoadingSkeleton
          variant="detail"
          rows={5}
          label="Loading conversation"
        />
      ) : messages.length === 0 && !status ? (
        focusLayout ? (
          <div className="assistant-welcome">{empty}</div>
        ) : (
          <EmptyState title="Start a conversation" level={3}>
            {empty}
          </EmptyState>
        )
      ) : (
        <ol
          className="assistant-transcript"
          ref={transcriptRef}
          aria-live="polite"
          onScroll={onTranscriptScroll}
        >
          {conversation?.hasEarlier && (
            <li className="assistant-muted assistant-earlier">
              Earlier messages are not shown.
            </li>
          )}
          {items}
          {status && (
            <li className="assistant-message assistant-message-status">
              <AssistantStatus {...status} />
            </li>
          )}
        </ol>
      )}
      {notice && <Alert severity="warning">{notice}</Alert>}
      {balance?.config && chat.needsCredits && canBuy && !creditDetails && (
        <FarmstandButton variant="secondary" onClick={() => setBuy(true)}>
          Buy AI credits
        </FarmstandButton>
      )}
      {sendError !== null && <ErrorState error={sendError} />}
      {focusLayout ? (
        <form
          ref={formRef}
          className={`assistant-composer assistant-composer--focus${composerOpen ? ' is-open' : ''}`}
          onSubmit={submit}
          onFocus={() => setEngaged(true)}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (pressedInside.current) return;
            if (next instanceof Node && event.currentTarget.contains(next))
              return;
            window.setTimeout(settleComposer, 0);
          }}
        >
          <div className="assistant-composer-box">
            <Field id={composerId} label="Message">
              <Textarea
                id={composerId}
                name="message"
                rows={composerOpen ? rows : 1}
                maxLength={maxChars}
                value={draft}
                disabled={sending}
                onChange={(event) => chat.setDraft(event.target.value)}
                onKeyDown={onComposerKey}
                placeholder={placeholder}
              />
            </Field>
            {/* Kept mounted while closed (hidden by CSS), so the controls keep their state. */}
            {availableModels.length > 0 && (
              <div className="assistant-settings assistant-composer-tools">
                {modelControls}
                <p className="sr-only" id={effortHelp}>
                  Higher effort may use more credits.
                </p>
              </div>
            )}
            <div className="assistant-composer-actions">
              {draft.length > maxChars * 0.8 && (
                <span className="assistant-muted">
                  {draft.length}/{maxChars}
                </span>
              )}
              {stopButton}
              <FarmstandButton
                type="submit"
                variant="primary"
                size="compact"
                iconOnly
                className="assistant-send"
                loading={sending}
                disabled={sendDisabled}
              >
                <span className="sr-only">Send</span>
                <SendGlyph />
              </FarmstandButton>
            </div>
          </div>
          {modelsUnavailable}
          <p className="assistant-muted assistant-disclaimer">
            <InfoGlyph />
            AI can make mistakes. Double-check important details.
          </p>
        </form>
      ) : (
        <form className="assistant-composer" onSubmit={submit}>
          <div className="assistant-composer-box">
            <Field id={composerId} label="Message">
              <Textarea
                id={composerId}
                name="message"
                rows={rows}
                maxLength={maxChars}
                value={draft}
                disabled={sending}
                onChange={(event) => chat.setDraft(event.target.value)}
                onKeyDown={onComposerKey}
                placeholder={placeholder}
              />
            </Field>
            <div className="assistant-composer-actions">
              <span className="assistant-muted">
                {draft.length}/{maxChars}
              </span>
              {stopButton}
              <FarmstandButton
                type="submit"
                variant="primary"
                size="compact"
                className="assistant-send"
                loading={sending}
                disabled={sendDisabled}
              >
                Send
                <span aria-hidden="true">→</span>
              </FarmstandButton>
            </div>
          </div>
          {availableModels.length > 0 && (
            <div className="assistant-settings">
              {modelControls}
              <p
                className="assistant-muted assistant-effort-help"
                id={effortHelp}
              >
                {model && `${model.description}. `}
                Higher effort may use more credits. Charges depend on usage.
              </p>
              {model?.pricing && (
                <details className="assistant-records">
                  <summary>
                    {catalog?.synthetic ? 'Test pricing' : 'Usage pricing'} ·
                    rate {model.rateId}
                  </summary>
                  <p>
                    Farmerlane charges {model.multiplier}× the applicable
                    Anthropic API cost.
                    {catalog?.synthetic && ' Local test usage is simulated.'}
                  </p>
                  <p>Anthropic rates in USD per million tokens</p>
                  <p>{rateLine(model.pricing.standard)}</p>
                  {model.pricing.longContext && (
                    <p>
                      Above {credits.format(model.pricing.longContext.above)}{' '}
                      prompt tokens ·{' '}
                      {rateLine(model.pricing.longContext.rates)}
                    </p>
                  )}
                  <p>Verified {model.pricing.verifiedOn}</p>
                </details>
              )}
            </div>
          )}
          {modelsUnavailable}
          <p className="assistant-muted assistant-disclaimer">
            <InfoGlyph />
            AI can make mistakes. Double-check important details.
          </p>
        </form>
      )}
    </>
  );
}

function SendGlyph() {
  return (
    <svg
      className="assistant-send-glyph"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const toolLabels: Record<string, string> = {
  'market.invoices.list': 'Invoices',
  'vendor.product.createDraft': 'Product draft',
  'vendor.catalog.read': 'Catalog',
  'vendor.inventory.read': 'Inventory',
  'vendor.currentInventory.read': 'Current stock',
  'market.vendorFlags.read': 'Vendor flags',
  'market.vendorFlag.set': 'Vendor flag',
  'vendor.product.update': 'Product change',
  'vendor.variants.save': 'Variants',
  'vendor.inventory.adjust': 'Stock change',
  'vendor.settings.read': 'Settings',
  'vendor.settings.tax.save': 'Tax rates',
  'vendor.settings.preorderFees.save': 'Pre-order fees',
  'vendor.settings.notifications.save': 'Notification preferences',
  'vendor.profileImage.set': 'Profile image',
  'vendor.storefront.enable': 'Storefront',
  'vendor.privateMarkets.read': 'Private markets',
  'vendor.privateMarket.create': 'New private market',
  'vendor.privateMarket.schedule.save': 'Market schedule',
  'vendor.privateMarket.dates.generate': 'Market dates',
  'vendor.privateMarket.date.save': 'Market date',
  'vendor.privateMarket.date.cancel': 'Cancel market date',
  'vendor.applications.read': 'Applications',
  'vendor.application.submit': 'Submit application',
  'vendor.application.withdraw': 'Withdraw application',
  'vendor.memberships.read': 'Memberships',
  'vendor.membership.request': 'Membership request',
  'vendor.orders.read': 'Orders',
  'vendor.customers.read': 'Customers',
  'vendor.order.fulfil': 'Fulfil order',
  'vendor.order.cancelQuantity': 'Cancel order units',
  'account.workspaces.read': 'Workspaces',
  'account.inbox.read': 'Inbox',
  'account.emailCredits.read': 'Email credits',
  'account.email.automations': 'Automations',
  'account.email.automationOptions': 'Automation options',
  'account.email.automationSave': 'Automation draft',
  'account.email.automationEditEnabled': 'Live automation change',
  'account.email.automationDuplicate': 'Duplicate automation',
  'account.email.automationEnable': 'Enable automation',
  'account.email.automationDisable': 'Disable automation',
  'account.email.automationArchive': 'Archive automation',
  'account.email.templates': 'Email templates',
  'account.email.templateDraft': 'Email template draft',
  'account.email.templateHtmlDraft': 'Email HTML draft',
  'account.email.designDraft': 'Email design draft',
  'account.email.templatePublish': 'Publish email template',
  'account.email.resetTemplateDraft': 'Reset email template',
  'account.email.campaignDesignCreate': 'New campaign design',
  'account.email.campaignDesignArchive': 'Archive campaign design',
  'account.email.contacts': 'Email contacts',
  'account.email.withdrawConsent': 'Withdraw email consent',
  'account.directEmail.recipients': 'Find email recipients',
  'account.directEmail.send': 'Send a direct email',
  'account.directEmail.sent': 'Read sent direct emails',
  'account.team.read': 'Team',
  'account.team.invite': 'Team invitation',
  'account.team.setPreset': 'Team access',
  'account.team.setGrants': 'Team access',
  'account.team.setCeiling': 'Delegation ceiling',
  'account.team.revoke': 'Revoke team access',
  'account.team.resendInvitation': 'Resend invitation',
  'account.team.cancelInvitation': 'Cancel invitation',
  'vendor.dashboard.read': 'Dashboard layout',
  'vendor.dashboard.save': 'Dashboard layout change',
  'market.dashboard.read': 'Dashboard layout',
  'market.dashboard.save': 'Dashboard layout change',
  'vendor.preparation.read': 'Preparation',
  'vendor.preparation.update': 'Preparation change',
  'vendor.preparation.remove': 'Remove preparation item',
  'market.preparation.read': 'Preparation',
  'market.preparation.update': 'Preparation change',
  'market.preparation.remove': 'Remove preparation item',
  'market.rentals.read': 'Rentals',
  'market.rental.save': 'Rental change',
  'market.rental.image': 'Rental picture',
  'market.collection.read': 'Saved-card collection',
  'market.collection.collect': 'Saved-card charge',
  'market.expenseApproval.request': 'Approval request',
  'market.expenseApproval.withdraw': 'Withdraw approval request',
  'market.paymentAutomation.read': 'Collection schedule',
};
const routine = ['SUCCEEDED', 'APPROVAL_REQUIRED', 'ALREADY_COMPLETED'];

/** Plain text only. Values are stringified, never interpreted as markup or links. */
/**
 * Records for the existing facts list: an array of objects as before, or (P07) one
 * plain-object tool result without its `table` and `headline`, so reads without a
 * table still show their facts. An empty `table` is reported as no records.
 */
export function toolRecords(data: unknown): {
  records: Record<string, unknown>[];
  empty: boolean;
} {
  if (Array.isArray(data))
    return {
      records: data.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === 'object',
      ),
      empty: false,
    };
  if (!data || typeof data !== 'object') return { records: [], empty: false };
  const facts = Object.fromEntries(
    Object.entries(data).filter(
      ([key]) => key !== 'table' && key !== 'headline',
    ),
  );
  const table = (data as Record<string, unknown>).table;
  const rows = (table as { rows?: unknown } | undefined)?.rows;
  return {
    records: Object.keys(facts).length ? [facts] : [],
    empty: Array.isArray(rows) && rows.length === 0,
  };
}

function plain(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function Sources({ data, allowed }: { data: unknown; allowed: PageAllowed }) {
  const { sources, links } = guidanceSources(data);
  if (!sources.length) return null;
  const open = links.filter((link) => allowed(link.path));
  return (
    <div className="assistant-sources">
      <p className="assistant-muted">
        Related Farmerlane guidance:{' '}
        {sources
          .map(
            (source) =>
              `${source.title} (version ${source.version}, reviewed ${source.reviewed})`,
          )
          .join('; ')}
      </p>
      {open.length > 0 && (
        <div className="assistant-source-links">
          {open.map((link) => (
            <RouteLink key={link.path} variant="text" to={link.path}>
              {link.label}
            </RouteLink>
          ))}
        </div>
      )}
    </div>
  );
}

/** The assistant's mark: a small four-point sparkle on a primary tint. */
function Avatar() {
  return (
    <span className="assistant-avatar" aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false">
        <path
          d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z"
          fill="currentColor"
        />
        <path
          d="M18.5 15.5c.25 1.6 1 2.35 2.5 2.5-1.5.15-2.25.9-2.5 2.5-.25-1.6-1-2.35-2.5-2.5 1.5-.15 2.25-.9 2.5-2.5Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

function InfoGlyph() {
  return (
    <svg
      className="assistant-info-glyph"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" />
      <path d="M8 7v4.5" stroke="currentColor" strokeLinecap="round" />
      <circle cx="8" cy="4.75" r="0.85" fill="currentColor" />
    </svg>
  );
}

/** "You" or the assistant's name, and the message time. */
function Meta({ who, at }: { who: string; at: string }) {
  const date = parsedDate(at);
  return (
    <p className="assistant-meta">
      <span className="assistant-meta-name">{who}</span>
      {date && <time dateTime={at}>{clock.format(date)}</time>}
    </p>
  );
}

/**
 * Experiment 2026-12-13 (collectionChatOutcome): a decided saved-card charge whose outcome is shown
 * as a chat message after its collapsed request card. Anything else (declined, expired, failed
 * before the charge, or no preview or headline to show) keeps today's card.
 */
function chatOutcome(
  action: AssistantAction | null | undefined,
): action is AssistantAction {
  if (
    !collectionChatOutcome ||
    !action ||
    action.tool !== collectionTool ||
    !action.preview
  )
    return false;
  if (action.status === 'succeeded')
    return typeof action.result?.headline === 'string';
  return (
    collectionWaiting(action.status) ||
    action.status === 'uncertain' ||
    (action.status === 'failed' && action.outcomeCode === 'COLLECTION_FAILED')
  );
}
const collectionProcessing =
  'The payment is still processing. It finishes on its own, so do not collect again. Use Check status to see the latest result.';
const collectionUnconfirmed =
  'I could not confirm the result of this payment. Do not collect again until the invoice updates. Check the Booth invoices page.';

/**
 * Experiment: a saved-card charge's outcome as an ordinary assistant message. The prose is the
 * server's live `result.headline` (the stored message text and data can be older); a failure uses
 * the error Alert, and an unfinished or unconfirmed charge keeps Check status.
 */
function CollectionOutcome({
  action,
  at,
  name,
  head,
  deciding,
  onCheck,
}: {
  action: AssistantAction;
  at: string;
  name: string;
  head: boolean;
  deciding: string | null;
  onCheck: (action: AssistantAction) => void;
}) {
  const headline =
    typeof action.result?.headline === 'string' ? action.result.headline : null;
  const waiting = collectionWaiting(action.status);
  const failed = action.status === 'failed';
  const checkable = waiting || action.status === 'uncertain';
  const text =
    headline ??
    (failed
      ? 'The payment failed. Nothing was charged.'
      : waiting
        ? collectionProcessing
        : collectionUnconfirmed);
  return (
    <li
      className={`assistant-message assistant-message-assistant${head ? '' : ' assistant-message-continued'}`}
    >
      {head && <Avatar />}
      <div className="assistant-message-body">
        {head && <Meta who={name} at={at} />}
        <div className="assistant-bubble">
          <span className="sr-only">Assistant said: </span>
          {/* Server prose with vendor names: plain text, never formatting markers. */}
          {failed ? (
            <Alert severity="error">{text}</Alert>
          ) : (
            <p className="assistant-text">{text}</p>
          )}
          <div className="assistant-sources">
            <div
              className={
                checkable
                  ? 'assistant-action-buttons'
                  : 'assistant-source-links'
              }
            >
              <RouteLink variant="text" to="/market/finances/invoices">
                Open Booth invoices
              </RouteLink>
              {checkable && (
                <FarmstandButton
                  variant="secondary"
                  size="compact"
                  loading={deciding === action.id}
                  disabled={!!deciding}
                  onClick={() => onCheck(action)}
                >
                  Check status
                </FarmstandButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * Reply text revealed word by word on the client, with light formatting from FormattedText
 * (React elements, never HTML). The reveal shows the parsed reply up to a source offset, so
 * partly revealed markers never flash. The growing copy is hidden from assistive technology
 * and the full text is present once, so the reply is announced once.
 * Progress follows elapsed time, so any reply finishes within about four seconds even when
 * timers are throttled.
 */
function RevealedText({
  text,
  active,
  onDone,
  onGrow,
}: {
  text: string;
  active: boolean;
  onDone: () => void;
  onGrow: () => void;
}) {
  const [length, setLength] = useState(0);
  const callbacks = useRef({ onDone, onGrow });
  useEffect(() => {
    callbacks.current = { onDone, onGrow };
  });
  useEffect(() => {
    if (!active) return;
    const duration = Math.min(4000, Math.max(600, text.length * 15));
    const start = performance.now();
    const timer = window.setInterval(() => {
      let next = Math.ceil(
        (text.length * (performance.now() - start)) / duration,
      );
      // Advance to the end of the current word.
      while (next < text.length && !/\s/.test(text.charAt(next))) next += 1;
      setLength((current) => Math.max(current, Math.min(next, text.length)));
      if (next >= text.length) {
        window.clearInterval(timer);
        callbacks.current.onDone();
      }
    }, 25);
    return () => window.clearInterval(timer);
  }, [active, text]);
  useEffect(() => {
    if (active) callbacks.current.onGrow();
  }, [active, length]);
  return (
    <div className="assistant-text assistant-formatted">
      <div aria-hidden="true">
        <FormattedText
          text={text}
          limit={active ? length : undefined}
          caret={
            active ? <span key="caret" className="assistant-caret" /> : null
          }
        />
      </div>
      <div className="sr-only">
        <FormattedText text={text} />
      </div>
    </div>
  );
}

function Message({
  message,
  name,
  head,
  fold = false,
  reveal,
  onRevealed,
  onGrow,
  allowed,
  deciding,
  confirmations,
  onDecide,
  onCheck,
  loadEmailPreview,
  pictures,
  financeConnection,
  followUp,
}: {
  message: AssistantChatMessage;
  /** The assistant's display name for the meta line. */
  name: string;
  /** First of a run of assistant and tool messages: shows the avatar and meta line. */
  head: boolean;
  /** A later tool result follows in the same reply: show this result's table folded. */
  fold?: boolean;
  /** `active` while the reply is being revealed; `done` once a revealed reply is complete. */
  reveal?: 'active' | 'done';
  onRevealed: () => void;
  onGrow: () => void;
  allowed: PageAllowed;
  deciding: string | null;
  confirmations: Record<string, Confirmation>;
  onDecide: (
    action: AssistantAction,
    approve: boolean,
    confirmation?: string,
  ) => void;
  onCheck: (action: AssistantAction) => void;
  loadEmailPreview?: EmailPreviewLoader;
  /** P13-11b and P09-C: a card's picture dialog (choose, upload, bind to the action). */
  pictures?: CardPictures;
  financeConnection?: AssistantConnection;
  /** Permission modes S2: Change it back and Report a problem on cards that ran on their own. */
  followUp?: AutomaticFollowUp;
}) {
  const continued = head ? '' : ' assistant-message-continued';
  if (message.role === 'tool') {
    const invoices =
      message.toolName === 'market.invoices.list' &&
      message.toolOutcome === 'SUCCEEDED'
        ? invoiceResults(message.data)
        : null;
    const generic =
      !invoices && message.toolOutcome === 'SUCCEEDED'
        ? resultTable(message.data)
        : null;
    const financeScope = financeConnection ? financeExportScope(message) : null;
    // Experiment: a decided saved-card request card shows only its title and status.
    const collapsed =
      message.toolOutcome === 'APPROVAL_REQUIRED' &&
      chatOutcome(message.action);
    const { records, empty } = toolRecords(
      message.toolOutcome === 'SUCCEEDED' && !invoices && !generic
        ? message.data
        : Array.isArray(message.data)
          ? message.data
          : null,
    );
    return (
      <li className={`assistant-message assistant-message-tool${continued}`}>
        {head && <Avatar />}
        <div className="assistant-message-body">
          {head && <Meta who={name} at={message.createdAt} />}
          <div className="assistant-tool-card">
            {!collapsed && (
              <div className="assistant-tool-line">
                <Badge
                  tone={
                    message.toolOutcome &&
                    !routine.includes(message.toolOutcome)
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {toolLabels[message.toolName ?? ''] ??
                    message.toolName ??
                    'Tool'}
                </Badge>
                <span>{message.text}</span>
              </div>
            )}
            {records.length > 0 && (
              <details className="assistant-records">
                <summary>Show {records.length} record(s)</summary>
                {records.map((record, index) => (
                  <dl className="assistant-facts" key={index}>
                    {Object.entries(record).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{plain(value)}</dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </details>
            )}
            {empty && <p className="assistant-muted">No records.</p>}
            {invoices && <InvoiceResults results={invoices} />}
            {generic &&
              (fold ? (
                <details className="assistant-records">
                  <summary>Show table</summary>
                  <ResultTable
                    table={generic}
                    label={toolLabels[message.toolName ?? ''] ?? 'Results'}
                  />
                </details>
              ) : (
                <ResultTable
                  table={generic}
                  label={toolLabels[message.toolName ?? ''] ?? 'Results'}
                />
              ))}
            {financeScope && financeConnection && (
              <FinanceExport
                scope={financeScope}
                connection={financeConnection}
              />
            )}
            {message.action && message.action.preview && (
              <ActionPreview
                action={message.action}
                deciding={deciding}
                confirmation={confirmations[message.action.id]}
                onDecide={onDecide}
                onCheck={onCheck}
                loadEmailPreview={loadEmailPreview}
                pictures={pictures}
                collapsed={collapsed}
                followUp={followUp}
              />
            )}
          </div>
        </div>
      </li>
    );
  }
  if (message.role === 'assistant')
    return (
      <li
        className={`assistant-message assistant-message-assistant${continued}`}
      >
        {head && <Avatar />}
        <div className="assistant-message-body">
          {head && <Meta who={name} at={message.createdAt} />}
          <div className="assistant-bubble">
            <span className="sr-only">Assistant said: </span>
            {reveal ? (
              <RevealedText
                key={message.id}
                text={message.text}
                active={reveal === 'active'}
                onDone={onRevealed}
                onGrow={onGrow}
              />
            ) : (
              <div className="assistant-text assistant-formatted">
                <FormattedText text={message.text} />
              </div>
            )}
            {reveal !== 'active' && (
              <Sources data={message.data} allowed={allowed} />
            )}
          </div>
        </div>
      </li>
    );
  if (message.role === 'user')
    return (
      <li className="assistant-message assistant-message-user">
        <Meta who="You" at={message.createdAt} />
        <div className="assistant-bubble">
          <span className="sr-only">You said: </span>
          <p className="assistant-text">{message.text}</p>
        </div>
      </li>
    );
  return (
    <li className="assistant-message assistant-message-notice">
      <span className="sr-only">Notice: </span>
      <p className="assistant-text">{message.text}</p>
    </li>
  );
}
