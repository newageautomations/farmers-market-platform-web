import { useCallback, useMemo, useState } from 'react';
import {
  createAssistantApi,
  safeError,
  type AppError,
  type AssistantActivityRecord,
} from '@market/api';
import { Alert, Badge } from '@market/ui';
import { FarmstandButton, FarmstandTable } from '@market/ui/farmstand';
import { actionState } from '../assistant/ActionPreview';
import { riskLabel } from '../assistant/risk';
import { when } from '../assistant/when';
import { ReadState, useRead } from '../vendor/common';
import { SettingsSection } from './SettingsSection';

const page = 50;

/**
 * Permission slider S0: Settings, Assistant, Activity. The Assistant actions a person decided in
 * this workspace, newest first, with risk, status and who approved them ("Automatic" for actions
 * that ran on their own under permission modes S1; S2 adds "Automatic (Full access)" and a
 * "Reported" badge for automatic actions someone reported to the owner). The business owner sees
 * every member's; anyone else only their own (the backend decides). Composes `SettingsPanel`,
 * TBL-02 `FarmstandTable` with `recordDetails`, BDG-02 `Badge`, `FarmstandButton`, `Alert` and the
 * shared read states. A FORBIDDEN read renders nothing: the business panel above already says the
 * assistant is unavailable.
 */
export function AssistantActivity({
  connection,
}: {
  connection: { endpoint: string; channelToken: string };
}) {
  const api = useMemo(
    () =>
      createAssistantApi({
        endpoint: connection.endpoint,
        channelToken: connection.channelToken,
      }),
    [connection.endpoint, connection.channelToken],
  );
  const read = useCallback(() => api.activity({ limit: page }), [api]);
  const query = useRead('assistant-activity', read);
  // Older pages loaded with "Show older"; cleared by a reload.
  const [older, setOlder] = useState<AssistantActivityRecord[]>([]);
  const [olderDone, setOlderDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();

  if (!query.data && query.error?.kind === 'forbidden') return null;
  if (!query.data)
    return (
      <ReadState
        label="Loading assistant activity"
        {...query}
        retry={query.refresh}
      />
    );

  const rows = [...query.data, ...older];
  const more = !olderDone && rows.length > 0 && rows.length % page === 0;
  const showOlder = async () => {
    const last = rows.at(-1);
    if (busy || !last) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await api.activity({ limit: page, before: last.createdAt });
      setOlder((current) => [...current, ...next]);
      if (next.length < page) setOlderDone(true);
    } catch (e) {
      setError(safeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection
      icon="shield-check"
      title="Activity"
      description="Actions the assistant prepared that a person approved or declined, or that ran on their own, with each action's risk level."
    >
      {rows.length === 0 ? (
        <p className="settings-note">
          No assistant actions have been approved, declined or run on their own
          yet.
        </p>
      ) : (
        <FarmstandTable
          label="Assistant activity"
          // TBL-02 record rows show the action and, in the status cell, its risk and status
          // together (S0's point); opening a row lists every column.
          recordDetails={{
            identifier: 1,
            status: 4,
            statuses: rows.map((row) => {
              const state = actionState(
                row.status,
                row.outcomeCode,
                undefined,
                row.approvedBy,
                row.automaticMode,
              );
              const risk = riskLabel(row.risk);
              return (
                <>
                  {risk && <Badge>{risk}</Badge>}{' '}
                  <Badge tone={state.tone}>{state.label}</Badge>
                  {row.reportedAt && (
                    <>
                      {' '}
                      <Badge tone="warning">Reported</Badge>
                    </>
                  )}
                </>
              );
            }),
          }}
          headings={[
            'When',
            'Action',
            'Member',
            'Risk',
            'Status',
            'Approved by',
          ]}
        >
          <>
            {rows.map((row) => {
              const state = actionState(
                row.status,
                row.outcomeCode,
                undefined,
                row.approvedBy,
                row.automaticMode,
              );
              const risk = riskLabel(row.risk);
              return (
                <tr key={row.id}>
                  <td>{when(row.decidedAt ?? row.createdAt)}</td>
                  <th scope="row">{row.title ?? row.tool}</th>
                  <td>{row.mine ? 'You' : row.member}</td>
                  <td>{risk ? <Badge>{risk}</Badge> : '—'}</td>
                  <td>
                    <Badge tone={state.tone}>{state.label}</Badge>
                    {row.reportedAt && (
                      <>
                        {' '}
                        <Badge tone="warning">Reported</Badge>
                      </>
                    )}
                  </td>
                  <td>
                    {row.approvedBy === 'automatic'
                      ? row.automaticMode === 'full'
                        ? 'Automatic (Full access)'
                        : 'Automatic'
                      : row.approvedBy === 'person'
                        ? row.mine
                          ? 'You'
                          : row.member
                        : '—'}
                  </td>
                </tr>
              );
            })}
          </>
        </FarmstandTable>
      )}
      {error && <Alert severity="error">{error.message}</Alert>}
      {more && (
        <div>
          <FarmstandButton
            variant="secondary"
            loading={busy}
            onClick={() => void showOlder()}
          >
            Show older
          </FarmstandButton>
        </div>
      )}
    </SettingsSection>
  );
}
