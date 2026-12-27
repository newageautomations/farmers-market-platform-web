import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  safeError,
  type AppError,
  type ProductSaleInput,
  type ProductSalesApi,
  type ProductSaleStatus,
  type VendorCoupon,
  type VendorCouponState,
  type VendorProductSale,
  type VendorProductSaleChoices,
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
  usTimezones,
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
import { usePhoneRecords, usePhoneSheet } from '../market/mobile';
import { useWizardDialogHeight, WizardProgress } from '../WizardProgress';
import { ReadState, useRead } from './common';
import { categoryOptions } from './product-taxonomy';
import { RowActionsMenu } from './RowActionsMenu';
import type { CatalogProduct, VendorService } from './service';
import {
  CouponForm,
  couponDiscountLabel,
  couponStates,
  isUncertain,
} from './VendorCoupons';
import './loyalty-reward-wizard.css';
import './product-sales.css';
import './vendor-coupons.css';

const pageSize = 20;
const states: Record<ProductSaleStatus, [string, StatusTone]> = {
  DRAFT: ['Draft', 'neutral'],
  SCHEDULED: ['Scheduled', 'info'],
  ACTIVE: ['Active', 'success'],
  ENDED: ['Ended', 'neutral'],
  CANCELLED: ['Cancelled', 'neutral'],
  ARCHIVED: ['Archived', 'neutral'],
};
const scopes: Record<ProductSaleInput['scope'], string> = {
  ALL: 'All eligible products',
  PRODUCTS: 'Selected products',
  VARIANTS: 'Selected variants',
  CATEGORIES: 'Selected categories',
};
const contexts: Record<ProductSaleInput['context'], string> = {
  ALL: 'Vendor storefront and Market pickup',
  VENDOR_STOREFRONT: 'Vendor storefront only',
  MARKET_PICKUP: 'Market pickup orders',
};
const kinds = {
  PERCENTAGE: {
    label: 'Percentage off',
    description: 'Take a percentage off the regular price, like 20% off.',
  },
  FIXED: {
    label: 'Fixed amount per unit',
    description: 'Take a set amount off each unit, like $1 off.',
  },
} as const;
const steps = ['Discount', 'Products', 'Schedule', 'Review & publish'];
const stageCopy = [
  [
    'Set up the discount',
    'Name the discount and choose how much shoppers save.',
  ],
  [
    'Choose products',
    'Pick which products are discounted and where shoppers see the sale price.',
  ],
  ['Set the schedule', 'Choose when the discount starts and ends.'],
  [
    'Review and publish',
    'Check the discount and its sample prices. You can save it as a draft or publish it now.',
  ],
] as const;

export function localDateTime(value: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(value).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Formats a `datetime-local` value as entered, without shifting time zones. */
function localLabel(value: string) {
  const date = new Date(`${value}:00Z`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(date)
    : value;
}

export async function saleOptions(service: VendorService) {
  const items: CatalogProduct[] = [];
  for (;;) {
    const page = await service.catalog('', items.length);
    items.push(...page.items);
    if (items.length >= page.totalItems || !page.items.length) break;
  }
  const taxonomy = service.taxonomy ? await service.taxonomy.hierarchy() : [];
  return {
    PRODUCTS: items.map((item) => ({ id: item.id, name: item.name })),
    VARIANTS: items.flatMap((item) =>
      item.variants.map((variant) => ({
        id: variant.id,
        name: `${item.name} · ${variant.name}`,
      })),
    ),
    CATEGORIES: categoryOptions(taxonomy)
      .filter((item) => item.node.active)
      .map((item) => ({ id: item.node.id, name: item.label })),
  };
}

type SaleDraft = {
  name: string;
  label: string;
  kind: ProductSaleInput['kind'];
  amount: string;
  scope: ProductSaleInput['scope'];
  scopeIds: readonly string[];
  context: ProductSaleInput['context'];
  occurrenceIds: readonly string[];
  start: string;
  end: string;
  timezone: string;
};

function saleValue(draft: SaleDraft, currency: string) {
  return draft.kind === 'PERCENTAGE'
    ? Number(draft.amount)
    : parsePrice(draft.amount, currency);
}

/**
 * Four-stage sale editor in the shared reward wizard presentation
 * (WizardProgress, eased dialog height, published check). No shared wizard
 * owns this workflow; the stages compose existing fields and selectors.
 */
function SaleWizard({
  api,
  service,
  choices,
  initial,
  duplicate,
  onSaved,
  onClose,
  onBusyChange,
}: {
  api: ProductSalesApi;
  service: VendorService;
  choices: VendorProductSaleChoices;
  initial?: VendorProductSale;
  duplicate: boolean;
  onSaved: () => void;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const edit = !!initial && !duplicate;
  const scheduledEdit = edit && initial.status === 'SCHEDULED';
  const currency = choices.currency;
  const minorDigits =
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const initialAmount = initial
    ? initial.kind === 'PERCENTAGE'
      ? String(initial.value)
      : (initial.value / 10 ** minorDigits).toFixed(minorDigits)
    : '';
  const [draft, setDraft] = useState<SaleDraft>(() => {
    const timezone = initial?.timezone ?? 'America/Chicago';
    const now = new Date();
    return {
      name: initial
        ? `${initial.name}${duplicate ? ' copy' : ''}`.slice(0, 100)
        : '',
      label: initial?.label ?? '',
      kind: initial?.kind ?? 'PERCENTAGE',
      amount: initialAmount,
      scope: initial?.scope ?? 'ALL',
      scopeIds: initial?.scopeIds ?? [],
      context: initial?.context ?? 'ALL',
      occurrenceIds: initial?.occurrenceIds ?? [],
      start: localDateTime(edit ? new Date(initial.startsAt) : now, timezone),
      end: localDateTime(
        edit
          ? new Date(initial.endsAt)
          : new Date(now.getTime() + 24 * 3600_000),
        timezone,
      ),
      timezone,
    };
  });
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState<AppError>();
  const saving = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const captureHeight = useWizardDialogHeight(root, `${step}:${saved}`);
  // A Vendor phone shortens the two final actions so they share one line.
  const phone = usePhoneSheet();
  const previousStage = useRef(`${step}:${saved}`);
  useEffect(() => {
    const current = `${step}:${saved}`;
    if (previousStage.current !== current)
      heading.current?.focus({ preventScroll: true });
    previousStage.current = current;
  }, [step, saved]);
  const update = (patch: Partial<SaleDraft>) => {
    setProblem('');
    setDraft((current) => ({ ...current, ...patch }));
  };
  const readOptions = useCallback(() => saleOptions(service), [service]);
  const options = useRead(
    `sale-options:${service.vendorId}`,
    readOptions,
    draft.scope !== 'ALL',
  );
  const scopeOptions =
    draft.scope === 'ALL'
      ? []
      : (options.data?.[draft.scope] ?? []).map((option) => ({
          value: option.id,
          label: option.name,
        }));

  const input = useMemo((): ProductSaleInput | undefined => {
    try {
      return {
        name: draft.name.trim(),
        label: draft.label.trim(),
        currency,
        kind: draft.kind,
        value: saleValue(draft, currency),
        scope: draft.scope,
        context: draft.context,
        scopeIds: draft.scope === 'ALL' ? [] : draft.scopeIds,
        occurrenceIds:
          draft.context === 'MARKET_PICKUP' ? draft.occurrenceIds : [],
        localStart: draft.start,
        localEnd: draft.end,
        timezone: draft.timezone,
      };
    } catch {
      return undefined;
    }
  }, [draft, currency]);
  const previewRead = useCallback(() => api.preview(input!), [api, input]);
  const preview = useRead(
    `sale-preview:${JSON.stringify(input)}`,
    previewRead,
    step === 3 && !!input,
  );

  /** The time zone select is uncontrolled; keep its value across stages. */
  function harvestTimezone() {
    if (step !== 2 || !form.current) return;
    const zone = new FormData(form.current).get('timezone');
    if (typeof zone === 'string' && zone) update({ timezone: zone });
  }
  function move(next: number) {
    harvestTimezone();
    captureHeight();
    setProblem('');
    setError(undefined);
    setStep(next);
  }
  function validate() {
    if (step === 0) {
      if (!draft.label.trim()) return 'Enter a customer-facing name.';
      if (!draft.name.trim()) return 'Enter an internal name.';
      try {
        const amount = saleValue(draft, currency);
        if (
          draft.kind === 'PERCENTAGE' &&
          (!Number.isInteger(amount) || amount < 1 || amount > 99)
        )
          return 'Enter a whole percentage from 1 to 99.';
        if (draft.kind === 'FIXED' && !(amount > 0))
          return 'Enter an amount off greater than zero.';
      } catch {
        return `Enter the amount off as a valid ${currency} amount.`;
      }
    }
    if (step === 1 && draft.scope !== 'ALL' && !draft.scopeIds.length)
      return `Choose at least one ${scopes[draft.scope].replace('Selected ', '').replace(/s$/, '')}.`;
    if (step === 2 && draft.end <= draft.start)
      return 'The end must be later than the start.';
    return '';
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || saved) return;
    const issue = validate();
    setProblem(issue);
    if (issue) return;
    if (step < 3) {
      move(step + 1);
      return;
    }
    if (uncertain || !input) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publish = !(
      submitter instanceof HTMLButtonElement && submitter.value === 'draft'
    );
    saving.current = true;
    setBusy(true);
    onBusyChange(true);
    setError(undefined);
    try {
      await api.save(input, publish, edit ? initial : undefined);
      onSaved();
      if (!publish) {
        onClose();
        return;
      }
      captureHeight();
      setSaved(true);
    } catch (cause) {
      const safe = safeError(cause);
      setError(safe);
      if (['network', 'unavailable', 'graphql', 'unknown'].includes(safe.kind))
        setUncertain(true);
    } finally {
      saving.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  const discountLabel =
    draft.kind === 'PERCENTAGE'
      ? `${draft.amount}% off`
      : input
        ? `${formatMoney(input.value, currency)} off per unit`
        : '';

  if (saved)
    return (
      <div className="reward-wizard reward-published" ref={root}>
        <div role="status" aria-live="polite">
          <span className="reward-published-check" aria-hidden="true">
            <UtilityIcon name="check" />
          </span>
          <h3 ref={heading} tabIndex={-1}>
            {edit && initial.status === 'SCHEDULED'
              ? 'Discount updated'
              : 'Discount published'}
          </h3>
          <p>
            {draft.name} runs from {localLabel(draft.start)} to{' '}
            {localLabel(draft.end)}.
          </p>
        </div>
        <FarmstandButton onClick={onClose}>Done</FarmstandButton>
      </div>
    );
  return (
    <div className="reward-wizard sale-wizard" ref={root}>
      <WizardProgress steps={steps} step={step} label="Discount progress" />
      <form ref={form} onSubmit={(event) => void submit(event)}>
        <fieldset disabled={busy} className="reward-wizard-fields">
          <div className="reward-stage" key={step}>
            <div className="reward-stage-heading">
              <h3 ref={heading} tabIndex={-1}>
                {stageCopy[step]![0]}
              </h3>
              <p>{stageCopy[step]![1]}</p>
            </div>
            {step === 0 && (
              <>
                <div
                  className="reward-type-grid sale-kind-grid"
                  role="radiogroup"
                  aria-label="Discount type"
                >
                  {(Object.keys(kinds) as (keyof typeof kinds)[]).map(
                    (kind) => (
                      <Card
                        key={kind}
                        spacing="contained"
                        padding="none"
                        className="reward-type-choice"
                        data-selected={draft.kind === kind}
                      >
                        <label>
                          <Radio
                            name="sale-kind"
                            aria-label={kinds[kind].label}
                            checked={draft.kind === kind}
                            onChange={() =>
                              update({
                                kind,
                                amount:
                                  kind === initial?.kind ? initialAmount : '',
                              })
                            }
                          />
                          <span
                            className="reward-type-check"
                            aria-hidden="true"
                          >
                            <UtilityIcon name="check" />
                          </span>
                          <FarmstandIcon
                            name={kind === 'FIXED' ? 'tag' : 'percent'}
                          />
                          <strong>{kinds[kind].label}</strong>
                          <span>{kinds[kind].description}</span>
                        </label>
                      </Card>
                    ),
                  )}
                </div>
                <div className="reward-details-grid sale-details-grid">
                  <Field id="sale-label" label="Customer-facing name *">
                    <Input
                      id="sale-label"
                      value={draft.label}
                      onChange={(event) =>
                        update({ label: event.target.value })
                      }
                      maxLength={100}
                      required
                    />
                  </Field>
                  <Field id="sale-name" label="Internal name *">
                    <Input
                      id="sale-name"
                      value={draft.name}
                      onChange={(event) => update({ name: event.target.value })}
                      maxLength={100}
                      required
                    />
                  </Field>
                  <Field
                    id="sale-amount"
                    label={
                      draft.kind === 'PERCENTAGE'
                        ? 'Percentage off *'
                        : `Amount off per unit (${currency}) *`
                    }
                  >
                    <Input
                      id="sale-amount"
                      type="number"
                      value={draft.amount}
                      onChange={(event) =>
                        update({ amount: event.target.value })
                      }
                      step={
                        draft.kind === 'PERCENTAGE' ? 1 : 10 ** -minorDigits
                      }
                      min={draft.kind === 'PERCENTAGE' ? 1 : 10 ** -minorDigits}
                      max={draft.kind === 'PERCENTAGE' ? 99 : undefined}
                      required
                    />
                  </Field>
                </div>
              </>
            )}
            {step === 1 && (
              <div className="reward-rules-grid">
                <Field id="sale-scope" label="Products">
                  <Select
                    id="sale-scope"
                    value={draft.scope}
                    onChange={(event) =>
                      update({
                        scope: event.target.value as SaleDraft['scope'],
                        scopeIds: [],
                      })
                    }
                  >
                    {Object.entries(scopes).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="sale-context" label="Sales context">
                  <Select
                    id="sale-context"
                    value={draft.context}
                    onChange={(event) =>
                      update({
                        context: event.target.value as SaleDraft['context'],
                      })
                    }
                  >
                    {Object.entries(contexts).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                {draft.scope !== 'ALL' && (
                  <div className="sale-wide-field">
                    <SearchableMultiSelect
                      key={draft.scope}
                      label={`${scopes[draft.scope]} *`}
                      options={scopeOptions}
                      value={draft.scopeIds}
                      loading={options.loading}
                      onChange={(scopeIds) => update({ scopeIds })}
                      placeholder={`Search ${scopes[draft.scope]
                        .replace('Selected ', '')
                        .toLowerCase()}`}
                    />
                    <ReadState
                      {...options}
                      retry={options.refresh}
                      skeleton="spinner"
                    />
                  </div>
                )}
                {draft.context === 'MARKET_PICKUP' && (
                  <div className="sale-wide-field">
                    <SearchableMultiSelect
                      label="Limit to specific Market dates (optional)"
                      options={choices.occurrences.map((date) => ({
                        value: date.id,
                        label: `${date.market} · ${date.date}`,
                      }))}
                      value={draft.occurrenceIds}
                      onChange={(occurrenceIds) => update({ occurrenceIds })}
                      placeholder="All Market dates"
                    />
                  </div>
                )}
              </div>
            )}
            {step === 2 && (
              <div className="reward-rules-grid">
                <Field id="sale-start" label="Starts *">
                  <Input
                    id="sale-start"
                    type="datetime-local"
                    value={draft.start}
                    onChange={(event) => update({ start: event.target.value })}
                    required
                  />
                </Field>
                <Field id="sale-end" label="Ends *">
                  <Input
                    id="sale-end"
                    type="datetime-local"
                    value={draft.end}
                    min={draft.start}
                    onChange={(event) => update({ end: event.target.value })}
                    required
                  />
                </Field>
                <TimezoneField value={draft.timezone} />
              </div>
            )}
            {step === 3 && (
              <>
                <Card spacing="contained" className="sale-review">
                  <dl className="reward-review-facts">
                    {(
                      [
                        ['Customer-facing name', draft.label],
                        ['Internal name', draft.name],
                        ['Discount', discountLabel],
                        [
                          'Products',
                          `${scopes[draft.scope]}${draft.scope === 'ALL' ? '' : ` (${draft.scopeIds.length})`}`,
                        ],
                        [
                          'Sales context',
                          `${contexts[draft.context]}${draft.context === 'MARKET_PICKUP' && draft.occurrenceIds.length ? ` (${draft.occurrenceIds.length} dates)` : ''}`,
                        ],
                        ['Starts', localLabel(draft.start)],
                        ['Ends', localLabel(draft.end)],
                        [
                          'Time zone',
                          usTimezones.find(
                            ([zone]) => zone === draft.timezone,
                          )?.[1] ?? draft.timezone,
                        ],
                      ] as const
                    ).map(([label, text]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{text}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
                <div className="sale-preview">
                  <h4>Sample prices</h4>
                  <ReadState
                    {...preview}
                    retry={preview.refresh}
                    skeleton="spinner"
                    label="Loading sample prices"
                  />
                  {preview.data && preview.data.invalid > 0 && (
                    <Alert severity="warning">
                      {preview.data.invalid} options do not receive a valid
                      reduction at their current regular price.
                    </Alert>
                  )}
                  {preview.data &&
                    (preview.data.items.length ? (
                      <FarmstandTable
                        label="Sample prices"
                        headings={[
                          'Product option',
                          'Regular price',
                          'Sale price',
                        ]}
                      >
                        {preview.data.items.map((item) => (
                          <tr key={item.variantId}>
                            <th scope="row">{item.name}</th>
                            <td>{formatMoney(item.regular, item.currency)}</td>
                            <td>{formatMoney(item.price, item.currency)}</td>
                          </tr>
                        ))}
                      </FarmstandTable>
                    ) : (
                      <p className="reward-field-help">
                        No eligible options were found.
                      </p>
                    ))}
                </div>
                <p className="reward-field-help">
                  When sales overlap, shoppers get the lowest eligible price. An
                  applied Vendor code or loyalty reward takes precedence on the
                  items it covers.
                </p>
              </>
            )}
          </div>
          {problem && <Alert severity="error">{problem}</Alert>}
          {error && <Alert severity="error">{error.message}</Alert>}
          {uncertain && (
            <Alert severity="warning">
              The save could not be confirmed. Close this dialog and check the
              sales list before trying again.
            </Alert>
          )}
          <div
            className={`reward-wizard-actions${step === 3 ? ' sale-final-actions' : ''}`}
          >
            <FarmstandButton
              type="button"
              variant="secondary"
              disabled={step === 0 || busy}
              onClick={() => move(step - 1)}
            >
              <FarmstandIcon name="arrow-right" />
              Back
            </FarmstandButton>
            <div>
              {step === 3 && (!edit || initial.status === 'DRAFT') && (
                <FarmstandButton
                  type="submit"
                  value="draft"
                  variant="secondary"
                  disabled={busy || uncertain}
                  aria-label={phone ? 'Save draft' : undefined}
                >
                  {phone ? 'Save' : 'Save draft'}
                </FarmstandButton>
              )}
              <FarmstandButton
                type="submit"
                value="publish"
                loading={busy}
                disabled={step === 3 && uncertain}
                aria-label={
                  phone && step === 3 && !scheduledEdit
                    ? 'Publish discount'
                    : undefined
                }
              >
                {step === 3 ? (
                  <>
                    <UtilityIcon name="check" />
                    {scheduledEdit
                      ? 'Save changes'
                      : phone
                        ? 'Publish'
                        : 'Publish discount'}
                  </>
                ) : (
                  <>
                    Next
                    <FarmstandIcon name="arrow-right" />
                  </>
                )}
              </FarmstandButton>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

export type DiscountType = 'automatic' | 'coupon';
const typeLabels: Record<DiscountType, string> = {
  automatic: 'Automatic',
  coupon: 'Coupon code',
};
type DiscountStatus = ProductSaleStatus | VendorCouponState;
/** Every status of either kind, in list order, with the kinds that use it. */
const statusFilters: readonly [
  DiscountStatus,
  string,
  readonly DiscountType[],
][] = [
  ['ACTIVE', 'Active', ['automatic', 'coupon']],
  ['SCHEDULED', 'Scheduled', ['automatic']],
  ['DRAFT', 'Draft', ['automatic']],
  ['ENDED', 'Ended', ['automatic']],
  ['EXPIRED', 'Expired', ['coupon']],
  ['CANCELLED', 'Cancelled', ['automatic']],
  ['DISABLED', 'Disabled', ['coupon']],
  ['ARCHIVED', 'Archived', ['automatic']],
];
const statusApplies = (status: DiscountStatus | '', type: DiscountType) =>
  !status ||
  statusFilters.some(
    ([value, , types]) => value === status && types.includes(type),
  );

/** Reads every page of one backend list; the merged table pages in the browser. */
async function readAll<T>(
  page: (skip: number) => Promise<{ items: readonly T[]; totalItems: number }>,
) {
  const items: T[] = [];
  for (;;) {
    const next = await page(items.length);
    items.push(...next.items);
    if (!next.items.length || items.length >= next.totalItems) return items;
  }
}

type DiscountRow =
  | { key: string; type: 'automatic'; sale: VendorProductSale }
  | { key: string; type: 'coupon'; coupon: VendorCoupon };

/**
 * The Discounts page: automatic discounts (product sales) and coupon codes in
 * one list with a Type filter. Each kind keeps its own backend list, editor
 * and commands; only the presentation is merged. `type` presets the Type
 * filter, as `/vendor/products/sales/coupons` does.
 */
export function ProductSales({
  service,
  type: initialType = '',
}: {
  service: VendorService;
  type?: DiscountType | '';
}) {
  const api = service.productSales;
  const coupons = service.vendorCoupons;
  const phone = usePhoneRecords();
  const sheet = usePhoneSheet();
  const [search, setSearch] = useState('');
  const [type, setType] = useState<DiscountType | ''>(initialType);
  const [status, setStatus] = useState<DiscountStatus | ''>('');
  const [skip, setSkip] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [editor, setEditor] = useState<{
    initial?: VendorProductSale;
    duplicate: boolean;
    session: number;
  }>();
  const [couponEditor, setCouponEditor] = useState<{
    initial?: VendorCoupon;
    session: number;
  }>();
  const [editorBusy, setEditorBusy] = useState(false);
  const [action, setAction] = useState<{
    sale: VendorProductSale;
    archive: boolean;
  }>();
  const [couponAction, setCouponAction] = useState<VendorCoupon>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AppError>();
  const [notice, setNotice] = useState<{ text: string; failed?: boolean }>();
  // A status that only one kind has leaves the other kind's list out.
  const wantSales =
    !!api && type !== 'coupon' && statusApplies(status, 'automatic');
  const wantCoupons =
    !!coupons && type !== 'automatic' && statusApplies(status, 'coupon');
  const salesRead = useCallback(
    () =>
      readAll((from) =>
        api!.list(search, (status || null) as ProductSaleStatus | null, from),
      ),
    [api, search, status],
  );
  const couponsRead = useCallback(
    () =>
      readAll((from) =>
        coupons!.list(
          search.slice(0, 80),
          (status || null) as VendorCouponState | null,
          from,
        ),
      ),
    [coupons, search, status],
  );
  const choicesRead = useCallback(() => api!.choices(), [api]);
  const sales = useRead(
    `${service.vendorId}:${search}:${status}`,
    salesRead,
    wantSales,
  );
  const codes = useRead(
    `coupons:${service.vendorId}:${search}:${status}`,
    couponsRead,
    wantCoupons,
  );
  // The vendor's currency for coupon amounts comes from the same read.
  const choices = useRead(service.vendorId, choicesRead, !!api);
  if (!api && !coupons) return <EmptyState title="Discounts unavailable" />;
  const currency = choices.data?.currency;
  const refresh = () => {
    if (wantSales) sales.refresh();
    if (wantCoupons) codes.refresh();
  };
  const refreshFromStart = () => {
    setSkip(0);
    refresh();
  };
  const loading =
    (wantSales && sales.loading) ||
    (wantCoupons && (codes.loading || choices.loading));
  const rows: DiscountRow[] = [
    ...(sales.data ?? []).map((sale): DiscountRow => ({
      key: `sale:${sale.id}`,
      type: 'automatic',
      sale,
    })),
    // Coupon amounts need the currency; without it the read error shows.
    ...(currency ? (codes.data ?? []) : []).map((coupon): DiscountRow => ({
      key: `coupon:${coupon.id}`,
      type: 'coupon',
      coupon,
    })),
  ];
  const page = rows.slice(skip, skip + pageSize);
  const filtered = !!(search || status || type);
  const disabling = couponAction?.status === 'ACTIVE';
  const uncertain = !!couponAction && !!error && isUncertain(error);

  const openEditor = (initial?: VendorProductSale, duplicate = false) => {
    setNotice(undefined);
    // The session keys a fresh form each time the editor opens.
    setEditor((open) => ({
      initial,
      duplicate,
      session: (open?.session ?? 0) + 1,
    }));
  };
  const openCouponEditor = (initial?: VendorCoupon) => {
    setNotice(undefined);
    setCouponEditor((open) => ({
      initial,
      session: (open?.session ?? 0) + 1,
    }));
  };
  /** Both kinds available: ask which one. Otherwise open the only editor. */
  const startNew = () => {
    if (api && coupons) setChoosing(true);
    else if (coupons) openCouponEditor();
    else openEditor();
  };
  async function confirmAction() {
    if (!action || pending) return;
    setPending(true);
    setError(undefined);
    try {
      await api!.end(action.sale, action.archive);
      setAction(undefined);
      refreshFromStart();
    } catch (failure) {
      setError(safeError(failure));
    } finally {
      setPending(false);
    }
  }
  const closeCouponAction = () => {
    // The outcome may be unknown or stale, so show the saved state again.
    if (error) codes.refresh();
    setCouponAction(undefined);
    setError(undefined);
  };
  async function confirmCouponAction() {
    if (!couponAction || pending || uncertain) return;
    setPending(true);
    setError(undefined);
    try {
      await coupons!.edit(couponAction, {
        value: couponAction.value,
        minimum: couponAction.minimum,
        status: disabling ? 'DISABLED' : 'ACTIVE',
      });
      setNotice({
        text: `${couponAction.code} ${disabling ? 'disabled' : 'enabled'}.`,
      });
      setCouponAction(undefined);
      refreshFromStart();
    } catch (failure) {
      setError(safeError(failure));
    } finally {
      setPending(false);
    }
  }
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
  const saleActions = (sale: VendorProductSale) => [
    ...(['DRAFT', 'SCHEDULED'].includes(sale.status)
      ? [
          {
            label: 'Edit',
            icon: <UtilityIcon name="edit" />,
            disabled: !choices.data,
            onSelect: () => openEditor(sale),
          },
        ]
      : []),
    {
      label: 'Duplicate',
      icon: <UtilityIcon name="copy" />,
      disabled: !choices.data,
      onSelect: () => openEditor(sale, true),
    },
    ...(['ACTIVE', 'SCHEDULED'].includes(sale.status)
      ? [
          {
            label:
              sale.status === 'ACTIVE' ? 'End discount' : 'Cancel discount',
            icon: <UtilityIcon name="close" />,
            onSelect: () => setAction({ sale, archive: false }),
          },
        ]
      : []),
    ...(['DRAFT', 'ENDED', 'CANCELLED'].includes(sale.status)
      ? [
          {
            label: 'Archive',
            icon: <FarmstandIcon name="archive" />,
            onSelect: () => setAction({ sale, archive: true }),
          },
        ]
      : []),
  ];
  const couponActions = (coupon: VendorCoupon) => [
    {
      label: 'Edit',
      icon: <UtilityIcon name="edit" />,
      onSelect: () => openCouponEditor(coupon),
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
          onSelect: () => setCouponAction(coupon),
        }
      : {
          label: 'Enable',
          icon: <UtilityIcon name="check" />,
          onSelect: () => setCouponAction(coupon),
        },
  ];
  const badge = (row: DiscountRow) => {
    const [label, tone] =
      row.type === 'automatic'
        ? states[row.sale.status]
        : couponStates[row.coupon.state];
    return <Badge tone={tone}>{label}</Badge>;
  };
  const create = (
    <FarmstandButton
      disabled={!choices.data}
      aria-haspopup={api && coupons ? 'dialog' : undefined}
      onClick={startNew}
    >
      <FarmstandIcon name="plus" />
      New discount
    </FarmstandButton>
  );
  return (
    <div className="catalog-workspace product-sales">
      <div className="catalog-page-heading">
        <h1>Discounts</h1>
        {create}
      </div>
      {notice && (
        <Alert severity={notice.failed ? 'error' : 'success'}>
          {notice.text}
        </Alert>
      )}
      <FarmstandPanel>
        <div className="catalog-controls">
          <FarmstandSearch
            value={search}
            maxLength={100}
            onChange={(event) => {
              setSearch(event.target.value);
              setSkip(0);
            }}
            aria-label="Search discounts"
            placeholder="Search discounts"
          />
          {api && coupons && (
            <FarmstandSelect
              aria-label="Discount type"
              value={type}
              onChange={(event) => {
                const next = event.target.value as typeof type;
                setType(next);
                if (next && !statusApplies(status, next)) setStatus('');
                setSkip(0);
              }}
            >
              <option value="">All types</option>
              {Object.entries(typeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </FarmstandSelect>
          )}
          <FarmstandSelect
            aria-label="Discount status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setSkip(0);
            }}
          >
            <option value="">All statuses</option>
            {statusFilters
              .filter(([, , types]) =>
                types.some(
                  (kind) =>
                    (!type || kind === type) &&
                    (kind === 'automatic' ? api : coupons),
                ),
              )
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </FarmstandSelect>
          <FarmstandButton
            variant="secondary"
            className="discounts-refresh"
            onClick={refresh}
            disabled={loading}
          >
            Refresh
          </FarmstandButton>
        </div>
        <ReadState
          loading={loading}
          retry={refresh}
          label="Loading discounts"
        />
        {!loading && wantSales && sales.error && (
          <ReadState {...sales} retry={sales.refresh} />
        )}
        {!loading && wantCoupons && codes.error && (
          <ReadState {...codes} retry={codes.refresh} />
        )}
        {!loading && choices.error && (
          <ReadState {...choices} retry={choices.refresh} />
        )}
        {!loading &&
          (rows.length ? (
            <FarmstandTable
              label="Discounts"
              headings={[
                'Name',
                'Type',
                'Discount',
                'Products',
                'Conditions',
                'Starts',
                'Ends',
                'Status',
                'Actions',
              ]}
              recordDetails={phone({
                status: 7,
                action: 8,
                // The phone card names the kind beside the status.
                statuses: page.map((row) => (
                  <span className="discount-card-status" key={row.key}>
                    <span className="discount-type">
                      {typeLabels[row.type]}
                    </span>
                    {badge(row)}
                  </span>
                )),
              })}
            >
              {page.map((row) =>
                row.type === 'automatic' ? (
                  <tr key={row.key}>
                    <th scope="row">{row.sale.name}</th>
                    <td>{typeLabels.automatic}</td>
                    <td>
                      {row.sale.kind === 'PERCENTAGE'
                        ? `${row.sale.value}%`
                        : `${formatMoney(row.sale.value, row.sale.currency)} per unit`}
                    </td>
                    <td>
                      {scopes[row.sale.scope]}
                      {row.sale.scopeIds.length
                        ? ` (${row.sale.scopeIds.length})`
                        : ''}
                    </td>
                    <td>
                      {contexts[row.sale.context]}
                      {row.sale.occurrenceIds.length
                        ? ` (${row.sale.occurrenceIds.length} dates)`
                        : ''}
                    </td>
                    <td>{formatDate(row.sale.startsAt, row.sale.timezone)}</td>
                    <td>{formatDate(row.sale.endsAt, row.sale.timezone)}</td>
                    <td>{badge(row)}</td>
                    <td>
                      <RowActionsMenu
                        name={row.sale.name}
                        items={saleActions(row.sale)}
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={row.key}>
                    <th scope="row" className="discount-code">
                      {row.coupon.code}
                    </th>
                    <td>{typeLabels.coupon}</td>
                    <td>{couponDiscountLabel(row.coupon, currency!)}</td>
                    <td>
                      {row.coupon.eligibleVariantIds.length
                        ? `Selected products (${row.coupon.eligibleVariantIds.length})`
                        : 'All products'}
                    </td>
                    <td>
                      {row.coupon.minimum
                        ? `Minimum purchase ${formatMoney(row.coupon.minimum, currency!)}`
                        : 'No minimum purchase'}
                    </td>
                    <td>When created</td>
                    <td>
                      {row.coupon.endsAt
                        ? formatDate(
                            row.coupon.endsAt,
                            row.coupon.timezone ?? 'UTC',
                          )
                        : 'No end date'}
                    </td>
                    <td>{badge(row)}</td>
                    <td>
                      <RowActionsMenu
                        name={row.coupon.code}
                        items={couponActions(row.coupon)}
                      />
                    </td>
                  </tr>
                ),
              )}
            </FarmstandTable>
          ) : sales.error || codes.error || choices.error ? null : filtered ? (
            <EmptyState title="No discounts match">
              <p>Try a different search or filter.</p>
            </EmptyState>
          ) : (
            <EmptyState title="No discounts yet" action={create}>
              <p>
                Create an automatic discount or a coupon code customers enter in
                their cart.
              </p>
            </EmptyState>
          ))}
        {!loading && rows.length > pageSize && (
          <FarmstandPagination
            summary={`${skip + 1} to ${skip + page.length} of ${rows.length}`}
            hasPrevious={skip > 0}
            hasNext={skip + pageSize < rows.length}
            onPrevious={() => setSkip(Math.max(0, skip - pageSize))}
            onNext={() => setSkip(skip + pageSize)}
          />
        )}
      </FarmstandPanel>
      <Dialog
        open={choosing}
        title="New discount"
        drawer={sheet}
        dismissOnBackdrop
        className={`discount-kind-dialog${sheet ? ' market-detail-sheet farmstand-controls' : ''}`}
        onClose={() => setChoosing(false)}
      >
        <div className="discount-kind-choices">
          <FarmstandButton
            variant="secondary"
            onClick={() => {
              setChoosing(false);
              openEditor();
            }}
          >
            <FarmstandIcon name="percent" />
            <span>
              <strong>Automatic discount</strong>
              <span>
                Shoppers see the sale price and get it without a code.
              </span>
            </span>
          </FarmstandButton>
          <FarmstandButton
            variant="secondary"
            disabled={!currency}
            onClick={() => {
              setChoosing(false);
              openCouponEditor();
            }}
          >
            <FarmstandIcon name="tag" />
            <span>
              <strong>Coupon code</strong>
              <span>Shoppers enter a code in their cart to get it.</span>
            </span>
          </FarmstandButton>
        </div>
      </Dialog>
      <Dialog
        open={!!editor && !!choices.data}
        title={
          editor?.duplicate
            ? 'Duplicate discount'
            : editor?.initial
              ? 'Edit discount'
              : 'New discount'
        }
        size="wide"
        busy={editorBusy}
        onClose={() => setEditor(undefined)}
      >
        {editor && choices.data && (
          <SaleWizard
            key={editor.session}
            api={api!}
            service={service}
            choices={choices.data}
            initial={editor.initial}
            duplicate={editor.duplicate}
            onBusyChange={setEditorBusy}
            onSaved={refreshFromStart}
            onClose={() => setEditor(undefined)}
          />
        )}
      </Dialog>
      <Dialog
        open={!!couponEditor && !!currency}
        title={couponEditor?.initial ? 'Edit coupon' : 'New coupon'}
        size="wide"
        busy={editorBusy}
        onClose={() => {
          setCouponEditor(undefined);
          codes.refresh();
        }}
      >
        {couponEditor && currency && (
          <CouponForm
            key={couponEditor.session}
            api={coupons!}
            service={service}
            currency={currency}
            initial={couponEditor.initial}
            onBusyChange={setEditorBusy}
            onSaved={(coupon) => {
              setNotice({
                text: `${coupon.code} ${couponEditor.initial ? 'updated' : 'created'}.`,
              });
              setCouponEditor(undefined);
              refreshFromStart();
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={!!action}
        title={action?.archive ? 'Archive discount' : 'End discount'}
        onClose={() => {
          setAction(undefined);
          setError(undefined);
        }}
        beforeClose={() => !pending}
      >
        <p>{action?.sale.name}</p>
        {action && error && <Alert severity="error">{error.message}</Alert>}
        <FarmstandButton
          onClick={() => void confirmAction()}
          disabled={pending}
        >
          {action?.archive ? 'Archive discount' : 'End discount'}
        </FarmstandButton>
      </Dialog>
      <Dialog
        open={!!couponAction}
        title={disabling ? 'Disable coupon' : 'Enable coupon'}
        busy={pending}
        onClose={closeCouponAction}
        actions={
          <FarmstandButton
            onClick={() => void confirmCouponAction()}
            loading={pending}
            disabled={uncertain}
          >
            {disabling ? 'Disable coupon' : 'Enable coupon'}
          </FarmstandButton>
        }
      >
        {couponAction && (
          <>
            <p>
              <strong>{couponAction.code}</strong>
            </p>
            <p>
              {disabling
                ? 'Customers who have not paid yet will lose this discount.'
                : 'Customers will be able to use this code again.'}
            </p>
            {!disabling &&
              couponAction.endsAt &&
              new Date(couponAction.endsAt) <= new Date() && (
                <Alert severity="warning">
                  Its end date has passed, so the code stays expired until you
                  edit it and choose a later date.
                </Alert>
              )}
            {error && (
              <Alert severity="error" role="alert">
                {error.message}
              </Alert>
            )}
            {uncertain && (
              <Alert severity="warning">
                The change could not be confirmed. Close this dialog and check
                the discounts list before trying again.
              </Alert>
            )}
          </>
        )}
      </Dialog>
    </div>
  );
}
