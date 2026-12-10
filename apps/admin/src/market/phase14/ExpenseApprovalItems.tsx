import type {
  ExpenseApprovalCoverage,
  ExpenseApprovalSnapshot,
  ExpenseApprovalStatus,
} from '@market/api';
import { FarmstandTable } from '@market/ui/farmstand';
import { moneyLabel } from './common';
import { MoneyRows } from './InvoiceActions';
import './booth-invoices.css';

/**
 * Phase G.5: the itemized expenses of an expense approval request, shared by the manager's request
 * review and the vendor's accept/decline dialog. Built from the same FarmstandTable and MoneyRows
 * primitives as the legacy additional-charge terms (AdditionalCharges.tsx ChargeTerms); that component
 * is bound to legacy agreement fields, so it cannot render per-unit snapshots.
 */
export const expenseApprovalStatusLabels: Record<ExpenseApprovalStatus, string> = {
  PENDING: 'Awaiting vendor approval',
  ACCEPTED: 'Approved by vendor',
  DECLINED: 'Declined by vendor',
  WITHDRAWN: 'Withdrawn',
  INVALIDATED: 'Expenses changed',
};

export const expenseCoverageLabels: Record<ExpenseApprovalCoverage, string> = {
  WITHIN_TERMS: 'Within accepted terms',
  TYPE_NOT_COVERED: 'Not in accepted terms',
  ABOVE_MAXIMUM: 'Above accepted maximum',
  CUSTOM_EXPENSE: 'Custom expense',
};

export function ExpenseApprovalItems({
  snapshot,
  showReason = true,
}: {
  snapshot: ExpenseApprovalSnapshot;
  showReason?: boolean;
}) {
  const amount = (minor: number) => moneyLabel(minor, snapshot.currency);
  const date = new Date(snapshot.startsAt).toLocaleDateString(undefined, {
    dateStyle: 'medium',
    timeZone: snapshot.timezone,
  });
  return (
    <>
      <p>
        <strong>{snapshot.marketName}</strong> · {date} · {snapshot.vendorName}
      </p>
      {showReason && snapshot.reason && <p>{snapshot.reason}</p>}
      <FarmstandTable
        label="Expenses for approval"
        headings={['Expense', 'Quantity', 'Unit price', 'Accepted maximum', 'Amount', 'Status']}
      >
        {snapshot.lines.map((line, index) => (
          <tr key={`${line.unitIds.join('-')}:${index}`}>
            <th scope="row">{line.description}</th>
            <td>{line.quantity}</td>
            <td>{amount(line.unitMinor)}</td>
            <td>
              {line.maximumUnitMinor == null ? '—' : amount(line.maximumUnitMinor)}
            </td>
            <td>{amount(line.lineMinor)}</td>
            <td>{expenseCoverageLabels[line.coverage]}</td>
          </tr>
        ))}
      </FarmstandTable>
      <MoneyRows
        label="Card payment on acceptance"
        rows={[
          ['Expenses needing approval', amount(snapshot.approvalMinor)],
          !!snapshot.coveredMinor && [
            'Expenses within accepted terms',
            amount(snapshot.coveredMinor),
          ],
          ['Market fees', amount(snapshot.totalMinor)],
          ['Online payment fee', amount(snapshot.quote.fee)],
          ['Tax', amount(snapshot.quote.feeTax)],
          ['Total card payment', amount(snapshot.quote.gross), 'total'],
        ]}
      />
      <p>{snapshot.disclosure}</p>
    </>
  );
}
