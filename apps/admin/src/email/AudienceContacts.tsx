import { useCallback, useId, useState } from 'react';
import type {
  EmailAudienceApi,
  EmailAudienceContact,
  EmailAudienceEligibility,
  EmailAudienceEntry,
  EmailAudiencePageInput,
  EmailAudiencePurpose,
} from '@market/api';
import { Badge, Checkbox, EmptyState, Field } from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandPagination,
  FarmstandSearch,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import { usePhoneRecords } from '../market/mobile';
import { ReadState, useRead } from '../vendor/common';
import { emailPurposeLabels, selectableRow } from './EmailActivity';

export const audienceLabels = {
  CUSTOMERS: 'Customers',
  VENDORS: 'Vendors and applicants',
  EXTERNAL: 'External invoice recipients',
};
const relationshipLabels: Record<string, string> = {
  PURCHASE: 'Purchase',
  SUBSCRIPTION: 'Email preference',
  FOLLOW: 'Storefront follower',
  LOYALTY: 'Loyalty wallet',
  DIRECTORY: 'Directory',
  APPLICANT: 'Applicant',
  PARTICIPATION: 'Confirmed participation',
  PREVIOUS_PARTICIPATION: 'Previous participation',
  INVOICE: 'Invoice',
};
const contactTypes: Record<string, string> = {
  CUSTOMER: 'Customer',
  VENDOR: 'Vendor',
  EXTERNAL_VENDOR: 'External Vendor',
  INVOICE_RECIPIENT: 'Invoice recipient',
};
const statusLabels: Record<string, string> = {
  SUBSCRIBED: 'Subscribed',
  UNSUBSCRIBED: 'Unsubscribed',
  NOT_SUBSCRIBED: 'Not subscribed',
  UNAVAILABLE: 'Unavailable for sending',
};
export const contactName = (row: EmailAudienceContact) =>
  row.name ||
  row.businessName ||
  `${contactTypes[row.kind] || 'Contact'} #${row.reference.split(':')[1]}`;
export const contactTypeName = (kind: string) => contactTypes[kind] ?? kind;
export const relationshipName = (value: string) =>
  relationshipLabels[value] ?? value;
const pageSize = 20;

export function AudiencePurposeField({
  purposes,
  value,
  onChange,
  emptyLabel = 'All purposes',
  hideLabel = false,
}: {
  purposes: readonly EmailAudiencePurpose[];
  value: EmailAudiencePurpose | undefined;
  onChange: (value: EmailAudiencePurpose | undefined) => void;
  emptyLabel?: string;
  /** Filter rows hide the label visually, as the other list filters do. */
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <Field
      id={id}
      label={
        hideLabel ? (
          <span className="sr-only">Communication purpose</span>
        ) : (
          'Communication purpose'
        )
      }
    >
      <FarmstandSelect
        id={id}
        value={value ?? ''}
        onChange={(event) =>
          onChange(purposes.find((p) => p === event.target.value))
        }
      >
        <option value="">{emptyLabel}</option>
        {purposes.map((purpose) => (
          <option key={purpose} value={purpose}>
            {emailPurposeLabels[purpose]}
          </option>
        ))}
      </FarmstandSelect>
    </Field>
  );
}

export function AudienceSubscriptionStatus({ value }: { value: string }) {
  return (
    <Badge
      tone={
        value === 'SUBSCRIBED'
          ? 'success'
          : value === 'UNAVAILABLE'
            ? 'warning'
            : 'neutral'
      }
    >
      {statusLabels[value] ?? value}
    </Badge>
  );
}

function AudienceSubscriptions({
  row,
  purposes,
}: {
  row: EmailAudienceContact;
  purposes: readonly EmailAudiencePurpose[];
}) {
  if (!purposes.length) return <>Unavailable</>;
  const relevant = row.subscriptions.filter(({ purpose }) =>
    purposes.includes(purpose),
  );
  if (!relevant.length)
    return <AudienceSubscriptionStatus value="NOT_SUBSCRIBED" />;
  return (
    <ul className="audience-subscriptions">
      {relevant.map(({ purpose, status }) => (
        <li key={purpose}>
          {emailPurposeLabels[purpose]}{' '}
          <AudienceSubscriptionStatus value={status} />
        </li>
      ))}
    </ul>
  );
}

export function AudienceEligibility({
  counts,
}: {
  counts: EmailAudienceEligibility;
}) {
  return (
    <div aria-live="polite" className="audience-preview-counts">
      <p>
        <strong>{counts.matching.toLocaleString()}</strong> matching ·{' '}
        <strong>{counts.eligible.toLocaleString()}</strong> potentially eligible
        · {counts.withoutConsent.toLocaleString()} without current consent ·{' '}
        {counts.withoutDestination.toLocaleString()} without a usable address ·{' '}
        {counts.excluded.toLocaleString()} unavailable or duplicate
      </p>
      <p>
        Delivery depends on the message, timing, sending limits and available
        credits.
      </p>
    </div>
  );
}

type Selection = {
  references: readonly string[];
  toggle: (reference: string) => void;
  limit: number;
};

export function AudienceContacts({
  api,
  entry,
  subscriberView = false,
  filter,
  selectionPurpose,
  onSelect,
  selected,
  selection,
  revision = 0,
}: {
  api: EmailAudienceApi;
  entry: EmailAudienceEntry;
  subscriberView?: boolean;
  filter?: Pick<EmailAudiencePageInput, 'preview' | 'segmentId' | 'purpose'>;
  selectionPurpose?: EmailAudiencePurpose;
  onSelect?: (reference: string) => void;
  /** The contact shown in the side panel, highlighted in the list. */
  selected?: string;
  selection?: Selection;
  revision?: number;
}) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [skip, setSkip] = useState(0);
  const [relationship, setRelationship] = useState('');
  const [selectedPurpose, setPurpose] = useState<EmailAudiencePurpose>();
  const [status, setStatus] = useState('');
  const id = useId();
  const audience = entry.audience;
  const purpose = filter?.purpose ?? selectionPurpose ?? selectedPurpose;
  const inputKey = JSON.stringify({
    audience,
    search,
    relationship,
    purpose,
    status,
    skip,
    filter,
    subscriberView,
    revision,
  });
  const preview = filter?.preview;
  const segmentId = filter?.segmentId;
  const load = useCallback(
    () =>
      api.list({
        audience,
        search,
        relationship: relationship || undefined,
        purpose,
        status: status || undefined,
        take: pageSize,
        skip,
        preview,
        segmentId,
        subscriberOnly: subscriberView,
      }),
    [
      api,
      audience,
      purpose,
      preview,
      relationship,
      search,
      segmentId,
      skip,
      status,
      subscriberView,
    ],
  );
  const query = useRead(inputKey, load);
  const phone = usePhoneRecords();
  const contactList = !!onSelect && !selection;
  const rows = query.data?.items ?? [];
  const purposes = purpose ? [purpose] : entry.purposes;
  const relationshipKeys =
    audience === 'CUSTOMERS'
      ? ['PURCHASE', 'SUBSCRIPTION', 'FOLLOW', 'LOYALTY']
      : audience === 'VENDORS'
        ? [
            'DIRECTORY',
            'APPLICANT',
            'PARTICIPATION',
            'PREVIOUS_PARTICIPATION',
            'SUBSCRIPTION',
          ]
        : ['INVOICE'];
  return (
    <>
      {!filter && (
        <div className="email-filters">
          <form
            role="search"
            className="email-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(draft.trim());
              setSkip(0);
            }}
          >
            <FarmstandSearch
              aria-label="Search contacts"
              placeholder="Search authorized contact details"
              value={draft}
              maxLength={200}
              onChange={(event) => {
                setDraft(event.target.value);
                if (!event.target.value) {
                  setSearch('');
                  setSkip(0);
                }
              }}
            />
            <FarmstandButton type="submit" variant="secondary">
              Search
            </FarmstandButton>
          </form>
          {!subscriberView && !selection && relationshipKeys.length > 1 && (
            <Field
              id={id + '-relationship'}
              label={<span className="sr-only">Relationship</span>}
            >
              <FarmstandSelect
                id={id + '-relationship'}
                value={relationship}
                onChange={(event) => {
                  setRelationship(event.target.value);
                  setSkip(0);
                }}
              >
                <option value="">All relationships</option>
                {relationshipKeys.map((key) => (
                  <option key={key} value={key}>
                    {relationshipName(key)}
                  </option>
                ))}
              </FarmstandSelect>
            </Field>
          )}
          {subscriberView && (
            <>
              <AudiencePurposeField
                hideLabel
                purposes={entry.purposes}
                value={selectedPurpose}
                onChange={(value) => {
                  setPurpose(value);
                  setStatus('');
                  setSkip(0);
                }}
              />
              <Field
                id={id + '-status'}
                label={<span className="sr-only">Status</span>}
              >
                <FarmstandSelect
                  id={id + '-status'}
                  disabled={!purpose}
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setSkip(0);
                  }}
                >
                  <option value="">All statuses</option>
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </FarmstandSelect>
              </Field>
            </>
          )}
        </div>
      )}
      <ReadState
        {...query}
        retry={query.refresh}
        label="Loading audience contacts"
      />
      {query.data?.eligibility && (
        <AudienceEligibility counts={query.data.eligibility} />
      )}
      {filter && !purpose && query.data && (
        <p className="markets-list-note">
          {query.data.totalItems.toLocaleString()} matching contacts
        </p>
      )}
      {query.data && !rows.length && (
        <EmptyState
          title={filter ? 'No matching contacts' : 'No contacts found'}
        />
      )}
      {!!rows.length && (
        <FarmstandTable
          label={subscriberView ? 'Audience subscribers' : 'Audience contacts'}
          headings={
            selection
              ? [
                  'Select',
                  'Name',
                  ...(selectionPurpose ? ['Email subscription'] : []),
                  'Business',
                  'Email',
                  'Relationship',
                ]
              : contactList
                ? ['Name', 'Email']
                : [
                    'Name',
                    'Business',
                    'Email',
                    'Contact type',
                    'Relationship',
                    'Subscriptions',
                  ]
          }
          selectionColumn={!!selection}
          recordDetails={
            selection || contactList ? undefined : phone({ status: 5 })
          }
        >
          {rows.map((row) => {
            const checked =
              selection?.references.includes(row.reference) ?? false;
            const canSelect =
              !selectionPurpose ||
              row.subscriptions.some(
                (subscription) =>
                  subscription.purpose === selectionPurpose &&
                  subscription.status === 'SUBSCRIBED',
              );
            return (
              <tr
                key={row.reference}
                className={
                  row.reference === selected
                    ? 'market-application-selected'
                    : undefined
                }
                {...(onSelect && !selection
                  ? selectableRow(() => onSelect(row.reference))
                  : {})}
              >
                {selection && (
                  <td>
                    <Checkbox
                      aria-label={`Select ${contactName(row)}`}
                      checked={checked}
                      disabled={
                        !checked &&
                        (!canSelect ||
                          selection.references.length >= selection.limit)
                      }
                      onChange={() => selection.toggle(row.reference)}
                    />
                  </td>
                )}
                <th scope="row">
                  {onSelect && !selection ? (
                    <div className="markets-identity">
                      <span className="markets-identity-icon">
                        <FarmstandIcon name="user-round" />
                      </span>
                      <span className="market-application-name">
                        {contactName(row)}
                      </span>
                    </div>
                  ) : (
                    contactName(row)
                  )}
                </th>
                {selection && selectionPurpose && (
                  <td>
                    <AudienceSubscriptions row={row} purposes={purposes} />
                  </td>
                )}
                {!contactList && <td>{row.businessName ?? 'Unavailable'}</td>}
                <td>{row.email ?? 'Unavailable'}</td>
                {!contactList && !selection && (
                  <td>{contactTypeName(row.kind)}</td>
                )}
                {!contactList && (
                  <td>{row.relationships.map(relationshipName).join(', ')}</td>
                )}
                {!contactList && !selection && (
                  <td>
                    <AudienceSubscriptions row={row} purposes={purposes} />
                  </td>
                )}
              </tr>
            );
          })}
        </FarmstandTable>
      )}
      {query.data && (rows.length > 0 || skip > 0) && (
        <FarmstandPagination
          label="Audience contact pages"
          summary={`${rows.length ? skip + 1 : 0}–${skip + rows.length} of ${query.data.totalItems}`}
          hasPrevious={skip > 0}
          hasNext={skip + pageSize < query.data.totalItems}
          onPrevious={() => setSkip(Math.max(0, skip - pageSize))}
          onNext={() => setSkip(skip + pageSize)}
        />
      )}
    </>
  );
}
