import { useCallback, useId, useState } from 'react';
import type {
  BusinessEmailDateRange,
  BusinessEmailOverview,
} from '@market/api';
import { EmptyState } from '@market/ui';
import { FarmstandPanel } from '@market/ui/farmstand';
import { FinanceDonut, financeScale } from '../finance/charts';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import {
  EmailActivityTable,
  EmailDateRange,
  presetEmailRange,
  type EmailActivityApi,
} from './EmailActivity';
import { EmailCreditUsage, type EmailCreditClient } from './EmailCredits';
import '../finance/finance.css';
import '../finance/finance-workspace.css';

export function EmailOverview({
  api,
  activityHref,
  navigate,
  credits,
}: {
  api: EmailActivityApi;
  activityHref: string;
  navigate: (href: string) => void;
  credits?: EmailCreditClient;
}) {
  const [range, setRange] = useState(() => presetEmailRange(30));
  const load = useCallback(() => api.overview(range), [api, range]);
  const query = useRead(`${range.from}:${range.through}`, load);
  const data = query.data;
  const overview = data?.summary;
  return (
    <>
      {credits && <EmailCreditUsage api={credits} />}
      <div className="email-toolbar">
        <EmailDateRange onChange={setRange} />
      </div>
      <ReadState
        {...query}
        retry={query.refresh}
        skeleton="cards"
        rows={4}
        label="Loading email overview"
      />
      {overview && data && (
        <>
          {overview.total ? (
            <div className="email-charts">
              <FarmstandPanel
                as="section"
                className="finance-panel email-chart"
              >
                <h2>Email volume</h2>
                <div className="finance-legend">
                  <span className="email-series-key email-transactional">
                    Transactional
                  </span>
                  <span className="email-series-key email-marketing">
                    Marketing
                  </span>
                  <span>
                    {overview.grouping === 'WEEK' ? 'Weekly' : 'Daily'}
                  </span>
                </div>
                <EmailVolume overview={overview} range={range} />
              </FarmstandPanel>
              <FarmstandPanel
                as="section"
                className="finance-panel email-chart"
              >
                <h2>Emails by category</h2>
                <FinanceDonut
                  items={[
                    {
                      id: 'transactional',
                      name: 'Transactional',
                      value: overview.transactional,
                      color: 'var(--brand-primary)',
                    },
                    {
                      id: 'marketing',
                      name: 'Marketing',
                      value: overview.marketing,
                      color: 'var(--brand-accent)',
                    },
                  ]}
                  currency="USD"
                  units
                  unitLabel="emails"
                  legend
                />
              </FarmstandPanel>
            </div>
          ) : null}
          <FarmstandPanel
            as="section"
            className="markets-list market-applications-list email-list"
          >
            <div className="email-panel-heading">
              <h2>Recent activity</h2>
              <RouteLink to={activityHref} variant="text">
                View all activity
              </RouteLink>
            </div>
            {data.recent.length ? (
              <EmailActivityTable
                items={data.recent}
                onSelect={(id) =>
                  navigate(`${activityHref}?email=${encodeURIComponent(id)}`)
                }
              />
            ) : (
              <EmptyState title="No emails in this date range" />
            )}
          </FarmstandPanel>
        </>
      )}
    </>
  );
}

const axisDate = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function EmailVolume({
  overview,
  range,
}: {
  overview: BusinessEmailOverview;
  range: BusinessEmailDateRange;
}) {
  const title = useId();
  const start = new Date(range.from);
  const weekly = overview.grouping === 'WEEK';
  if (weekly)
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const last = Date.parse(range.through);
  const actual = new Map(
    overview.volume.map((bucket) => [bucket.date, bucket]),
  );
  const buckets = [];
  for (
    const day = start;
    day.getTime() <= last;
    day.setUTCDate(day.getUTCDate() + (weekly ? 7 : 1))
  ) {
    const date = day.toISOString().slice(0, 10);
    buckets.push({ date, transactional: 0, marketing: 0, ...actual.get(date) });
  }
  const { max, ticks } = financeScale(
    buckets.map(({ transactional, marketing }) => transactional + marketing),
  );
  const width = 560;
  const left = 33;
  const baseline = 172;
  const slot = (width - left - 22) / buckets.length;
  const thickness = Math.min(26, slot * 0.7);
  const height = (value: number) => ((baseline - 13) * value) / max;
  const labelStep = Math.ceil(buckets.length / 5);
  return (
    <svg
      className="finance-main-graph email-volume-graph"
      viewBox={`0 0 ${width} 206`}
      role="group"
      aria-labelledby={title}
    >
      <title id={title}>
        {weekly ? 'Weekly email volume' : 'Daily email volume'}
      </title>
      {[...new Set(ticks)].map((tick) => {
        const y = baseline - height(tick);
        return (
          <g key={tick} className="finance-axis" aria-hidden="true">
            <line
              x1={left}
              x2={width - 8}
              y1={y}
              y2={y}
              className="finance-grid-line"
            />
            <text x={left - 8} y={y + 4} textAnchor="end">
              {tick}
            </text>
          </g>
        );
      })}
      {buckets.map(({ date, transactional, marketing }, index) => {
        const x = left + (index + 0.5) * slot;
        const day = axisDate.format(new Date(date));
        const description = `${weekly ? 'Week of ' : ''}${day}, ${transactional} transactional, ${marketing} marketing`;
        return (
          <g key={date}>
            <g
              role="img"
              tabIndex={0}
              aria-label={description}
              className="email-volume-column"
            >
              <title>{description}</title>
              <rect
                x={x - slot / 2}
                y="12"
                width={slot}
                height={baseline - 12}
                fill="transparent"
              />
              <rect
                x={x - thickness / 2}
                y={baseline - height(transactional)}
                width={thickness}
                height={height(transactional)}
                className="email-transactional"
              />
              <rect
                x={x - thickness / 2}
                y={baseline - height(transactional + marketing)}
                width={thickness}
                height={height(marketing)}
                className="email-marketing"
              />
            </g>
            {index % labelStep === 0 && (
              <text
                x={x}
                y="193"
                textAnchor="middle"
                className="finance-x-label"
                aria-hidden="true"
              >
                {day}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
