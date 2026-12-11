import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { AdminShell } from '../apps/admin/src/AdminShell';
import { AssistantLauncher } from '../apps/admin/src/assistant/AssistantLauncher';
import { AssistantWorkspace } from '../apps/admin/src/assistant/AssistantWorkspace';
import { createAssistantPreferences } from '../apps/admin/src/assistant/preferences';
import { usePublishEditorContext } from '../apps/admin/src/assistant/editor-context';
import { currentPageContext } from '../apps/admin/src/assistant/page-context';
import { fixtureContexts } from '../apps/admin/src/FixtureAdmin';

type Call = {
  operation: string;
  variables: Record<string, unknown>;
  token: string | null;
};
const at = '2026-12-02T10:00:00Z';
const action = {
  id: 'a1',
  tool: 'vendor.product.createDraft',
  status: 'pending',
  previewHash: 'server-hash-1',
  expiresAt: '2026-12-02T10:15:00Z',
  outcomeCode: null,
  result: null,
  preview: {
    title: 'Create a draft product',
    effect: 'Adds a disabled draft product.',
    fields: [{ label: 'Name', value: 'Heirloom tomatoes' }],
  },
};
const message = (id: string, role: string, text: string, extra = {}) => ({
  id,
  seq: Number(id.slice(1)),
  role,
  text,
  createdAt: at,
  toolName: null,
  toolOutcome: null,
  data: null,
  action: null,
  ...extra,
});
const sources = {
  sources: [
    {
      id: 'vendor.products.drafts',
      version: 1,
      title: 'Product drafts with the assistant',
      reviewed: '2026-12-02',
      pages: [
        'vendor.products',
        'javascript:alert(1)',
        'https://evil.test/',
        '/platform/tenants',
      ],
    },
  ],
};
const messages = [
  message('m1', 'user', 'How do I add a product?'),
  message('m2', 'assistant', 'Use Add product.', { data: sources }),
  message(
    'm3',
    'tool',
    'Create a draft product is waiting for your approval.',
    {
      toolName: 'vendor.product.createDraft',
      toolOutcome: 'APPROVAL_REQUIRED',
      action,
    },
  ),
];

function stubBackend({
  available = true,
  decision = 'SUCCEEDED',
}: { available?: boolean; decision?: string } = {}) {
  const calls: Call[] = [];
  const state = { denied: false, sent: false };
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      query?: string;
      variables: Record<string, unknown>;
    };
    const operation =
      /(?:query|mutation)\s+(\w+)/.exec(body.query ?? '')?.[1] ?? '';
    calls.push({
      operation,
      variables: body.variables,
      token: new Headers(init?.headers).get('vendure-token'),
    });
    const summary = {
      id: 'c1',
      title: 'products',
      createdAt: at,
      updatedAt: at,
    };
    const data: Record<string, unknown> = {
      AssistantAvailability: { assistantAvailability: available },
      AssistantModelCatalog: {
        assistantModelCatalog: {
          defaultModel: 'sonnet',
          synthetic: true,
          models: [
            {
              id: 'haiku',
              apiModel: 'claude-haiku-5-5',
              label: 'Claude Haiku 5.5',
              description: 'Fast and lowest cost',
              enabled: true,
              efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
              defaultEffort: 'low',
              pricing: null,
            },
            {
              id: 'sonnet',
              apiModel: 'claude-sonnet-5-5',
              label: 'Claude Sonnet 5.5',
              description: 'Balanced and recommended',
              enabled: true,
              efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
              defaultEffort: 'medium',
              pricing: null,
            },
          ],
        },
      },
      AssistantCreditBalance: {
        assistantCreditBalance: {
          config: true,
          available: 1000,
          allowance: 1000,
          purchased: 0,
          reserved: 0,
          recent: [],
        },
      },
      AssistantConversations: {
        assistantConversations: {
          items: state.sent ? [summary] : [],
          nextCursor: null,
        },
      },
      CreateAssistantConversation: { createAssistantConversation: summary },
      SendAssistantMessage: {
        sendAssistantMessage: {
          status: 'COMPLETED',
          code: null,
          conversationId: 'c1',
          runId: 'r1',
          messages: [],
        },
      },
      AssistantConversation: {
        assistantConversation: {
          id: 'c1',
          title: 'products',
          hasEarlier: false,
          activeRunId: null,
          messages,
        },
      },
      ApproveAssistantAction: {
        approveAssistantAction: { status: decision, action: null },
      },
    };
    if (operation === 'SendAssistantMessage') state.sent = true;
    const known = !state.denied && operation in data;
    return new Response(
      JSON.stringify(
        known
          ? { data: data[operation] }
          : {
              errors: [
                { message: 'denied', extensions: { code: 'FORBIDDEN' } },
              ],
            },
      ),
      { headers: { 'Content-Type': 'application/json' } },
    );
  });
  return { calls, state };
}
const connection = {
  endpoint: 'http://localhost:3000/admin-api',
  channelToken: 'vendor-token',
};
function panel(props: Partial<ComponentProps<typeof AssistantLauncher>> = {}) {
  return (
    <AssistantLauncher
      connection={connection}
      page="/vendor/assistant"
      path="/vendor/products"
      allowed={() => true}
      navigate={() => undefined}
      {...props}
    />
  );
}
const open = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Open assistant' }));
async function say(text: string) {
  await screen.findByLabelText('Model');
  fireEvent.change(screen.getByLabelText('Message'), {
    target: { value: text },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  });
  await screen.findByText('Use Add product.');
}
const sent = (calls: Call[]) =>
  calls
    .filter((call) => call.operation === 'SendAssistantMessage')
    .map((call) => call.variables.input as Record<string, unknown>);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('P05 page context', () => {
  it('describes only the open path, the invoice date selection and a mounted editor', () => {
    window.history.replaceState(
      null,
      '',
      '/vendor/products/12?token=secret&q=private',
    );
    expect(currentPageContext()).toEqual({ route: '/vendor/products/12' });
    window.history.replaceState(
      null,
      '',
      '/market/finances/invoices?occurrence=7&status=PAST_DUE',
    );
    expect(currentPageContext()).toEqual({
      route: '/market/finances/invoices',
      occurrence: '7',
    });
    window.history.replaceState(
      null,
      '',
      '/market/finances/invoices?occurrence=all',
    );
    expect(currentPageContext()).toEqual({
      route: '/market/finances/invoices',
    });
    window.history.replaceState(null, '', '/vendor/products/a%20b');
    expect(currentPageContext()).toBeUndefined();

    function Editor({ element }: { element: string }) {
      usePublishEditorContext({
        type: 'vendor-storefront',
        template: 'unknown-theme',
        elementId: element,
        unsaved: true,
      });
      return null;
    }
    window.history.replaceState(null, '', '/vendor/storefront');
    const view = render(<Editor element="harvest:hero" />);
    expect(currentPageContext()?.editor).toEqual({
      type: 'vendor-storefront',
      elementId: 'harvest:hero',
      unsaved: true,
    });
    view.rerender(<Editor element="Our private story text" />);
    expect(currentPageContext()?.editor).toEqual({
      type: 'vendor-storefront',
      unsaved: true,
    });
    view.unmount();
    expect(currentPageContext()).toEqual({ route: '/vendor/storefront' });
  });
});

describe('P05 floating assistant', () => {
  it('shares selections and the send lock with the full page in the same workspace', async () => {
    stubBackend();
    const preferences = createAssistantPreferences();
    const view = render(panel({ preferences }));
    open();
    fireEvent.change(await screen.findByLabelText('Model'), {
      target: { value: 'haiku' },
    });
    const effort = () =>
      screen.getByRole('slider', { name: 'Reasoning effort' });
    // The slider sits behind the "Effort: …" toggle, which a new mount shows closed.
    const effortToggle = () => screen.getByRole('button', { name: /^Effort:/ });
    fireEvent.click(effortToggle());
    // Low (Haiku's default) -> Medium -> High.
    fireEvent.keyDown(effort(), { key: 'ArrowRight' });
    fireEvent.keyDown(effort(), { key: 'ArrowRight' });
    view.rerender(
      <AssistantWorkspace connection={connection} preferences={preferences} />,
    );
    expect(await screen.findByLabelText('Model')).toHaveValue('haiku');
    expect(effortToggle()).toHaveTextContent('Effort: High');
    fireEvent.click(effortToggle());
    expect(effort()).toHaveAttribute('aria-valuetext', 'High');
    act(() => {
      preferences.begin();
    });
    // The lock disables the toggle and closes the slider.
    expect(effortToggle()).toBeDisabled();
    expect(
      screen.queryByRole('slider', { name: 'Reasoning effort' }),
    ).toBeNull();
    act(() => preferences.finish());
    expect(effortToggle()).toBeEnabled();
    fireEvent.click(effortToggle());
    expect(effort()).not.toHaveAttribute('aria-disabled');
    view.rerender(
      <AssistantWorkspace
        connection={connection}
        preferences={createAssistantPreferences()}
      />,
    );
    expect(screen.getByLabelText('Model')).toHaveValue('sonnet');
  });

  it('reads nothing until opened, sends the page open at that moment and stores nothing in the browser', async () => {
    const { calls } = stubBackend();
    window.history.replaceState(null, '', '/vendor/products');
    render(panel());
    expect(calls).toEqual([]);
    open();
    await screen.findByLabelText('Message');
    await say('How do I add a product?');
    window.history.replaceState(null, '', '/vendor/markets');
    await say('What page am I on?');
    expect(sent(calls).map((input) => input.context)).toEqual([
      { route: '/vendor/products' },
      { route: '/vendor/markets' },
    ]);
    expect(sent(calls)[1]!.conversationId).toBe('c1');
    expect(
      calls.filter((c) => c.operation === 'CreateAssistantConversation'),
    ).toHaveLength(1);
    expect(window.location.search).toBe('');
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it('keeps one conversation across minimize and reopen and links it to the full page', async () => {
    const { calls } = stubBackend();
    const navigate = vi.fn();
    const view = render(panel({ navigate }));
    open();
    await screen.findByLabelText('Message');
    await say('How do I add a product?');
    fireEvent.click(screen.getByRole('button', { name: 'Minimize assistant' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const reads = () =>
      calls.filter((c) => c.operation === 'AssistantConversation').length;
    const before = reads();
    open();
    await waitFor(() => expect(reads()).toBe(before + 1));
    const link = screen.getByRole('link', { name: 'Open full assistant' });
    expect(link).toHaveAttribute('href', '/vendor/assistant?conversation=c1');
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith('/vendor/assistant?conversation=c1');
    view.rerender(panel({ navigate, path: '/vendor/assistant' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open assistant' })).toBeNull();
  });

  it('links guidance only to known allowed pages and honors unsaved-change guards', async () => {
    stubBackend();
    const navigate = vi.fn();
    const view = render(panel({ navigate, allowed: () => false }));
    open();
    await screen.findByLabelText('Message');
    await say('How do I add a product?');
    expect(
      screen.getByText(/Related Farmerlane guidance: Product drafts/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Products & Inventory' }),
    ).toBeNull();
    view.rerender(panel({ navigate }));
    const dialog = screen.getByRole('dialog', { name: 'Assistant' });
    expect(
      within(dialog)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      '/vendor/assistant?conversation=c1',
      '/vendor/billing',
      '/vendor/products',
    ]);
    const guard = (event: Event) => event.preventDefault();
    window.addEventListener('vendor:before-navigate', guard);
    fireEvent.click(screen.getByRole('link', { name: 'Products & Inventory' }));
    window.removeEventListener('vendor:before-navigate', guard);
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Products & Inventory' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/vendor/products');
  });

  it.each([
    ['ALREADY_COMPLETED', /already completed\. Nothing was repeated/],
    ['UNCERTAIN', /the result is not confirmed/],
  ])(
    'approves with the shared controls and server handle (%s)',
    async (decision, shown) => {
      const { calls } = stubBackend({ decision });
      render(panel());
      open();
      await screen.findByLabelText('Message');
      await say('Create a draft product called Heirloom tomatoes');
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      });
      expect(await screen.findByText(shown)).toBeInTheDocument();
      expect(
        calls
          .filter((c) => c.operation === 'ApproveAssistantAction')
          .map((c) => c.variables),
      ).toEqual([{ id: 'a1', previewHash: 'server-hash-1' }]);
    },
  );

  it('keeps typing from page shortcuts, minimizes on Escape and drops content once access ends', async () => {
    const backend = stubBackend();
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    render(panel());
    open();
    await screen.findByLabelText('Message');
    await say('How do I add a product?');
    fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Delete' });
    fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Escape' });
    expect(shortcut).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    // Tab is let through so the shell keeps tracking keyboard use.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open assistant' }), {
      key: 'Tab',
    });
    window.removeEventListener('keydown', shortcut);
    expect(shortcut).toHaveBeenCalledOnce();
    backend.state.denied = true;
    open();
    await waitFor(() =>
      expect(screen.queryByText('Use Add product.')).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('P05 launcher eligibility in the dashboard shell', () => {
  const shell = (
    channelToken: string,
    scope: 'VENDOR' | 'MARKET' | 'PLATFORM',
  ) => (
    <AdminShell
      context={fixtureContexts[scope]}
      onLogout={() => undefined}
      documentConnection={{ ...connection, channelToken }}
    />
  );
  const asked = (calls: Call[]) =>
    calls.filter((c) => c.operation === 'AssistantAvailability').length;

  it('follows the backend gate and never appears for platform administration', async () => {
    const denied = stubBackend({ available: false });
    const first = render(shell('free-token', 'VENDOR'));
    await waitFor(() => expect(asked(denied.calls)).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByRole('button', { name: 'Open assistant' })).toBeNull();
    first.unmount();
    const platform = stubBackend();
    render(shell('platform-token', 'PLATFORM'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(asked(platform.calls)).toBe(0);
    expect(screen.queryByRole('button', { name: 'Open assistant' })).toBeNull();
  });

  it('starts empty after a workspace change and disappears with the shell', async () => {
    const { calls, state } = stubBackend();
    window.history.replaceState(null, '', '/vendor/products');
    const view = render(shell('vendor-token', 'VENDOR'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open assistant' }),
    );
    await screen.findByRole('dialog', { name: 'Assistant' });
    await say('How do I add a product?');
    state.sent = false;
    view.rerender(shell('market-token', 'MARKET'));
    expect(screen.queryByRole('dialog', { name: 'Assistant' })).toBeNull();
    expect(screen.queryByText('Use Add product.')).toBeNull();
    const before = calls.length;
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open assistant' }),
    );
    await screen.findByText('Start a conversation');
    expect(screen.queryByText('Use Add product.')).toBeNull();
    const after = calls
      .slice(before)
      .filter((c) => c.operation.startsWith('AssistantConversation'));
    expect(after.map((c) => [c.operation, c.token])).toEqual([
      ['AssistantConversations', 'market-token'],
    ]);
    view.unmount();
    expect(document.querySelector('.assistant-dock')).toBeNull();
  });
});

describe('P05 customer surfaces', () => {
  it('keeps the assistant out of the customer storefront', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
        item.isDirectory()
          ? files(join(dir, item.name))
          : /\.(ts|tsx|astro)$/.test(item.name)
            ? [join(dir, item.name)]
            : [],
      );
    const sources = files(join(process.cwd(), 'apps/storefront/src'));
    expect(sources.length).toBeGreaterThan(10);
    expect(
      sources.filter((file) =>
        /AssistantLauncher|AssistantWorkspace|createAssistantApi/.test(
          readFileSync(file, 'utf8'),
        ),
      ),
    ).toEqual([]);
  });
});
