import { createContext, useContext } from 'react';
import {
  emailHref,
  emailViewAllowed,
  type AdminContext,
} from '@market/admin-core';
import {
  createDirectEmailApi,
  directEmailKindsFor,
  type DirectEmailApi,
  type DirectEmailRecipientKind,
} from '@market/api';

/**
 * P13-13 Direct email for the active workspace, published by the dashboard shell (like
 * `assistant/assistant-host.ts`) so record pages can open the composer. It is null unless the
 * member holds ManageOwnMarketing; `kinds` lists the recipient kinds whose read grant they hold.
 * Display gating only: the backend re-authorises every direct email operation.
 */
export interface DirectEmailHost {
  api: DirectEmailApi;
  scope: 'VENDOR' | 'MARKET';
  kinds: readonly DirectEmailRecipientKind[];
  /** Email sender settings, when this member may open them. */
  settingsHref?: string;
  /** Email credits, when this member may open them. */
  creditsHref?: string;
}

export function createDirectEmailHost(
  context: AdminContext,
  connection:
    | {
        endpoint: string;
        channelToken: string;
        onAuthorityFailure?: () => void;
      }
    | undefined,
): DirectEmailHost | null {
  if (
    !connection ||
    (context.scope !== 'VENDOR' && context.scope !== 'MARKET') ||
    !emailViewAllowed(context, 'direct')
  )
    return null;
  return {
    api: createDirectEmailApi({
      endpoint: connection.endpoint,
      channelToken: connection.channelToken,
      onAuthorityFailure: connection.onAuthorityFailure,
    }),
    scope: context.scope,
    kinds: directEmailKindsFor(context.scope, context.permissions),
    settingsHref: emailViewAllowed(context, 'settings')
      ? emailHref(context.scope, 'settings')
      : undefined,
    creditsHref: emailViewAllowed(context, 'credits')
      ? emailHref(context.scope, 'credits')
      : undefined,
  };
}

export const DirectEmailHostContext = createContext<DirectEmailHost | null>(
  null,
);
export const useDirectEmailHost = () => useContext(DirectEmailHostContext);
