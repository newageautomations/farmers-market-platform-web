import { useCallback, useId, useState } from 'react';
import {
  safeError,
  type AppError,
  type EmailAudienceApi,
  type EmailAudienceEntry,
  type EmailAudienceFilter,
  type EmailAudienceFilterDefinition,
  type EmailAudiencePreview,
  type EmailAudiencePurpose,
  type EmailAudienceSegmentDetail,
  type EmailAudienceSegmentInput,
} from '@market/api';
import { Dialog, ErrorState, Field, Input, Textarea } from '@market/ui';
import {
  FarmstandButton,
  FarmstandPagination,
  FarmstandSearch,
  FarmstandSelect,
} from '@market/ui/farmstand';
import { ReadState, useRead } from '../vendor/common';
import {
  AudienceContacts,
  AudiencePurposeField,
  audienceLabels,
} from './AudienceContacts';
import { emailPurposeLabels } from './EmailActivity';

const operatorLabels: Record<string, string> = {
  AT_LEAST: 'At least',
  AT_MOST: 'At most',
  EQUALS: 'Equals',
  ON_OR_AFTER: 'On or after',
  ON_OR_BEFORE: 'On or before',
};
const choiceLabel = (value: string) =>
  value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (initial) => initial.toUpperCase());
const selectionLimit = 500;

function blankFilter(
  field?: EmailAudienceFilterDefinition,
): EmailAudienceFilter {
  return {
    key: field?.key ?? '',
    operator: field?.operators[0] ?? '',
    value: field?.choices?.[0] ?? (field?.kind === 'BOOLEAN' ? 'true' : ''),
    currency: undefined,
    end: undefined,
    purpose: undefined,
    start: undefined,
  };
}

function FilterOptionField({
  api,
  audience,
  field,
  value,
  onChange,
}: {
  api: EmailAudienceApi;
  audience: EmailAudienceEntry['audience'];
  field: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [skip, setSkip] = useState(0);
  const load = useCallback(
    () => api.filterOptions(audience, field, search, value, skip),
    [api, audience, field, search, value, skip],
  );
  const query = useRead(`${field}:${search}:${value}:${skip}`, load);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const label = field === 'purchased-product' ? 'Product' : 'Market occurrence';
  const applySearch = () => {
    setSearch(draft.trim());
    setSkip(0);
  };
  return (
    <div className="audience-filter-options">
      <div className="email-filters email-search-form">
        <FarmstandSearch
          aria-label={`Search ${label.toLowerCase()} options`}
          placeholder={`Search ${label.toLowerCase()} options`}
          value={draft}
          maxLength={150}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              applySearch();
            }
          }}
        />
        <FarmstandButton variant="secondary" onClick={applySearch}>
          Search
        </FarmstandButton>
      </div>
      <Field id={id} label={label}>
        <FarmstandSelect
          id={id}
          value={value}
          required
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{`Choose a ${label.toLowerCase()}`}</option>
          {value && !items.some((item) => item.id === value) && (
            <option value={value}>
              {query.data?.selected?.label ??
                `Selected ${label.toLowerCase()} #${value}`}
            </option>
          )}
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </FarmstandSelect>
      </Field>
      <ReadState
        {...query}
        retry={query.refresh}
        skeleton="spinner"
        label="Loading filter choices"
      />
      {query.data && !total && <p>No matching choices</p>}
      {(skip > 0 || total > 20) && (
        <FarmstandPagination
          label={`${label} choices`}
          summary={`${skip + 1}–${skip + items.length} of ${total}`}
          hasPrevious={skip > 0}
          hasNext={skip + 20 < total}
          onPrevious={() => setSkip(Math.max(0, skip - 20))}
          onNext={() => setSkip(skip + 20)}
        />
      )}
    </div>
  );
}

function SegmentFilter({
  api,
  filter,
  entry,
  onChange,
  onRemove,
}: {
  api: EmailAudienceApi;
  filter: EmailAudienceFilter;
  entry: EmailAudienceEntry;
  onChange: (filter: EmailAudienceFilter) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const field = entry.filters.find((f) => f.key === filter.key);
  const set = (fields: Partial<EmailAudienceFilter>) =>
    onChange({ ...filter, ...fields });
  const choices =
    field?.kind === 'BOOLEAN' ? ['true', 'false'] : field?.choices;
  return (
    <div className="audience-filter-row">
      <Field id={id + '-field'} label="Filter">
        <FarmstandSelect
          id={id + '-field'}
          value={filter.key}
          onChange={(event) =>
            onChange(
              blankFilter(
                entry.filters.find((f) => f.key === event.target.value),
              ),
            )
          }
        >
          <option value="">Choose a filter</option>
          {entry.filters.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </FarmstandSelect>
      </Field>
      {field && (
        <>
          {field.operators.length > 1 && (
            <Field id={id + '-operator'} label="Comparison">
              <FarmstandSelect
                id={id + '-operator'}
                value={filter.operator}
                onChange={(event) => set({ operator: event.target.value })}
              >
                {field.operators.map((operator) => (
                  <option key={operator} value={operator}>
                    {operatorLabels[operator] ?? operator}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
          )}
          {field.kind === 'SUBSCRIPTION' && (
            <Field id={id + '-purpose'} label="Purpose">
              <FarmstandSelect
                id={id + '-purpose'}
                required
                value={filter.purpose ?? ''}
                onChange={(event) =>
                  set({
                    purpose: entry.purposes.find(
                      (p) => p === event.target.value,
                    ),
                  })
                }
              >
                <option value="">Choose a purpose</option>
                {entry.purposes.map((purpose) => (
                  <option key={purpose} value={purpose}>
                    {emailPurposeLabels[purpose]}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
          )}
          {field.kind.startsWith('SPENDING') && (
            <Field id={id + '-currency'} label="Currency code">
              <Input
                id={id + '-currency'}
                maxLength={3}
                pattern="[A-Z]{3}"
                value={filter.currency ?? ''}
                placeholder="USD"
                required
                onChange={(event) =>
                  set({ currency: event.target.value.toUpperCase() })
                }
              />
            </Field>
          )}
          {field.kind === 'ID' ? (
            <FilterOptionField
              key={field.key}
              api={api}
              audience={entry.audience}
              field={field.key}
              value={filter.value}
              onChange={(value) => set({ value })}
            />
          ) : (
            <Field
              id={id + '-value'}
              label={
                field.kind.startsWith('SPENDING')
                  ? 'Amount in minor units'
                  : field.kind === 'DATE'
                    ? 'Date'
                    : 'Value'
              }
            >
              {choices ? (
                <FarmstandSelect
                  id={id + '-value'}
                  value={filter.value}
                  onChange={(event) => set({ value: event.target.value })}
                >
                  {choices.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice === 'true'
                        ? 'Yes'
                        : choice === 'false'
                          ? 'No'
                          : choiceLabel(choice)}
                    </option>
                  ))}
                </FarmstandSelect>
              ) : (
                <Input
                  id={id + '-value'}
                  type={field.kind === 'DATE' ? 'date' : 'number'}
                  min={field.kind === 'DATE' ? undefined : 0}
                  step={field.kind === 'DATE' ? undefined : 1}
                  value={filter.value}
                  required
                  onChange={(event) => set({ value: event.target.value })}
                />
              )}
            </Field>
          )}
          {field.kind === 'SPENDING_RANGE' && (
            <>
              <Field id={id + '-start'} label="From date">
                <Input
                  id={id + '-start'}
                  type="date"
                  required
                  value={filter.start ?? ''}
                  onChange={(event) => set({ start: event.target.value })}
                />
              </Field>
              <Field id={id + '-end'} label="Through date">
                <Input
                  id={id + '-end'}
                  type="date"
                  required
                  value={filter.end ?? ''}
                  min={filter.start ?? undefined}
                  onChange={(event) => set({ end: event.target.value })}
                />
              </Field>
            </>
          )}
        </>
      )}
      <FarmstandButton variant="secondary" onClick={onRemove}>
        Remove filter
      </FarmstandButton>
    </div>
  );
}

export function AudienceSegmentEditor({
  api,
  types,
  initial,
  segment,
  duplicate,
  onClose,
  onSave,
}: {
  api: EmailAudienceApi;
  types: readonly EmailAudienceEntry[];
  initial: EmailAudienceEntry;
  segment?: EmailAudienceSegmentDetail;
  duplicate?: boolean;
  onClose: () => void;
  onSave: (audience: EmailAudienceEntry['audience']) => void;
}) {
  const id = useId();
  const [audience, setAudience] = useState(
    segment?.audience ?? initial.audience,
  );
  const [name, setName] = useState(
    segment
      ? duplicate
        ? `Copy of ${segment.name}`.slice(0, 100)
        : segment.name
      : '',
  );
  const [description, setDescription] = useState(segment?.description ?? '');
  const [mode, setMode] = useState<EmailAudiencePreview['mode']>(
    segment?.mode ?? 'DYNAMIC',
  );
  const [filters, setFilters] = useState<
    { filter: EmailAudienceFilter; id: number }[]
  >((segment?.filters ?? []).map((filter, index) => ({ filter, id: index })));
  const [nextFilter, setNextFilter] = useState(filters.length);
  const [references, setReferences] = useState<readonly string[]>(
    segment?.references ?? [],
  );
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [purpose, setPurpose] = useState<EmailAudiencePurpose>();
  const [preview, setPreview] = useState<EmailAudiencePreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError>();
  const entry = types.find((t) => t.audience === audience) ?? initial;
  const editing = !!segment && !duplicate;
  const configuration = (): EmailAudiencePreview => ({
    mode,
    filters: mode === 'DYNAMIC' ? filters.map((row) => row.filter) : undefined,
    references: mode === 'MANUAL' ? references : undefined,
  });
  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(undefined);
    const input: EmailAudienceSegmentInput = {
      ...configuration(),
      audience,
      name,
      description,
      id: editing ? segment?.id : undefined,
      revision: editing ? segment?.revision : undefined,
    };
    try {
      await api.save(input);
      onSave(audience);
    } catch (err) {
      setError(safeError(err));
    } finally {
      setBusy(false);
    }
  }
  const toggle = (reference: string) => {
    setReferences((previous) =>
      previous.includes(reference)
        ? previous.filter((item) => item !== reference)
        : [...previous, reference],
    );
    setPreview(undefined);
  };
  const ready =
    mode === 'MANUAL' ||
    filters.every(({ filter }) => !!filter.key && !!filter.value);
  return (
    <Dialog
      open
      size="wide"
      busy={busy}
      title={
        editing
          ? 'Edit segment'
          : duplicate
            ? 'Duplicate segment'
            : 'Create segment'
      }
      onClose={() => {
        if (!busy) onClose();
      }}
      className="farmstand-controls"
    >
      <form
        className="email-modal"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <ErrorState error={error} />}
        <Field id={id + '-name'} label="Name">
          <Input
            id={id + '-name'}
            maxLength={100}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field id={id + '-description'} label="Description">
          <Textarea
            id={id + '-description'}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="email-wizard-pair">
          <Field id={id + '-audience'} label="Audience type">
            <FarmstandSelect
              id={id + '-audience'}
              value={audience}
              onChange={(event) => {
                const type = types.find(
                  (t) => t.audience === event.target.value,
                );
                if (type) {
                  setAudience(type.audience);
                  setFilters([]);
                  setReferences([]);
                  setPurpose(undefined);
                  setPreview(undefined);
                  setSelectedOnly(false);
                }
              }}
            >
              {types.map((t) => (
                <option key={t.audience} value={t.audience}>
                  {audienceLabels[t.audience]}
                </option>
              ))}
            </FarmstandSelect>
          </Field>
          <Field id={id + '-mode'} label="Membership">
            <FarmstandSelect
              id={id + '-mode'}
              value={mode}
              onChange={(event) => {
                setMode(event.target.value === 'MANUAL' ? 'MANUAL' : 'DYNAMIC');
                setPreview(undefined);
              }}
            >
              <option value="DYNAMIC">Dynamic filters</option>
              <option value="MANUAL">Selected contacts</option>
            </FarmstandSelect>
          </Field>
        </div>
        {mode === 'DYNAMIC' ? (
          <>
            <p className="reward-field-help">
              {filters.length
                ? 'Contacts must match every filter.'
                : 'This segment matches every accessible contact in the selected audience.'}
            </p>
            {filters.map((row) => (
              <SegmentFilter
                key={row.id}
                api={api}
                filter={row.filter}
                entry={entry}
                onChange={(filter) => {
                  setFilters((previous) =>
                    previous.map((item) =>
                      item.id === row.id ? { ...row, filter } : item,
                    ),
                  );
                  setPreview(undefined);
                }}
                onRemove={() => {
                  setFilters((previous) =>
                    previous.filter((item) => item.id !== row.id),
                  );
                  setPreview(undefined);
                }}
              />
            ))}
            <div>
              <FarmstandButton
                variant="secondary"
                disabled={filters.length >= 12 || !entry.filters.length}
                onClick={() => {
                  setFilters((previous) => [
                    ...previous,
                    { id: nextFilter, filter: blankFilter() },
                  ]);
                  setNextFilter(nextFilter + 1);
                  setPreview(undefined);
                }}
              >
                Add filter
              </FarmstandButton>
            </div>
          </>
        ) : (
          <>
            <div className="email-toolbar">
              <span className="reward-field-help">
                {references.length} selected of {selectionLimit} allowed
              </span>
              <FarmstandButton
                variant="secondary"
                onClick={() => setSelectedOnly(!selectedOnly)}
              >
                {selectedOnly
                  ? 'Browse all contacts'
                  : 'Show selected contacts'}
              </FarmstandButton>
            </div>
            <AudienceContacts
              key={`${entry.audience}:${selectedOnly}`}
              entry={entry}
              api={api}
              filter={selectedOnly ? { preview: configuration() } : undefined}
              selection={{ references, toggle, limit: selectionLimit }}
            />
          </>
        )}
        <div className="email-filters">
          {!!entry.purposes.length && (
            <AudiencePurposeField
              hideLabel
              purposes={entry.purposes}
              value={purpose}
              onChange={setPurpose}
              emptyLabel="Matching contacts only"
            />
          )}
          <FarmstandButton
            variant="secondary"
            disabled={!ready || busy}
            onClick={() => setPreview(configuration())}
          >
            Preview matches
          </FarmstandButton>
        </div>
        {preview && (
          <AudienceContacts
            key={`${JSON.stringify(preview)}:${purpose ?? ''}`}
            api={api}
            entry={entry}
            filter={{ purpose, preview }}
          />
        )}
        <div className="ui-actions ui-modal-actions">
          <FarmstandButton
            variant="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </FarmstandButton>
          <FarmstandButton
            type="submit"
            loading={busy}
            disabled={busy || !ready || !name.trim()}
          >
            Save segment
          </FarmstandButton>
        </div>
      </form>
    </Dialog>
  );
}

export function SavedSegmentPreview({
  api,
  entry,
  segment,
  onClose,
}: {
  api: EmailAudienceApi;
  entry: EmailAudienceEntry;
  segment: { id: string; name: string };
  onClose: () => void;
}) {
  const [purpose, setPurpose] = useState<EmailAudiencePurpose>();
  return (
    <Dialog
      open
      size="wide"
      title={segment.name}
      onClose={onClose}
      className="farmstand-controls"
    >
      <div className="email-modal">
        {!!entry.purposes.length && (
          <div className="email-filters">
            <AudiencePurposeField
              hideLabel
              purposes={entry.purposes}
              value={purpose}
              onChange={setPurpose}
              emptyLabel="Matching contacts only"
            />
          </div>
        )}
        <AudienceContacts
          key={purpose ?? ''}
          api={api}
          entry={entry}
          filter={{ purpose, segmentId: segment.id }}
        />
      </div>
    </Dialog>
  );
}
