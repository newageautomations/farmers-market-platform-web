import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { IconButton } from '@market/ui';
import { FarmstandButton, FarmstandPanel } from '@market/ui/farmstand';
import { NavigationIcon } from '../NavigationIcon';
import {
  ConversationList,
  ConversationView,
  type PageAllowed,
} from './AssistantChat';
import { useDashboardPhone } from '../market/mobile';
import { AssistantStage } from './AssistantWorkspace';
import { useEditorOpen } from './editor-context';
import type { AssistantPreferences } from './preferences';
import {
  useAssistantChat,
  type AssistantConnection,
  type ConversationMemory,
} from './useAssistantChat';
import './assistant-dock.css';

/**
 * Floating launcher and compact panel for vendor and market dashboards. The shell mounts it only
 * while the backend's assistant gate allows the active workspace, and keys it by that workspace, so
 * a switch, sign-out or new session discards everything here. It reuses the page's conversation
 * state, approval controls and results; it has no storage or execution path of its own.
 *
 * New composition: HeaderMenu is a header-anchored menu, Dialog/Drawer are modal and MobileSheet is
 * editor-only, so none can be a non-modal panel that stays open while the page is used. It is built
 * from FarmstandPanel, FarmstandButton, IconButton and the shared assistant conversation pieces.
 */
export interface AssistantLauncherProps {
  connection: AssistantConnection;
  preferences?: AssistantPreferences;
  /** This workspace's full assistant page. */
  page: '/vendor/assistant' | '/market/assistant';
  path: string;
  allowed: PageAllowed;
  /** The shell's in-app navigation. */
  navigate: (to: string) => void;
}
/** The open conversation is held in memory only; nothing about it is written to the browser. */
function sessionMemory(): ConversationMemory {
  let current: string | null = null;
  return {
    initial: () => current,
    remember: (id) => {
      current = id;
    },
  };
}
const narrow = () => window.matchMedia?.('(max-width: 640px)').matches === true;

export function AssistantLauncher(props: AssistantLauncherProps) {
  const [open, setOpen] = useState(false);
  // The conversation is not read until the panel is first opened.
  const [started, setStarted] = useState(false);
  const onFullPage = props.path === props.page;
  const visible = open && !onFullPage;
  const editorOpen = useEditorOpen();
  const panelId = useId();
  const launcher = useRef<HTMLSpanElement>(null);
  const minimize = () => {
    setOpen(false);
    queueMicrotask(() => launcher.current?.querySelector('button')?.focus());
  };
  // Page shortcuts (for example in the layout editor) must not act on keys typed here.
  const keys = (event: KeyboardEvent) => {
    // Tab still reaches the shell, which tracks keyboard use for focus styles.
    if (event.key !== 'Tab') event.stopPropagation();
    if (event.key === 'Escape' && visible) minimize();
  };
  /** Links stay in-app, honor unsaved-change guards and cross document boundaries like the shell. */
  const follow = (event: MouseEvent) => {
    const link = (event.target as Element).closest('a[href]');
    if (
      !link ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const url = new URL(link.getAttribute('href')!, window.location.origin);
    if (url.origin !== window.location.origin) return;
    if (
      !window.dispatchEvent(
        new Event('vendor:before-navigate', { cancelable: true }),
      )
    )
      return;
    if (url.pathname === props.page || narrow()) setOpen(false);
    props.navigate(url.pathname + url.search);
  };
  return (
    <div
      className={
        'assistant-dock farmstand-controls' + (editorOpen ? ' over-editor' : '')
      }
      role="presentation"
      onKeyDown={keys}
    >
      {started && (
        <Dock
          {...props}
          id={panelId}
          visible={visible}
          onMinimize={minimize}
          onClickCapture={follow}
        />
      )}
      {!onFullPage && !visible && (
        <span ref={launcher}>
          <FarmstandButton
            variant="primary"
            className="assistant-launcher"
            aria-label="Open assistant"
            aria-expanded={false}
            onClick={() => {
              setStarted(true);
              setOpen(true);
            }}
          >
            <NavigationIcon path={props.page} />
          </FarmstandButton>
        </span>
      )}
    </div>
  );
}

function Dock({
  connection,
  preferences,
  page,
  allowed,
  id,
  visible,
  onMinimize,
  onClickCapture,
}: AssistantLauncherProps & {
  id: string;
  visible: boolean;
  onMinimize: () => void;
  onClickCapture: (event: MouseEvent) => void;
}) {
  const [memory] = useState(sessionMemory);
  const chat = useAssistantChat(connection, memory, preferences);
  const [history, setHistory] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const phone = useDashboardPhone();
  useEffect(() => {
    if (!visible) return;
    // Not on a phone: focusing the box there opens the keyboard over the sheet.
    if (!phone) panel.current?.querySelector('textarea')?.focus();
    // Reopening re-reads: the conversation or an action may have moved on elsewhere.
    if (shown.current) void chat.refresh();
    shown.current = true;
    // Only visibility starts a re-read; the chat state changes on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const full = chat.activeId ? `${page}?conversation=${chat.activeId}` : page;
  // Phones: a full-height sheet that is the Assistant page's own stage, with a close button.
  if (phone)
    return (
      <div
        ref={panel}
        id={id}
        className="assistant-dock-frame assistant-dock-sheet"
        role="dialog"
        aria-label="Assistant"
        hidden={!visible}
        onClickCapture={onClickCapture}
      >
        <AssistantStage
          chat={chat}
          connection={connection}
          allowed={allowed}
          onClose={onMinimize}
          visible={visible}
        />
      </div>
    );
  return (
    <div
      ref={panel}
      id={id}
      className="assistant-dock-frame"
      role="dialog"
      aria-label="Assistant"
      hidden={!visible}
      onClickCapture={onClickCapture}
    >
      <FarmstandPanel as="section" className="assistant-dock-panel">
        <div className="assistant-dock-head">
          <h2>Assistant</h2>
          <FarmstandButton
            variant="tertiary"
            size="compact"
            aria-pressed={history}
            onClick={() => setHistory((value) => !value)}
          >
            {history ? 'Back to chat' : 'History'}
          </FarmstandButton>
          <a className="farmstand-text-action" href={full}>
            Open full assistant
          </a>
          <IconButton
            icon="minus"
            label="Minimize assistant"
            onClick={onMinimize}
          />
        </div>
        {history ? (
          <div className="assistant-dock-history">
            <ConversationList chat={chat} onPick={() => setHistory(false)} />
          </div>
        ) : (
          <div className="assistant-dock-chat">
            <ConversationView
              chat={chat}
              financeConnection={connection}
              allowed={allowed}
              rows={2}
              visible={visible}
              empty={
                <p>
                  Ask how something works, or “How does this page work?” about
                  the page you have open.
                </p>
              }
            />
          </div>
        )}
      </FarmstandPanel>
    </div>
  );
}
