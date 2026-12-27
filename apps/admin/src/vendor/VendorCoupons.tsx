import { useCallback, useRef, useState, type FormEvent } from 'react';
import {
  safeError,
  type AppError,
  type VendorCoupon,
  type VendorCouponChange,
  type VendorCouponKind,
  type VendorCouponsApi,
  type VendorCouponState,
} from '@market/api';
import { formatMoney, parsePrice } from '@market/config';
import {
  Alert,
  Card,
  Field,
  Input,
  Radio,
  SearchableMultiSelect,
  Select,
  TimezoneField,
  UtilityIcon,
} from '@market/ui';
import { FarmstandButton, FarmstandIcon } from '@market/ui/farmstand';
import type { StatusTone } from '@market/ui/presentation';
import { ReadState, useRead } from './common';
import { localDateTime, saleOptions } from './ProductSales';
import type { VendorService } from './service';
import './loyalty-reward-wizard.css';
import './product-sales.css';
import './vendor-coupons.css';

/** Coupon states with their badge tone, for the merged Discounts list. */
export const couponStates: Record<VendorCouponState, [string, StatusTone]> = {
  ACTIVE: ['Active', 'success'],
  EXPIRED: ['Expired', 'neutral'],
  DISABLED: ['Disabled', 'neutral'],
};
const kinds: Record<VendorCouponKind, [string, string]> = {
  PERCENTAGE: [
    'Percentage off',
    'Take a percentage off the order, like 10% off.',
  ],
  FIXED: [
    'Fixed amount off the order',
    'Take a set amount off the order once, like $5 off.',
  ],
};
/** A failure that leaves the outcome unknown, as in the sale wizard. */
export const isUncertain = (error: AppError) =>
  ['network', 'unavailable', 'graphql', 'unknown'].includes(error.kind);
/** The backend keeps at least this much to pay after a fixed discount. */
const smallestRemainder = 100;

export function couponDiscountLabel(
  coupon: Pick<VendorCoupon, 'kind' | 'value'>,
  currency: string,
) {
  return coupon.kind === 'PERCENTAGE'
    ? `${coupon.value}% off`
    : `${formatMoney(coupon.value, currency)} off`;
}

type Draft = {
  code: string;
  kind: VendorCouponKind;
  amount: string;
  minimum: string;
  selected: boolean;
  variantIds: readonly string[];
  end: string;
};
type Problems = Partial<
  Record<'code' | 'amount' | 'minimum' | 'products' | 'end', string>
>;

/**
 * Single-page coupon form, opened from the merged Discounts page
 * (`ProductSales`). Code and type stay fixed once a coupon exists.
 */
export function CouponForm({
  api,
  service,
  currency,
  initial,
  onSaved,
  onBusyChange,
}: {
  api: VendorCouponsApi;
  service: VendorService;
  currency: string;
  initial?: VendorCoupon;
  onSaved: (coupon: VendorCoupon) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const digits =
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const money = (value: number) => (value / 10 ** digits).toFixed(digits);
  const initialZone = initial?.timezone ?? 'America/Chicago';
  const initialEnd = initial?.endsAt
    ? localDateTime(new Date(initial.endsAt), initialZone)
    : '';
  const [draft, setDraft] = useState<Draft>(() => ({
    code: initial?.code ?? '',
    kind: initial?.kind ?? 'PERCENTAGE',
    amount: !initial
      ? ''
      : initial.kind === 'PERCENTAGE'
        ? String(initial.value)
        : money(initial.value),
    minimum: initial?.minimum ? money(initial.minimum) : '',
    selected: !!initial?.eligibleVariantIds.length,
    variantIds: initial?.eligibleVariantIds ?? [],
    end: initialEnd,
  }));
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<AppError>();
  const [uncertain, setUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const readOptions = useCallback(() => saleOptions(service), [service]);
  const options = useRead(
    `coupon-options:${service.vendorId}`,
    readOptions,
    draft.selected,
  );
  function update(patch: Partial<Draft>) {
    setProblems({});
    setError(undefined);
    setDraft((current) => ({ ...current, ...patch }));
  }
  const amount = (value: string) => {
    try {
      return parsePrice(value.trim(), currency);
    } catch {
      return undefined;
    }
  };
  /** Checks the form for clear wording; the backend applies the same rules. */
  function read(): { values?: VendorCouponChange; problems: Problems } {
    const found: Problems = {};
    const code = draft.code.trim().toUpperCase();
    if (!initial && (!/^[A-Z0-9_-]{4,30}$/.test(code) || /^LR_/.test(code)))
      found.code =
        'Use 4 to 30 letters, numbers, hyphens or underscores. Codes cannot start with LR_.';
    const value =
      draft.kind === 'PERCENTAGE'
        ? Number(draft.amount || NaN)
        : (amount(draft.amount) ?? NaN);
    if (
      draft.kind === 'PERCENTAGE' &&
      !(Number.isInteger(value) && value >= 1 && value <= 99)
    )
      found.amount = 'Enter a whole percentage from 1 to 99.';
    if (draft.kind === 'FIXED' && !(value > 0))
      found.amount = 'Enter an amount off greater than zero.';
    const minimum = draft.minimum.trim() ? amount(draft.minimum) : 0;
    if (minimum === undefined)
      found.minimum = 'Enter the minimum purchase as an amount, like 25.00.';
    else if (
      draft.kind === 'FIXED' &&
      value > 0 &&
      minimum < value + smallestRemainder
    )
      found.minimum = `Enter at least ${formatMoney(value + smallestRemainder, currency)}, which is $1.00 more than the discount.`;
    if (draft.selected && !draft.variantIds.length)
      found.products = 'Choose at least one product.';
    const timezone = String(
      (form.current && new FormData(form.current).get('timezone')) ?? '',
    );
    const endChanged =
      draft.end !== initialEnd || (!!draft.end && timezone !== initialZone);
    if (draft.end && endChanged && !timezone)
      found.end = 'Choose a time zone for the end date.';
    if (Object.keys(found).length) return { problems: found };
    return {
      problems: found,
      values: {
        value,
        minimum: minimum!,
        status: initial?.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
        eligibleVariantIds: draft.selected ? draft.variantIds : [],
        end: !endChanged
          ? undefined
          : draft.end
            ? { localEnd: draft.end, timezone }
            : null,
      },
    };
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || uncertain) return;
    const { values, problems: found } = read();
    setProblems(found);
    if (!values) {
      const first = (['code', 'amount', 'minimum', 'end'] as const).find(
        (key) => found[key],
      );
      if (first)
        form.current
          ?.querySelector<HTMLInputElement>(`#coupon-${first}`)
          ?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    onBusyChange(true);
    setError(undefined);
    try {
      onSaved(
        initial
          ? await api.edit(initial, values)
          : await api.create({
              code: draft.code.trim().toUpperCase(),
              kind: draft.kind,
              value: values.value,
              minimum: values.minimum,
              eligibleVariantIds: values.eligibleVariantIds ?? [],
              ...(values.end ?? {}),
            }),
      );
    } catch (cause) {
      const safe = safeError(cause);
      if (safe.code === 'COUPON_CODE_TAKEN')
        setProblems({ code: safe.message });
      else setError(safe);
      if (isUncertain(safe)) setUncertain(true);
    } finally {
      saving.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }
  const describe = (key: keyof Problems, help?: string) => ({
    'aria-invalid': problems[key] ? true : undefined,
    'aria-describedby':
      [problems[key] ? `coupon-${key}-error` : '', help]
        .filter(Boolean)
        .join(' ') || undefined,
  });
  return (
    <form
      ref={form}
      className="reward-wizard coupon-form"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <fieldset disabled={busy} className="reward-wizard-fields">
        <p className="reward-field-help">
          Replaces automatic discounts on the items it covers. You fund the
          discount. Works on your website, at your markets and in POS.
        </p>
        {!initial && (
          <div
            className="reward-type-grid sale-kind-grid"
            role="radiogroup"
            aria-label="Coupon type"
          >
            {(Object.keys(kinds) as VendorCouponKind[]).map((kind) => (
              <Card
                key={kind}
                spacing="contained"
                padding="none"
                className="reward-type-choice"
                data-selected={draft.kind === kind}
              >
                <label>
                  <Radio
                    name="coupon-kind"
                    aria-label={kinds[kind][0]}
                    checked={draft.kind === kind}
                    onChange={() => update({ kind, amount: '' })}
                  />
                  <span className="reward-type-check" aria-hidden="true">
                    <UtilityIcon name="check" />
                  </span>
                  <FarmstandIcon name={kind === 'FIXED' ? 'tag' : 'percent'} />
                  <strong>{kinds[kind][0]}</strong>
                  <span>{kinds[kind][1]}</span>
                </label>
              </Card>
            ))}
          </div>
        )}
        <div className="reward-details-grid">
          <div className="sale-wide-field">
            <Field
              id="coupon-code"
              label={initial ? 'Code' : 'Code *'}
              error={problems.code}
            >
              <Input
                id="coupon-code"
                className="coupon-code-input"
                value={draft.code}
                maxLength={30}
                autoComplete="off"
                spellCheck={false}
                readOnly={!!initial}
                required
                {...describe('code', 'coupon-code-help')}
                onChange={(event) => update({ code: event.target.value })}
              />
              <p id="coupon-code-help" className="reward-field-help">
                {initial
                  ? `${kinds[initial.kind][0]}. The code and type cannot be changed. Create a new coupon instead.`
                  : 'Customers can use a code any number of times until it ends or you disable it.'}
              </p>
            </Field>
          </div>
          <Field
            id="coupon-amount"
            label={
              draft.kind === 'PERCENTAGE'
                ? 'Percentage off *'
                : `Amount off (${currency}) *`
            }
            error={problems.amount}
          >
            <Input
              id="coupon-amount"
              inputMode={draft.kind === 'PERCENTAGE' ? 'numeric' : 'decimal'}
              value={draft.amount}
              required
              {...describe('amount')}
              onChange={(event) => update({ amount: event.target.value })}
            />
          </Field>
          <Field
            id="coupon-minimum"
            label={`Minimum purchase (${currency})${draft.kind === 'FIXED' ? ' *' : ''}`}
            error={problems.minimum}
          >
            <Input
              id="coupon-minimum"
              inputMode="decimal"
              value={draft.minimum}
              required={draft.kind === 'FIXED'}
              {...describe('minimum', 'coupon-minimum-help')}
              onChange={(event) => update({ minimum: event.target.value })}
            />
            <p id="coupon-minimum-help" className="reward-field-help">
              {draft.kind === 'FIXED'
                ? 'At least $1.00 more than the discount. '
                : 'Optional. '}
              Counts the products this code covers.
            </p>
          </Field>
          <Field id="coupon-scope" label="Products">
            <Select
              id="coupon-scope"
              value={draft.selected ? 'SELECTED' : 'ALL'}
              onChange={(event) =>
                update({ selected: event.target.value === 'SELECTED' })
              }
            >
              <option value="ALL">All products</option>
              <option value="SELECTED">Selected products</option>
            </Select>
          </Field>
          {draft.selected && (
            <div className="sale-wide-field">
              <SearchableMultiSelect
                label="Selected products *"
                options={(options.data?.VARIANTS ?? []).map((option) => ({
                  value: option.id,
                  label: option.name,
                }))}
                value={draft.variantIds}
                loading={options.loading}
                onChange={(variantIds) => update({ variantIds })}
                placeholder="Search products"
              />
              <ReadState
                {...options}
                retry={options.refresh}
                skeleton="spinner"
              />
              {problems.products && (
                <Alert severity="error" role="alert">
                  {problems.products}
                </Alert>
              )}
            </div>
          )}
          <Field
            id="coupon-end"
            label="End date (optional)"
            error={problems.end}
          >
            <Input
              id="coupon-end"
              type="datetime-local"
              value={draft.end}
              {...describe('end', 'coupon-end-help')}
              onChange={(event) => update({ end: event.target.value })}
            />
            <p id="coupon-end-help" className="reward-field-help">
              Leave empty to keep the code working until you disable it.
            </p>
          </Field>
          {draft.end && <TimezoneField value={initialZone} />}
        </div>
        {error && (
          <Alert severity="error" role="alert">
            {error.message}
          </Alert>
        )}
        {uncertain && (
          <Alert severity="warning">
            The save could not be confirmed. Close this dialog and check the
            coupon list before trying again.
          </Alert>
        )}
        <div className="reward-wizard-actions coupon-form-actions">
          <FarmstandButton type="submit" loading={busy} disabled={uncertain}>
            {initial ? 'Save changes' : 'Create coupon'}
          </FarmstandButton>
        </div>
      </fieldset>
    </form>
  );
}
