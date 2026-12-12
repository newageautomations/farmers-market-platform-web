import { useMemo, useState } from 'react';
import type { AssistantChatMessage, FinanceScope } from '@market/api';
import { createFinanceApi, safeError } from '@market/api';
import { Alert } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { download } from '../download';
import type { AssistantConnection } from './useAssistantChat';

/**
 * P13-11a: "Download CSV (full report)" under a finance report result. The browser calls the same
 * `ownFinanceExport` query as the Finances page's Export Report (same scope, same authority), so the
 * file never passes through the model or the conversation. It reuses FarmstandButton, Alert and the
 * shared `download` helper; no new primitive.
 */
const reportTools = new Set(['vendor.finance.report', 'market.finance.report']);

/** The report's scope from a succeeded finance report result, or null (no button). */
export function financeExportScope(
  message: AssistantChatMessage,
): FinanceScope | null {
  if (
    !reportTools.has(message.toolName ?? '') ||
    message.toolOutcome !== 'SUCCEEDED'
  )
    return null;
  const data = message.data as { scope?: unknown } | null | undefined;
  const scope = data && typeof data === 'object' ? data.scope : null;
  if (!scope || typeof scope !== 'object') return null;
  const { from, through, market, currency, timezone } = scope as Record<
    string,
    unknown
  >;
  if (
    typeof from !== 'string' ||
    typeof through !== 'string' ||
    typeof market !== 'string' ||
    typeof currency !== 'string'
  )
    return null;
  return {
    from,
    through,
    market,
    currency,
    ...(typeof timezone === 'string' ? { timezone } : {}),
  };
}

export function FinanceExport({
  scope,
  connection,
}: {
  scope: FinanceScope;
  connection: AssistantConnection;
}) {
  const api = useMemo(
    () =>
      createFinanceApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }),
    [connection.endpoint, connection.channelToken],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="assistant-finance-export">
      {error && <Alert severity="error">{error}</Alert>}
      <div className="assistant-link-row">
        <FarmstandButton
          variant="secondary"
          loading={busy}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const result = await api.export(scope);
              download(
                new Blob([result.content], { type: 'text/csv;charset=utf-8' }),
                result.filename,
              );
            } catch (e) {
              setError(safeError(e).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Download CSV (full report)
        </FarmstandButton>
      </div>
    </div>
  );
}
