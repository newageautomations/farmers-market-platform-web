/**
 * An open editor describes itself here for the assistant: a few identifiers and flags it already
 * holds, never documents, geometry, text or form values. Held in memory only while that editor is
 * mounted, read only when a message is sent, and treated by the backend as an unverified hint.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AssistantEditorContext } from '@market/api';

let open: { owner: object; value: AssistantEditorContext } | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const element = /^[A-Za-z0-9:_-]{1,64}$/;
/** Every storefront theme (P09-0); the backend's page-context allowlist must hold the same seven. */
const templates = [
  'harvest',
  'modern-farmhouse',
  'editorial-market',
  'meadow',
  'hearth',
  'pasture',
  'bloom',
];

export function editorContext(): AssistantEditorContext | undefined {
  return open?.value;
}
export function useEditorOpen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => !!open,
    () => false,
  );
}
/** Values the backend would not accept are left out rather than sent. */
export function usePublishEditorContext({
  type,
  template,
  elementId,
  selectedCount,
  unsaved,
}: {
  type: AssistantEditorContext['type'];
  template?: string;
  elementId?: string;
  selectedCount?: number;
  unsaved?: boolean;
}) {
  const [owner] = useState(() => ({}));
  useEffect(() => {
    open = {
      owner,
      value: {
        type,
        ...(template && templates.includes(template)
          ? { template: template as AssistantEditorContext['template'] }
          : {}),
        ...(elementId && element.test(elementId) ? { elementId } : {}),
        ...(selectedCount !== undefined
          ? { selectedCount: Math.min(selectedCount, 999) }
          : {}),
        ...(unsaved !== undefined ? { unsaved } : {}),
      },
    };
    changed();
    return () => {
      if (open?.owner !== owner) return;
      open = null;
      changed();
    };
  }, [owner, type, template, elementId, selectedCount, unsaved]);
}
