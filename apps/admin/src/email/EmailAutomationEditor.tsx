import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Checkbox,
  Field,
  Input,
  Textarea,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPanel,
  FarmstandSelect,
} from '@market/ui/farmstand';
import { RouteLink } from '../vendor/common';
import { useWizardDialogHeight, WizardProgress } from '../WizardProgress';
import { stageValid } from './EmailCampaignComposer';
import type {
  AutomationCategory,
  AutomationConfiguration,
  AutomationDefinition,
  AutomationField,
  AutomationFields,
  AutomationItem,
  AutomationTiming,
} from '@market/api';

const defaults = (fields: AutomationField[]): AutomationFields =>
  Object.fromEntries(fields.map((field) => [field.key, field.defaultValue]));
export const automationCategories: Record<AutomationCategory, string> = {
  ORDERS: 'Orders and fulfillment',
  INVOICES: 'Invoices and payments',
  MARKETS: 'Markets and scheduling',
  APPLICATIONS: 'Applications and operations',
  LOYALTY: 'Loyalty and customer retention',
  PRODUCTS: 'Products',
};
const timingLabels: Record<AutomationTiming['kind'], string> = {
  IMMEDIATE: 'At the trigger time',
  ELAPSED_HOURS: 'After an elapsed delay',
  LOCAL_DATE: 'On a local calendar day',
  HOURS_BEFORE: 'Hours before the scheduled time',
};
type DayRange = AutomationDefinition['dayRange'];
const dayBounds = (followUp: boolean, range: DayRange): [number, number] =>
  followUp ? [1, 30] : (range ?? [-30, 30]);
const timingDefaults = (
  kind: AutomationTiming['kind'],
  followUp: boolean,
  range: DayRange = null,
): AutomationTiming => {
  if (kind === 'ELAPSED_HOURS') return { kind, hours: followUp ? 24 : 1 };
  if (kind === 'HOURS_BEFORE') return { kind, hours: 24 };
  if (kind === 'LOCAL_DATE') {
    // Start one day before a date-relative source, clamped to the definition's allowed range.
    const [min, max] = dayBounds(followUp, range);
    return {
      kind,
      days: Math.min(max, Math.max(min, followUp ? 1 : -1)),
      time: '09:00',
    };
  }
  return { kind };
};
const followUpKinds = (definition: AutomationDefinition) =>
  (definition.followUpTiming ?? definition.timing).filter(
    (kind) => kind !== 'IMMEDIATE' && kind !== 'HOURS_BEFORE',
  );

function newConfiguration(
  definition: AutomationDefinition,
): AutomationConfiguration {
  const recipient = definition.recipients[0]!;
  return {
    trigger: definition.key,
    fields: defaults(definition.fields),
    conditions: [],
    recipient: recipient.key,
    actions: [
      {
        key: definition.actions.find(
          (action) => action.purpose === recipient.purpose,
        )!.key,
        timing: timingDefaults(
          definition.timing[0]!,
          false,
          definition.dayRange,
        ),
      },
    ],
  };
}

function ConfigFields({
  fields,
  values,
  onChange,
}: {
  fields: AutomationField[];
  values: AutomationFields;
  onChange: (value: AutomationFields) => void;
}) {
  const prefix = useId();
  return fields.map((field) => {
    const id = prefix + field.key;
    const change = (value: AutomationFields[string]) =>
      onChange({ ...values, [field.key]: value });
    if (field.type === 'CHECKBOX')
      return (
        <label key={field.key} className="email-wizard-check">
          <Checkbox
            checked={Boolean(values[field.key])}
            onChange={(event) => change(event.target.checked)}
          />
          {field.label}
        </label>
      );
    return (
      <Field key={field.key} label={field.label} id={id}>
        {field.type === 'SELECT' ||
        (field.type === 'INTEGER' && field.options?.length) ? (
          <FarmstandSelect
            id={id}
            required
            value={String(values[field.key] ?? '')}
            onChange={(event) =>
              change(
                field.type === 'INTEGER'
                  ? Number(event.target.value)
                  : event.target.value,
              )
            }
          >
            {field.options?.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </FarmstandSelect>
        ) : (
          <Input
            id={id}
            required
            type={field.type === 'INTEGER' ? 'number' : 'time'}
            min={field.min ?? undefined}
            max={field.max ?? undefined}
            value={String(values[field.key] ?? '')}
            onChange={(event) =>
              change(
                field.type === 'INTEGER' && event.target.value !== ''
                  ? event.target.valueAsNumber
                  : event.target.value,
              )
            }
          />
        )}
      </Field>
    );
  });
}

const phaseMPurposes = [
  'LOYALTY_NOTIFICATION',
  'VENDOR_ANNOUNCEMENT',
  'RESTOCK',
  'PURCHASE_REMINDER',
  'SALES_AND_PROMOTIONS',
];
/** The Templates editor key for this automation's email; routes without a template open the list. */
function automationTemplateHref(
  href: string,
  definition: AutomationDefinition,
  config: AutomationConfiguration,
) {
  const purpose = definition.actions.find(
    (action) => action.key === config.actions[0]?.key,
  )?.purpose;
  if (
    !purpose ||
    [
      'PREORDER_WINDOW_OPEN',
      'DOCUMENT_EXPIRING',
      'APPLICATION_OPPORTUNITY',
    ].includes(purpose)
  )
    return href;
  // The subscriber market-day reminder is consented as MARKET_ANNOUNCEMENT but rendered as MARKET_REMINDER.
  const key = phaseMPurposes.includes(purpose)
    ? `${purpose}:${definition.key}`
    : purpose === 'MARKET_ANNOUNCEMENT'
      ? 'MARKET_REMINDER'
      : purpose;
  return `${href}?edit=${encodeURIComponent(key)}`;
}

const steps = ['Details', 'Trigger', 'Emails', 'Review & save'] as const;
const stageCopy = [
  [
    'Name this automation',
    'The name and description appear only in your automation list.',
  ],
  [
    'Choose what starts it',
    'Pick the event that triggers the automation and any conditions it must meet.',
  ],
  [
    'Choose the emails it sends',
    'Pick the recipients, the email and when it is sent. Add follow-ups where the trigger allows them.',
  ],
  [
    'Review and save',
    'Check the automation before you save it. Changes to an enabled automation publish immediately.',
  ],
] as const;
const describeTiming = (timing: AutomationTiming) =>
  timing.kind === 'ELAPSED_HOURS'
    ? `${timing.hours} hours after the trigger`
    : timing.kind === 'HOURS_BEFORE'
      ? `${timing.hours} hours before the scheduled time`
      : timing.kind === 'LOCAL_DATE'
        ? `${timing.days} calendar days from the date, at ${timing.time}`
        : timingLabels.IMMEDIATE;

/**
 * Create and edit an automation as a multi-step dialog, sharing the Generate
 * occurrences wizard presentation. Render inside a shared Dialog; the caller
 * runs the save command and resolves whether it succeeded.
 */
export function EmailAutomationEditor({
  item,
  definitions,
  onSave,
  onClose,
  pending,
  error,
  templatesHref,
}: {
  item?: AutomationItem;
  definitions: AutomationDefinition[];
  /** Email › Templates, when the operator may open it. */
  templatesHref?: string;
  onSave: (
    name: string,
    description: string,
    configuration: AutomationConfiguration,
  ) => Promise<boolean>;
  onClose: () => void;
  pending: boolean;
  error?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Unavailable definitions stay visible but cannot be selected for a new configuration.
  const selectable = definitions.filter(
    (definition) => !definition.unavailableReason,
  );
  const initial =
    definitions.find((definition) => definition.key === item?.triggerKey) ??
    selectable[0]!;
  const [config, setConfig] = useState<AutomationConfiguration>(
    () => item?.configuration ?? newConfiguration(initial),
  );
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState(false);
  const captureHeight = useWizardDialogHeight(
    root,
    `${step}:${saved}:${config.actions.length}:${config.conditions.length}:${!!error}`,
  );
  const previous = useRef(`${step}:${saved}`);
  useEffect(() => {
    const current = `${step}:${saved}`;
    if (previous.current !== current)
      heading.current?.focus({ preventScroll: true });
    previous.current = current;
  }, [step, saved]);
  const definition =
    definitions.find((definition) => definition.key === config.trigger) ??
    initial;
  const recipient = definition.recipients.find(
    (recipient) => recipient.key === config.recipient,
  )!;
  const allowedActions = definition.actions.filter(
    (action) => action.purpose === recipient.purpose,
  );
  const publishes = item?.status === 'ENABLED' || item?.status === 'BLOCKED';
  const last = steps.length - 1;
  const change = (next: AutomationConfiguration) => {
    captureHeight();
    setConfig(next);
  };
  const updateAction = (
    step: number,
    action: AutomationConfiguration['actions'][number],
  ) =>
    change({
      ...config,
      actions: config.actions.map((current, index) =>
        index === step ? action : current,
      ),
    });
  const timingField = (
    step: number,
    label: string,
    field: ReactNode,
    key = label,
  ) => (
    <Field id={`automation-${step}-${key.replace(/ /g, '-')}`} label={label}>
      {field}
    </Field>
  );
  function move(next: number) {
    captureHeight();
    setStep(next);
  }
  async function save() {
    if (!name.trim() || pending) return;
    if (await onSave(name.trim(), description.trim(), config)) {
      captureHeight();
      setSaved(true);
    }
  }

  if (saved)
    return (
      <div className="reward-wizard reward-published email-wizard" ref={root}>
        <div role="status" aria-live="polite">
          <span className="reward-published-check" aria-hidden="true">
            <UtilityIcon name="check" />
          </span>
          <h3 ref={heading} tabIndex={-1}>
            {publishes
              ? 'Automation published'
              : item
                ? 'Automation saved'
                : 'Automation created'}
          </h3>
          <p>
            {publishes
              ? `${name.trim()} runs with your changes from now on.`
              : `${name.trim()} is saved. It appears in your automation list.`}
          </p>
        </div>
        <FarmstandButton onClick={onClose}>Done</FarmstandButton>
      </div>
    );

  return (
    <div className="reward-wizard email-wizard" ref={root}>
      <WizardProgress steps={steps} step={step} label="Automation progress" />
      <div className="reward-stage" key={step} ref={stage}>
        <div className="reward-stage-heading">
          <h3 ref={heading} tabIndex={-1}>
            {stageCopy[step]![0]}
          </h3>
          <p>{stageCopy[step]![1]}</p>
        </div>
        <div className="email-wizard-fields">
          {step === 0 && (
            <>
              <Field id="automation-name" label="Name">
                <Input
                  id="automation-name"
                  value={name}
                  required
                  maxLength={100}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field id="automation-description" label="Description">
                <Textarea
                  id="automation-description"
                  value={description}
                  maxLength={500}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
            </>
          )}
          {step === 1 && (
            <>
              <Field
                id="automation-trigger"
                label="Trigger"
                info={definition.description}
              >
                <FarmstandSelect
                  id="automation-trigger"
                  value={definition.key}
                  onChange={(event) => {
                    const selected = definitions.find(
                      (option) => option.key === event.target.value,
                    );
                    if (selected) change(newConfiguration(selected));
                  }}
                >
                  {(
                    Object.keys(automationCategories) as AutomationCategory[]
                  ).map((category) => {
                    const options = definitions.filter(
                      (option) => option.category === category,
                    );
                    return options.length ? (
                      <optgroup
                        key={category}
                        label={automationCategories[category]}
                      >
                        {options.map((option) => (
                          <option
                            key={option.key}
                            value={option.key}
                            disabled={!!option.unavailableReason}
                          >
                            {option.label}
                            {option.unavailableReason ? ' (unavailable)' : ''}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </FarmstandSelect>
              </Field>
              {!!definition.fields.length && (
                <div className="email-wizard-pair">
                  <ConfigFields
                    fields={definition.fields}
                    values={config.fields}
                    onChange={(fields) => setConfig({ ...config, fields })}
                  />
                </div>
              )}
              {!!definition.conditions.length && (
                <fieldset className="email-wizard-choices">
                  <legend>Conditions</legend>
                  {definition.conditions.map((condition) => {
                    const selected = config.conditions.find(
                      (value) => value.key === condition.key,
                    );
                    return (
                      <div key={condition.key} className="email-wizard-fields">
                        <label className="email-wizard-check">
                          <Checkbox
                            checked={!!selected}
                            onChange={(event) =>
                              change({
                                ...config,
                                conditions: event.target.checked
                                  ? [
                                      ...config.conditions,
                                      {
                                        key: condition.key,
                                        fields: defaults(condition.fields),
                                      },
                                    ]
                                  : config.conditions.filter(
                                      (value) => value.key !== condition.key,
                                    ),
                              })
                            }
                          />
                          {condition.label}
                        </label>
                        {selected && (
                          <div className="email-wizard-pair">
                            <ConfigFields
                              fields={condition.fields}
                              values={selected.fields}
                              onChange={(fields) =>
                                setConfig({
                                  ...config,
                                  conditions: config.conditions.map((value) =>
                                    value.key === condition.key
                                      ? { ...value, fields }
                                      : value,
                                  ),
                                })
                              }
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <Field
                id="automation-recipient"
                label="Recipients"
                info={`${recipient.description} ${
                  recipient.classification === 'MARKETING'
                    ? 'Only customers with a current subscription for this purpose receive it.'
                    : 'Recipients come only from the record that triggers the email; addresses cannot be entered.'
                }`}
              >
                <FarmstandSelect
                  id="automation-recipient"
                  value={recipient.key}
                  onChange={(event) => {
                    const next = definition.recipients.find(
                      (option) => option.key === event.target.value,
                    )!;
                    const action = definition.actions.find(
                      (option) => option.purpose === next.purpose,
                    )!;
                    change({
                      ...config,
                      recipient: next.key,
                      actions: config.actions.map((value) => ({
                        ...value,
                        key: action.key,
                      })),
                    });
                  }}
                >
                  {definition.recipients.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </FarmstandSelect>
              </Field>
              {config.actions.map(({ key, timing }, step) => {
                const action = allowedActions.find(
                  (option) => option.key === key,
                )!;
                const timings =
                  step === 0 ? definition.timing : followUpKinds(definition);
                const [minDays, maxDays] = dayBounds(
                  step > 0,
                  definition.dayRange,
                );
                return (
                  <FarmstandPanel
                    as="section"
                    className="email-wizard-step"
                    key={step}
                    aria-label={step === 0 ? 'Email action' : 'Follow-up email'}
                  >
                    <h4>
                      {step === 0 ? 'Email action' : `Follow-up email ${step}`}
                    </h4>
                    <div className="email-wizard-pair">
                      {timingField(
                        step,
                        'Email',
                        <FarmstandSelect
                          id={`automation-${step}-Email`}
                          value={key}
                          onChange={(event) =>
                            updateAction(step, {
                              key: event.target.value,
                              timing,
                            })
                          }
                        >
                          {allowedActions.map((option) => (
                            <option key={option.key} value={option.key}>
                              {option.contentLabel}
                            </option>
                          ))}
                        </FarmstandSelect>,
                      )}
                      {timingField(
                        step,
                        'Timing',
                        <FarmstandSelect
                          id={`automation-${step}-Timing`}
                          value={timing.kind}
                          onChange={(event) =>
                            updateAction(step, {
                              key,
                              timing: timingDefaults(
                                event.target.value as AutomationTiming['kind'],
                                step > 0,
                                definition.dayRange,
                              ),
                            })
                          }
                        >
                          {timings.map((kind) => (
                            <option key={kind} value={kind}>
                              {timingLabels[kind]}
                            </option>
                          ))}
                        </FarmstandSelect>,
                      )}
                      {timing.kind === 'ELAPSED_HOURS' &&
                        timingField(
                          step,
                          'Delay in hours',
                          <Input
                            id={`automation-${step}-Delay-in-hours`}
                            type="number"
                            min={step > 0 ? 1 : 0}
                            max={720}
                            required
                            value={
                              Number.isNaN(timing.hours) ? '' : timing.hours
                            }
                            onChange={(event) =>
                              updateAction(step, {
                                key,
                                timing: {
                                  ...timing,
                                  hours: event.target.valueAsNumber,
                                },
                              })
                            }
                          />,
                        )}
                      {timing.kind === 'HOURS_BEFORE' &&
                        timingField(
                          step,
                          'Hours before',
                          <Input
                            id={`automation-${step}-Hours-before`}
                            type="number"
                            min={1}
                            max={720}
                            required
                            value={
                              Number.isNaN(timing.hours) ? '' : timing.hours
                            }
                            onChange={(event) =>
                              updateAction(step, {
                                key,
                                timing: {
                                  ...timing,
                                  hours: event.target.valueAsNumber,
                                },
                              })
                            }
                          />,
                        )}
                      {timing.kind === 'LOCAL_DATE' && (
                        <>
                          {timingField(
                            step,
                            step > 0
                              ? 'Days after the previous email'
                              : 'Calendar days from the scheduled date',
                            <Input
                              id={`automation-${step}-Calendar-days`}
                              type="number"
                              min={minDays}
                              max={maxDays}
                              required
                              value={
                                Number.isNaN(timing.days) ? '' : timing.days
                              }
                              onChange={(event) =>
                                updateAction(step, {
                                  key,
                                  timing: {
                                    ...timing,
                                    days: event.target.valueAsNumber,
                                  },
                                })
                              }
                            />,
                            'Calendar days',
                          )}
                          {timingField(
                            step,
                            'Local time',
                            <Input
                              id={`automation-${step}-Local-time`}
                              type="time"
                              required
                              value={timing.time}
                              onChange={(event) =>
                                updateAction(step, {
                                  key,
                                  timing: {
                                    ...timing,
                                    time: event.target.value,
                                  },
                                })
                              }
                            />,
                          )}
                        </>
                      )}
                    </div>
                    <p className="reward-field-help">
                      {action.description}{' '}
                      {action.credits === 'INCLUDED'
                        ? 'Included notification. It does not use email credits.'
                        : 'Uses email credits when metered.'}
                    </p>
                    {step > 0 && step === config.actions.length - 1 && (
                      <div>
                        <FarmstandButton
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            change({
                              ...config,
                              actions: config.actions.slice(0, step),
                            })
                          }
                        >
                          <FarmstandIcon name="trash" />
                          Remove follow-up
                        </FarmstandButton>
                      </div>
                    )}
                  </FarmstandPanel>
                );
              })}
              {definition.followUps &&
                config.actions.length < 3 &&
                followUpKinds(definition).length > 0 && (
                  <div>
                    <FarmstandButton
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        change({
                          ...config,
                          actions: [
                            ...config.actions,
                            {
                              key: allowedActions[0]!.key,
                              timing: timingDefaults(
                                followUpKinds(definition)[0]!,
                                true,
                              ),
                            },
                          ],
                        })
                      }
                    >
                      <FarmstandIcon name="plus" />
                      Add follow-up
                    </FarmstandButton>
                  </div>
                )}
            </>
          )}
          {step === last && (
            <>
              <dl className="market-application-facts email-modal-facts">
                <div>
                  <dt>Name</dt>
                  <dd>{name.trim()}</dd>
                </div>
                {description.trim() && (
                  <div>
                    <dt>Description</dt>
                    <dd>{description.trim()}</dd>
                  </div>
                )}
                <div>
                  <dt>Trigger</dt>
                  <dd>{definition.label}</dd>
                </div>
                {!!config.conditions.length && (
                  <div>
                    <dt>Conditions</dt>
                    <dd>
                      {config.conditions
                        .map(
                          (value) =>
                            definition.conditions.find(
                              (condition) => condition.key === value.key,
                            )?.label ?? value.key,
                        )
                        .join(', ')}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Recipients</dt>
                  <dd>{recipient.label}</dd>
                </div>
                {config.actions.map(({ key, timing }, index) => (
                  <div key={index}>
                    <dt>{index === 0 ? 'Email' : `Follow-up ${index}`}</dt>
                    <dd>
                      {allowedActions.find((option) => option.key === key)
                        ?.contentLabel ?? key}{' '}
                      · {describeTiming(timing)}
                    </dd>
                  </div>
                ))}
              </dl>
              {templatesHref && (
                <p className="reward-field-help">
                  This email uses its template in Email templates.{' '}
                  <RouteLink
                    variant="text"
                    to={automationTemplateHref(
                      templatesHref,
                      definition,
                      config,
                    )}
                  >
                    Edit email template
                  </RouteLink>
                </p>
              )}
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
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
          {step < last ? (
            <FarmstandButton
              type="button"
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
              loading={pending}
              disabled={pending || !name.trim()}
              onClick={() => void save()}
            >
              <UtilityIcon name="check" />
              {publishes ? 'Publish changes' : 'Save draft'}
            </FarmstandButton>
          )}
        </div>
      </div>
    </div>
  );
}
