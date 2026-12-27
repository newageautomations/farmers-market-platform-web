import { VendorManagedMarkets } from './VendorManagedMarkets';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { mayCommand } from '@market/admin-core';
import { Badge, EmptyState, Field, UtilityIcon } from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandLink,
  FarmstandPanel,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import '@market/ui/farmstand.css';
import { WorkspaceFrame } from '../WorkspaceFrame';
import { go, ReadState, useRead } from './common';
import { UpcomingMarketDates } from './UpcomingMarketDates';
import type { VendorService } from './service';
import { IdentityIcon } from '@market/ui/workspace';
import { useProfileImages } from '../profile-images';
import { vendorStatusTone } from './status-presentation';
import {
  attendanceLabel,
  marketDate,
  marketTime,
  readMarketsOverview,
  type MarketOverviewRow,
} from './markets-data';
import '@market/ui/workspace.css';
import { MarketApplications } from './MarketApplications';
import { MarketsPagination } from './MarketsPagination';
import { MarketsSummary } from './MarketsSummary';
import { usePhoneRecords, usePhoneSheet } from '../market/mobile';

type View = 'overview' | 'upcoming-dates';
const hashView = (): View =>
  window.location.hash === '#upcoming-dates' ? 'upcoming-dates' : 'overview';

/**
 * Applications used to be a tab here. Links saved from then
 * (`/vendor/markets#applications`) continue to the standalone page, keeping
 * any query such as `?linkRequest=`.
 */
function leaveForApplications() {
  if (window.location.hash !== '#applications') return false;
  window.history.replaceState(
    null,
    '',
    '/vendor/applications' + window.location.search,
  );
  // Deferred: on first render the router's own listener is attached after
  // this component's effect runs.
  window.setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate')));
  return true;
}

export function MarketsWorkspace({ service }: { service: VendorService }) {
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState<View>(hashView);
  useEffect(() => {
    const sync = () => {
      if (!leaveForApplications()) setView(hashView());
    };
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);
  function changeView(next: View) {
    if (next === view) return;
    window.history.pushState(null, '', '/vendor/markets#' + next);
    setView(next);
  }
  return (
    <WorkspaceFrame
      icon="store"
      className="vendor-markets farmstand-controls"
      title="Markets"
      description="Your markets and upcoming dates, all in one place."
      actions={
        mayCommand(service.context, 'ManageOwnMarketParticipation') && (
          <VendorManagedMarkets
            service={service}
            refresh={() => setRevision((r) => r + 1)}
          />
        )
      }
      value={view}
      onChange={changeView}
      tabs={[
        {
          value: 'overview',
          label: 'Overview',
          href: '/vendor/markets#overview',
          icon: 'store',
        },
        {
          value: 'upcoming-dates',
          label: 'Upcoming Dates',
          href: '/vendor/markets#upcoming-dates',
          icon: 'calendar-days',
        },
      ]}
    >
      <div className="markets-view" key={`${view}:${revision}`}>
        {view === 'overview' && (
          <MarketsOverview
            service={service}
            onDates={() => changeView('upcoming-dates')}
          />
        )}
        {view === 'upcoming-dates' && <UpcomingMarketDates service={service} />}
      </div>
    </WorkspaceFrame>
  );
}

/**
 * The standalone Applications page (`/vendor/applications`): the Markets
 * heading presentation without the Markets menu or its date-creation actions.
 */
export function ApplicationsWorkspace({
  service,
  relationshipTools,
}: {
  service: VendorService;
  relationshipTools: ReactNode;
}) {
  return (
    <WorkspaceFrame
      icon="receipt-text"
      className="vendor-markets vendor-applications farmstand-controls"
      title="Applications"
      description="Find markets to apply to and keep track of your applications."
      value="applications"
      onChange={() => undefined}
      tabs={[]}
    >
      <div className="markets-view">
        {service.applications &&
        mayCommand(service.context, 'ManageOwnMarketParticipation') ? (
          <MarketApplications service={service} />
        ) : (
          <EmptyState title="Applications unavailable">
            <p>Your account does not have access to applications here.</p>
          </EmptyState>
        )}
        {relationshipTools}
      </div>
    </WorkspaceFrame>
  );
}

function MarketAction({
  row,
  service,
  configure = false,
}: {
  row: MarketOverviewRow;
  service: VendorService;
  configure?: boolean;
}) {
  const request =
    !configure &&
    !!row.next &&
    row.membership.status === 'approved' &&
    row.participation?.status !== 'confirmed' &&
    mayCommand(service.context, 'ManageOwnMarketParticipation');
  // Requesting attendance opens that date's page; configuring opens the market page.
  const href =
    `/vendor/markets/${encodeURIComponent(row.membership.id)}` +
    (request ? '/dates/' + encodeURIComponent(row.next!.id) : '');
  return (
    <FarmstandLink
      href={href}
      variant="primary"
      onClick={(event) => {
        if (
          event.button === 0 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !event.altKey
        ) {
          event.preventDefault();
          go(href);
        }
      }}
    >
      {request ? 'Request attendance' : 'Configure'}
      <FarmstandIcon name="chevron-right" />
    </FarmstandLink>
  );
}

function AttendanceStatus({ row }: { row: MarketOverviewRow }) {
  return (
    <Badge
      tone={
        row.participation?.status === 'confirmed'
          ? 'success'
          : row.participation?.status === 'planned'
            ? 'warning'
            : 'neutral'
      }
    >
      {attendanceLabel(row)}
    </Badge>
  );
}

function MarketsOverview({
  service,
  onDates,
}: {
  service: VendorService;
  onDates: () => void;
}) {
  const records = usePhoneRecords();
  // Phones open with the list itself; the counts stay on wider screens.
  const phone = usePhoneSheet();
  const read = useCallback(() => readMarketsOverview(service), [service]);
  const query = useRead(`markets-overview:${service.vendorId}`, read);
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('all'),
    [sort, setSort] = useState('date');
  const id = useId();
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [search, status, sort]);
  const rows = query.data?.rows ?? [];
  const active = rows.filter((r) => r.membership.status === 'approved');
  const upcoming = active
    .flatMap((r) => r.upcoming)
    .filter(
      (o) => Date.parse(o.startsAt) < (query.data?.now ?? 0) + 30 * 86400000,
    );
  const next = active
    .filter((r) => r.next)
    .sort(
      (a, b) => Date.parse(a.next!.startsAt) - Date.parse(b.next!.startsAt),
    )[0];
  const visible = rows
    .filter(
      (r) =>
        (status === 'all' || r.membership.status === status) &&
        `${r.membership.market.name} ${r.next?.venue ?? ''}`
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.membership.market.name.localeCompare(b.membership.market.name)
        : (a.next ? Date.parse(a.next.startsAt) : Infinity) -
            (b.next ? Date.parse(b.next.startsAt) : Infinity) ||
          a.membership.market.name.localeCompare(b.membership.market.name),
    );
  const shown = visible.slice(page * 20, (page + 1) * 20);
  const profileImages = useProfileImages(service.profileImage, {
    markets: [
      ...shown.map((r) => r.membership.marketId),
      next?.membership.marketId,
    ],
  });
  return (
    <>
      <ReadState skeleton="stats" {...query} retry={query.refresh} />
      {query.data && (
        <>
          {!phone && (
            <MarketsSummary
              items={[
                {
                  label: 'Active markets',
                  value: active.length,
                  hint: 'Approved market memberships',
                  icon: 'store' as const,
                },
                {
                  label: 'Pending memberships',
                  value: rows.filter((r) => r.membership.status === 'pending')
                    .length,
                  hint: 'Awaiting market approval',
                  icon: 'receipt-text' as const,
                },
                {
                  label: 'Upcoming market dates',
                  value: upcoming.length,
                  hint: 'Across active markets in the next 30 days',
                  icon: 'calendar-days' as const,
                },
              ]}
            />
          )}
          <div className="markets-columns">
            <FarmstandPanel
              as="section"
              className="markets-list"
              aria-label="Your markets"
            >
              <h2>Your markets</h2>
              <div className="markets-filters">
                <Field
                  id={id + '-search'}
                  label={<span className="sr-only">Search markets</span>}
                >
                  <FarmstandSearch
                    id={id + '-search'}
                    placeholder="Search markets..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </Field>
                <Field
                  id={id + '-status'}
                  label={<span className="sr-only">Membership status</span>}
                >
                  <FarmstandSelect
                    id={id + '-status'}
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                    <option value="suspended">Suspended</option>
                    <option value="withdrawn">Withdrawn</option>
                  </FarmstandSelect>
                </Field>
                <Field
                  id={id + '-sort'}
                  label={<span className="sr-only">Sort markets</span>}
                >
                  <FarmstandSelect
                    id={id + '-sort'}
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="date">Sort: Next date</option>
                    <option value="name">Sort: Name</option>
                  </FarmstandSelect>
                </Field>
              </div>
              {visible.length ? (
                <FarmstandTable
                  label="Your markets"
                  recordDetails={records({ status: 2 })}
                  wide
                  headings={[
                    'Market',
                    'Next market date',
                    'Membership',
                    'Actions',
                  ]}
                >
                  {shown.map((row) => (
                    <tr key={row.membership.id}>
                      <th scope="row">
                        <div className="markets-identity">
                          <IdentityIcon
                            icon="store"
                            image={profileImages.market(
                              row.membership.marketId,
                            )}
                          />
                          <div>{row.membership.market.name}</div>
                        </div>
                      </th>
                      <td>
                        {row.next ? (
                          <div className="markets-date">
                            <span>
                              <FarmstandIcon name="calendar-days" />
                              {marketDate(row.next)}
                            </span>
                            <small>{marketTime(row.next)}</small>
                          </div>
                        ) : (
                          <span className="markets-muted">
                            No date in the next 90 days
                          </span>
                        )}
                      </td>
                      <td>
                        <Badge
                          tone={vendorStatusTone(
                            'membership',
                            row.membership.status,
                          )}
                        >
                          {row.membership.market.ownerVendorId
                            ? 'Vendor managed'
                            : row.membership.status.charAt(0).toUpperCase() +
                              row.membership.status.slice(1)}
                        </Badge>
                      </td>
                      <td>
                        <div className="markets-row-actions">
                          <MarketAction row={row} service={service} configure />
                          {!row.membership.market.ownerVendorId &&
                            (row.website ? (
                              <FarmstandLink
                                href={row.website}
                                variant="secondary"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Website
                                <UtilityIcon name="external" />
                                <span className="sr-only">
                                  {' '}
                                  (opens in a new tab)
                                </span>
                              </FarmstandLink>
                            ) : (
                              <FarmstandButton
                                variant="secondary"
                                disabled
                                title="Market website unavailable"
                              >
                                Website
                                <UtilityIcon name="external" />
                              </FarmstandButton>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </FarmstandTable>
              ) : (
                <EmptyState
                  title={
                    rows.length
                      ? 'No matching markets'
                      : 'No market memberships yet'
                  }
                >
                  <p>
                    {rows.length
                      ? 'Try another search or membership status.'
                      : 'Your market memberships will appear here once a relationship is created.'}
                  </p>
                </EmptyState>
              )}
              <MarketsPagination
                summary={`${visible.length} markets`}
                hasPrevious={page > 0}
                hasNext={(page + 1) * 20 < visible.length}
                onPrevious={() => setPage((p) => p - 1)}
                onNext={() => setPage((p) => p + 1)}
              />
              <p className="markets-list-note">
                Next dates show scheduled markets in the next 90 days.
              </p>
            </FarmstandPanel>
            <FarmstandPanel
              as="section"
              className="markets-next"
              aria-label="Next upcoming market"
            >
              <h2>
                <FarmstandIcon name="calendar-days" />
                Next upcoming market
              </h2>
              {next ? (
                <>
                  <IdentityIcon
                    className="markets-next-art"
                    icon="store"
                    image={profileImages.market(next.membership.marketId)}
                  />
                  <div className="markets-next-content">
                    <h3>{next.membership.market.name}</h3>
                    {next.next!.venue && (
                      <p className="markets-venue">
                        <FarmstandIcon name="map-pin" />
                        {next.next!.venue}
                      </p>
                    )}
                    <div className="markets-next-date">
                      <FarmstandIcon name="calendar-days" />
                      <div>
                        <strong>{marketDate(next.next!, true)}</strong>
                        <small>{marketTime(next.next!)}</small>
                      </div>
                    </div>
                    <div className="markets-next-attendance">
                      <span>Attendance</span>
                      <AttendanceStatus row={next} />
                    </div>
                    <MarketAction row={next} service={service} />
                    <FarmstandLink
                      href="/vendor/markets#upcoming-dates"
                      variant="secondary"
                      onClick={(event) => {
                        if (
                          event.button === 0 &&
                          !event.ctrlKey &&
                          !event.metaKey &&
                          !event.shiftKey &&
                          !event.altKey
                        ) {
                          event.preventDefault();
                          onDates();
                        }
                      }}
                    >
                      <FarmstandIcon name="calendar-days" />
                      View dates
                    </FarmstandLink>
                  </div>
                </>
              ) : (
                <EmptyState title="No upcoming market">
                  <p>
                    No scheduled dates for your active memberships in the next
                    90 days.
                  </p>
                </EmptyState>
              )}
            </FarmstandPanel>
          </div>
        </>
      )}
    </>
  );
}
