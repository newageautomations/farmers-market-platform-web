import type {
  BoothPricingCategory,
  FinancialTermsUpdateConfirmation,
} from '@market/api';
import { BoothSchedule } from './BoothSchedule';
import { Attendance } from './Attendance';
import { cardClassName } from '@market/ui/presentation';
import { useCallback, useEffect, useState } from 'react';
import type {
  MarketOperationsApi,
  MarketOperationsData,
  OperationsCommand,
  OperationsSection,
  NotificationsApi,
  VendorCategoryApi,
} from '@market/api';
import { safeError } from '@market/api';
import {
  Select,
  ErrorState,
  Spinner,
  Tabs,
  LoadingSkeleton,
  useLoadGate,
} from '@market/ui';
import { Applications } from './Applications';
import { Rentals } from './Rentals';
import { pricingChangeChecker } from './PricingUpdateConfirmation';
import type { CreateBoothType } from './BoothPricing';
import { Layouts, LayoutScreen } from './Layouts';
import { OccurrenceLayoutScreen } from './OccurrenceLayoutActions';
import {
  AssignmentOperations,
  AssignmentPricingApi,
  Assignments,
} from './Assignments';
import { AssignmentsWorkspace } from './AssignmentsWorkspace';
import { Billing } from './Billing';
import { Control } from './common';
import { date } from '../common';
import { RouteLink } from '../../vendor/common';
const sections: Record<string, OperationsSection> = {
  applications: 'APPLICATIONS',
  'application-submissions': 'APPLICATIONS',
  rentals: 'DIRECTORY',
  layouts: 'LAYOUTS',
  assignments: 'ASSIGNMENTS',
  'booth-billing': 'BILLING',
  day: 'DAY',
};
export function Phase14Routes({
  api,
  path,
  permissions,
  rentalMedia,
}: {
  api: MarketOperationsApi;
  path: string;
  permissions: readonly string[];
  notifications?: NotificationsApi;
  rentalMedia?: Pick<VendorCategoryApi, 'images' | 'upload'>;
}) {
  const [dayView, setDayView] = useState('Map and attendance');
  const segment = path.split('/')[2] ?? '',
    section = sections[segment] ?? 'APPLICATIONS';
  const [allBillingDates, setAllBillingDates] = useState(
    () =>
      section === 'BILLING' &&
      new URLSearchParams(window.location.search).get('occurrence') === 'all',
  );
  const [occurrenceId, setOccurrenceId] = useState(() => {
      if (section === 'BILLING') {
        const requested = Number(
          new URLSearchParams(window.location.search).get('occurrence'),
        );
        if (Number.isSafeInteger(requested) && requested > 0) return requested;
      }
      return ['ASSIGNMENTS', 'DAY', 'BILLING'].includes(section)
        ? Number(path.split('/')[3]) || 0
        : 0;
    }),
    [error, setError] = useState<ReturnType<typeof safeError> | null>(null),
    [pending, setPending] = useState(false);
  const load = useCallback(async () => {
    let primary = await api.read(
      section,
      occurrenceId || undefined,
      section === 'APPLICATIONS' ? { mode: 'CONTEXT' } : undefined,
    );
    if (
      !occurrenceId &&
      !allBillingDates &&
      ['ASSIGNMENTS', 'DAY', 'BILLING'].includes(section)
    ) {
      const scheduled = primary.occurrences
        .filter((o) => o.status === 'scheduled')
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const active =
        scheduled.find(
          (o) =>
            Date.parse(o.startsAt) <= Date.now() &&
            Date.parse(o.endsAt) >= Date.now(),
        ) ??
        scheduled.find((o) => Date.parse(o.startsAt) > Date.now()) ??
        scheduled[scheduled.length - 1];
      if (active) primary = await api.read(section, active.id);
    }
    if (
      section === 'ASSIGNMENTS' &&
      permissions.includes('ReadOwnMarketApplications')
    )
      primary.submissions = (await api.read('APPLICATIONS')).submissions;
    return primary;
  }, [api, section, occurrenceId, allBillingDates, permissions]);
  const viewKey = `${section}:${occurrenceId}:${allBillingDates}`;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    revision: number;
    data?: MarketOperationsData;
    error?: ReturnType<typeof safeError>;
  }>({ key: '', revision: -1 });
  const gated = useLoadGate();
  useEffect(() => {
    let current = true;
    gated(load())
      .then((data) => {
        if (current) setResult({ key: viewKey, revision, data });
      })
      .catch((e) => {
        if (current) setResult({ key: viewKey, revision, error: safeError(e) });
      });
    return () => {
      current = false;
    };
  }, [load, revision, viewKey, gated]);
  useEffect(() => {
    if (section !== 'BILLING' || pending) return;
    let current = true,
      running = false;
    const timer = setInterval(() => {
      if (running || document.visibilityState === 'hidden') return;
      running = true;
      void load()
        .then((data) => {
          if (current)
            setResult((previous) =>
              previous.key === viewKey && previous.revision === revision
                ? { ...previous, data, error: undefined }
                : previous,
            );
        })
        .catch(() => {
          /* Keep the last verified view; financial commands still revalidate authority and revision. */
        })
        .finally(() => {
          running = false;
        });
    }, 5000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [section, pending, load, revision, viewKey]);
  const read = {
    loading: result.key !== viewKey || result.revision !== revision,
    error: result.key === viewKey ? result.error : undefined,
    refresh: () => setRevision((v) => v + 1),
  };
  const data = result.key === viewKey ? result.data : undefined;
  async function run(command: OperationsCommand) {
    setPending(true);
    setError(null);
    try {
      const result = await api.command(command);
      if (
        ![
          'PREVIEW_INVOICE_REFUND',
          'PREVIEW_INVOICE_REMINDERS',
          'QUEUE_INVOICE_REMINDERS',
        ].includes(command.action)
      )
        read.refresh();
      return result;
    } catch (e) {
      setError(safeError(e));
      return undefined;
    } finally {
      setPending(false);
    }
  }
  if (read.loading && !data)
    return (
      <LoadingSkeleton variant="detail" label="Loading Market operations" />
    );
  if (read.error) return <ErrorState error={read.error} />;
  if (!data) return <p>Market operations connection is unavailable.</p>;
  const can = (name: string) => permissions.includes(name),
    active = allBillingDates
      ? 0
      : occurrenceId ||
        data.selectedOccurrenceId ||
        data.occurrences.find(
          (o) => o.status === 'scheduled' && new Date(o.endsAt) > new Date(),
        )?.id ||
        data.occurrences[0]?.id ||
        0;
  const checkPricing = pricingChangeChecker(api);
  const createBoothType: CreateBoothType | undefined = can(
    'ManageOwnMarketApplications',
  )
    ? Object.assign(
        async (
          details: Record<string, unknown>,
          financialTermsUpdate?: FinancialTermsUpdateConfirmation,
        ) => {
          const saved = (await api.command({
            action: 'SAVE_BOOTH_CATEGORY',
            data: {
              details,
              ...(financialTermsUpdate && { financialTermsUpdate }),
            },
          })) as BoothPricingCategory;
          read.refresh();
          return saved;
        },
        {
          checkPricing:
            data.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS'
              ? checkPricing
              : undefined,
        },
      )
    : undefined;
  const controls = (
    <fieldset className="ops-controls" disabled={pending || read.loading}>
      <legend className="sr-only">Market operation controls</legend>
      {active > 0 && section === 'DAY' && (
        <RouteLink to={`/market/documents?view=reports&occurrence=${active}`}>
          Review documentation for this Market date
        </RouteLink>
      )}
      {!path.endsWith('/edit-layout') && section === 'DAY' && (
        <Control
          label="Market occurrence"
          className={cardClassName({ className: 'occurrence-control' })}
        >
          {(id) => (
            <Select
              id={id}
              value={active}
              onChange={(e) => setOccurrenceId(Number(e.target.value))}
            >
              {data.occurrences.map((o) => (
                <option key={o.id} value={o.id}>
                  {date(o.startsAt)} · {o.venue}
                </option>
              ))}
            </Select>
          )}
        </Control>
      )}
      {section === 'APPLICATIONS' && (
        <Applications
          api={api}
          refreshArrangement={read.refresh}
          data={data}
          run={run}
          canManage={can('ManageOwnMarketApplications')}
          canConfirmDates={can('ManageOwnMarketAssignments')}
          canBilling={can('ManageOwnMarketBilling')}
          canReadInvoices={can('ReadOwnMarketBilling')}
          canRequestDocuments={can('ManageOwnMarketMemberships')}
          view={
            segment === 'application-submissions' ? 'submissions' : 'templates'
          }
          path={path}
        />
      )}
      {section === 'DIRECTORY' && segment === 'rentals' && (
        <Rentals
          data={data}
          media={rentalMedia}
          api={can('ReadOwnMarketAssignments') ? api : undefined}
          checkPricing={checkPricing}
          run={async (command) => {
            const saved = await api.command(command);
            read.refresh();
            return saved;
          }}
          canManage={can('ManageOwnMarketApplications')}
          view={path.endsWith('/new') ? 'add' : 'list'}
          tab={path.endsWith('/booth-pricing') ? 'booth-pricing' : 'rentals'}
        />
      )}
      {section === 'LAYOUTS' &&
        (path.endsWith('/edit') ? (
          <LayoutScreen
            layoutId={Number(path.split('/')[3])}
            createBoothType={createBoothType}
            data={data}
            run={run}
            canManage={can('ManageOwnMarketLayouts')}
            media={rentalMedia}
          />
        ) : (
          <Layouts
            data={data}
            run={run}
            canManage={can('ManageOwnMarketLayouts')}
          />
        ))}
      {section === 'BILLING' && (
        <Billing
          key={active}
          data={data}
          run={run}
          collectionApi={api}
          refresh={read.refresh}
          canManage={can('ManageOwnMarketBilling')}
          error={error}
          occurrence={{
            value: active,
            options: [
              { id: 0, label: 'All market dates' },
              ...data.occurrences.map((o) => ({
                id: o.id,
                label: `${date(o.startsAt)} · ${o.venue}`,
              })),
            ],
            onChange: (id) => {
              const url = new URL(window.location.href);
              url.searchParams.set('occurrence', id === 0 ? 'all' : String(id));
              window.history.replaceState(null, '', url);
              setAllBillingDates(id === 0);
              setOccurrenceId(id);
            },
          }}
        />
      )}
      {section === 'DAY' &&
        active > 0 &&
        api.attendance &&
        !path.endsWith('/edit-layout') && (
          <Attendance
            key={active}
            api={api.attendance}
            occurrenceId={active}
            vendorFlags={
              can('ReadOwnMarketApplications') ? api.vendorFlags : undefined
            }
            canManageFlags={can('ManageOwnMarketApplications')}
          />
        )}
      {['DAY', 'ASSIGNMENTS'].includes(section) &&
        (path.endsWith('/edit-layout') ? (
          <OccurrenceLayoutScreen
            createBoothType={createBoothType}
            data={data}
            occurrenceId={active}
            run={run}
            media={rentalMedia}
            canEdit={
              can('ManageOwnMarketAssignments') && can('ManageOwnMarketLayouts')
            }
          />
        ) : section === 'ASSIGNMENTS' ? (
          <AssignmentsWorkspace
            data={data}
            run={run}
            occurrenceId={active}
            onOccurrenceChange={setOccurrenceId}
            canAssign={can('ManageOwnMarketAssignments')}
            canEditLayout={can('ManageOwnMarketLayouts')}
            canBill={can('ManageOwnMarketBilling')}
            commandError={error}
          />
        ) : (
          <Assignments
            data={data}
            run={run}
            occurrenceId={active}
            day
            canAssign={can('ManageOwnMarketAssignments')}
            canEditLayout={can('ManageOwnMarketLayouts')}
            canDay={false}
            canBill={can('ManageOwnMarketBilling')}
            commandError={error}
          />
        ))}
    </fieldset>
  );
  const scopedControls = (
    <AssignmentPricingApi.Provider value={api}>
      <AssignmentOperations.Provider value={{ error, refresh: read.refresh }}>
        {controls}
      </AssignmentOperations.Provider>
    </AssignmentPricingApi.Provider>
  );
  // Full-screen layout editors show their own saving state; in-flow status
  // above them would push the fixed-height workspace down.
  const editorRoute =
    (section === 'LAYOUTS' && path.endsWith('/edit')) ||
    path.endsWith('/edit-layout');
  return (
    <div className="ops-workspace" aria-busy={pending || read.loading}>
      {/* Booth invoices report command results inside the invoice modal. */}
      {error &&
        section !== 'BILLING' &&
        (editorRoute ? (
          <div className="ops-floating-error">
            <ErrorState error={error} />
          </div>
        ) : (
          <ErrorState error={error} />
        ))}
      {pending && !editorRoute && section !== 'BILLING' && (
        <Spinner label="Saving changes" />
      )}
      {section === 'DAY' &&
      !path.endsWith('/edit-layout') &&
      can('ReadOwnMarketAssignments') ? (
        <Tabs
          items={[
            { label: 'Map and attendance', content: scopedControls },
            {
              label: 'Schedule',
              content:
                dayView === 'Schedule' ? (
                  <BoothSchedule
                    api={api}
                    canManage={can('ManageOwnMarketAssignments')}
                    canBill={can('ManageOwnMarketBilling')}
                  />
                ) : null,
            },
          ]}
          onChange={setDayView}
        />
      ) : (
        scopedControls
      )}
    </div>
  );
}
