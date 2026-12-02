import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { transport, type TransportOptions } from './transport';
import { AppError } from './errors';

export interface BusinessEmailSenderSettings {
  domain: string | null;
  suggestedDisplayName: string;
  suggestedPrefix: string;
  suggestedReplyTo: string | null;
  displayName: string | null;
  prefix: string | null;
  fromAddress: string | null;
  status: 'UNCONFIGURED' | 'ACTIVE' | 'UNAVAILABLE' | 'SUSPENDED';
  revision: number;
  verifiedReplyTo: string | null;
  pendingReplyTo: string | null;
  replyToStatus: 'NONE' | 'PENDING' | 'EXPIRED' | 'VERIFIED';
  verificationAvailable: boolean;
  testRecipient: string | null;
}

export type SenderCommand =
  | { action: 'SAVE'; revision: number; prefix: string; displayName: string }
  | { action: 'VERIFY'; revision: number; address: string }
  | { action: 'CONFIRM'; capability: string }
  | { action: 'RESEND' | 'CANCEL' | 'REMOVE' | 'TEST'; revision: number };

export type PrefixStatus =
  'AVAILABLE' | 'PREFIX_INVALID' | 'PREFIX_UNAVAILABLE' | 'SENDER_UNAVAILABLE';
export type SenderResult =
  | Exclude<PrefixStatus, 'AVAILABLE'>
  | 'SAVED'
  | 'CAPTURED'
  | 'ACCEPTED'
  | 'VERIFIED'
  | 'CAPTURE_UNCONFIRMED'
  | 'DELIVERY_UNCONFIRMED'
  | 'SETTINGS_CHANGED'
  | 'DISPLAY_NAME_INVALID'
  | 'RATE_LIMITED'
  | 'VERIFICATION_INVALID'
  | 'REPLY_TO_INVALID'
  | 'TEST_RECIPIENT_REQUIRED';

const settings = parse(`
  query OwnBusinessEmailSender {
    ownBusinessEmailSender {
      domain suggestedDisplayName suggestedPrefix suggestedReplyTo displayName prefix fromAddress
      status revision verifiedReplyTo pendingReplyTo replyToStatus verificationAvailable testRecipient
    }
  }
`) as TypedDocumentNode<
  { ownBusinessEmailSender: BusinessEmailSenderSettings },
  Record<string, never>
>;
const prefixStatus = parse(`
  query OwnBusinessEmailPrefixStatus($prefix: String!) { ownBusinessEmailPrefixStatus(prefix: $prefix) }
`) as TypedDocumentNode<
  { ownBusinessEmailPrefixStatus: PrefixStatus },
  { prefix: string }
>;
const update = parse(`
  mutation UpdateOwnBusinessEmailSender($input: BusinessSenderCommand!) { updateOwnBusinessEmailSender(input: $input) }
`) as TypedDocumentNode<
  { updateOwnBusinessEmailSender: SenderResult },
  { input: SenderCommand }
>;

export function createBusinessEmailSenderApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  const withAuthorityCheck = async <T>(promise: Promise<T>) => {
    try {
      return await promise;
    } catch (error) {
      if (
        error instanceof AppError &&
        (error.kind === 'forbidden' || error.kind === 'authentication')
      )
        options.onAuthorityFailure?.();
      throw error;
    }
  };
  return {
    settings: () =>
      withAuthorityCheck(run({ api: 'admin', document: settings }, {})).then(
        (result) => result.ownBusinessEmailSender,
      ),
    prefixStatus: (prefix: string) =>
      withAuthorityCheck(
        run({ api: 'admin', document: prefixStatus }, { prefix }),
      ).then((result) => result.ownBusinessEmailPrefixStatus),
    update: (input: SenderCommand) =>
      withAuthorityCheck(
        run(
          { api: 'admin', document: update },
          { input },
          { timeoutMs: 26000 },
        ),
      ).then((result) => result.updateOwnBusinessEmailSender),
  };
}
