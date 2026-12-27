import { useEffect, useRef } from 'react';
import { PreorderFeeSettings } from './PreorderFeeSettings';
import { EmptyState } from '@market/ui';
import { hasPermission } from '@market/auth';
import {
  emailHref,
  emailViewAllowed,
  notificationsHref,
  mayCommand,
  mayMarketCommand,
  settingsHref,
  settingsView,
  settingsViewAllowed,
  settingsViews,
  vendorPath,
  type AdminContext,
  type SettingsView,
} from '@market/admin-core';
import type { FarmstandIconName } from '@market/ui/farmstand';
import { WorkspaceFrame } from '../WorkspaceFrame';
import { go } from '../vendor/common';
import { DashboardAppearanceSettings } from '../DashboardAppearance';
import { AccountTimezoneSettings } from '../AccountTimezoneSettings';
import { NotificationPreferences } from '../notifications/NotificationPreferences';
import { VendorTaxSettings } from '../vendor/tax';
import { SquarePaymentIntegration } from '../vendor/square';
import { CloverPaymentIntegration } from '../vendor/clover';
import { Payments } from '../management/payments';
import { Pos } from '../management/pos';
import { PlatformIntegrations } from '../management/platform';
import { MarketSettings } from '../market/settings';
import {
  MarketPaymentArrangementSettings,
  paymentArrangementHeading,
} from '../market/phase14/PaymentArrangementSettings';
import type { VendorService } from '../vendor/service';
import type { MarketService } from '../market/service';
import type { ManagementService } from '../management/service';
import { SettingsLink, SettingsPanel } from './SettingsPanel';
import { SettingsSection, SettingsSectionsProvider } from './SettingsSection';
import { BusinessProfileSettings } from './BusinessProfileSettings';
import { ProfileImageSettings } from './ProfileImageSettings';
import { AssistantActivity } from './AssistantActivity';
import { AssistantBusinessSettings } from './AssistantBusinessSettings';
import { ProviderLogo } from './providers';
import './settings-workspace.css';

const tabs: Record<SettingsView, { label: string; icon: FarmstandIconName }> = {
  preferences: { label: 'Preferences', icon: 'palette' },
  profile: { label: 'Profile', icon: 'user-round' },
  market: { label: 'Market', icon: 'store' },
  notifications: { label: 'Notifications', icon: 'bell' },
  payments: { label: 'Payments', icon: 'credit-card' },
  pos: { label: 'POS', icon: 'shopping-cart' },
  integrations: { label: 'Integrations', icon: 'plug' },
  assistant: { label: 'Assistant', icon: 'book-open' },
};
/**
 * Square and Clover panels are hidden from Settings > Payments for now. Their
 * services, routes (including the Clover OAuth return) and backend
 * capabilities are unchanged; set this to true to show them again.
 */
const showInPersonProviders = false as boolean;
/**
 * POS settings are switched off until the POS part of the roadmap ships. The
 * tab stays in the menu, marked "Soon" and not navigable, and its address
 * shows a short notice. The `Pos` settings code is unchanged: set this to
 * true to show the working controls again.
 */
export const POS_SETTINGS_ENABLED = false as boolean;
const descriptions = {
  VENDOR:
    'Your profile, preferences, notifications, payments and taxes, all in one place.',
  MARKET:
    'Market details, business profile, your preferences and notifications, all in one place.',
  PLATFORM: 'Your preferences and platform integration readiness.',
};

/**
 * Consolidated Settings for every role (formerly Settings plus Integrations).
 * Tabs are role-owned route views; visibility mirrors `routeAllowed` and the
 * services available here. Every read and command stays backend-authorized.
 */
export function SettingsWorkspace({
  context,
  path,
  vendor,
  market,
  management,
  connection,
  onRenamed,
}: {
  context: AdminContext;
  path: string;
  vendor?: VendorService;
  market?: MarketService;
  management?: ManagementService;
  connection?: { endpoint: string; channelToken: string };
  /** A successful business rename: updates the name in the dashboard header. */
  onRenamed?: (name: string) => void;
}) {
  const scope = context.scope;
  const notifications = vendor?.notifications ?? market?.notifications;
  const marketPayments = hasPermission(
    context.permissions,
    'ReadOwnMarketApplications',
  )
    ? market?.phase14
    : undefined;
  const stripe =
    !!management && hasPermission(context.permissions, 'ReadOwnPaymentAccount');
  const inPerson =
    !!vendor?.pos && mayCommand(context, 'ManageOwnPosIntegrations');
  const taxes = !!vendor && mayCommand(context, 'ManageOwnCatalog');
  const profileImage =
    scope === 'MARKET'
      ? market?.profileImage
      : scope === 'VENDOR'
        ? vendor?.profileImage
        : undefined;
  const supplied: Record<SettingsView, boolean> = {
    preferences: true,
    profile: !!connection || !!profileImage,
    market: !!market,
    notifications: !!notifications,
    // Vendor sales tax rates are a section of Payments, so they open the tab.
    payments:
      taxes ||
      !!marketPayments ||
      stripe ||
      (inPerson && showInPersonProviders),
    pos: !!management,
    integrations: !!management,
    // Same gate as the Assistant link: the backend assistantAvailability answer for this
    // workspace (false while it loads, so the tab appears once it is known).
    assistant: !!connection && context.assistantAvailable === true,
  };
  const views = settingsViews[scope].filter(
    (view) => supplied[view] && settingsViewAllowed(context, view),
  );
  const requested = settingsView(
    scope,
    scope === 'VENDOR' ? vendorPath(path) : path,
  );
  const view: SettingsView =
    requested && views.includes(requested)
      ? requested
      : (views[0] ?? 'preferences');
  // Phones: a view's only section starts open; several start collapsed.
  const lonePayment =
    (taxes ? 1 : 0) +
      (market && marketPayments ? 1 : 0) +
      (vendor && context.permissions.includes('ReadOwnPaymentAccount')
        ? 1
        : 0) +
      (stripe ? 1 : 0) +
      (inPerson && showInPersonProviders ? 2 : 0) ===
    1;
  const posSoon = !POS_SETTINGS_ENABLED && views.includes('pos');
  const posHref = settingsHref(scope, 'pos');
  const content = useRef<HTMLDivElement>(null);
  // The shared menu has no disabled state, so the POS tab is marked here; the
  // "Soon" tag and muted look come from settings-workspace.css.
  useEffect(() => {
    const menu = content.current
      ?.closest('.settings-workspace')
      ?.querySelector<HTMLElement>('nav.workspace-menu');
    if (!menu) return;
    for (const link of menu.querySelectorAll<HTMLAnchorElement>('a')) {
      if (posSoon && link.getAttribute('href') === posHref) {
        link.setAttribute('aria-disabled', 'true');
        link.dataset.settingsSoon = 'Soon';
      } else if (link.dataset.settingsSoon) {
        link.removeAttribute('aria-disabled');
        delete link.dataset.settingsSoon;
      }
    }
    // Phones: the menu is one sliding row, so bring the open tab into view.
    const current = menu.querySelector<HTMLElement>('a[aria-current="page"]');
    if (current && menu.scrollWidth > menu.clientWidth)
      menu.scrollLeft =
        current.offsetLeft - (menu.clientWidth - current.offsetWidth) / 2;
  }, [view, posSoon, posHref, views.length]);
  return (
    <WorkspaceFrame
      className="settings-workspace"
      icon="settings"
      title="Settings"
      description={descriptions[scope]}
      tabs={views.map((value) => ({
        value,
        ...tabs[value],
        href: settingsHref(scope, value),
      }))}
      value={view}
      onChange={(next) => {
        if (next === 'pos' && posSoon) return;
        go(settingsHref(scope, next));
      }}
    >
      <SettingsSectionsProvider enabled={scope !== 'PLATFORM'}>
        <div className="markets-view settings-view" key={view} ref={content}>
          {view === 'preferences' && (
            <div className="markets-columns settings-columns">
              <SettingsSection icon="palette" title="Dashboard colors">
                <DashboardAppearanceSettings embedded />
              </SettingsSection>
              <SettingsSection
                icon="calendar-days"
                title="Account time zone"
                description="Personal to you and shared across your business roles. Market schedules keep their own time zone."
              >
                {connection ? (
                  <AccountTimezoneSettings
                    key={connection.channelToken}
                    connection={connection}
                    embedded
                  />
                ) : (
                  <p className="settings-note">
                    Connect to the backend to choose a time zone.
                  </p>
                )}
              </SettingsSection>
            </div>
          )}
          {view === 'profile' && connection && (
            <BusinessProfileSettings
              key={`${scope}:${connection.channelToken}`}
              connection={connection}
              emailSettingsHref={
                emailViewAllowed(context, 'settings')
                  ? emailHref(scope, 'settings')
                  : undefined
              }
              paymentSettingsHref={
                stripe ? settingsHref(scope, 'payments') : undefined
              }
              onRenamed={onRenamed}
            />
          )}
          {view === 'profile' && profileImage && (
            <SettingsSection
              icon="user-round"
              title="Profile picture"
              description="Identifies your business across dashboards. Separate from your storefront website."
            >
              <ProfileImageSettings
                key={connection?.channelToken}
                api={profileImage}
                kind={scope === 'MARKET' ? 'market' : 'vendor'}
                editable={
                  context.membershipRole === 'owner' ||
                  context.membershipRole === 'administrator'
                }
              />
            </SettingsSection>
          )}
          {view === 'market' && market && (
            <SettingsSection
              icon="store"
              title="Market configuration"
              defaultOpen
              module="market-workspace"
            >
              <MarketSettings key={market.readKey} service={market} embedded />
            </SettingsSection>
          )}
          {view === 'notifications' && notifications && (
            <SettingsSection
              icon="bell"
              title="Notification preferences"
              defaultOpen
            >
              <NotificationPreferences
                key={`${scope}:${connection?.channelToken}`}
                context={context}
                api={notifications}
                embedded
              />
              <p className="settings-note">
                Inbox delivery and unsubscribes for your own account are in{' '}
                <SettingsLink to={notificationsHref(scope, 'settings')}>
                  notification settings
                </SettingsLink>
                .
              </p>
            </SettingsSection>
          )}
          {view === 'payments' && (
            <>
              {market && marketPayments && (
                <SettingsSection
                  icon="tag"
                  title={paymentArrangementHeading}
                  defaultOpen={lonePayment}
                  module="market-workspace"
                >
                  <MarketPaymentArrangementSettings
                    key={market.readKey}
                    api={marketPayments}
                    marketId={market.marketId}
                    canManage={mayMarketCommand(
                      context,
                      'ManageOwnMarketApplications',
                    )}
                    canSchedule={
                      mayMarketCommand(
                        context,
                        'ManageOwnMarketApplications',
                      ) && mayMarketCommand(context, 'ManageOwnMarketBilling')
                    }
                  />
                </SettingsSection>
              )}
              {vendor &&
                context.permissions.includes('ReadOwnPaymentAccount') && (
                  <SettingsSection
                    icon="percent"
                    title="Online payment fee settings"
                    defaultOpen={lonePayment}
                    module="vendor-workspace"
                  >
                    <PreorderFeeSettings
                      key={connection?.channelToken}
                      service={vendor}
                    />
                  </SettingsSection>
                )}
              {stripe && (
                <SettingsSection
                  icon="credit-card"
                  media={<ProviderLogo code="stripe" />}
                  title="Marketplace Stripe Connect"
                  defaultOpen={lonePayment}
                  description="Connect your organization to Stripe in test mode."
                  module="management-workspace"
                >
                  <Payments service={management!} embedded />
                </SettingsSection>
              )}
              {vendor && taxes && (
                <SettingsSection
                  icon="percent"
                  title="Sales tax rates"
                  module="vendor-workspace"
                  defaultOpen={lonePayment}
                >
                  <VendorTaxSettings service={vendor} embedded />
                </SettingsSection>
              )}
              {inPerson && showInPersonProviders && (
                <>
                  <SettingsSection
                    icon="credit-card"
                    media={<ProviderLogo code="square" />}
                    title="Square"
                    module="vendor-workspace"
                  >
                    <SquarePaymentIntegration api={vendor!.pos!} embedded />
                  </SettingsSection>
                  <SettingsSection
                    icon="credit-card"
                    media={<ProviderLogo code="clover" />}
                    title="Clover"
                    module="vendor-workspace"
                  >
                    <CloverPaymentIntegration api={vendor!.pos!} embedded />
                  </SettingsSection>
                </>
              )}
            </>
          )}
          {view === 'pos' && management && !POS_SETTINGS_ENABLED && (
            <SettingsPanel icon="shopping-cart" title="POS is coming later">
              <p className="settings-note settings-soon-note">
                In-person checkout settings will be available when POS launches.
              </p>
            </SettingsPanel>
          )}
          {view === 'pos' && management && POS_SETTINGS_ENABLED && (
            <SettingsSection
              defaultOpen
              icon="shopping-cart"
              title="POS connections"
              description="Point-of-sale providers and the connections that observe your inventory."
              module="management-workspace"
            >
              <Pos service={management} vendor={vendor} />
            </SettingsSection>
          )}
          {view === 'integrations' && management && (
            <SettingsSection
              icon="plug"
              title="Provider readiness"
              defaultOpen
              module="management-workspace"
            >
              <PlatformIntegrations service={management} />
              <p className="settings-note">
                Provider secrets and production deployment settings are
                configured outside product administration. Platform pricing and
                access policies have purpose-specific catalog workflows.
              </p>
              <div>
                <SettingsLink
                  to="/platform/billing/policies"
                  appearance="button"
                >
                  Manage subscription access policies
                </SettingsLink>
              </div>
            </SettingsSection>
          )}
          {view === 'assistant' &&
            connection &&
            (scope === 'VENDOR' || scope === 'MARKET') && (
              <>
                <AssistantBusinessSettings
                  key={`${scope}:${connection.channelToken}`}
                  connection={connection}
                />
                <AssistantActivity
                  key={`activity:${scope}:${connection.channelToken}`}
                  connection={connection}
                />
              </>
            )}
          {!views.length && (
            <EmptyState title="Settings unavailable">
              <p>Your account has no settings available here.</p>
            </EmptyState>
          )}
        </div>
      </SettingsSectionsProvider>
    </WorkspaceFrame>
  );
}
