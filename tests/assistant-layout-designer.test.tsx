import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantAction, AssistantLayoutPlan } from '@market/api';
import { compileLayoutRecipe, drawingHistory, type Drawing } from '@market/ui';
import { ActionPreview } from '../apps/admin/src/assistant/ActionPreview';
import {
  LayoutProposalContext,
  type LayoutProposalHost,
} from '../apps/admin/src/assistant/layout-proposal';
import { createAssistantPreferences } from '../apps/admin/src/assistant/preferences';
import { LayoutAiDesigner } from '../apps/admin/src/market/phase14/LayoutAiDesigner';

/** P10/P11 Design with AI: the editor-side compiler, approval card and accept flow (no provider). */
const ppf = 10;
const space = (label: string) => ({
  label,
  widthFeet: 10,
  depthFeet: 10,
  spaceType: 'BOOTH',
  description: '',
  amenities: [],
  feeMinor: 0,
  currency: 'USD',
  preferredDirectoryId: null,
  managerNotes: '',
});
const booth = (id: string, x: number) => ({
  id,
  areaId: 'main',
  type: 'SPACE' as const,
  x,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  zIndex: 1,
  text: id.toUpperCase(),
  fill: '#cccccc',
});
const empty: Drawing = {
  definition: {
    pixelsPerFoot: ppf,
    areas: [{ id: 'main', name: 'Main' }],
    elements: [],
  } as unknown as Drawing['definition'],
  spaces: {},
  physicalBoothIds: {},
};
const populated: Drawing = {
  definition: {
    pixelsPerFoot: ppf,
    areas: [{ id: 'main', name: 'Main' }],
    elements: [booth('a1', 0), booth('a2', 140), booth('a3', 260)],
  } as unknown as Drawing['definition'],
  spaces: { a1: space('A1'), a2: space('A2'), a3: space('A3') },
  physicalBoothIds: { a1: 11, a2: 12, a3: 13 },
};
const plan = (
  steps: AssistantLayoutPlan['steps'],
  mode: AssistantLayoutPlan['mode'] = 'create',
  extra: Partial<AssistantLayoutPlan> = {},
): AssistantLayoutPlan => ({
  layoutId: 7,
  versionId: 70,
  expectedRevision: 3,
  pixelsPerFoot: ppf,
  mode,
  summary: 'Proposal',
  steps,
  assumptions: [],
  unsupported: [],
  scaleBasis: 'conceptual',
  removalRequested: false,
  ...extra,
});

describe('layout recipe compiler', () => {
  it('builds booth rows, catalog assets, legend and style with the editor tools', () => {
    const result = compileLayoutRecipe(
      empty,
      plan([
        {
          kind: 'boothRow',
          x: 50,
          y: 20,
          count: 3,
          widthFeet: 10,
          depthFeet: 12,
          gapFeet: 2,
          prefix: 'B',
          start: 1,
          amenities: ['electricity'],
          spaceType: 'produce',
        },
        { kind: 'asset', assetId: 'tree-oak', x: 10, y: 60 },
        { kind: 'legend', x: 80, y: 80, text: 'Saturday market' },
        { kind: 'style', preset: 'natural' },
      ]),
      { seed: '0f1e2d3c-aaaa-4bbb-8ccc-123456789abc', defaultBoothTypeId: 41 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const booths = result.drawing.definition.elements.filter(
      (e) => e.type === 'SPACE',
    );
    expect(booths.map((e) => result.drawing.spaces[e.id]!.label)).toEqual([
      'B1',
      'B2',
      'B3',
    ]);
    expect(booths[0]).toMatchObject({ width: 100, height: 120 });
    expect(result.drawing.spaces[booths[0]!.id]).toMatchObject({
      spaceType: 'produce',
      pricingCategoryId: 41,
      pricingSource: 'CATALOG',
      amenities: ['electricity'],
      widthFeet: 10,
      depthFeet: 12,
    });
    // New booths get physical identities only from SAVE_LAYOUT.
    expect(result.drawing.physicalBoothIds).toEqual({});
    const tree = result.drawing.definition.elements.find(
      (e) => e.assetId === 'tree-oak',
    );
    expect(tree?.type).toBe('IMAGE');
    expect(result.added).toHaveLength(5);
    // Deterministic per approved action: preview and applied edit match.
    const again = compileLayoutRecipe(
      empty,
      plan([{ kind: 'asset', assetId: 'tree-oak', x: 10, y: 60 }]),
      { seed: '0f1e2d3c-aaaa-4bbb-8ccc-123456789abc' },
    );
    expect(again.ok && again.added[0]).toBe('ai-0f1e2d3caaaa-1');
  });

  it('beautifies without moving, relabelling or re-identifying booths', () => {
    const result = compileLayoutRecipe(
      populated,
      plan(
        [
          { kind: 'style', preset: 'modern' },
          { kind: 'colorBooths', mode: 'uniform', fill: '#d9e5e9' },
          { kind: 'asset', assetId: 'bench', x: 5, y: 30 },
        ],
        'beautify',
      ),
      { seed: 'beautify-1' },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const id of ['a1', 'a2', 'a3']) {
      const before = populated.definition.elements.find((e) => e.id === id)!;
      const after = result.drawing.definition.elements.find(
        (e) => e.id === id,
      )!;
      expect(after).toMatchObject({
        x: before.x,
        y: before.y,
        width: before.width,
        height: before.height,
        text: before.text,
      });
      expect(after.fill).toBe('#d9e5e9');
      expect(result.drawing.spaces[id]).toEqual(populated.spaces[id]);
    }
    expect(result.drawing.physicalBoothIds).toEqual(populated.physicalBoothIds);
  });

  it('styles all booths or a selected row without changing geometry, wording or operational details', () => {
    const result = compileLayoutRecipe(
      populated,
      plan(
        [
          {
            kind: 'boothText',
            boothScope: 'all',
            textColor: '#ffffff',
            bold: true,
            textAlign: 'center',
          },
          {
            kind: 'boothText',
            ids: ['a1', 'a2'],
            fontSize: 18,
            font: 'serif',
            bold: false,
          },
        ],
        'beautify',
      ),
      { seed: 'booth-type', protectedIds: ['a1'] },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toEqual(['a1', 'a2', 'a3']);
    expect(result.drawing.definition.elements).toEqual(
      populated.definition.elements.map((e) => ({
        ...e,
        textColor: '#ffffff',
        textAlign: 'center',
        fontWeight: e.id === 'a3' ? 'bold' : 'normal',
        ...(e.id === 'a3' ? {} : { fontSize: 18, fontFamily: 'serif' }),
      })),
    );
    expect(result.drawing.spaces).toEqual(populated.spaces);
    expect(result.drawing.physicalBoothIds).toEqual(populated.physicalBoothIds);
  });

  it.each([
    { kind: 'boothText', ids: ['a1'], text: 'New wording' },
    { kind: 'boothText', ids: ['a1'], font: 'Custom' },
    { kind: 'boothText', ids: ['a1'], fontSize: 201 },
    { kind: 'boothText', ids: ['a1'], widthFeet: 12, bold: true },
    { kind: 'boothText', ids: ['a1'], boothScope: 'all', bold: true },
    { kind: 'boothText', ids: ['other-row'], textAlign: 'left' },
    { kind: 'boothText', ids: ['a1', 'a1'], textAlign: 'left' },
  ])('refuses invalid booth typography fields or scope %#', (step) => {
    expect(
      compileLayoutRecipe(populated, plan([step], 'beautify'), {
        seed: 'invalid',
      }),
    ).toMatchObject({ ok: false, step: 0 });
  });

  it('applies as one editor history entry that undo and redo restore exactly', () => {
    const result = compileLayoutRecipe(
      populated,
      plan(
        [
          { kind: 'style', preset: 'natural' },
          { kind: 'asset', assetId: 'tree-oak', x: 5, y: 30 },
          { kind: 'legend', x: 40, y: 40 },
        ],
        'beautify',
      ),
      { seed: 'undo-1' },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const start = { present: populated, past: [], future: [] };
    const applied = drawingHistory(start, {
      type: 'EDIT',
      value: result.drawing,
    });
    expect(applied.past).toHaveLength(1);
    const undone = drawingHistory(applied, { type: 'UNDO' });
    expect(undone.present).toBe(populated);
    expect(drawingHistory(undone, { type: 'REDO' }).present).toBe(
      result.drawing,
    );
  });

  it('refuses booth moves in beautify mode and any change to assigned booths', () => {
    const beautify = compileLayoutRecipe(
      populated,
      plan([{ kind: 'move', ids: ['a2'], dxFeet: 3 }], 'beautify'),
      { seed: 's' },
    );
    expect(beautify).toMatchObject({ ok: false, step: null });
    const assigned = compileLayoutRecipe(
      populated,
      plan([{ kind: 'move', ids: ['a1'], dxFeet: 3 }], 'modify'),
      { seed: 's', protectedIds: ['a1'] },
    );
    expect(assigned.ok).toBe(false);
    expect(!assigned.ok && assigned.message).toMatch(/A1 has a vendor/);
  });

  it('names the failing step and changes nothing for unknown tools, assets, removals and scale', () => {
    const unknown = compileLayoutRecipe(
      populated,
      plan(
        [
          { kind: 'style', preset: 'minimal' },
          { kind: 'fountain', x: 1, y: 1 },
        ],
        'modify',
      ),
      { seed: 's' },
    );
    expect(unknown).toMatchObject({ ok: false, step: 1 });
    const asset = compileLayoutRecipe(
      populated,
      plan([{ kind: 'asset', assetId: 'fountain', x: 1, y: 1 }], 'modify'),
      { seed: 's' },
    );
    expect(asset).toMatchObject({ ok: false, step: 0 });
    const removal = compileLayoutRecipe(
      populated,
      plan([{ kind: 'remove', ids: ['a3'] }], 'modify'),
      { seed: 's' },
    );
    expect(removal).toMatchObject({ ok: false, step: 0 });
    const scale = compileLayoutRecipe(
      populated,
      plan([{ kind: 'style', preset: 'minimal' }], 'beautify', {
        pixelsPerFoot: 12,
      }),
      { seed: 's' },
    );
    expect(scale).toMatchObject({ ok: false, step: null });
    const collision = compileLayoutRecipe(
      populated,
      plan(
        [
          {
            kind: 'boothRow',
            x: 0,
            y: 40,
            count: 2,
            widthFeet: 10,
            depthFeet: 10,
            prefix: 'A',
            start: 2,
          },
        ],
        'modify',
      ),
      { seed: 's' },
    );
    expect(collision).toMatchObject({ ok: false, step: 0 });
  });
});

const proposalAction = (
  status = 'pending',
  layoutPlan: AssistantLayoutPlan = plan(
    [{ kind: 'asset', assetId: 'tree-oak', x: 10, y: 10 }],
    'create',
  ),
) =>
  ({
    id: '5a5a5a5a-1111-4222-8333-444455556666',
    tool: 'market.layoutDesign.propose',
    status,
    previewHash: status === 'pending' ? 'hash-1' : null,
    expiresAt: null,
    outcomeCode: null,
    result: null,
    approvedBy: null,
    preview: {
      title: 'Layout design proposal',
      effect: 'Previews this proposal in the layout editor.',
      fields: [{ label: 'Booths', value: '0 → 0' }],
      risk: 'R1',
      notes: ['Nothing changes on approval.'],
      layoutPlan,
    },
  }) satisfies AssistantAction;

describe('layout proposal card', () => {
  it('outside the editor offers only Open in layout editor and Decline', () => {
    const decide = vi.fn();
    render(
      <ActionPreview
        action={proposalAction()}
        deciding={null}
        confirmation={undefined}
        onDecide={decide}
        onCheck={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('link', { name: 'Open in layout editor' }),
    ).toHaveAttribute('href', '/market/layouts/7/edit');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(decide).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('never offers a generic Approve for a layout proposal without a plan', () => {
    const action = proposalAction();
    const decide = vi.fn();
    render(
      <ActionPreview
        action={{ ...action, preview: { ...action.preview, layoutPlan: null } }}
        deciding={null}
        confirmation={undefined}
        onDecide={decide}
        onCheck={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(decide).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('in the editor shows preview, reject and accept, and disables accept with a reason', () => {
    const host: LayoutProposalHost = {
      layoutId: 7,
      blocked: () => 'You have unsaved changes.',
      applied: () => false,
      previewing: null,
      togglePreview: vi.fn(),
      accept: vi.fn(),
      busy: false,
    };
    const { rerender } = render(
      <LayoutProposalContext.Provider value={host}>
        <ActionPreview
          action={proposalAction()}
          deciding={null}
          confirmation={undefined}
          onDecide={vi.fn()}
          onCheck={vi.fn()}
        />
      </LayoutProposalContext.Provider>,
    );
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    const ready = { ...host, blocked: () => null };
    rerender(
      <LayoutProposalContext.Provider value={ready}>
        <ActionPreview
          action={proposalAction()}
          deciding={null}
          confirmation={undefined}
          onDecide={vi.fn()}
          onCheck={vi.fn()}
        />
      </LayoutProposalContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview on map' }));
    expect(host.togglePreview).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(host.accept).toHaveBeenCalled();
  });
});

const catalog = {
  defaultModel: 'sonnet',
  synthetic: true,
  models: [
    {
      id: 'sonnet',
      apiModel: 'claude-sonnet-5-5',
      label: 'Claude Sonnet 5.5',
      description: 'Balanced',
      defaultEffort: 'medium',
      enabled: true,
      efforts: ['low', 'medium'],
      rateId: 2,
      pricing: null,
      multiplier: 4,
    },
  ],
};

function stubBackend(
  sends: Array<Record<string, unknown>>,
  layoutPlan: AssistantLayoutPlan,
) {
  let actionStatus = 'pending';
  const message = (seq: number, role: string, text: string) => ({
    id: `m${seq}`,
    seq,
    role,
    text,
    createdAt: '2026-12-04T10:00:00Z',
    toolName: null,
    toolOutcome: null,
    data: null,
    action: null,
  });
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)![1]!;
    if (operation === 'SendAssistantMessage') sends.push(body.variables);
    if (operation === 'ApproveAssistantAction') actionStatus = 'succeeded';
    const action = proposalAction(actionStatus, layoutPlan);
    const data: Record<string, unknown> = {
      AssistantModelCatalog: { assistantModelCatalog: catalog },
      AssistantCreditBalance: {
        assistantCreditBalance: {
          config: false,
          available: 0,
          allowance: 0,
          consumed: 0,
          reserved: 0,
          purchased: 0,
          recent: [],
        },
      },
      AssistantConversations: {
        assistantConversations: { items: [], nextCursor: null },
      },
      CreateAssistantConversation: {
        createAssistantConversation: {
          id: 'c7',
          title: 'Layout',
          createdAt: '2026-12-04T10:00:00Z',
          updatedAt: '2026-12-04T10:00:00Z',
        },
      },
      SendAssistantMessage: {
        sendAssistantMessage: {
          status: 'APPROVAL_REQUIRED',
          code: null,
          conversationId: 'c7',
          runId: 'r1',
          messages: [],
        },
      },
      AssistantConversation: {
        assistantConversation: {
          id: 'c7',
          title: 'Layout',
          hasEarlier: false,
          activeRunId: null,
          messages: [
            message(1, 'user', 'Start from a blank site'),
            {
              ...message(2, 'tool', 'Layout design proposal'),
              toolName: 'market.layoutDesign.propose',
              toolOutcome: 'APPROVAL_REQUIRED',
              action,
            },
          ],
        },
      },
      ApproveAssistantAction: {
        approveAssistantAction: { status: 'SUCCEEDED', action },
      },
    };
    return new Response(JSON.stringify({ data: data[operation] ?? {} }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('Design with AI panel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('previews booth text and applies that same drawing once with one undo and redo', async () => {
    const sends: Array<Record<string, unknown>> = [];
    stubBackend(
      sends,
      plan(
        [
          {
            kind: 'boothText',
            boothScope: 'all',
            textColor: '#ffffff',
            textAlign: 'center',
          },
          {
            kind: 'boothText',
            ids: ['a1'],
            text: 'Welcome table',
            font: 'mono',
          },
        ],
        'modify',
      ),
    );
    const onApply = vi.fn();
    const onPreview = vi.fn();
    render(
      <LayoutAiDesigner
        host={{
          connection: {
            endpoint: 'http://localhost:3000/admin-api',
            channelToken: 'market',
          },
          preferences: createAssistantPreferences(),
          allowed: () => false,
        }}
        layoutId={7}
        version={{ id: 70, revision: 3 }}
        drawing={populated}
        saved={populated}
        dirty={false}
        editable
        area="main"
        protectedIds={['a1']}
        previewing={null}
        onPreview={onPreview}
        onApply={onApply}
      />,
    );
    const request = 'Center all booth labels and display Welcome table in A1.';
    fireEvent.change(await screen.findByRole('textbox', { name: 'Message' }), {
      target: { value: request },
    });
    const send = screen.getByRole('button', { name: 'Send' });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    const accept = await screen.findByRole('button', { name: 'Accept' });
    expect(sends[0]).toMatchObject({
      input: { text: request },
    });
    expect(
      (sends[0] as { input: Record<string, unknown> }).input.referenceId,
    ).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Preview on map' }));
    const shown = onPreview.mock.calls.at(-1)?.[0];
    expect(shown?.highlight).toEqual(['a1', 'a2', 'a3']);
    expect(shown?.drawing.definition.elements[0]).toMatchObject({
      type: 'SPACE',
      text: 'A1',
      displayText: 'Welcome table',
      fontFamily: 'mono',
      textAlign: 'center',
      textColor: '#ffffff',
    });
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(accept);
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const applied = onApply.mock.calls[0]![0] as Drawing;
    expect(applied).toEqual(shown?.drawing);
    expect(applied.spaces).toEqual(populated.spaces);
    expect(applied.physicalBoothIds).toEqual(populated.physicalBoothIds);
    const edit = drawingHistory(
      { present: populated, past: [], future: [] },
      { type: 'EDIT', value: applied },
    );
    expect(edit.past).toHaveLength(1);
    const undone = drawingHistory(edit, { type: 'UNDO' });
    expect(undone.present).toEqual(populated);
    expect(drawingHistory(undone, { type: 'REDO' }).present).toEqual(applied);
    expect(
      await screen.findByText(/Applied to the editor as one change/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Apply to editor' }),
    ).toBeNull();
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
