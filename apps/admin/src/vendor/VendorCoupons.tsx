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
import { formatDate, formatMoney, parsePrice } from '@market/config';
import {
  Alert,
  Badge,
  Card,
  Dialog,
  EmptyState,
  Field,
  Input,
  Radio,
  SearchableMultiSelect,
  Select,
  TimezoneField,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import type { StatusTone } from '@market/ui/presentation';
import { usePhoneRecords } from '../market/mobile';
import { ReadState, useRead } from './common';
import { DiscountsMenu } from './DiscountsMenu';
import { localDateTime, saleOptions } from './ProductSales';
import { RowActionsMenu } from './RowActionsMenu';
import type { VendorService } from './service';
import './loyalty-reward-wizard.css';
import './product-sales.css';
import './vendor-coupons.css';

const pageSize = 20;
const states: Record<VendorCouponState, [string, StatusTone]> = {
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
const isUncertain = (error: AppError) =>
  ['network', 'unavailable', 'graphql', 'unknown'].includes(error.kind);
/** The backend keeps at least this much to pay after a fixed discount. */
const smallestRemainder = 100;

function discountLabel(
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

/** Single-page coupon form. Code and type stay fixed once a coupon exists. */
function CouponForm({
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

/** The Discounts page's Coupon codes view. */
export function VendorCoupons({ service }: { service: VendorService }) {
  const api = service.vendorCoupons;
  const sales = service.productSales;
  const phone = usePhoneRecords();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VendorCouponState | ''>('');
  const [skip, setSkip] = useState(0);
  const [editor, setEditor] = useState<{
    initial?: VendorCoupon;
    session: number;
  }>();
  const [editorBusy, setEditorBusy] = useState(false);
  const [action, setAction] = useState<VendorCoupon>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AppError>();
  const [notice, setNotice] = useState<{ text: string; failed?: boolean }>();
  const listRead = useCallback(
    () => api!.list(search, status || null, skip),
    [api, search, status, skip],
  );
  const choicesRead = useCallback(() => sales!.choices(), [sales]);
  const list = useRead(
    `coupons:${service.vendorId}:${search}:${status}:${skip}`,
    listRead,
    !!api,
  );
  // The vendor's currency comes from the same read as automatic discounts.
  const choices = useRead(service.vendorId, choicesRead, !!sales);
  if (!api) return <EmptyState title="Coupon codes unavailable" />;
  const currency = choices.data?.currency;
  const disabling = action?.status === 'ACTIVE';
  const uncertain = !!error && isUncertain(error);
  const openEditor = (initial?: VendorCoupon) => {
    setNotice(undefined);
    setEditor({ initial, session: Date.now() });
  };
  const closeAction = () => {
    // The outcome may be unknown or stale, so show the saved state again.
    if (error) list.refresh();
    setAction(undefined);
    setError(undefined);
  };
  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setNotice({ text: `${code} copied.` });
    } catch {
      setNotice({
        text: `${code} could not be copied. Select the code in the list and copy it.`,
        failed: true,
      });
    }
  }
  async function confirmAction() {
    if (!action || pending || uncertain) return;
    setPending(true);
    setError(undefined);
    try {
      await api!.edit(action, {
        value: action.value,
        minimum: action.minimum,
        status: disabling ? 'DISABLED' : 'ACTIVE',
      });
      setNotice({
        text: `${action.code} ${disabling ? 'disabled' : 'enabled'}.`,
      });
      setAction(undefined);
      setSkip(0);
      list.refresh();
    } catch (failure) {
      setError(safeError(failure));
    } finally {
      setPending(false);
    }
  }
  const create = (
    <FarmstandButton disabled={!currency} onClick={() => openEditor()}>
      <FarmstandIcon name="plus" />
      New coupon
    </FarmstandButton>
  );
  return (
    <div className="catalog-workspace product-sales vendor-coupons">
      <div className="catalog-page-heading">
        <h1>Discounts</h1>
        {create}
      </div>
      <DiscountsMenu view="coupons" />
      <p>
        Customers enter a code in their cart to get the discount. Share a code
        in an email, on a sign or in person.
      </p>
      {notice && (
        <Alert severity={notice.failed ? 'error' : 'success'}>
          {notice.text}
        </Alert>
      )}
      <FarmstandPanel>
        <div className="catalog-controls">
          <FarmstandSearch
            value={search}
            maxLength={80}
            onChange={(event) => {
              setSearch(event.target.value);
              setSkip(0);
            }}
            aria-label="Search coupon codes"
            placeholder="Search coupon codes"
          />
          <FarmstandSelect
            aria-label="Coupon status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setSkip(0);
            }}
          >
            <option value="">All statuses</option>
            {Object.entries(states).map(([value, [label]]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </FarmstandSelect>
          <FarmstandButton
            variant="secondary"
            onClick={list.refresh}
            disabled={list.loading}
          >
            Refresh
          </FarmstandButton>
        </div>
        <ReadState
          {...list}
          retry={list.refresh}
          label="Loading coupon codes"
        />
        {choices.error && <ReadState {...choices} retry={choices.refresh} />}
        {list.data &&
          (list.data.items.length ? (
            currency && (
              <FarmstandTable
                label="Coupon codes"
                headings={[
                  'Code',
                  'Discount',
                  'Minimum',
                  'Products',
                  'Ends',
                  'Status',
                  'Actions',
                ]}
                recordDetails={phone({ status: 5, action: 6 })}
              >
                {list.data.items.map((coupon) => (
                  <tr key={coupon.id}>
                    <th scope="row">{coupon.code}</th>
                    <td>{discountLabel(coupon, currency)}</td>
                    <td>
                      {coupon.minimum
                        ? formatMoney(coupon.minimum, currency)
                        : 'None'}
                    </td>
                    <td>
                      {coupon.eligibleVariantIds.length
                        ? `Selected products (${coupon.eligibleVariantIds.length})`
                        : 'All products'}
                    </td>
                    <td>
                      {coupon.endsAt
                        ? formatDate(coupon.endsAt, coupon.timezone ?? 'UTC')
                        : 'No end date'}
                    </td>
                    <td>
                      <Badge tone={states[coupon.state][1]}>
                        {states[coupon.state][0]}
                      </Badge>
                    </td>
                    <td>
                      <RowActionsMenu
                        name={coupon.code}
                        items={[
                          {
                            label: 'Edit',
                            icon: <UtilityIcon name="edit" />,
                            onSelect: () => openEditor(coupon),
                          },
                          {
                            label: 'Copy code',
                            icon: <UtilityIcon name="copy" />,
                            onSelect: () => void copy(coupon.code),
                          },
                          coupon.status === 'ACTIVE'
                            ? {
                                label: 'Disable',
                                icon: <UtilityIcon name="close" />,
                                onSelect: () => setAction(coupon),
                              }
                            : {
                                label: 'Enable',
                                icon: <UtilityIcon name="check" />,
                                onSelect: () => setAction(coupon),
                              },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </FarmstandTable>
            )
          ) : search || status ? (
            <EmptyState title="No coupon codes match">
              <p>Try a different code or status.</p>
            </EmptyState>
          ) : (
            <EmptyState title="No coupon codes yet" action={create}>
              <p>Create a code customers can enter in their cart.</p>
            </EmptyState>
          ))}
        {list.data && (skip > 0 || list.data.totalItems > pageSize) && (
          <FarmstandPagination
            summary={`${list.data.items.length ? skip + 1 : 0} to ${skip + list.data.items.length} of ${list.data.totalItems}`}
            hasPrevious={skip > 0}
            hasNext={skip + pageSize < list.data.totalItems}
            onPrevious={() => setSkip(Math.max(0, skip - pageSize))}
            onNext={() => setSkip(skip + pageSize)}
          />
        )}
      </FarmstandPanel>
      <Dialog
        open={!!editor && !!currency}
        title={editor?.initial ? 'Edit coupon' : 'New coupon'}
        size="wide"
        busy={editorBusy}
        onClose={() => {
          setEditor(undefined);
          list.refresh();
        }}
      >
        {editor && currency && (
          <CouponForm
            key={editor.session}
            api={api}
            service={service}
            currency={currency}
            initial={editor.initial}
            onBusyChange={setEditorBusy}
            onSaved={(coupon) => {
              setNotice({
                text: `${coupon.code} ${editor.initial ? 'updated' : 'created'}.`,
              });
              setEditor(undefined);
              setSkip(0);
              list.refresh();
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={!!action}
        title={disabling ? 'Disable coupon' : 'Enable coupon'}
        busy={pending}
        onClose={closeAction}
        actions={
          <FarmstandButton
            onClick={() => void confirmAction()}
            loading={pending}
            disabled={uncertain}
          >
            {disabling ? 'Disable coupon' : 'Enable coupon'}
          </FarmstandButton>
        }
      >
        {action && (
          <>
            <p>
              <strong>{action.code}</strong>
            </p>
            <p>
              {disabling
                ? 'Customers who have not paid yet will lose this discount.'
                : 'Customers will be able to use this code again.'}
            </p>
            {!disabling &&
              action.endsAt &&
              new Date(action.endsAt) <= new Date() && (
                <Alert severity="warning">
                  Its end date has passed, so the code stays expired until you
                  edit it and choose a later date.
                </Alert>
              )}
          </>
        )}
        {error && (
          <Alert severity="error" role="alert">
            {error.message}
          </Alert>
        )}
        {uncertain && (
          <Alert severity="warning">
            The change could not be confirmed. Close this dialog and check the
            coupon list before trying again.
          </Alert>
        )}
      </Dialog>
    </div>
  );
}
