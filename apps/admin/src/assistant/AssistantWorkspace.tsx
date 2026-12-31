import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Dialog } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { WorkspaceFrame } from '../WorkspaceFrame';
import {
  ConversationList,
  ConversationView,
  workspaceKind,
  type PageAllowed,
} from './AssistantChat';
import { AssistantSuggestions } from './AssistantSuggestions';
import {
  useAssistantChat,
  type AssistantConnection,
  type ConversationMemory,
} from './useAssistantChat';
import type { AssistantPreferences } from './preferences';

/**
 * Assistant page (owner review, December 2026): one centred conversation column with a single
 * composer at the bottom of the screen, inside the shared WorkspaceFrame (its heading is kept for
 * screen readers only). Previous conversations open in a side panel from the Conversations
 * button; New chat sits beside it. Every read and decision is authorised by the backend gate for
 * the active workspace; this page only renders what the backend returns. The request itself is
 * still request/response (a turn returns once the backend has finished it); replies to a send
 * made here are then revealed progressively on the client, as plain text.
 * The conversation list and conversation are shared with the floating panel.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The open conversation lives in the URL (`?conversation=`), so reload and back keep it. */
const urlMemory: ConversationMemory = {
  initial() {
    const id = new URLSearchParams(window.location.search).get('conversation');
    return id && uuid.test(id) ? id : null;
  },
  remember(id) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('conversation', id);
    else url.searchParams.delete('conversation');
    window.history.replaceState(
      window.history.state,
      '',
      url.pathname + url.search + url.hash,
    );
  },
};
const noLinks: PageAllowed = () => false;
const greetings = {
  market: 'How can I help with your market?',
  vendor: 'How can I help with your business?',
};

/**
 * The room under the stage that the shell's own containers take (padding, borders and margins
 * of every ancestor), so the stage can end exactly at the bottom of the screen.
 */
function spaceBelow(element: HTMLElement) {
  let space = 0;
  for (
    let node = element.parentElement;
    node && node !== document.documentElement;
    node = node.parentElement
  ) {
    const style = window.getComputedStyle(node);
    space +=
      (parseFloat(style.paddingBottom) || 0) +
      (parseFloat(style.borderBottomWidth) || 0) +
      (parseFloat(style.marginBottom) || 0);
  }
  return space;
}

export function AssistantWorkspace({
  connection,
  allowed = noLinks,
  preferences,
}: {
  connection: AssistantConnection;
  allowed?: PageAllowed;
  preferences?: AssistantPreferences;
}) {
  const chat = useAssistantChat(connection, urlMemory, preferences);
  const stage = useRef<HTMLDivElement>(null);

  // The stage fills the screen below the shell's header, so only the transcript scrolls.
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      element.style.setProperty(
        '--assistant-stage-offset',
        `${Math.max(0, Math.round(top + spaceBelow(element)))}px`,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, []);

  return (
    <WorkspaceFrame
      className="assistant-workspace assistant-page farmstand-controls"
      headingClassName="assistant-page-heading"
      icon="book-open"
      title="Assistant"
      description="Ask about this workspace. Changes always wait for your approval."
      tabs={[]}
      value=""
      onChange={() => undefined}
    >
      <AssistantStage
        chat={chat}
        connection={connection}
        allowed={allowed}
        stageRef={stage}
      />
    </WorkspaceFrame>
  );
}

/**
 * The conversation stage: the Conversations and New chat buttons, the transcript, the single
 * composer and the Conversations side panel. The Assistant page and, on phones, the floating
 * assistant's full-height sheet both render this, so the two cannot drift apart. `onClose`
 * adds a close button at the end of the bar (the sheet).
 */
export function AssistantStage({
  chat,
  connection,
  allowed,
  stageRef,
  onClose,
  visible,
}: {
  chat: ReturnType<typeof useAssistantChat>;
  connection: AssistantConnection;
  allowed: PageAllowed;
  stageRef?: RefObject<HTMLDivElement | null>;
  onClose?: () => void;
  visible?: boolean;
}) {
  const [history, setHistory] = useState(false);
  const [kind] = useState(workspaceKind);
  const own = useRef<HTMLDivElement>(null);
  const stage = stageRef ?? own;
  const newChat = () => {
    chat.select(null);
    setHistory(false);
  };
  const suggest = (text: string) => {
    chat.setDraft(text);
    stage.current
      ?.querySelector<HTMLTextAreaElement>('textarea[name="message"]')
      ?.focus();
  };
  const title = chat.conversation?.title;

  return (
    <>
      <div className="assistant-stage" ref={stage}>
        <div className="assistant-stage-bar">
          <FarmstandButton
            variant="tertiary"
            iconOnly
            className="assistant-stage-button"
            aria-label="Conversations"
            aria-haspopup="dialog"
            onClick={() => setHistory(true)}
          >
            <PanelGlyph />
          </FarmstandButton>
          <FarmstandButton
            variant="tertiary"
            iconOnly
            className="assistant-stage-button"
            aria-label="New chat"
            disabled={chat.sending}
            onClick={newChat}
          >
            <NewChatGlyph />
          </FarmstandButton>
          {title && <p className="assistant-stage-title">{title}</p>}
          {onClose && (
            <FarmstandButton
              variant="tertiary"
              iconOnly
              className="assistant-stage-button assistant-stage-close"
              aria-label="Close assistant"
              onClick={onClose}
            >
              <CloseGlyph />
            </FarmstandButton>
          )}
        </div>
        <section className="assistant-stage-chat" aria-label="Conversation">
          <ConversationView
            layout="focus"
            visible={visible}
            chat={chat}
            financeConnection={connection}
            allowed={allowed}
            empty={
              <>
                <h2>{kind ? greetings[kind] : 'How can I help?'}</h2>
                <AssistantSuggestions kind={kind} onPick={suggest} />
              </>
            }
          />
        </section>
      </div>
      <Dialog
        drawer
        dismissOnBackdrop
        size="standard"
        open={history}
        title="Conversations"
        className="assistant-history-drawer farmstand-controls"
        onClose={() => setHistory(false)}
      >
        <div className="assistant-history">
          <FarmstandButton
            variant="secondary"
            className="assistant-history-new"
            disabled={chat.sending}
            onClick={newChat}
          >
            <NewChatGlyph />
            New chat
          </FarmstandButton>
          <ConversationList
            chat={chat}
            head={false}
            onPick={() => setHistory(false)}
          />
        </div>
      </Dialog>
    </>
  );
}

function CloseGlyph() {
  return (
    <svg
      className="assistant-stage-glyph"
      viewBox="0 0 20 20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 5l10 10M15 5L5 15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A side panel: the Farmstand icon set has no panel or menu glyph. */
function PanelGlyph() {
  return (
    <svg
      className="assistant-stage-glyph"
      viewBox="0 0 20 20"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="2.75"
        y="3.75"
        width="14.5"
        height="12.5"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M7.75 4v12" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** A pencil on a page, for a new chat: the Farmstand icon set has no compose glyph. */
function NewChatGlyph() {
  return (
    <svg
      className="assistant-stage-glyph"
      viewBox="0 0 20 20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M9.25 3.75H5.5A2.25 2.25 0 0 0 3.25 6v8.5a2.25 2.25 0 0 0 2.25 2.25H14a2.25 2.25 0 0 0 2.25-2.25v-3.75"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="m9 11 .5-2.5 5.6-5.6a1.4 1.4 0 0 1 2 2L11.5 10.5 9 11Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
