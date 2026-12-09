/** Integer minor units as currency (packages/ui does not depend on @market/config). */
export function money(minor: number, currency: string) {
  const format = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(minor / 10 ** digits);
}
