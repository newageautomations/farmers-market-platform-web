import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantAction } from '@market/api';
import {
  ActionPreview,
  type AutomaticFollowUp,
} from '../apps/admin/src/assistant/ActionPreview';
import {
  useAssistantChat,
  type ChatBinding,
} from '../apps/admin/src/assistant/useAssistantChat';

const pending = {
  id: 'a1',
  tool: 'market.schedule.save',
  status: 'pending',
  previewHash: 'hash-1',
  expiresAt: '2099-01-01T00:00:00Z',
  outcomeCode: null,
  result: null,
  preview: { title: 'Add repeating schedule', effect: 'Saves it.', fields: [] },
} as unknown as AssistantAction;
const automatic = {
  ...pending,
  status: 'succeeded',
  previewHash: null,
  approvedBy: 'automatic',
  automaticMode: 'auto',
  canChangeBack: true,
} as unknown as AssistantAction;

function stubBackend() {
  const sends: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: { input: Record<string, unknown> };
    };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)![1]!;
    if (operation === 'SendAssistantMessage') sends.push(body.variables.input);
    const decision = (status: string) => ({
      status,
      action: { ...pending, previewHash: null, status: status.toLowerCase() },
    });
    const data: Record<string, unknown> = {
      AssistantModelCatalog: {
        assistantModelCatalog: {
          defaultModel: 'haiku',
          synthetic: true,
          models: [
            {
              id: 'haiku',
              apiModel: 'x',
              label: 'Haiku',
              description: '',
              defaultEffort: 'low',
              enabled: true,
              efforts: ['low'],
              rateId: 1,
              pricing: null,
              multiplier: 1,
            },
          ],
        },
      },
      AssistantConversations: {
        assistantConversations: { items: [], nextCursor: null },
      },
      AssistantConversation: {
        assistantConversation: {
          id: 'c1',
          title: 'Schedule',
          hasEarlier: false,
          activeRunId: null,
          messages: [],
        },
      },
      SendAssistantMessage: {
        sendAssistantMessage: {
          status: 'COMPLETED',
          code: null,
          conversationId: 'c1',
          runId: 'r1',
          messages: [],
        },
      },
      ApproveAssistantAction: { approveAssistantAction: decision('SUCCEEDED') },
      RejectAssistantAction: { rejectAssistantAction: decision('REJECTED') },
    };
    return new Response(JSON.stringify({ data: data[operation] ?? {} }), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return sends;
}
afterEach(() => vi.unstubAllGlobals());

const memory = { initial: () => 'c1', remember: () => undefined };
const connection = {
  endpoint: 'http://localhost:3000/admin-api',
  channelToken: 'token',
};
async function openChat(binding?: ChatBinding) {
  const hook = renderHook(() =>
    useAssistantChat(connection, memory, undefined, binding),
  );
  await waitFor(() => {
    expect(hook.result.current.selected).toBeTruthy();
    expect(hook.result.current.conversation).toBeTruthy();
  });
  return hook;
}

describe('the Assistant speaks after a decision', () => {
  it.each([true, false])(
    'starts one follow-up turn without a user message (approved: %s)',
    async (approve) => {
      const sends = stubBackend();
      const { result } = await openChat();
      await act(async () => {
        await result.current.decide(pending, approve);
      });
      await waitFor(() => expect(sends).toHaveLength(1));
      expect(sends[0]).toMatchObject({
        conversationId: 'c1',
        text: '',
        continueActionId: 'a1',
      });
      await waitFor(() => expect(result.current.sending).toBe(false));
      expect(sends).toHaveLength(1);
    },
  );
  it.each([{ websiteId: '7' }, { continues: false }])(
    'does not in an editor (%o)',
    async (binding) => {
      const sends = stubBackend();
      const { result } = await openChat(binding);
      await act(async () => {
        await result.current.decide(pending, true);
      });
      expect(result.current.sending).toBe(false);
      expect(sends).toHaveLength(0);
    },
  );
});

describe('a change that ran on its own', () => {
  const show = (action: AssistantAction, over: Partial<AutomaticFollowUp>) => {
    const followUp = {
      changeBack: vi.fn(),
      report: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      ...over,
    } as AutomaticFollowUp;
    render(
      <ActionPreview
        action={action}
        deciding={null}
        confirmation={undefined}
        onDecide={() => undefined}
        onCheck={() => undefined}
        followUp={followUp}
      />,
    );
    return followUp;
  };
  it('changes back at once, without another card', async () => {
    const followUp = show(automatic, {
      changeBack: vi.fn(async () => ({
        ...pending,
        id: 'a2',
        status: 'succeeded',
        previewHash: null,
      })),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change it back' }));
    await screen.findByText('Changed back.');
    expect(followUp.approve).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change it back' })).toBeNull();
  });
  it('still shows it as changed back after a reload', () => {
    show({ ...automatic, canChangeBack: false, changedBack: true }, {});
    expect(screen.getByText('Changed back.')).toBeTruthy();
    expect(screen.queryByText(/no automatic way/)).toBeNull();
  });
  it('confirms a report was sent', async () => {
    show(automatic, {
      report: vi.fn(async () => ({
        ...automatic,
        reportedAt: '2026-12-22T00:00:00Z',
      })),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
    await screen.findByText('Your report has been sent.');
  });
});
