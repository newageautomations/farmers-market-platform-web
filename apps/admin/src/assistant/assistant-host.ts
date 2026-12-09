import { createContext, useContext } from 'react';
import type { PageAllowed } from './AssistantChat';
import type { AssistantPreferences } from './preferences';
import type { AssistantConnection } from './useAssistantChat';

/**
 * The assistant connection of the active market workspace, published by the dashboard shell
 * only while the backend's assistant gate allows that workspace (the same condition that mounts
 * the floating launcher). Pages with an embedded assistant surface, such as the layout editor's
 * "Design with AI" drawer, read it here; without it they show no assistant entry at all.
 */
export interface AssistantHost {
  connection: AssistantConnection;
  preferences: AssistantPreferences;
  allowed: PageAllowed;
}
export const AssistantHostContext = createContext<AssistantHost | null>(null);
export const useAssistantHost = () => useContext(AssistantHostContext);
