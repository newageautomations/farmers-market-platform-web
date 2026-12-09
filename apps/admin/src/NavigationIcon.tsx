import { navigationIconPaths } from '@market/ui/presentation';
import { FarmstandIcon } from '@market/ui/farmstand';
const paths: Record<string, string> = {
  ...navigationIconPaths,
  storefront: navigationIconPaths.markets,
  team: navigationIconPaths.vendors,
  finances: 'M4 3v18h17M8 16v-4m5 4V8m5 8V5',
  pos: 'M4 4h16v10H4V4Zm3 13h10l3 4H4l3-4Zm1-9h2m4 0h2',
  documents: 'M6 3h8l5 5v13H6V3Zm8 0v6h5M9 13h7m-7 4h7',

  applications: 'M7 3h10v3h3v15H4V6h3m0-3v5h10V3M8 12h8m-8 4h5',
  occurrences: 'M5 5h14v16H5V5Zm3-3v6m8-6v6M5 10h14m-10 4h2m3 0h2m-7 4h2',

  preparation: 'M5 3h14v18H5V3Zm3 5 2 2 4-4m-6 8h8m-8 4h6',
  operations: 'M4 4h16v16H4V4Zm4 4h2m4 0h2m-8 4h2m4 0h2m-8 4h8',
  directory: 'M5 3h14v18H5V3Zm-2 4h4m-4 5h4m-4 5h4m4-10h4m-4 5h4m-4 5h4',
  rentals: 'M3 7 12 3l9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10m-5-16 9 4',
  layouts: 'M3 3h18v18H3V3Zm0 7h9m0-7v18m0-8h9',
  assignments: 'M3 3h8v8H3V3Zm10 10h8v8h-8v-8M3 17h6m-3-3v6m9-14 2 2 4-4',
  billing: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm3 5h8m-8 4h8m-8 4h5',
  day: 'M12 3v2m0 14v2M3 12h2m14 0h2M6 6l1 1m10 10 1 1M6 18l1-1M17 7l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  loyalty:
    'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  analytics: 'M4 3v18h17M8 17v-5m5 5V8m5 9V5',

  products: 'M4 3h10l7 7-11 11-7-7V4Zm4 3h.01',
  categories: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z',
  inventory: 'M3 5h18v4H3V5Zm2 4v12h14V9m-10 4h6',

  integrations: 'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-7 7v3m0-3a7 7 0 0 1-7-7V8',
  email: 'M3 5h18v14H3V5Zm0 0 9 7 9-7',
  assistant: 'M4 4h16v12H9l-5 4V4Zm4 6h.01M12 10h.01M16 10h.01',
};
export function NavigationIcon({ path }: { path: string }) {
  if (path === '/platform/stripe-connections')
    return (
      <span className="navigation-icon">
        <FarmstandIcon name="credit-card" />
      </span>
    );
  if (path === '/vendor/orders/pickup')
    return (
      <span className="navigation-icon">
        <FarmstandIcon name="package" />
      </span>
    );
  if (path === '/vendor/products/sales')
    return (
      <span className="navigation-icon">
        <FarmstandIcon name="percent" />
      </span>
    );
  const segments = path.split('/').filter(Boolean);
  const name =
    segments[0] === 'notifications'
      ? 'notifications'
      : segments[1] === 'email'
        ? 'email'
        : (segments[1] ?? 'overview');
  const key =
    name === 'contact-submissions'
      ? 'notifications'
      : name === 'application-submissions'
        ? 'applications'
        : name === 'booth-billing' || name === 'payments'
          ? 'billing'
          : ['customers', 'tenants', 'test-accounts'].includes(name)
            ? 'vendors'
            : name;
  return (
    <svg
      className="navigation-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[key] ?? paths.operations} />
    </svg>
  );
}
export function Chevron() {
  return (
    <svg
      className="decorative-chevron"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}
