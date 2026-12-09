import { useCallback, useState } from 'react';
import {
  safeError,
  type CollectionSchedule,
  type CollectionTiming,
  type MarketOperationsApi,
  type MarketPaymentAutomation,
  type OccurrenceAutomationMode,
  type OccurrencePaymentAutomation,
  type OperationsCommand,
  type ScheduledCollectionStatus,
} from '@market/api';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Input,
  SectionHeader,
  Select,
} from '@market/ui';
import type { StatusTone } from '@market/ui/presentation';
import { FarmstandButton } from '@market/ui/farmstand';
import { SettingsPanel } from '../../settings/SettingsPanel';
import { Fact } from '../../vendor/application-detail';
import { ReadState, useRead } from '../../vendor/common';
import { clockTime, date } from '../presentation';
import { collectionReason } from './AutomaticCollection';
import { Check, Control } from './common';

/**
 * Phase F scheduled payment collection: the market default (inside the existing payment settings) and the
 * occurrence override (inside the existing occurrence page). The server computes every collection time; the
 * draft summaries here only describe what the manager is about to save.
 */

type Draft = { timing: CollectionTiming; days: string; localTime: string };
const defaultSchedule: CollectionSchedule = {
  timing: 'BEFORE',
  offsetDays: 1,
  localTime: '09:00',
};

export const scheduledStatusLabels: Record<
  ScheduledCollectionStatus,
  [string, StatusTone]
> = {
  DISABLED: ['Disabled', 'neutral'],
  SCHEDULED: ['Scheduled', 'info'],
  PENDING: ['Pending', 'info'],
  PROCESSING: ['Processing', 'info'],
  COMPLETED: ['Completed', 'success'],
  MISSED: ['Missed', 'warning'],
  CANCELED: ['Canceled', 'neutral'],
  SUSPENDED: ['Suspended', 'danger'],
};

function draftOf(schedule: CollectionSchedule | null): Draft {
  const value = schedule ?? defaultSchedule;
  return {
    timing: value.timing,
    days: value.timing === 'ON' ? '1' : String(value.offsetDays),
    localTime: value.localTime,
  };
}

/** A complete schedule, or undefined while the draft is not valid. */
function scheduleOf(draft: Draft): CollectionSchedule | undefined {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.localTime)) return undefined;
  if (draft.timing === 'ON')
    return { timing: 'ON', offsetDays: 0, localTime: draft.localTime };
  const days = Number(draft.days);
  if (!Number.isInteger(days) || days < 1 || days > 30) return undefined;
  return { timing: draft.timing, offsetDays: days, localTime: draft.localTime };
}

function sameSchedule(a: CollectionSchedule | null, b?: CollectionSchedule) {
  return (
    !!a &&
    !!b &&
    a.timing === b.timing &&
    a.offsetDays === b.offsetDays &&
    a.localTime === b.localTime
  );
}

/** "2 days before market day at 9:00 AM", matching the server's summary. */
export function scheduleText(schedule: CollectionSchedule) {
  const days = `${schedule.offsetDays} ${schedule.offsetDays === 1 ? 'day' : 'days'}`;
  const when =
    schedule.timing === 'ON'
      ? 'on market day'
      : `${days} ${schedule.timing === 'BEFORE' ? 'before' : 'after'} market day`;
  return `${when} at ${clockTime(schedule.localTime)}`;
}

function ScheduleFields({
  value,
  onChange,
  disabled,
  timeZone,
}: {
  value: Draft;
  onChange: (value: Draft) => void;
  disabled: boolean;
  timeZone: string;
}) {
  return (
    <div className="ui-control-row">
      <Control label="Collection day">
        {(id) => (
          <Select
            id={id}
            value={value.timing}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                ...value,
                timing: event.target.value as CollectionTiming,
              })
            }
          >
            <option value="BEFORE">Before market day</option>
            <option value="ON">On market day</option>
            <option value="AFTER">After market day</option>
          </Select>
        )}
      </Control>
      {value.timing !== 'ON' && (
        <Control label="Calendar days" info="Between 1 and 30 days.">
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={1}
              max={30}
              step={1}
              required
              value={value.days}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, days: event.target.value })
              }
            />
          )}
        </Control>
      )}
      <Control
        label="Collection time"
        info={`Local time in the market's time zone (${timeZone}).`}
      >
        {(id) => (
          <Input
            id={id}
            type="time"
            step={60}
            required
            value={value.localTime}
            disabled={disabled}
            onChange={(event) =>
              onChange({ ...value, localTime: event.target.value })
            }
          />
        )}
      </Control>
    </div>
  );
}

function suspendedText(reason: string | null) {
  return reason === 'AUTOMATION_AUTHORITY_INVALID'
    ? 'Scheduled collection is suspended because the manager who saved it no longer has billing permission. A manager with billing and settings permission must review and save the schedule to resume.'
    : 'Scheduled collection is suspended. Review and save the schedule to resume.';
}

/** Market default, shown inside the existing payment settings when Automatic payments is selected. */
export function ScheduledCollectionSettings({
  automation,
  canManage,
  run,
  refresh,
}: {
  automation: MarketPaymentAutomation;
  canManage: boolean;
  run: (command: OperationsCommand) => Promise<unknown>;
  refresh?: () => void;
}) {
  const [draft, setDraft] = useState<{
    revision: number;
    enabled: boolean;
    value: Draft;
  }>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  if (!automation.automaticPayments) return null;
  const current =
    draft?.revision === automation.revision
      ? draft
      : {
          revision: automation.revision,
          enabled: automation.enabled,
          value: draftOf(automation.schedule),
        };
  const schedule = scheduleOf(current.value);
  const timingChanged = !sameSchedule(automation.schedule, schedule);
  const changed =
    current.enabled !== automation.enabled ||
    (current.enabled && timingChanged) ||
    (current.enabled && !!automation.suspended);
  const needsConfirmation =
    current.enabled &&
    (!automation.enabled || timingChanged || !!automation.suspended);
  const editable = canManage && automation.available && !busy;

  async function save(confirm: boolean) {
    if (busy || (current.enabled && !schedule)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await run({
        action: 'SAVE_PAYMENT_AUTOMATION',
        expectedRevision: automation.revision,
        data: {
          enabled: current.enabled,
          schedule: schedule ?? automation.schedule ?? defaultSchedule,
          confirm,
        },
      });
      setDraft(undefined);
      setNotice(
        current.enabled
          ? 'Scheduled collection saved. Nobody was charged.'
          : 'Scheduled collection turned off.',
      );
    } catch (failure) {
      const issue = safeError(failure);
      setError(
        issue.code === 'STALE_DOMAIN_VERSION'
          ? 'Scheduled collection changed. Review the current setting and try again.'
          : issue.message,
      );
    } finally {
      setConfirming(false);
      setBusy(false);
      refresh?.();
    }
  }

  const update = (next: Partial<typeof current>) => {
    setError('');
    setNotice('');
    setDraft({ ...current, ...next });
  };
  return (
    <section aria-labelledby="scheduled-collection-title">
      <SectionHeader
        id="scheduled-collection-title"
        title="Scheduled payment collection"
        level={3}
      />
      <p>
        Optional. When it is on, your market starts saved-card payments for each
        market date at the time you choose, without a manager starting each
        collection. Vendors need a valid saved-card authorization and must be
        eligible at that time. You can still start collections yourself.
      </p>
      {!automation.available ? (
        <p>Scheduled collection is unavailable in this environment.</p>
      ) : (
        <>
          {automation.suspended && (
            <Alert severity="warning">
              {suspendedText(automation.suspended.reason)}
            </Alert>
          )}
          <Check
            animated
            label="Collect booth fees on a schedule"
            checked={current.enabled}
            disabled={!editable}
            onChange={(enabled) => update({ enabled })}
          />
          {current.enabled && (
            <ScheduleFields
              value={current.value}
              disabled={!editable}
              timeZone={automation.timeZone}
              onChange={(value) => update({ value })}
            />
          )}
          <p role="status">
            {current.enabled
              ? schedule
                ? `Collection starts ${scheduleText(schedule)}, ${automation.timeZone} time, for each market date.`
                : 'Enter a valid number of days and time.'
              : 'Scheduled collection is off. Nobody is charged automatically.'}
          </p>
          {automation.enabled && automation.nextCollection && (
            <p>
              Next scheduled collection:{' '}
              {date(
                automation.nextCollection.scheduledFor,
                automation.timeZone,
              )}
              . This is a planned time, not a guarantee that payments will be
              made.
            </p>
          )}
          {canManage && (
            <Button
              type="button"
              disabled={!changed || busy || (current.enabled && !schedule)}
              loading={busy && !confirming}
              onClick={() =>
                needsConfirmation ? setConfirming(true) : void save(false)
              }
            >
              Save scheduled collection
            </Button>
          )}
        </>
      )}
      {notice && <Alert severity="success">{notice}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {confirming && schedule && (
        <Dialog
          open
          size="standard"
          title={
            automation.enabled && !automation.suspended
              ? 'Change the collection schedule?'
              : 'Turn on scheduled collection?'
          }
          busy={busy}
          onClose={() => setConfirming(false)}
          actions={
            <Button onClick={() => void save(true)} loading={busy}>
              Confirm schedule
            </Button>
          }
        >
          <p>
            Your market will start saved-card payments automatically{' '}
            {scheduleText(schedule)}, {automation.timeZone} time, for each
            market date that does not have its own setting.
          </p>
          <p>
            Saving does not charge anyone. Dates whose collection time has
            already passed are not charged and are shown as missed. Each vendor
            is charged at most once per date for eligible fees covered by their
            saved-card authorization. Declined payments are not retried.
          </p>
          <p>
            Your billing permission is recorded with this schedule. If you lose
            it, scheduled collection is suspended until another manager saves
            it.
          </p>
        </Dialog>
      )}
    </section>
  );
}

const modeLabels: Record<OccurrenceAutomationMode, string> = {
  INHERIT: 'Use market default',
  CUSTOM: 'Custom schedule',
  DISABLED: 'Do not collect on a schedule',
};

function statusDetail(view: OccurrencePaymentAutomation) {
  switch (view.reason) {
    case null:
      return '';
    case 'MANUAL_INVOICING':
      return 'Your market uses Manual invoicing.';
    case 'AUTOMATION_DISABLED':
      return 'Scheduled collection is off for your market.';
    case 'OCCURRENCE_DISABLED':
      return 'Scheduled collection is off for this date.';
    case 'AUTOMATION_UNAVAILABLE':
      return 'Scheduled collection is unavailable in this environment.';
    case 'CONFIGURED_AFTER_SCHEDULED_TIME':
      return 'The collection time had already passed when this schedule took effect. Nobody was charged.';
    case 'EXECUTION_WINDOW_EXPIRED':
      return 'Collection did not start within 60 minutes of the scheduled time. Nobody was charged.';
    case 'AUTOMATION_AUTHORITY_INVALID':
      return suspendedText(view.reason);
    default:
      return collectionReason(view.reason);
  }
}

function runText(run: NonNullable<OccurrencePaymentAutomation['run']>) {
  const parts = [
    `${run.collected ?? 0} collected`,
    `${run.failed ?? 0} failed`,
    `${run.skipped} skipped`,
  ];
  if (run.unresolved) parts.push(`${run.unresolved} awaiting an outcome`);
  if (run.queued) parts.push(`${run.queued} not yet processed`);
  return parts.join(' · ');
}

/** Occurrence override and status, inside the existing occurrence page. */
export function OccurrenceScheduledCollection({
  api,
  occurrenceId,
  canManage,
}: {
  api: MarketOperationsApi;
  occurrenceId: number;
  canManage: boolean;
}) {
  const load = useCallback(
    async () =>
      (await api.read('BILLING', occurrenceId, { mode: 'PAYMENT_AUTOMATION' }))
        .paymentAutomation as OccurrencePaymentAutomation | null | undefined,
    [api, occurrenceId],
  );
  const state = useRead(`occurrence-payment-automation:${occurrenceId}`, load);
  const [draft, setDraft] = useState<{
    revision: number;
    mode: OccurrenceAutomationMode;
    value: Draft;
  }>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const view = state.data;
  if (!view)
    return state.error ? (
      <ReadState loading={false} error={state.error} retry={state.refresh} />
    ) : null;
  // Scheduling is an option within Automatic payments; without it there is nothing to show unless a run exists.
  if (!view.market.available && !view.run) return null;
  const current =
    draft?.revision === view.override.revision
      ? draft
      : {
          revision: view.override.revision,
          mode: view.override.mode,
          value: draftOf(view.override.schedule ?? view.market.schedule),
        };
  const schedule =
    current.mode === 'CUSTOM' ? scheduleOf(current.value) : undefined;
  const changed =
    current.mode !== view.override.mode ||
    (current.mode === 'CUSTOM' &&
      !sameSchedule(view.override.schedule, schedule));
  const editable =
    canManage &&
    view.market.available &&
    view.market.enabled &&
    view.status !== 'CANCELED' &&
    !busy;
  const [label, tone] = scheduledStatusLabels[view.status];
  const issues =
    view.status === 'COMPLETED' &&
    !!view.run &&
    (view.run.failed ?? 0) + view.run.skipped + (view.run.unresolved ?? 0) > 0;
  const update = (next: Partial<typeof current>) => {
    setError('');
    setNotice('');
    setDraft({ ...current, ...next });
  };

  async function save(confirm: boolean) {
    if (busy || (current.mode === 'CUSTOM' && !schedule)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.command({
        action: 'SAVE_OCCURRENCE_PAYMENT_AUTOMATION',
        expectedRevision: view!.override.revision,
        data: {
          occurrenceId,
          mode: current.mode,
          ...(schedule ? { schedule } : {}),
          confirm,
        },
      });
      setDraft(undefined);
      setNotice('Schedule saved for this date. Nobody was charged.');
    } catch (failure) {
      const issue = safeError(failure);
      setError(
        issue.code === 'STALE_DOMAIN_VERSION'
          ? 'This date’s schedule changed. Review the current setting and try again.'
          : issue.message,
      );
    } finally {
      setConfirming(false);
      setBusy(false);
      state.refresh();
    }
  }

  // Confirmation is needed whenever the saved setting leaves this date collecting on a schedule.
  const needsConfirmation = view.market.enabled && current.mode !== 'DISABLED';
  const confirmText =
    current.mode === 'CUSTOM' && schedule
      ? scheduleText(schedule)
      : view.market.summary;
  return (
    <SettingsPanel
      icon="credit-card"
      title="Scheduled payment collection"
      description="Whether this date’s saved-card payments start automatically, and when."
      module="market-workspace"
    >
      <dl className="application-detail-summary">
        <Fact icon={{ farmstand: 'info' }} label="Status">
          <Badge tone={issues ? 'warning' : tone}>
            {issues ? 'Completed with issues' : label}
          </Badge>
          {statusDetail(view) && <p>{statusDetail(view)}</p>}
        </Fact>
        <Fact icon={{ farmstand: 'calendar-days' }} label="Schedule">
          {view.effective.enabled
            ? `${view.effective.source === 'OCCURRENCE' ? 'Custom' : 'Market default'}: ${view.effective.summary}`
            : view.override.mode === 'DISABLED'
              ? 'Disabled for this date'
              : 'None'}
        </Fact>
        <Fact icon={{ utility: 'clock' }} label="Collection time">
          {view.scheduledFor ? (
            <>
              {date(view.scheduledFor, view.timeZone)}
              <p>
                Planned time. Payments start only for vendors who are eligible
                then.
              </p>
            </>
          ) : (
            'None'
          )}
        </Fact>
        {view.run && (
          <Fact icon={{ farmstand: 'receipt-text' }} label="Scheduled run">
            {runText(view.run)}
            <p>
              Open Collect payments or View collection results for each vendor’s
              outcome.
            </p>
          </Fact>
        )}
      </dl>
      {view.market.available && !view.market.enabled && (
        <p>
          Scheduled collection is off for your market. Turn it on in Settings,
          Payments, to collect this date on a schedule.
        </p>
      )}
      {(view.status === 'PROCESSING' || view.status === 'COMPLETED') && (
        <p>
          Scheduled collection already started for this date. Changing the
          setting does not affect it.
        </p>
      )}
      {canManage &&
        view.market.available &&
        view.market.enabled &&
        view.status !== 'CANCELED' && (
          <>
            <Control label="This date">
              {(id) => (
                <Select
                  id={id}
                  value={current.mode}
                  disabled={!editable}
                  onChange={(event) =>
                    update({
                      mode: event.target.value as OccurrenceAutomationMode,
                    })
                  }
                >
                  {(Object.keys(modeLabels) as OccurrenceAutomationMode[]).map(
                    (mode) => (
                      <option key={mode} value={mode}>
                        {modeLabels[mode]}
                      </option>
                    ),
                  )}
                </Select>
              )}
            </Control>
            {current.mode === 'CUSTOM' && (
              <ScheduleFields
                value={current.value}
                disabled={!editable}
                timeZone={view.timeZone}
                onChange={(value) => update({ value })}
              />
            )}
            <div className="ui-actions">
              <FarmstandButton
                disabled={
                  !editable ||
                  !changed ||
                  (current.mode === 'CUSTOM' && !schedule)
                }
                loading={busy && !confirming}
                onClick={() =>
                  needsConfirmation ? setConfirming(true) : void save(false)
                }
              >
                Save date schedule
              </FarmstandButton>
            </div>
          </>
        )}
      {notice && <Alert severity="success">{notice}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {confirming && (
        <Dialog
          open
          size="standard"
          title="Collect this date on a schedule?"
          busy={busy}
          onClose={() => setConfirming(false)}
          actions={
            <FarmstandButton onClick={() => void save(true)} loading={busy}>
              Confirm schedule
            </FarmstandButton>
          }
        >
          <p>
            Saved-card payments for this date will start automatically
            {confirmText ? ` ${confirmText}` : ''}, {view.timeZone} time.
          </p>
          <p>
            Saving does not charge anyone. If that time has already passed, the
            date is shown as missed and nobody is charged. Vendors are included
            only if they have a valid saved-card authorization and are eligible
            at that time.
          </p>
        </Dialog>
      )}
    </SettingsPanel>
  );
}
