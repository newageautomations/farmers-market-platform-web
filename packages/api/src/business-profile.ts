import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { transport, type TransportOptions } from './transport';

/** The current Market's or Vendor's own name, description and contact details. */
export interface BusinessProfile {
  kind: 'vendor' | 'market';
  name: string;
  description: string;
  email: string | null;
  phone: string | null;
  /** Send back as `expectedVersion`. 0 until the business first saves something here. */
  version: number;
  /** The owner and administrators may edit the description and contact details. */
  canEdit: boolean;
  /** Only the owner may change the name. */
  canRename: boolean;
  nameChangedAt: string | null;
  /** Set only while the name cannot be changed yet. */
  nameChangeAvailableAt: string | null;
  /** Host name of the active storefront, without a scheme. */
  webAddress: string | null;
}
/** An omitted field is left as it is; null clears it. Phones are E.164. */
export interface BusinessDetailsInput {
  description?: string | null;
  email?: string | null;
  phone?: string | null;
}

const profile =
  'kind name description email phone version canEdit canRename nameChangedAt nameChangeAvailableAt webAddress';

export function createBusinessProfileApi(
  options: TransportOptions & { channelToken: string },
) {
  const execute = transport('admin', options);
  const run = <R, V>(source: string, variables: V) =>
    execute(
      { api: 'admin', document: parse(source) as TypedDocumentNode<R, V> },
      variables,
    );
  return {
    own: async () =>
      (
        await run<
          { ownBusinessProfile: BusinessProfile },
          Record<string, never>
        >(`query OwnBusinessProfile { ownBusinessProfile { ${profile} } }`, {})
      ).ownBusinessProfile,
    /**
     * Owner only, once every 30 days. A newer saved version is refused with
     * BUSINESS_PROFILE_STALE. Returns the whole profile after the change.
     */
    rename: async (name: string, expectedVersion: number) =>
      (
        await run<
          { renameOwnBusiness: BusinessProfile },
          { name: string; expectedVersion: number }
        >(
          `mutation RenameOwnBusiness($name: String!, $expectedVersion: Int!) { renameOwnBusiness(name: $name, expectedVersion: $expectedVersion) { ${profile} } }`,
          { name, expectedVersion },
        )
      ).renameOwnBusiness,
    /** Owner and administrators. Same version rule as `rename`. */
    saveDetails: async (input: BusinessDetailsInput, expectedVersion: number) =>
      (
        await run<
          { saveOwnBusinessDetails: BusinessProfile },
          { input: BusinessDetailsInput & { expectedVersion: number } }
        >(
          `mutation SaveOwnBusinessDetails($input: OwnBusinessDetailsInput!) { saveOwnBusinessDetails(input: $input) { ${profile} } }`,
          { input: { ...input, expectedVersion } },
        )
      ).saveOwnBusinessDetails,
  };
}
export type BusinessProfileApi = ReturnType<typeof createBusinessProfileApi>;
