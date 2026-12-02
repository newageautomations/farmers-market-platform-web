import { Card, Input } from '@market/ui';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import {
  AppError,
  safeError,
  type CommunicationPurpose,
  type CommunicationSettings,
} from '@market/api';
import { Alert, Button, ErrorState } from '@market/ui';
import { shopCall } from './shop-client';
import './communication-preferences.css';
const labels: Record<CommunicationPurpose, string> = {
  PREORDER_WINDOW_OPEN: 'Preorder window updates',
  RESTOCK: 'Restock updates',
  VENDOR_ANNOUNCEMENT: 'Vendor announcements',
  MARKET_ANNOUNCEMENT: 'Market announcements',
  APPLICATION_OPPORTUNITY: 'Vendor application opportunities',
  LOYALTY_NOTIFICATION: 'Loyalty notifications',
  PURCHASE_REMINDER: 'Purchase reminders',
  SALES_AND_PROMOTIONS: 'Sales and promotions',
};
function consentNotice(
  purpose: CommunicationPurpose,
  name: string,
  medium: 'EMAIL' | 'SMS',
) {
  switch (purpose) {
    case 'APPLICATION_OPPORTUNITY':
      return `I agree to receive emails from ${name} about newly available vendor applications and opportunities to participate.`;
    case 'LOYALTY_NOTIFICATION':
      return `I agree to receive emails from ${name} about available loyalty rewards, reward progress, reward reminders, and offers related to my participation in its loyalty program.`;
    case 'SALES_AND_PROMOTIONS':
      return `I agree to receive emails from ${name} about product sales, discounts, special offers and other promotional opportunities.`;
    case 'PURCHASE_REMINDER':
      return `I agree to receive emails from ${name} reminding me about products I previously purchased that may be available to purchase again.`;
    default:
      return `I agree to receive ${labels[purpose].toLowerCase()} from ${name} by ${medium === 'EMAIL' ? 'email' : 'SMS'}.`;
  }
}

export default function CommunicationPreferences({
  storefrontId,
  initial,
  purpose,
}: {
  storefrontId: string;
  initial: CommunicationSettings;
  purpose?: CommunicationPurpose;
}) {
  const [state, setState] = useState(initial),
    [pending, setPending] = useState(false),
    [error, setError] = useState<AppError | null>(null),
    [confirmed, setConfirmed] = useState(false);
  const generation = useRef(0),
    busy = useRef(false);
  useEffect(() => {
    const token = ++generation.current;
    return () => {
      generation.current = token + 1;
    };
  }, [storefrontId]);
  async function change(
    event: SubmitEvent<HTMLFormElement>,
    preference: CommunicationSettings['preferences'][number],
  ) {
    event.preventDefault();
    if (busy.current) return;
    const withdraw =
      preference.status === 'SUBSCRIBED' && !preference.renewalRequired;
    if (
      !withdraw &&
      new FormData(event.currentTarget).get('explicitConsent') !== 'on'
    )
      return;
    const request = generation.current;
    busy.current = true;
    setPending(true);
    setError(null);
    setConfirmed(false);
    try {
      await shopCall(storefrontId, 'communication-change', {
        medium: preference.medium,
        purpose: preference.purpose,
        subscribed: !withdraw,
        noticeVersion: state.noticeVersion ?? '',
      });
      const current = await shopCall<CommunicationSettings>(
        storefrontId,
        'communication-settings',
      );
      if (generation.current === request) {
        setState(current);
        setConfirmed(true);
      }
    } catch (e) {
      if (generation.current === request) setError(safeError(e));
    } finally {
      busy.current = false;
      if (generation.current === request) setPending(false);
    }
  }
  return (
    <>
      <p>
        {purpose
          ? `Email preferences for ${state.displayName}.`
          : `Preferences for ${state.displayName}. Your verified shared account owns these choices. Email, SMS and each purpose are independent.`}
      </p>
      {!purpose && (
        <p>
          Required transaction messages are managed separately from marketing
          preferences.
        </p>
      )}
      {error && <ErrorState error={error} />}{' '}
      {confirmed && <Alert severity="success">Preference saved.</Alert>}
      <div className="preference-grid">
        {state.preferences
          .filter((p) => !purpose || p.purpose === purpose)
          .map((p) => {
            const key = `${p.medium}-${p.purpose}`,
              withdraw = p.status === 'SUBSCRIBED' && !p.renewalRequired;
            return (
              <Card
                as="section"
                spacing="contained"
                id={
                  p.purpose === 'LOYALTY_NOTIFICATION'
                    ? 'loyalty-notification'
                    : undefined
                }
                key={`${key}:${p.version}`}
              >
                <h2 className="ui-section-title-consumer">
                  {labels[p.purpose]}
                </h2>
                <p>
                  {p.medium === 'EMAIL' ? 'Email' : 'SMS'} ·{' '}
                  {p.renewalRequired
                    ? 'Consent needs renewal'
                    : p.status === 'SUBSCRIBED'
                      ? 'Subscribed'
                      : p.version > 0
                        ? 'Unsubscribed'
                        : 'Not subscribed'}
                </p>
                {!p.grantAvailable && (
                  <p>
                    {p.unavailableReason === 'VENDOR_OWNERSHIP_REQUIRED'
                      ? 'Application opportunity subscriptions are available to Vendor owners.'
                      : p.unavailableReason === 'VERIFIED_CONTACT_REQUIRED'
                        ? 'Verify your account email to subscribe.'
                        : p.unavailableReason ===
                            'COMMUNICATION_RELATIONSHIP_REQUIRED'
                          ? 'This preference requires an applicable relationship with this business.'
                          : p.medium === 'SMS'
                            ? 'SMS is unavailable until an approved verified destination policy is configured.'
                            : 'Consent policy is not configured.'}
                  </p>
                )}
                <form onSubmit={(e) => void change(e, p)} aria-busy={pending}>
                  <fieldset disabled={pending}>
                    {!withdraw && p.grantAvailable && (
                      <label>
                        <Input
                          type="checkbox"
                          name="explicitConsent"
                          required
                        />{' '}
                        {consentNotice(p.purpose, state.displayName, p.medium)}{' '}
                        Notice {state.noticeVersion}.
                      </label>
                    )}
                    <Button
                      type="submit"
                      disabled={pending || (!withdraw && !p.grantAvailable)}
                    >
                      {withdraw
                        ? p.purpose === 'APPLICATION_OPPORTUNITY'
                          ? 'Unsubscribe'
                          : 'Withdraw preference'
                        : p.renewalRequired
                          ? 'Renew consent'
                          : p.purpose === 'APPLICATION_OPPORTUNITY'
                            ? 'Subscribe'
                            : 'Grant preference'}
                    </Button>
                  </fieldset>
                </form>
                {p.renewalRequired && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void change(e, { ...p, renewalRequired: false });
                    }}
                  >
                    <Button type="submit" disabled={pending}>
                      Withdraw preference
                    </Button>
                  </form>
                )}
              </Card>
            );
          })}
      </div>
    </>
  );
}
