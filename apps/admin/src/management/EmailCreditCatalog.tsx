import { useCallback, useId, useState } from 'react';
import {
  AppError,
  type EmailCreditBusinessType,
  type EmailCreditPackageStatus,
  type PlatformEmailCreditPackage,
} from '@market/api';
import { formatMoney } from '@market/config';
import {
  Badge,
  Checkbox,
  Dialog,
  Dropdown,
  EmptyState,
  Field,
  Input,
  Textarea,
} from '@market/ui';
import {
  FarmstandButton,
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
}: {
  service: ManagementService;
}) {
  const [editing, setEditing] = useState<
    PlatformEmailCreditPackage | 'new' | null
  >(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [skip, setSkip] = useState(0);
  const close = () => setEditing(null);
  const packages = useRead(
    'platform-email-credit-packages',
    useCallback(() => service.emailCreditPackages(), [service]),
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
        title="Email credit packages"
        description="Set one-time prices and choose who can buy each package. Purchased credits carry over when a billing period renews."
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
          label="Loading email credit packages"
        />
        {matching &&
          (matching.length ? (
            <>
              <FarmstandTable
                label="Email credit packages"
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
                  : 'No email credit packages'
              }
            />
          ))}
      </SettingsPanel>
      {editing &&
        (plans.data ? (
          <PackageEditor
            service={service}
            row={editing === 'new' ? undefined : editing}
            plans={plans.data}
            close={close}
            refresh={refresh}
          />
        ) : (
          <Dialog open title="Email credit package" onClose={close}>
            <ReadState
              {...plans}
              retry={plans.refresh}
              label="Loading plan restrictions"
            />
          </Dialog>
        ))}
    </>
  );
}

function PackageEditor({
  service,
  row,
  plans,
  close,
  refresh,
}: {
  service: ManagementService;
  row?: PlatformEmailCreditPackage;
  plans: { id: string; name: string }[];
  close: () => void;
  refresh: () => void;
}) {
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
          {row.quantity.toLocaleString()} email credits ·{' '}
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
      title={row ? 'Edit email credit package' : 'Create email credit package'}
      onClose={close}
      busy={pending}
      className="farmstand-controls"
    >
      <CommandForm
        embedded
        hideTitle
        title="Email credit package"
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
          return service.saveEmailCreditPackage({
            id: row?.id,
            expectedRevision: row?.revision,
            code: row?.code ?? (text(form, 'code') || `email-credits-${key}`),
            name: text(form, 'name'),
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
            label="Number of email credits"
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
              <label key={kind.id}>
                <Checkbox
                  name="businessType"
                  value={kind.id}
                  defaultChecked={row?.businessTypes.includes(kind.id) ?? true}
                />{' '}
                {kind.label}{' '}
              </label>
            ))}
          </div>
          {plans.length > 0 && (
            <div role="group" aria-label="Eligible plans">
              <p>
                Choose plans to limit this package to active or trialing
                subscriptions on those plans. Leave all unchecked to allow
                eligible businesses with or without a subscription.
              </p>
              {plans.map((plan) => (
                <label key={plan.id}>
                  <Checkbox
                    name="planId"
                    value={plan.id}
                    defaultChecked={row?.planIds.includes(plan.id)}
                  />{' '}
                  {plan.name}{' '}
                </label>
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
