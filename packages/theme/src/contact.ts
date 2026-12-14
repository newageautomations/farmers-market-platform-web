import { z } from 'zod';
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v))
    .transform((v) => v.trim());
export const contactEntryTypes = [
  'email',
  'phone',
  'address',
  'facebook',
  'instagram',
] as const;
export const contactSubjects = [
  'General Question',
  'Product Question',
  'Existing Order',
  'Market / Pickup Question',
  'Wholesale / Business Inquiry',
  'Other',
] as const;
/**
 * Market contact form fields. Name, email and message are always present and
 * required so every inquiry can be answered; the rest can be removed. Custom
 * fields are a short answer, a long answer or a dropdown.
 */
export const contactFieldTypes = [
  'name',
  'email',
  'phone',
  'subject',
  'message',
  'text',
  'textarea',
  'select',
] as const;
export const contactRequiredFieldTypes = ['name', 'email', 'message'] as const;
export const contactFieldLimit = 12;
export const contactFieldOptionLimit = 10;
const fieldLabel = z
  .string()
  .max(80)
  .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v))
  .refine((v) => !!v.trim(), 'Every field needs a label.');
export const contactFormFieldSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
    type: z.enum(contactFieldTypes),
    label: fieldLabel,
    required: z.boolean(),
    options: z.array(fieldLabel).max(contactFieldOptionLimit).optional(),
  })
  .strict();
export type ContactFormField = z.infer<typeof contactFormFieldSchema>;
export const contactFormSchema = z
  .object({
    fields: z
      .array(contactFormFieldSchema)
      .max(contactFieldLimit)
      .refine(
        (fields) => new Set(fields.map((f) => f.id)).size === fields.length,
        'Form field IDs must be unique.',
      )
      .refine(
        (fields) =>
          contactRequiredFieldTypes.every(
            (type) =>
              fields.filter((f) => f.type === type && f.required).length === 1,
          ) &&
          (['phone', 'subject'] as const).every(
            (type) => fields.filter((f) => f.type === type).length <= 1,
          ),
        'The form keeps one required name, email and message field.',
      )
      .refine(
        (fields) =>
          fields.every((f) =>
            f.type === 'select' || f.type === 'subject'
              ? (f.options?.length ?? 0) > 0
              : f.options === undefined,
          ),
        'Dropdown fields need at least one choice.',
      ),
  })
  .strict();
export const defaultMarketContactForm: z.infer<typeof contactFormSchema> = {
  fields: [
    { id: 'name', type: 'name', label: 'Full name', required: true },
    { id: 'email', type: 'email', label: 'Email', required: true },
    { id: 'phone', type: 'phone', label: 'Phone', required: false },
    {
      id: 'subject',
      type: 'subject',
      label: 'Subject',
      required: true,
      options: [
        'General Question',
        'Market / Pickup Question',
        'Vendor Inquiry',
        'Other',
      ],
    },
    { id: 'message', type: 'message', label: 'Message', required: true },
  ],
};
/** The fields a market form shows: its saved list, or the default list. */
export function contactFormFields(config: {
  form?: z.infer<typeof contactFormSchema>;
}): ContactFormField[] {
  return config.form?.fields ?? defaultMarketContactForm.fields;
}
/** Formatting and recommended lengths are editor advice; structural bounds remain enforced. */
export const contactSchema = z
  .object({
    enabled: z.boolean(),
    title: text(20000),
    heading: text(20000),
    description: text(20000),
    informationHeading: text(20000),
    socialHeading: text(20000),
    entries: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
            type: z.enum(contactEntryTypes),
            value: text(20000),
            visible: z.boolean(),
          })
          .strict(),
      )
      .max(12),
    cta: z
      .object({ heading: text(20000), text: text(20000), label: text(20000) })
      .strict(),
    /** Market websites only: the inquiry form's fields. */
    form: contactFormSchema.optional(),
  })
  .strict()
  .refine(
    (v) => new Set(v.entries.map((e) => e.id)).size === v.entries.length,
    { message: 'Contact entries must be unique.' },
  );
export function contactTextAdvice(
  value: string,
  max: number,
  required = false,
) {
  if (value.length > max)
    return `Recommended maximum: ${max} characters. Your text is kept as entered.`;
  if (required && !value.trim()) return 'Add text here when you are ready.';
  return '';
}
/**
 * `advice` (default): today's non-blocking hints. `required`: the P09-A format rule
 * (`contactValueError`), which the website editor applies to new or changed entries only.
 */
export function contactValueAdvice(
  type: (typeof contactEntryTypes)[number],
  value: string,
  rule: 'advice' | 'required' = 'advice',
) {
  if (rule === 'required') return contactValueError(type, value);
  if (!value.trim()) return '';
  const length = contactTextAdvice(
    value,
    type === 'email'
      ? 254
      : type === 'phone'
        ? 64
        : type === 'address'
          ? 500
          : 2048,
  );
  if (length) return length;
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))
    return 'Enter a complete email address, such as hello@example.com.';
  if (
    (type === 'facebook' || type === 'instagram') &&
    !contactHref(type, value)
  )
    return `Use a complete HTTPS ${type === 'facebook' ? 'Facebook' : 'Instagram'} link.`;
  return '';
}
/**
 * P09-A contact format rules, shared with the API's `validateContactConfig` (refusal codes
 * INVALID_CONTACT_EMAIL, _PHONE, _ADDRESS, _SOCIAL). They apply only to entries that are new or
 * changed against the previously saved draft (the website editor's `contactEntryErrors`);
 * `contactSchema` does not enforce them, so saved websites with older values still load and
 * preview. Reached through `contactValueAdvice(type, value, 'required')`.
 *
 * Phone: the API parses the number with libphonenumber (US default, no extension) and stores
 * E.164. This package has no libphonenumber, so it checks the stored E.164 shape, and for +1
 * numbers the North American plan's ten digits; the editor's PhoneInput supplies the full
 * parse and emits E.164 only for a valid number.
 */
export function contactValueError(
  type: (typeof contactEntryTypes)[number],
  input: string,
): string {
  const value = input.trim();
  if (type === 'email')
    return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ? ''
      : 'Enter a complete email address, such as hello@example.com.';
  if (type === 'phone')
    return /^\+[1-9][0-9]{6,14}$/.test(value) &&
      (!value.startsWith('+1') || /^\+1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(value))
      ? ''
      : 'Enter a complete phone number using digits only, such as (830) 555-0123. Phone numbers can’t contain letters or an extension.';
  if (type === 'address')
    return !value
      ? 'Enter an address, or clear this field.'
      : value.length > 500
        ? 'Use 500 characters or fewer for the address.'
        : /[\u0000-\u001f\u007f]/u.test(input)
          ? 'Remove the line breaks and special characters from the address.'
          : '';
  return contactHref(type, value)
    ? ''
    : `Use a complete HTTPS ${type === 'facebook' ? 'Facebook' : 'Instagram'} link, such as https://www.${type}.com/yourfarm.`;
}
/** Unformatted public values remain readable text, never unsafe links. */
export function contactHref(
  type: (typeof contactEntryTypes)[number],
  value: string,
): string | undefined {
  value = value.trim();
  if (type === 'email')
    return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ? `mailto:${encodeURIComponent(value)}`
      : undefined;
  if (type === 'phone')
    return /^\+[1-9][0-9]{6,14}$/.test(value) ? `tel:${value}` : undefined;
  if (type === 'facebook' || type === 'instagram') {
    try {
      const url = new URL(value);
      if (
        value.length <= 2048 &&
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        [`${type}.com`, `www.${type}.com`].includes(url.hostname)
      )
        return value;
    } catch {
      /* Incomplete input stays plain text. */
    }
  }
  return undefined;
}
export type ContactConfig = z.infer<typeof contactSchema>;
export const defaultContact: ContactConfig = {
  enabled: false,
  title: 'Contact',
  heading: 'Get in touch.',
  description:
    "Have a question about our products, your preorder, or where to find us? We'd love to hear from you.",
  informationHeading: 'Contact information',
  socialHeading: 'Follow along',
  entries: [],
  cta: {
    heading: 'Prefer to say hello in person?',
    text: 'Come visit us at one of our upcoming farmers markets.',
    label: 'Find Us',
  },
};

/** Keep legacy hidden values private and select one public value per fixed field. */
export function contactDetails(
  config: Pick<ContactConfig, 'entries'>,
): Record<(typeof contactEntryTypes)[number], string> {
  return Object.fromEntries(
    contactEntryTypes.map((type) => [
      type,
      config.entries.find(
        (entry) => entry.type === type && entry.visible && entry.value.trim(),
      )?.value ?? '',
    ]),
  ) as Record<(typeof contactEntryTypes)[number], string>;
}
