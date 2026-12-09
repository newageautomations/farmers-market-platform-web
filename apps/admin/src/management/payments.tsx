import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Dialog,
  Select,
  Field,
  ErrorState,
  UtilityIcon,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { safeError, type AppError } from '@market/api';
import type { ManagementService } from './service';
import { ReadState, useRead } from '../vendor/common';
import {
  stripeDestination,
  StripeStatusDetails,
  stripeReadiness,
} from './stripe-presentation';

/** Shared vendor/market composition. Account authority and financial readiness stay on the server. */
export function Payments({
  service,
  embedded = false,
}: {
  service: ManagementService;
  embedded?: boolean;
}) {
  const workspace = `${service.context.scope}:${JSON.stringify(service.context.subject)}`;
  return (
    <PaymentSettings key={workspace} service={service} embedded={embedded} />
  );
}

function PaymentSettings({
  service,
  embedded,
}: {
  service: ManagementService;
  embedded: boolean;
}) {
  const read = useCallback(() => service.payments('TEST'), [service]);
  const result = useRead(
    `payments:${service.context.scope}:${JSON.stringify(service.context.subject)}`,
    read,
  );
  const savedAccount = result.data?.ownPaymentAccount;
  const account =
    savedAccount?.connectionStatus === 'DEAUTHORIZED' ? null : savedAccount;
  const config = result.data?.ownPaymentConfiguration;
  const manage =
    service.context.permissions.includes('ManageOwnPaymentAccount') &&
    service.context.membershipRole === 'owner';
  const allowed = manage && config?.providerIOAllowed;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const [confirm, setConfirm] = useState(false);
  const [share, setShare] = useState(false);
  const [source, setSource] = useState('');
  const [returning, setReturning] = useState(false);
  const handledReturn = useRef(new WeakMap<ManagementService, Set<string>>());
  const current = useRef<ManagementService | undefined>(service);
  /**
   * `tab` is a placeholder window opened synchronously in the click handler so
   * popup blockers allow it; it is closed when no destination is returned.
   */
  const run = async (
    action: () => Promise<string | void>,
    tab?: Window | null,
  ) => {
    if (busy) {
      tab?.close();
      return;
    }
    const owner = service;
    setBusy(true);
    setError(undefined);
    let opened = false;
    try {
      const url = await action();
      if (current.current !== owner) return;
      if (url) {
        const destination = stripeDestination(url);
        if (tab === undefined) window.location.assign(destination);
        else if (tab) tab.location.href = destination;
        else window.open(destination, '_blank', 'noopener,noreferrer');
        opened = true;
      } else result.refresh();
    } catch (e) {
      if (current.current === owner) setError(safeError(e));
    } finally {
      if (!opened) tab?.close();
      if (current.current === owner) setBusy(false);
    }
  };
  useEffect(() => {
    current.current = service;
    // Invalidate in-flight redirects when the workspace unmounts or its service changes.
    return () => {
      if (current.current === service) current.current = undefined;
    };
  }, [service]);
  const params =
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search);
  const nonce = params?.get('stripe_onboarding');
  const returningToRefresh = params?.get('stripe_refresh') === '1';
  const refresh = result.refresh;
  useEffect(() => {
    if (!allowed || !nonce) return;
    const handled = handledReturn.current.get(service) ?? new Set<string>();
    if (handled.has(nonce)) return;
    handled.add(nonce);
    handledReturn.current.set(service, handled);
    void Promise.resolve().then(async () => {
      if (current.current !== service) {
        handled.delete(nonce);
        return;
      }
      setReturning(true);
      try {
        const response = await service.completeStripeOnboarding(
          nonce,
          returningToRefresh,
        );
        if (current.current !== service) return;
        const link = response.completeOwnStripeOnboarding;
        if (link)
          window.location.assign(stripeDestination(link.authorizationUrl));
      } catch (cause) {
        if (current.current === service) setError(safeError(cause));
      } finally {
        if (current.current === service) {
          const clean = new URL(window.location.href);
          if (clean.searchParams.get('stripe_onboarding') === nonce) {
            clean.searchParams.delete('stripe_onboarding');
            clean.searchParams.delete('stripe_refresh');
            window.history.replaceState(window.history.state, '', clean.href);
          }
          setReturning(false);
          refresh();
        }
      }
    });
  }, [allowed, nonce, refresh, returningToRefresh, service]);
  const charge = stripeReadiness(account, 'ACCEPT_DIRECT_CHARGE');
  const replace =
    !!account &&
    (account.connectionMethod === 'OAUTH' ||
      charge?.state === 'CONFIGURATION_INCOMPATIBLE');
  const readShareOptions = useCallback(
    () =>
      allowed && (!account || replace)
        ? service.stripeShareOptions()
        : Promise.resolve([]),
    [account, allowed, replace, service],
  );
  const shareOptions = useRead(
    `stripe-share:${JSON.stringify(service.context.subject)}:${account?.id ?? ''}:${!!allowed}`,
    readShareOptions,
  );
  const disabled = !allowed || busy || returning;
  return (
    <>
      <ReadState skeleton="detail" {...result} retry={result.refresh} />
      {!share && error && <ErrorState error={error} />}
      <Alert>Stripe test mode. Live payment collection is disabled.</Alert>
      {nonce && (
        <Alert role="status">
          {allowed
            ? 'Checking your Stripe setup…'
            : 'Open the workspace where you started Stripe setup to check your status.'}
        </Alert>
      )}
      {config && (
        <Card surface={embedded ? 'embedded' : 'card'}>
          <StripeStatusDetails account={account} mode="TEST" merchant />
          {!config.providerIOAllowed && (
            <p>
              Stripe test setup is not configured on this server. An
              administrator must configure the platform identity, test keys and
              return URLs.
            </p>
          )}
          {manage && (
            <div className="ui-actions">
              {(!account || replace || (!account.shared && !charge?.ready)) && (
                <Button
                  disabled={disabled}
                  onClick={() =>
                    void run(
                      async () =>
                        (await service.startStripeOnboarding())
                          .beginOwnStripeOnboarding.authorizationUrl,
                    )
                  }
                >
                  {replace
                    ? 'Replace Stripe connection'
                    : account
                      ? 'Continue Stripe setup'
                      : 'Set up Stripe'}
                </Button>
              )}
              {!!shareOptions.data?.length && (!account || replace) && (
                <Button
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => setShare(true)}
                >
                  Use a shared Stripe account
                </Button>
              )}
              {account && (
                <>
                  <FarmstandButton
                    variant="secondary"
                    disabled={disabled}
                    onClick={() =>
                      void run(async () => {
                        await service.refreshStripe('TEST');
                      })
                    }
                  >
                    <UtilityIcon name="refresh" />
                    Refresh
                  </FarmstandButton>
                  {!account.shared && !replace && (
                    <FarmstandButton
                      variant="secondary"
                      disabled={disabled}
                      onClick={() => {
                        const tab = window.open('', '_blank');
                        if (tab) tab.opener = null;
                        void run(
                          async () =>
                            (await service.stripeDashboard())
                              .ownStripeDashboard,
                          tab,
                        );
                      }}
                    >
                      Open Stripe Express Dashboard
                      <UtilityIcon name="external" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </FarmstandButton>
                  )}
                  <Button
                    variant="destructive"
                    disabled={disabled}
                    onClick={() => setConfirm(true)}
                  >
                    Disconnect
                  </Button>
                </>
              )}
            </div>
          )}
        </Card>
      )}
      <Dialog
        open={share}
        onClose={() => setShare(false)}
        title="Use a shared Stripe account"
        busy={busy}
        actions={
          <Button
            disabled={disabled || !source}
            onClick={() =>
              void run(async () => {
                await service.shareStripe(source);
                if (current.current !== service) return;
                setShare(false);
                setSource('');
              })
            }
          >
            Use this account
          </Button>
        }
      >
        <p>
          Payments and payouts will use the Stripe account for the business you
          select.
        </p>
        <Field label="Business">
          <Select
            value={source}
            onChange={(event) => setSource(event.target.value)}
          >
            <option value="">Select a business</option>
            {shareOptions.data?.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>
        {share && error && <ErrorState error={error} />}
      </Dialog>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Disconnect Stripe?"
        busy={busy}
        actions={
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await service.disconnectStripe('TEST');
                if (current.current !== service) return;
                const clean = new URL(window.location.href);
                for (const key of ['stripe_onboarding', 'stripe_refresh']) {
                  clean.searchParams.delete(key);
                }
                window.history.replaceState(null, '', clean.href);
                setConfirm(false);
              })
            }
          >
            Disconnect Stripe
          </Button>
        }
      >
        <p>
          This stops new payment eligibility for this organization. Historical
          records and financial responsibilities remain. Resolve pending
          operations before disconnecting.
        </p>
        <p>
          If another workspace uses this workspace’s Stripe account, that
          workspace will stop accepting new payments through it.
        </p>
      </Dialog>
    </>
  );
}
