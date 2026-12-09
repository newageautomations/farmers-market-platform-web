import { describe, expect, it } from 'vitest';
import {
  routeAllowed,
  visibleNavigation,
  type AdminContext,
} from '@market/admin-core';
import { createAssistantApi } from '@market/api';

const vendor: AdminContext = {
  scope: 'VENDOR',
  name: 'P02 Vendor',
  permissions: ['ReadOwnCatalog'],
  source: 'backend',
};
const market: AdminContext = {
  scope: 'MARKET',
  name: 'P02 Market',
  permissions: ['ReadOwnMarket'],
  source: 'backend',
};

describe('P03 assistant entry point', () => {
  it('shows the assistant link and route only when the backend gate allowed it', () => {
    for (const [context, path] of [
      [vendor, '/vendor/assistant'],
      [market, '/market/assistant'],
    ] as const) {
      for (const assistantAvailable of [undefined, false]) {
        const denied = { ...context, assistantAvailable };
        expect(
          visibleNavigation(denied).some((item) => item.path === path),
        ).toBe(false);
        expect(routeAllowed(denied, path)).toBe(false);
      }
      const allowed = { ...context, assistantAvailable: true };
      expect(
        visibleNavigation(allowed).some((item) => item.path === path),
      ).toBe(true);
      expect(routeAllowed(allowed, path)).toBe(true);
    }
    // Never a cross-scope route.
    expect(
      routeAllowed(
        { ...vendor, assistantAvailable: true },
        '/market/assistant',
      ),
    ).toBe(false);
  });

  it('treats a denied availability check as unavailable and sends only the message input', async () => {
    const bodies: Array<{ query: string; variables: Record<string, unknown> }> =
      [];
    let deny = true;
    const fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (deny)
        return new Response(
          JSON.stringify({
            errors: [{ message: 'denied', extensions: { code: 'FORBIDDEN' } }],
          }),
        );
      return new Response(
        JSON.stringify({
          data: {
            sendAssistantMessage: {
              status: 'COMPLETED',
              code: null,
              conversationId: 'c',
              runId: 'r',
              messages: [],
            },
          },
        }),
      );
    }) as typeof globalThis.fetch;
    const api = createAssistantApi({
      endpoint: 'http://localhost:3000/admin-api',
      channelToken: 'vendor-token',
      fetch,
    });
    await expect(api.availability()).resolves.toBe(false);
    deny = false;
    await api.send({ conversationId: 'c', text: 'hi', clientMessageId: 'm' });
    const sent = bodies.at(-1)!;
    expect(sent.variables).toEqual({
      input: { conversationId: 'c', text: 'hi', clientMessageId: 'm' },
    });
    // The browser never sends identity, workspace, permission or approval state.
    expect(JSON.stringify(sent.variables)).not.toMatch(
      /userId|channelId|role|permission|approved/i,
    );
  });
});
