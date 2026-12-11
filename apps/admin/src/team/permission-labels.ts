/**
 * Human labels and Team page sections for business permission codes. Shared by the Team page and
 * the Assistant's team-change card (P13-7) so both always read the same; moved unchanged from
 * TeamWorkspace.tsx.
 */
export const label = (value: string) =>
  value
    .replace(
      /^(ReadOwn|ManageOwn|ConfigureOwn|RequestOwn|OperateOwn|Manage)/,
      '$1 ',
    )
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/Own /g, '')
    .replace(/\bCRM\b/g, 'customer relationships')
    .replace(/\bPos\b/g, 'point of sale');
/** Owner-only grant (owner decision 2026-12-10); never part of a delegation ceiling. */
export const assistantAccess = 'UseOwnAssistant';
export const roleLabel = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);
export const group = (value: string) =>
  /Billing|Finance|Refund|Payment|Coupon/.test(value)
    ? 'Payments and billing'
    : /Catalog|Inventory|Orders|Pos/.test(value)
      ? 'Products and orders'
      : /Documents|Communications|Marketing|CRM|Analytics/.test(value)
        ? 'Documents and relationships'
        : /Team|Membership|Identity|Storefront|Assistant/.test(value)
          ? 'Business and team'
          : 'Market operations';
