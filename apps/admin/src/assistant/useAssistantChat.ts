import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AppError,
  createAssistantApi,
  createEmailCreditPurchaseApi,
  createStorefrontAppearanceApi,
  type AssistantAction,
  type AssistantChatMessage,
  type AssistantConversation,
  type AssistantConversationSummary,
  type AssistantCreditBalance,
  type AssistantModelCatalog,
  type AssistantEffort,
} from '@market/api';
import type { Confirmation } from './ActionPreview';
import type { CardPictures } from './card-picture';
import { currentPageContext } from './page-context';
import {
  createAssistantPreferences,
  type AssistantPreferences,
} from './preferences';

/**
 * Conversation state and decisions shared by the assistant page and the floating panel. Both talk
 * to the same backend conversations and single-use action handles; neither stores chat content.
 */
export const maxChars = 4000;
const blockedStatuses: Record<string, string> = {
  BUSY: 'The assistant is still answering another request in this workspace. Try again when it finishes.',
  RATE_LIMITED:
    'The assistant request limit for this workspace has been reached. Try again later.',
  UNAVAILABLE:
    'The assistant is not configured on this server yet. Nothing was sent to a model.',
  INVALID_INPUT:
    'That message could not be sent. Check its length and try again.',
  INSUFFICIENT_CREDITS:
    'Your remaining AI credits are below the amount required to reserve the next model step.',
  CREDIT_LIMIT: 'This request reached the AI credit or input limit.',
  CREDITS_UNAVAILABLE:
    'AI credits are unavailable in this workspace right now.',
};
const blockedCodes: Record<string, string> = {
  IMAGE_SEND_LIMIT:
    'This reference image has already been sent the maximum number of times. The assistant keeps its saved description; continue without attaching it again, or upload a new image.',
  WEBSITE_UNAVAILABLE:
    'The assistant cannot work on this website. It may have been deleted, or you may no longer be able to edit it. Reload the editor and try again.',
};
/** Extra data one message may carry: a P10/P11 private layout reference image id. */
export interface SendOptions {
  referenceId?: string;
  /** Sends this text instead of the composer draft (for example a guided starter prompt). */
  text?: string;
}
/** Where the open conversation is kept between mounts. */
export interface ConversationMemory {
  initial(): string | null;
  remember(id: string | null): void;
}
export type AssistantConnection = { endpoint: string; channelToken: string };
/**
 * What a send in this view is doing, as far as the client truly knows. The backend is
 * request/response, so there is no server progress: only these client-side phases.
 * `since` is Date.now() when the send started.
 */
export interface AssistantActivity {
  phase: 'starting' | 'thinking' | 'finishing' | 'stopping';
  since: number;
}
/** The last send that finished in this mount, for the brief "Done" state. */
export interface AssistantTurn {
  since: number;
  ended: number;
  /** False when the turn was blocked or failed before it ran. */
  accepted: boolean;
  /** Stop was pressed during the send. */
  stopped: boolean;
}

// Experiment 2026-12-13: remove to restore the card (set false to restore today's saved-card approval card).
export const collectionChatOutcome = true;
/** The saved-card charge tool whose approval outcome the experiment shows as a chat message. */
export const collectionTool = 'market.collection.collect';
/** A saved-card charge whose provider result is not known yet. */
export const collectionWaiting = (status: string) =>
  status === 'executing' || status === 'collection_pending';
const collectionPollMs = 5000;
const collectionCutoffMs = 90_000;
/**
 * A saved-card charge approved in this visit: `approving` while the approval request is in
 * flight, `polling` while its provider result is re-read quietly (until it settles or the cut-off).
 */
export interface CollectionWatch {
  conversationId: string;
  actionId: string;
  phase: 'approving' | 'polling';
  since: number;
}

/** Effort levels in their canonical order, whatever order the server lists them in. */
const effortOrder: readonly AssistantEffort[] = [
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];
/**
 * The efforts the UI offers for a model, in canonical order. Max is never offered (UI-only:
 * the backend and past credit activity may still name it).
 */
export function offeredEfforts(
  model: { efforts: readonly AssistantEffort[] } | undefined,
): AssistantEffort[] {
  return effortOrder.filter(
    (value) => value !== 'max' && !!model?.efforts.includes(value),
  );
}
/** `effort`, except that Max falls back to the highest level the model still offers. */
export function withoutMax(
  model: { efforts: readonly AssistantEffort[] } | undefined,
  effort: AssistantEffort | undefined,
): AssistantEffort | undefined {
  if (effort !== 'max') return effort;
  const offered = offeredEfforts(model);
  return offered[offered.length - 1];
}

/** The conversation is not visible here; anything else may be a passing failure. */
function gone(error: unknown) {
  return (
    error instanceof AppError &&
    (error.kind === 'forbidden' || error.kind === 'not-found')
  );
}
/** Errors the server raises before anything runs. Anything else leaves it unknown. */
function refused(error: unknown) {
  return (
    error instanceof AppError &&
    ['forbidden', 'authentication', 'validation'].includes(error.kind)
  );
}

/**
 * P09-A: what every message of one embedded surface is about. The website editor's Write with AI
 * drawer binds its website here, so no send from that chat can leave it out. The server verifies
 * it on every turn.
 */
export interface ChatBinding {
  websiteId?: string;
  /**
   * False on the editor surfaces (layout designer), where accepting a proposal applies it to the
   * open editor and the person carries on there. The website editor's binding never continues.
   */
  continues?: boolean;
}

/** `connection` and `memory` must not change workspace during one mount: callers key by it. */
export function useAssistantChat(
  connection: AssistantConnection,
  memory: ConversationMemory,
  sharedPreferences?: AssistantPreferences,
  binding?: ChatBinding,
) {
  const api = useMemo(
    () =>
      createAssistantApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }),
    [connection.endpoint, connection.channelToken],
  );
  const [conversations, setConversations] = useState<
    AssistantConversationSummary[] | null
  >(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listError, setListError] = useState<unknown>(null);
  const [balance, setBalance] = useState<AssistantCreditBalance | null>(null);
  const [balanceError, setBalanceError] = useState(false);
  const [catalog, setCatalog] = useState<AssistantModelCatalog | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [localPreferences] = useState(createAssistantPreferences);
  const preferences = sharedPreferences ?? localPreferences;
  const { selection, busy } = useSyncExternalStore(
    preferences.subscribe,
    preferences.read,
    preferences.read,
  );
  const model = catalog?.models.find(
    (entry) =>
      entry.enabled && entry.id === (selection?.model ?? catalog.defaultModel),
  );
  const effort = withoutMax(model, selection?.effort ?? model?.defaultEffort);
  const selected =
    model && effort && offeredEfforts(model).includes(effort)
      ? { model: model.id, effort }
      : undefined;
  const balanceRequest = useRef(0);
  const [activeId, setActiveId] = useState<string | null>(() =>
    memory.initial(),
  );
  const [conversation, setConversation] =
    useState<AssistantConversation | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(
    () => !!memory.initial(),
  );
  const [conversationError, setConversationError] = useState<unknown>(null);
  const [draft, setDraft] = useState('');
  /** P09-C: My Images and Theme Images for card picture dialogs (the storefront media adapter). */
  const media = useMemo(
    () =>
      createStorefrontAppearanceApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }).media,
    [connection.endpoint, connection.channelToken],
  );
  const [sending, setSending] = useState(false);
  const [activity, setActivity] = useState<AssistantActivity | null>(null);
  const [lastTurn, setLastTurn] = useState<AssistantTurn | null>(null);
  /**
   * Assistant replies with a higher `seq` arrived from a send made in this mounted view, so the
   * view may reveal them progressively. Null after a load or a switch: history renders complete.
   */
  const [revealAfter, setRevealAfter] = useState<number | null>(null);
  const settingsLocked = busy || !!conversation?.activeRunId;
  const [notice, setNotice] = useState<string | null>(null);
  const [needsCredits, setNeedsCredits] = useState(false);
  const purchaseApi = useMemo(
    () =>
      createEmailCreditPurchaseApi(
        {
          endpoint: connection.endpoint,
          channelToken: connection.channelToken,
        },
        'ai',
      ),
    [connection.endpoint, connection.channelToken],
  );
  const [sendError, setSendError] = useState<unknown>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [confirmations, setConfirmations] = useState<
    Record<string, Confirmation>
  >({});
  const [collectionWatch, setCollectionWatch] =
    useState<CollectionWatch | null>(null);
  /** One quiet saved-card re-read at a time; `pollTick` re-arms the timer after each. */
  const polling = useRef(false);
  const [pollTick, setPollTick] = useState(0);
  /** Bumped by every other conversation write, so a quiet re-read never overwrites a newer one. */
  const conversationWrites = useRef(0);
  // Kept until the backend answers, so resending after a network error or client
  // timeout reuses the id and the backend deduplicates the message.
  const unconfirmed = useRef<{ text: string; id: string } | null>(null);
  /** The send in flight, so a Stop pressed during it can be recorded on its turn. */
  const run = useRef<{ stopped: boolean } | null>(null);
  const mounted = useRef(true);
  /** The open conversation, for work that finishes after the person may have switched. */
  const openId = useRef(activeId);
  useEffect(() => {
    openId.current = activeId;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** A reply that arrives after the view was left must not rewrite the new page's address. */
  const remember = useCallback(
    (id: string | null) => {
      if (mounted.current) memory.remember(id);
    },
    [memory],
  );

  const loadList = useCallback(
    async (cursor?: string | null) => {
      try {
        const page = await api.conversations(cursor);
        setConversations((current) =>
          cursor ? [...(current ?? []), ...page.items] : page.items,
        );
        setNextCursor(page.nextCursor);
        setListError(null);
      } catch (error) {
        setListError(error);
        if (gone(error)) {
          // Access to this workspace's assistant ended: drop what was loaded.
          setConversations([]);
          setNextCursor(null);
          setConversation(null);
          setActiveId(null);
          remember(null);
        } else setConversations((current) => current ?? []);
      }
    },
    [api, remember],
  );
  const loadConversation = useCallback(
    async (id: string) => {
      conversationWrites.current += 1;
      setLoadingConversation(true);
      try {
        setConversation(await api.conversation(id));
        setConversationError(null);
        return true;
      } catch (error) {
        if (gone(error)) {
          // Not visible in this workspace (or gone): start fresh instead.
          setConversation(null);
          setActiveId(null);
          remember(null);
          setConversationError(error);
        } else {
          setConversation((current) => (current?.id === id ? current : null));
          setSendError(error);
        }
        return false;
      } finally {
        setLoadingConversation(false);
      }
    },
    [api, remember],
  );

  const loadBalance = useCallback(async () => {
    const request = ++balanceRequest.current;
    try {
      const value = await api.balance();
      if (!mounted.current || balanceRequest.current !== request) return;
      setBalance(value ?? null);
      setBalanceError(!value);
    } catch {
      if (!mounted.current || balanceRequest.current !== request) return;
      setBalance(null);
      setBalanceError(true);
    }
  }, [api]);
  const loadModels = useCallback(async () => {
    try {
      const value = await api.models();
      if (!mounted.current) return;
      setCatalog(value ?? null);
      setCatalogError(!value);
    } catch {
      if (!mounted.current) return;
      setCatalog(null);
      setCatalogError(true);
    }
  }, [api]);

  // Initial reads (callers remount per workspace). Later reads follow user actions.
  useEffect(() => {
    let live = true;
    void loadBalance();
    void loadModels();
    api.conversations().then(
      (page) => {
        if (!live) return;
        setConversations(page.items);
        setNextCursor(page.nextCursor);
      },
      (error) => {
        if (!live) return;
        setListError(error);
        setConversations([]);
      },
    );
    const initial = memory.initial();
    if (initial)
      api.conversation(initial).then(
        (value) => {
          if (!live) return;
          setConversation(value);
          setLoadingConversation(false);
        },
        (error) => {
          if (!live) return;
          if (gone(error)) {
            // No longer visible in this workspace: start fresh without an error.
            memory.remember(null);
            setActiveId(null);
          } else setSendError(error);
          setLoadingConversation(false);
        },
      );
    return () => {
      live = false;
    };
  }, [api, memory, loadBalance, loadModels]);

  const activeRun = conversation?.activeRunId;
  useEffect(() => {
    if (!activeRun || !activeId || sending) return;
    const timer = window.setTimeout(
      () => void loadConversation(activeId),
      2500,
    );
    return () => window.clearTimeout(timer);
  }, [activeRun, activeId, conversation, sending, loadConversation]);

  // Saved-card charge approved in this visit and not finished yet: re-read the conversation
  // quietly every few seconds (never the approval itself) until it settles or the cut-off.
  useEffect(() => {
    if (!collectionWatch || collectionWatch.phase !== 'polling') return;
    const watch = collectionWatch;
    const end = () =>
      setCollectionWatch((current) => (current === watch ? null : current));
    if (activeId !== watch.conversationId) {
      end();
      return;
    }
    if (conversation?.id !== watch.conversationId) return;
    const action = conversation.messages.find(
      (message) => message.action?.id === watch.actionId,
    )?.action;
    if (!action || !collectionWaiting(action.status)) {
      end();
      return;
    }
    if (sending || deciding) return;
    const remaining = watch.since + collectionCutoffMs - Date.now();
    const timer = window.setTimeout(
      () => {
        if (Date.now() - watch.since >= collectionCutoffMs) {
          end();
          return;
        }
        if (polling.current) return;
        polling.current = true;
        const writes = conversationWrites.current;
        api
          .conversation(watch.conversationId)
          .then(
            (value) => {
              if (
                mounted.current &&
                openId.current === watch.conversationId &&
                conversationWrites.current === writes
              )
                setConversation((current) =>
                  current?.id === watch.conversationId ? value : current,
                );
            },
            // A passing failure: the next tick (or Check status) tries again.
            () => undefined,
          )
          .finally(() => {
            polling.current = false;
            if (mounted.current) setPollTick((tick) => tick + 1);
          });
      },
      Math.max(0, Math.min(collectionPollMs, remaining)),
    );
    return () => window.clearTimeout(timer);
  }, [
    api,
    collectionWatch,
    activeId,
    conversation,
    sending,
    deciding,
    pollTick,
  ]);

  const chooseModel = (id: string) => {
    const next = catalog?.models.find(
      (entry) => entry.enabled && entry.id === id,
    );
    if (next && !settingsLocked)
      preferences.select({
        model: next.id,
        effort: withoutMax(next, next.defaultEffort) ?? next.defaultEffort,
      });
  };
  const chooseEffort = (next: AssistantEffort) => {
    if (model && offeredEfforts(model).includes(next) && !settingsLocked)
      preferences.select({ model: model.id, effort: next });
  };

  const select = (id: string | null) => {
    if (sending) return;
    setRevealAfter(null);
    setLastTurn(null);
    setCollectionWatch(null);
    setActiveId(id);
    remember(id);
    setNotice(null);
    setNeedsCredits(false);
    setSendError(null);
    setConversationError(null);
    if (id) void loadConversation(id);
    else setConversation(null);
  };

  /** Re-reads server state, for example after the conversation was used on another surface. */
  const refresh = async () => {
    if (sending || deciding) return;
    // Replies that arrived elsewhere meanwhile are history here: shown complete.
    setRevealAfter(null);
    setLastTurn(null);
    await Promise.all([loadList(), loadBalance(), loadModels()]);
    if (activeId) await loadConversation(activeId);
  };

  /** Resolves true when the turn was accepted (not blocked before it ran). */
  const send = async (options: SendOptions = {}) => {
    const fromDraft = options.text === undefined;
    const text = (options.text ?? draft).trim();
    if (
      !text ||
      settingsLocked ||
      !selected ||
      text.length > maxChars ||
      !preferences.begin()
    )
      return false;
    let accepted = false;
    const since = Date.now();
    const thisRun = { stopped: false };
    run.current = thisRun;
    // Only moves forward; a Stop pressed meanwhile stays visible until the send ends.
    const advance = (phase: 'thinking' | 'finishing') =>
      setActivity((current) =>
        current && current.phase !== 'stopping'
          ? { ...current, phase }
          : current,
      );
    setLastTurn(null);
    setActivity({ phase: activeId ? 'thinking' : 'starting', since });
    // Replies to this send are revealed progressively; everything already shown stays complete.
    // An open conversation that is not loaded here reveals nothing (its history would count).
    setRevealAfter(
      !activeId
        ? 0
        : conversation?.id === activeId
          ? conversation.messages.reduce(
              (highest, message) =>
                message.id === 'pending'
                  ? highest
                  : Math.max(highest, message.seq),
              0,
            )
          : null,
    );
    setSending(true);
    setNotice(null);
    setNeedsCredits(false);
    setSendError(null);
    const pendingUser: AssistantChatMessage = {
      id: 'pending',
      seq: Number.MAX_SAFE_INTEGER,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
      toolName: null,
      toolOutcome: null,
      data: null,
      action: null,
    };
    conversationWrites.current += 1;
    setConversation((current) =>
      current
        ? { ...current, messages: [...current.messages, pendingUser] }
        : current,
    );
    // Taken now: the page the person is looking at as they send.
    const context = currentPageContext();
    let id = activeId;
    try {
      if (!id) {
        const created = await api.createConversation();
        id = created.id;
        setActiveId(id);
        remember(id);
        setConversation({
          id,
          title: created.title,
          hasEarlier: false,
          activeRunId: null,
          messages: [pendingUser],
        });
      }
      if (thisRun.stopped) {
        // Stop pressed while the conversation was being created: never send the turn.
        await Promise.all([loadConversation(id), loadList()]);
        return false;
      }
      const clientMessageId =
        unconfirmed.current?.text === text
          ? unconfirmed.current.id
          : crypto.randomUUID();
      unconfirmed.current = { text, id: clientMessageId };
      advance('thinking');
      const turn = await api.send({
        conversationId: id,
        text,
        clientMessageId,
        context,
        selection: selected,
        ...(options.referenceId ? { referenceId: options.referenceId } : {}),
        ...(binding?.websiteId ? { websiteId: binding.websiteId } : {}),
      });
      unconfirmed.current = null;
      advance('finishing');
      setNeedsCredits(turn.status === 'INSUFFICIENT_CREDITS');
      const blocked =
        turn.code === 'MODEL_CONFIGURATION'
          ? 'This model or effort is unavailable. Choose an available setting and try again.'
          : ((turn.code && blockedCodes[turn.code]) ??
            blockedStatuses[turn.status]);
      if (turn.code === 'MODEL_CONFIGURATION') void loadModels();
      accepted = !blocked;
      if (!blocked && fromDraft) setDraft('');
      else if (
        blocked &&
        !turn.messages.some(
          (message) =>
            message.role === 'notice' && message.text.startsWith(blocked),
        )
      )
        setNotice(blocked);
      await Promise.all([loadConversation(id), loadList(), loadBalance()]);
    } catch (error) {
      setSendError(error);
      if (id) await loadConversation(id);
      await loadBalance();
    } finally {
      setSending(false);
      setActivity(null);
      setLastTurn({
        since,
        ended: Date.now(),
        accepted,
        stopped: thisRun.stopped,
      });
      if (run.current === thisRun) run.current = null;
      preferences.finish();
    }
    return accepted;
  };

  /**
   * After an approval or a decline the Assistant speaks next: it goes on with the request, or
   * confirms the outcome in a sentence. The decision itself already happened and is on its card,
   * so a follow-up that cannot run (limits, credits, a network error) is never shown as an error.
   */
  const followUp = async (id: string, actionId: string) => {
    if (!selected || openId.current !== id || !preferences.begin()) return;
    const since = Date.now();
    const thisRun = { stopped: false };
    run.current = thisRun;
    setLastTurn(null);
    setActivity({ phase: 'thinking', since });
    setRevealAfter(
      (conversation?.messages ?? []).reduce(
        (highest, message) =>
          message.id === 'pending' ? highest : Math.max(highest, message.seq),
        0,
      ),
    );
    setSending(true);
    let accepted = false;
    try {
      const turn = await api.send({
        conversationId: id,
        text: '',
        clientMessageId: crypto.randomUUID(),
        context: currentPageContext(),
        selection: selected,
        continueActionId: actionId,
      });
      accepted = !!turn.runId;
    } catch {
      // The card shows the decision; the person can simply write the next message.
    } finally {
      if (openId.current === id) await loadConversation(id);
      void loadList();
      void loadBalance();
      setSending(false);
      setActivity(null);
      // No "Done" state when no turn ran.
      if (accepted)
        setLastTurn({
          since,
          ended: Date.now(),
          accepted,
          stopped: thisRun.stopped,
        });
      if (run.current === thisRun) run.current = null;
      preferences.finish();
    }
  };

  const cancel = async () => {
    // Shown as "Stopping" until the send ends; `since` keeps the send's start.
    if (run.current) run.current.stopped = true;
    setActivity((current) =>
      current ? { ...current, phase: 'stopping' } : current,
    );
    // Still creating the conversation: send() sees `stopped` and skips the turn.
    if (!activeId) return;
    try {
      const current = await api.conversation(activeId);
      if (current.activeRunId) await api.cancel(current.activeRunId);
    } catch {
      // The turn may already have finished; its result will load normally.
    }
  };

  const decide = async (
    action: AssistantAction,
    approve: boolean,
    confirmation?: string,
  ): Promise<string | null> => {
    if (!activeId || deciding) return null;
    let status: string | null = null;
    // Experiment: an approved saved-card charge shows the thinking indicator, then a chat message.
    const collect =
      collectionChatOutcome &&
      approve &&
      !!action.previewHash &&
      action.tool === collectionTool;
    setDeciding(action.id);
    setSendError(null);
    setNotice(null);
    if (collect)
      setCollectionWatch({
        conversationId: activeId,
        actionId: action.id,
        phase: 'approving',
        since: Date.now(),
      });
    const unconfirm = () =>
      setConfirmations((all) => ({ ...all, [action.id]: 'unchecked' }));
    try {
      if (!approve) status = (await api.reject(action.id)).status;
      else if (action.previewHash) {
        const decision = await api.approve(
          action.id,
          action.previewHash,
          confirmation,
        );
        status = decision.status;
        if (decision.status === 'UNCERTAIN') unconfirm();
        // A failed saved-card charge is reported by the server's own sentence in the chat; when
        // its outcome code is unknown (the view read failed) the server notice is enough.
        else if (
          decision.status === 'FAILED' &&
          !(
            collect &&
            (!decision.action?.outcomeCode ||
              decision.action.outcomeCode === 'COLLECTION_FAILED')
          )
        )
          setNotice('The approved action failed. Nothing was changed.');
        else if (decision.status === 'ALREADY_COMPLETED')
          setNotice('That action already completed. Nothing was repeated.');
      }
    } catch (error) {
      if (error instanceof AppError && error.kind === 'forbidden')
        setNotice(
          'This request can no longer be used: it expired, was already decided, or your session or access changed. Nothing new was done.',
        );
      // Never prepare or send the write again: only the same handle can be re-read.
      else if (approve && !refused(error)) unconfirm();
      else setSendError(error);
    } finally {
      await loadConversation(activeId);
      setDeciding(null);
      // The polling effect ends the watch at once when the charge already settled.
      if (collect)
        setCollectionWatch((current) =>
          current?.actionId === action.id
            ? { ...current, phase: 'polling', since: Date.now() }
            : current,
        );
    }
    const settled =
      !!status && ['SUCCEEDED', 'REJECTED', 'FAILED'].includes(status);
    if (settled && !binding?.websiteId && binding?.continues !== false)
      void followUp(activeId, action.id);
    return status;
  };

  /**
   * P13-11b and P09-C: a card's chosen picture (rental picture cards, website proposals). Like
   * Approve and Decline it never goes through the model: the picture dialog's choice (or upload,
   * `uploadImage`) is bound to the pending action. The server re-plans it; the returned action (new
   * preview and preview hash) replaces the card's action in place, so Approve or Accept sends the
   * new hash. Errors are rethrown for the card's own inline message.
   */
  const attachPicture = async (
    bind: () => Promise<AssistantAction | null>,
  ): Promise<AssistantAction | null> => {
    const id = activeId;
    // The person may open another conversation meanwhile: never reload this one over it.
    const reload = async () => {
      if (id && openId.current === id) await loadConversation(id);
    };
    let updated: AssistantAction | null;
    try {
      updated = await bind();
      const fresh = updated;
      if (fresh) conversationWrites.current += 1;
      if (fresh)
        setConversation((current) =>
          current && current.id === id
            ? {
                ...current,
                messages: current.messages.map((message) =>
                  message.action?.id === fresh.id
                    ? { ...message, action: fresh }
                    : message,
                ),
              }
            : current,
        );
      else await reload();
    } catch (error) {
      // Expired, decided or no longer this session's: say so (the card's control may disappear
      // once it shows the current state), then show that state.
      if (error instanceof AppError && error.kind === 'forbidden') {
        if (openId.current === id)
          setNotice(
            'This request can no longer be used: it expired, was already decided, or your session or access changed. Nothing new was done.',
          );
        await reload();
      }
      throw error;
    }
    return updated;
  };
  const pictures: CardPictures = {
    media,
    upload: (actionId, file) => api.uploadImage(actionId, file),
    attachRental: async (action, imageId) => {
      await attachPicture(() => api.attachActionImage(action.id, imageId));
    },
    attachWebsite: (action, position, assetId) =>
      attachPicture(() => api.attachWebsiteImage(action.id, position, assetId)),
  };

  const check = async (action: AssistantAction) => {
    if (!activeId || deciding) return;
    setDeciding(action.id);
    setSendError(null);
    setNotice(null);
    if (await loadConversation(activeId))
      setConfirmations((all) => ({ ...all, [action.id]: 'checked' }));
    setDeciding(null);
  };

  return {
    actionEmailPreview: api.actionEmailPreview,
    websiteCandidate: api.websiteCandidate,
    pictures,
    balance,
    loadBalance,
    needsCredits,
    purchaseApi,
    balanceError,
    catalog,
    catalogError,
    model,
    effort,
    selected,
    settingsLocked,
    chooseModel,
    chooseEffort,
    loadModels,
    conversations,
    nextCursor,
    listError,
    activeId,
    conversation,
    loadingConversation,
    conversationError,
    draft,
    setDraft,
    sending,
    activity,
    lastTurn,
    revealAfter,
    notice,
    sendError,
    deciding,
    confirmations,
    collectionWatch,
    loadList,
    select,
    refresh,
    send,
    cancel,
    decide,
    check,
  };
}
export type AssistantChatState = ReturnType<typeof useAssistantChat>;
