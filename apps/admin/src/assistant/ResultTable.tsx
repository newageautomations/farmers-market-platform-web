import { FarmstandTable } from '@market/ui/farmstand';
import { StatusBadge, date } from '../market/presentation';
import { RouteLink } from '../vendor/common';
import { routeId } from './links';

/**
 * New composition (P07): a read-only table for any assistant tool result that carries the
 * server's `table` projection. `InvoiceResults` is invoice-specific, so this generalises the
 * same primitives (FarmstandTable, StatusBadge, date, RouteLink) instead of adding a renderer.
 * Columns, kinds and the route key come from the server contract; links are built only from
 * the fixed templates below plus a numeric id, never from model text or stored URLs.
 */
const routes: Record<string, (id: string) => string> = {
  'vendor.product': (id) => `/vendor/products/${id}/setup`,
  'vendor.order': (id) => `/vendor/orders/${id}`,
};
type Kind =
  'text' | 'money' | 'date' | 'datetime' | 'status' | 'number' | 'bool';
interface Column {
  key: string;
  label: string;
  kind?: Kind;
}
export interface ResultTableData {
  columns: Column[];
  rows: Record<string, unknown>[];
  link?: { route: string; idKey: string };
}

/** Accepts only the documented shape; anything else renders nothing. */
export function resultTable(data: unknown): ResultTableData | null {
  const table = (data as { table?: unknown } | null)?.table as
    ResultTableData | undefined;
  if (
    !table ||
    !Array.isArray(table.columns) ||
    !Array.isArray(table.rows) ||
    !table.rows.length ||
    table.columns.some(
      (c) => typeof c?.key !== 'string' || typeof c?.label !== 'string',
    )
  )
    return null;
  return {
    columns: table.columns.slice(0, 8),
    rows: table.rows.slice(0, 50),
    link: table.link && routes[table.link.route] ? table.link : undefined,
  };
}

function cell(value: unknown, kind: Kind | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  if (kind === 'status') return <StatusBadge>{String(value)}</StatusBadge>;
  if (kind === 'bool') return value ? 'Yes' : 'No';
  if ((kind === 'date' || kind === 'datetime') && typeof value === 'string')
    return kind === 'date'
      ? date(value.slice(0, 10))
      : new Date(value).toLocaleString();
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function ResultTable({
  table,
  label,
}: {
  table: ResultTableData;
  label: string;
}) {
  const link = table.link;
  const route = link ? routes[link.route] : undefined;
  return (
    <div className="assistant-results">
      <FarmstandTable
        wide
        label={label}
        headings={[
          ...table.columns.map((c) => c.label),
          ...(link ? ['Open'] : []),
        ]}
      >
        {table.rows.map((row, index) => {
          const id = link ? routeId(row[link.idKey]) : null;
          return (
            <tr key={index}>
              {table.columns.map((column, i) =>
                i === 0 ? (
                  <th scope="row" key={column.key}>
                    {cell(row[column.key], column.kind)}
                  </th>
                ) : (
                  <td key={column.key}>{cell(row[column.key], column.kind)}</td>
                ),
              )}
              {link && (
                <td>
                  {id && route && (
                    <RouteLink variant="text" to={route(id)}>
                      Open
                      <span className="sr-only"> record {id}</span>
                    </RouteLink>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </FarmstandTable>
    </div>
  );
}
