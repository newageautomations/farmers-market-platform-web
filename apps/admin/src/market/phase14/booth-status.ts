import {
  invoiceBillsAssignment,
  type SpaceAssignment,
  type BoothInvoice,
} from '@market/api';
import type { BoothStatus } from '@market/ui';

/**
 * Phase G.4: what an assignment still owes and whether an earlier invoice for
 * it was paid. `dueMinor` counts unpaid issued invoices billing the booth and
 * the draft lines for this booth that are not issued yet. A paid invoice stays
 * paid in the history; it is never presented as unpaid.
 */
export function assignmentBalance(
  assignment: SpaceAssignment | undefined,
  invoices: BoothInvoice[] = [],
) {
  const billed = assignment
    ? invoices.filter(
        (i) => i.status !== 'VOID' && invoiceBillsAssignment(i, assignment.id),
      )
    : [];
  let dueMinor = 0;
  for (const i of billed) {
    if (i.status === 'DRAFT') {
      // Vendor-owned drafts can bill several booths; count only this booth's lines.
      const lines =
        i.assignmentId == null
          ? i.lines.filter((line) => line.assignmentId === assignment!.id)
          : i.lines;
      dueMinor += lines.reduce((n, line) => n + line.lineMinor, 0);
    } else if (i.status === 'OPEN')
      dueMinor += Math.max(0, i.remainingMinor ?? i.totalMinor - i.paidMinor);
  }
  return {
    billed,
    dueMinor,
    currency: billed[0]?.currency ?? 'USD',
    paid: billed.some((i) => i.status === 'PAID' || i.billingStatus === 'PAID'),
  };
}

/** Paid only when an invoice for the booth was paid and nothing is outstanding for it. */
export function boothStatus(
  assignment: SpaceAssignment | undefined,
  invoices: BoothInvoice[] = [],
): BoothStatus {
  if (!assignment) return 'available';
  const balance = assignmentBalance(assignment, invoices);
  return balance.paid && balance.dueMinor <= 0 ? 'paid' : 'assigned';
}
