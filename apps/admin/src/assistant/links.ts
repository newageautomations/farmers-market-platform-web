import type { AssistantSource } from '@market/api';

/**
 * Assistant navigation is built from fixed in-app route templates plus numeric record ids
 * taken from server tool results. Nothing here accepts a URL or path from a response.
 */
export function routeId(value: unknown): string | null {
  const id =
    typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  return /^[1-9]\d{0,9}$/.test(id) ? id : null;
}

/** The only pages a guidance reference can link to. The server names a key, never a path. */
const guidancePages = new Map<string, { path: string; label: string }>([
  [
    'market.occurrences',
    { path: '/market/occurrences', label: 'Market Occurrences' },
  ],
  [
    'market.occurrences.generate',
    { path: '/market/occurrences/generate', label: 'Generate occurrences' },
  ],
  [
    'market.occurrences.new',
    { path: '/market/occurrences/new', label: 'Create single date' },
  ],
  ['market.settings', { path: '/market/settings', label: 'Market settings' }],
  [
    'market.applications',
    { path: '/market/applications', label: 'Applications' },
  ],
  [
    'market.applications.new',
    { path: '/market/applications/new', label: 'Create application' },
  ],
  [
    'market.submissions',
    {
      path: '/market/application-submissions',
      label: 'Submitted Applications',
    },
  ],
  ['market.finances', { path: '/market/finances', label: 'Finances' }],
  [
    'market.invoices',
    { path: '/market/finances/invoices', label: 'Booth invoices' },
  ],
  ['vendor.markets', { path: '/vendor/markets', label: 'Markets' }],
  [
    'vendor.applications',
    { path: '/vendor/applications', label: 'Market applications' },
  ],
  [
    'vendor.products',
    { path: '/vendor/products', label: 'Products & Inventory' },
  ],
  [
    'vendor.products.new',
    { path: '/vendor/products/new', label: 'Add product' },
  ],
  // P09-0: website edits happen only in the website editor; the refusal links to the Websites page.
  ['vendor.storefront', { path: '/vendor/storefront', label: 'Websites' }],
  ['market.storefront', { path: '/market/storefront', label: 'Websites' }],
]);

/** Guidance references stored on an assistant reply, with unknown or malformed parts dropped. */
export function guidanceSources(data: unknown) {
  const list = (data as { sources?: unknown } | null)?.sources;
  if (!Array.isArray(list)) return { sources: [], links: [] };
  const sources = (list as Partial<AssistantSource>[])
    .filter(
      (item) =>
        !!item &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        Number.isInteger(item.version) &&
        typeof item.reviewed === 'string' &&
        Array.isArray(item.pages),
    )
    .slice(0, 3) as AssistantSource[];
  const links = [...new Set(sources.flatMap((item) => item.pages))].flatMap(
    (key) => guidancePages.get(key) ?? [],
  );
  return { sources, links };
}
