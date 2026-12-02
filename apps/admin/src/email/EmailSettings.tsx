import { useEffect, useMemo, useState } from 'react';
import {
  createBusinessEmailSenderApi,
  type EmailCampaignApi,
  safeError,
  type PrefixStatus,
  type SenderCommand,
  type SenderResult,
} from '@market/api';
import { Alert, Badge, Dialog, Field, Input } from '@market/ui';
import { FarmstandButton as Button } from '@market/ui/farmstand';
import { SettingsPanel } from '../settings/SettingsPanel';
import { ReadState, useRead } from '../vendor/common';
import { EmailMarketingAddress } from './EmailMarketingAddress';
import '../settings/settings-workspace.css';
import './email-settings.css';

const errors: Record<
  Exclude<SenderResult, 'SAVED' | 'CAPTURED' | 'ACCEPTED' | 'VERIFIED'>,
  string
> = {
  PREFIX_INVALID:
    'Use up to 48 letters, numbers and hyphens. Start and end with a letter or number.',
  PREFIX_UNAVAILABLE: 'This sender address is unavailable.',
  SENDER_UNAVAILABLE: 'Business sending is unavailable for these settings.',
  CAPTURE_UNCONFIRMED:
    'Mailpit did not confirm the message. Check the inbox before trying again.',
  DELIVERY_UNCONFIRMED:
    'Email delivery is unconfirmed. Check the reply address inbox before trying again.',
  SETTINGS_CHANGED:
    'The saved settings changed. Review the current values and try again.',
  DISPLAY_NAME_INVALID:
    'Enter a business name of up to 80 characters. Farmerlane and system names are reserved.',
  RATE_LIMITED: 'You have reached a sending limit. Wait before trying again.',
  VERIFICATION_INVALID:
    'This verification link is invalid or expired. Request a new link in Email settings.',
  REPLY_TO_INVALID:
    'Enter a valid email address that differs from the verified address.',
  TEST_RECIPIENT_REQUIRED:
    'Verify a business Reply-To address or your account email to send a test.',
};

type FeedbackArea = 'sender' | 'reply' | 'test' | 'confirmation' | 'removal';

function capabilityFromHash() {
  return (
    /^#confirm-reply-to=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ??
    null
  );
}

function clearCapabilityHash() {
  if (capabilityFromHash())
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    );
}

export function EmailSettings({
  connection,
  campaigns,
}: {
  connection: Parameters<typeof createBusinessEmailSenderApi>[0];
  campaigns: EmailCampaignApi;
}) {
  const { endpoint, channelToken, onAuthorityFailure } = connection;
  const api = useMemo(
    () =>
      createBusinessEmailSenderApi({
        endpoint,
        channelToken,
        onAuthorityFailure,
      }),
    [endpoint, channelToken, onAuthorityFailure],
  );
  const query = useRead(
    `business-email-sender:${channelToken}`,
    api.settings,
    true,
    { retainPreviousData: true },
  );
  const settings = query.data;
  const [draft, setDraft] = useState<{
    displayName: string;
    prefix: string;
  } | null>(null);
  const [addressDraft, setAddressDraft] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<{
    prefix: string;
    result: PrefixStatus;
  } | null>(null);
  const [pending, setPending] = useState<SenderCommand['action']>();
  const [capability, setCapability] = useState(capabilityFromHash);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    area: FeedbackArea;
    error: boolean;
    text: string;
  }>();
  useEffect(() => {
    clearCapabilityHash();
    const update = () => {
      const token = capabilityFromHash();
      if (token) {
        setCapability(token);
        setFeedback(undefined);
        clearCapabilityHash();
      }
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  async function run(input: SenderCommand) {
    const area: FeedbackArea =
      input.action === 'SAVE'
        ? 'sender'
        : input.action === 'TEST'
          ? 'test'
          : input.action === 'CONFIRM'
            ? 'confirmation'
            : input.action === 'REMOVE'
              ? 'removal'
              : 'reply';
    setPending(input.action);
    setFeedback(undefined);
    try {
      const code = await api.update(input);
      if (
        code === 'SAVED' ||
        code === 'VERIFIED' ||
        code === 'CAPTURED' ||
        code === 'ACCEPTED'
      ) {
        if (input.action === 'SAVE') setDraft(null);
        if (input.action === 'VERIFY') setAddressDraft(null);
        if (input.action === 'REMOVE') setRemoveOpen(false);
        if (input.action === 'CONFIRM') setCapability(null);
        setFeedback({
          area: area === 'confirmation' || area === 'removal' ? 'reply' : area,
          error: false,
          text:
            code === 'VERIFIED'
              ? 'Reply-To address verified.'
              : code === 'ACCEPTED'
                ? 'Verification email submitted. Check the reply address inbox.'
                : code === 'CAPTURED'
                  ? input.action === 'TEST'
                    ? 'Test email captured in Mailpit.'
                    : 'Verification email captured in Mailpit.'
                  : input.action === 'CANCEL'
                    ? 'Pending verification cancelled.'
                    : input.action === 'REMOVE'
                      ? 'Reply-To address removed.'
                      : 'Sender settings saved.',
        });
      } else {
        setFeedback({ area, error: true, text: errors[code] });
      }
      if (
        input.action !== 'TEST' &&
        [
          'SAVED',
          'VERIFIED',
          'CAPTURED',
          'ACCEPTED',
          'CAPTURE_UNCONFIRMED',
          'DELIVERY_UNCONFIRMED',
          'SETTINGS_CHANGED',
        ].includes(code)
      )
        query.refresh();
    } catch (error) {
      setFeedback({ area, error: true, text: safeError(error).message });
      if (input.action !== 'TEST') query.refresh();
    } finally {
      setPending(undefined);
    }
  }

  async function checkPrefix(prefix: string) {
    setChecking(true);
    setChecked(null);
    setFeedback(undefined);
    try {
      setChecked({ prefix, result: await api.prefixStatus(prefix) });
    } catch (error) {
      setFeedback({
        area: 'sender',
        error: true,
        text: safeError(error).message,
      });
    } finally {
      setChecking(false);
    }
  }

  const savedName =
    settings?.displayName ?? settings?.suggestedDisplayName ?? '';
  const savedPrefix = settings?.prefix ?? settings?.suggestedPrefix ?? '';
  const displayName = draft?.displayName ?? savedName;
  const prefix = draft?.prefix ?? savedPrefix;
  const dirty =
    displayName !== settings?.displayName ||
    prefix.toLowerCase() !== settings.prefix;
  const replyTo =
    addressDraft ??
    (settings?.verifiedReplyTo || settings?.pendingReplyTo
      ? ''
      : (settings?.suggestedReplyTo ?? ''));
  const working = !!pending || query.loading;
  const locked = working || checking;
  const canEdit = !!settings?.domain && settings.status !== 'SUSPENDED';
  const showCheck = checked?.prefix === prefix ? checked.result : undefined;
  const banner = (area: FeedbackArea) =>
    feedback?.area === area && (
      <Alert
        severity={feedback.error ? 'error' : 'success'}
        role={feedback.error ? 'alert' : 'status'}
      >
        {feedback.text}
      </Alert>
    );

  return (
    <>
      <ReadState
        {...query}
        loading={!settings && query.loading}
        retry={query.refresh}
        skeleton="detail"
        label="Loading email settings"
      />
      {settings && (
        <>
          <SettingsPanel icon="settings" title="Sender identity">
            <p className="settings-note">
              Your Farmerlane address sends email only. To receive replies,
              verify an address with an inbox you can access.
            </p>
            {!canEdit && (
              <Alert>
                Business sender configuration is currently unavailable.
              </Alert>
            )}
            {settings.fromAddress && (
              <div className="email-sender-preview">
                <span className="settings-note">
                  {settings.status === 'ACTIVE'
                    ? 'Active sender'
                    : 'Saved sender'}
                </span>
                <strong>
                  {settings.displayName} &lt;{settings.fromAddress}&gt;
                </strong>
              </div>
            )}
            {settings.domain && (
              <form
                className="email-settings-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run({
                    action: 'SAVE',
                    revision: settings.revision,
                    prefix,
                    displayName,
                  });
                }}
              >
                <Field id="sender-display-name" label="Sender display name">
                  <Input
                    id="sender-display-name"
                    name="displayName"
                    maxLength={80}
                    required
                    disabled={!canEdit || locked}
                    value={displayName}
                    onChange={(event) =>
                      setDraft({ displayName: event.target.value, prefix })
                    }
                  />
                </Field>
                <Field id="sender-prefix" label="Email prefix">
                  <div className="email-prefix">
                    <Input
                      id="sender-prefix"
                      name="prefix"
                      maxLength={48}
                      required
                      disabled={!canEdit || locked}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby="sender-prefix-suffix sender-prefix-hint"
                      value={prefix}
                      onChange={(event) => {
                        setDraft({ displayName, prefix: event.target.value });
                        setChecked(null);
                      }}
                    />
                    <span id="sender-prefix-suffix">@{settings.domain}</span>
                  </div>
                  <p id="sender-prefix-hint" className="settings-note">
                    Use letters, numbers and hyphens. Start and end with a
                    letter or number.
                  </p>
                </Field>
                {showCheck && (
                  <Alert
                    severity={showCheck === 'AVAILABLE' ? 'success' : 'error'}
                  >
                    {showCheck === 'AVAILABLE'
                      ? 'This sender address is available.'
                      : errors[showCheck]}
                  </Alert>
                )}
                {dirty && displayName.trim() && prefix && (
                  <div className="email-sender-preview">
                    <span className="settings-note">Unsaved preview</span>
                    <strong>
                      {displayName} &lt;{prefix.toLowerCase()}@{settings.domain}
                      &gt;
                    </strong>
                  </div>
                )}
                <div className="email-settings-actions">
                  <Button
                    type="submit"
                    disabled={
                      !canEdit ||
                      locked ||
                      (!dirty && settings.status === 'ACTIVE')
                    }
                  >
                    {pending === 'SAVE' ? 'Saving…' : 'Save changes'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canEdit || locked || !prefix}
                    onClick={() => void checkPrefix(prefix)}
                  >
                    {checking ? 'Checking…' : 'Check availability'}
                  </Button>
                </div>
              </form>
            )}
            {banner('sender')}
          </SettingsPanel>
          <SettingsPanel icon="shield-check" title="Reply-To address">
            <p className="settings-note">
              Replies go to your verified address. It stays in use until you
              verify a replacement or remove it.
            </p>
            {settings.verifiedReplyTo && (
              <div className="email-settings-actions">
                <strong className="email-settings-address">
                  {settings.verifiedReplyTo}
                </strong>
                <Badge tone="success">Verified</Badge>
                <Button
                  type="button"
                  variant="tertiary"
                  disabled={locked}
                  onClick={() => {
                    setFeedback(undefined);
                    setRemoveOpen(true);
                  }}
                >
                  Remove address
                </Button>
              </div>
            )}
            {settings.pendingReplyTo && (
              <div className="email-settings-actions">
                <strong className="email-settings-address">
                  {settings.pendingReplyTo}
                </strong>
                <Badge tone="warning">
                  {settings.replyToStatus === 'EXPIRED'
                    ? 'Verification expired'
                    : 'Verification pending'}
                </Badge>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={locked || !settings.verificationAvailable}
                  onClick={() =>
                    void run({ action: 'RESEND', revision: settings.revision })
                  }
                >
                  {pending === 'RESEND' ? 'Sending…' : 'Resend'}
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  disabled={locked}
                  onClick={() =>
                    void run({ action: 'CANCEL', revision: settings.revision })
                  }
                >
                  {pending === 'CANCEL' ? 'Cancelling…' : 'Cancel verification'}
                </Button>
              </div>
            )}
            {settings.replyToStatus === 'PENDING' && (
              <p className="settings-note">
                Open the verification email and confirm the address. The link
                expires after 30 minutes.
              </p>
            )}
            {settings.verificationAvailable ? (
              <form
                className="email-settings-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run({
                    action: 'VERIFY',
                    revision: settings.revision,
                    address: replyTo,
                  });
                }}
              >
                <Field
                  id="sender-reply-to"
                  label={
                    settings.verifiedReplyTo || settings.pendingReplyTo
                      ? 'New reply address'
                      : 'Email address for replies'
                  }
                >
                  <Input
                    id="sender-reply-to"
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    value={replyTo}
                    disabled={locked}
                    onChange={(event) => setAddressDraft(event.target.value)}
                  />
                </Field>
                <div className="email-settings-actions">
                  <Button type="submit" disabled={locked || !replyTo}>
                    {pending === 'VERIFY' ? 'Sending…' : 'Verify address'}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="settings-note">
                {settings.status === 'UNCONFIGURED'
                  ? 'Save your sender first to verify a reply address.'
                  : 'Verification is currently unavailable.'}
              </p>
            )}
            {banner('reply')}
          </SettingsPanel>
          <EmailMarketingAddress
            api={campaigns}
            senderReady={settings.status === 'ACTIVE'}
          />
          <SettingsPanel icon="inbox" title="Test email">
            <p className="settings-note">
              {settings.testRecipient ? (
                <>
                  Mailpit will capture a test to{' '}
                  <strong className="email-settings-address">
                    {settings.testRecipient}
                  </strong>{' '}
                  using your active sender.
                </>
              ) : (
                'Test email uses Mailpit capture and requires a saved sender and a verified reply or account address.'
              )}
            </p>
            <Button
              type="button"
              variant="secondary"
              disabled={locked || !settings.testRecipient}
              onClick={() =>
                void run({ action: 'TEST', revision: settings.revision })
              }
            >
              {pending === 'TEST' ? 'Sending…' : 'Send test email'}
            </Button>
            {banner('test')}
          </SettingsPanel>
          <Dialog
            open={!!capability}
            size="standard"
            title="Confirm reply address"
            busy={pending === 'CONFIRM'}
            onClose={() => {
              setCapability(null);
              setFeedback(undefined);
            }}
            actions={
              <Button
                type="button"
                disabled={locked || !capability}
                onClick={() =>
                  capability && void run({ action: 'CONFIRM', capability })
                }
              >
                {pending === 'CONFIRM' ? 'Confirming…' : 'Confirm address'}
              </Button>
            }
          >
            <p>
              {settings.pendingReplyTo ? (
                <>
                  Use{' '}
                  <strong className="email-settings-address">
                    {settings.pendingReplyTo}
                  </strong>{' '}
                  for this business’s email replies.
                </>
              ) : (
                'This verification link only works for the business and address that requested it.'
              )}
            </p>
            {banner('confirmation')}
          </Dialog>
          <Dialog
            open={removeOpen}
            size="standard"
            title="Remove reply address"
            busy={pending === 'REMOVE'}
            onClose={() => {
              setRemoveOpen(false);
              setFeedback(undefined);
            }}
            actions={
              <Button
                type="button"
                variant="destructive"
                disabled={locked}
                onClick={() =>
                  void run({ action: 'REMOVE', revision: settings.revision })
                }
              >
                {pending === 'REMOVE' ? 'Removing…' : 'Remove address'}
              </Button>
            }
          >
            <p>
              New emails will omit the Reply-To address. Any pending
              verification will be cancelled.
            </p>
            {banner('removal')}
          </Dialog>
        </>
      )}
    </>
  );
}
