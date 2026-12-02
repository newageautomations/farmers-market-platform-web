import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppError,
  safeError,
  type CampaignCategory,
  type CampaignDetail,
  type CampaignDraft,
  type CampaignPurpose,
  type CampaignQuietHours,
  type CampaignReview,
  type EmailAudienceApi,
  type EmailCampaignApi,
  type EmailTemplateApi,
} from '@market/api';
import {
  Alert,
  Checkbox,
  Dialog,
  Field,
  Input,
  Textarea,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandPanel,
  FarmstandSelect,
} from '@market/ui/farmstand';
import { ReadState, RouteLink, useRead } from '../vendor/common';
import { useWizardDialogHeight, WizardProgress } from '../WizardProgress';
import { AudienceContacts } from './AudienceContacts';
import { emailPurposeLabels } from './EmailActivity';

const pageSize = 20;
const steps = ['Recipients', 'Content', 'Delivery', 'Review & send'] as const;
const stageCopy = [
  [
    'Choose who receives this email',
    'Name the bulk email, pick its marketing category and select recipients.',
  ],
  [
    'Write the message',
    'Use an accurate subject and keep the message within the chosen category.',
  ],
  [
    'Choose when it is delivered',
    'Send now or choose a date and time. Recipient frequency limits apply.',
  ],
  [
    'Review and send',
    'Check the eligible recipients, credit estimate and full preview before you approve delivery.',
  ],
] as const;

export function campaignDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(value));
}

export function CampaignQuietHoursDialog({
  warning,
  scheduled = false,
  busy,
  error,
  onClose,
  onReschedule,
  onConfirm,
}: {
  warning?: CampaignQuietHours | null;
  scheduled?: boolean;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onReschedule?: () => void;
  onConfirm: () => void;
}) {
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  const hours = (hour: number) =>
    clock.format(new Date(Date.UTC(2000, 0, 1, hour)));
  return (
    <Dialog
      open={!!warning}
      busy={busy}
      className="farmstand-controls"
      size="standard"
      title="Sending outside recommended hours"
      onClose={onClose}
    >
      {(dismiss) => (
        <>
          {warning && (
            <Alert severity="warning">
              Your bulk email will send outside the recommended marketing hours
              of {hours(warning.recommendedStartHour)} to{' '}
              {hours(warning.recommendedEndHour)} ({warning.timezone}). Sending
              outside these hours may reduce engagement or disturb recipients.
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          <div className="ui-actions ui-modal-actions">
            <FarmstandButton
              variant="secondary"
              disabled={busy}
              onClick={dismiss}
            >
              Cancel
            </FarmstandButton>
            {onReschedule && (
              <FarmstandButton
                variant="secondary"
                disabled={busy}
                onClick={onReschedule}
              >
                {scheduled ? 'Change scheduled time' : 'Schedule for later'}
              </FarmstandButton>
            )}
            <FarmstandButton loading={busy} disabled={busy} onClick={onConfirm}>
              {scheduled ? 'Confirm schedule' : 'Send now'}
            </FarmstandButton>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** Reports the first invalid field in the current wizard stage. */
export function stageValid(stage: HTMLElement | null) {
  const fields = stage?.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >('input, select, textarea');
  for (const field of fields ?? [])
    if (!field.checkValidity()) {
      field.reportValidity();
      return false;
    }
  return true;
}

function CampaignRecipients({
  draft,
  category,
  api,
  change,
}: {
  draft: CampaignDraft;
  category: CampaignCategory;
  api: EmailAudienceApi;
  change: (fields: Partial<CampaignDraft>) => void;
}) {
  const [skip, setSkip] = useState(0);
  const [showContacts, setShowContacts] = useState(false);
  const segments = useRead(
    `${category.audience}:${skip}`,
    useCallback(
      () => api.segments(category.audience, skip, pageSize),
      [api, category.audience, skip],
    ),
  );
  const meta = useRead(
    'campaign-audience',
    useCallback(() => api.meta(), [api]),
    showContacts,
  );
  const entry = meta.data?.types.find(
    (item) => item.audience === category.audience,
  );
  const references = draft.references;
  const segmentIds = draft.segmentIds.map(String);
  return (
    <>
      <label className="email-wizard-check" htmlFor="campaign-all-subscribers">
        <Checkbox
          id="campaign-all-subscribers"
          checked={draft.allSubscribers}
          onChange={(event) => change({ allSubscribers: event.target.checked })}
        />
        Include all subscribers for this category
      </label>
      <p className="reward-field-help">
        Subscribed contacts can be selected here. Review &amp; send checks
        current delivery eligibility, including recipient frequency limits.
      </p>
      <p className="reward-field-help">
        {segmentIds.length} saved segments selected. {references.length}{' '}
        contacts selected.
      </p>
      <ReadState
        {...segments}
        retry={segments.refresh}
        skeleton="spinner"
        label="Loading saved segments"
      />
      {!!segments.data?.items.length && (
        <fieldset className="email-wizard-choices">
          <legend>Saved segments</legend>
          {segments.data.items.map((segment) => {
            const id = String(segment.id);
            const selected = segmentIds.includes(id);
            return (
              <label key={id} className="email-wizard-check">
                <Checkbox
                  checked={selected}
                  disabled={!selected && segmentIds.length >= 20}
                  onChange={() =>
                    change({
                      segmentIds: selected
                        ? segmentIds.filter((value) => value !== id)
                        : [...segmentIds, id],
                    })
                  }
                />
                {segment.name} (
                {segment.mode === 'DYNAMIC' ? 'Dynamic' : 'Manual'})
              </label>
            );
          })}
        </fieldset>
      )}
      {segments.data && (skip > 0 || segments.data.totalItems > pageSize) && (
        <FarmstandPagination
          label="Saved segment pages"
          summary={`${skip + 1}–${skip + segments.data.items.length} of ${segments.data.totalItems}`}
          hasPrevious={skip > 0}
          hasNext={skip + pageSize < segments.data.totalItems}
          onPrevious={() => setSkip(Math.max(0, skip - pageSize))}
          onNext={() => setSkip(skip + pageSize)}
        />
      )}
      <div className="email-toolbar">
        <FarmstandButton
          type="button"
          variant="secondary"
          onClick={() => setShowContacts(!showContacts)}
        >
          {showContacts ? 'Hide contacts' : 'Select individual contacts'}
        </FarmstandButton>
        {!!(references.length || segmentIds.length) && (
          <FarmstandButton
            type="button"
            variant="secondary"
            onClick={() => change({ references: [], segmentIds: [] })}
          >
            Clear contact and segment selections
          </FarmstandButton>
        )}
      </div>
      {showContacts && (
        <ReadState
          {...meta}
          retry={meta.refresh}
          skeleton="spinner"
          label="Loading contacts"
        />
      )}
      {showContacts && entry && (
        <AudienceContacts
          api={api}
          entry={entry}
          selectionPurpose={category.purpose}
          selection={{
            references,
            limit: 500,
            toggle: (reference) =>
              change({
                references: references.includes(reference)
                  ? references.filter((item) => item !== reference)
                  : [...references, reference],
              }),
          }}
        />
      )}
    </>
  );
}

function CampaignReviewBody({
  review,
  purpose,
}: {
  review: CampaignReview;
  purpose: CampaignPurpose;
}) {
  const { counts, sender } = review;
  const category = emailPurposeLabels[purpose];
  return (
    <>
      {review.blockers.map((code) => {
        let message = new AppError('validation', code).message;
        if (
          code === 'EMAIL_CAMPAIGN_NO_ELIGIBLE_RECIPIENTS' &&
          counts.matching > 0
        ) {
          if (counts.withoutConsent === counts.matching) {
            message = `None of the matching contacts have current email consent for ${category}. Contacts can subscribe in their storefront communication preferences.`;
          } else if (counts.other > 0) {
            message =
              'None of the matching contacts can receive this bulk email. Sending rules, such as recipient frequency limits, can exclude contacts who are subscribed.';
          }
        }
        return (
          <Alert key={code} severity="warning">
            {message}
          </Alert>
        );
      })}
      <dl className="email-campaign-metrics">
        <div>
          <dt>Eligible recipients</dt>
          <dd>{counts.eligible.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Matching contacts</dt>
          <dd>{counts.matching.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Maximum credits</dt>
          <dd>{counts.eligible.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Available email credits</dt>
          <dd>{review.available?.toLocaleString() ?? 'Unavailable'}</dd>
        </div>
      </dl>
      <p className="reward-field-help">
        {counts.eligible.toLocaleString()} eligible of{' '}
        {counts.matching.toLocaleString()} unique matching contacts.{' '}
        {counts.withoutConsent} without consent for {category},{' '}
        {counts.withdrawnOrSuppressed} withdrawn or suppressed,{' '}
        {counts.withoutDestination} with unavailable email, {counts.duplicates}{' '}
        duplicates and {counts.other} other exclusions.
      </p>
      <p className="reward-field-help">
        Estimated remaining credits{' '}
        {review.remaining === null
          ? 'unavailable'
          : Math.max(0, review.remaining)}
        . Credits are reserved during delivery.
      </p>
      <p>
        {review.scheduledAt
          ? `Scheduled for ${campaignDate(review.scheduledAt, review.timezone)}`
          : 'Send now'}{' '}
        ({review.timezone}).
      </p>
      {sender && (
        <p>
          From {sender.name} &lt;{sender.address}&gt;
          {sender.replyTo && (
            <>
              <br />
              Reply to {sender.replyTo}
            </>
          )}
        </p>
      )}
      {review.html ? (
        <FarmstandPanel className="email-campaign-preview">
          <strong>{review.subject || 'Subject required'}</strong>
          {/* Server-rendered with the selected design and footer; isolated without scripts or same-origin access. */}
          <iframe
            className="email-campaign-html-preview"
            title="Bulk email preview"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={review.html}
          />
        </FarmstandPanel>
      ) : (
        <FarmstandPanel className="email-campaign-preview">
          <strong>{review.subject || 'Subject required'}</strong>
          <p>{review.message}</p>
          {review.footer && (
            <>
              <hr />
              <p>{review.footer}</p>
            </>
          )}
        </FarmstandPanel>
      )}
    </>
  );
}

/**
 * New campaign and campaign-draft editing as a multi-step dialog, sharing the
 * Generate occurrences wizard presentation (WizardProgress and the reward
 * wizard stage, height easing and actions). Render inside a shared Dialog.
 */
export function EmailCampaignComposer({
  api,
  audience,
  categories,
  timezone,
  initial,
  href,
  onClose,
  onSaved,
  onSent,
  onBusyChange,
  templates,
  templatesHref,
}: {
  api: EmailCampaignApi;
  audience: EmailAudienceApi;
  categories: readonly CampaignCategory[];
  timezone: string;
  initial?: CampaignDetail;
  href: string;
  templates?: EmailTemplateApi;
  templatesHref?: string;
  onClose: () => void;
  /** A draft was saved; the list behind the dialog refreshes. */
  onSaved: () => void;
  /** Delivery was approved; Done opens the campaign. */
  onSent: (id: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<CampaignDraft>(() => ({
    id: initial?.id,
    revision: initial?.revision,
    name: initial?.name ?? '',
    purpose: initial?.purpose ?? categories[0]!.purpose,
    subject: initial?.subject ?? '',
    message: initial?.message ?? '',
    ...initial?.selection,
    allSubscribers: initial?.selection.allSubscribers ?? false,
    references: initial?.selection.references ?? [],
    segmentIds: initial?.selection.segmentIds ?? [],
    localSchedule: initial?.localSchedule ?? null,
    design: initial?.design ?? 'DEFAULT',
  }));
  const readDesigns = useCallback(
    () => templates?.designOptions() ?? Promise.resolve([]),
    [templates],
  );
  const designs = useRead('campaign-designs', readDesigns, !!templates);
  const [step, setStep] = useState(0);
  const [dirty, setDirty] = useState(!initial);
  const [scheduled, setScheduled] = useState(!!initial?.localSchedule);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState<CampaignReview>();
  const [warningOpen, setWarningOpen] = useState(false);
  const acknowledgedReview = useRef<string | undefined>(undefined);
  const [sent, setSent] = useState<{ id: string; scheduled: boolean }>();
  const category = categories.find((item) => item.purpose === draft.purpose)!;
  const last = steps.length - 1;
  const captureHeight = useWizardDialogHeight(
    root,
    `${step}:${!!review}:${!!sent}:${!!error}:${!!feedback}`,
  );
  const previous = useRef(`${step}:${!!sent}`);
  useEffect(() => {
    const current = `${step}:${!!sent}`;
    if (previous.current !== current)
      heading.current?.focus({ preventScroll: true });
    previous.current = current;
  }, [step, sent]);
  useEffect(() => onBusyChange(pending), [pending, onBusyChange]);
  const change = (fields: Partial<CampaignDraft>) => {
    setDraft((value) => ({ ...value, ...fields }));
    setDirty(true);
    setReview(undefined);
    acknowledgedReview.current = undefined;
    setFeedback('');
  };
  async function save(preview: boolean) {
    setError('');
    setFeedback('');
    setPending(true);
    try {
      if (scheduled && !draft.localSchedule)
        throw new AppError('validation', 'EMAIL_CAMPAIGN_SCHEDULE_INVALID');
      const saved =
        !dirty && draft.id && draft.revision
          ? { id: draft.id, revision: draft.revision }
          : await api.save(draft);
      if (dirty) onSaved();
      setDirty(false);
      setDraft((value) => ({
        ...value,
        id: saved.id,
        revision: saved.revision,
      }));
      if (preview) {
        const next = await api.review(String(saved.id), saved.revision);
        captureHeight();
        setReview(next);
      } else {
        captureHeight();
        setFeedback('Draft saved.');
      }
    } catch (e) {
      captureHeight();
      setError(safeError(e).message);
    } finally {
      setPending(false);
    }
  }
  async function send(acknowledge = false) {
    if (!review || !draft.id || !draft.revision || pending) return;
    if (acknowledge) acknowledgedReview.current = review.reviewToken;
    const acknowledged = acknowledgedReview.current === review.reviewToken;
    if (review.quietHoursWarning && !acknowledged) {
      setWarningOpen(true);
      return;
    }
    setPending(true);
    setError('');
    try {
      await api.confirm(
        String(draft.id),
        draft.revision,
        review.reviewToken,
        acknowledged,
      );
      captureHeight();
      setSent({ id: String(draft.id), scheduled: !!review.scheduledAt });
      onSaved();
    } catch (e) {
      captureHeight();
      const problem = safeError(e);
      if (problem.kind !== 'network' && problem.kind !== 'unavailable')
        setReview(undefined);
      setError(problem.message);
    } finally {
      setWarningOpen(false);
      setPending(false);
    }
  }
  function move(next: number) {
    captureHeight();
    setError('');
    setFeedback('');
    setStep(next);
    if (next === last) void save(true);
  }

  if (sent)
    return (
      <div className="reward-wizard reward-published email-wizard" ref={root}>
        <div role="status" aria-live="polite">
          <span className="reward-published-check" aria-hidden="true">
            <UtilityIcon name="check" />
          </span>
          <h3 ref={heading} tabIndex={-1}>
            {sent.scheduled ? 'Bulk email scheduled' : 'Bulk email approved'}
          </h3>
          <p>
            {sent.scheduled
              ? 'Delivery will start at the scheduled time. Eligibility is checked again before each email is sent.'
              : 'Delivery is queued to start now. Eligibility is checked again before each email is sent.'}
          </p>
        </div>
        <FarmstandButton onClick={() => onSent(sent.id)}>
          View bulk email
        </FarmstandButton>
      </div>
    );

  return (
    <div className="reward-wizard email-wizard" ref={root}>
      <WizardProgress steps={steps} step={step} label="Bulk email progress" />
      <div className="reward-stage" key={step} ref={stage}>
        <div className="reward-stage-heading">
          <h3 ref={heading} tabIndex={-1}>
            {stageCopy[step]![0]}
          </h3>
          <p>{stageCopy[step]![1]}</p>
        </div>
        <div className="email-wizard-fields">
          {error && <Alert severity="error">{error}</Alert>}
          {feedback && <Alert severity="success">{feedback}</Alert>}
          {step === 0 && (
            <>
              <div className="email-wizard-pair">
                <Field
                  id="campaign-name"
                  label="Bulk email name"
                  info="For your internal bulk email history"
                >
                  <Input
                    id="campaign-name"
                    value={draft.name}
                    maxLength={100}
                    required
                    onChange={(event) => change({ name: event.target.value })}
                  />
                </Field>
                <Field id="campaign-category" label="Marketing category">
                  <FarmstandSelect
                    id="campaign-category"
                    value={draft.purpose}
                    onChange={(event) =>
                      change({
                        purpose: event.target.value as CampaignPurpose,
                        references: [],
                        segmentIds: [],
                      })
                    }
                  >
                    {categories.map((item) => (
                      <option key={item.purpose} value={item.purpose}>
                        {emailPurposeLabels[item.purpose]}
                      </option>
                    ))}
                  </FarmstandSelect>
                </Field>
              </div>
              <p className="reward-field-help">{category.description}</p>
              <CampaignRecipients
                draft={draft}
                category={category}
                key={category.purpose}
                api={audience}
                change={change}
              />
            </>
          )}
          {step === 1 && (
            <>
              <p className="reward-field-help">{category.description}</p>
              <Field id="campaign-subject" label="Subject">
                <Input
                  id="campaign-subject"
                  value={draft.subject}
                  maxLength={160}
                  required
                  onChange={(event) => change({ subject: event.target.value })}
                />
              </Field>
              <Field
                id="campaign-message"
                label="Message"
                info="Use plain text. Ordinary web links are supported."
              >
                <Textarea
                  id="campaign-message"
                  rows={10}
                  value={draft.message}
                  maxLength={12000}
                  required
                  onChange={(event) => change({ message: event.target.value })}
                />
              </Field>
              {!!designs.data?.length && (
                <Field id="campaign-design" label="Email design">
                  <FarmstandSelect
                    id="campaign-design"
                    value={draft.design ?? 'DEFAULT'}
                    onChange={(event) => change({ design: event.target.value })}
                  >
                    {designs.data.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </FarmstandSelect>
                </Field>
              )}
              <p className="reward-field-help">
                Your saved sender, public mailing address and unsubscribe link
                appear in the full preview. The design approved here is the one
                recipients receive, even if it is edited later.
                {templatesHref && (
                  <>
                    {' '}
                    <RouteLink to={templatesHref} variant="text">
                      Manage designs
                    </RouteLink>
                  </>
                )}
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <div className="email-wizard-pair">
                <Field id="campaign-delivery" label="Delivery time">
                  <FarmstandSelect
                    id="campaign-delivery"
                    value={scheduled ? 'later' : 'now'}
                    onChange={(event) => {
                      captureHeight();
                      setScheduled(event.target.value === 'later');
                      change({ localSchedule: null });
                    }}
                  >
                    <option value="now">Send now</option>
                    <option value="later">Schedule for later</option>
                  </FarmstandSelect>
                </Field>
                {scheduled && (
                  <Field
                    id="campaign-schedule"
                    label={`Local date and time (${timezone})`}
                  >
                    <Input
                      id="campaign-schedule"
                      type="datetime-local"
                      required
                      value={draft.localSchedule ?? ''}
                      onChange={(event) =>
                        change({ localSchedule: event.target.value || null })
                      }
                    />
                  </Field>
                )}
              </div>
              <p className="reward-field-help">
                Unsubmitted emails expire seven days after the requested time.
              </p>
            </>
          )}
          {step === last && (
            <>
              <ReadState
                loading={pending && !review}
                retry={() => void save(true)}
                skeleton="spinner"
                label="Building the bulk email preview"
              />
              {review && (
                <CampaignReviewBody review={review} purpose={draft.purpose} />
              )}
              {review &&
                review.blockers.some((code) =>
                  code.startsWith('MARKETING_'),
                ) && (
                  <RouteLink
                    variant="text"
                    to={href.replace(/campaigns$/, 'settings')}
                  >
                    Open Email Settings
                  </RouteLink>
                )}
              {review && !review.blockers.length && (
                <Alert severity="info">
                  Approving delivery reserves up to{' '}
                  {review.counts.eligible.toLocaleString()}
                  credits for {review.counts.eligible.toLocaleString()}{' '}
                  recipients. Eligibility is checked again before delivery.
                </Alert>
              )}
              {!review && !pending && error && (
                <FarmstandButton
                  variant="secondary"
                  onClick={() => void save(true)}
                >
                  Try the preview again
                </FarmstandButton>
              )}
            </>
          )}
        </div>
      </div>
      <div className="reward-wizard-actions">
        <FarmstandButton
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => (step > 0 ? move(step - 1) : onClose())}
        >
          <FarmstandIcon name="arrow-right" />
          {step > 0 ? 'Back' : 'Cancel'}
        </FarmstandButton>
        <div>
          <FarmstandButton
            type="button"
            variant="secondary"
            disabled={pending || !draft.name.trim()}
            onClick={() => void save(false)}
          >
            Save draft
          </FarmstandButton>
          {step < last ? (
            <FarmstandButton
              type="button"
              disabled={pending}
              onClick={() => {
                if (stageValid(stage.current)) move(step + 1);
              }}
            >
              Next
              <FarmstandIcon name="arrow-right" />
            </FarmstandButton>
          ) : (
            <FarmstandButton
              type="button"
              loading={pending && !!review}
              disabled={pending || !review || !!review.blockers.length}
              onClick={() => void send()}
            >
              <UtilityIcon name="check" />
              {review?.scheduledAt ? 'Schedule bulk email' : 'Send bulk email'}
            </FarmstandButton>
          )}
        </div>
      </div>
      <CampaignQuietHoursDialog
        warning={warningOpen ? review?.quietHoursWarning : null}
        scheduled={!!review?.scheduledAt}
        busy={pending}
        onClose={() => setWarningOpen(false)}
        onReschedule={() => {
          setWarningOpen(false);
          setScheduled(true);
          move(2);
        }}
        onConfirm={() => void send(true)}
      />
    </div>
  );
}
