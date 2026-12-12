import { FarmstandPanel } from '@market/ui/farmstand';
import { WorkspaceFrame } from '../WorkspaceFrame';
import {
  ConversationList,
  ConversationView,
  type PageAllowed,
} from './AssistantChat';
import {
  useAssistantChat,
  type AssistantConnection,
  type ConversationMemory,
} from './useAssistantChat';
import type { AssistantPreferences } from './preferences';

/**
 * Assistant page: one conversation list and one chat panel inside the shared
 * WorkspaceFrame. Every read and decision is authorised by the backend gate for the
 * active workspace; this page only renders what the backend returns. The request itself is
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
  return (
    <WorkspaceFrame
      className="assistant-workspace farmstand-controls"
      icon="book-open"
      title="Assistant"
      description="Ask about this workspace. Changes always wait for your approval."
      tabs={[]}
      value=""
      onChange={() => undefined}
    >
      <div className="assistant-layout">
        <FarmstandPanel
          as="section"
          className="assistant-history"
          aria-label="Conversations"
        >
          <ConversationList chat={chat} />
        </FarmstandPanel>
        <FarmstandPanel
          as="section"
          className="assistant-chat"
          aria-label="Conversation"
        >
          <ConversationView
            chat={chat}
            financeConnection={connection}
            allowed={allowed}
            empty={
              <p>
                Ask how something works, such as “How do I accept a vendor
                application?”. A market can ask “Which vendors have overdue
                booth invoices?”. A vendor can ask “Create a draft product
                called &quot;Heirloom tomatoes&quot;”. A draft is created only
                after you approve it, and stays unpublished.
              </p>
            }
          />
        </FarmstandPanel>
      </div>
    </WorkspaceFrame>
  );
}
