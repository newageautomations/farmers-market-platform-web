/**
 * Permission slider S0: plain labels for the Assistant's risk classes (P01.8), shared by the
 * approval card (`ActionPreview`) and Settings, Assistant, Activity. The server decides the class;
 * these strings only name it. Shown as text in a plain `Badge`, never by colour alone.
 */
const riskLabels: Record<string, string> = {
  R1: 'R1 · Private change',
  R2: 'R2 · Messages people',
  R3: 'R3 · Public or money',
  R4: 'R4 · Hard to undo',
};

/** The label for a risk class, or null when there is none (R0 reads, unknown values). */
export function riskLabel(risk: string | null | undefined): string | null {
  return (risk && riskLabels[risk]) || null;
}
