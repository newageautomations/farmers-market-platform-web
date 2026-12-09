import { useEffect, useRef, useState } from 'react';
import {
  safeError,
  type FinancialTermsUpdateConfirmation,
  type MarketOperationsApi,
  type PricingChange,
} from '@market/api';
import { Alert } from '@market/ui';
import { Check, moneyLabel } from './common';

/**
 * Phase G.3 manager acknowledgment before a booth or rental price change that
 * sends updated financial terms to vendors (a new active type, a price
 * increase, or a restore). The server decides whether a change qualifies and
 * how many vendors it affects, and rejects a qualifying save without the
 * acknowledgment for exactly the price being saved. Shared by the booth type
 * dialog, inline booth type creation in the layout editor and the rental
 * dialogs.
 *
 * Why new: no existing component asks for an acknowledgment that depends on a
 * server check of the value being edited. Composes the shared Alert and the
 * approved labelled checkbox row (`Check animated`).
 */

export const pricingUpdateAcknowledgment =
  'I understand that this change will send updated financial terms to affected vendors.';
export const pricingUpdateSaved =
  'Prices updated. Affected vendors will receive updated financial terms shortly.';

export type CheckPricingChange = (input: {
  kind: 'BOOTH' | 'RENTAL';
  id?: number;
  priceMinor: number;
  active?: boolean;
}) => Promise<PricingChange>;

export function pricingChangeChecker(
  api: Pick<MarketOperationsApi, 'read'>,
): CheckPricingChange {
  return async (input) => {
    const data = await api.read('APPLICATIONS', undefined, {
      mode: 'PRICING_CHANGE',
      ...input,
    });
    if (!data.pricingChange) throw new Error('PRICING_CHANGE_UNAVAILABLE');
    return data.pricingChange;
  };
}

export type PricingConfirmationState = {
  change: PricingChange | null;
  checking: boolean;
  error: string;
  confirmed: boolean;
  setConfirmed: (value: boolean) => void;
  /** False while the check runs or while a required acknowledgment is missing. */
  ready: boolean;
  /** The server rejected a save without the acknowledgment: ask for it. */
  require: () => void;
  /** The acknowledgment is required for this price. */
  required: boolean;
  /** Sent with the save as `financialTermsUpdate` when acknowledged. */
  confirmation: FinancialTermsUpdateConfirmation | undefined;
  /** Currency of the edited price, for the before-and-after line. */
  currency: string;
};

/**
 * Checks the edited price with the server and tracks the acknowledgment. The
 * acknowledgment is bound to one price: editing the price clears it.
 */
export function usePricingConfirmation(
  check: CheckPricingChange | undefined,
  input: {
    kind: 'BOOTH' | 'RENTAL';
    id?: number;
    priceMinor: number | null;
    active?: boolean;
    currency?: string;
  },
): PricingConfirmationState {
  // The latest check result, for the values it was made with.
  const [result, setResult] = useState<{
    key: string;
    change: PricingChange | null;
    error: string;
  }>();
  const [confirmedFor, setConfirmedFor] = useState<string>();
  const [forcedFor, setForcedFor] = useState<string>();
  // Callers may build the checker on each render; only the edited values re-check.
  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  });
  const enabled = !!check;
  const key =
    input.priceMinor == null
      ? ''
      : `${input.kind}:${input.id ?? 'new'}:${input.priceMinor}:${input.active !== false}`;
  useEffect(() => {
    const run = checkRef.current;
    if (!run || !key || input.priceMinor == null) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      run({
        kind: input.kind,
        ...(input.id != null && { id: input.id }),
        priceMinor: input.priceMinor!,
        active: input.active !== false,
      })
        .then((change) => !cancelled && setResult({ key, change, error: '' }))
        .catch(
          (failure) =>
            !cancelled &&
            setResult({ key, change: null, error: safeError(failure).message }),
        );
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // The key covers every input that changes the result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  const current = result?.key === key ? result : undefined;
  const change = current?.change ?? null;
  const error = current?.error ?? '';
  const checking = enabled && !!key && !current;
  const required = !!change?.requiresConfirmation || forcedFor === key;
  const confirmed = required && confirmedFor === key;
  return {
    change,
    checking,
    error,
    confirmed,
    required,
    setConfirmed: (value) => setConfirmedFor(value ? key : undefined),
    // A failed check does not block the save: the server still enforces the
    // acknowledgment, and its refusal turns it on here through `require`.
    ready: !check || (!checking && (!required || confirmed)),
    require: () => setForcedFor(key),
    currency: input.currency ?? 'USD',
    confirmation:
      required && confirmed && input.priceMinor != null
        ? { confirmed: true, priceMinor: input.priceMinor }
        : undefined,
  };
}

/** The mandatory warning and the initially unchecked acknowledgment. */
export function PricingUpdateConfirmation({
  state,
  disabled = false,
}: {
  state: PricingConfirmationState;
  disabled?: boolean;
}) {
  if (!state.required) return null;
  const change = state.change;
  const count = change?.affectedVendors ?? 0;
  const price = (minor: number) =>
    minor === 0 ? 'Free' : moneyLabel(minor, state.currency);
  return (
    <>
      <Alert severity="warning">
        {change && (
          <>
            {change.previousPriceMinor == null
              ? `New price: ${price(change.priceMinor)}.`
              : change.previousPriceMinor === change.priceMinor
                ? `Price: ${price(change.priceMinor)}, available again.`
                : `Price: ${price(change.previousPriceMinor)} → ${price(change.priceMinor)}.`}{' '}
          </>
        )}
        {count > 0
          ? `Saving this price sends updated financial terms to ${count} ${count === 1 ? 'vendor' : 'vendors'} who pay automatically.`
          : 'Saving this price sends updated financial terms to vendors who pay automatically.'}{' '}
        They receive a notification and email after you finish making pricing
        changes. Each vendor keeps their current terms until they accept the
        update. Invoices already issued keep their amounts.
      </Alert>
      <Check
        animated
        label={pricingUpdateAcknowledgment}
        checked={state.confirmed}
        disabled={disabled}
        onChange={state.setConfirmed}
      />
    </>
  );
}
