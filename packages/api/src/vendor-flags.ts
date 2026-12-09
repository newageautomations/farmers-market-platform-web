import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { parse } from 'graphql';
import { transport, type TransportOptions } from './transport';

export type VendorFlagStatus = 'GREEN' | 'RED' | 'BLACK' | 'UNFLAGGED';
/**
 * Phase G.3: why a vendor's updated financial terms are outstanding. Derived by
 * the server from agreement state, never stored as a manual flag, and never
 * shown to vendors. Displayed as a yellow flag below Red and Orange.
 */
export type FinancialTermsFlag =
  'AWAITING_ACCEPTANCE' | 'DECLINED' | 'AUTHORIZATION_REQUIRED';
export type VendorFlagFilter = VendorFlagStatus | 'POTENTIAL' | '';
export type VendorFlagField = 'fullName' | 'businessName' | 'email' | 'phone';
export type VendorFlagTarget = {
  kind: 'vendor' | 'directory' | 'application' | 'participation';
  id: number;
};
export interface VendorFlagSummary {
  status: VendorFlagStatus;
  direct: boolean;
  potential: boolean;
  primaryDirect: boolean;
}
export interface VendorFlagSource {
  kind: 'application' | 'directory' | 'vendor';
  id: number;
  href: string | null;
}
export interface ApplicationVendorFlags {
  target: VendorFlagTarget | null;
  assessments: Array<{
    status: VendorFlagStatus;
    direct: boolean;
    businessName: string;
    reason: string | null;
    updatedAt: string;
    target: VendorFlagTarget;
    fields: Array<{
      field: VendorFlagField;
      value: string;
      sources: VendorFlagSource[];
    }>;
  }>;
}
export interface VendorFlagDetail {
  /** Phase G.3: outstanding updated financial terms (vendor targets only). */
  financial?: FinancialTermsFlag | null;
  assessment: {
    status: VendorFlagStatus;
    reason: string | null;
    updatedAt: string;
    revision: number;
  } | null;
  history: Array<{
    id: number;
    actorId: number | null;
    createdAt: string;
    action: 'ASSESS' | 'EXCLUDE' | 'RESTORE';
    previousStatus: VendorFlagStatus | null;
    status: VendorFlagStatus | null;
    previousReason: string | null;
    reason: string | null;
    field: VendorFlagField | null;
  }>;
  evidence: Array<{
    id: number;
    field: VendorFlagField;
    value?: string | null;
    excluded: boolean;
    source: VendorFlagSource;
  }>;
}

type FlagCommand = { target: VendorFlagTarget; expectedRevision: number } & (
  | { status: VendorFlagStatus; reason: string }
  | { evidenceId: number; excluded: boolean }
);
type FlagIndex = Array<{
  subject: string;
  status: VendorFlagStatus;
  financial?: FinancialTermsFlag | null;
}>;

const readFlags = parse(
  'query OwnMarketVendorFlags($input: JSON) { ownMarketVendorFlags(input: $input) }',
) as TypedDocumentNode<
  { ownMarketVendorFlags: FlagIndex | VendorFlagDetail },
  { input?: { target: VendorFlagTarget } }
>;
const updateFlag = parse(
  'mutation OwnMarketVendorFlagCommand($input: JSON!) { ownMarketVendorFlagCommand(input: $input) }',
) as TypedDocumentNode<
  { ownMarketVendorFlagCommand: { saved: boolean } },
  { input: FlagCommand }
>;

export function createVendorFlagsApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    list: async () =>
      (await execute({ api: 'admin', document: readFlags }, {}))
        .ownMarketVendorFlags as FlagIndex,
    detail: async (target: VendorFlagTarget) =>
      (
        await execute(
          { api: 'admin', document: readFlags },
          { input: { target } },
        )
      ).ownMarketVendorFlags as VendorFlagDetail,
    save: async (input: FlagCommand) =>
      (await execute({ api: 'admin', document: updateFlag }, { input }))
        .ownMarketVendorFlagCommand,
  };
}

export type VendorFlagsApi = ReturnType<typeof createVendorFlagsApi>;
