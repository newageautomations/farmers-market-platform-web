import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  safeError,
  AppError,
  type ApplicationVendorFlags,
  type FinancialTermsFlag,
  type MarketOperationsApi,
  type VendorFlagDetail,
  type VendorFlagField,
  type VendorFlagStatus,
  type VendorFlagSummary,
  type VendorFlagTarget,
  type VendorFlagsApi,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  ErrorState,
  Field,
  SearchSelect,
  SelectField,
  Textarea,
  Tooltip,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandLink,
} from '@market/ui/farmstand';
import { ReadState, useRead } from '../vendor/common';
import { date } from './presentation';
import { useDashboardPhone } from './mobile';
import './vendor-flags.css';

export const flagLabels: Record<VendorFlagStatus, string> = {
  UNFLAGGED: 'Unflagged',
  GREEN: 'Green',
  RED: 'Orange',
  BLACK: 'Red',
};

const flagDescriptions: Record<VendorFlagStatus, string> = {
  UNFLAGGED: 'Unflagged',
  GREEN: 'Green · Trusted vendor',
  RED: 'Orange · Problematic vendor',
  BLACK: 'Red · Blacklisted vendor',
};

/** Phase G.3: outstanding financial terms, shown as a derived yellow flag. */
export const financialFlagText: Record<FinancialTermsFlag, string> = {
  AWAITING_ACCEPTANCE: 'Updated financial terms awaiting acceptance',
  DECLINED: 'Vendor declined updated financial terms',
  AUTHORIZATION_REQUIRED:
    'Payment authorization still required for updated terms',
};

type DisplayFlag = VendorFlagStatus | 'YELLOW';

/**
 * Red (stored BLACK) and Orange (stored RED) outrank the derived yellow flag,
 * which outranks Green. The manual flag and its reason are never changed.
 */
export function displayFlag(
  status: VendorFlagStatus = 'UNFLAGGED',
  financial?: FinancialTermsFlag | null,
): DisplayFlag {
  if (status === 'BLACK' || status === 'RED') return status;
  return financial ? 'YELLOW' : status;
}

function FlagGlyph({ status = 'UNFLAGGED' }: { status?: DisplayFlag }) {
  return (
    <span className="vendor-flag-glyph" data-status={status} aria-hidden="true">
      <FarmstandIcon name={status === 'UNFLAGGED' ? 'flag' : 'flag-filled'} />
    </span>
  );
}

function FlagControlBoundary({ children }: { children: ReactNode }) {
  function stop(event: SyntheticEvent) {
    event.stopPropagation();
  }
  return (
    <div
      role="presentation"
      className="vendor-flag-control"
      onClick={stop}
      onPointerUp={stop}
    >
      {children}
    </div>
  );
}

function useVendorFlagDetail(
  api: VendorFlagsApi | undefined,
  target: VendorFlagTarget | null | undefined,
  enabled = true,
) {
  const kind = target?.kind;
  const id = target?.id;
  const load = useCallback(
    () => api!.detail({ kind: kind!, id: id! }),
    [api, kind, id],
  );
  return useRead(
    `vendor-flag:${kind}:${id}`,
    load,
    !!api && !!target && enabled,
  );
}
const fields: Record<VendorFlagField, string> = {
  fullName: 'Full name',
  businessName: 'Business name',
  email: 'Email address',
  phone: 'Phone number',
};

export function FlagIndicator({
  status,
  association,
}: {
  status?: VendorFlagStatus;
  association?: 'Direct' | 'Potential';
}) {
  if (!status || status === 'UNFLAGGED') return null;
  const label = association
    ? `${flagLabels[status]} · ${association}`
    : flagLabels[status];
  const title =
    association === 'Potential'
      ? 'Potential association with a previously flagged business'
      : 'Flag assigned to this business';
  return (
    <span className="vendor-flag-indicator" title={title}>
      <Badge
        tone={
          status === 'GREEN'
            ? 'success'
            : status === 'BLACK'
              ? 'danger'
              : 'neutral'
        }
        className={status === 'RED' ? 'vendor-flag-orange' : undefined}
      >
        <FlagGlyph status={status} />
        {label}
      </Badge>
    </span>
  );
}

type ControlProps = {
  api?: VendorFlagsApi;
  target?: VendorFlagTarget | null;
  name: string;
  canManage: boolean;
  compact?: boolean;
  status?: VendorFlagStatus;
  /** Phase G.3: outstanding updated financial terms for this vendor. */
  financial?: FinancialTermsFlag | null;
  label?: string;
  onSaved?: () => void;
};

export function VendorFlagControl({
  api,
  target,
  name,
  canManage,
  compact,
  status,
  financial,
  label,
  onSaved,
}: ControlProps) {
  const [open, setOpen] = useState(false);
  const [inspected, setInspected] = useState(false);
  const hover = useVendorFlagDetail(api, target, !!compact && inspected);
  if (!api || !target) return null;
  const title = label ?? 'Vendor flag';
  const current = hover.data
    ? (hover.data.assessment?.status ?? 'UNFLAGGED')
    : status;
  const outstanding =
    hover.data && hover.data.financial !== undefined
      ? hover.data.financial
      : financial;
  return (
    <FlagControlBoundary>
      {compact ? (
        <FlagRowButton
          status={current}
          financial={outstanding}
          name={name}
          hint={hover.data?.assessment?.reason}
          canManage={canManage}
          onInspect={() => setInspected(true)}
          onClick={() => setOpen(true)}
        />
      ) : (
        <FarmstandButton
          type="button"
          variant="secondary"
          aria-label={`${title} for ${name}`}
          onClick={() => setOpen(true)}
        >
          <FarmstandIcon name="flag" />
          {title}
        </FarmstandButton>
      )}
      {open && (
        <VendorFlagDialog
          api={api}
          target={target}
          name={name}
          canManage={canManage}
          onClose={() => setOpen(false)}
          onSaved={() => {
            hover.refresh();
            onSaved?.();
          }}
        />
      )}
    </FlagControlBoundary>
  );
}

function FlagRowButton({
  status = 'UNFLAGGED',
  financial,
  name,
  hint,
  canManage,
  onInspect,
  onClick,
}: {
  status?: VendorFlagStatus;
  financial?: FinancialTermsFlag | null;
  name: string;
  hint?: string | null;
  canManage: boolean;
  onInspect: () => void;
  onClick: () => void;
}) {
  const action =
    status === 'UNFLAGGED' && canManage
      ? 'Set vendor flag'
      : 'View vendor flag';
  const shown = displayFlag(status, financial);
  const description = [
    financial && `Yellow · ${financialFlagText[financial]}`,
    status === 'UNFLAGGED'
      ? !financial && canManage
        ? action
        : null
      : flagDescriptions[status],
  ]
    .filter(Boolean)
    .join('\n');
  const shownLabel = shown === 'YELLOW' ? 'Yellow' : flagLabels[shown];
  const hintId = useId();
  return (
    <span className="vendor-flag-hover">
      <Tooltip
        id={hintId}
        label={[description, hint].filter(Boolean).join('\n')}
      >
        <FarmstandButton
          type="button"
          variant="tertiary"
          iconOnly
          size="compact"
          className="vendor-flag-trigger"
          aria-label={`${action} for ${name} (${shownLabel})`}
          aria-describedby={hintId}
          aria-haspopup="dialog"
          onMouseEnter={onInspect}
          onFocus={onInspect}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ')
              event.stopPropagation();
          }}
          onClick={(event) => {
            event.stopPropagation();
            onClick();
          }}
        >
          <FlagGlyph status={shown} />
        </FarmstandButton>
      </Tooltip>
    </span>
  );
}

function CloseAfterSave({ close }: { close: () => void }) {
  useEffect(() => close(), [close]);
  return null;
}

export function VendorFlagDialog({
  api,
  target,
  name,
  canManage,
  onClose,
  onSaved,
  notes,
}: {
  api?: VendorFlagsApi;
  target?: VendorFlagTarget;
  name: string;
  canManage: boolean;
  onClose: () => void;
  onSaved?: () => void;
  notes?: { value: string; save: (value: string) => Promise<unknown> };
}) {
  const query = useVendorFlagDetail(api, target);
  // One Save button writes the notes and the flag together.
  const [saving, setSaving] = useState<'save' | 'evidence'>();
  const busy = saving !== undefined;
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState(notes?.value ?? '');
  // The notes as last stored, so a retry never sends them twice.
  const storedNote = useRef(notes?.value ?? '');
  const [notesKept, setNotesKept] = useState(false);
  const [error, setError] = useState<AppError>();
  const writing = useRef(false);
  // Phone review, December 31, 2026: a bottom sheet on phones.
  const phone = useDashboardPhone();
  /** Stores the notes only when they changed. */
  async function saveNotes() {
    if (!notes || note === storedNote.current) return false;
    await notes.save(note);
    storedNote.current = note;
    return true;
  }
  const formId = useId();
  const noteId = useId();
  async function persist(
    write: () => Promise<unknown>,
    action: NonNullable<typeof saving>,
  ) {
    if (writing.current || saved) return;
    writing.current = true;
    setSaving(action);
    setError(undefined);
    setNotesKept(false);
    try {
      await write();
      if (action !== 'evidence') setSaved(true);
      else {
        query.refresh();
        onSaved?.();
      }
    } catch (cause) {
      setError(safeError(cause));
    } finally {
      writing.current = false;
      setSaving(undefined);
    }
  }
  // The flag form is on screen: Save submits it, and it carries the notes.
  const flagForm =
    !query.loading && !!query.data && !!api && !!target && canManage;
  return (
    <Dialog
      open
      title={notes ? 'Private notes' : 'Vendor flag'}
      description={name}
      drawer={phone}
      dismissOnBackdrop={phone && !busy}
      className={
        phone
          ? 'market-detail-sheet vendor-flag-sheet farmstand-controls'
          : undefined
      }
      busy={busy}
      onClose={() => {
        onClose();
        if (saved) onSaved?.();
      }}
      actions={
        (notes || flagForm) && (
          <FarmstandButton
            type="submit"
            form={flagForm ? formId : noteId}
            loading={saving === 'save'}
            disabled={saved || busy || query.loading}
          >
            {notes ? 'Save' : 'Save flag'}
          </FarmstandButton>
        )
      }
    >
      {(close) => (
        <div className="vendor-flag-content farmstand-controls">
          {saved && <CloseAfterSave close={close} />}
          {notes && (
            <form
              id={noteId}
              onSubmit={(event) => {
                event.preventDefault();
                void persist(saveNotes, 'save');
              }}
            >
              <Field id={`${noteId}-value`} label="Private manager notes">
                <Textarea
                  id={`${noteId}-value`}
                  rows={6}
                  maxLength={5000}
                  value={note}
                  disabled={busy || saved}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
            </form>
          )}
          <ReadState
            skeleton="spinner"
            loading={query.loading}
            error={query.error}
            retry={query.refresh}
          />
          {!query.loading && query.data && api && target && (
            <VendorFlagForm
              key={query.data.assessment?.revision ?? 0}
              formId={formId}
              data={query.data}
              canManage={canManage}
              busy={busy || saved}
              save={(command, finish, changed) =>
                persist(
                  async () => {
                    // Notes first; with notes on screen the flag is written
                    // only when it changed.
                    const kept = finish && (await saveNotes());
                    if (finish && notes && !changed) return;
                    if (kept) setNotesKept(true);
                    const result = await api.save({
                      target,
                      expectedRevision: query.data!.assessment?.revision ?? 0,
                      ...command,
                    });
                    if (!result.saved) throw new AppError('unavailable');
                    setNotesKept(false);
                  },
                  finish ? 'save' : 'evidence',
                )
              }
            />
          )}
          {error && notesKept && (
            <Alert severity="info">
              Your notes were saved. The flag was not saved.
            </Alert>
          )}
          {error && <ErrorState error={error} />}
        </div>
      )}
    </Dialog>
  );
}

function VendorFlagForm({
  data,
  canManage,
  formId,
  busy,
  save,
}: {
  data: VendorFlagDetail;
  canManage: boolean;
  formId: string;
  busy: boolean;
  save: (
    input:
      | { status: VendorFlagStatus; reason: string }
      | { evidenceId: number; excluded: boolean },
    finish: boolean,
    /** Whether the flag or its reason differs from what is stored. */
    changed?: boolean,
  ) => Promise<void>;
}) {
  const [status, setStatus] = useState<VendorFlagStatus>(
    data.assessment?.status ?? 'UNFLAGGED',
  );
  const [reason, setReason] = useState(data.assessment?.reason ?? '');
  const [reasonInvalid, setReasonInvalid] = useState(false);
  const reasonRequired = status === 'RED' || status === 'BLACK';
  const nativeIcons =
    typeof CSS !== 'undefined' && CSS.supports?.('appearance: base-select');
  return (
    <div className="vendor-flag-content farmstand-controls">
      {data.financial && (
        <Alert severity="warning">
          Yellow · {financialFlagText[data.financial]}. This flag is set
          automatically and clears once the vendor&apos;s updated terms are in
          effect. It does not change the flag below, and vendors never see it.
        </Alert>
      )}
      {canManage ? (
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            const missing = reasonRequired && !reason.trim();
            setReasonInvalid(missing);
            if (!busy && !missing)
              void save(
                { status, reason },
                true,
                status !== (data.assessment?.status ?? 'UNFLAGGED') ||
                  reason !== (data.assessment?.reason ?? ''),
              );
          }}
        >
          <div className="vendor-flag-select">
            {nativeIcons ? (
              <SelectField
                label="Flag status"
                value={status}
                onChange={(event) => {
                  setReasonInvalid(false);
                  setStatus(event.target.value as VendorFlagStatus);
                }}
                disabled={busy}
              >
                {Object.entries(flagLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    <FlagGlyph status={value as VendorFlagStatus} />
                    {label}
                  </option>
                ))}
              </SelectField>
            ) : (
              <div className="vendor-flag-select-fallback">
                <SearchSelect
                  label="Flag status"
                  value={status}
                  disabled={busy}
                  options={Object.entries(flagLabels).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  onChange={(value) => {
                    if (!value) return;
                    setReasonInvalid(false);
                    setStatus(value as VendorFlagStatus);
                  }}
                  renderOption={(option) => (
                    <>
                      <FlagGlyph status={option.value as VendorFlagStatus} />
                      {option.label}
                    </>
                  )}
                />
                <FlagGlyph status={status} />
              </div>
            )}
          </div>
          {status !== 'UNFLAGGED' && (
            <Field
              id={`${formId}-reason`}
              error={reasonInvalid ? 'Enter a private reason.' : undefined}
              label={
                reasonRequired ? 'Private reason (required)' : 'Private reason'
              }
            >
              <Textarea
                rows={3}
                id={`${formId}-reason`}
                maxLength={2000}
                value={reason}
                required={reasonRequired}
                aria-invalid={reasonInvalid || undefined}
                aria-describedby={
                  reasonInvalid ? `${formId}-reason-error` : undefined
                }
                onChange={(event) => {
                  setReasonInvalid(false);
                  setReason(event.target.value);
                }}
                disabled={busy}
              />
            </Field>
          )}
        </form>
      ) : (
        <p>
          <FlagIndicator status={status} />{' '}
          {status === 'UNFLAGGED'
            ? 'Unflagged'
            : reason || 'No private reason provided.'}
        </p>
      )}
      {data.history.length > 0 && (
        <details>
          <summary>Flag history</summary>
          <ul className="vendor-flag-history">
            {data.history.map((entry) => (
              <li key={entry.id}>
                <strong>
                  {entry.action === 'ASSESS'
                    ? `${flagLabels[entry.previousStatus ?? 'UNFLAGGED']} to ${flagLabels[entry.status ?? 'UNFLAGGED']}`
                    : `${entry.action === 'EXCLUDE' ? 'Excluded' : 'Restored'} ${entry.field ? fields[entry.field].toLowerCase() : 'matching information'}`}
                </strong>
                <small>
                  {date(entry.createdAt)}
                  {entry.actorId ? ` · Account ${entry.actorId}` : ''}
                </small>
                {entry.previousReason && (
                  <p>Previous reason: {entry.previousReason}</p>
                )}
                {entry.reason && <p>{entry.reason}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.evidence.length > 0 && (
        <details>
          <summary>Historical matching information</summary>
          <ul className="vendor-flag-history">
            {data.evidence.map((entry) => (
              <li key={entry.id}>
                <strong>{fields[entry.field]}</strong>{' '}
                {entry.value ?? 'Historical value'}
                <small>
                  {entry.source.kind === 'application'
                    ? 'Submitted application'
                    : entry.source.kind === 'directory'
                      ? 'Market directory'
                      : 'Vendor profile'}
                  {entry.excluded ? ' · Excluded' : ''}
                </small>
                {entry.source.href && (
                  <FarmstandLink href={entry.source.href} appearance="text">
                    Open source
                  </FarmstandLink>
                )}
                {canManage && (
                  <FarmstandButton
                    type="button"
                    size="compact"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void save(
                        {
                          evidenceId: entry.id,
                          excluded: !entry.excluded,
                        },
                        false,
                      )
                    }
                  >
                    {entry.excluded ? 'Restore match' : 'Exclude match'}
                  </FarmstandButton>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ApplicationFlagControl({
  api,
  id,
  name,
  summary,
  revision,
  canManage,
  onSaved,
}: {
  api: MarketOperationsApi;
  id: number;
  name: string;
  summary?: VendorFlagSummary;
  revision: number;
  canManage: boolean;
  onSaved: () => void;
}) {
  const [inspected, setInspected] = useState(false);
  const [choosing, setChoosing] = useState(false);
  type Selection = { target: VendorFlagTarget; name: string };
  const [selection, setSelection] = useState<Selection>();
  const next = useRef<Selection | undefined>(undefined);
  const load = useCallback(
    async () =>
      (
        await api.read('APPLICATIONS', undefined, {
          mode: 'DETAIL',
          submissionId: id,
        })
      ).submissionDetail?.vendorFlags,
    [api, id],
  );
  const query = useRead(
    `application-flag:${id}:${revision}`,
    load,
    !!api.vendorFlags && inspected,
  );
  if (!api.vendorFlags) return null;
  const data = query.data;
  const assessments = data?.assessments ?? [];
  const hint = assessments
    .map((assessment) =>
      [
        assessment.direct
          ? 'Direct assessment'
          : `Potential match with ${assessment.businessName}`,
        flagDescriptions[assessment.status],
        assessment.reason,
        ...assessment.fields.map(
          (match) => `${fields[match.field]}: ${match.value}`,
        ),
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
  const applicant = { kind: 'application', id } as const;
  function open() {
    if (
      (summary?.direct && !summary.potential) ||
      (data?.target && !assessments.some((item) => !item.direct))
    ) {
      setSelection({ target: applicant, name });
    } else {
      setInspected(true);
      setChoosing(true);
    }
  }
  return (
    <FlagControlBoundary>
      <FlagRowButton
        status={summary?.status}
        name={name}
        hint={hint}
        canManage={canManage}
        onInspect={() => setInspected(true)}
        onClick={open}
      />
      {choosing && (
        <Dialog
          open
          title="Vendor assessments"
          description={name}
          onClose={() => {
            setChoosing(false);
            if (next.current) setSelection(next.current);
            next.current = undefined;
          }}
        >
          {(close) => (
            <div className="vendor-flag-content farmstand-controls">
              <ReadState
                skeleton="spinner"
                loading={query.loading}
                error={query.error}
                retry={query.refresh}
              />
              {!query.loading && data && (
                <>
                  {data.target && (
                    <FarmstandButton
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        next.current = { target: applicant, name };
                        close();
                      }}
                    >
                      View {name}&rsquo;s own assessment
                    </FarmstandButton>
                  )}
                  {assessments.some((item) => !item.direct) && (
                    <ul className="vendor-flag-history">
                      {assessments
                        .filter((item) => !item.direct)
                        .map((item) => (
                          <li key={`${item.target.kind}:${item.target.id}`}>
                            <p>
                              <strong>{item.businessName}</strong>{' '}
                              <FlagIndicator
                                status={item.status}
                                association="Potential"
                              />
                            </p>
                            {item.reason && <p>{item.reason}</p>}
                            <p>
                              Matched{' '}
                              {item.fields
                                .map((match) =>
                                  fields[match.field].toLowerCase(),
                                )
                                .join(', ')}
                              .
                            </p>
                            <FarmstandButton
                              type="button"
                              variant="secondary"
                              onClick={() => {
                                next.current = {
                                  target: item.target,
                                  name: item.businessName,
                                };
                                close();
                              }}
                            >
                              View assessment for {item.businessName}
                            </FarmstandButton>
                          </li>
                        ))}
                    </ul>
                  )}
                  {!data.target && !assessments.length && (
                    <p>
                      This application has no associated vendor record or
                      historical match.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </Dialog>
      )}
      {selection && (
        <VendorFlagDialog
          api={api.vendorFlags}
          target={selection.target}
          name={selection.name}
          canManage={canManage}
          onClose={() => setSelection(undefined)}
          onSaved={onSaved}
        />
      )}
    </FlagControlBoundary>
  );
}

export function ApplicationFlags({
  data,
  api,
  canManage,
  businessName,
  onSaved,
}: {
  data?: ApplicationVendorFlags;
  api?: VendorFlagsApi;
  canManage: boolean;
  businessName: string;
  onSaved: () => void;
}) {
  if (!data || (!data.target && !data.assessments.length)) return null;
  const direct = data.assessments.find((assessment) => assessment.direct);
  return (
    <div className="vendor-flag-content">
      {(direct || (data.target && canManage)) && (
        <div className="ui-actions">
          <FlagIndicator status={direct?.status} association="Direct" />
          {direct?.reason && <span>{direct.reason}</span>}
          <VendorFlagControl
            api={api}
            target={data.target}
            name={businessName}
            canManage={canManage}
            onSaved={onSaved}
          />
        </div>
      )}
      {data.assessments
        .filter((assessment) => !assessment.direct)
        .map((assessment) => (
          <Alert
            severity={assessment.status === 'GREEN' ? 'info' : 'warning'}
            key={`${assessment.target.kind}:${assessment.target.id}`}
            className="vendor-flag-match"
          >
            <p>
              <strong>Potential match with {assessment.businessName}</strong>{' '}
              <FlagIndicator status={assessment.status} />
            </p>
            <ul>
              {assessment.fields.map((match) => (
                <li key={match.field}>
                  {fields[match.field]}: {match.value}
                  {[
                    ...new Set(
                      match.sources.flatMap((source) =>
                        source.href ? [source.href] : [],
                      ),
                    ),
                  ].map((href, index) => (
                    <FarmstandLink key={href} href={href} appearance="text">
                      {href.startsWith('/market/vendors?directory=')
                        ? 'Market vendor directory'
                        : index
                          ? `Historical application ${index + 1}`
                          : 'Historical application'}
                    </FarmstandLink>
                  ))}
                </li>
              ))}
            </ul>
            {assessment.fields.every(
              (match) =>
                match.field === 'fullName' || match.field === 'businessName',
            ) && <p>A shared name may be coincidental.</p>}
            {assessment.reason && <p>Private reason: {assessment.reason}</p>}
            <p>Flag changed {date(assessment.updatedAt)}</p>
            <VendorFlagControl
              api={api}
              target={assessment.target}
              name={assessment.businessName}
              canManage={canManage}
              label="View flag history"
              onSaved={onSaved}
            />
          </Alert>
        ))}
    </div>
  );
}
