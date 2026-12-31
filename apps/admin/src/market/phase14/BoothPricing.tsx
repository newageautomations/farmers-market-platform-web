import { useState, type FormEvent } from 'react';
import {
  safeError,
  type FinancialTermsUpdateConfirmation,
  type BoothPricingCategory,
  type BoothFlexibility,
  type MarketOperationsData,
  type OperationsCommand,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Select,
  Textarea,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPanel,
  FarmstandTable,
} from '@market/ui/farmstand';
import { Check, Control, Entry, moneyLabel } from './common';
import { MinorPriceInput, amountToMinor } from '../../PriceInput';
import { usdToMinor } from './rental-data';
import { useDashboardPhone } from '../mobile';
import {
  PricingUpdateConfirmation,
  pricingUpdateSaved,
  usePricingConfirmation,
  type CheckPricingChange,
  type PricingConfirmationState,
} from './PricingUpdateConfirmation';

/**
 * Phase C booth pricing: reusable booth types with a price per market date,
 * and the Market's payment, cancellation and refund terms. A feature
 * composition of the Rentals workspace primitives (FarmstandPanel/Table,
 * Dialog, Entry, Alert); prices are display-only here and every change is a
 * revision-checked backend command. Booth types are retired, never deleted, so
 * agreements and booths that refer to them keep their history.
 */
type Draft = {
  name: string;
  description: string;
  price: string;
  widthFeet: string;
  depthFeet: string;
  spaceRequirements: string;
};
const emptyDraft: Draft = {
  name: '',
  description: '',
  price: '',
  widthFeet: '',
  depthFeet: '',
  spaceRequirements: '',
};
const size = (c: Pick<BoothPricingCategory, 'widthFeet' | 'depthFeet'>) =>
  c.widthFeet && c.depthFeet ? `${c.widthFeet} × ${c.depthFeet} ft` : '';

export function BoothPricing({
  data,
  run,
  canManage,
  checkPricing,
}: {
  data: MarketOperationsData;
  run: (command: OperationsCommand) => Promise<unknown>;
  canManage: boolean;
  /** Phase G.3: whether a price change sends updated financial terms. */
  checkPricing?: CheckPricingChange;
}) {
  const categories = [...(data.boothCategories ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
  );
  const [editor, setEditor] = useState<BoothPricingCategory | 'new' | null>(
    null,
  );
  const [retiring, setRetiring] = useState<BoothPricingCategory | null>(null);
  const [restoring, setRestoring] = useState<BoothPricingCategory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [saved, setSaved] = useState('');
  // Phone review, December 31, 2026: the rate notice is left out on phones.
  const phone = useDashboardPhone();
  const automatic =
    data.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS';
  async function send(command: OperationsCommand) {
    setBusy(true);
    setError('');
    setErrorCode('');
    setSaved('');
    try {
      await run(command);
      const data = (command as { data?: Record<string, unknown> }).data;
      if (data?.financialTermsUpdate) setSaved(pricingUpdateSaved);
      return true;
    } catch (failure) {
      const safe = safeError(failure);
      setError(safe.message);
      setErrorCode(safe.code ?? '');
      return false;
    } finally {
      setBusy(false);
    }
  }
  function move(index: number, by: -1 | 1) {
    const order = categories.map((c) => c.id);
    const [moved] = order.splice(index, 1);
    order.splice(index + by, 0, moved!);
    void send({ action: 'REORDER_BOOTH_CATEGORIES', data: { order } });
  }
  return (
    <>
      {!phone && (
        <Alert severity="info">
          The current rate applies to new booth assignments. Existing
          assignments and issued invoices keep their recorded rates.
          {automatic &&
            ' Accepted booth fees still govern automatic payment eligibility.'}
        </Alert>
      )}
      {saved && <Alert severity="success">{saved}</Alert>}
      {error && !editor && !retiring && !restoring && (
        <Alert severity="error">{error}</Alert>
      )}
      <FarmstandPanel
        as="section"
        className="markets-list rental-list"
        aria-label="Booth types"
      >
        {categories.length ? (
          <FarmstandTable
            label="Booth types"
            wide
            headings={[
              'Booth type',
              'Price per market date',
              'Status',
              'Order',
              'Actions',
            ]}
          >
            {categories.map((c, index) => (
              <tr key={c.id}>
                <th scope="row">
                  <div className="markets-identity">
                    <span className="markets-identity-icon">
                      <FarmstandIcon name="store" />
                    </span>
                    <span>
                      <strong>{c.name}</strong>
                      {(size(c) || c.description) && (
                        <small>
                          {[size(c), c.description].filter(Boolean).join(' · ')}
                        </small>
                      )}
                    </span>
                  </div>
                </th>
                <td>
                  {c.priceMinor === 0
                    ? 'Free'
                    : moneyLabel(c.priceMinor, c.currency)}
                </td>
                <td>
                  <Badge tone={c.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {c.status === 'ACTIVE' ? 'Active' : 'Retired'}
                  </Badge>
                </td>
                <td>
                  {canManage ? (
                    <span className="booth-pricing-order">
                      <IconButton
                        icon="arrow-up"
                        label={`Move ${c.name} up`}
                        size="compact"
                        disabled={busy || index === 0}
                        onClick={() => move(index, -1)}
                      />
                      <IconButton
                        icon="arrow-down"
                        label={`Move ${c.name} down`}
                        size="compact"
                        disabled={busy || index === categories.length - 1}
                        onClick={() => move(index, 1)}
                      />
                    </span>
                  ) : (
                    index + 1
                  )}
                </td>
                <td>
                  {canManage ? (
                    <span className="booth-pricing-actions">
                      <FarmstandButton
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setEditor(c)}
                        aria-label={`Edit ${c.name}`}
                      >
                        Edit
                      </FarmstandButton>
                      {c.status === 'ACTIVE' ? (
                        <FarmstandButton
                          variant="destructive-outline"
                          disabled={busy}
                          onClick={() => setRetiring(c)}
                          aria-label={`Retire ${c.name}`}
                        >
                          Retire
                        </FarmstandButton>
                      ) : (
                        <FarmstandButton
                          variant="secondary"
                          disabled={busy}
                          aria-label={`Restore ${c.name}`}
                          onClick={() => setRestoring(c)}
                        >
                          Restore
                        </FarmstandButton>
                      )}
                    </span>
                  ) : (
                    <span className="markets-muted">View only</span>
                  )}
                </td>
              </tr>
            ))}
          </FarmstandTable>
        ) : (
          <EmptyState title="No booth types yet">
            <p>
              Add booth types, such as Standard or Double, with a price per
              market date. Then offer them on an application form.
            </p>
          </EmptyState>
        )}
        {canManage && (
          <div className="booth-pricing-add">
            <FarmstandButton onClick={() => setEditor('new')} disabled={busy}>
              <FarmstandIcon name="plus" />
              Add booth type
            </FarmstandButton>
          </div>
        )}
      </FarmstandPanel>
      {automatic && (
        <FinancialPolicy
          data={data}
          canManage={canManage}
          busy={busy}
          send={send}
        />
      )}
      <p className="markets-muted booth-pricing-fee-note">
        Vendors who pay an invoice online also pay the platform&apos;s online
        payment fee at payment. It is shown to them as an estimate when they
        review fees and is not part of these prices.
      </p>
      <Dialog
        open={canManage && editor !== null}
        title={editor === 'new' ? 'Add booth type' : 'Edit booth type'}
        size="standard"
        busy={busy}
        onClose={() => {
          if (!busy) {
            setEditor(null);
            setError('');
          }
        }}
      >
        {editor !== null && (
          <CategoryForm
            key={editor === 'new' ? 'new' : `${editor.id}:${editor.revision}`}
            original={editor === 'new' ? undefined : editor}
            copyFrom={categories}
            busy={busy}
            error={error}
            errorCode={errorCode}
            checkPricing={automatic ? checkPricing : undefined}
            onCancel={() => {
              setEditor(null);
              setError('');
            }}
            onSave={async (details, financialTermsUpdate) => {
              const saved = await send({
                action: 'SAVE_BOOTH_CATEGORY',
                ...(editor === 'new'
                  ? {}
                  : { id: editor.id, expectedRevision: editor.revision }),
                data: {
                  details,
                  ...(financialTermsUpdate && { financialTermsUpdate }),
                },
              });
              if (saved) setEditor(null);
            }}
          />
        )}
      </Dialog>
      {canManage && restoring && (
        <RestoreBoothTypeDialog
          category={restoring}
          checkPricing={automatic ? checkPricing : undefined}
          busy={busy}
          error={error}
          errorCode={errorCode}
          onClose={() => {
            setRestoring(null);
            setError('');
          }}
          onRestore={(financialTermsUpdate) =>
            void send({
              action: 'SAVE_BOOTH_CATEGORY',
              id: restoring.id,
              expectedRevision: restoring.revision,
              data: {
                status: 'ACTIVE',
                ...(financialTermsUpdate && { financialTermsUpdate }),
              },
            }).then((ok) => ok && setRestoring(null))
          }
        />
      )}
      <Dialog
        open={canManage && retiring !== null}
        title="Retire booth type?"
        size="standard"
        busy={busy}
        onClose={() => {
          if (!busy) {
            setRetiring(null);
            setError('');
          }
        }}
        actions={
          <>
            <FarmstandButton
              variant="secondary"
              disabled={busy}
              onClick={() => setRetiring(null)}
            >
              Keep booth type
            </FarmstandButton>
            <FarmstandButton
              variant="destructive-outline"
              loading={busy}
              onClick={() => {
                if (!retiring) return;
                void send({
                  action: 'SAVE_BOOTH_CATEGORY',
                  id: retiring.id,
                  expectedRevision: retiring.revision,
                  data: { status: 'RETIRED' },
                }).then((ok) => ok && setRetiring(null));
              }}
            >
              Retire booth type
            </FarmstandButton>
          </>
        }
      >
        {error && <Alert severity="error">{error}</Alert>}
        <p>
          Retiring {retiring?.name} removes it from new applications and booth
          selections. Existing assignments keep their recorded rate. Choose an
          active type before publishing a layout that uses it.
        </p>
      </Dialog>
    </>
  );
}

export type CreateBoothType = ((
  details: Record<string, unknown>,
  financialTermsUpdate?: FinancialTermsUpdateConfirmation,
) => Promise<BoothPricingCategory>) & {
  /** Phase G.3: whether the new booth type sends updated financial terms. */
  checkPricing?: CheckPricingChange;
};

/** Restoring a retired booth type can send updated financial terms. */
function RestoreBoothTypeDialog({
  category,
  checkPricing,
  busy,
  error,
  errorCode,
  onClose,
  onRestore,
}: {
  category: BoothPricingCategory;
  checkPricing?: CheckPricingChange;
  busy: boolean;
  error: string;
  errorCode: string;
  onClose: () => void;
  onRestore: (financialTermsUpdate?: FinancialTermsUpdateConfirmation) => void;
}) {
  const pricing = usePricingConfirmation(checkPricing, {
    kind: 'BOOTH',
    id: category.id,
    priceMinor: category.priceMinor,
    active: true,
    currency: category.currency,
  });
  useRequireOnRefusal(pricing, errorCode);
  return (
    <Dialog
      open
      title="Restore booth type?"
      size="standard"
      busy={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
      actions={
        <FarmstandButton
          loading={busy}
          disabled={!pricing.ready}
          onClick={() => onRestore(pricing.confirmation)}
        >
          Restore booth type
        </FarmstandButton>
      }
    >
      {error && <Alert severity="error">{error}</Alert>}
      <p>
        Restoring {category.name} makes it available again for new applications
        and booth selections at{' '}
        {category.priceMinor === 0
          ? 'no charge'
          : `${moneyLabel(category.priceMinor, category.currency)} per market date`}
        .
      </p>
      <PricingUpdateConfirmation state={pricing} disabled={busy} />
    </Dialog>
  );
}

/** When the server refuses a save for a missing acknowledgment, ask for it. */
function useRequireOnRefusal(
  pricing: PricingConfirmationState,
  errorCode: string,
) {
  const refused = errorCode === 'FINANCIAL_TERMS_UPDATE_CONFIRMATION_REQUIRED';
  const { required, require } = pricing;
  if (refused && !required) require();
}

export function CreateBoothTypeDialog({
  open,
  categories,
  create,
  onSaved,
  onClose,
}: {
  open: boolean;
  categories: BoothPricingCategory[];
  create: CreateBoothType;
  onSaved: (category: BoothPricingCategory) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  return (
    <Dialog
      open={open}
      title="Create booth type"
      size="standard"
      busy={busy}
      onClose={() => {
        setError('');
        onClose();
      }}
    >
      {(dismiss) =>
        open && (
          <CategoryForm
            copyFrom={categories}
            busy={busy}
            error={error}
            errorCode={errorCode}
            checkPricing={create.checkPricing}
            onCancel={dismiss}
            onSave={async (details, financialTermsUpdate) => {
              setBusy(true);
              setError('');
              setErrorCode('');
              try {
                onSaved(await create(details, financialTermsUpdate));
                onClose();
              } catch (failure) {
                const safe = safeError(failure);
                setError(safe.message);
                setErrorCode(safe.code ?? '');
              } finally {
                setBusy(false);
              }
            }}
          />
        )
      }
    </Dialog>
  );
}

function categoryDraft(category: BoothPricingCategory): Draft {
  return {
    name: category.name,
    description: category.description,
    price: (category.priceMinor / 100).toFixed(2),
    widthFeet: category.widthFeet == null ? '' : String(category.widthFeet),
    depthFeet: category.depthFeet == null ? '' : String(category.depthFeet),
    spaceRequirements: category.spaceRequirements,
  };
}

function CategoryForm({
  original,
  copyFrom,
  busy,
  error,
  errorCode = '',
  checkPricing,
  onSave,
  onCancel,
}: {
  original?: BoothPricingCategory;
  copyFrom: BoothPricingCategory[];
  busy: boolean;
  error: string;
  errorCode?: string;
  checkPricing?: CheckPricingChange;
  onSave: (
    details: Record<string, unknown>,
    financialTermsUpdate?: FinancialTermsUpdateConfirmation,
  ) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    original ? categoryDraft(original) : emptyDraft,
  );
  const [copyId, setCopyId] = useState('');
  const currency =
    original?.currency ??
    copyFrom.find((c) => String(c.id) === copyId)?.currency ??
    'USD';
  const [invalid, setInvalid] = useState('');
  const edit = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  let priceMinor: number | null = null;
  try {
    priceMinor = usdToMinor(draft.price);
  } catch {
    priceMinor = null;
  }
  const priceChanged =
    !!original && priceMinor !== null && priceMinor !== original.priceMinor;
  const pricing = usePricingConfirmation(checkPricing, {
    kind: 'BOOTH',
    id: original?.id,
    priceMinor,
    active: original ? original.status === 'ACTIVE' : true,
    currency,
  });
  useRequireOnRefusal(pricing, errorCode);
  function submit(event: FormEvent) {
    event.preventDefault();
    let minor: number;
    try {
      minor = usdToMinor(draft.price);
    } catch (failure) {
      setInvalid((failure as Error).message);
      return;
    }
    setInvalid('');
    if (!pricing.ready) return;
    void onSave(
      {
        name: draft.name.trim(),
        description: draft.description.trim(),
        priceMinor: minor,
        currency,
        pricingBasis: 'PER_OCCURRENCE',
        spaceRequirements: draft.spaceRequirements.trim(),
        widthFeet: draft.widthFeet === '' ? null : Number(draft.widthFeet),
        depthFeet: draft.depthFeet === '' ? null : Number(draft.depthFeet),
      },
      pricing.confirmation,
    );
  }
  return (
    <form className="booth-pricing-form" onSubmit={submit}>
      {(invalid || error) && <Alert severity="error">{invalid || error}</Alert>}
      {!original && copyFrom.length > 0 && (
        <Control label="Copy settings from">
          {(id) => (
            <Select
              id={id}
              value={copyId}
              disabled={busy}
              onChange={(event) => {
                const id = event.target.value;
                const source = copyFrom.find((c) => String(c.id) === id);
                setCopyId(id);
                setDraft(
                  source ? { ...categoryDraft(source), name: '' } : emptyDraft,
                );
              }}
            >
              <option value="">Start from scratch</option>
              {copyFrom.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {moneyLabel(c.priceMinor, c.currency)}
                </option>
              ))}
            </Select>
          )}
        </Control>
      )}
      <Entry
        label="Name"
        required
        maxLength={120}
        value={draft.name}
        onChange={(name) => edit({ name })}
      />
      <Control label="Description">
        {(id) => (
          <Textarea
            id={id}
            maxLength={2000}
            value={draft.description}
            onChange={(e) => edit({ description: e.target.value })}
          />
        )}
      </Control>
      <Control
        label={`Price per market date (${currency})`}
        info="Charged for each market date the Market confirms. Enter 0.00 for a free booth type."
      >
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            required
            pattern="[0-9]+([.][0-9]{1,2})?"
            value={draft.price}
            onChange={(e) => {
              if (/^\d*(\.\d{0,2})?$/.test(e.target.value))
                edit({ price: e.target.value });
            }}
            onBlur={() => {
              if (draft.price && Number.isFinite(Number(draft.price)))
                edit({ price: Number(draft.price).toFixed(2) });
            }}
          />
        )}
      </Control>
      {priceChanged && (
        <Alert severity="warning">
          New booth assignments will use this rate. Existing invoices and
          agreements keep their recorded amounts.
        </Alert>
      )}
      <PricingUpdateConfirmation state={pricing} disabled={busy} />
      <div className="reward-rules-grid">
        <Entry
          label="Width (feet, optional)"
          type="number"
          min={1}
          max={1000}
          step={1}
          value={draft.widthFeet}
          onChange={(widthFeet) => edit({ widthFeet })}
        />
        <Entry
          label="Depth (feet, optional)"
          type="number"
          min={1}
          max={1000}
          step={1}
          value={draft.depthFeet}
          onChange={(depthFeet) => edit({ depthFeet })}
        />
      </div>
      <Entry
        label="Space requirements (optional)"
        maxLength={500}
        value={draft.spaceRequirements}
        onChange={(spaceRequirements) => edit({ spaceRequirements })}
      />
      <div className="ui-control-row">
        <FarmstandButton variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </FarmstandButton>
        <FarmstandButton type="submit" loading={busy} disabled={!pricing.ready}>
          {original ? 'Save booth type' : 'Add booth type'}
        </FarmstandButton>
      </div>
    </form>
  );
}

function FinancialPolicy({
  data,
  canManage,
  busy,
  send,
}: {
  data: MarketOperationsData;
  canManage: boolean;
  busy: boolean;
  send: (command: OperationsCommand) => Promise<boolean>;
}) {
  const policy = data.boothFinancialPolicy ?? null;
  const defaults = data.boothFinancialDefaults;
  const initial = () => ({
    paymentTerms: policy?.paymentTerms ?? defaults?.paymentTerms ?? '',
    dueDays: policy?.dueDays == null ? '' : String(policy.dueDays),
    cancellationTerms:
      policy?.cancellationTerms ?? defaults?.cancellationTerms ?? '',
    refundTerms: policy?.refundTerms ?? defaults?.refundTerms ?? '',
    flexibilityEnabled: !!policy?.flexibility,
    flexibilityKind:
      policy?.flexibility?.kind ?? ('FIXED' as BoothFlexibility['kind']),
    fixedMinor:
      policy?.flexibility?.kind === 'FIXED' ? policy.flexibility.value : 0,
    percentage:
      policy?.flexibility?.kind === 'PERCENT'
        ? String(policy.flexibility.value / 100)
        : '0',
  });
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(false);
  const basisPoints = amountToMinor(draft.percentage);
  const flexibility: BoothFlexibility | null = draft.flexibilityEnabled
    ? {
        kind: draft.flexibilityKind,
        value:
          draft.flexibilityKind === 'FIXED' ? draft.fixedMinor : basisPoints,
      }
    : null;
  const exampleMax =
    4000 +
    (flexibility?.kind === 'PERCENT'
      ? Math.floor((4000 * basisPoints + 5000) / 10000)
      : (flexibility?.value ?? 0));
  const edit = (patch: Partial<ReturnType<typeof initial>>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const text = (
    label: string,
    key: 'paymentTerms' | 'cancellationTerms' | 'refundTerms',
  ) => (
    <Control label={label}>
      {(id) => (
        <Textarea
          id={id}
          required
          maxLength={4000}
          readOnly={!canManage}
          value={draft[key]}
          onChange={(e) => edit({ [key]: e.target.value })}
        />
      )}
    </Control>
  );
  return (
    <FarmstandPanel
      as="section"
      className="booth-pricing-policy"
      aria-label="Payment, cancellation and refund terms"
    >
      <h2>Payment, cancellation and refund terms</h2>
      <p className="markets-muted">
        Vendors review these terms with their booth fees.{' '}
        {policy
          ? `Version ${policy.versionNumber}, saved ${new Date(policy.createdAt).toLocaleDateString()}.`
          : 'Not saved yet: the platform defaults below are used until you save.'}{' '}
        Saving creates a new version for new offers; accepted agreements keep
        the terms the vendor accepted.
      </p>
      <form
        className="booth-pricing-form booth-pricing-terms-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send({
            action: 'SAVE_BOOTH_FINANCIAL_POLICY',
            expectedRevision: policy?.versionNumber ?? 0,
            data: {
              paymentTerms: draft.paymentTerms.trim(),
              dueDays: draft.dueDays === '' ? null : Number(draft.dueDays),
              cancellationTerms: draft.cancellationTerms.trim(),
              refundTerms: draft.refundTerms.trim(),
              flexibility,
            },
          }).then((ok) => setSaved(ok));
        }}
      >
        {text('Payment timing', 'paymentTerms')}
        <Entry
          label="Days until each invoice is due (optional)"
          type="number"
          min={0}
          max={365}
          step={1}
          value={draft.dueDays}
          onChange={(dueDays) => edit({ dueDays })}
        />
        {text('Cancellation terms', 'cancellationTerms')}
        {text('Refund terms', 'refundTerms')}
        <fieldset className="booth-pricing-form">
          <legend>Booth price flexibility</legend>
          <p>
            Some booth locations may cost more than others. Allow vendors to
            agree to a small price difference when applying so you can assign
            higher-priced spaces within the agreed limit.
          </p>
          <Check
            animated
            label="Allow flexibility in booth pricing"
            checked={draft.flexibilityEnabled}
            disabled={!canManage}
            onChange={(flexibilityEnabled) => edit({ flexibilityEnabled })}
          />
          {draft.flexibilityEnabled && (
            <>
              <Control label="Maximum additional booth fee">
                {(id) => (
                  <Select
                    id={id}
                    value={draft.flexibilityKind}
                    disabled={!canManage}
                    onChange={(e) =>
                      edit({
                        flexibilityKind: e.target
                          .value as BoothFlexibility['kind'],
                      })
                    }
                  >
                    <option value="FIXED">Fixed amount</option>
                    <option value="PERCENT">
                      Percentage of base booth price
                    </option>
                  </Select>
                )}
              </Control>
              {draft.flexibilityKind === 'FIXED' ? (
                <Control label="Additional amount">
                  {(id) => (
                    <MinorPriceInput
                      id={id}
                      valueMinor={draft.fixedMinor}
                      onMinorChange={(fixedMinor) => edit({ fixedMinor })}
                      readOnly={!canManage}
                    />
                  )}
                </Control>
              ) : (
                <Control label="Additional percentage (%)">
                  {(id) => (
                    <Input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      step={0.01}
                      required
                      readOnly={!canManage}
                      value={draft.percentage}
                      onChange={(event) =>
                        edit({ percentage: event.target.value })
                      }
                    />
                  )}
                </Control>
              )}
              <p>
                If a vendor applies for a $40 booth, you can assign them a booth
                costing up to {moneyLabel(exampleMax, 'USD')} without requesting
                additional approval. Anything above that amount requires their
                approval.
              </p>
            </>
          )}
          <p>
            Changes only apply to new financial agreements. Existing agreements
            retain their previously accepted terms.
          </p>
        </fieldset>
        {saved && <Alert severity="success">Terms saved.</Alert>}
        {canManage && (
          <div className="ui-control-row">
            <FarmstandButton type="submit" loading={busy}>
              Save terms
            </FarmstandButton>
          </div>
        )}
      </form>
    </FarmstandPanel>
  );
}
