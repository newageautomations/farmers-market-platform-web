import { useId, useState, type ReactNode } from 'react';
import {
  isPerUnitDiff,
  isPerUnitTerms,
  type BoothFlexibility,
  type FinancialAcceptanceWording,
  type FinancialOffer,
  type FinancialTerms,
  type FinancialTermsDiff,
  type LegacyFinancialTermsDiff,
  type PerUnitFinancialTerms,
  type PerUnitTermsDiff,
  type RateChange,
} from '@market/api';
import { Checkbox, Dropdown, Table, TableBody, TableHead } from './index';
import { Input } from './form-controls';

/**
 * Phase C booth fees: the vendor's review of server-calculated terms, the
 * separate owner acceptance, and the change summary for revised terms. Shared
 * by the storefront application, the vendor application page and the
 * Market's application review so every party reads the same presentation of
 * the same snapshot. Amounts are display-only; the server computes them.
 *
 * Why new: no existing component presents agreement terms. The order-summary
 * money rows (SUM) are pending developer selection and checkout-specific, so
 * this composes the shared Table, Checkbox and Input primitives and keeps its
 * own label/value rows in financial-terms.css.
 */

/** Integer minor units as currency (packages/ui does not depend on @market/config). */
export function formatMinorUnits(minor: number, currency: string) {
  const format = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(minor / 10 ** digits);
}

function signedMoney(minor: number, currency: string) {
  if (minor === 0) return formatMinorUnits(0, currency);
  return `${minor > 0 ? '+' : '−'}${formatMinorUnits(Math.abs(minor), currency)}`;
}

const basisLabel = 'Per market date';

function size(width?: number | null, depth?: number | null) {
  return width && depth ? `${width} × ${depth} ft` : '';
}

function shortDate(value: string, timeZone?: string) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone,
    }).format(new Date(value));
  } catch {
    return new Date(value).toDateString();
  }
}

/** Radio tiles for the booth types a published form offers. */
export function BoothCategoryChoice({
  categories,
  value,
  onChange,
  disabled = false,
}: {
  categories: FinancialOffer['categories'];
  value: number | null;
  onChange: (id: number) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <fieldset className="application-flow-dates financial-terms-choice">
      <legend className="sr-only">Booth type (required)</legend>
      <div className="application-flow-date-grid">
        {categories.map((c, index) => (
          <label
            key={c.id}
            className="application-flow-date"
            htmlFor={`${id}-${c.id}`}
          >
            <Input
              id={`${id}-${c.id}`}
              type="radio"
              name={id}
              required={index === 0}
              disabled={disabled}
              checked={value === c.id}
              onChange={() => onChange(c.id)}
            />
            <span className="application-flow-date-text">
              <strong>{c.name}</strong>
              <small>
                {c.priceMinor === 0
                  ? 'No booth fee'
                  : `${formatMinorUnits(c.priceMinor, c.currency)} per market date`}
                {size(c.widthFeet, c.depthFeet) &&
                  ` · ${size(c.widthFeet, c.depthFeet)}`}
              </small>
              {c.description && <small>{c.description}</small>}
              {c.spaceRequirements && <small>{c.spaceRequirements}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The full review of one set of terms: charges, totals, fee, tax and policies.
 *
 * `pricing="per-market"` is the applicant's view: prices per market attended,
 * no total for the dates selected, and the online fee as a percentage range
 * without dollar estimates. `sections` splits the review into its fees and
 * taxes part and its terms part, for pages that present them separately.
 */
export function FinancialTermsSummary({
  terms,
  timeZone,
  showParties = true,
  showScope = false,
  pricing = 'totals',
  sections = 'all',
  historical = false,
}: {
  terms: FinancialTerms;
  /** The market's timezone for date labels; browser-local when omitted. */
  timeZone?: string;
  /** Market, business and dates facts; off where the page already shows them. */
  showParties?: boolean;
  showScope?: boolean;
  pricing?: 'totals' | 'per-market';
  sections?: 'all' | 'fees' | 'terms';
  historical?: boolean;
}) {
  if (isPerUnitTerms(terms))
    return (
      <PerUnitTermsSummary
        terms={terms}
        showParties={showParties}
        sections={sections}
      />
    );
  const money = (minor: number) => formatMinorUnits(minor, terms.currency);
  const booth = terms.lines.find((l) => l.kind === 'BOOTH');
  const fee = terms.onlinePaymentFee;
  const feeDates = fee.perOccurrence.filter((o) => o.feeMinor > 0);
  const perDateFee = feeDates[0]?.feeMinor ?? 0;
  const uniformFee = feeDates.every((o) => o.feeMinor === perDateFee);
  const perMarket = pricing === 'per-market' || !!terms.scope;
  const fees = sections !== 'terms';
  const policies = sections !== 'fees';
  const limit = terms.boothLimit?.allowanceMinor ? terms.boothLimit : null;
  const automaticLimits = terms.automaticPaymentLimits;
  return (
    <div className="financial-terms">
      {fees && showParties && (
        <dl className="financial-terms-rows">
          <div>
            <dt>Market</dt>
            <dd>{terms.market.name}</dd>
          </div>
          <div>
            <dt>Business</dt>
            <dd>{terms.vendor?.name ?? 'Not linked to a business account'}</dd>
          </div>
          {booth && (
            <div>
              <dt>Booth type</dt>
              <dd>
                {booth.name}
                {size(booth.widthFeet, booth.depthFeet) &&
                  ` · ${size(booth.widthFeet, booth.depthFeet)}`}
              </dd>
            </div>
          )}
          <div>
            <dt>Market dates</dt>
            <dd>
              {terms.occurrences
                .map((o) => shortDate(o.startsAt, timeZone))
                .join(', ')}
            </dd>
          </div>
          {showScope && (
            <div>
              <dt>Agreement scope</dt>
              <dd>
                {terms.scope === 'CONTINUING'
                  ? 'Continuing confirmed participation'
                  : 'Selected market dates'}
              </dd>
            </div>
          )}
        </dl>
      )}
      {fees && (
        <>
          <Table aria-label="Booth fees" className="financial-terms-lines">
            <TableHead>
              <tr>
                <th scope="col">Item</th>
                {!perMarket && <th scope="col">Charged</th>}
                <th scope="col">Price</th>
                <th scope="col">Quantity</th>
                <th scope="col">{perMarket ? 'Per market' : 'Each date'}</th>
                {!perMarket && <th scope="col">Total</th>}
              </tr>
            </TableHead>
            <TableBody>
              {terms.lines.map((l) => (
                <tr key={l.key}>
                  <th scope="row">
                    {l.name}
                    <small>{l.kind === 'BOOTH' ? 'Booth fee' : 'Rental'}</small>
                  </th>
                  {!perMarket && <td>{basisLabel}</td>}
                  <td>{money(l.unitMinor)}</td>
                  <td>{l.quantity}</td>
                  <td>{money(l.perOccurrenceMinor)}</td>
                  {!perMarket && <td>{money(l.totalMinor)}</td>}
                </tr>
              ))}
            </TableBody>
          </Table>
          {perMarket ? (
            <dl className="financial-terms-rows financial-terms-totals">
              {limit && (
                <>
                  <div>
                    <dt>Possible location adjustment</dt>
                    <dd>Up to {money(limit.allowanceMinor)}</dd>
                  </div>
                  <div>
                    <dt>Maximum booth price</dt>
                    <dd>{money(limit.maximumBoothMinor)}</dd>
                  </div>
                </>
              )}
              <div className="financial-terms-total">
                <dt>
                  {limit ? 'Expected price per market' : 'Price per market'}
                </dt>
                <dd>{money(terms.totals.perOccurrenceMinor)}</dd>
              </div>
              {limit && (
                <div className="financial-terms-total">
                  <dt>Maximum price per market</dt>
                  <dd>{money(limit.maximumPerOccurrenceMinor)}</dd>
                </div>
              )}
            </dl>
          ) : (
            <dl className="financial-terms-rows financial-terms-totals">
              <div>
                <dt>Each market date</dt>
                <dd>{money(terms.totals.perOccurrenceMinor)}</dd>
              </div>
              <div>
                <dt>Market dates</dt>
                <dd>× {terms.totals.occurrenceCount}</dd>
              </div>
              <div>
                <dt>One-time charges</dt>
                <dd>
                  {terms.totals.oneTimeMinor
                    ? money(terms.totals.oneTimeMinor)
                    : 'None'}
                </dd>
              </div>
              <div className="financial-terms-total">
                <dt>Total market fees</dt>
                <dd>{money(terms.totals.totalMinor)}</dd>
              </div>
            </dl>
          )}
          {limit && <p className="financial-terms-note">{limit.description}</p>}
          {!terms.scope && (
            <p className="financial-terms-note">
              {perMarket
                ? 'This is your price for each market you attend. Each market is invoiced separately, and markets you are not confirmed for are not charged.'
                : 'These are fixed amounts. Each confirmed market date is invoiced separately; dates the market does not confirm are not charged.'}
            </p>
          )}
          {perMarket ? (
            (!fee.available ||
              (limit?.maximumPerOccurrenceMinor ??
                terms.totals.perOccurrenceMinor) > 0) && (
              <section className="financial-terms-section">
                <h3>
                  Online payment fee{' '}
                  <span>Estimate · only if you pay online</span>
                </h3>
                <p>
                  {fee.available && !terms.scope && !historical
                    ? 'Online payments typically include an additional fee of 5% to approximately 9%. The percentage may be higher for smaller payments. Your exact fee will be shown before payment.'
                    : fee.description}
                </p>
              </section>
            )
          ) : (
            <section className="financial-terms-section">
              <h3>
                Online payment fee{' '}
                <span>Estimate · only if you pay online</span>
              </h3>
              <p>{fee.description}</p>
              {fee.available && fee.totalFeeMinor > 0 && (
                <dl className="financial-terms-rows">
                  <div>
                    <dt>
                      {uniformFee
                        ? 'Estimated fee per invoice'
                        : 'Estimated fees per invoice'}
                    </dt>
                    <dd>
                      {uniformFee
                        ? money(perDateFee)
                        : feeDates.map((o) => money(o.feeMinor)).join(', ')}
                    </dd>
                  </div>
                  <div>
                    <dt>If every invoice is paid online</dt>
                    <dd>
                      {money(fee.totalFeeMinor)} in fees ·{' '}
                      {money(fee.totalGrossMinor)} in all
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          )}
          <section className="financial-terms-section">
            <h3>Tax</h3>
            <p>{terms.tax.description}</p>
          </section>
          {automaticLimits && (
            <>
              {/* Per-date limits only: no combined maximum is shown to vendors. */}
              <dl className="financial-terms-rows">
                {automaticLimits.coverage && (
                  <div>
                    <dt>Covered participation</dt>
                    <dd>
                      {automaticLimits.coverage === 'CONTINUING'
                        ? 'Approved market dates while this agreement is in effect'
                        : `${automaticLimits.occurrenceIds.length} selected market ${
                            automaticLimits.occurrenceIds.length === 1
                              ? 'date'
                              : 'dates'
                          }`}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Maximum card payment per covered date</dt>
                  <dd>{money(automaticLimits.maximumCardPaymentMinor)}</dd>
                </div>
                {automaticLimits.maximumPaymentsPerOccurrence === 1 && (
                  <div>
                    <dt>Payments per covered date</dt>
                    <dd>At most one</dd>
                  </div>
                )}
              </dl>
              <p className="financial-terms-note">
                {automaticLimits.description}
              </p>
            </>
          )}
        </>
      )}
      {policies && (
        <>
          <section className="financial-terms-section">
            <h3>Payment timing</h3>
            <p>{terms.payment.terms}</p>
            {terms.payment.collection ? (
              <p>{terms.payment.collection.timing}</p>
            ) : (
              terms.payment.dueDays != null && (
                <p>
                  Each invoice is due {terms.payment.dueDays}{' '}
                  {terms.payment.dueDays === 1 ? 'day' : 'days'} after the
                  market issues it.
                </p>
              )
            )}
          </section>
          <section className="financial-terms-section">
            <h3>Cancellation and refunds</h3>
            <p>{terms.cancellation.terms}</p>
            <p>{terms.cancellation.refundTerms}</p>
          </section>
          {terms.conditions.length > 0 && (
            <section className="financial-terms-section">
              <h3>Conditions</h3>
              <ul>
                {terms.conditions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The owner's separate, unchecked-by-default acceptance. It is distinct from
 * the application acknowledgement and is verified again by the server.
 */
export function FinancialAcceptanceCheck({
  wording,
  checked,
  onChange,
  disabled = false,
  required = true,
}: {
  wording: FinancialAcceptanceWording;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <div className="financial-terms-accept">
      <label>
        <Checkbox
          required={required}
          disabled={disabled}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{wording.text}</span>
      </label>
      <p className="financial-terms-note">{wording.paymentAuthorization}</p>
    </div>
  );
}

/**
 * One closed DDN-03 dropdown of terms with its required agreement checkbox
 * directly below it, so the applicant must agree before continuing while the
 * details stay folded away. The summary shows a check mark once agreed. A
 * failed native validation opens the dropdown so the reason is visible.
 *
 * Why new: `Dropdown` and `Checkbox` are reused as they are; this only pairs
 * them with the agreed marker, which no existing component provides.
 */
export function FinancialAgreementDropdown({
  title,
  label,
  checked,
  onChange,
  children,
  disabled = false,
}: {
  title: string;
  /** The statement the checkbox affirms. */
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="financial-terms-agreement"
      data-agreed={checked || undefined}
    >
      <Dropdown
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
        className="financial-terms-agreement-panel"
        label={
          <span className="financial-terms-agreement-title">
            <span
              className="financial-terms-agreement-marker"
              aria-hidden="true"
            >
              {checked && (
                <svg viewBox="0 0 24 24">
                  <path
                    d="m5 12.5 4.5 4.5L19 7.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
            {title}
            <span className="financial-terms-agreement-state">
              {checked ? 'Agreed' : 'Agreement required'}
            </span>
          </span>
        }
      >
        {children}
      </Dropdown>
      <label className="financial-terms-agreement-check">
        <Checkbox
          required
          disabled={disabled}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          onInvalid={() => setOpen(true)}
        />
        <span>{label}</span>
      </label>
    </div>
  );
}

const changeLabels = {
  ADDED: 'Added',
  REMOVED: 'Removed',
  CHANGED: 'Changed',
  UNCHANGED: 'Unchanged',
} as const;

/**
 * What revised terms change compared with the agreement in effect.
 * `pricing="per-market"` is the applicant's view: each item's price per market
 * and the price per market before and after, without totals for the dates.
 */
export function FinancialTermsChanges({
  diff,
  currency,
  pricing = 'totals',
  proposed,
  current,
}: {
  diff: FinancialTermsDiff;
  currency: string;
  pricing?: 'totals' | 'per-market';
  proposed?: FinancialTerms;
  current?: FinancialTerms | null;
}) {
  if (isPerUnitDiff(diff)) {
    if (diff.initial && isPerUnitTerms(proposed))
      return <FinancialTermsSummary terms={proposed} pricing={pricing} />;
    return (
      <PerUnitTermsChanges
        diff={diff}
        currency={currency}
        current={current}
        proposed={isPerUnitTerms(proposed) ? proposed : undefined}
      />
    );
  }
  const money = (minor: number) => formatMinorUnits(minor, currency);
  const each = (unit: number | null, quantity: number | null) =>
    unit == null
      ? '—'
      : `${money(unit)}${quantity && quantity > 1 ? ` × ${quantity}` : ''}`;
  // Every line is priced per market date, so price × quantity is per market.
  const perMarket = (unit: number | null, quantity: number | null) =>
    unit == null ? 0 : unit * (quantity ?? 1);
  if (pricing === 'per-market') {
    const previous = diff.lines.reduce(
      (sum, l) => sum + perMarket(l.previousUnitMinor, l.previousQuantity),
      0,
    );
    const proposed = diff.lines.reduce(
      (sum, l) => sum + perMarket(l.proposedUnitMinor, l.proposedQuantity),
      0,
    );
    return (
      <div className="financial-terms">
        <Table aria-label="Fee changes" className="financial-terms-lines">
          <TableHead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Change</th>
              <th scope="col">Current per market</th>
              <th scope="col">Proposed per market</th>
            </tr>
          </TableHead>
          <TableBody>
            {diff.lines.map((l) => (
              <tr key={l.key}>
                <th scope="row">{l.name}</th>
                <td>{changeLabels[l.change]}</td>
                <td>
                  {l.previousUnitMinor == null
                    ? '—'
                    : money(perMarket(l.previousUnitMinor, l.previousQuantity))}
                </td>
                <td>
                  {l.proposedUnitMinor == null
                    ? '—'
                    : money(perMarket(l.proposedUnitMinor, l.proposedQuantity))}
                </td>
              </tr>
            ))}
          </TableBody>
        </Table>
        <dl className="financial-terms-rows financial-terms-totals">
          <div>
            <dt>Current price per market</dt>
            <dd>{money(previous)}</dd>
          </div>
          <div>
            <dt>Proposed price per market</dt>
            <dd>{money(proposed)}</dd>
          </div>
          <div className="financial-terms-total">
            <dt>Difference per market</dt>
            <dd>{signedMoney(proposed - previous, currency)}</dd>
          </div>
        </dl>
        <DiffNotes diff={diff} />
      </div>
    );
  }
  return (
    <div className="financial-terms">
      <Table aria-label="Fee changes" className="financial-terms-lines">
        <TableHead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Change</th>
            <th scope="col">Current</th>
            <th scope="col">Proposed</th>
            <th scope="col">Current total</th>
            <th scope="col">Proposed total</th>
          </tr>
        </TableHead>
        <TableBody>
          {diff.lines.map((l) => (
            <tr key={l.key}>
              <th scope="row">{l.name}</th>
              <td>{changeLabels[l.change]}</td>
              <td>{each(l.previousUnitMinor, l.previousQuantity)}</td>
              <td>{each(l.proposedUnitMinor, l.proposedQuantity)}</td>
              <td>{money(l.previousTotalMinor)}</td>
              <td>{money(l.proposedTotalMinor)}</td>
            </tr>
          ))}
        </TableBody>
      </Table>
      <dl className="financial-terms-rows financial-terms-totals">
        <div>
          <dt>Current total</dt>
          <dd>{money(diff.previousTotalMinor)}</dd>
        </div>
        <div>
          <dt>Proposed total</dt>
          <dd>{money(diff.proposedTotalMinor)}</dd>
        </div>
        <div className="financial-terms-total">
          <dt>Difference</dt>
          <dd>{signedMoney(diff.differenceMinor, currency)}</dd>
        </div>
      </dl>
      <DiffNotes diff={diff} />
    </div>
  );
}

/** Date and policy changes listed below a fee comparison. */
function DiffNotes({ diff }: { diff: LegacyFinancialTermsDiff }) {
  if (
    !diff.addedOccurrenceIds.length &&
    !diff.removedOccurrenceIds.length &&
    !diff.paymentTermsChanged &&
    !diff.cancellationTermsChanged
  )
    return null;
  return (
    <ul className="financial-terms-note">
      {diff.addedOccurrenceIds.length > 0 && (
        <li>
          Adds {diff.addedOccurrenceIds.length} market{' '}
          {diff.addedOccurrenceIds.length === 1 ? 'date' : 'dates'}.
        </li>
      )}
      {diff.removedOccurrenceIds.length > 0 && (
        <li>
          Removes {diff.removedOccurrenceIds.length} market{' '}
          {diff.removedOccurrenceIds.length === 1 ? 'date' : 'dates'}.
        </li>
      )}
      {diff.paymentTermsChanged && <li>Payment terms change.</li>}
      {diff.cancellationTermsChanged && (
        <li>Cancellation or refund terms change.</li>
      )}
    </ul>
  );
}

/* ------------------------------------------------------------------ Phase G.3
 * Market-wide per-unit terms. The same Table, label/value rows and notes as the
 * legacy view, with one row per booth type and rental option instead of fixed
 * quantities and totals. No quantity, date or payment-count limits appear here
 * because these terms have none.
 */

function flexibilityText(
  flexibility: BoothFlexibility | null,
  currency: string,
) {
  if (!flexibility || flexibility.value <= 0) return null;
  const amount =
    flexibility.kind === 'FIXED'
      ? formatMinorUnits(flexibility.value, currency)
      : `${flexibility.value / 100}%`;
  return `Booth prices may vary by up to ${amount} per booth, depending on the booth's location. Each booth's maximum price is shown above. Rental prices do not vary.`;
}

function PerUnitTermsSummary({
  terms,
  showParties,
  sections,
}: {
  terms: PerUnitFinancialTerms;
  showParties: boolean;
  sections: 'all' | 'fees' | 'terms';
}) {
  const money = (minor: number) => formatMinorUnits(minor, terms.currency);
  const fees = sections !== 'terms';
  const policies = sections !== 'fees';
  const discounted = terms.rates.some((r) => r.discountMinor > 0);
  const varies = terms.rates.some(
    (r) => r.kind === 'BOOTH' && r.maximumUnitMinor > r.unitMinor,
  );
  const flexibility = flexibilityText(terms.flexibility, terms.currency);
  return (
    <div className="financial-terms">
      {fees && showParties && (
        <dl className="financial-terms-rows">
          <div>
            <dt>Market</dt>
            <dd>{terms.market.name}</dd>
          </div>
          <div>
            <dt>Business</dt>
            <dd>{terms.vendor?.name ?? 'Not linked to a business account'}</dd>
          </div>
          <div>
            <dt>Applies to</dt>
            <dd>All of your confirmed market dates</dd>
          </div>
        </dl>
      )}
      {fees && (
        <>
          <p className="financial-terms-note">{terms.coverage.description}</p>
          <Table
            aria-label="Booth and rental prices"
            className="financial-terms-lines"
          >
            <TableHead>
              <tr>
                <th scope="col">Item</th>
                {discounted && <th scope="col">Market price</th>}
                {discounted && <th scope="col">Your discount</th>}
                <th scope="col">Your price</th>
                {varies && <th scope="col">Maximum price</th>}
              </tr>
            </TableHead>
            <TableBody>
              {terms.rates.map((r) => (
                <tr key={r.key}>
                  <th scope="row">
                    {r.name}
                    <small>
                      {r.kind === 'BOOTH'
                        ? 'Booth, per market date'
                        : 'Rental, per item per market date'}
                      {size(r.widthFeet, r.depthFeet) &&
                        ` · ${size(r.widthFeet, r.depthFeet)}`}
                    </small>
                  </th>
                  {discounted && (
                    <td>{r.free ? 'Free' : money(r.marketUnitMinor)}</td>
                  )}
                  {discounted && (
                    <td>
                      {r.discountMinor > 0 ? `−${money(r.discountMinor)}` : '—'}
                    </td>
                  )}
                  <td>{r.free ? 'Free' : money(r.unitMinor)}</td>
                  {varies && (
                    <td>{r.free ? 'Free' : money(r.maximumUnitMinor)}</td>
                  )}
                </tr>
              ))}
            </TableBody>
          </Table>
          {flexibility && <p className="financial-terms-note">{flexibility}</p>}
          <section className="financial-terms-section">
            <h3>How charges work</h3>
            <p>{terms.charges.description}</p>
          </section>
          <section className="financial-terms-section">
            <h3>
              Online payment fee <span>Estimate · only if you pay online</span>
            </h3>
            <p>{terms.onlinePaymentFee.description}</p>
          </section>
          <section className="financial-terms-section">
            <h3>Tax</h3>
            <p>{terms.tax.description}</p>
          </section>
          {terms.transition && (
            <section className="financial-terms-section">
              <h3>Replacing your previous terms</h3>
              <p>{terms.transition.description}</p>
            </section>
          )}
        </>
      )}
      {policies && (
        <>
          <section className="financial-terms-section">
            <h3>Payment timing</h3>
            <p>{terms.payment.terms}</p>
            {terms.payment.dueDays != null && (
              <p>
                {terms.payment.dueDays === 0
                  ? 'Invoices are due when issued.'
                  : `Invoices are due ${terms.payment.dueDays} days after issue.`}
              </p>
            )}
            <p>{terms.payment.collection.timing}</p>
          </section>
          <section className="financial-terms-section">
            <h3>Cancellation and refunds</h3>
            <p>{terms.cancellation.terms}</p>
            <p>{terms.cancellation.refundTerms}</p>
          </section>
          {terms.conditions.length > 0 && (
            <section className="financial-terms-section">
              <h3>Conditions</h3>
              <ul>
                {terms.conditions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

const rateChangeLabels: Record<RateChange['change'], string> = {
  ADDED: 'New',
  REMOVED: 'Removed',
  INCREASED: 'Price increase',
  DECREASED: 'Price decrease',
  CHANGED: 'Changed',
  UNCHANGED: 'No change',
};

/**
 * Before and after for per-unit terms: each booth type and rental option with
 * its current and updated price and maximum. When the previous terms covered a
 * fixed number of booths and rentals, a note explains what replaces them.
 */
function PerUnitTermsChanges({
  diff,
  currency,
  current,
  proposed,
}: {
  diff: PerUnitTermsDiff;
  currency: string;
  current?: FinancialTerms | null;
  proposed?: PerUnitFinancialTerms;
}) {
  const money = (minor: number) => formatMinorUnits(minor, currency);
  const price = (facts: RateChange['previous']) => {
    if (!facts) return '—';
    const unit = money(facts.unitMinor);
    return (
      <>
        {facts.maximumUnitMinor > facts.unitMinor
          ? `${unit} (up to ${money(facts.maximumUnitMinor)})`
          : unit}
        {facts.discountMinor > 0 && (
          <small>{money(facts.discountMinor)} discount</small>
        )}
      </>
    );
  };
  const policies = (terms: FinancialTerms) => {
    const unit = isPerUnitTerms(terms);
    return {
      'Booth price flexibility':
        flexibilityText(
          unit ? terms.flexibility : (terms.boothLimit?.flexibility ?? null),
          terms.currency,
        ) ?? 'Fixed booth price',
      'Payment terms': [
        terms.payment.terms,
        terms.payment.dueDays == null
          ? ''
          : `Due ${terms.payment.dueDays} days after issue.`,
      ]
        .filter(Boolean)
        .join(' '),
      'Covered market dates':
        unit && !diff.transition ? terms.coverage.description : '',
      'How charges work':
        unit && !diff.transition ? terms.charges.description : '',
      'Payment timing and coverage': unit
        ? terms.payment.collection.timing
        : (terms.payment.collection?.timing ?? ''),
      'Cancellation and refunds': `${terms.cancellation.terms} ${terms.cancellation.refundTerms}`,
      'Online payment fees': terms.onlinePaymentFee.description,
      Taxes: terms.tax?.description ?? '',
      Conditions: unit ? terms.conditions.join(' ') : '',
    };
  };
  const priorPolicies = current ? policies(current) : null;
  const afterPolicies = proposed ? policies(proposed) : null;
  const policyRows =
    priorPolicies && afterPolicies
      ? (Object.keys(afterPolicies) as Array<keyof typeof afterPolicies>).map(
          (label) => ({
            label,
            before: priorPolicies[label],
            after: afterPolicies[label],
          }),
        )
      : [];
  const changes = diff.rates.filter((row) => row.change !== 'UNCHANGED');
  const unchanged = diff.rates.filter((row) => row.change === 'UNCHANGED');
  const changedPolicies = policyRows.filter(
    ({ before, after }) => before !== after,
  );
  const unchangedPolicies = policyRows.filter(
    ({ before, after }) => before && before === after,
  );
  const transition = diff.transition;
  return (
    <div className="financial-terms">
      {(changes.length > 0 || changedPolicies.length > 0) && (
        <Table
          aria-label="Financial terms changes"
          className="financial-terms-lines"
        >
          <TableHead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Current terms</th>
              <th scope="col">Proposed terms</th>
            </tr>
          </TableHead>
          <TableBody>
            {changes.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  {r.name}
                  <small>
                    {r.kind === 'BOOTH' ? 'Booth' : 'Rental'} ·{' '}
                    {rateChangeLabels[r.change]}
                  </small>
                </th>
                <td>{price(r.previous)}</td>
                <td>{price(r.proposed)}</td>
              </tr>
            ))}
            {changedPolicies.map(({ label, before, after }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{before || '—'}</td>
                <td>{after || '—'}</td>
              </tr>
            ))}
          </TableBody>
        </Table>
      )}
      {transition && (
        <p className="financial-terms-note">
          Your previous terms covered {transition.boothQuantity}{' '}
          {transition.boothQuantity === 1 ? 'booth' : 'booths'}
          {transition.rentals.length > 0 &&
            ` and ${transition.rentals.map((r) => `${r.quantity} × ${r.name}`).join(', ')}`}
          {transition.selectedDates != null &&
            ` for ${transition.selectedDates} selected market ${transition.selectedDates === 1 ? 'date' : 'dates'}`}
          {transition.maximumCardPaymentMinor != null &&
            `, with a card payment limit of ${money(transition.maximumCardPaymentMinor)} per market date`}
          {transition.paymentsPerDate === 1 &&
            ' and at most one payment per market date'}
          . The updated terms apply to all confirmed dates and cover each booth
          and rental item actually assigned. More than one payment may be
          collected for a market date.
        </p>
      )}
      {!policyRows.length &&
        (diff.flexibilityChanged ||
          diff.paymentTermsChanged ||
          diff.cancellationTermsChanged) && (
          <ul className="financial-terms-note">
            {diff.flexibilityChanged && (
              <li>Booth price flexibility changes.</li>
            )}
            {diff.paymentTermsChanged && <li>Payment terms change.</li>}
            {diff.cancellationTermsChanged && (
              <li>Cancellation or refund terms change.</li>
            )}
          </ul>
        )}
      {!diff.initial &&
        (unchanged.length > 0 || unchangedPolicies.length > 0) && (
          <Dropdown label="Previous terms (unchanged)">
            <Table
              aria-label="Unchanged financial terms"
              className="financial-terms-lines"
            >
              <TableHead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Terms</th>
                </tr>
              </TableHead>
              <TableBody>
                {unchanged.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.name}</th>
                    <td>{price(r.proposed)}</td>
                  </tr>
                ))}
                {unchangedPolicies.map(({ label, after }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{after}</td>
                  </tr>
                ))}
              </TableBody>
            </Table>
          </Dropdown>
        )}
    </div>
  );
}
