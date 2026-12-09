import type { AssistantPageContext } from '@market/api';
import { editorContext } from './editor-context';

const route = /^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/;
const record = /^(?:T_)?[1-9]\d{0,14}$/;

/**
 * What is open right now, read at the moment a message is sent. Nothing is kept or stored. Only the
 * path, the invoice page's selected market date and the open editor's few flags leave the browser:
 * no query strings, form values, page content or credentials.
 */
export function currentPageContext(): AssistantPageContext | undefined {
  const path = window.location.pathname;
  if (path.length > 200 || !route.test(path)) return undefined;
  const selected =
    path === '/market/finances/invoices'
      ? new URLSearchParams(window.location.search).get('occurrence')
      : null;
  const editor = editorContext();
  return {
    route: path,
    ...(selected && record.test(selected) ? { occurrence: selected } : {}),
    ...(editor ? { editor } : {}),
  };
}
