import type {
  AssistantAction,
  AssistantPreviewDashboardCell,
  AssistantPreviewDashboardLayout,
} from '@market/api';
import type { CSSProperties } from 'react';

/**
 * P13-11a dashboard layout content for ActionPreview. When a preview carries `dashboardLayout`,
 * the card shows a small Before and After map of the dashboard grid and the server's change lines
 * in place of the generic fields list; its title, notes and buttons are unchanged. It extends
 * ActionPreview like team-change.tsx does. Widget names come from the server preview (the same
 * labels the dashboards use). The maps are a picture of the change; the change list is its text
 * alternative. No new primitive.
 */
export function dashboardLayoutOf(
  action: AssistantAction,
): AssistantPreviewDashboardLayout | null {
  return action.preview?.dashboardLayout ?? null;
}

const whole = (value: number, min: number, max: number) =>
  Number.isInteger(value) ? Math.min(Math.max(value, min), max) : min;

/** Ids whose cell or visibility differs between before and after. */
function changedIds(layout: AssistantPreviewDashboardLayout) {
  const before = new Map(layout.before.map((cell) => [cell.id, cell]));
  const changed = new Set<string>();
  for (const cell of layout.after) {
    const old = before.get(cell.id);
    if (
      !old ||
      old.column !== cell.column ||
      old.row !== cell.row ||
      old.width !== cell.width ||
      old.height !== cell.height ||
      old.hidden !== cell.hidden
    )
      changed.add(cell.id);
  }
  for (const id of before.keys())
    if (!layout.after.some((cell) => cell.id === id)) changed.add(id);
  return changed;
}

function MiniMap({
  title,
  cells,
  columns,
  changed,
}: {
  title: string;
  cells: AssistantPreviewDashboardCell[];
  columns: number;
  changed: Set<string>;
}) {
  const shown = cells.filter((cell) => !cell.hidden);
  const hidden = cells.filter((cell) => cell.hidden);
  return (
    <figure className="assistant-dashboard-map">
      <figcaption>{title}</figcaption>
      <ul
        className="assistant-dashboard-grid"
        role="list"
        aria-label={`Dashboard ${title.toLowerCase()} the change`}
        style={{ '--dashboard-columns': columns } as CSSProperties}
      >
        {shown.map((cell) => {
          const column = whole(cell.column, 1, columns);
          const width = whole(cell.width, 1, columns - column + 1);
          const is = changed.has(cell.id);
          return (
            <li
              key={cell.id}
              className={is ? 'is-changed' : undefined}
              title={cell.label}
              style={{
                gridColumn: `${column} / span ${width}`,
                gridRow: `${whole(cell.row, 1, 999)} / span ${whole(cell.height, 1, 99)}`,
              }}
            >
              <span>{cell.label}</span>
              {is && <span className="sr-only"> (changed)</span>}
            </li>
          );
        })}
      </ul>
      {hidden.length > 0 && (
        <p className="assistant-muted">
          Hidden: {hidden.map((cell) => cell.label).join(', ')}
        </p>
      )}
    </figure>
  );
}

export function DashboardChangeFacts({
  layout,
}: {
  layout: AssistantPreviewDashboardLayout;
}) {
  const columns = whole(layout.columns, 1, 24);
  const changed = changedIds(layout);
  return (
    <div className="assistant-dashboard-change">
      <div className="assistant-dashboard-maps">
        <MiniMap
          title="Before"
          cells={layout.before}
          columns={columns}
          changed={changed}
        />
        <MiniMap
          title="After"
          cells={layout.after}
          columns={columns}
          changed={changed}
        />
      </div>
      {layout.changes.length > 0 && (
        <section aria-label="Changes">
          <h4>Changes</h4>
          <ul className="assistant-dashboard-changes">
            {layout.changes.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
