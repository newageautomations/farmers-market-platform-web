import { lazy, Suspense, useMemo, useSyncExternalStore } from 'react';
import {
  emailHref,
  emailViewAllowed,
  type AdminContext,
  type EmailView,
} from '@market/admin-core';
import {
  createBusinessEmailActivityApi,
  createBusinessEmailCreditsApi,
  createEmailAudienceApi,
  createEmailAutomationApi,
  createEmailCampaignApi,
  createEmailTemplateApi,
  createMarketContactApi,
  createVendorContactApi,
} from '@market/api';
import { WorkspaceFrame, type WorkspaceTab } from '../WorkspaceFrame';
import { EmailActivity } from './EmailActivity';
import { EmailAutomations } from './EmailAutomations';
import { EmailAudience } from './EmailAudience';
import { EmailCampaigns } from './EmailCampaigns';
import { DirectEmailView } from './DirectEmail';
import { createDirectEmailHost } from './direct-email-host';
import { ContactSubmissions } from '../vendor/contact-submissions';
import { EmailCreditPurchases } from './EmailCreditPurchases';
import { EmailOverview } from './EmailOverview';
import { EmailSettings } from './EmailSettings';
import { EmailTemplates } from './EmailTemplates';
import './email-workspace.css';
import { LoadingSkeleton } from '@market/ui';

// The full-screen template editor loads only when opened.
const EmailTemplateEditor = lazy(() =>
  import('./EmailTemplateEditor').then((module) => ({
    default: module.EmailTemplateEditor,
  })),
);
const listen = (callback: () => void) => {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
};
const search = () => window.location.search;

const tabs: Omit<WorkspaceTab<EmailView>, 'href'>[] = [
  { value: 'overview', label: 'Overview', icon: 'chart-column' },
  { value: 'campaigns', label: 'Bulk', icon: 'inbox' },
  { value: 'direct', label: 'Direct', icon: 'user-round' },
  { value: 'messages', label: 'Website messages', icon: 'inbox' },
  { value: 'automations', label: 'Automations', icon: 'clock' },
  { value: 'audience', label: 'Audience', icon: 'user-round' },
  { value: 'templates', label: 'Templates', icon: 'palette' },
  { value: 'activity', label: 'Activity', icon: 'clipboard-list' },
  { value: 'credits', label: 'Credits', icon: 'credit-card' },
  { value: 'settings', label: 'Settings', icon: 'settings' },
];

export function EmailWorkspace({
  context,
  view,
  navigate,
  connection,
}: {
  context: AdminContext;
  view: EmailView;
  navigate: (href: string) => void;
  connection: Parameters<typeof createBusinessEmailActivityApi>[0];
}) {
  const { endpoint, channelToken, onAuthorityFailure } = connection;
  const api = useMemo(
    () =>
      createBusinessEmailActivityApi({
        endpoint,
        channelToken,
        onAuthorityFailure,
      }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const credits = useMemo(
    () =>
      createBusinessEmailCreditsApi({
        endpoint,
        channelToken,
        onAuthorityFailure,
      }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const href = (next: EmailView) => emailHref(context.scope, next);
  const automations = useMemo(
    () =>
      createEmailAutomationApi({ endpoint, channelToken, onAuthorityFailure }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const audience = useMemo(
    () =>
      createEmailAudienceApi({ endpoint, channelToken, onAuthorityFailure }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const campaigns = useMemo(
    () =>
      createEmailCampaignApi({ endpoint, channelToken, onAuthorityFailure }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const templates = useMemo(
    () =>
      createEmailTemplateApi({ endpoint, channelToken, onAuthorityFailure }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const direct = useMemo(
    () =>
      createDirectEmailHost(context, {
        endpoint,
        channelToken,
        onAuthorityFailure,
      }),
    [context, endpoint, channelToken, onAuthorityFailure],
  );
  // The website message inbox, which lives only here.
  const messages = useMemo(
    () =>
      (context.scope === 'MARKET'
        ? createMarketContactApi
        : createVendorContactApi)({ endpoint, channelToken }),
    [context.scope, endpoint, channelToken],
  );
  const activityHref = emailViewAllowed(context, 'activity')
    ? href('activity')
    : undefined;
  // Every email page shows the same menu, limited only by permissions.
  const available = tabs.filter(({ value }) =>
    emailViewAllowed(context, value),
  );
  const queryString = useSyncExternalStore(listen, search);
  const editing =
    view === 'templates' ? new URLSearchParams(queryString).get('edit') : null;
  // The editor is fixed to the viewport, so it is mounted outside the animated workspace frame.
  if (editing)
    return (
      <Suspense
        fallback={
          <LoadingSkeleton variant="detail" label="Loading email editor" />
        }
      >
        <EmailTemplateEditor
          key={editing}
          api={templates}
          templateKey={editing}
          exitHref={href('templates')}
          navigate={navigate}
        />
      </Suspense>
    );
  return (
    <WorkspaceFrame
      icon="inbox"
      title={
        view === 'settings'
          ? 'Email settings'
          : view === 'audience'
            ? 'Email audience'
            : view === 'campaigns'
              ? 'Bulk email'
              : view === 'direct'
                ? 'Direct email'
                : view === 'messages'
                  ? 'Website messages'
                  : view === 'templates'
                    ? 'Email templates'
                    : view === 'credits'
                      ? 'Email credits'
                      : 'Email'
      }
      description={
        view === 'settings'
          ? 'Choose the sender and reply address for your business emails.'
          : view === 'automations'
            ? 'Configure and track scheduled business emails.'
            : view === 'campaigns'
              ? 'Draft, schedule and track one-time marketing emails.'
              : view === 'direct'
                ? 'Write to one person at a time and see whether your message was delivered.'
                : view === 'messages'
                  ? 'Read and answer messages sent through your website\u2019s Contact page.'
                  : view === 'audience'
                    ? 'Browse contacts, review email preferences and save audience segments.'
                    : view === 'templates'
                      ? 'Choose your email theme and branding, and customize individual emails.'
                      : view === 'credits'
                        ? 'Review your allowance, email usage and credit purchases.'
                        : 'Track the emails sent by your business and review their delivery status.'
      }
      menuLabel="Email"
      tabs={available.map((tab) => ({ ...tab, href: href(tab.value) }))}
      value={view}
      onChange={(next) => navigate(href(next))}
      className={`farmstand-controls ${view === 'settings' ? 'email-settings' : 'email-workspace'}`}
    >
      {view === 'settings' ? (
        <EmailSettings connection={connection} campaigns={campaigns} />
      ) : view === 'campaigns' ? (
        <EmailCampaigns
          key={String(channelToken)}
          api={campaigns}
          audience={audience}
          href={href('campaigns')}
          activityHref={activityHref}
          navigate={navigate}
          templates={
            emailViewAllowed(context, 'templates') ? templates : undefined
          }
          templatesHref={
            emailViewAllowed(context, 'templates')
              ? href('templates')
              : undefined
          }
        />
      ) : view === 'direct' ? (
        direct && <DirectEmailView key={String(channelToken)} host={direct} />
      ) : view === 'messages' ? (
        <ContactSubmissions key={String(channelToken)} api={messages} />
      ) : view === 'automations' ? (
        <EmailAutomations
          api={automations}
          href={href('automations')}
          activityHref={activityHref}
          navigate={navigate}
          templatesHref={
            emailViewAllowed(context, 'templates')
              ? href('templates')
              : undefined
          }
        />
      ) : view === 'templates' ? (
        <EmailTemplates
          key={String(channelToken)}
          api={templates}
          href={href('templates')}
          navigate={navigate}
        />
      ) : view === 'audience' ? (
        <EmailAudience key={String(channelToken)} api={audience} />
      ) : view === 'credits' ? (
        <EmailCreditPurchases
          key={String(channelToken)}
          api={credits}
          queryString={queryString}
          activityHref={activityHref}
        />
      ) : view === 'overview' ? (
        <EmailOverview
          api={api}
          activityHref={href('activity')}
          navigate={navigate}
          credits={emailViewAllowed(context, 'credits') ? credits : undefined}
        />
      ) : (
        <EmailActivity api={api} automationHref={href('automations')} />
      )}
    </WorkspaceFrame>
  );
}
