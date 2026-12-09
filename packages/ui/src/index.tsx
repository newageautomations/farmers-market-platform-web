export {
  IconButton,
  Tooltip,
  UtilityIcon,
  MarketPlatformLogo,
} from './utility';
export { RecordCard } from './record-details';
export { LoadGate, LoadGateProvider, useLoadGate } from './load-gate';
export { CategoryIcon } from './CategoryIcon';
import { scrollToPaginatedTable } from './table-navigation';
export { scrollToPaginatedTable } from './table-navigation';
import {
  RecordDetailsTable,
  type RecordDetailsColumns,
} from './record-details';
export { PhoneInput } from './PhoneInput';
export { formatPublicPhone } from './phone-format';
export { SearchSelect, SearchableMultiSelect } from './SearchSelect';
export { TimezoneField, usTimezones } from './TimezoneField';
export { fieldLimits, inputContract } from './input-validation';
export { Input, Textarea } from './form-controls';
import {
  Component,
  createElement,
  useSyncExternalStore,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { safeError, type ErrorKind } from '@market/api';
import { Tooltip } from './utility';
import {
  revealContentAfterSkeleton,
  revealLoadedPage,
} from './skeleton-reveal';
import { HOLD_LIMIT_MS, useLoadGateInstance, useLoadHold } from './load-gate';
import {
  buttonClassName,
  cardClassName,
  selectClassName,
  statusBadgeClassName,
  alertClassName,
  disclosureClassName,
  sectionHeadingClassName,
  type StatusTone,
  type AlertSeverity,
  type HeadingLevel,
  type ButtonVariant,
  type ButtonSize,
} from './presentation';
export { buttonClassName } from './presentation';
export {
  DashboardFrame,
  DashboardMenu,
  HeaderMenu,
  AccountIcon,
} from './dashboard';
export { AccountModeSelect, type AccountModeChoice } from './account-mode';
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    console.error(
      JSON.stringify({
        event: 'surface_failure',
        requestId: crypto.randomUUID(),
      }),
    );
  }
  render() {
    if (this.state.failed)
      return (
        <section className={alertClassName('error')} role="alert">
          <h1>This page is temporarily unavailable</h1>
          <p>Please reload to try again.</p>
          <Button onClick={() => window.location.reload()}>Reload page</Button>
        </section>
      );
    return this.props.children;
  }
}
export function Button({
  className = '',
  variant,
  size,
  iconOnly,
  loading = false,
  disabled,
  ...props
}: ComponentProps<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      aria-busy={loading ? true : props['aria-busy']}
      className={buttonClassName({ variant, size, iconOnly, className })}
    />
  );
}
export function Link({
  href,
  children,
  ...props
}: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  const external = /^https?:\/\//.test(href);
  if (!external && !/^(\/(?!\/)|#)/.test(href)) throw new Error('Unsafe link');
  return (
    <a
      {...props}
      href={href}
      rel={external ? 'noopener noreferrer' : undefined}
    >
      {children}
    </a>
  );
}
const subscribeNativePicker = () => () => {};
const nativePickerSupported = () =>
  typeof window !== 'undefined' &&
  'HTMLSelectedContentElement' in window &&
  CSS.supports('appearance', 'base-select');
export function Select({
  className,
  variant = 'ordinary',
  children,
  ...props
}: ComponentProps<'select'> & { variant?: 'ordinary' | 'status' }) {
  const customizable = useSyncExternalStore(
    subscribeNativePicker,
    nativePickerSupported,
    () => false,
  );
  return (
    <select {...props} className={selectClassName(className, variant)}>
      {customizable && !props.multiple && (!props.size || props.size <= 1) && (
        <button type="button">{createElement('selectedcontent')}</button>
      )}
      {children}
    </select>
  );
}
export function SelectField({
  label,
  info,
  infoOnClick,
  error,
  id,
  children,
  ...props
}: ComponentProps<typeof Select> & {
  label: ReactNode;
  info?: string;
  infoOnClick?: () => void;
  error?: string;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <Field
      id={fieldId}
      label={label}
      info={info}
      infoOnClick={infoOnClick}
      error={error}
    >
      <Select
        {...props}
        id={fieldId}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={
          [props['aria-describedby'], error ? `${fieldId}-error` : '']
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        {children}
      </Select>
    </Field>
  );
}
export const Checkbox = (props: Omit<ComponentProps<'input'>, 'type'>) => (
  <input {...props} type="checkbox" />
);
/** Replays the check animation on each user change, never on first render. */
export function replayCheck(event: ChangeEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  input.classList.remove('is-toggled');
  void input.offsetWidth;
  input.classList.add('is-toggled');
}
/**
 * The approved labelled checkbox row (CHK, 2026-12-06): the native box and its
 * text sit together, the row tints on hover and the box pops after a user
 * change. Styles are `.notification-option.ops-check` in
 * `@market/ui/notifications.css`, which AdminShell loads. Every native input
 * prop (`name`, `value`, `defaultChecked`, `required`, `disabled`, `role`,
 * `aria-*`) reaches the input unchanged. `long` aligns the box with the first
 * line of consent or multi-line text and keeps the text weight steady.
 */
export function CheckboxOption({
  children,
  info,
  long = false,
  className = '',
  onChange,
  ...props
}: Omit<ComponentProps<'input'>, 'type' | 'children'> & {
  children: ReactNode;
  info?: string;
  long?: boolean;
}) {
  const row = (
    <label
      className={[
        'ops-check notification-option',
        long ? 'notification-option-long' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Checkbox
        {...props}
        onChange={(event) => {
          replayCheck(event);
          onChange?.(event);
        }}
      />
      <span>{children}</span>
    </label>
  );
  if (!info) return row;
  return (
    <div className="ops-check">
      {row}
      <InfoTip
        label={typeof children === 'string' ? children : 'More information'}
        text={info}
      />
    </div>
  );
}
export const Radio = (props: Omit<ComponentProps<'input'>, 'type'>) => (
  <input {...props} type="radio" />
);
export function Field({
  id,
  label,
  error,
  children,
  info,
  infoOnClick,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  children: ReactNode;
  info?: string;
  infoOnClick?: () => void;
}) {
  return (
    <div className="field">
      {info ? (
        <div className="field-title">
          <label htmlFor={id}>{label}</label>
          <InfoTip label={String(label)} text={info} onClick={infoOnClick} />
        </div>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      {children}
      {error && <FormError id={`${id}-error`}>{error}</FormError>}
    </div>
  );
}
export function FormError({ children, ...props }: ComponentProps<'p'>) {
  return (
    <p {...props} className="form-error" role="alert">
      {children}
    </p>
  );
}
export function InfoTip({
  text,
  label,
  onClick,
}: {
  text: string;
  label: string;
  onClick?: () => void;
}) {
  const id = useId();
  if (onClick)
    return (
      <span className="info-tip">
        <Button
          variant="tertiary"
          iconOnly
          type="button"
          aria-label={`About ${label}`}
          aria-haspopup="dialog"
          onClick={onClick}
        >
          i
        </Button>
      </span>
    );
  return (
    <span className="info-tip">
      <Tooltip label={text} id={id}>
        <Button
          variant="tertiary"
          iconOnly
          type="button"
          aria-label={`About ${label}`}
          aria-describedby={id}
        >
          i
        </Button>
      </Tooltip>
    </span>
  );
}
export function Container({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`container ${className}`}>{children}</div>;
}
type CardElement = 'div' | 'article' | 'section' | 'li' | 'fieldset';
type CardProps<T extends CardElement> = {
  as?: T;
  spacing?: 'block' | 'contained';
  padding?: 'default' | 'none';
  surface?: 'card' | 'embedded';
} & ComponentProps<T>;
export function Card<T extends CardElement = 'div'>({
  as,
  children,
  className = '',
  spacing,
  padding,
  surface,
  ...props
}: CardProps<T>) {
  return createElement(
    as ?? 'div',
    {
      ...props,
      className: cardClassName({ className, spacing, padding, surface }),
    },
    children,
  );
}
export function Badge({
  children,
  tone,
  className = '',
}: {
  children: ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={`${tone ? statusBadgeClassName(tone) : 'badge'} ${className}`}
    >
      {children}
    </span>
  );
}
export function Alert({
  children,
  severity = 'info',
  className = '',
  ...props
}: ComponentProps<'div'> & { severity?: AlertSeverity }) {
  return (
    <div
      role="status"
      {...props}
      className={alertClassName(severity, className)}
    >
      {children}
    </div>
  );
}
export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      {children}
    </header>
  );
}
export function SectionHeader({
  title,
  children,
  level = 2,
  variant = 'dashboard',
  id,
}: {
  title: ReactNode;
  children?: ReactNode;
  level?: HeadingLevel;
  variant?: 'dashboard' | 'consumer';
  id?: string;
}) {
  return (
    <header className={sectionHeadingClassName(variant)}>
      {createElement(`h${level}`, { id }, title)}
      {children}
    </header>
  );
}
export function Skeleton({ className = '' }: { className?: string } = {}) {
  return <div className={`skeleton ${className}`.trim()} aria-hidden="true" />;
}
/**
 * LOD-01 content-loading skeletons: one generic layout per category of load,
 * built from the shared pulsing `Skeleton` blocks (the Website Library
 * thumbnail's animation). For page and section content only. Dialog content
 * and action progress (saving, paying, verifying) keep `Spinner`.
 */
export type SkeletonVariant =
  'page' | 'table' | 'stats' | 'cards' | 'detail' | 'shell' | 'checkout';
const skeletonBlocks: Record<SkeletonVariant, (rows: number) => ReactNode> = {
  page: (rows) => (
    <>
      <Skeleton className="ui-skeleton-title" />
      <Skeleton className="ui-skeleton-line ui-skeleton-short" />
      <div className="ui-skeleton-toolbar">
        <Skeleton className="ui-skeleton-field" />
        <Skeleton className="ui-skeleton-field" />
        <Skeleton className="ui-skeleton-field" />
      </div>
      <div className="ui-skeleton-panel">
        <Skeleton className="ui-skeleton-table-head" />
        {Array.from({ length: rows }, (_, row) => (
          <div className="ui-skeleton-table-row" key={row}>
            <Skeleton className="ui-skeleton-line" />
            <Skeleton className="ui-skeleton-line" />
            <Skeleton className="ui-skeleton-line" />
            <Skeleton className="ui-skeleton-line" />
          </div>
        ))}
      </div>
    </>
  ),
  table: (rows) => (
    <>
      <Skeleton className="ui-skeleton-table-head" />
      {Array.from({ length: rows }, (_, row) => (
        <div className="ui-skeleton-table-row" key={row}>
          <Skeleton className="ui-skeleton-line" />
          <Skeleton className="ui-skeleton-line" />
          <Skeleton className="ui-skeleton-line" />
          <Skeleton className="ui-skeleton-line" />
        </div>
      ))}
    </>
  ),
  stats: () => (
    <>
      <div className="ui-skeleton-tiles">
        {[0, 1, 2, 3].map((tile) => (
          <div className="ui-skeleton-tile" key={tile}>
            <Skeleton className="ui-skeleton-line" />
            <Skeleton className="ui-skeleton-value" />
          </div>
        ))}
      </div>
      <Skeleton className="ui-skeleton-chart" />
    </>
  ),
  cards: (rows) => (
    <div className="ui-skeleton-cards">
      {Array.from({ length: rows }, (_, card) => (
        <div className="ui-skeleton-card" key={card}>
          <Skeleton className="ui-skeleton-media" />
          <Skeleton className="ui-skeleton-line" />
          <Skeleton className="ui-skeleton-line ui-skeleton-short" />
        </div>
      ))}
    </div>
  ),
  detail: (rows) => (
    <>
      <Skeleton className="ui-skeleton-title" />
      {Array.from({ length: rows }, (_, row) => (
        <div className="ui-skeleton-detail-row" key={row}>
          <Skeleton className="ui-skeleton-line" />
          <Skeleton className="ui-skeleton-field" />
        </div>
      ))}
    </>
  ),
  shell: () => (
    <div className="ui-skeleton-shell">
      <Skeleton className="ui-skeleton-shell-header" />
      <div className="ui-skeleton-shell-body">
        <div className="ui-skeleton-shell-nav">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton className="ui-skeleton-line" key={item} />
          ))}
        </div>
        <div className="ui-skeleton-shell-main">
          <Skeleton className="ui-skeleton-title" />
          <Skeleton className="ui-skeleton-chart" />
          <Skeleton className="ui-skeleton-chart" />
        </div>
      </div>
    </div>
  ),
  checkout: () => (
    <>
      <Skeleton className="ui-skeleton-line ui-skeleton-short" />
      <Skeleton className="ui-skeleton-line" />
      <Skeleton className="ui-skeleton-field" />
      <div className="ui-skeleton-split">
        <Skeleton className="ui-skeleton-field" />
        <Skeleton className="ui-skeleton-field" />
      </div>
      <Skeleton className="ui-skeleton-button" />
    </>
  ),
};
/** On unmount, fades in the content that replaces the skeleton inside `scope`. */
function useRevealAfterSkeleton<T extends HTMLElement>(
  scope: (element: T) => Element | null | undefined,
) {
  const ref = useRef<T>(null);
  const pick = useRef(scope);
  useLayoutEffect(() => {
    const element = ref.current;
    const target = element ? pick.current(element) : undefined;
    return () => revealContentAfterSkeleton(target);
  }, []);
  return ref;
}
export function LoadingSkeleton({
  variant,
  label = 'Loading',
  rows,
  className = '',
  hold = true,
}: {
  variant: SkeletonVariant;
  /** Announced loading text. `null` when a nearby live region already announces it. */
  label?: string | null;
  /** Row or card count for page, table, cards and detail layouts. */
  rows?: number;
  className?: string;
  /** Keeps the surrounding page in its loading phase while shown (`PageLoad`). */
  hold?: boolean;
}) {
  const count =
    rows ??
    (variant === 'cards'
      ? 3
      : variant === 'detail'
        ? 4
        : variant === 'page'
          ? 6
          : 5);
  useLoadHold(hold);
  const ref = useRevealAfterSkeleton<HTMLDivElement>(
    (element) => element.closest('main') ?? element.parentElement,
  );
  return (
    <div
      ref={ref}
      className={`ui-skeleton-layout ui-skeleton-${variant} ${className}`.trim()}
      {...(label === null
        ? { 'aria-hidden': true }
        : { role: 'status', 'aria-live': 'polite' as const })}
    >
      {label !== null && <span className="sr-only">{label}</span>}
      {skeletonBlocks[variant](count)}
    </div>
  );
}
/** A text-height placeholder for a single value still loading inside a tile, cell or sentence. */
export function InlineSkeleton({ label = 'Loading' }: { label?: string }) {
  useLoadHold();
  const ref = useRevealAfterSkeleton<HTMLSpanElement>(
    (element) => element.parentElement?.parentElement,
  );
  return (
    <span ref={ref} className="ui-skeleton-inline">
      <span className="skeleton" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
/**
 * One page-sized skeleton for a page's first load. The page renders hidden
 * (and inert) beneath it so every section starts loading at once; it is shown
 * only when no read is in flight and no skeleton is mounted inside it, then
 * fades in as a whole with its tables and lists filling top to bottom. A new
 * `pageKey` (a different page) starts a new loading phase; filter, sort and
 * tab changes within the page keep their own section skeletons instead.
 */
export function PageLoad({
  pageKey,
  label = 'Loading page',
  children,
}: {
  pageKey: string;
  label?: string;
  children: ReactNode;
}) {
  const gate = useLoadGateInstance();
  const [state, setState] = useState({ key: pageKey, ready: false });
  if (state.key !== pageKey) setState({ key: pageKey, ready: false });
  const ready = !gate || (state.key === pageKey && state.ready);
  const content = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const shown = useRef(ready);
  // The page skeleton fills the visible page area: from its own top to the
  // viewport bottom, less the spacing below it in the dashboard layout. A
  // page that is taller than the screen is unaffected (it is a minimum).
  useLayoutEffect(() => {
    const element = frame.current;
    if (ready || !element) return;
    let below = 0;
    for (
      let node = element.parentElement;
      node && node !== document.documentElement;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node);
      below +=
        parseFloat(style.paddingBottom) +
        parseFloat(style.borderBottomWidth) +
        parseFloat(style.marginBottom);
    }
    element.style.setProperty(
      '--ui-page-load-top',
      `${Math.max(0, element.getBoundingClientRect().top)}px`,
    );
    element.style.setProperty('--ui-page-load-below', `${below || 0}px`);
  }, [ready, pageKey]);
  useEffect(() => {
    if (ready || !gate) return;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setState({ key: pageKey, ready: true });
    };
    const cancel = gate.onIdle(finish);
    const limit = setTimeout(finish, HOLD_LIMIT_MS);
    return () => {
      done = true;
      cancel();
      clearTimeout(limit);
    };
  }, [gate, pageKey, ready]);
  useLayoutEffect(() => {
    if (ready && !shown.current) revealLoadedPage(content.current);
    shown.current = ready;
  }, [ready]);
  return (
    <div ref={frame} className="ui-page-load">
      {!ready && <LoadingSkeleton variant="page" label={label} hold={false} />}
      <div
        ref={content}
        className="ui-page-load-content"
        data-page-loading={ready ? undefined : ''}
        inert={!ready}
      >
        {children}
      </div>
    </div>
  );
}
export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <p className="progress" role="status">
      <span aria-hidden="true" className="spinner" />
      {label}
    </p>
  );
}
export function EmptyState({
  title,
  children,
  action,
  level = 3,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  level?: HeadingLevel;
}) {
  return (
    <div className="empty-state">
      {createElement(`h${level}`, {}, title)}
      {children}
      {action && <div className="ui-actions">{action}</div>}
    </div>
  );
}
const stateTitles: Record<ErrorKind, string> = {
  network: 'Connection interrupted',
  graphql: 'Request unavailable',
  authentication: 'Sign in required',
  forbidden: 'Access restricted',
  validation: 'Check your request',
  conflict: 'Refresh required',
  unavailable: 'Service unavailable',
  'not-found': 'Storefront not found',
  entitlement: 'Feature unavailable',
  unknown: 'Unable to continue',
};
export function ErrorState({ error }: { error: unknown }) {
  const safe = safeError(error);
  return (
    <section className={alertClassName('error', 'error-state')} role="alert">
      <h2>{stateTitles[safe.kind]}</h2>
      <p>{safe.message}</p>
    </section>
  );
}
export { Dialog, Drawer, type DialogProps } from './dialog';
export function Dropdown({
  label,
  children,
  defaultOpen = false,
  open,
  className = '',
  onToggle,
}: {
  label: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  className?: string;
  onToggle?: ComponentProps<'details'>['onToggle'];
}) {
  return (
    <details
      className={disclosureClassName(`dropdown ${className}`)}
      open={open ?? (defaultOpen || undefined)}
      onToggle={onToggle}
    >
      <summary>{label}</summary>
      <div className="ui-disclosure-content">{children}</div>
    </details>
  );
}
export function Tabs({
  items,
  initialTab,
  onChange,
  split = false,
  className = '',
}: {
  items: readonly {
    label: string;
    content: ReactNode;
    disabled?: boolean;
    /** Decorative icon; the label remains the accessible tab name. */
    icon?: ReactNode;
  }[];
  /** Extra tablist classes for an approved presentation variant. */
  className?: string;
  /** Display both mounted panels as labelled regions in responsive workspaces. */
  split?: boolean;
  initialTab?: string;
  onChange?: (label: string) => void;
}) {
  const [selected, setSelected] = useState(() =>
      initialTab &&
      items.some((item) => item.label === initialTab && !item.disabled)
        ? items.findIndex((item) => item.label === initialTab)
        : items.findIndex((item) => !item.disabled),
    ),
    id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const root = useRef<HTMLDivElement>(null);
  const previousSplit = useRef(split);
  useEffect(() => {
    const returningToTabs = previousSplit.current && !split;
    previousSplit.current = split;
    const active = document.activeElement;
    if (
      returningToTabs &&
      active &&
      root.current?.contains(active) &&
      active.closest('[hidden]')
    )
      refs.current[selected]?.focus();
  }, [split, selected]);
  return (
    <div ref={root}>
      <div
        role="tablist"
        className={`ui-tabs ${className}`.trim()}
        aria-label="Views"
        hidden={split}
      >
        {items.map((item, index) => (
          <button
            type="button"
            key={item.label}
            ref={(element) => {
              refs.current[index] = element;
            }}
            id={`${id}-tab-${index}`}
            role="tab"
            disabled={item.disabled}
            aria-selected={selected === index}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={selected === index ? 0 : -1}
            onClick={() => {
              setSelected(index);
              onChange?.(item.label);
            }}
            onKeyDown={(event) => {
              const enabled = items
                .map((item, index) => (item.disabled ? -1 : index))
                .filter((index) => index >= 0);
              const position = enabled.indexOf(index);
              let next = index;
              if (event.key === 'ArrowRight')
                next = enabled[(position + 1) % enabled.length]!;
              else if (event.key === 'ArrowLeft')
                next =
                  enabled[(position + enabled.length - 1) % enabled.length]!;
              else if (event.key === 'Home') next = enabled[0]!;
              else if (event.key === 'End') next = enabled.at(-1)!;
              else return;
              event.preventDefault();
              setSelected(next);
              onChange?.(items[next]!.label);
              refs.current[next]?.focus();
            }}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item, index) => (
        <div
          key={item.label}
          id={`${id}-panel-${index}`}
          role={split ? 'region' : 'tabpanel'}
          aria-label={split ? item.label : undefined}
          aria-labelledby={split ? undefined : `${id}-tab-${index}`}
          hidden={!split && selected !== index}
          tabIndex={0}
        >
          {item.content}
        </div>
      ))}
    </div>
  );
}
/* eslint-disable jsx-a11y-x/no-noninteractive-tabindex -- Scroll regions require keyboard focus; axe verifies this at mobile widths. */
export const Table = (props: ComponentProps<'table'>) => (
  <div
    className="table-scroll"
    tabIndex={0}
    role="region"
    aria-label={`${props['aria-label'] ?? 'Table'} scroll area`}
  >
    <table {...props} className={`ui-table ${props.className ?? ''}`} />
  </div>
);
/* eslint-enable jsx-a11y-x/no-noninteractive-tabindex */
export const TableHead = (props: ComponentProps<'thead'>) => (
  <thead {...props} />
);
export const TableBody = (props: ComponentProps<'tbody'>) => (
  <tbody {...props} />
);
/** TBL-02. Sorting remains feature-owned; this component only announces it. */
export function DataTable({
  headings,
  children,
  label,
  sort,
  wide = false,
  recordDetails,
  className,
  renderHeading,
}: {
  headings: readonly string[];
  children: ReactNode;
  label: string;
  sort?: { heading: string; direction: 'ascending' | 'descending' };
  wide?: boolean;
  recordDetails?: RecordDetailsColumns;
  className?: string;
  /**
   * Optional header cell content, such as a sort button or a select-all
   * checkbox; defaults to the heading text. Not used with `recordDetails`.
   */
  renderHeading?: (heading: string) => ReactNode;
}) {
  if (recordDetails)
    return (
      <RecordDetailsTable
        headings={headings}
        label={label}
        columns={recordDetails}
        sort={sort}
        className={className}
      >
        {children}
      </RecordDetailsTable>
    );
  return (
    <Table
      aria-label={label}
      className={[wide ? 'ui-table-wide' : '', className]
        .filter(Boolean)
        .join(' ')}
    >
      <caption className="sr-only">
        {label}
        {sort && !headings.includes(sort.heading)
          ? `. Sorted by ${sort.heading}, ${sort.direction}.`
          : ''}
      </caption>
      <thead>
        <tr>
          {headings.map((heading) => (
            <th
              scope="col"
              key={heading}
              aria-sort={sort?.heading === heading ? sort.direction : undefined}
            >
              {renderHeading ? renderHeading(heading) : heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </Table>
  );
}
export function Pagination({
  label = 'Pagination',
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  summary,
  previousLabel = 'Previous',
  nextLabel = 'Next',
}: {
  label?: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  summary?: ReactNode;
  previousLabel?: string;
  nextLabel?: string;
}) {
  return (
    <nav aria-label={label} className="actions ui-pagination">
      {summary && <p className="ui-pagination-summary">{summary}</p>}
      <Button
        variant="secondary"
        disabled={!hasPrevious}
        onClick={(event) => {
          scrollToPaginatedTable(event.currentTarget);
          onPrevious();
        }}
      >
        {previousLabel}
      </Button>
      <Button
        disabled={!hasNext}
        onClick={(event) => {
          scrollToPaginatedTable(event.currentTarget);
          onNext();
        }}
      >
        {nextLabel}
      </Button>
    </nav>
  );
}
export { MarketMap, boothTooltipPosition, type BoothStatus } from './MarketMap';
export { MapCanvas, type MapCanvasHandle, type MapTool } from './map/MapCanvas';
export * from './map/model';
export * from './map/assets';
export * from './map/visuals';
export * from './map/smart-design';
export * from './map/ai-recipe';
export { ApplicationFields } from './ApplicationFields';
export {
  ApplicationAcknowledgement,
  ApplicationFlow,
  applicationFlowSteps,
  rentalSection,
  type ApplicationFlowStep,
} from './ApplicationFlow';

export {
  passwordChecks,
  validPassword,
  passwordMaximum,
  passwordSymbols,
} from './password-policy';

export {
  ApplicantApplications,
  applicationStatusLabel,
} from './ApplicantApplications';
export { ApplicationOnboarding } from './ApplicationOnboarding';
export {
  BoothCategoryChoice,
  FinancialAcceptanceCheck,
  FinancialAgreementDropdown,
  FinancialTermsChanges,
  FinancialTermsSummary,
  formatMinorUnits,
} from './FinancialTerms';
export {
  BoothCardAuthorizationDialog,
  boothCardDevelopmentNote,
  boothCardError,
  type BoothCardOffer,
  type BoothCardResult,
  type BoothCardSetup,
} from './BoothCardAuthorization';

export * from './ApplicationInformation';
