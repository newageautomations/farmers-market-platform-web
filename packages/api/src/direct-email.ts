import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { AppError } from './errors';
import type { Permission } from './generated/admin';
import { transport, type TransportOptions } from './transport';

/**
 * P13-13 Direct email: one plain-text message from a business to one recipient record.
 * Recipients are server-issued references; no operation takes an email address.
 * Hand-written documents and types, like the other business email adapters.
 */
export type DirectEmailRecipientKind =
  | 'VENDOR'
  | 'APPLICANT'
  | 'DIRECTORY_CONTACT'
  | 'WEBSITE_MESSAGE'
  | 'MARKET'
  | 'CUSTOMER'
  | 'ORDER_CONTACT';
export type DirectEmailState = 'QUEUED' | 'SENT' | 'NOT_DELIVERED';
export type DirectEmailBlockedReason =
  | 'EMAIL_UNAVAILABLE'
  | 'RECIPIENT_UNAVAILABLE'
  | 'SENDER_REQUIRED'
  | 'SUPPRESSED'
  | 'UNSUBSCRIBED_FROM_ALL'
  | 'NO_EMAIL_CREDITS';
export interface DirectEmailRecipient {
  ref: string;
  kind: DirectEmailRecipientKind;
  kindLabel: string;
  name: string;
  detail: string | null;
  addressLabel: string;
  addressShown: boolean;
  addressVerified: boolean;
  available: boolean;
}
export interface DirectEmailRecipientList {
  items: DirectEmailRecipient[];
  totalItems: number;
}
export interface DirectEmailSender {
  fromName: string;
  fromAddress: string;
  replyTo: string;
}
export interface DirectEmailWarning {
  code: string;
  message: string;
}
export interface DirectEmailOriginal {
  id: string;
  subject: string;
  receivedAt: string | null;
  name: string;
}
export interface DirectEmailDraft {
  recipient: DirectEmailRecipient | null;
  sender: DirectEmailSender | null;
  senderReason: string | null;
  warnings: DirectEmailWarning[];
  sentToday: number;
  blockedReason: DirectEmailBlockedReason | null;
  original: DirectEmailOriginal | null;
  defaultSubject: string | null;
  stamp: string | null;
  creditCost: number;
}
export interface DirectEmail {
  id: string;
  recipientKind: DirectEmailRecipientKind;
  recipientKindLabel: string;
  recipientName: string;
  subject: string;
  text: string;
  sentBy: string;
  createdAt: string;
  contactSubmissionId: string | null;
  state: DirectEmailState;
  reason: string | null;
}
export interface DirectEmailList {
  items: DirectEmail[];
  totalItems: number;
}
export interface DirectEmailSendResult {
  state: DirectEmailState;
  replayed: boolean;
  email: DirectEmail;
}
export interface SendOwnDirectEmailInput {
  recipientRef: string;
  subject: string;
  text: string;
  contactSubmissionId?: string | null;
  idempotencyKey: string;
  stamp?: string | null;
}

export const directEmailSubjectMax = 160;
export const directEmailTextMax = 5000;

/**
 * Which workspace may write to which kind and the read grant a member needs for it, mirroring the
 * API's `direct-email-policy.ts`. Display gating only; the server re-checks every request.
 */
export const directEmailKinds: Record<
  DirectEmailRecipientKind,
  {
    prefix: string;
    label: string;
    scopes: readonly ('VENDOR' | 'MARKET')[];
    grant: (scope: 'VENDOR' | 'MARKET') => Permission;
  }
> = {
  VENDOR: {
    prefix: 'vendor',
    label: 'Vendors in your market',
    scopes: ['MARKET'],
    grant: () => 'ReadOwnMarket',
  },
  APPLICANT: {
    prefix: 'applicant',
    label: 'Vendor applicants',
    scopes: ['MARKET'],
    grant: () => 'ReadOwnMarketApplications',
  },
  DIRECTORY_CONTACT: {
    prefix: 'directory',
    label: 'Directory contacts',
    scopes: ['MARKET'],
    grant: () => 'ReadOwnMarketApplications',
  },
  MARKET: {
    prefix: 'market',
    label: 'Market managers',
    scopes: ['VENDOR'],
    grant: () => 'ReadOwnVendorIdentity',
  },
  CUSTOMER: {
    prefix: 'customer',
    label: 'Customers',
    scopes: ['VENDOR'],
    grant: () => 'ReadOwnCRM',
  },
  ORDER_CONTACT: {
    prefix: 'order-contact',
    label: 'Customers at an order contact email',
    scopes: ['VENDOR'],
    grant: () => 'ReadOwnOrders',
  },
  WEBSITE_MESSAGE: {
    prefix: 'website-message',
    label: 'Website message senders',
    scopes: ['MARKET', 'VENDOR'],
    grant: (scope) => (scope === 'VENDOR' ? 'ReadOwnCRM' : 'ReadOwnMarket'),
  },
};

/** The kinds a member of this workspace can pick, in display order. */
export function directEmailKindsFor(
  scope: string,
  permissions: readonly string[],
): DirectEmailRecipientKind[] {
  if (scope !== 'VENDOR' && scope !== 'MARKET') return [];
  return (Object.keys(directEmailKinds) as DirectEmailRecipientKind[]).filter(
    (kind) =>
      directEmailKinds[kind].scopes.includes(scope) &&
      permissions.includes(directEmailKinds[kind].grant(scope)),
  );
}

/** Opaque recipient reference `<prefix>:<recordId>`; the server validates it again. */
export function directEmailRef(
  kind: DirectEmailRecipientKind,
  recordId: string,
) {
  return `${directEmailKinds[kind].prefix}:${recordId}`;
}

const recipient =
  'ref kind kindLabel name detail addressLabel addressShown addressVerified available';
const email =
  'id recipientKind recipientKindLabel recipientName subject text sentBy createdAt contactSubmissionId state reason';
const recipients = parse(`
  query OwnDirectEmailRecipients($kind: DirectEmailRecipientKind!, $search: String, $skip: Int, $take: Int) {
    ownDirectEmailRecipients(kind: $kind, search: $search, skip: $skip, take: $take) {
      totalItems items { ${recipient} }
    }
  }
`) as TypedDocumentNode<
  { ownDirectEmailRecipients: DirectEmailRecipientList },
  {
    kind: DirectEmailRecipientKind;
    search: string | null;
    skip: number;
    take: number;
  }
>;
const draft = parse(`
  query OwnDirectEmailDraft($recipientRef: String!, $contactSubmissionId: String) {
    ownDirectEmailDraft(recipientRef: $recipientRef, contactSubmissionId: $contactSubmissionId) {
      recipient { ${recipient} }
      sender { fromName fromAddress replyTo }
      senderReason
      warnings { code message }
      sentToday blockedReason
      original { id subject receivedAt name }
      defaultSubject stamp creditCost
    }
  }
`) as TypedDocumentNode<
  { ownDirectEmailDraft: DirectEmailDraft },
  { recipientRef: string; contactSubmissionId: string | null }
>;
const list = parse(`
  query OwnDirectEmails($skip: Int, $take: Int) {
    ownDirectEmails(skip: $skip, take: $take) { totalItems items { ${email} } }
  }
`) as TypedDocumentNode<
  { ownDirectEmails: DirectEmailList },
  { skip: number; take: number }
>;
const detail = parse(`
  query OwnDirectEmail($id: ID!) { ownDirectEmail(id: $id) { ${email} } }
`) as TypedDocumentNode<{ ownDirectEmail: DirectEmail | null }, { id: string }>;
const send = parse(`
  mutation SendOwnDirectEmail($input: SendOwnDirectEmailInput!) {
    sendOwnDirectEmail(input: $input) { state replayed email { ${email} } }
  }
`) as TypedDocumentNode<
  { sendOwnDirectEmail: DirectEmailSendResult },
  { input: SendOwnDirectEmailInput }
>;

export function createDirectEmailApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  // Kinds are filtered by grant before any call, so a refusal here means the session or the
  // workspace authority changed; the shell re-reads it like the other Email pages do.
  function handle(error: unknown): never {
    if (
      error instanceof AppError &&
      (error.kind === 'forbidden' || error.kind === 'authentication')
    )
      options.onAuthorityFailure?.();
    throw error;
  }
  return {
    recipients: (
      kind: DirectEmailRecipientKind,
      search: string | null,
      skip = 0,
      take = 10,
    ) =>
      run({ api: 'admin', document: recipients }, { kind, search, skip, take })
        .then((result) => result.ownDirectEmailRecipients)
        .catch(handle),
    draft: (recipientRef: string, contactSubmissionId?: string | null) =>
      run(
        { api: 'admin', document: draft },
        { recipientRef, contactSubmissionId: contactSubmissionId ?? null },
      )
        .then((result) => result.ownDirectEmailDraft)
        .catch(handle),
    list: (skip = 0, take = 25) =>
      run({ api: 'admin', document: list }, { skip, take })
        .then((result) => result.ownDirectEmails)
        .catch(handle),
    detail: (id: string) =>
      run({ api: 'admin', document: detail }, { id })
        .then((result) => result.ownDirectEmail)
        .catch(handle),
    send: (input: SendOwnDirectEmailInput) =>
      run({ api: 'admin', document: send }, { input })
        .then((result) => result.sendOwnDirectEmail)
        .catch(handle),
  };
}
export type DirectEmailApi = ReturnType<typeof createDirectEmailApi>;
