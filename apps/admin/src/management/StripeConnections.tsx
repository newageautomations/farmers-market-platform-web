import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import {
  safeError,
  type AppError,
  type StripeConnectionBusiness,
  type StripeConnectionOptions,
  type StripeConnectionPage,
  type StripeConnectionTarget,
} from '@market/api';
import {
  Alert,
  Badge,
  Drawer,
  Dropdown,
  EmptyState,
  ErrorState,
  Field,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandSearch,
  FarmstandTable,
} from '@market/ui/farmstand';
import { cardClassName } from '@market/ui/presentation';
import { IdentityIcon } from '@market/ui/workspace';
import type { ManagementService } from './service';
import { Choice, Pager } from './common';
import { codeLabel } from '../settings/providers';
import { ReadState, text, useRead } from '../vendor/common';
import {
  StripeConnectionBadge,
  StripeStatusDetails,
  stripeReadiness,
} from './stripe-presentation';

type StripeConnectionsService = Pick<
  ManagementService,
  'stripeConnections' | 'refreshPlatformStripeConnection'
>;
type Detail = Pick<
  StripeConnectionBusiness,
  'id' | 'kind' | 'name' | 'status' | 'account' | 'canRefresh'
> & {
  mode: StripeConnectionPage['mode'];
};
const pageSize = 20;
export function StripeConnections({
  service,
}: {
  service: StripeConnectionsService;
}) {
  const [options, setOptions] = useState<StripeConnectionOptions>({
    skip: 0,
    take: pageSize,
  });
  const read = useCallback(
    () => service.stripeConnections(options),
    [service, options],
  );
  const result = useRead('platform-stripe:' + JSON.stringify(options), read);
  const refresh = result.refresh;
  const currentService = useRef<StripeConnectionsService | undefined>(service);
  const [detail, setDetail] = useState<Detail>();
  const actionPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<AppError>();
  const [actionFeedback, setActionFeedback] = useState('');

  useEffect(() => {
    currentService.current = service;
    return () => {
      if (currentService.current === service)
        currentService.current = undefined;
    };
  }, [service]);

  async function run(action: () => Promise<void>) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setActionError(undefined);
    setActionFeedback('');
    try {
      await action();
    } catch (error) {
      if (currentService.current === service) setActionError(safeError(error));
    } finally {
      actionPending.current = false;
      if (currentService.current === service) setBusy(false);
    }
  }

  function refreshAccount({ id, kind }: StripeConnectionTarget) {
    return run(async () => {
      const account = await service.refreshPlatformStripeConnection({
        id,
        kind,
      });
      if (currentService.current !== service) return;
      setDetail((open) =>
        open?.id === id && open.kind === kind ? { ...open, account } : open,
      );
      setActionFeedback('Stripe status refreshed.');
      refresh();
    });
  }

  function openDetails(
    business: StripeConnectionBusiness,
    mode: Detail['mode'],
  ) {
    setActionError(undefined);
    setActionFeedback('');
    setDetail({ ...business, mode });
  }

  const data = result.data;
  return (
    <>
      {!detail && actionError && <ErrorState error={actionError} />}
      {!detail && actionFeedback && (
        <Alert role="status">{actionFeedback}</Alert>
      )}

      {data && (
        <>
          <Alert severity={data.mode === 'LIVE' ? 'warning' : 'info'}>
            <strong>
              {data.mode === 'LIVE'
                ? 'Stripe Live'
                : 'Stripe Sandbox (test mode)'}
            </strong>
            {
              ' · Business owners set up Stripe Express in their payment settings.'
            }
            {data.collectionSuspended && ' · Payment collection is suspended.'}
          </Alert>
          <dl className="ui-kpi-grid">
            <div>
              <dt>Total businesses</dt>
              <dd>{data.overview.total}</dd>
            </div>
            <div>
              <dt>Connected</dt>
              <dd>{data.overview.connected}</dd>
            </div>
            <div>
              <dt>Ready to accept payments</dt>
              <dd>{data.overview.ready}</dd>
            </div>
            <div>
              <dt>Require attention</dt>
              <dd>{data.overview.attention}</dd>
            </div>
            <div>
              <dt>Without a connection</dt>
              <dd>{data.overview.unconnected}</dd>
            </div>
          </dl>
        </>
      )}

      <StripeConnectionFilters onApply={setOptions} />

      <ReadState {...result} retry={refresh} />
      {data && (
        <>
          {data.items.length ? (
            <StripeConnectionTable
              businesses={data.items}
              descending={options.sort === 'NAME_DESC'}
              busy={busy}
              onDetails={(business) => openDetails(business, data.mode)}
              onRefresh={(business) => void refreshAccount(business)}
            />
          ) : (
            <EmptyState title="No matching businesses" />
          )}
          <Pager
            skip={options.skip ?? 0}
            total={data.totalItems}
            count={data.items.length}
            setSkip={(skip) => setOptions({ ...options, skip })}
          />
        </>
      )}

      {detail && (
        <Drawer
          open
          title={detail.name}
          description="Stripe connection details"
          busy={busy}
          onClose={() => setDetail(undefined)}
          actions={
            detail.canRefresh && (
              <FarmstandButton
                variant="secondary"
                disabled={busy}
                onClick={() => void refreshAccount(detail)}
              >
                Refresh status
              </FarmstandButton>
            )
          }
        >
          {detail.status === 'suspended' && (
            <Alert severity="warning">This workspace is suspended.</Alert>
          )}
          <StripeStatusDetails account={detail.account} mode={detail.mode} />
          {actionError && <ErrorState error={actionError} />}
          {actionFeedback && <Alert role="status">{actionFeedback}</Alert>}
        </Drawer>
      )}
    </>
  );
}

function StripeConnectionFilters({
  onApply,
}: {
  onApply: (options: StripeConnectionOptions) => void;
}) {
  return (
    <form
      className={cardClassName({ className: 'filter-bar ui-control-row' })}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        onApply({
          skip: 0,
          take: pageSize,
          search: text(fields, 'search'),
          kind: (text(fields, 'kind') ||
            null) as StripeConnectionOptions['kind'],
          connection: (text(fields, 'connection') ||
            null) as StripeConnectionOptions['connection'],
          readiness: (text(fields, 'readiness') ||
            null) as StripeConnectionOptions['readiness'],
          attention: text(fields, 'attention') === 'yes' ? true : null,
          sort: text(fields, 'sort') as StripeConnectionOptions['sort'],
        });
      }}
    >
      <Field label="Business name" id="stripe-business-search">
        <FarmstandSearch
          id="stripe-business-search"
          name="search"
          maxLength={80}
        />
      </Field>
      <Choice name="kind" label="Business type" required={false}>
        <option value="">All businesses</option>
        <option value="VENDOR">Vendors</option>
        <option value="MARKET">Markets</option>
      </Choice>
      <Choice name="connection" label="Connection" required={false}>
        <option value="">Any connection status</option>
        <option value="CONNECTED">With a connection</option>
        <option value="NOT_CONNECTED">Not connected</option>
      </Choice>
      <Choice name="readiness" label="Payment readiness" required={false}>
        <option value="">Any readiness</option>
        <option value="READY">Ready</option>
        <option value="NOT_READY">Not ready</option>
      </Choice>
      <Choice name="attention" label="Attention" required={false}>
        <option value="">All businesses</option>
        <option value="yes">Requires attention</option>
      </Choice>
      <Choice name="sort" label="Sort by">
        <option value="NAME_ASC">Name A to Z</option>
        <option value="NAME_DESC">Name Z to A</option>
      </Choice>
      <div className="ui-field-action">
        <FarmstandButton type="submit">Apply filters</FarmstandButton>
      </div>
    </form>
  );
}

function StripeConnectionTable({
  businesses,
  descending,
  busy,
  onDetails,
  onRefresh,
}: {
  businesses: readonly StripeConnectionBusiness[];
  descending: boolean;
  busy: boolean;
  onDetails: (business: StripeConnectionBusiness) => void;
  onRefresh: (business: StripeConnectionBusiness) => void;
}) {
  return (
    <FarmstandTable
      label="Stripe connections"
      wide
      headings={[
        'Business',
        'Business type',
        'Stripe connection',
        'Payment status',
        'Payout status',
        'Actions',
      ]}
      sort={{
        heading: 'Business',
        direction: descending ? 'descending' : 'ascending',
      }}
    >
      {businesses.map((business) => {
        const charge = stripeReadiness(
          business.account,
          'ACCEPT_DIRECT_CHARGE',
        );
        const payout = stripeReadiness(business.account, 'RECEIVE_PAYOUT');
        return (
          <tr key={business.kind + ':' + business.id}>
            <th scope="row">
              <div className="markets-identity">
                <IdentityIcon
                  icon={business.kind === 'VENDOR' ? 'user-round' : 'store'}
                  image={business.imageUrl}
                />
                <span>{business.name}</span>
              </div>
            </th>
            <td>{business.kind === 'VENDOR' ? 'Vendor' : 'Market'}</td>
            <td>
              <StripeConnectionBadge account={business.account} />
            </td>
            <td>
              <Badge
                tone={
                  business.ready ? 'success' : charge ? 'warning' : 'neutral'
                }
              >
                {business.ready
                  ? 'Ready'
                  : charge?.ready
                    ? 'Unavailable'
                    : codeLabel(charge?.state ?? 'NOT_READY')}
              </Badge>
            </td>
            <td>
              <Badge
                tone={
                  payout?.ready ? 'success' : payout ? 'warning' : 'neutral'
                }
              >
                {payout?.ready ? 'Ready' : 'Not ready'}
              </Badge>
            </td>
            <td>
              <StripeRowActions
                business={business}
                busy={busy}
                onDetails={() => onDetails(business)}
                onRefresh={() => onRefresh(business)}
              />
            </td>
          </tr>
        );
      })}
    </FarmstandTable>
  );
}

function StripeRowActions({
  business,
  busy,
  onDetails,
  onRefresh,
}: {
  business: StripeConnectionBusiness;
  busy: boolean;
  onDetails: () => void;
  onRefresh: () => void;
}) {
  if (!business.account)
    return <span aria-label="No actions available">-</span>;
  if (!business.canRefresh) {
    return (
      <FarmstandButton
        variant="secondary"
        size="compact"
        disabled={busy}
        onClick={onDetails}
      >
        View connection details
      </FarmstandButton>
    );
  }
  const menuAction =
    (action: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
      const menu = event.currentTarget.closest('details');
      menu?.removeAttribute('open');
      menu?.querySelector('summary')?.focus();
      action();
    };
  return (
    <Dropdown
      label={
        <>
          Actions<span className="sr-only"> for {business.name}</span>
        </>
      }
    >
      <div className="ui-actions">
        <FarmstandButton
          variant="secondary"
          size="compact"
          disabled={busy}
          onClick={menuAction(onDetails)}
        >
          View connection details
        </FarmstandButton>
        <FarmstandButton
          variant="secondary"
          size="compact"
          disabled={busy}
          onClick={menuAction(onRefresh)}
        >
          Refresh status
        </FarmstandButton>
      </div>
    </Dropdown>
  );
}
