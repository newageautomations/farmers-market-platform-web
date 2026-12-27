import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantWorkspace } from '../apps/admin/src/assistant/AssistantWorkspace';
import { assistantSuggestions } from '../apps/admin/src/assistant/AssistantSuggestions';

type Call = { operation: string; variables: Record<string, unknown> };
const catalog = {
  defaultModel: 'sonnet',
  synthetic: true,
  models: [
    {
      id: 'haiku',
      apiModel: 'claude-haiku-5-5',
      label: 'Claude Haiku 5.5',
      description: 'Fast and lowest cost',
      defaultEffort: 'low',
    },
    {
      id: 'sonnet',
      apiModel: 'claude-sonnet-5-5',
      label: 'Claude Sonnet 5.5',
      description: 'Balanced and recommended',
      defaultEffort: 'medium',
    },
    {
      id: 'opus',
      apiModel: 'claude-opus-5-5',
      label: 'Claude Opus 5.5',
      description: 'Most capable and highest cost',
      defaultEffort: 'medium',
    },
  ].map((model) => ({
    ...model,
    enabled: true,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    rateId: 2,
    pricing: null,
    multiplier: 4,
  })),
};
const hostile =
  '<a href="https://evil.test/x">click</a> **bold** [link](https://evil.test/y)';
const conversation = {
  id: 'c1',
  title: 'list invoices',
  hasEarlier: false,
  activeRunId: null,
  messages: [
    {
      id: 'm1',
      seq: 1,
      role: 'user',
      text: 'list invoices',
      createdAt: '2026-12-02T10:00:00Z',
      toolName: null,
      toolOutcome: null,
      data: null,
      action: null,
    },
    {
      id: 'm2',
      seq: 2,
      role: 'tool',
      text: 'market.invoices.list returned 1 record(s).',
      createdAt: '2026-12-02T10:00:01Z',
      toolName: 'market.invoices.list',
      toolOutcome: 'SUCCEEDED',
      data: [{ id: '195', status: 'OPEN', totalMinor: 1200 }],
      action: null,
    },
    {
      id: 'm3',
      seq: 3,
      role: 'tool',
      text: 'Create a draft product is waiting for your approval.',
      createdAt: '2026-12-02T10:00:02Z',
      toolName: 'vendor.product.createDraft',
      toolOutcome: 'APPROVAL_REQUIRED',
      data: null,
      action: {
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
      },
    },
    {
      id: 'm4',
      seq: 4,
      role: 'assistant',
      text: hostile,
      createdAt: '2026-12-02T10:00:03Z',
      toolName: null,
      toolOutcome: null,
      data: null,
      action: null,
    },
  ],
};

function stubBackend({ canBuy = false, insufficient = false } = {}) {
  const calls: Call[] = [];
  let listed = false;
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)![1]!;
    calls.push({ operation, variables: body.variables });
    const data: Record<string, unknown> = {
      AssistantModelCatalog: { assistantModelCatalog: catalog },
      OwnAiCreditOffers: {
        ownEmailCreditOffers: {
          canManage: true,
          canPurchase: canBuy,
          packages: canBuy
            ? [
                {
                  id: '100',
                  name: 'TEST AI Pack',
                  description: 'Synthetic test pack',
                  quantity: 1,
                  amount: 100,
                  currency: 'USD',
                  revision: 2,
                },
              ]
            : [],
        },
      },
      OwnAiCreditPurchases: {
        ownEmailCreditPurchases: { total: 0, items: [] },
      },
      StartAiCreditPurchase: {
        startEmailCreditPurchase: {
          reference: 'test-reference',
          state: 'PROCESSING',
          url: null,
        },
      },
      AssistantCreditBalance: {
        assistantCreditBalance: {
          config: true,
          available: listed ? 750 : 1000,
          allowance: 1000,
          consumed: listed ? 250 : 0,
          reserved: 0,
          purchased: 0,
          periodStart: '2026-12-01T00:00:00Z',
          periodEnd: '2027-01-01T00:00:00Z',
          rateId: 1,
          recent: listed
            ? [
                {
                  charged: 250,
                  reserved: 700,
                  status: 'SETTLED',
                  createdAt: '2026-12-02T10:00:00Z',
                  rateId: 1,
                },
              ]
            : [],
        },
      },
      AssistantConversations: {
        assistantConversations: {
          items: listed
            ? [
                {
                  id: 'c1',
                  title: 'list invoices',
                  createdAt: '2026-12-02T10:00:00Z',
                  updatedAt: '2026-12-02T10:00:03Z',
                },
              ]
            : [],
          nextCursor: null,
        },
      },
      CreateAssistantConversation: {
        createAssistantConversation: {
          id: 'c1',
          title: 'New conversation',
          createdAt: '2026-12-02T10:00:00Z',
          updatedAt: '2026-12-02T10:00:00Z',
        },
      },
      SendAssistantMessage: {
        sendAssistantMessage: {
          status: insufficient ? 'INSUFFICIENT_CREDITS' : 'APPROVAL_REQUIRED',
          code: null,
          conversationId: 'c1',
          runId: 'r1',
          messages: [],
        },
      },
      AssistantConversation: { assistantConversation: conversation },
      ApproveAssistantAction: {
        approveAssistantAction: {
          status: 'SUCCEEDED',
          action: { ...conversation.messages[2]!.action, status: 'succeeded' },
        },
      },
    };
    if (operation === 'SendAssistantMessage') listed = true;
    return new Response(JSON.stringify({ data: data[operation] }), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('P03 assistant page', () => {
  it('sends a message, renders the transcript as plain text and approves with the server hash', async () => {
    const calls = stubBackend();
    const { container } = render(
      <AssistantWorkspace
        connection={{
          endpoint: 'http://localhost:3000/admin-api',
          channelToken: 'vendor-token',
        }}
      />,
    );
    // Owner review, December 2026: the title is for screen readers only, and the page shows
    // no AI credit or pricing disclosure and no model description.
    expect(screen.getByRole('heading', { level: 1, name: 'Assistant' })).toBe(
      container.querySelector('.assistant-page-heading h1'),
    );
    await screen.findByLabelText('Model');
    expect(screen.queryByText(/AI credits available/)).toBeNull();
    expect(screen.queryByText(/pricing/i)).toBeNull();
    expect(screen.queryByText(/Fast and lowest cost/)).toBeNull();
    expect(screen.queryByText(/Balanced and recommended/)).toBeNull();
    // Conversations open in a side panel; New chat sits beside its button.
    expect(screen.queryByRole('dialog', { name: 'Conversations' })).toBeNull();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Conversations' }));
    const panel = await screen.findByRole('dialog', { name: 'Conversations' });
    await within(panel).findByText('No conversations yet.');
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Conversations' }),
      ).toBeNull(),
    );
    // The composer is one line at rest and opens when the message box takes focus.
    const composer = container.querySelector('form.assistant-composer')!;
    expect(composer).not.toHaveClass('is-open');
    fireEvent.focus(screen.getByLabelText('Message'));
    expect(composer).toHaveClass('is-open');
    fireEvent.change(screen.getByLabelText('Model'), {
      target: { value: 'haiku' },
    });
    // The slider sits behind the "Effort: …" toggle; Max is never offered, so End is Extra High.
    fireEvent.click(screen.getByRole('button', { name: /^Effort:/ }));
    const effort = screen.getByRole('slider', { name: 'Reasoning effort' });
    expect(effort).toHaveAttribute('aria-valuetext', 'Low');
    fireEvent.keyDown(effort, { key: 'End' });
    expect(effort).toHaveAttribute('aria-valuetext', 'Extra High');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'list invoices' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const bold = await screen.findByText('bold', { selector: 'strong' });
    expect(bold.closest('p')).toHaveTextContent(hostile.replaceAll('**', ''));
    expect(screen.queryByText(/AI credits available/)).toBeNull();
    // The sent conversation is listed in the side panel; choosing it closes the panel.
    fireEvent.click(screen.getByRole('button', { name: 'Conversations' }));
    const listed = await screen.findByRole('dialog', { name: 'Conversations' });
    fireEvent.click(
      await within(listed).findByRole('button', { name: /list invoices/ }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Conversations' }),
      ).toBeNull(),
    );
    const send = calls.find((c) => c.operation === 'SendAssistantMessage')!;
    expect(send.variables).toMatchObject({
      input: {
        conversationId: 'c1',
        text: 'list invoices',
        model: 'haiku',
        effort: 'xhigh',
      },
    });
    // Light formatting only (bold here): HTML and links stay plain text.
    expect(container.querySelector('a[href^="https://evil.test"]')).toBeNull();
    expect(bold.closest('p')!.children).toHaveLength(1);
    // The open conversation is kept in the URL, not browser storage.
    expect(
      new URLSearchParams(window.location.search).get('conversation'),
    ).toBe('c1');
    // Projected records render as label/value text.
    expect(screen.getByText('Show 1 record(s)')).toBeTruthy();
    expect(screen.getByText('totalMinor')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(
        calls.find((c) => c.operation === 'ApproveAssistantAction')?.variables,
      ).toEqual({ id: 'a1', previewHash: 'server-hash-1' }),
    );
    expect(screen.getAllByText('list invoices').length).toBeGreaterThan(0);
  });
});

const openId = '00000000-0000-4000-8000-000000000001';
const connection = {
  endpoint: 'http://localhost:3000/admin-api',
  channelToken: 'vendor-token',
};

describe('P06 TEST AI credit checkout', () => {
  it.each([false, true])(
    'offers explicit checkout after an insufficient balance only when available (%s)',
    async (canBuy) => {
      const calls = stubBackend({ canBuy, insufficient: true });
      render(
        <AssistantWorkspace
          connection={connection}
          allowed={(path) => path === '/vendor/billing'}
        />,
      );
      await screen.findByLabelText('Model');
      fireEvent.change(screen.getByLabelText('Message'), {
        target: { value: 'Help me with products' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByText(/below the amount required/);
      await waitFor(() =>
        expect(
          calls.some((call) => call.operation === 'OwnAiCreditOffers'),
        ).toBe(true),
      );
      expect(
        calls.some((call) => call.operation === 'StartAiCreditPurchase'),
      ).toBe(false);
      if (!canBuy) {
        expect(
          screen.queryByRole('button', { name: 'Buy AI credits' }),
        ).toBeNull();
        return;
      }
      fireEvent.click(
        await screen.findByRole('button', { name: 'Buy AI credits' }),
      );
      await screen.findByText(/Stripe TEST checkout/);
      fireEvent.click(
        await screen.findByRole('radio', { name: /TEST AI Pack/ }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Continue to payment' }),
      );
      await screen.findByText(/payment is being checked/);
      const purchase = calls.find(
        (call) => call.operation === 'StartAiCreditPurchase',
      );
      expect(purchase?.variables).toEqual({
        input: {
          packageId: '100',
          packageRevision: 2,
          requestKey: expect.any(String),
        },
      });
    },
  );
});
const preview = {
  title: 'Create a draft product',
  effect: 'Adds one unpublished product to your catalog.',
  fields: [
    { label: 'Product name', value: 'Strawberry jam' },
    { label: 'Visibility', value: 'Unpublished draft (disabled)' },
  ],
};
const draftAction = {
  id: 'a9',
  tool: 'vendor.product.createDraft',
  status: 'pending',
  previewHash: 'server-hash-9',
  expiresAt: '2026-12-02T10:15:00Z',
  outcomeCode: null,
  result: null,
  preview,
};
function toolMessage(over: Record<string, unknown>) {
  return {
    id: 't1',
    seq: 1,
    role: 'tool',
    text: 'Create a draft product is waiting for your approval.',
    createdAt: '2026-12-02T10:00:00Z',
    toolName: 'vendor.product.createDraft',
    toolOutcome: 'APPROVAL_REQUIRED',
    data: null,
    action: null,
    ...over,
  };
}

/** Opens one saved conversation; `approve`/`reject` decide what the decision calls do. */
function open(
  message: () => Record<string, unknown>,
  decisions: Record<string, () => Response> = {},
) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)![1]!;
    calls.push({ operation, variables: body.variables });
    if (decisions[operation]) return decisions[operation]!();
    return json({
      data:
        operation === 'AssistantConversation'
          ? {
              assistantConversation: {
                id: openId,
                title: 'Saved',
                hasEarlier: false,
                activeRunId: null,
                messages: [message()],
              },
            }
          : { assistantConversations: { items: [], nextCursor: null } },
    });
  });
  window.history.replaceState(
    null,
    '',
    `/vendor/assistant?conversation=${openId}`,
  );
  const view = render(<AssistantWorkspace connection={connection} />);
  return { calls, ...view };
}
function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
  });
}
const operations = (calls: Call[], name: string) =>
  calls.filter((c) => c.operation === name);

describe('P04 assistant workflows', () => {
  it('shows server invoice rows with links built only from in-app routes', async () => {
    const row = {
      id: '301',
      vendorName: '<a href="https://evil.test">Orchard</a>',
      status: 'OPEN',
      billingStatus: 'PAST_DUE',
      overdue: true,
      totalMinor: 4500,
      paidMinor: 0,
      outstandingMinor: 4500,
      currency: 'USD',
      dueAt: '2026-06-01T12:00:00.000Z',
      occurrenceId: 77,
    };
    const { container } = open(() =>
      toolMessage({
        text: '1 overdue invoice, $45.00 outstanding.',
        toolName: 'market.invoices.list',
        toolOutcome: 'SUCCEEDED',
        data: {
          view: 'overdue',
          invoices: [
            row,
            {
              ...row,
              id: '302',
              vendorName: '',
              billingStatus: 'DRAFT',
              outstandingMinor: null,
              dueAt: null,
              occurrenceId: 'https://evil.test',
            },
            { ...row, id: 'javascript:alert(1)' },
          ],
        },
      }),
    );
    await screen.findByRole('table', { name: 'Vendor invoices' });
    expect(screen.getByText(row.vendorName)).toBeTruthy();
    expect(screen.getByText('No due date')).toBeTruthy();
    expect(screen.getByText('Not issued')).toBeTruthy();
    expect(screen.getByText('Name not recorded')).toBeTruthy();
    expect(screen.getByText('Past Due')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(
      [...container.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    ).toEqual([
      '/market/finances/invoices?occurrence=77',
      '/market/finances/invoices?occurrence=all&status=PAST_DUE',
    ]);
  });

  it('declines a preview without approving and shows that nothing was created', async () => {
    let status = 'pending';
    const { calls } = open(
      () =>
        toolMessage({
          action: {
            ...draftAction,
            status,
            previewHash: status === 'pending' ? 'server-hash-9' : null,
          },
        }),
      {
        RejectAssistantAction: () => {
          status = 'rejected';
          return json({
            data: {
              rejectAssistantAction: { status: 'REJECTED', action: null },
            },
          });
        },
      },
    );
    await screen.findByText('Unpublished draft (disabled)');
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await screen.findByText('Declined. Nothing was created.');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(operations(calls, 'ApproveAssistantAction')).toHaveLength(0);
  });

  it('approves with the server hash and links only to a confirmed unpublished draft', async () => {
    let action: Record<string, unknown> = draftAction;
    const { calls, container } = open(() => toolMessage({ action }), {
      ApproveAssistantAction: () => {
        action = {
          ...draftAction,
          status: 'succeeded',
          previewHash: null,
          result: {
            id: '501',
            enabled: false,
            name: 'Strawberry jam',
            slug: 'strawberry-jam-2',
            url: 'https://evil.test',
          },
        };
        return json({
          data: { approveAssistantAction: { status: 'SUCCEEDED', action } },
        });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const link = await screen.findByRole('link', {
      name: 'Open draft product',
    });
    expect(link.getAttribute('href')).toBe('/vendor/products/501/setup');
    expect(screen.getByText(/URL slug “strawberry-jam-2”/)).toBeTruthy();
    expect(container.querySelector('a[href^="https://evil.test"]')).toBeNull();
    expect(operations(calls, 'ApproveAssistantAction')[0]!.variables).toEqual({
      id: 'a9',
      previewHash: 'server-hash-9',
    });
  });

  it.each([
    ['an enabled product', { id: '501', enabled: true }],
    ['a non-numeric id', { id: '../../admin', enabled: false }],
  ])('offers no product link for %s', async (_label, result) => {
    open(() =>
      toolMessage({
        action: {
          ...draftAction,
          status: 'succeeded',
          previewHash: null,
          result,
        },
      }),
    );
    await screen.findByText('Approved');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    [
      'a lost response',
      () => {
        throw new TypeError('connection reset');
      },
    ],
    [
      'an uncertain decision',
      () =>
        json({
          data: {
            approveAssistantAction: { status: 'UNCERTAIN', action: null },
          },
        }),
    ],
  ])(
    'never prepares the write again after %s and asks for a status check',
    async (_label, approve) => {
      const { calls } = open(() => toolMessage({ action: draftAction }), {
        ApproveAssistantAction: approve,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
      await screen.findByText('Result not confirmed');
      expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
      expect(
        screen
          .getByRole('link', { name: 'Open Products' })
          .getAttribute('href'),
      ).toBe('/vendor/products');
      fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
      await screen.findByText(/cannot apply it twice/);
      expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
      expect(operations(calls, 'ApproveAssistantAction')).toHaveLength(1);
      expect(operations(calls, 'SendAssistantMessage')).toHaveLength(0);
    },
  );

  it('explains a stale or refused approval without a stack trace', async () => {
    open(() => toolMessage({ action: draftAction }), {
      ApproveAssistantAction: () =>
        json({
          errors: [
            {
              message: 'secret internal detail\n at Service.run',
              extensions: { code: 'FORBIDDEN' },
            },
          ],
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await screen.findByText(/This request can no longer be used/);
    expect(screen.queryByText(/secret internal detail/)).toBeNull();
    expect(screen.queryByText('Result not confirmed')).toBeNull();
  });

  it.each([
    ['expired', null, 'This preview can no longer be approved.'],
    ['failed', 'VALIDATION_FAILED', 'Validation rejected these details.'],
  ])('explains an %s preview', async (status, outcomeCode, text) => {
    open(() =>
      toolMessage({
        action: { ...draftAction, status, outcomeCode, previewHash: null },
      }),
    );
    await screen.findByText(new RegExp(text));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('Assistant page suggestions (owner review, December 2026)', () => {
  it.each([
    ['vendor', '/vendor/assistant'],
    ['market', '/market/assistant'],
  ] as const)(
    'shows one of eight %s suggestions and puts it in the composer',
    async (kind, path) => {
      stubBackend();
      window.history.replaceState(null, '', path);
      const { container } = render(
        <AssistantWorkspace connection={connection} />,
      );
      const list = assistantSuggestions[kind];
      expect(new Set(list).size).toBe(8);
      await screen.findByLabelText('Model');
      const shown = () =>
        container.querySelector('.assistant-suggestion-text')!.textContent!;
      const first = shown();
      expect(list).toContain(first);
      expect(
        container.querySelectorAll('.assistant-suggestion-text'),
      ).toHaveLength(1);
      fireEvent.click(
        screen.getByRole('button', { name: 'Another suggestion' }),
      );
      expect(shown()).not.toBe(first);
      expect(list).toContain(shown());
      const picked = shown();
      fireEvent.click(screen.getByRole('button', { name: picked }));
      expect(screen.getByLabelText('Message')).toHaveValue(picked);
      // Text in the box keeps the composer open; nothing was sent.
      expect(container.querySelector('form.assistant-composer')).toHaveClass(
        'is-open',
      );
    },
  );
});
