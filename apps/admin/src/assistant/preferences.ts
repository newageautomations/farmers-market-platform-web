import type { AssistantEffort, AssistantModelSelection } from '@market/api';

export const effortLabels: Record<AssistantEffort, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra High',
  max: 'Max',
};

/** In-memory preferences shared by the two surfaces of one authorized workspace. */
export function createAssistantPreferences() {
  let state = {
    selection: null as AssistantModelSelection | null,
    busy: false,
  };
  const listeners = new Set<() => void>();
  const update = (value: typeof state) => {
    state = value;
    listeners.forEach((listener) => listener());
  };
  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select(selection: AssistantModelSelection) {
      if (!state.busy) update({ ...state, selection });
    },
    begin() {
      if (state.busy) return false;
      update({ ...state, busy: true });
      return true;
    },
    finish() {
      update({ ...state, busy: false });
    },
  };
}

export type AssistantPreferences = ReturnType<
  typeof createAssistantPreferences
>;
