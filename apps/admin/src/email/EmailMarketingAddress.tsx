import { useId, useState } from 'react';
import {
  safeError,
  type EmailCampaignApi,
  type MarketingAddress,
} from '@market/api';
import { Alert, Dialog, Field, Input, CheckboxOption } from '@market/ui';
import { FarmstandButton, FarmstandSelect } from '@market/ui/farmstand';
import { SettingsPanel } from '../settings/SettingsPanel';
import { ReadState, useRead } from '../vendor/common';

const fields: Record<Exclude<keyof MarketingAddress, 'kind'>, string> = {
  line1: 'Address or mailbox line',
  line2: 'Address line 2 (optional)',
  city: 'City',
  region: 'State or region',
  postalCode: 'Postal code',
  country: 'Country',
};
const initial: MarketingAddress = {
  kind: 'STREET',
  line1: '',
  line2: '',
  city: '',
  region: '',
  postalCode: '',
  country: '',
};

export function EmailMarketingAddress({
  api,
  senderReady,
}: {
  api: EmailCampaignApi;
  senderReady: boolean;
}) {
  const query = useRead('marketing-mailing-address', api.settings);
  const [draft, setDraft] = useState<MarketingAddress>();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const id = useId();
  const settings = query.data;
  const current = draft ?? settings?.address ?? initial;
  const change = (fields: Partial<MarketingAddress>) => {
    setDraft((value) => ({ ...(value ?? current), ...fields }));
    setConfirmed(false);
    setSaved('');
  };
  async function save(address: MarketingAddress | null) {
    if (!settings || pending) return;
    setError('');
    setSaved('');
    setPending(true);
    try {
      await api.saveAddress(settings.revision, address, confirmed);
      setDraft(undefined);
      setConfirmed(false);
      setRemoveOpen(false);
      setSaved(
        address
          ? 'Marketing mailing address saved.'
          : 'Marketing mailing address removed.',
      );
      query.refresh();
    } catch (e) {
      setError(safeError(e).message);
      setRemoveOpen(false);
    } finally {
      setPending(false);
    }
  }
  return (
    <SettingsPanel icon="inbox" title="Marketing mailing address">
      <p className="settings-note">
        Enter the business address that can appear publicly in every marketing
        email. Use a business street address, registered PO box or registered
        private mailbox.
      </p>
      <ReadState
        {...query}
        retry={query.refresh}
        skeleton="spinner"
        label="Loading marketing mailing address"
      />
      {error && <Alert severity="error">{error}</Alert>}
      {saved && <Alert severity="success">{saved}</Alert>}
      {settings && (
        <>
          {!settings.address && (
            <Alert severity="warning">
              Confirm a mailing address to enable marketing email.
            </Alert>
          )}
          {!senderReady && (
            <Alert severity="warning">
              Save an active business sender to enable marketing email.
            </Alert>
          )}
          {!settings.deliveryConfigured && (
            <Alert severity="warning">
              Marketing delivery is unavailable in this environment.
            </Alert>
          )}
          <form
            className="email-settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save(current);
            }}
          >
            <Field id={id + '-kind'} label="Address type">
              <FarmstandSelect
                id={id + '-kind'}
                value={current.kind}
                disabled={pending}
                onChange={(event) =>
                  change({
                    kind: event.target.value as MarketingAddress['kind'],
                  })
                }
              >
                <option value="STREET">Business street address</option>
                <option value="PO_BOX">Registered PO box</option>
                <option value="PRIVATE_MAILBOX">
                  Registered private mailbox
                </option>
              </FarmstandSelect>
            </Field>
            {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
              <Field key={key} id={id + '-' + key} label={fields[key]}>
                <Input
                  id={id + '-' + key}
                  value={current[key]}
                  required={key !== 'line2'}
                  disabled={pending}
                  onChange={(event) => change({ [key]: event.target.value })}
                  maxLength={key === 'postalCode' ? 24 : 120}
                />
              </Field>
            ))}
            <CheckboxOption
              long
              checked={confirmed}
              required
              disabled={pending}
              onChange={(event) => setConfirmed(event.target.checked)}
            >
              I confirm that this address can appear publicly in this business’s
              marketing emails.
            </CheckboxOption>
            <div className="email-settings-actions">
              <FarmstandButton type="submit" disabled={pending || !confirmed}>
                Save mailing address
              </FarmstandButton>
              {settings.address && (
                <FarmstandButton
                  type="button"
                  variant="tertiary"
                  disabled={pending}
                  onClick={() => setRemoveOpen(true)}
                >
                  Remove mailing address
                </FarmstandButton>
              )}
            </div>
          </form>
          <Dialog
            open={removeOpen}
            title="Remove marketing mailing address"
            busy={pending}
            onClose={() => setRemoveOpen(false)}
            actions={
              <FarmstandButton
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => void save(null)}
              >
                Remove address
              </FarmstandButton>
            }
          >
            <p>
              Marketing email will require a newly confirmed mailing address
              before delivery.
            </p>
          </Dialog>
        </>
      )}
    </SettingsPanel>
  );
}
