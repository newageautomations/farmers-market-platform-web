import { useCallback, useId, useState, type MouseEvent } from 'react';
import { mayMarketCommand } from '@market/admin-core';
import { Alert, Dialog, UtilityIcon } from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandLink,
} from '@market/ui/farmstand';
import { Fact, Panel } from '../vendor/application-detail';
import { marketDate } from '../vendor/markets-data';
import { OccurrenceMap } from './OccurrenceMap';
import type { MarketService } from './service';
import { date, friendlyLabel, StatusBadge } from './presentation';
import {
  CommandForm,
  go,
  ReadState,
  RuleSummary,
  SessionFields,
  sessionInput,
  useRead,
} from './common';
import '@market/ui/farmstand.css';
import '@market/ui/workspace.css';
import './market-occurrences.css';
import { MarketDayStorefrontSetting } from './MarketDayStorefrontSetting';
import { LISTING_APPROVALS_PATH } from './operations-data';
import { CompactLabel, useDashboardPhone } from './mobile';
import { OccurrencePaymentCollection } from './phase14/OccurrencePaymentCollection';
import { OccurrenceScheduledCollection } from './phase14/ScheduledCollection';

function inApp(event: MouseEvent<HTMLAnchorElement>, href: string) {
  if (
    event.button ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  go(href);
}

/**
 * One market date in the dashboard detail layout (shared vendor detail
 * panels and facts). Editing and cancellation keep the existing versioned
 * CommandForm commands, now opened in dialogs.
 */
export function MarketOccurrenceDetail({
  service,
  id,
}: {
  service: MarketService;
  id: string;
}) {
  const read = useCallback(() => service.occurrence(id), [service, id]);
  const detail = useRead(`${service.readKey}:occurrence-detail:${id}`, read);
  const [observedAt, setObservedAt] = useState(() => Date.now());
  const [dialog, setDialog] = useState<'edit' | 'cancel'>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const layoutId = useId();
  const phone = useDashboardPhone();
  const occurrence = detail.data;
  const command = mayMarketCommand(
    service.context,
    'ManageOwnMarketOccurrences',
  );
  const listingsAllowed = mayMarketCommand(
    service.context,
    'ManageOwnMarketListings',
  );
  const summaryRead = useCallback(() => service.overview(), [service]);
  const summary = useRead(
    `${service.readKey}:operations-summary`,
    summaryRead,
    listingsAllowed,
  );
  const pendingListings = summary.data?.pendingListings;
  const boothsAllowed =
    !!service.phase14 &&
    service.context.permissions.includes('ReadOwnMarketAssignments');
  const billingAllowed =
    !!service.phase14 &&
    service.context.permissions.includes('ReadOwnMarketBilling') &&
    mayMarketCommand(service.context, 'ManageOwnMarketBilling');
  const refreshDetail = detail.refresh;
  const refresh = useCallback(() => {
    setObservedAt(Date.now());
    refreshDetail();
  }, [refreshDetail]);
  const editable =
    command &&
    occurrence?.status === 'scheduled' &&
    Date.parse(occurrence.startsAt) > observedAt;
  const ended =
    occurrence?.status === 'scheduled' &&
    Date.parse(occurrence.endsAt) < observedAt;
  const back = '/market/occurrences';
  const operations = `/market/operations/${id}`;
  const assignments = `/market/assignments/${id}`;
  function close() {
    if (!busy) setDialog(undefined);
  }

  return (
    <div className="application-detail occurrence-detail farmstand-controls">
      <FarmstandLink
        href={back}
        variant="secondary"
        onClick={(event) => inApp(event, back)}
        className="application-detail-back application-detail-arrow"
      >
        <FarmstandIcon name="arrow-left" />
        Back to occurrences
      </FarmstandLink>
      <ReadState
        skeleton="detail"
        loading={!occurrence && detail.loading}
        error={detail.error}
        retry={detail.refresh}
      />
      {occurrence && (
        <>
          {boothsAllowed && (
            <div className="ui-actions">
              <FarmstandLink
                href={`/market/day/${id}`}
                variant={phone ? 'secondary' : undefined}
                onClick={(event) => inApp(event, `/market/day/${id}`)}
              >
                Open Market Day
              </FarmstandLink>
              <FarmstandLink
                href={`/market/preparation/${id}`}
                variant={phone ? 'secondary' : undefined}
                onClick={(event) => inApp(event, `/market/preparation/${id}`)}
              >
                Market preparation
              </FarmstandLink>
            </div>
          )}
          <header className="application-detail-heading">
            <div className="application-detail-title">
              <h1>{marketDate(occurrence, true)}</h1>
              <StatusBadge>{ended ? 'past' : occurrence.status}</StatusBadge>
            </div>
            <div
              className="occurrence-detail-actions"
              role="group"
              aria-label="Occurrence actions"
            >
              <FarmstandLink
                href={operations}
                variant="secondary"
                aria-label="View occurrence operations"
                onClick={(event) => inApp(event, operations)}
              >
                <FarmstandIcon name="clipboard-list" />
                {phone ? 'Operations' : 'View occurrence operations'}
              </FarmstandLink>
              {phone && (
                <FarmstandButton
                  variant="secondary"
                  onClick={() =>
                    document
                      .getElementById(layoutId)
                      ?.scrollIntoView({ block: 'start' })
                  }
                >
                  <FarmstandIcon name="map-pin" />
                  Go to layout
                </FarmstandButton>
              )}
              {editable && (
                <>
                  <FarmstandButton
                    variant="destructive-outline"
                    onClick={() => setDialog('cancel')}
                  >
                    Cancel occurrence
                  </FarmstandButton>
                  <FarmstandButton onClick={() => setDialog('edit')}>
                    <UtilityIcon name="edit" />
                    <CompactLabel>Edit occurrence</CompactLabel>
                  </FarmstandButton>
                </>
              )}
            </div>
          </header>
          <p className="occurrence-detail-lead">
            Review this market date, its booth layout and day-of operations.
          </p>
          {notice && (
            <Alert severity="success" role="status">
              {notice}
            </Alert>
          )}
          {occurrence.status === 'cancelled' && (
            <Alert severity="warning">
              This occurrence is cancelled. Existing orders and inventory are
              handled separately.
            </Alert>
          )}
          <div className="occurrence-date-details">
            <Panel icon={{ farmstand: 'info' }} title="Date details">
              <dl className="application-detail-summary">
                <Fact icon={{ farmstand: 'calendar-days' }} label="Starts">
                  {date(occurrence.startsAt, occurrence.timezone)}
                </Fact>
                <Fact icon={{ utility: 'clock' }} label="Ends">
                  {date(occurrence.endsAt, occurrence.timezone)}
                </Fact>
                <Fact icon={{ farmstand: 'map-pin' }} label="Venue">
                  {occurrence.venue || 'Not provided'}
                </Fact>
                <Fact icon={{ farmstand: 'map-pin' }} label="Time zone">
                  {occurrence.timezone}
                </Fact>
                <Fact icon={{ farmstand: 'package' }} label="Pickup">
                  {occurrence.pickupInstructions || 'Not provided'}
                </Fact>
                <Fact icon={{ farmstand: 'layers' }} label="Source">
                  {friendlyLabel(occurrence.source)}
                </Fact>
                <Fact icon={{ farmstand: 'shopping-cart' }} label="Preorders">
                  {occurrence.preorderOverride ? (
                    <RuleSummary rule={occurrence.preorderOverride} />
                  ) : (
                    'Market default window'
                  )}
                </Fact>
              </dl>
            </Panel>
          </div>
          <div className="application-detail-columns">
            <div className="application-detail-main" id={layoutId}>
              <OccurrenceMap service={service} occurrenceId={occurrence.id} />
            </div>
            <aside
              className="application-detail-sidebar"
              aria-label="Occurrence details and actions"
            >
              {(boothsAllowed ||
                billingAllowed ||
                listingsAllowed ||
                (!editable && command)) && (
                <Panel
                  icon={{ farmstand: 'clipboard-list' }}
                  title="Quick actions"
                >
                  <div className="application-detail-quick-actions">
                    {boothsAllowed && (
                      <FarmstandLink
                        href={assignments}
                        variant="secondary"
                        className="application-detail-arrow"
                        onClick={(event) => inApp(event, assignments)}
                      >
                        <FarmstandIcon name="store" />
                        Assign booths
                        <FarmstandIcon name="arrow-right" />
                      </FarmstandLink>
                    )}
                    {billingAllowed && service.phase14 && (
                      <>
                        <OccurrencePaymentCollection
                          api={service.phase14}
                          occurrence={occurrence}
                        />
                        <FarmstandLink
                          href={`/market/finances/invoices?occurrence=${id}&status=DRAFT`}
                          variant="secondary"
                          className="application-detail-arrow"
                          onClick={(event) =>
                            inApp(
                              event,
                              `/market/finances/invoices?occurrence=${id}&status=DRAFT`,
                            )
                          }
                        >
                          <FarmstandIcon name="receipt-text" />
                          Issue invoices
                          <FarmstandIcon name="arrow-right" />
                        </FarmstandLink>
                      </>
                    )}
                    {listingsAllowed && (
                      <FarmstandLink
                        href={LISTING_APPROVALS_PATH}
                        variant="secondary"
                        className="application-detail-arrow"
                        onClick={(event) =>
                          inApp(event, LISTING_APPROVALS_PATH)
                        }
                      >
                        <FarmstandIcon name="package" />
                        Listing approvals
                        {pendingListings ? ` (${pendingListings})` : ''}
                        <FarmstandIcon name="arrow-right" />
                      </FarmstandLink>
                    )}
                  </div>
                  {!editable && command && (
                    <p className="application-detail-note">
                      {occurrence.status === 'scheduled'
                        ? 'Started or past dates can no longer be edited or cancelled.'
                        : 'Cancelled dates can no longer be edited.'}
                    </p>
                  )}
                </Panel>
              )}
            </aside>
          </div>
          {boothsAllowed && (
            <MarketDayStorefrontSetting
              key={occurrence.id}
              service={service}
              occurrenceId={Number(occurrence.id)}
            />
          )}
          {service.phase14 &&
            service.context.permissions.includes('ReadOwnMarketBilling') && (
              <OccurrenceScheduledCollection
                key={`scheduled:${occurrence.id}:${occurrence.version}`}
                api={service.phase14}
                occurrenceId={Number(occurrence.id)}
                canManage={
                  mayMarketCommand(service.context, 'ManageOwnMarketBilling') &&
                  mayMarketCommand(
                    service.context,
                    'ManageOwnMarketApplications',
                  )
                }
              />
            )}
          <Dialog
            open={dialog === 'edit' && !!editable}
            size="wide"
            title="Edit occurrence"
            description="Change this date's times, venue, pickup directions or preorder window."
            busy={busy}
            onClose={close}
          >
            <CommandForm
              key={`revise:${occurrence.version}`}
              embedded
              hideTitle
              title="Revise occurrence"
              submitLabel="Save changes"
              onPendingChange={setBusy}
              onDone={() => {
                setBusy(false);
                setDialog(undefined);
                setNotice('Occurrence updated.');
                refresh();
              }}
              validate={(data) => {
                sessionInput(data);
              }}
              run={(data) =>
                service.reviseOccurrence(
                  occurrence.id,
                  occurrence.version,
                  sessionInput(data),
                )
              }
            >
              <SessionFields
                value={occurrence}
                timezone={occurrence.timezone}
              />
            </CommandForm>
          </Dialog>
          <Dialog
            open={dialog === 'cancel' && !!editable}
            size="standard"
            title="Cancel this occurrence?"
            busy={busy}
            onClose={close}
          >
            <CommandForm
              danger
              embedded
              hideTitle
              title="Cancel occurrence"
              submitLabel="Cancel occurrence"
              onPendingChange={setBusy}
              onDone={() => {
                setBusy(false);
                setDialog(undefined);
                setNotice('Occurrence cancelled.');
                refresh();
              }}
              run={() =>
                service.cancelOccurrence(occurrence.id, occurrence.version)
              }
            >
              <p>
                {marketDate(occurrence, true)} will be cancelled, along with
                vendor attendance, booth assignments and invoices. Recorded
                payments remain available for refund handling. Customers with
                orders and vendors on this date get an in-app notice, and an
                email if the market's cancellation email is turned on. This does
                not automatically refund purchases or restock inventory; handle
                those separately.
              </p>
            </CommandForm>
          </Dialog>
        </>
      )}
    </div>
  );
}
