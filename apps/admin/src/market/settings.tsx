import { useCallback } from 'react';
import {
  AppError,
  type MarketConfigureInput,
  type MarketConfiguration,
} from '@market/api';
import { mayMarketCommand, settingsHref } from '@market/admin-core';
import { Card, Alert } from '@market/ui';
import type { MarketService } from './service';
import {
  Choice,
  StatusBadge,
  CommandForm,
  integer,
  ReadState,
  RuleFields,
  ruleInput,
  RuleSummary,
  text,
  TextField,
  Toggle,
  useRead,
  RouteLink,
} from './common';
import { TimezoneField, usTimezones } from './timezones';

/** Matches the backend Market region allowlist (US states and DC). Never inferred from venue text. */
export const marketRegions = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DE',
  'DC',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
] as const;
const regionLabels = Object.fromEntries([
  ['', 'Not set'],
  ...marketRegions.map((code) => [code, code]),
]);

export function configurationInput(
  data: FormData,
  market: MarketConfiguration,
): MarketConfigureInput {
  const timezone = text(data, 'timezone');
  if (!usTimezones.some(([zone]) => zone === timezone))
    throw new AppError('validation');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();
  } catch {
    throw new AppError('validation');
  }
  const status = text(data, 'status'),
    vendorWindowMode = text(data, 'vendorWindowMode');
  if (
    !['active', 'suspended'].includes(status) ||
    !['narrower', 'withinBoundary'].includes(vendorWindowMode)
  )
    throw new AppError('validation');
  // City and state are saved together, or both cleared, for vendor market discovery.
  const city = text(data, 'city').replace(/\s+/g, ' '),
    region = text(data, 'region').toUpperCase();
  if (
    !!city !== !!region ||
    (region && !(marketRegions as readonly string[]).includes(region)) ||
    city.length > 120 ||
    (city && !/^\p{L}[\p{L}\p{M} .'-]*$/u.test(city))
  )
    throw new AppError('validation');
  return {
    marketId: market.id,
    expectedVersion: market.version,
    // The owner renames the market in Settings, Profile. The form sends the name back unchanged.
    name: market.name,
    timezone,
    venue: text(data, 'venue'),
    city,
    region,
    pickupInstructions: text(data, 'pickupInstructions'),
    status: status as MarketConfigureInput['status'],
    defaultPreorderRule: ruleInput(data),
    overridePolicy: {
      membershipAllowed: data.has('membershipAllowed'),
      participationAllowed: data.has('participationAllowed'),
      vendorWindowMode:
        vendorWindowMode as MarketConfigureInput['overridePolicy']['vendorWindowMode'],
      closeMinutesBeforeStart: integer(data.get('closeMinutesBeforeStart'), {
        zero: true,
      }),
    },
  };
}
export function MarketSettings({
  service,
  embedded = false,
}: {
  service: MarketService;
  /** Host panel supplies the Market configuration heading and surface. */
  embedded?: boolean;
}) {
  const read = useCallback(
    () => service.configuration(service.marketId),
    [service],
  );
  const state = useRead(`${service.marketId}:settings`, read);
  const market = state.data;
  const edit = mayMarketCommand(service.context, 'ManageOwnMarketSchedule');
  return (
    <>
      <ReadState skeleton="detail" {...state} retry={state.refresh} />
      {market && (
        <>
          <Card
            as="div"
            className={embedded ? undefined : 'dashboard-card'}
            surface={embedded ? 'embedded' : 'card'}
          >
            <p>
              {market.name} <StatusBadge>{market.status}</StatusBadge>
            </p>
            <p>
              The market name is changed in{' '}
              <RouteLink variant="text" to={settingsHref('MARKET', 'profile')}>
                Profile
              </RouteLink>
              .
            </p>
            <p>
              Set the market's contact details, time zone, and preorder defaults
              here. Manage repeating dates on the occurrences page.
            </p>
          </Card>
          {market.status === 'suspended' && (
            <Alert>
              This Market is suspended. Its permitted administration remains
              available. Generation and enabled offerings require an active
              Market.
            </Alert>
          )}
          {edit ? (
            <CommandForm
              key={`config:${market.version}`}
              title="Market configuration"
              embedded={embedded}
              hideTitle={embedded}
              onDone={state.refresh}
              run={(data) =>
                service.configure(configurationInput(data, market))
              }
              validate={(data) => {
                configurationInput(data, market);
              }}
              confirm={(data) =>
                text(data, 'status') === 'suspended' &&
                market.status !== 'suspended'
                  ? 'Suspend this Market? Permitted administration remains available; generation and enabled offerings require an active Market.'
                  : undefined
              }
            >
              <div className="form-grid">
                <TimezoneField value={market.timezone} />
                <TextField
                  name="venue"
                  label="Default venue"
                  value={market.venue}
                  required={false}
                  maxLength={500}
                />
                <TextField
                  name="city"
                  label="City"
                  value={market.city ?? ''}
                  required={false}
                  maxLength={120}
                  info="Shown to vendors searching for markets. Enter the city and state together."
                />
                <Choice
                  name="region"
                  label="State"
                  value={market.region ?? ''}
                  choices={['', ...marketRegions]}
                  labels={regionLabels}
                />
                <TextField
                  name="pickupInstructions"
                  label="Default pickup instructions"
                  value={market.pickupInstructions}
                  required={false}
                  maxLength={2000}
                />
                <Choice
                  name="status"
                  label="Market status"
                  value={market.status}
                  choices={['active', 'suspended']}
                />
              </div>
              <RuleFields rule={market.defaultPreorderRule} />
              <Toggle
                name="membershipAllowed"
                label="Allow Vendor membership preorder defaults"
                value={market.overridePolicy.membershipAllowed}
              />
              <Toggle
                name="participationAllowed"
                label="Allow participation preorder overrides"
                value={market.overridePolicy.participationAllowed}
              />
              <Choice
                name="vendorWindowMode"
                label="Vendor window policy"
                choices={['narrower', 'withinBoundary']}
                value={market.overridePolicy.vendorWindowMode}
              />
              <TextField
                name="closeMinutesBeforeStart"
                label="Close minutes before start"
                type="number"
                value={market.overridePolicy.closeMinutesBeforeStart}
              />
            </CommandForm>
          ) : (
            <>
              <p>Configuration is read only with your current permissions.</p>
              <dl className="facts">
                <div>
                  <dt>Default venue</dt>
                  <dd>{market.venue || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>
                    {market.city && market.region
                      ? `${market.city}, ${market.region}`
                      : 'Not provided'}
                  </dd>
                </div>
                <div>
                  <dt>Pickup instructions</dt>
                  <dd>{market.pickupInstructions || 'Not provided'}</dd>
                </div>
              </dl>
              <RuleSummary rule={market.defaultPreorderRule} />
              <p>
                Vendors{' '}
                {market.overridePolicy.membershipAllowed ? 'can' : 'cannot'}{' '}
                choose their own preorder schedule. Preorders close at least{' '}
                {market.overridePolicy.closeMinutesBeforeStart} minutes before
                the market starts.
              </p>
            </>
          )}
          <RouteLink to="/market/occurrences/generate">
            Manage repeating schedule and generate dates
          </RouteLink>
        </>
      )}
    </>
  );
}
