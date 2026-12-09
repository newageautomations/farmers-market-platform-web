import { FarmstandTable } from '@market/ui/farmstand';
import { StatusBadge, date } from '../market/presentation';
import { moneyLabel } from '../market/phase14/common';
import { RouteLink } from '../vendor/common';
import { routeId } from './links';

/**
 * New composition: the booth invoice table on the Billing page is bound to that page's
 * selection, pagination and invoice dialog, so it cannot render a read-only tool result.
 * This reuses its primitives (FarmstandTable, StatusBadge, moneyLabel, date, RouteLink).
 * Rows and links come only from the server's tool projection, never from model text.
 */
interface InvoiceRow {
  id: string;
  vendorName: string;
  billingStatus: string;
  totalMinor: number;
  outstandingMinor: number | null;
  currency: string;
  dueAt: string | null;
  occurrenceId: string | null;
}
export interface InvoiceResultData {
  view: string;
  rows: InvoiceRow[];
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Returns null for anything that is not the current invoice projection. */
export function invoiceResults(data: unknown): InvoiceResultData | null {
  const source = record(data);
  if (!source || !Array.isArray(source.invoices)) return null;
  const rows: InvoiceRow[] = [];
  for (const item of source.invoices as unknown[]) {
    const row = record(item);
    const id = routeId(row?.id);
    if (
      !row ||
      !id ||
      typeof row.billingStatus !== 'string' ||
      !amount(row.totalMinor) ||
      typeof row.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(row.currency)
    )
      continue;
    rows.push({
      id,
      vendorName: typeof row.vendorName === 'string' ? row.vendorName : '',
      billingStatus: row.billingStatus,
      totalMinor: row.totalMinor,
      outstandingMinor: amount(row.outstandingMinor)
        ? row.outstandingMinor
        : null,
      currency: row.currency,
      dueAt: typeof row.dueAt === 'string' ? row.dueAt : null,
      occurrenceId: routeId(row.occurrenceId),
    });
  }
  return { view: typeof source.view === 'string' ? source.view : 'all', rows };
}

const billing = '/market/finances/invoices';

export function InvoiceResults({ results }: { results: InvoiceResultData }) {
  return (
    <div className="assistant-results">
      {results.rows.length > 0 && (
        <FarmstandTable
          wide
          label="Vendor invoices"
          headings={[
            'Invoice',
            'Vendor',
            'Due',
            'Total',
            'Outstanding',
            'Status',
            'Dashboard',
          ]}
        >
          {results.rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.id}</th>
              <td>{row.vendorName || 'Name not recorded'}</td>
              <td>
                {row.dueAt ? date(row.dueAt.slice(0, 10)) : 'No due date'}
              </td>
              <td>{moneyLabel(row.totalMinor, row.currency)}</td>
              <td>
                {row.outstandingMinor !== null
                  ? moneyLabel(row.outstandingMinor, row.currency)
                  : row.billingStatus === 'DRAFT'
                    ? 'Not issued'
                    : 'Not owed'}
              </td>
              <td>
                <StatusBadge>{row.billingStatus}</StatusBadge>
              </td>
              <td>
                {row.occurrenceId && (
                  <RouteLink
                    variant="text"
                    to={`${billing}?occurrence=${row.occurrenceId}`}
                  >
                    Market date
                    <span className="sr-only"> for invoice {row.id}</span>
                  </RouteLink>
                )}
              </td>
            </tr>
          ))}
        </FarmstandTable>
      )}
      <div className="assistant-link-row">
        <RouteLink
          to={`${billing}?occurrence=all${results.view === 'overdue' ? '&status=PAST_DUE' : ''}`}
        >
          Open booth invoices
        </RouteLink>
      </div>
    </div>
  );
}
