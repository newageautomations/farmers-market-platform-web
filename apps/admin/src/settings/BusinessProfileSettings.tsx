import {
  useCallback,
  useId,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  createBusinessProfileApi,
  safeError,
  type AppError,
  type BusinessDetailsInput,
  type BusinessProfile,
  type BusinessProfileApi,
} from '@market/api';
import {
  Alert,
  Dialog,
  ErrorState,
  Field,
  formatPublicPhone,
  Input,
  PhoneInput,
  Textarea,
} from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { ReadState, useRead } from '../vendor/common';
import { SettingsLink } from './SettingsPanel';
import { SettingsSection } from './SettingsSection';
import './providers.css';

const maxDescription = 1000;
const nameWaitMs = 30 * 24 * 60 * 60 * 1000;
const nameRule =
  'Use 2 to 200 characters with at least one letter or number, and without < > or @.';
/** Someone else saved first, or the name changed since this page loaded. */
const reloadCodes = ['BUSINESS_PROFILE_STALE', 'BUSINESS_NAME_CHANGE_TOO_SOON'];

const day = (value: string | number) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'long' });
/** The name as the server stores it. */
const normalizeName = (value: string) =>
  value.normalize('NFC').trim().replace(/\s+/gu, ' ');
/** Same rule as the server's `businessName`; the server alone knows the reserved names. */
const validName = (name: string) =>
  name.length >= 2 &&
  name.length <= 200 &&
  /[\p{L}\p{N}]/u.test(name) &&
  !/[<>@\p{C}\p{Zl}\p{Zp}]/u.test(name);

interface PanelProps {
  api: BusinessProfileApi;
  profile: BusinessProfile;
  /** One save at a time: both panels send the same version. */
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSaved: (profile: BusinessProfile) => void;
  onReload: () => void;
}

/**
 * Settings, Profile: the business's own name, description and contact details, for Vendors and
 * Markets. The owner renames once every 30 days; the owner and administrators edit the rest.
 * Composes `SettingsPanel`, `Field`/`Input`/`Textarea`, `PhoneInput`, the shared `Dialog`,
 * `FarmstandButton`, `Alert`, the shared read states and the Settings `provider-facts` rows.
 * The backend authorizes every read and save.
 */
export function BusinessProfileSettings({
  connection,
  emailSettingsHref,
  paymentSettingsHref,
  onRenamed,
}: {
  connection: { endpoint: string; channelToken: string };
  /** Where the email sender name is changed, when this member may open it. */
  emailSettingsHref?: string;
  /** Where the Stripe account is opened, when this member may open it. */
  paymentSettingsHref?: string;
  /** Updates the business name shown around this page. */
  onRenamed?: (name: string) => void;
}) {
  const { endpoint, channelToken } = connection;
  const api = useMemo(
    () => createBusinessProfileApi({ endpoint, channelToken }),
    [endpoint, channelToken],
  );
  const read = useCallback(() => api.own(), [api]);
  const query = useRead('business-profile', read);
  // The profile returned by the last save replaces the read until the next reload.
  const [saved, setSaved] = useState<BusinessProfile>();
  const [busy, setBusy] = useState(false);
  const profile = saved ?? query.data;
  if (!profile)
    return (
      <ReadState
        skeleton="detail"
        label="Loading business profile"
        {...query}
        retry={query.refresh}
      />
    );
  const panel = {
    api,
    profile,
    busy,
    setBusy,
    onSaved: setSaved,
    onReload: () => {
      setSaved(undefined);
      query.refresh();
    },
  };
  return (
    <>
      <BusinessNamePanel
        {...panel}
        emailSettingsHref={emailSettingsHref}
        paymentSettingsHref={paymentSettingsHref}
        onRenamed={onRenamed}
      />
      <BusinessDetailsPanel {...panel} />
    </>
  );
}

function BusinessNamePanel({
  api,
  profile,
  busy,
  setBusy,
  onSaved,
  onReload,
  emailSettingsHref,
  paymentSettingsHref,
  onRenamed,
}: PanelProps & {
  emailSettingsHref?: string;
  paymentSettingsHref?: string;
  onRenamed?: (name: string) => void;
}) {
  const id = useId();
  const nameId = `${id}-name`;
  const helpId = `${id}-help`;
  const [draft, setDraft] = useState<string>();
  const [confirm, setConfirm] = useState<{ name: string; until: string }>();
  const [invalid, setInvalid] = useState<string>();
  const [error, setError] = useState<AppError>();
  const [renamed, setRenamed] = useState(false);
  const [saving, setSaving] = useState(false);
  const text = draft ?? profile.name;
  const name = normalizeName(text);
  const changed = name !== normalizeName(profile.name);
  const blockedUntil = profile.nameChangeAvailableAt;
  const reload = needsReload(error);

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !changed || reload) return;
    setError(undefined);
    if (!validName(name)) {
      setInvalid(nameRule);
      document.getElementById(nameId)?.focus();
      return;
    }
    setConfirm({ name, until: day(Date.now() + nameWaitMs) });
  };
  const rename = async () => {
    if (busy || !confirm) return;
    setBusy(true);
    setSaving(true);
    try {
      const next = await api.rename(confirm.name, profile.version);
      onSaved(next);
      setDraft(undefined);
      setRenamed(true);
      onRenamed?.(next.name);
    } catch (e) {
      const safe = safeError(e);
      if (
        ['BUSINESS_NAME_INVALID', 'BUSINESS_NAME_RESERVED'].includes(
          safe.code ?? '',
        )
      )
        setInvalid(safe.message);
      else setError(safe);
    } finally {
      setConfirm(undefined);
      setSaving(false);
      setBusy(false);
    }
  };

  return (
    <SettingsSection
      icon="store"
      title="Business name"
      description="Shown to customers, on your storefront and to the businesses you work with."
    >
      {profile.canRename && !blockedUntil ? (
        <form className="business-profile-form" onSubmit={review} noValidate>
          <Field id={nameId} label="Business name" error={invalid}>
            <Input
              id={nameId}
              name="businessName"
              autoComplete="organization"
              maxLength={200}
              value={text}
              disabled={busy}
              aria-invalid={!!invalid || undefined}
              aria-describedby={[helpId, invalid ? `${nameId}-error` : '']
                .filter(Boolean)
                .join(' ')}
              onChange={(event) => {
                setDraft(event.target.value);
                setInvalid(undefined);
                if (!reload) setError(undefined);
              }}
            />
          </Field>
          <p className="settings-note" id={helpId}>
            You can change your business name once every 30 days. Your web
            address stays the same.
          </p>
          {profile.webAddress && (
            <Facts rows={[['Web address', profile.webAddress]]} />
          )}
          <div className="ui-actions">
            <FarmstandButton
              type="submit"
              disabled={!changed || busy || reload}
              loading={saving}
            >
              {saving ? 'Saving' : 'Save'}
            </FarmstandButton>
          </div>
        </form>
      ) : (
        <>
          <Facts
            rows={[
              ['Business name', profile.name],
              ...(profile.webAddress
                ? ([['Web address', profile.webAddress]] as const)
                : []),
            ]}
          />
          <p className="settings-note">
            {profile.canRename && blockedUntil
              ? `You can change this again on ${day(blockedUntil)}.`
              : 'Only the owner can change the business name.'}
          </p>
        </>
      )}
      {renamed && (
        <Alert severity="success">
          <p>Business name saved.</p>
          <p>
            Your email sender name and Stripe account keep the old name.
            {emailSettingsHref && (
              <>
                {' '}
                Change the sender name in{' '}
                <SettingsLink to={emailSettingsHref}>
                  Email settings
                </SettingsLink>
                .
              </>
            )}
            {paymentSettingsHref && (
              <>
                {' '}
                Open your Stripe account from{' '}
                <SettingsLink to={paymentSettingsHref}>
                  Payments settings
                </SettingsLink>
                .
              </>
            )}
          </p>
        </Alert>
      )}
      <SaveError error={error} onReload={onReload} />
      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(undefined)}
        title="Change business name?"
        size="standard"
        busy={saving}
        actions={
          <>
            <FarmstandButton
              variant="secondary"
              disabled={saving}
              onClick={() => setConfirm(undefined)}
            >
              Cancel
            </FarmstandButton>
            <FarmstandButton loading={saving} onClick={() => void rename()}>
              {saving ? 'Saving' : 'Change name'}
            </FarmstandButton>
          </>
        }
      >
        {confirm && (
          <>
            <Facts
              rows={[
                ['Current name', profile.name],
                ['New name', confirm.name],
              ]}
            />
            <p>You can&apos;t change it again until {confirm.until}.</p>
          </>
        )}
      </Dialog>
    </SettingsSection>
  );
}

type DetailField = 'description' | 'email' | 'phone';

function BusinessDetailsPanel({
  api,
  profile,
  busy,
  setBusy,
  onSaved,
  onReload,
}: PanelProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const counterId = `${id}-counter`;
  const emailId = `${id}-email`;
  const phoneId = `${id}-phone`;
  const [draft, setDraft] = useState<Partial<Record<DetailField, string>>>({});
  const [emailError, setEmailError] = useState<string>();
  const [showPhoneError, setShowPhoneError] = useState(false);
  const [error, setError] = useState<AppError>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const current = {
    description: profile.description,
    email: profile.email ?? '',
    phone: profile.phone ?? '',
  };
  const value = { ...current, ...draft };
  const changed = (['description', 'email', 'phone'] as const).filter(
    (field) => value[field].trim() !== current[field],
  );
  const left = maxDescription - value.description.trim().length;
  const over = left < 0;
  const reload = needsReload(error);
  const change = (field: DetailField, next: string) => {
    setDraft((previous) => ({ ...previous, [field]: next }));
    if (field === 'email') setEmailError(undefined);
    setSaved(false);
    if (!reload) setError(undefined);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || over || !changed.length || reload) return;
    const email = value.email.trim();
    const badEmail = !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    // PhoneInput marks its own field invalid and explains why beside it.
    const phone = document.getElementById(phoneId) as HTMLInputElement | null;
    const badPhone = !!phone && !phone.validity.valid;
    setEmailError(badEmail ? 'Enter a valid email address.' : undefined);
    setShowPhoneError(badPhone);
    if (badEmail || badPhone) {
      (badEmail ? document.getElementById(emailId) : phone)?.focus();
      return;
    }
    // Only what changed is sent; null clears a field.
    const input: BusinessDetailsInput = Object.fromEntries(
      changed.map((field) => [field, value[field].trim() || null]),
    );
    setBusy(true);
    setSaving(true);
    setError(undefined);
    setSaved(false);
    try {
      onSaved(await api.saveDetails(input, profile.version));
      setDraft({});
      setSaved(true);
    } catch (e) {
      setError(safeError(e));
    } finally {
      setSaving(false);
      setBusy(false);
    }
  };

  return (
    <SettingsSection
      icon="file-text"
      title="Description and contact"
      description="About your business and how to reach it. Your website text is separate and doesn't change."
    >
      {profile.canEdit ? (
        <form
          className="business-profile-form"
          onSubmit={(event) => void save(event)}
          noValidate
        >
          <Field
            id={descriptionId}
            label="Description"
            error={over ? 'This description is too long.' : undefined}
          >
            <Textarea
              id={descriptionId}
              name="businessDescription"
              rows={5}
              value={value.description}
              disabled={busy}
              aria-invalid={over || undefined}
              aria-describedby={[
                counterId,
                over ? `${descriptionId}-error` : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onChange={(event) => change('description', event.target.value)}
            />
            <p className="settings-note" id={counterId}>
              {over
                ? `${(-left).toLocaleString()} characters over.`
                : `${left.toLocaleString()} characters left.`}
            </p>
          </Field>
          <Field id={emailId} label="Email" error={emailError}>
            <Input
              id={emailId}
              name="email"
              type="email"
              autoComplete="email"
              value={value.email}
              disabled={busy}
              aria-invalid={!!emailError || undefined}
              aria-describedby={emailError ? `${emailId}-error` : undefined}
              onChange={(event) => change('email', event.target.value)}
            />
          </Field>
          <PhoneInput
            id={phoneId}
            label="Phone"
            value={value.phone}
            disabled={busy}
            validationMode="blur"
            showValidation={showPhoneError}
            onChange={(next) => change('phone', next)}
          />
          <div className="ui-actions">
            <FarmstandButton
              type="submit"
              disabled={!changed.length || over || busy || reload}
              loading={saving}
            >
              {saving ? 'Saving' : 'Save'}
            </FarmstandButton>
          </div>
        </form>
      ) : (
        <>
          <Facts
            rows={[
              [
                'Description',
                profile.description ? (
                  <span className="business-profile-description">
                    {profile.description}
                  </span>
                ) : (
                  'Not provided'
                ),
              ],
              ['Email', profile.email || 'Not provided'],
              [
                'Phone',
                profile.phone
                  ? formatPublicPhone(profile.phone)
                  : 'Not provided',
              ],
            ]}
          />
          <p className="settings-note">
            Only an Owner or Administrator can change this.
          </p>
        </>
      )}
      {saved && (
        <Alert severity="success">Description and contact saved.</Alert>
      )}
      <SaveError error={error} onReload={onReload} />
    </SettingsSection>
  );
}

/** Read-only values on the Settings `provider-facts` label/value rows. */
function Facts({
  rows,
}: {
  rows: readonly (readonly [label: string, value: ReactNode])[];
}) {
  return (
    <dl className="provider-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const needsReload = (error?: AppError) =>
  reloadCodes.includes(error?.code ?? '');

function SaveError({
  error,
  onReload,
}: {
  error?: AppError;
  onReload: () => void;
}) {
  if (!error) return null;
  if (!needsReload(error)) return <ErrorState error={error} />;
  return (
    <Alert severity="warning" role="alert">
      <p>
        {error.code === 'BUSINESS_PROFILE_STALE'
          ? 'Someone changed these details.'
          : 'The business name was changed less than 30 days ago.'}{' '}
        Reload to see the latest version. Text you haven&apos;t saved will be
        lost.
      </p>
      <div className="ui-actions">
        <FarmstandButton variant="secondary" onClick={onReload}>
          Reload
        </FarmstandButton>
      </div>
    </Alert>
  );
}
