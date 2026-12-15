import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantAction } from '@market/api';
import { ActionPreview } from '../apps/admin/src/assistant/ActionPreview';
import { toolRecords } from '../apps/admin/src/assistant/AssistantChat';
import {
  ResultTable,
  resultTable,
} from '../apps/admin/src/assistant/ResultTable';

const cancel: AssistantAction = {
  id: 'a4',
  tool: 'vendor.privateMarket.date.cancel',
  status: 'pending',
  previewHash: 'server-hash-r4',
  expiresAt: null,
  outcomeCode: null,
  result: null,
  approvedBy: null,
  preview: {
    title: 'Cancel a market date',
    effect: 'Cancels this market date.',
    fields: [{ label: 'Date', value: '2026-12-13 09:00' }],
    risk: 'R4',
    notes: ['This cannot be undone by the assistant.'],
    confirmText: '2026-12-13',
  },
};

describe('P07 assistant approvals and results', () => {
  it('keeps an R4 approval disabled until the object name is typed, then sends it', () => {
    const onDecide = vi.fn();
    render(
      <ActionPreview
        action={cancel}
        deciding={null}
        confirmation={undefined}
        onDecide={onDecide}
        onCheck={vi.fn()}
      />,
    );
    expect(
      screen.getByText('This cannot be undone by the assistant.'),
    ).toBeInTheDocument();
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Type 2026-12-13 to approve/), {
      target: { value: '2026-12-14' },
    });
    expect(approve).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Type 2026-12-13 to approve/), {
      target: { value: ' 2026-12-13 ' },
    });
    expect(approve).toBeEnabled();
    fireEvent.click(approve);
    expect(onDecide).toHaveBeenCalledWith(cancel, true, ' 2026-12-13 ');
  });

  it('renders only the documented table shape with fixed route templates', () => {
    expect(resultTable({ table: { columns: 'x', rows: [] } })).toBeNull();
    const table = resultTable({
      table: {
        columns: [
          { key: 'name', label: 'Product' },
          { key: 'status', label: 'Status', kind: 'status' },
        ],
        rows: [
          { id: '12', name: 'Strawberry Jam', status: 'Draft' },
          { id: 'javascript:alert(1)', name: 'Bad id', status: 'Draft' },
        ],
        link: { route: 'vendor.product', idKey: 'id' },
      },
    });
    expect(table).not.toBeNull();
    render(<ResultTable table={table!} label="Catalog" />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/vendor/products/12/setup');
    expect(
      resultTable({
        table: { ...table, link: { route: 'https://evil.test', idKey: 'id' } },
      })?.link,
    ).toBeUndefined();
  });

  it('shows plain-object results as facts and reports an empty table', () => {
    expect(
      toolRecords({ defaultRatePercent: 8.25, version: 3, headline: 'x' }),
    ).toEqual({
      records: [{ defaultRatePercent: 8.25, version: 3 }],
      empty: false,
    });
    expect(toolRecords({ table: { columns: [], rows: [] }, total: 0 })).toEqual(
      { records: [{ total: 0 }], empty: true },
    );
    expect(toolRecords([{ a: 1 }, 'x'])).toEqual({
      records: [{ a: 1 }],
      empty: false,
    });
    expect(toolRecords(null)).toEqual({ records: [], empty: false });
  });
});
