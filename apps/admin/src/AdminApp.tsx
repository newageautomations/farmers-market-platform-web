import { IconButton, MarketPlatformLogo } from '@market/ui';
import { buttonClassName } from '@market/ui/presentation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createAdminSession, type SessionState } from '@market/auth';
import {
  isLegacyNotificationsPath,
  resolveAdminContext,
  type AdminContext,
} from '@market/admin-core';
import { AppError, safeError } from '@market/api';
import { Button, ErrorState } from '@market/ui';
import { AdminShell, AdminShellSkeleton } from './AdminShell';
import { AccountModes } from './AccountModes';
import {
  completePlatformAccountLogin,
  forgetWorkspaces,
  platformAccountLogin,
  selectAuthorizedAccountContext,
} from './account-login';
import { createLiveVendorService, type VendorService } from './vendor/service';
import { createLiveMarketService, type MarketService } from './market/service';
import {
  createManagementService,
  type ManagementService,
} from './management/service';

export function AdminApp({
  endpoint,
  accountOrigin,
  customerOrigin,
}: {
  endpoint: string;
  accountOrigin?: string;
  customerOrigin?: string;
}) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });
  const [signedOutEverywhere, setSignedOutEverywhere] = useState(false);
  const [sessionEndpoint, setSessionEndpoint] = useState(endpoint);
  const [context, setContext] = useState<AdminContext | null>(null);
  const [vendorService, setVendorService] = useState<VendorService>();
  const [marketService, setMarketService] = useState<MarketService>();
  const [managementService, setManagementService] =
    useState<ManagementService>();
  const [contextError, setContextError] = useState<AppError | null>(null);
  const generation = useRef(0);
  const startup = useRef<Promise<void> | null>(null);
  const refreshSession = useCallback(
    (channelId?: string) => {
      const request = ++generation.current;
      setContext(null);
      setVendorService(undefined);
      setMarketService(undefined);
      setManagementService(undefined);
      setContextError(null);
      setSession({ status: 'loading' });
      createAdminSession(endpoint)
        .restore(channelId)
        .then((result) => {
          if (request === generation.current) setSession(result);
        })
        .catch((error) => {
          if (request === generation.current)
            setSession({ status: 'error', error: safeError(error) });
        });
    },
    [endpoint],
  );
  useEffect(() => {
    let active = true;
    const initialGeneration = ++generation.current;
    const destination = new URL(window.location.href);
    if (accountOrigin && destination.searchParams.get('account') === '1') {
      platformAccountLogin(accountOrigin);
      return;
    }
    (startup.current ??= completePlatformAccountLogin(endpoint))
      .then(() => createAdminSession(endpoint).restore())
      .then((result) => {
        if (
          result.status === 'authenticated' &&
          window.location.pathname === '/' &&
          accountOrigin
        ) {
          platformAccountLogin(accountOrigin, result.user.id);
          return { status: 'loading' } as const;
        }
        return selectAuthorizedAccountContext(endpoint, result);
      })
      .then((result) => {
        if (active && generation.current === initialGeneration) {
          if (result.status === 'anonymous' && accountOrigin) {
            platformAccountLogin(accountOrigin);
            return;
          }
          setContext(null);
          setVendorService(undefined);
          setMarketService(undefined);
          setManagementService(undefined);
          setContextError(null);
          setSessionEndpoint(endpoint);
          setSession(result);
        }
      })
      .catch((error) => {
        if (active && generation.current === initialGeneration) {
          setSessionEndpoint(endpoint);
          setSession({ status: 'error', error: safeError(error) });
        }
      });
    return () => {
      active = false;
    };
  }, [endpoint, accountOrigin]);
  useEffect(() => {
    if (session.status !== 'authenticated' || endpoint !== sessionEndpoint)
      return;
    let active = true;
    const contextGeneration = generation.current;
    resolveAdminContext(
      session,
      endpoint,
      // A legacy unscoped notification link carries no role; use the
      // channel's own role, then the shell moves it to that role's route.
      isLegacyNotificationsPath(window.location.pathname)
        ? undefined
        : window.location.pathname.startsWith('/platform')
          ? 'PLATFORM'
          : window.location.pathname.startsWith('/vendor')
            ? 'VENDOR'
            : 'MARKET',
    )
      .then((value) => {
        if (active && generation.current === contextGeneration) {
          let revalidation: Promise<void> | null = null;
          const onAuthorityFailure = () => {
            if (
              !active ||
              generation.current !== contextGeneration ||
              revalidation
            )
              return;
            // A denied resource or optional capability does not necessarily revoke workspace access.
            // Keep the current screen and its error unless live authority actually changed.
            revalidation = (async () => {
              try {
                const restored = await createAdminSession(endpoint).restore(
                  session.channel.id,
                );
                if (!active || generation.current !== contextGeneration) return;
                if (restored.status !== 'authenticated') {
                  refreshSession(session.channel.id);
                  return;
                }
                const current = await resolveAdminContext(
                  restored,
                  endpoint,
                  value.scope,
                );
                if (!active || generation.current !== contextGeneration) return;
                const unchanged =
                  current.scope === value.scope &&
                  JSON.stringify(current.subject) ===
                    JSON.stringify(value.subject) &&
                  current.membershipRole === value.membershipRole &&
                  current.marketStatus === value.marketStatus &&
                  current.permissions.length === value.permissions.length &&
                  current.permissions.every((permission) =>
                    value.permissions.includes(permission),
                  );
                if (!unchanged) refreshSession(session.channel.id);
              } catch (error) {
                if (active && generation.current === contextGeneration) {
                  // An unavailable identity must fail closed without remounting the denied page.
                  setContext(null);
                  setVendorService(undefined);
                  setMarketService(undefined);
                  setManagementService(undefined);
                  setContextError(safeError(error));
                }
              } finally {
                revalidation = null;
              }
            })();
          };
          setContext(value);
          setManagementService(
            createManagementService(
              value,
              endpoint,
              session.channel.token,
              onAuthorityFailure,
            ),
          );
          setMarketService(
            value.scope === 'MARKET'
              ? createLiveMarketService(
                  value,
                  endpoint,
                  session.channel.token,
                  onAuthorityFailure,
                )
              : undefined,
          );
          setVendorService(
            value.scope === 'VENDOR'
              ? createLiveVendorService(
                  value,
                  endpoint,
                  session.channel.token,
                  onAuthorityFailure,
                )
              : undefined,
          );
        }
      })
      .catch((error) => {
        if (active && generation.current === contextGeneration)
          setContextError(safeError(error));
      });
    return () => {
      active = false;
    };
  }, [session, endpoint, sessionEndpoint, refreshSession]);
  async function logout(everywhere = true) {
    // Hide tenant content immediately. Rehydrate only after a fresh backend session check.
    setContext(null);
    setVendorService(undefined);
    setMarketService(undefined);
    setManagementService(undefined);
    generation.current++;
    setContextError(null);
    setSession({ status: 'loading' });
    try {
      await createAdminSession(endpoint).logout(everywhere);
      forgetWorkspaces();
      window.history.replaceState(null, '', '/');
      setSignedOutEverywhere(everywhere);
      setSession({ status: 'anonymous' });
    } catch (error) {
      setSession({ status: 'error', error: safeError(error) });
    }
  }
  if (session.status === 'loading' || endpoint !== sessionEndpoint)
    return <AdminShellSkeleton label="Checking your session" />;
  if (session.status === 'error')
    return (
      <main className="login farmstand-controls">
        <h1>
          <MarketPlatformLogo />
        </h1>
        <ErrorState error={session.error} />
        {new URL(window.location.href).searchParams.get('account') === '1' && (
          <p>
            The sign-in return could not be completed. It may have expired. Try
            again to start a fresh central sign-in.
          </p>
        )}
        {accountOrigin && (
          <a
            href={new URL(
              '/account/workspaces?unavailable=1',
              accountOrigin,
            ).toString()}
          >
            Choose an available workspace
          </a>
        )}
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </main>
    );
  if (session.status === 'anonymous')
    return (
      <main className="login farmstand-controls">
        <h1>You are signed out</h1>
        <p>
          {signedOutEverywhere
            ? 'Your platform sessions have been revoked everywhere.'
            : 'Your other account sessions remain active.'}
        </p>
        {accountOrigin && (
          <Button onClick={() => platformAccountLogin(accountOrigin)}>
            Sign in
          </Button>
        )}
      </main>
    );
  if (
    !session.user.channels.some((channel) =>
      channel.permissions.some((permission) =>
        ['SuperAdmin', 'ReadOwnVendorIdentity', 'ReadOwnMarket'].includes(
          permission,
        ),
      ),
    )
  )
    return (
      <main className="login farmstand-controls">
        <h1>Your account</h1>
        {accountOrigin ? (
          <p>
            <a href={new URL('/account/login', accountOrigin).toString()}>
              Open your customer dashboard
            </a>
          </p>
        ) : (
          <p>Personal account sign-in is temporarily unavailable.</p>
        )}
        <Button variant="secondary" onClick={() => void logout()}>
          Sign out
        </Button>
      </main>
    );
  if (contextError)
    return (
      <main className="login farmstand-controls">
        <h1>Workspace unavailable</h1>
        {accountOrigin && (
          <p>
            <a
              className={buttonClassName({ variant: 'secondary' })}
              href={new URL('/account/phone', accountOrigin).toString()}
            >
              Verify your personal phone in your platform account
            </a>
          </p>
        )}
        <ErrorState error={contextError} />
        <div className="ui-actions">
          <IconButton
            icon="refresh"
            label="Refresh workspace"
            onClick={() => refreshSession(session.channel.id)}
          />
          {accountOrigin && (
            <a
              href={new URL(
                '/account/workspaces?unavailable=1',
                accountOrigin,
              ).toString()}
            >
              Choose an available workspace
            </a>
          )}
          <Button variant="secondary" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </main>
    );
  if (!context) return <AdminShellSkeleton label="Loading your workspace" />;
  /**
   * Shows a new business name without `refreshSession`, which clears the workspace. A rename that
   * finishes after a workspace switch must not rename the workspace that is open by then.
   */
  const businessRenamed = (name: string) => {
    const same = (open: AdminContext) =>
      open.scope === context.scope &&
      JSON.stringify(open.subject) === JSON.stringify(context.subject);
    setContext((open) => (open && same(open) ? { ...open, name } : open));
    // Orders, pickup and POS read the name from the vendor service.
    setVendorService((open) =>
      open && same(open.context)
        ? { ...open, context: { ...open.context, name } }
        : open,
    );
  };
  return (
    <AdminShell
      context={context}
      accountId={session.user.id}
      vendorService={vendorService}
      marketService={marketService}
      managementService={managementService}
      documentConnection={{
        endpoint,
        channelToken: session.channel.token,
        channelId: session.channel.id,
        onAuthorityFailure: () => refreshSession(session.channel.id),
      }}
      onBusinessRenamed={businessRenamed}
      onLogout={() => void logout()}
      controls={
        <>
          {/* Every role's compact shell keeps account controls in its account menu, without Refresh or "Your account"; Customer mode still reaches the personal account. */}
          <AccountModes
            personalLink={false}
            endpoint={endpoint}
            channelToken={session.channel.token}
            context={context}
            principalId={session.user.id}
            customerOrigin={customerOrigin}
            accountOrigin={accountOrigin}
          />
        </>
      }
    />
  );
}
