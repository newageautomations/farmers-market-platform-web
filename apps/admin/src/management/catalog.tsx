import { useCallback, useId, useState, type ReactNode } from 'react';
import type { CatalogRecord, CatalogSection } from '@market/api';
import { AppError } from '@market/api';
import {
  Badge,
  Dialog,
  Dropdown,
  EmptyState,
  Field,
  Input,
  CheckboxOption,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandSearch,
  FarmstandTable,
} from '@market/ui/farmstand';
import { SettingsPanel } from '@market/ui/workspace';
import { managementStatusTone } from './status-presentation';
import { formatMoney } from '@market/config';
import type { ManagementService } from './service';
import {
  CommandForm,
  ReadState,
  RouteLink,
  TextField,
  integer,
  text,
  useRead,
  date,
} from '../vendor/common';
import { Choice, Pager, priceInMinorUnits } from './common';
import { PlatformEmailCreditCatalog } from './EmailCreditCatalog';

export const catalogSections: readonly {
  path: string;
  section: CatalogSection;
  label: string;
}[] = [
  { path: 'plans', section: 'PLANS', label: 'Plans' },
  {
    path: 'versions',
    section: 'VERSIONS',
    label: 'Drafts and published versions',
  },
  { path: 'rules', section: 'RULES', label: 'What plans include' },
  { path: 'offers', section: 'OFFERS', label: 'Prices and billing periods' },
  { path: 'features', section: 'FEATURES', label: 'Supported features' },
  { path: 'metrics', section: 'METRICS', label: 'How usage is counted' },
  {
    path: 'policies',
    section: 'ACCESS_POLICIES',
    label: 'Subscription access',
  },
  {
    path: 'change-policies',
    section: 'CHANGE_POLICIES',
    label: 'Subscription changes',
  },
  {
    path: 'provider-mappings',
    section: 'PROVIDER_MAPPINGS',
    label: 'Provider connections',
  },
  { path: 'overrides', section: 'OVERRIDES', label: 'Business exceptions' },
];
const selectRecords = (
  rows: readonly CatalogRecord[],
  label: (row: CatalogRecord) => string,
) =>
  rows.map((r) => (
    <option key={r.id} value={r.id}>
      {label(r)}
    </option>
  ));
function sectionForPath(path: string): CatalogSection {
  return (
    catalogSections.find((s) => path.split('/')[3] === s.path)?.section ??
    'PLANS'
  );
}
const emailFeatureCode = 'communications.email.credits';
const emailMetricCode = 'communications.email.recipient';
const emailMetricSource = 'communication.email';
const emailRulePolicy = 'BUSINESS_EMAIL:v1';
const billingPeriodPolicy = 'SUBSCRIPTION_PERIOD:v1';
const assistantCreditFeature = 'assistant.credits';
const assistantCreditMetric = 'assistant.model.credits';
const assistantCreditPolicy = 'assistant-credits:v1';

function RuleFields({
  features,
  metrics,
  rule,
}: {
  features: readonly CatalogRecord[];
  metrics: readonly CatalogRecord[];
  rule?: CatalogRecord;
}) {
  const unlimitedId = useId();
  const [featureId, setFeatureId] = useState(rule?.featureId ?? ''),
    feature = features.find((f) => f.id === featureId),
    kind = feature?.valueKind;
  const email = feature?.featureCode === emailFeatureCode;
  const ai = feature?.featureCode === assistantCreditFeature;
  const [unlimited, setUnlimited] = useState(rule?.unlimited ?? false);
  const emailMetric = metrics.find(
    (metric) => metric.metricCode === emailMetricCode,
  );
  const aiMetric = metrics.find(
    (metric) => metric.metricCode === assistantCreditMetric,
  );
  return (
    <>
      {rule ? (
        <input type="hidden" name="feature" value={featureId} />
      ) : (
        <Choice
          name="feature"
          label="Feature or allowance"
          value={featureId}
          onChange={(value) => {
            setFeatureId(value);
            setUnlimited(false);
          }}
        >
          <option value="">Select a feature</option>
          {selectRecords(features, featureLabel)}
        </Choice>
      )}
      {feature && (
        <p>Available to {supportedBusinesses(feature).toLowerCase()}.</p>
      )}
      {email ? (
        <>
          <TextField
            name="limit"
            label="Included email credits per billing period"
            type="number"
            value={rule?.allowanceAmount ?? undefined}
            info="Each eligible bulk email or optional notification recipient uses one credit. Included credits reset when the billing period renews."
          />
          <TextField
            name="lowThreshold"
            label="Low-credit warning threshold"
            type="number"
            required={false}
            value={rule?.emailLowThreshold ?? undefined}
            info="Show a low-credit warning when the available balance reaches this number."
          />
          <input type="hidden" name="metric" value={emailMetric?.id ?? ''} />
          <input type="hidden" name="window" value={billingPeriodPolicy} />
          {!emailMetric && (
            <p>
              Add Email recipients in How usage is counted before saving this
              allowance.
            </p>
          )}
        </>
      ) : ai ? (
        <>
          <TextField
            name="limit"
            label="Included AI credits per billing period"
            type="number"
            value={rule?.allowanceAmount ?? undefined}
            info="Applies to this paid plan version with Assistant access enabled. Publishing a new version leaves existing subscriptions on their current version."
          />
          <input type="hidden" name="metric" value={aiMetric?.id ?? ''} />
          <input type="hidden" name="window" value={billingPeriodPolicy} />
          {!aiMetric && <p>The AI credit usage measure is unavailable.</p>}
        </>
      ) : kind === 'BOOLEAN' ? (
        <Choice
          name="enabled"
          label="Feature access"
          defaultValue={String(rule?.enabled ?? true)}
        >
          <option value="true">Enabled</option>
          <option value="false">Disabled</option>
        </Choice>
      ) : (
        kind && (
          <>
            <CheckboxOption
              id={unlimitedId}
              name="unlimited"
              checked={unlimited}
              onChange={(event) => setUnlimited(event.target.checked)}
            >
              Unlimited
            </CheckboxOption>
            {!unlimited && (
              <TextField
                name="limit"
                label={
                  kind === 'RESOURCE_LIMIT'
                    ? 'Maximum allowed at one time'
                    : 'Units included per period'
                }
                type="number"
                value={rule?.limitValue ?? rule?.allowanceAmount ?? undefined}
              />
            )}
            {kind === 'METERED_ALLOWANCE' && (
              <>
                <Choice
                  name="metric"
                  label="What is counted"
                  defaultValue={rule?.metricId ?? ''}
                >
                  <option value="">Select a usage measure</option>
                  {selectRecords(
                    metrics,
                    (m) => `${metricLabel(m)} · ${m.unit ?? 'units'}`,
                  )}
                </Choice>
                <Choice
                  name="window"
                  label="Allowance renews"
                  defaultValue={rule?.windowPolicy ?? billingPeriodPolicy}
                >
                  <option value="CALENDAR_MONTH:v1">Each calendar month</option>
                  <option value="SUBSCRIPTION_PERIOD:v1">
                    Each billing period
                  </option>
                </Choice>
              </>
            )}
          </>
        )
      )}
      {email ? (
        <input type="hidden" name="policyVersion" value={emailRulePolicy} />
      ) : ai ? (
        <input
          type="hidden"
          name="policyVersion"
          value={assistantCreditPolicy}
        />
      ) : (
        kind && (
          <Dropdown label="Advanced settings">
            <TextField
              name="policyVersion"
              label="Rule policy reference"
              value={rule?.policyVersion ?? 'plan-benefit:v1'}
              required={false}
              maxLength={80}
            />
          </Dropdown>
        )
      )}
    </>
  );
}
function ruleValues(f: FormData, features: readonly CatalogRecord[]) {
  const feature = features.find((x) => x.id === text(f, 'feature'));
  if (!feature?.valueKind) throw new AppError('validation');
  const email = feature.featureCode === emailFeatureCode;
  const ai = feature.featureCode === assistantCreditFeature;
  const unlimited = !email && !ai && f.get('unlimited') === 'on';
  const emailLowThreshold =
    email && text(f, 'lowThreshold')
      ? integer(f.get('lowThreshold'), { zero: true })
      : null;
  if ((email || ai) && !text(f, 'metric')) throw new AppError('validation');
  return {
    featureId: feature.id,
    valueKind: feature.valueKind,
    enabled:
      feature.valueKind === 'BOOLEAN' ? text(f, 'enabled') === 'true' : null,
    unlimited,
    limitValue:
      feature.valueKind === 'RESOURCE_LIMIT' && !unlimited
        ? integer(f.get('limit'), { zero: true })
        : null,
    allowanceAmount:
      feature.valueKind === 'METERED_ALLOWANCE' && !unlimited
        ? integer(f.get('limit'), { zero: true })
        : null,
    metricId:
      feature.valueKind === 'METERED_ALLOWANCE' ? text(f, 'metric') : null,
    windowPolicy:
      feature.valueKind === 'METERED_ALLOWANCE' ? text(f, 'window') : null,
    policyVersion: text(f, 'policyVersion') || 'plan-benefit:v1',
    emailLowThreshold,
  };
}
const groupLinks = [
  { label: 'Subscription plans', paths: ['plans', 'versions', 'offers'] },
  { label: 'Features and allowances', paths: ['rules', 'features', 'metrics'] },
  { label: 'Email credit packages', paths: ['email-credits'] },
  { label: 'TEST AI credits', paths: ['ai-credits'] },
  { label: 'Business exceptions', paths: ['overrides'] },
  {
    label: 'Advanced settings',
    paths: ['policies', 'change-policies', 'provider-mappings'],
  },
];

const catalogDescriptions: Record<CatalogSection, string> = {
  PLANS:
    'See the price and included benefits for each plan’s current version. Manage drafts and prices in the other subscription tabs.',
  VERSIONS:
    'Prepare changes in a draft. Publishing locks the version. Setting a default does not move existing subscribers.',
  RULES:
    'Set what each draft includes. Included email and AI credits follow their billing-period allowances.',
  OFFERS:
    'Set a price and billing interval for a published version. These prices do not enable subscription checkout.',
  FEATURES:
    'Choose which supported benefits can be configured in plans. A benefit has its own type and supported businesses.',
  METRICS:
    'Define what is counted, its unit and where usage comes from. Credit-consuming emails use one credit per recipient.',
  ACCESS_POLICIES:
    'Choose which subscription statuses let businesses use plan benefits.',
  CHANGE_POLICIES:
    'Configure when a subscription change takes effect and how to handle partial-period charges.',
  PROVIDER_MAPPINGS:
    'Review the payment provider connections recorded for subscription prices.',
  OVERRIDES:
    'Change a feature or allowance for one business and a specific time span.',
};

const catalogActions: Partial<Record<CatalogSection, string>> = {
  PLANS: 'Create plan',
  VERSIONS: 'Create draft',
  RULES: 'Set plan feature',
  OFFERS: 'Add plan price',
  FEATURES: 'Add supported feature',
  METRICS: 'Add usage measure',
  ACCESS_POLICIES: 'Create access policy',
  CHANGE_POLICIES: 'Create change policy',
  OVERRIDES: 'Add business exception',
};

const stateLabel = (value: string) =>
  value
    .toLowerCase()
    .split('_')
    .map((word, index) =>
      index ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');

function readableKey(key: string | null | undefined) {
  if (!key) return 'Unavailable';
  return key
    .split(/[.\-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function featureLabel(feature: CatalogRecord | undefined) {
  if (feature?.featureCode === assistantCreditFeature)
    return 'Included AI credits';
  if (feature?.featureCode === 'assistant.access') return 'Assistant access';
  return feature?.featureCode === emailFeatureCode
    ? 'Included email credits'
    : readableKey(feature?.featureCode);
}

function metricLabel(metric: CatalogRecord | undefined) {
  if (metric?.metricCode === assistantCreditMetric) return 'AI credits';
  return metric?.metricCode === emailMetricCode
    ? 'Email recipients'
    : readableKey(metric?.metricCode);
}

function supportedBusinesses(feature: CatalogRecord) {
  return (
    [feature.vendorSupported && 'Vendors', feature.marketSupported && 'Markets']
      .filter(Boolean)
      .join(', ') || 'Unspecified'
  );
}

function renewal(windowPolicy: string | null) {
  if (windowPolicy === billingPeriodPolicy) return 'Each billing period';
  if (windowPolicy === 'CALENDAR_MONTH:v1') return 'Each calendar month';
  return windowPolicy ? 'Custom renewal' : 'No renewal';
}

function ruleLimit(rule: CatalogRecord) {
  if (rule.valueKind === 'BOOLEAN')
    return rule.enabled ? 'Enabled' : 'Disabled';
  if (rule.unlimited) return 'Unlimited';
  const count = rule.limitValue ?? rule.allowanceAmount;
  return count == null ? 'No value' : count.toLocaleString();
}

function offerPrice(offer: CatalogRecord) {
  if (offer.amount == null || !offer.currency) return 'Price not set';
  const price = formatMoney(offer.amount, offer.currency);
  return offer.cadenceCount === 1
    ? `${price} / ${offer.cadenceInterval}`
    : `${price} every ${offer.cadenceCount} ${offer.cadenceInterval}s`;
}

async function catalogRows(
  service: ManagementService,
  section: CatalogSection,
) {
  const rows: CatalogRecord[] = [];
  let total: number;
  do {
    const page = await service.catalog(section, {
      skip: rows.length,
      take: 50,
    });
    rows.push(...page.items);
    total = page.totalItems;
    if (!page.items.length) break;
  } while (rows.length < total);
  return rows;
}

type CatalogReferences = {
  plans: readonly CatalogRecord[];
  versions: readonly CatalogRecord[];
  features: readonly CatalogRecord[];
  metrics: readonly CatalogRecord[];
  rules: readonly CatalogRecord[];
  offers: readonly CatalogRecord[];
};

function versionLabel(
  refs: CatalogReferences,
  version: CatalogRecord | undefined,
) {
  const plan = refs.plans.find((entry) => entry.id === version?.planId);
  return version
    ? `${plan?.displayName ?? 'Plan'} · Version ${version.versionNumber}`
    : 'Version unavailable';
}

export function Catalog({
  service,
  path,
}: {
  service: ManagementService;
  path: string;
}) {
  const emailCredits = path === '/platform/billing/email-credits';
  const aiCredits = path === '/platform/billing/ai-credits';
  const section = sectionForPath(path);
  const [showAiCredits, setShowAiCredits] = useState(false);
  const subpath = aiCredits
    ? 'ai-credits'
    : emailCredits
      ? 'email-credits'
      : catalogSections.find((item) => item.section === section)!.path;
  const group = groupLinks.find((item) => item.paths.includes(subpath))!;
  return (
    <>
      <nav className="ui-tabs" aria-label="Billing catalog">
        {groupLinks.map((item) => (
          <RouteLink
            key={item.label}
            variant="tab"
            current={item === group}
            to={`/platform/billing/${item.paths[0]}`}
          >
            {item.label}
          </RouteLink>
        ))}
      </nav>
      {group.paths.length > 1 && (
        <nav className="ui-tabs" aria-label={group.label}>
          {catalogSections
            .filter((item) => group.paths.includes(item.path))
            .map((item) => (
              <RouteLink
                key={item.path}
                variant="tab"
                current={subpath === item.path}
                to={`/platform/billing/${item.path}`}
              >
                {item.label}
              </RouteLink>
            ))}
        </nav>
      )}
      {emailCredits || aiCredits ? (
        <PlatformEmailCreditCatalog
          key={subpath}
          service={service}
          ai={aiCredits}
        />
      ) : (
        <SubscriptionCatalog section={section} service={service} />
      )}
      {section === 'RULES' && (
        <details
          onToggle={(event) => setShowAiCredits(event.currentTarget.open)}
        >
          <summary>AI credit rates and activity</summary>
          {showAiCredits && <AssistantCreditAudit service={service} />}
        </details>
      )}
    </>
  );
}

function AssistantCreditAudit({ service }: { service: ManagementService }) {
  const loadRates = useCallback(() => service.assistantTestRates(), [service]);
  const rates = useRead('assistant-test-rates', loadRates);
  const [runId, setRunId] = useState('');
  const loadAudit = useCallback(
    () => service.assistantCreditAudit(runId),
    [service, runId],
  );
  const audit = useRead(runId, loadAudit, Boolean(runId));
  return (
    <>
      <p>Test rates are listed in thousandths of a credit per 1,000 tokens.</p>
      <ReadState {...rates} retry={rates.refresh} />
      {rates.data && (
        <FarmstandTable
          label="AI test rates"
          headings={[
            'Version',
            'Provider and model',
            'Input',
            'Output',
            'Cache read',
            'Cache write',
            'Published',
          ]}
        >
          {rates.data.map((rate) => (
            <tr key={rate.id}>
              <th scope="row">{rate.id}</th>
              <td>
                {rate.provider} · {rate.model}
              </td>
              <td>{rate.input}</td>
              <td>{rate.output}</td>
              <td>{rate.cacheRead}</td>
              <td>{rate.cacheWrite}</td>
              <td>{date(rate.publishedAt)}</td>
            </tr>
          ))}
        </FarmstandTable>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const selected = text(new FormData(event.currentTarget), 'runId');
          if (selected === runId) audit.refresh();
          else setRunId(selected);
        }}
      >
        <TextField name="runId" label="Assistant run ID" maxLength={36} />
        <FarmstandButton type="submit" variant="secondary">
          Look up credit activity
        </FarmstandButton>
      </form>
      <ReadState {...audit} retry={audit.refresh} />
      {audit.data?.length === 0 && <p>No credit activity for this run.</p>}
      {Boolean(audit.data?.length) && (
        <FarmstandTable
          label="AI credit activity"
          headings={[
            'Model attempt',
            'Model and effort',
            'Rate version',
            'Status',
            'Reserved credits',
            'Used credits',
            'API cost (USD)',
            'Farmerlane charge (USD)',
            'Provider request ID',
          ]}
        >
          {audit.data?.map((row) => (
            <tr key={row.ordinal}>
              <th scope="row">{row.ordinal}</th>
              <td>
                {row.model}
                {row.effort ? ` · ${row.effort}` : ''}
                {row.provider === 'fake-replay' && ' · Simulated'}
              </td>
              <td>{row.rateId}</td>
              <td>{row.status.toLowerCase()}</td>
              <td>
                {row.reservedExact == null
                  ? row.reserved / 1000
                  : Number(row.reservedExact) / 1_000_000_000}
              </td>
              <td>
                {row.chargedExact == null
                  ? (row.charged ?? 0) / 1000
                  : Number(row.chargedExact) / 1_000_000_000}
              </td>
              <td>
                {row.providerCostUsdBillionths == null
                  ? 'Unavailable'
                  : Number(row.providerCostUsdBillionths) / 1_000_000_000}
              </td>
              <td>
                {row.customerChargeUsdBillionths == null
                  ? 'Unavailable'
                  : Number(row.customerChargeUsdBillionths) / 1_000_000_000}
              </td>
              <td>{row.requestId ?? 'Unavailable'}</td>
            </tr>
          ))}
        </FarmstandTable>
      )}
    </>
  );
}

const columnLabels: Record<CatalogSection, string[]> = {
  PLANS: [
    'Plan',
    'Availability',
    'Version shown',
    'Price',
    'Included benefits',
  ],
  VERSIONS: ['Plan version', 'Status', 'Included benefits'],
  RULES: [
    'Feature or allowance',
    'Plan version',
    'Included amount or access',
    'Renews',
  ],
  OFFERS: [
    'Plan version',
    'Price and interval',
    'Pricing type',
    'Availability',
  ],
  FEATURES: ['Feature', 'What it controls', 'Business types'],
  METRICS: ['What is counted', 'Unit', 'Counting method'],
  ACCESS_POLICIES: ['Policy', 'Subscription statuses with access'],
  CHANGE_POLICIES: ['Policy', 'When changes apply', 'Partial-period charges'],
  PROVIDER_MAPPINGS: ['Provider', 'Environment', 'Status', 'Last verified'],
  OVERRIDES: [
    'Feature or allowance',
    'Business billing account',
    'Exception',
    'Dates',
    'Status',
  ],
};

function planBenefits(
  version: CatalogRecord | undefined,
  refs: CatalogReferences,
) {
  const rules = refs.rules.filter((rule) => rule.planVersionId === version?.id);
  if (!rules.length) return 'No benefits configured';
  return (
    <ul>
      {rules.map((rule) => {
        const feature = refs.features.find(
          (entry) => entry.id === rule.featureId,
        );
        return (
          <li key={rule.id}>
            {featureLabel(feature)} · {ruleLimit(rule)}
            {rule.windowPolicy &&
              ` · ${renewal(rule.windowPolicy).toLowerCase()}`}
            {feature && ` · ${supportedBusinesses(feature)}`}
          </li>
        );
      })}
    </ul>
  );
}

function CatalogStatus({ status }: { status: string | null }) {
  return status ? (
    <Badge tone={managementStatusTone('catalog', status)}>
      {stateLabel(status)}
    </Badge>
  ) : (
    'Unspecified'
  );
}

function catalogCells(
  row: CatalogRecord,
  section: CatalogSection,
  refs: CatalogReferences,
): ReactNode[] {
  const feature = refs.features.find((entry) => entry.id === row.featureId);
  const version = refs.versions.find((entry) => entry.id === row.planVersionId);
  switch (section) {
    case 'PLANS': {
      const versions = refs.versions.filter((entry) => entry.planId === row.id);
      const current =
        versions.find((entry) => entry.id === row.defaultPublishedVersionId) ??
        [...versions]
          .filter((entry) => entry.status !== 'RETIRED')
          .sort(
            (a, b) =>
              Number(b.status === 'PUBLISHED') -
                Number(a.status === 'PUBLISHED') ||
              (b.versionNumber ?? 0) - (a.versionNumber ?? 0),
          )[0];
      const offers = refs.offers.filter(
        (offer) =>
          current &&
          offer.planVersionId === current.id &&
          offer.status === 'ACTIVE',
      );
      return [
        row.displayName,
        <CatalogStatus status={row.status} />,
        current ? (
          <>
            Version {current.versionNumber}
            {current.id === row.defaultPublishedVersionId &&
              ' (default)'} · <CatalogStatus status={current.status} />
          </>
        ) : (
          'No version'
        ),
        offers.length ? (
          <ul>
            {offers.map((offer) => (
              <li key={offer.id}>{offerPrice(offer)}</li>
            ))}
          </ul>
        ) : (
          'Price not set'
        ),
        planBenefits(current, refs),
      ];
    }
    case 'VERSIONS':
      return [
        versionLabel(refs, row),
        <CatalogStatus status={row.status} />,
        planBenefits(row, refs),
      ];
    case 'RULES': {
      const measure = refs.metrics.find((metric) => metric.id === row.metricId);
      return [
        featureLabel(feature),
        versionLabel(refs, version),
        <>
          {ruleLimit(row)}
          {measure?.unit && !row.unlimited && ` (${measure.unit})`}
        </>,
        renewal(row.windowPolicy),
      ];
    }
    case 'OFFERS':
      return [
        versionLabel(refs, version),
        offerPrice(row),
        row.billingModel === 'METERED' ? 'Usage-based' : 'Fixed price',
        <CatalogStatus status={row.status} />,
      ];
    case 'FEATURES':
      return [
        featureLabel(row),
        row.featureCode === emailFeatureCode
          ? 'Email recipients covered by a plan'
          : row.valueKind === 'BOOLEAN'
            ? 'Feature access'
            : row.valueKind === 'RESOURCE_LIMIT'
              ? 'Maximum allowed at one time'
              : 'Usage allowed per period',
        supportedBusinesses(row),
      ];
    case 'METRICS':
      return [
        metricLabel(row),
        row.unit,
        row.aggregationKind === 'SUM'
          ? 'Add up usage'
          : stateLabel(row.aggregationKind ?? 'unspecified'),
      ];
    case 'ACCESS_POLICIES':
      return [
        readableKey(row.code),
        row.stateAccess && typeof row.stateAccess === 'object'
          ? Object.entries(row.stateAccess)
              .filter(([, allow]) => allow === true)
              .map(([state]) => stateLabel(state))
              .join(', ') || 'None'
          : 'Unspecified',
      ];
    case 'CHANGE_POLICIES':
      return [
        readableKey(row.code),
        row.timing === 'IMMEDIATE' ? 'Immediately' : 'End of billing period',
        row.proration === 'always_invoice'
          ? 'Invoice immediately'
          : row.proration === 'create_prorations'
            ? 'Adjust the next invoice'
            : 'None',
      ];
    case 'PROVIDER_MAPPINGS':
      return [
        readableKey(row.providerCode),
        row.mode && stateLabel(row.mode),
        <CatalogStatus status={row.status} />,
        date(row.validatedAt),
      ];
    case 'OVERRIDES':
      return [
        featureLabel(feature),
        row.billingAccountId,
        ruleLimit(row),
        `${date(row.startsAt)} to ${row.endsAt ? date(row.endsAt) : 'No end date'}`,
        <CatalogStatus
          status={
            row.revokedAt
              ? 'REVOKED'
              : row.endsAt && Date.parse(row.endsAt) <= Date.now()
                ? 'ENDED'
                : row.startsAt && Date.parse(row.startsAt) > Date.now()
                  ? 'SCHEDULED'
                  : 'ACTIVE'
          }
        />,
      ];
  }
}

function SubscriptionCatalog({
  section,
  service,
}: {
  section: CatalogSection;
  service: ManagementService;
}) {
  const query = new URLSearchParams(window.location.search);
  const [skip, setSkip] = useState(0);
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState(query.get('plan') ?? '');
  const [version, setVersion] = useState(query.get('version') ?? '');
  const [editing, setEditing] = useState<CatalogRecord | 'new' | null>(null);
  const account = query.get('account');
  const action =
    section === 'OVERRIDES' && !account ? undefined : catalogActions[section];
  const read = useCallback(
    () =>
      service.catalog(section, {
        skip,
        take: 20,
        ...(search.trim() && section === 'PLANS'
          ? { search: search.trim() }
          : {}),
        ...(section === 'VERSIONS' && plan ? { planId: plan } : {}),
        ...((section === 'RULES' || section === 'OFFERS') && version
          ? { planVersionId: version }
          : {}),
        ...(section === 'OVERRIDES' && account
          ? { billingAccountId: account }
          : {}),
      }),
    [service, section, skip, search, plan, version, account],
  );
  const result = useRead(
    `catalog:${section}:${skip}:${account}:${search}:${plan}:${version}`,
    read,
  );
  const referencesRead = useCallback(async (): Promise<CatalogReferences> => {
    const showVersions = ['PLANS', 'VERSIONS', 'RULES', 'OFFERS'].includes(
      section,
    );
    const [plans, versions, features, metrics, rules, offers] =
      await Promise.all([
        showVersions ? catalogRows(service, 'PLANS') : [],
        showVersions ? catalogRows(service, 'VERSIONS') : [],
        ['PLANS', 'VERSIONS', 'RULES', 'OVERRIDES'].includes(section)
          ? catalogRows(service, 'FEATURES')
          : [],
        ['RULES', 'OVERRIDES', 'METRICS'].includes(section)
          ? catalogRows(service, 'METRICS')
          : [],
        ['PLANS', 'VERSIONS'].includes(section)
          ? catalogRows(service, 'RULES')
          : [],
        section === 'PLANS' ? catalogRows(service, 'OFFERS') : [],
      ]);
    return { plans, versions, features, metrics, rules, offers };
  }, [service, section]);
  const refs = useRead(`catalog-references:${section}`, referencesRead);
  const refresh = () => {
    setEditing(null);
    result.refresh();
    refs.refresh();
  };
  const label = catalogSections.find((item) => item.section === section)!.label;
  const row = editing === 'new' ? null : editing;
  return (
    <SettingsPanel
      icon="receipt-text"
      title={label}
      description={catalogDescriptions[section]}
      actions={
        action && (
          <FarmstandButton
            variant="primary"
            disabled={!refs.data || !result.data}
            onClick={() => setEditing('new')}
          >
            {action}
          </FarmstandButton>
        )
      }
    >
      {section === 'PLANS' && (
        <FarmstandSearch
          aria-label="Search plans"
          placeholder="Search plans"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setSkip(0);
          }}
          maxLength={80}
        />
      )}
      {refs.data && section === 'VERSIONS' && (
        <Choice
          required={false}
          name="planFilter"
          label="Plan"
          value={plan}
          onChange={(next) => {
            setPlan(next);
            setSkip(0);
          }}
        >
          <option value="">All plans</option>
          {selectRecords(
            refs.data.plans,
            (entry) => entry.displayName ?? 'Unnamed plan',
          )}
        </Choice>
      )}
      {refs.data && (section === 'RULES' || section === 'OFFERS') && (
        <Choice
          required={false}
          name="versionFilter"
          label="Plan version"
          value={version}
          onChange={(next) => {
            setVersion(next);
            setSkip(0);
          }}
        >
          <option value="">All plan versions</option>
          {selectRecords(refs.data.versions, (entry) =>
            versionLabel(refs.data!, entry),
          )}
        </Choice>
      )}
      {section === 'OVERRIDES' && !account && (
        <p>
          To add an exception, open the business in{' '}
          <RouteLink variant="text" to="/platform/tenants">
            Tenants
          </RouteLink>{' '}
          and select its billing exceptions.
        </p>
      )}
      <ReadState skeleton="table" {...result} retry={result.refresh} />
      {result.data && (
        <ReadState skeleton="table" {...refs} retry={refs.refresh} />
      )}
      {result.data &&
        refs.data &&
        (result.data.items.length ? (
          <>
            <FarmstandTable
              key={section}
              label={label}
              headings={[...columnLabels[section], 'Actions']}
            >
              {result.data.items.map((entry) => {
                const [name, ...values] = catalogCells(
                  entry,
                  section,
                  refs.data!,
                );
                return (
                  <tr key={entry.id}>
                    <th scope="row">{name}</th>
                    {values.map((value, index) => (
                      <td key={columnLabels[section][index + 1]}>{value}</td>
                    ))}
                    <td>
                      <FarmstandButton
                        variant="tertiary"
                        onClick={() => setEditing(entry)}
                      >
                        View details
                      </FarmstandButton>
                    </td>
                  </tr>
                );
              })}
            </FarmstandTable>
            <Pager
              skip={skip}
              total={result.data.totalItems}
              count={result.data.items.length}
              setSkip={setSkip}
            />
          </>
        ) : (
          <EmptyState
            title={search ? 'No matching plans' : 'Nothing configured yet'}
          />
        ))}
      {editing && refs.data && (
        <Dialog
          open
          title={row ? `${label} details` : action!}
          onClose={() => setEditing(null)}
          className="farmstand-controls"
        >
          {row ? (
            <CatalogDetails
              row={row}
              section={section}
              service={service}
              refs={refs.data}
              refresh={refresh}
            />
          ) : (
            <CatalogCommands
              section={section}
              service={service}
              refs={refs.data}
              registered={result.data?.registeredFeatures ?? []}
              account={account}
              refresh={refresh}
              preferredPlan={plan}
              preferredVersion={version}
            />
          )}
        </Dialog>
      )}
    </SettingsPanel>
  );
}

function CatalogDetails({
  row,
  section,
  service,
  refs,
  refresh,
}: {
  row: CatalogRecord;
  section: CatalogSection;
  service: ManagementService;
  refs: CatalogReferences;
  refresh: () => void;
}) {
  const cells = catalogCells(row, section, refs);
  const actions: Array<{
    label: string;
    confirm: string;
    run: () => Promise<unknown>;
  }> = [];
  if (section === 'PLANS' && row.status === 'ACTIVE')
    actions.push({
      label: 'Archive plan',
      confirm: 'Archive this plan? Its subscription history remains available.',
      run: () =>
        service.editPlan({
          id: row.id,
          displayName: row.displayName!,
          status: 'ARCHIVED',
        }),
    });
  if (section === 'VERSIONS' && row.status === 'DRAFT')
    actions.push({
      label: 'Publish version',
      confirm:
        'Publish this version and lock its included features and allowances?',
      run: () => service.publishVersion(row.id),
    });
  if (section === 'VERSIONS' && row.status === 'PUBLISHED') {
    if (!refs.plans.some((plan) => plan.defaultPublishedVersionId === row.id))
      actions.push({
        label: 'Use as default',
        confirm:
          'Use this version by default? Current subscriptions keep their assigned version.',
        run: () =>
          service.defaultVersion({ planId: row.planId!, versionId: row.id }),
      });
    actions.push({
      label: 'Retire version',
      confirm:
        'Retire this version? Its subscription history remains available.',
      run: () => service.retireVersion(row.id),
    });
  }
  if (section === 'OVERRIDES' && !row.revokedAt)
    actions.push({
      label: 'Revoke exception',
      confirm: 'Revoke this feature exception for the business?',
      run: () => service.revokeOverride(row.id),
    });
  const feature = refs.features.find((entry) => entry.id === row.featureId);
  const metric = refs.metrics.find((entry) => entry.id === row.metricId);
  const details = [
    ['Record ID', row.id],
    ['Internal code', row.code],
    ['Feature key', row.featureCode ?? feature?.featureCode],
    ['What it controls', row.semantics],
    [
      'Measurement',
      row.metricCode ?? (metric && metricLabel(metric)) ?? row.metricId,
    ],
    ['Counting source', row.sourceType],
    ['Policy reference', row.policyVersion],
    ['Policy version', row.version],
    ['Renewal policy', row.windowPolicy],
    ['Feature record ID', row.featureId],
    ['Plan version ID', row.planVersionId],
    ['Default version ID', row.defaultPublishedVersionId],
    ['Price record ID', row.offerId],
    ['Published', row.publishedAt && date(row.publishedAt)],
    ['Retired', row.retiredAt && date(row.retiredAt)],
    ['Reason', row.reasonCode],
    ['Source', row.source],
    ['Revoked', row.revokedAt && date(row.revokedAt)],
  ];
  return (
    <>
      <ul>
        {cells.map((value, index) => (
          <li key={columnLabels[section][index]}>
            <strong>{columnLabels[section][index]}</strong> {value}
          </li>
        ))}
      </ul>
      {feature && (
        <p>Applies to {supportedBusinesses(feature).toLowerCase()}.</p>
      )}
      {row.emailLowThreshold != null && (
        <p>Low-credit warning at {row.emailLowThreshold} credits.</p>
      )}
      {section === 'PLANS' && (
        <p>
          <RouteLink
            variant="text"
            to={`/platform/billing/versions?plan=${row.id}`}
          >
            Manage drafts and published versions
          </RouteLink>
        </p>
      )}
      {section === 'VERSIONS' && (
        <p>
          <RouteLink
            variant="text"
            to={`/platform/billing/rules?version=${row.id}`}
          >
            {row.status === 'DRAFT'
              ? 'Set included features and allowances'
              : 'View included features and allowances'}
          </RouteLink>
        </p>
      )}
      {section === 'VERSIONS' && row.status === 'PUBLISHED' && (
        <p>
          <RouteLink
            variant="text"
            to={`/platform/billing/offers?version=${row.id}`}
          >
            Manage prices and billing periods
          </RouteLink>
        </p>
      )}
      {section === 'PLANS' && (
        <CommandForm
          title="Rename plan"
          submitLabel="Save plan name"
          embedded
          hideTitle
          run={(form) =>
            service.editPlan({
              id: row.id,
              displayName: text(form, 'name'),
              status: row.status!,
            })
          }
          onDone={refresh}
        >
          <TextField
            name="name"
            label="Plan name"
            value={row.displayName ?? ''}
            maxLength={200}
          />
        </CommandForm>
      )}
      {section === 'RULES' &&
        refs.versions.some(
          (version) =>
            version.id === row.planVersionId && version.status === 'DRAFT',
        ) && (
          <CommandForm
            title="Change included benefit"
            submitLabel="Save benefit"
            embedded
            hideTitle
            run={(form) =>
              service.rule({
                planVersionId: row.planVersionId!,
                ...ruleValues(form, refs.features),
              })
            }
            onDone={refresh}
          >
            <RuleFields
              features={refs.features}
              metrics={refs.metrics}
              rule={row}
            />
          </CommandForm>
        )}
      {actions.map((action) => (
        <CommandForm
          key={action.label}
          title={action.label}
          submitLabel={action.label}
          embedded
          hideTitle
          run={action.run}
          confirm={action.confirm}
          onDone={refresh}
        >
          {null}
        </CommandForm>
      ))}
      <Dropdown label="Advanced settings">
        <ul>
          {details
            .filter(([, value]) => value != null)
            .map(([label, value]) => (
              <li key={label}>
                <strong>{label}</strong> {value}
              </li>
            ))}
        </ul>
        {row.stateAccess && typeof row.stateAccess === 'object' ? (
          <ul>
            {Object.entries(row.stateAccess).map(([state, allowed]) => (
              <li key={state}>
                {stateLabel(state)} · {allowed ? 'Allowed' : 'Denied'}
              </li>
            ))}
          </ul>
        ) : null}
      </Dropdown>
    </>
  );
}

function CatalogCommands({
  section,
  service,
  refs,
  registered,
  account,
  refresh,
  preferredPlan,
  preferredVersion,
}: {
  section: CatalogSection;
  service: ManagementService;
  refs: CatalogReferences;
  registered: Awaited<
    ReturnType<ManagementService['catalog']>
  >['registeredFeatures'];
  account: string | null;
  refresh: () => void;
  preferredPlan: string;
  preferredVersion: string;
}) {
  const priceId = useId();
  const [counted, setCounted] = useState(
    refs.metrics.some((metric) => metric.metricCode === emailMetricCode)
      ? 'custom'
      : 'email',
  );
  const draft = refs.versions.filter((v) => v.status === 'DRAFT'),
    published = refs.versions.filter((v) => v.status === 'PUBLISHED');
  if (section === 'PLANS')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Create plan"
        submitLabel="Create plan"
        run={(f, key) =>
          service.createPlan({
            code: text(f, 'code') || `plan-${key}`,
            displayName: text(f, 'name'),
            description: text(f, 'description'),
          })
        }
        onDone={refresh}
      >
        <TextField name="name" label="Plan name" maxLength={200} />
        <TextField name="description" label="Description" required={false} />
        <Dropdown label="Advanced settings">
          <TextField
            name="code"
            label="Internal plan code"
            maxLength={120}
            required={false}
            info="Leave blank to generate a unique plan code."
          />
        </Dropdown>
      </CommandForm>
    );
  if (section === 'VERSIONS')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Create draft"
        submitLabel="Create draft"
        run={(f) => {
          const planId = text(f, 'plan');
          const latest = refs.versions.reduce(
            (max, version) =>
              version.planId === planId
                ? Math.max(max, version.versionNumber ?? 0)
                : max,
            0,
          );
          return service.createVersion({
            planId,
            versionNumber: text(f, 'version')
              ? integer(f.get('version'))
              : latest + 1,
            policyVersion: text(f, 'policyVersion') || 'plan-benefits:v1',
          });
        }}
        onDone={refresh}
      >
        <Choice name="plan" label="Plan" defaultValue={preferredPlan}>
          <option value="">Select a plan</option>
          {selectRecords(refs.plans, (p) => p.displayName ?? p.code ?? p.id)}
        </Choice>
        <p>
          After creating the draft, open Features and allowances to set its
          included benefits.
        </p>
        <Dropdown label="Advanced settings">
          <TextField
            name="version"
            label="Version number"
            type="number"
            required={false}
            info="Leave blank to use the next version number for this plan."
          />
          <TextField
            name="policyVersion"
            label="Version policy reference"
            maxLength={80}
            required={false}
          />
        </Dropdown>
      </CommandForm>
    );
  if (section === 'RULES')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Set plan feature"
        submitLabel="Save benefit"
        run={(f) =>
          service.rule({
            planVersionId: text(f, 'planVersion'),
            ...ruleValues(f, refs.features),
          })
        }
        onDone={refresh}
      >
        <Choice
          name="planVersion"
          label="Draft plan version"
          defaultValue={
            draft.some((row) => row.id === preferredVersion)
              ? preferredVersion
              : draft.length === 1
                ? draft[0]?.id
                : ''
          }
        >
          <option value="">Select a draft version</option>
          {selectRecords(draft, (version) => versionLabel(refs, version))}
        </Choice>
        <RuleFields features={refs.features} metrics={refs.metrics} />
        {!draft.length && (
          <p>
            Create a draft under Subscription plans to configure its benefits.
          </p>
        )}
      </CommandForm>
    );
  if (section === 'OFFERS')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Add plan price"
        submitLabel="Add price"
        run={(f, key) =>
          service.createOffer({
            code: text(f, 'code') || `price-${key}`,
            planVersionId: text(f, 'planVersion'),
            currency: text(f, 'currency').toUpperCase(),
            amount: priceInMinorUnits(
              text(f, 'amount'),
              text(f, 'currency').toUpperCase(),
            ),
            cadenceKind: 'RECURRING',
            cadenceInterval: text(f, 'interval'),
            cadenceCount: integer(f.get('count')),
            billingModel: text(f, 'billingModel'),
            trialPolicy: null,
            providerUsagePolicy: null,
          })
        }
        onDone={refresh}
      >
        <Choice
          name="planVersion"
          label="Published plan version"
          defaultValue={
            published.some((row) => row.id === preferredVersion)
              ? preferredVersion
              : ''
          }
        >
          <option value="">Select a published version</option>
          {selectRecords(published, (version) => versionLabel(refs, version))}
        </Choice>
        <TextField
          name="currency"
          label="Currency"
          maxLength={3}
          value="USD"
          info="Enter the three-letter currency code."
        />
        <Field
          id={priceId}
          label="Price"
          info="Enter the amount in the selected currency, such as 12.50."
        >
          <Input id={priceId} name="amount" inputMode="decimal" required />
        </Field>
        <Choice name="interval" label="Billing period">
          <option value="month">Month</option>
          <option value="year">Year</option>
        </Choice>
        <TextField
          name="count"
          label="Number of periods between bills"
          type="number"
          value={1}
        />
        <Choice name="billingModel" label="Pricing type">
          <option value="FLAT">Fixed price</option>
          <option value="METERED">Usage-based</option>
        </Choice>
        <p>
          Each new price has its own billing terms. Existing subscriptions keep
          their assigned price.
        </p>
        <Dropdown label="Advanced settings">
          <TextField
            name="code"
            label="Internal price code"
            maxLength={120}
            required={false}
          />
        </Dropdown>
      </CommandForm>
    );
  if (section === 'FEATURES')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Add supported feature"
        submitLabel="Add feature"
        run={(f) => service.registerFeature(text(f, 'code'))}
        onDone={refresh}
      >
        <Choice name="code" label="Supported feature">
          <option value="">Select a feature</option>
          {registered.map((f) => (
            <option key={f.featureCode} value={f.featureCode}>
              {f.featureCode === emailFeatureCode
                ? 'Included email credits'
                : readableKey(f.featureCode)}
              {' · '}
              {f.subjects.join(', ')}
            </option>
          ))}
        </Choice>
        <p>
          Adding a feature makes it available when configuring the benefits of a
          draft plan.
        </p>
      </CommandForm>
    );
  if (section === 'METRICS')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Add usage measure"
        submitLabel="Add usage measure"
        run={(f) =>
          service.createMetric(
            counted === 'email'
              ? {
                  metricCode: emailMetricCode,
                  aggregationKind: 'SUM',
                  unit: 'email',
                  sourceType: emailMetricSource,
                  policyVersion: emailRulePolicy,
                }
              : {
                  metricCode: text(f, 'code'),
                  aggregationKind: text(f, 'aggregation'),
                  unit: text(f, 'unit'),
                  sourceType: text(f, 'source'),
                  policyVersion: text(f, 'policyVersion'),
                },
          )
        }
        onDone={refresh}
      >
        <Choice
          name="counted"
          label="What is counted"
          value={counted}
          onChange={setCounted}
        >
          <option
            value="email"
            disabled={refs.metrics.some(
              (metric) => metric.metricCode === emailMetricCode,
            )}
          >
            Email recipients
          </option>
          <option value="custom">Custom usage measure</option>
        </Choice>
        {counted === 'email' ? (
          <p>Counts one credit per recipient for credit-consuming emails.</p>
        ) : (
          <>
            <TextField name="unit" label="Unit" maxLength={80} />
            <TextField
              name="code"
              label="Internal measure code"
              maxLength={120}
            />
            <TextField
              name="aggregation"
              label="Counting method code"
              maxLength={30}
            />
            <TextField
              name="source"
              label="Registered usage source"
              maxLength={80}
            />
            <TextField
              name="policyVersion"
              label="Counting policy reference"
              maxLength={80}
            />
          </>
        )}
      </CommandForm>
    );
  if (section === 'ACCESS_POLICIES')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Create subscription access policy"
        run={(f) =>
          service.accessPolicy({
            code: text(f, 'code'),
            version: text(f, 'version'),
            stateAccess: Object.fromEntries(
              [
                'PENDING',
                'TRIALING',
                'ACTIVE',
                'PAST_DUE',
                'PAUSED',
                'CANCELED',
                'ENDED',
                'RECONCILIATION_REQUIRED',
              ].map((s) => [s, f.get(s) === 'on']),
            ),
          })
        }
        onDone={refresh}
      >
        <TextField name="code" label="Access policy code" maxLength={120} />
        <TextField
          name="version"
          label="Access policy version"
          maxLength={80}
        />
        <p>Allow plan benefits for the selected subscription statuses.</p>
        {[
          'PENDING',
          'TRIALING',
          'ACTIVE',
          'PAST_DUE',
          'PAUSED',
          'CANCELED',
          'ENDED',
          'RECONCILIATION_REQUIRED',
        ].map((s) => (
          <CheckboxOption key={s} name={s}>
            {stateLabel(s)}
          </CheckboxOption>
        ))}
      </CommandForm>
    );
  if (section === 'CHANGE_POLICIES')
    return (
      <CommandForm
        embedded
        hideTitle
        title="Create subscription change policy"
        run={(f) =>
          service.changePolicy({
            code: text(f, 'code'),
            version: text(f, 'version'),
            timing: text(f, 'timing'),
            proration: text(f, 'proration'),
          })
        }
        onDone={refresh}
      >
        <TextField name="code" label="Change policy code" maxLength={120} />
        <TextField
          name="version"
          label="Change policy version"
          maxLength={80}
        />
        <Choice name="timing" label="Effective timing">
          <option value="IMMEDIATE">Immediate</option>
          <option value="AT_PERIOD_END">At period end</option>
        </Choice>
        <Choice name="proration" label="Partial-period charges">
          <option value="none">No adjustment</option>
          <option value="create_prorations">Adjust the next invoice</option>
          <option value="always_invoice">Invoice immediately</option>
        </Choice>
      </CommandForm>
    );
  if (section === 'OVERRIDES' && account)
    return (
      <CommandForm
        embedded
        hideTitle
        title="Add business exception"
        submitLabel="Save exception"
        validate={(f) => {
          if (!/^[A-Z0-9_]{1,80}$/.test(text(f, 'reason')))
            throw new AppError('validation');
          const starts = Date.parse(text(f, 'starts')),
            ends = text(f, 'ends');
          if (
            !Number.isFinite(starts) ||
            (ends &&
              (!Number.isFinite(Date.parse(ends)) ||
                Date.parse(ends) <= starts))
          )
            throw new AppError('validation');
        }}
        confirm="Apply this feature exception to the selected business for the dates shown?"
        run={(f) =>
          service.grantOverride({
            billingAccountId: account,
            ...ruleValues(f, refs.features),
            startsAt: new Date(text(f, 'starts')).toISOString(),
            endsAt: text(f, 'ends')
              ? new Date(text(f, 'ends')).toISOString()
              : null,
            reasonCode: text(f, 'reason'),
            source: text(f, 'source'),
          })
        }
        onDone={refresh}
      >
        <p>This exception applies only to the selected business.</p>
        <RuleFields features={refs.features} metrics={refs.metrics} />
        <TextField name="starts" label="Starts at" type="datetime-local" />
        <TextField
          name="ends"
          label="Ends at"
          type="datetime-local"
          required={false}
        />
        <TextField name="reason" label="Reason code" maxLength={80} />
        <p>Use capital letters, numbers and underscores for the reason code.</p>
        <TextField
          name="source"
          label="Exception source"
          maxLength={80}
          value="platform-admin"
        />
      </CommandForm>
    );
  return section === 'OVERRIDES' ? (
    <p>Choose a tenant from the directory to grant a scoped override.</p>
  ) : (
    <p>
      Provider mappings are displayed without provider Product, Price or
      Customer identifiers. External verification is reserved for the final
      Stripe phase.
    </p>
  );
}
