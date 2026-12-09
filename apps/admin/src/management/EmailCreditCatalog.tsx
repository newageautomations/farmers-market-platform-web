import { useCallback, useId, useState } from 'react';
import {
  AppError,
  type EmailCreditBusinessType,
  type EmailCreditPackageStatus,
  type PlatformEmailCreditPackage,
  type PlatformAiCreditPurchase,
} from '@market/api';
import { formatMoney } from '@market/config';
import {
  Badge,
  Dialog,
  Dropdown,
  EmptyState,
  Field,
  Input,
  Textarea,
  CheckboxOption,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandLink,
  FarmstandSearch,
  FarmstandTable,
} from '@market/ui/farmstand';
import { SettingsPanel } from '@market/ui/workspace';
import {
  CommandForm,
  ReadState,
  TextField,
  integer,
  text,
  useRead,
} from '../vendor/common';
import { Choice, Pager, priceInMinorUnits } from './common';
import type { ManagementService } from './service';

const businessTypes = [
  { id: 'VENDOR', label: 'Vendors' },
  { id: 'MARKET', label: 'Markets' },
] as const;
const packageStatuses = [
  { id: 'ENABLED', label: 'Enabled' },
  { id: 'DISABLED', label: 'Disabled' },
  { id: 'ARCHIVED', label: 'Archived' },
] as const;

export function PlatformEmailCreditCatalog({
  service,
  ai = false,
}: {
  service: ManagementService;
  ai?: boolean;
}) {
  const kind = ai ? 'TEST AI credit' : 'Email credit';
  const [editing, setEditing] = useState<
    PlatformEmailCreditPackage | 'new' | null
  >(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [skip, setSkip] = useState(0);
  const close = () => setEditing(null);
  const packages = useRead(
    `platform-${kind}-packages`,
    useCallback(
      () => (ai ? service.aiCreditPackages() : service.emailCreditPackages()),
      [service, ai],
    ),
  );
  const loadPlans = useCallback(async () => {
    const plans = [];
    let total = 0;
    do {
      const page = await service.catalog('PLANS', {
        skip: plans.length,
        take: 50,
      });
      if (!page?.items.length) break;
      plans.push(...page.items);
      total = page.totalItems;
    } while (plans.length < total);
    return plans.map((plan) => ({
      id: plan.id,
      name: plan.displayName ?? plan.code ?? plan.id,
    }));
  }, [service]);
  const plans = useRead('platform-credit-package-plans', loadPlans);
  const planNames = new Map(plans.data?.map((plan) => [plan.id, plan.name]));
  const matching = packages.data?.filter(
    (row) =>
      row.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (!status || row.status === status),
  );
  const refresh = () => {
    close();
    setSkip(0);
    packages.refresh();
  };

  return (
    <>
      <SettingsPanel
        icon="credit-card"
        title={`${kind} packages`}
        description={
          ai
            ? 'Configure synthetic packs for Stripe TEST checkout.'
            : 'Set one-time prices and choose who can buy each package. Purchased credits carry over when a billing period renews.'
        }
        actions={
          <FarmstandButton variant="primary" onClick={() => setEditing('new')}>
            Create package
          </FarmstandButton>
        }
      >
        <div className="ui-control-row">
          <FarmstandSearch
            aria-label="Search packages"
            placeholder="Search packages"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSkip(0);
            }}
          />
          <Choice
            name="statusFilter"
            required={false}
            label="Availability"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setSkip(0);
            }}
          >
            <option value="">All statuses</option>
            {packageStatuses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Choice>
        </div>
        <ReadState
          {...packages}
          retry={packages.refresh}
          label={`Loading ${kind} packages`}
        />
        {matching &&
          (matching.length ? (
            <>
              <FarmstandTable
                label={`${kind} packages`}
                headings={[
                  'Package',
                  'Credits',
                  'Price',
                  'Availability',
                  'Business types',
                  'Plans',
                  'Display order',
                  'Actions',
                ]}
              >
                {matching.slice(skip, skip + 20).map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    <td>{row.quantity.toLocaleString()}</td>
                    <td>{formatMoney(row.amount, row.currency)}</td>
                    <td>
                      <Badge
                        tone={row.status === 'ENABLED' ? 'success' : 'neutral'}
                      >
                        {
                          packageStatuses.find(
                            (status) => status.id === row.status,
                          )?.label
                        }
                      </Badge>
                    </td>
                    <td>
                      {businessTypes
                        .filter((kind) => row.businessTypes.includes(kind.id))
                        .map((kind) => kind.label)
                        .join(', ')}
                    </td>
                    <td>
                      {row.planIds.length
                        ? row.planIds
                            .map(
                              (id) => planNames.get(id) ?? 'Plan unavailable',
                            )
                            .join(', ')
                        : 'All plans'}
                    </td>
                    <td>{row.displayOrder}</td>
                    <td>
                      <FarmstandButton
                        variant="tertiary"
                        onClick={() => setEditing(row)}
                        aria-label={`${row.status === 'ARCHIVED' ? 'View' : 'Edit'} ${row.name}`}
                      >
                        {row.status === 'ARCHIVED' ? 'View' : 'Edit'}
                      </FarmstandButton>
                    </td>
                  </tr>
                ))}
              </FarmstandTable>
              <Pager skip={skip} total={matching.length} setSkip={setSkip} />
            </>
          ) : (
            <EmptyState
              title={
                search || status
                  ? 'No matching packages'
                  : `No ${kind} packages`
              }
            />
          ))}
      </SettingsPanel>
      {editing &&
        (plans.data ? (
          <PackageEditor
            service={service}
            ai={ai}
            row={editing === 'new' ? undefined : editing}
            plans={plans.data}
            close={close}
            refresh={refresh}
          />
        ) : (
          <Dialog open title={`${kind} package`} onClose={close}>
            <ReadState
              {...plans}
              retry={plans.refresh}
              label="Loading plan restrictions"
            />
          </Dialog>
        ))}
      {ai && <AiCreditPurchaseAudit service={service} />}
    </>
  );
}

function PackageEditor({
  service,
  row,
  plans,
  close,
  refresh,
  ai,
}: {
  service: ManagementService;
  row?: PlatformEmailCreditPackage;
  plans: { id: string; name: string }[];
  close: () => void;
  refresh: () => void;
  ai: boolean;
}) {
  const kind = ai ? 'TEST AI credit' : 'email credit';
  const descriptionId = useId();
  const priceId = useId();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<EmailCreditPackageStatus>(
    row?.status ?? 'ENABLED',
  );
  if (row?.status === 'ARCHIVED')
    return (
      <Dialog open title={row.name} onClose={close}>
        <p>
          {row.quantity.toLocaleString()}{' '}
          {ai ? 'TEST AI credits' : 'email credits'} ·{' '}
          {formatMoney(row.amount, row.currency)}
        </p>
        {row.description && <p>{row.description}</p>}
        <p>Archived packages remain visible in purchase history.</p>
        <Dropdown label="Advanced settings">
          <p>
            Package code {row.code} · Revision {row.revision}
          </p>
        </Dropdown>
      </Dialog>
    );
  return (
    <Dialog
      open
      title={`${row ? 'Edit' : 'Create'} ${kind} package`}
      onClose={close}
      busy={pending}
      className="farmstand-controls"
    >
      <CommandForm
        embedded
        hideTitle
        title={`${kind} package`}
        onPendingChange={setPending}
        onDone={refresh}
        submitLabel={row ? 'Save package' : 'Create package'}
        secondaryAction={
          <FarmstandButton
            variant="secondary"
            onClick={close}
            disabled={pending}
          >
            Cancel
          </FarmstandButton>
        }
        confirm={
          status === 'ARCHIVED'
            ? 'Archive this package? It will be removed from future purchases.'
            : undefined
        }
        run={(form, key) => {
          const kinds = form
            .getAll('businessType')
            .map(String) as EmailCreditBusinessType[];
          if (!kinds.length)
            throw new AppError('validation', 'PLATFORM_PACKAGE_INVALID');
          const save = ai
            ? service.saveAiCreditPackage
            : service.saveEmailCreditPackage;
          const name = text(form, 'name');
          const code = text(form, 'code') || key;
          return save({
            id: row?.id,
            expectedRevision: row?.revision,
            code:
              row?.code ??
              (ai
                ? `test-ai-${code}`
                : text(form, 'code') || `email-credits-${key}`),
            name: ai && !name.startsWith('TEST AI ') ? `TEST AI ${name}` : name,
            description: text(form, 'description'),
            quantity: integer(form.get('quantity')),
            currency: 'USD',
            amount: priceInMinorUnits(text(form, 'amount'), 'USD'),
            status,
            displayOrder: integer(form.get('displayOrder'), { zero: true }),
            businessTypes: kinds,
            planIds: form.getAll('planId').map(String),
          });
        }}
      >
        <div className="form-grid">
          <TextField
            name="name"
            label="Package name"
            value={row?.name}
            maxLength={120}
          />
          <Field id={descriptionId} label="Description">
            <Textarea
              id={descriptionId}
              name="description"
              defaultValue={row?.description}
              maxLength={500}
            />
          </Field>
          <TextField
            name="quantity"
            label={ai ? 'Number of AI credits' : 'Number of email credits'}
            type="number"
            value={row?.quantity}
          />
          <Field
            id={priceId}
            label="Price (USD)"
            info="Enter dollars and cents. The minimum price is $0.50."
          >
            <Input
              id={priceId}
              name="amount"
              type="number"
              min="0.50"
              max="999999.99"
              step="0.01"
              required
              defaultValue={row && (row.amount / 100).toFixed(2)}
            />
          </Field>
          <TextField
            name="displayOrder"
            label="Display order"
            type="number"
            value={row?.displayOrder ?? 0}
            info="Lower numbers appear first in Buy credits."
          />
          <Choice
            name="status"
            label="Availability"
            value={status}
            onChange={(value) => setStatus(value as EmailCreditPackageStatus)}
          >
            {packageStatuses
              .filter((option) => option.id !== 'ARCHIVED' || row)
              .map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
          </Choice>
          <div role="group" aria-label="Eligible business types">
            {businessTypes.map((kind) => (
              <CheckboxOption
                key={kind.id}
                name="businessType"
                value={kind.id}
                defaultChecked={row?.businessTypes.includes(kind.id) ?? true}
              >
                {kind.label}
              </CheckboxOption>
            ))}
          </div>
          {plans.length > 0 && (
            <div role="group" aria-label="Eligible plans">
              <p>
                {ai
                  ? 'Choose plans to restrict this pack further. Every buyer must have an active, qualifying paid Assistant subscription.'
                  : 'Choose plans to limit this package to active or trialing subscriptions on those plans. Leave all unchecked to allow eligible businesses with or without a subscription.'}
              </p>
              {plans.map((plan) => (
                <CheckboxOption
                  key={plan.id}
                  name="planId"
                  value={plan.id}
                  defaultChecked={row?.planIds.includes(plan.id)}
                >
                  {plan.name}
                </CheckboxOption>
              ))}
            </div>
          )}
          <Dropdown label="Advanced settings">
            {row ? (
              <p>
                Package code {row.code} · Revision {row.revision}
              </p>
            ) : (
              <TextField
                name="code"
                label="Package code"
                maxLength={80}
                required={false}
                info="Leave blank to generate a code. Custom codes use lowercase letters, numbers and hyphens."
              />
            )}
          </Dropdown>
        </div>
      </CommandForm>
    </Dialog>
  );
}

const exactCredits = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 9,
});
const formatExact = (amount: string) =>
  exactCredits.format(Number(amount) / 1_000_000_000);

function AiCreditPurchaseAudit({ service }: { service: ManagementService }) {
  const [filters, setFilters] = useState({ account: '', purchase: '' });
  const [reference, setReference] = useState<string>();
  const load = useCallback(
    () =>
      service.aiCreditPurchases(
        undefined,
        filters.account || undefined,
        filters.purchase || undefined,
      ),
    [service, filters],
  );
  const purchases = useRead(
    `ai-credit-audit:${filters.account}:${filters.purchase}`,
    load,
  );
  return (
    <SettingsPanel icon="receipt-text" title="TEST AI credit purchases">
      <form
        className="ui-control-row"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setFilters({
            account: text(form, 'account'),
            purchase: text(form, 'purchase'),
          });
        }}
      >
        <TextField
          name="account"
          type="number"
          label="Billing account ID"
          required={false}
        />
        <TextField
          name="purchase"
          type="number"
          label="Purchase ID"
          required={false}
        />
        <FarmstandButton type="submit" variant="secondary">
          Filter
        </FarmstandButton>
      </form>
      <ReadState
        {...purchases}
        retry={purchases.refresh}
        label="Loading TEST AI credit purchases"
      />
      {purchases.data &&
        (purchases.data.length ? (
          <FarmstandTable
            label="TEST AI credit purchases"
            headings={[
              'Purchase',
              'Billing account',
              'Payment',
              'Credit grant',
              'Actions',
            ]}
          >
            {purchases.data.map((purchase) => (
              <tr key={purchase.reference}>
                <th scope="row">
                  {purchase.packageName}
                  <br />#{purchase.id}
                </th>
                <td>{purchase.billingAccountId}</td>
                <td>
                  {purchase.paymentStatus} · {purchase.reconciliation}
                </td>
                <td>
                  {purchase.fulfillmentStatus}
                  {purchase.grant && (
                    <> · {formatExact(purchase.grant.available)} spendable</>
                  )}
                </td>
                <td>
                  <FarmstandButton
                    variant="tertiary"
                    onClick={() => setReference(purchase.reference)}
                  >
                    View purchase
                  </FarmstandButton>
                </td>
              </tr>
            ))}
          </FarmstandTable>
        ) : (
          <EmptyState title="No TEST AI credit purchases" />
        ))}
      {reference && (
        <AiCreditPurchaseDetail
          service={service}
          reference={reference}
          close={() => setReference(undefined)}
          refresh={purchases.refresh}
        />
      )}
    </SettingsPanel>
  );
}

function AiCreditPurchaseDetail({
  service,
  reference,
  close,
  refresh,
}: {
  service: ManagementService;
  reference: string;
  close: () => void;
  refresh: () => void;
}) {
  const load = useCallback(
    () => service.aiCreditPurchases(reference),
    [service, reference],
  );
  const detail = useRead(reference, load);
  const purchase: PlatformAiCreditPurchase | undefined = detail.data?.[0];
  const grant = purchase?.grant;
  return (
    <Dialog
      open
      title={purchase?.packageName ?? 'TEST AI credit purchase'}
      onClose={close}
      size="wide"
      className="farmstand-controls"
    >
      <ReadState
        {...detail}
        retry={detail.refresh}
        label="Loading purchase and funding"
      />
      {purchase && (
        <>
          <p>
            Purchase #{purchase.id} · Billing account{' '}
            {purchase.billingAccountId} · {purchase.paymentStatus} ·{' '}
            {purchase.reconciliation}
          </p>
          <p>
            Stripe payment {purchase.paymentId ?? 'pending'} · Charge{' '}
            {purchase.chargeId ?? 'pending'}
          </p>
          <p>
            {purchase.totalPaid == null
              ? `${formatMoney(purchase.amount, purchase.currency)} quoted`
              : `${formatMoney(purchase.totalPaid, purchase.currency)} paid`}
            {purchase.refundedAmount > 0 &&
              ` · ${formatMoney(purchase.refundedAmount, purchase.currency)} refunded`}
            {purchase.receiptUrl && (
              <>
                {' · '}
                <FarmstandLink
                  href={purchase.receiptUrl}
                  appearance="text"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View receipt
                </FarmstandLink>
              </>
            )}
          </p>
          {grant && (
            <>
              <p>
                {grant.businessType === 'vendor' ? 'Vendor' : 'Market'} #
                {grant.businessId}
              </p>
              <p>
                {formatExact(grant.granted)} purchased ·{' '}
                {formatExact(grant.available)} spendable ·{' '}
                {formatExact(grant.unspent)} unspent ·{' '}
                {formatExact(grant.reserved)} reserved ·{' '}
                {formatExact(grant.consumed)} consumed
              </p>
              <p>
                {formatExact(grant.reversed)} reversed ·{' '}
                {formatExact(grant.unrecovered)} consumed credits under reversal
                review
              </p>
              {grant.consumed !== '0' && (
                <p>
                  Refunds for partially used purchases require an approved
                  policy.
                </p>
              )}
              {grant.reserved !== '0' && (
                <p>
                  A refund is unavailable while this purchase funds an active
                  reservation.
                </p>
              )}
              {purchase.attribution.length > 0 && (
                <FarmstandTable
                  label="Purchased credit funding"
                  headings={[
                    'Run',
                    'Attempt',
                    'Reserved',
                    'Charged',
                    'Outcome',
                  ]}
                >
                  {purchase.attribution.map((entry) => (
                    <tr key={`${entry.runId}:${entry.ordinal}`}>
                      <th scope="row">{entry.runId}</th>
                      <td>{entry.ordinal}</td>
                      <td>{formatExact(entry.reservedExact)}</td>
                      <td>{formatExact(entry.chargedExact)}</td>
                      <td>{entry.status ?? 'Reserved'}</td>
                    </tr>
                  ))}
                </FarmstandTable>
              )}
              <ul aria-label="Grant events">
                {purchase.events.map((event, index) => (
                  <li key={index}>
                    {new Date(event.createdAt).toLocaleString()} · {event.state}
                  </li>
                ))}
              </ul>
            </>
          )}
          {purchase.canRefund && (
            <CommandForm
              embedded
              hideTitle
              title="Refund purchase"
              submitLabel="Refund unused TEST purchase"
              confirm="Refund this entire unused Stripe TEST purchase?"
              run={() => service.refundAiCreditPurchase(reference)}
              onDone={() => {
                detail.refresh();
                refresh();
              }}
            >
              {null}
            </CommandForm>
          )}
        </>
      )}
    </Dialog>
  );
}
