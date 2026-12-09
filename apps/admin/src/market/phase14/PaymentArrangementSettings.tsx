import { useCallback, useId, useState } from 'react';
import {
  safeError,
  type MarketOperationsApi,
  type MarketPaymentArrangement,
  type MarketPaymentAutomation,
  type OperationsCommand,
  type PaymentArrangement,
} from '@market/api';
import { Alert, Button, Dialog, Radio } from '@market/ui';
import { ReadState, useRead } from '../common';
import { useRefreshBoothFeesOnFocus } from '../../vendor/membership-agreements';
import { ScheduledCollectionSettings } from './ScheduledCollection';
import './payment-arrangement.css';

export const paymentArrangementHeading = 'Choose how you collect booth fees';

const choices = [
  {
    value: 'MANUAL_INVOICING',
    label: 'Manual invoicing',
    description:
      'Create and send invoices to vendors. Vendors can pay online or directly through your market.',
    confirmation:
      'Vendors will pay invoices themselves. Existing invoices and financial records will be preserved. This change applies to your entire market.',
  },
  {
    value: 'AUTOMATIC_PAYMENTS',
    label: 'Automatic payments',
    description:
      'Vendors agree to your booth fees and authorize a saved card. Your market collects booth fees from that card for approved market dates.',
    confirmation:
      'Your applications will include booth fees and financial terms. Vendor business owners will need to accept these terms and authorize a card before automatic payments can begin. This change applies to your entire market. Existing invoices will not be charged automatically.',
  },
] as const;

export function MarketPaymentArrangementSettings({
  api,
  marketId,
  canManage,
  canSchedule = false,
}: {
  api: MarketOperationsApi;
  marketId: string;
  canManage: boolean;
  /** Billing and settings permission: scheduled collection starts unattended payments. */
  canSchedule?: boolean;
}) {
  const load = useCallback(() => api.read('PAYMENT_ARRANGEMENT'), [api]);
  const state = useRead(`market-payment-arrangement:${marketId}`, load, true, {
    retainPreviousData: true,
  });
  useRefreshBoothFeesOnFocus(state.refresh);
  return (
    <>
      <ReadState
        loading={state.loading && !state.data}
        error={state.error}
        retry={state.refresh}
      />
      {state.data?.paymentArrangement && (
        <PaymentArrangementSelector
          state={state.data.paymentArrangement}
          canManage={canManage}
          run={api.command}
          refresh={state.refresh}
          embedded
        />
      )}
      {state.data?.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS' &&
        state.data.paymentAutomation && (
          <ScheduledCollectionSettings
            automation={state.data.paymentAutomation as MarketPaymentAutomation}
            canManage={canSchedule}
            run={api.command}
            refresh={state.refresh}
          />
        )}
    </>
  );
}

export function PaymentArrangementSelector({
  state,
  canManage,
  run,
  refresh,
  embedded = false,
}: {
  state: MarketPaymentArrangement;
  canManage: boolean;
  run: (command: OperationsCommand) => Promise<unknown>;
  refresh?: () => void;
  embedded?: boolean;
}) {
  const id = useId();
  // Two arrangements only. Optional scheduled collection is a setting within Automatic payments (Phase F).
  const [draft, setDraft] = useState<{
    version: number;
    arrangement: PaymentArrangement;
  }>();
  const [saved, setSaved] = useState<MarketPaymentArrangement>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = saved && saved.version > state.version ? saved : state;
  const currentDraft = draft?.version === current.version ? draft : undefined;
  const selected = currentDraft?.arrangement ?? current.arrangement;
  const changed = selected !== current.arrangement;
  const [confirmation, setConfirmation] = useState<{
    version: number;
    arrangement: PaymentArrangement;
  }>();
  const target = choices.find(
    (choice) => choice.value === confirmation?.arrangement,
  );
  async function save() {
    if (!confirmation || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = (await run({
        action: 'SAVE_PAYMENT_ARRANGEMENT',
        expectedRevision: confirmation.version,
        data: { arrangement: confirmation.arrangement, confirm: true },
      })) as MarketPaymentArrangement | undefined;
      if (!result) return;
      setSaved(result);
      setDraft(undefined);
    } catch (failure) {
      const issue = safeError(failure);
      setError(
        issue.code === 'STALE_DOMAIN_VERSION'
          ? 'Your market payment arrangement changed. Review the current setting and try again.'
          : issue.message,
      );
    } finally {
      setConfirmation(undefined);
      setBusy(false);
      refresh?.();
    }
  }
  return (
    <>
      <fieldset disabled={!canManage || busy} aria-describedby={`${id}-scope`}>
        <legend className={embedded ? 'sr-only' : undefined}>
          {paymentArrangementHeading}
        </legend>
        <p id={`${id}-scope`}>
          This setting applies to your entire market, including all applications
          and vendor memberships.
        </p>
        {choices.map((choice) => (
          <div key={choice.value}>
            <label className="payment-arrangement-choice">
              <Radio
                name={id}
                value={choice.value}
                checked={selected === choice.value}
                disabled={
                  choice.value === 'AUTOMATIC_PAYMENTS' &&
                  !current.automaticAvailable
                }
                aria-describedby={`${id}-${choice.value}`}
                onChange={() => {
                  setError('');
                  setDraft({
                    version: current.version,
                    arrangement: choice.value,
                  });
                }}
              />{' '}
              {choice.label}
            </label>
            <p id={`${id}-${choice.value}`}>{choice.description}</p>
          </div>
        ))}
        {canManage && current.automaticAvailable && (
          <Button
            type="button"
            disabled={!changed}
            onClick={() =>
              setConfirmation({
                version: current.version,
                arrangement: selected,
              })
            }
          >
            Save payment arrangement
          </Button>
        )}
      </fieldset>
      {current.automaticAvailable ? (
        <Alert severity="info">
          Automatic payments allow a market manager to review and request
          collection of covered booth fees with the vendor’s authorization.
        </Alert>
      ) : (
        <p>Automatic payments are still in development.</p>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {target && (
        <Dialog
          open
          size="standard"
          title={`Switch to ${target.label.toLowerCase()}?`}
          busy={busy}
          onClose={() => setConfirmation(undefined)}
          actions={
            <Button onClick={() => void save()} loading={busy}>
              Confirm change
            </Button>
          }
        >
          <p>{target.confirmation}</p>
          {target.value === 'AUTOMATIC_PAYMENTS' ? (
            <p>
              Vendors will need to review the updated payment terms. Automatic
              charging is still in development.
            </p>
          ) : (
            <p>
              Saved card authorizations stop applying. Vendors who switch back
              later must authorize a card again.
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
