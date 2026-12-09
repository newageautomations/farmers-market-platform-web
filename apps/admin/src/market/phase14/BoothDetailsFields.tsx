import { useState } from 'react';
import { Button, SearchableMultiSelect, Select } from '@market/ui';
import type {
  BoothPricingCategory,
  MarketOperationsData,
  SpaceDetails,
} from '@market/api';
import { Control, Entry, moneyLabel } from './common';
import { CreateBoothTypeDialog, type CreateBoothType } from './BoothPricing';

export const amenityOptions = [
  'ELECTRICITY',
  'WATER',
  'SHADE',
  'COVERED',
  'INDOOR',
  'VEHICLE',
  'FOOD_TRUCK',
];

export function BoothTypePicker({
  label = 'Booth type',
  categories = [],
  value,
  onChange,
  onClear,
  create,
}: {
  label?: string;
  categories?: BoothPricingCategory[];
  value?: number | null;
  onChange: (id: number) => void;
  onClear?: () => void;
  create?: CreateBoothType;
}) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<BoothPricingCategory[]>([]);
  const options = [
    ...categories,
    ...created.filter(
      (c) => !categories.some((category) => category.id === c.id),
    ),
  ];
  const selected = options.find((c) => c.id === value);
  return (
    <>
      <Control label={label}>
        {(id) => (
          <Select
            id={id}
            value={value ?? ''}
            onChange={(event) => {
              if (event.target.value) onChange(Number(event.target.value));
              else onClear?.();
            }}
          >
            <option value="" disabled={!onClear}>
              {onClear ? 'No default booth type' : 'Select a booth type'}
            </option>
            {value && selected?.status !== 'ACTIVE' && (
              <option value={value} disabled>
                {selected
                  ? `${selected.name} (retired)`
                  : 'Unavailable booth type'}
              </option>
            )}
            {options
              .filter((c) => c.status === 'ACTIVE')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {moneyLabel(c.priceMinor, c.currency)}
                  {c.priceMinor === 0 ? ' (free)' : ''}
                </option>
              ))}
          </Select>
        )}
      </Control>
      {create && (
        <Button
          type="button"
          variant="secondary"
          size="compact"
          onClick={() => setOpen(true)}
        >
          Create booth type
        </Button>
      )}
      {create && (
        <CreateBoothTypeDialog
          open={open}
          categories={options}
          create={create}
          onClose={() => setOpen(false)}
          onSaved={(category) => {
            setCreated((current) => [...current, category]);
            onChange(category.id);
          }}
        />
      )}
    </>
  );
}

/** Shared booth inspector and occurrence edit fields. Callers own layout saving. */
export function BoothDetailsFields({
  details: s,
  data,
  onChange,
  create,
}: {
  details: SpaceDetails;
  data: MarketOperationsData;
  onChange: (patch: Partial<SpaceDetails>) => void;
  create?: CreateBoothType;
}) {
  return (
    <>
      <Entry
        label="Description"
        maxLength={2000}
        value={s.description}
        onChange={(v) => onChange({ description: v })}
      />
      <BoothTypePicker
        categories={data.boothCategories}
        create={create}
        value={s.pricingSource === 'CATALOG' ? s.pricingCategoryId : null}
        onChange={(id) =>
          onChange({ pricingCategoryId: id, pricingSource: 'CATALOG' })
        }
      />
      {!s.pricingSource && (s.feeConfigured ?? s.feeMinor > 0) && (
        <p>
          Previous rate {moneyLabel(s.feeMinor, s.currency)}. Select a type
          before publishing.
        </p>
      )}
      <SearchableMultiSelect
        label="Physical amenities"
        placeholder="No amenities"
        value={s.amenities}
        onChange={(amenities) => onChange({ amenities })}
        options={amenityOptions.map((a) => ({
          value: a,
          label: a.toLowerCase().replaceAll('_', ' '),
        }))}
      />
      <Control label="Preferred business suggestion">
        {(id) => (
          <Select
            id={id}
            value={s.preferredDirectoryId ?? ''}
            onChange={(event) =>
              onChange({
                preferredDirectoryId: event.target.value
                  ? Number(event.target.value)
                  : null,
              })
            }
          >
            <option value="">No preference</option>
            {data.directory?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.contact.businessName}
              </option>
            ))}
          </Select>
        )}
      </Control>
      <Entry
        label="Private manager notes"
        value={s.managerNotes}
        onChange={(v) => onChange({ managerNotes: v })}
      />
    </>
  );
}
