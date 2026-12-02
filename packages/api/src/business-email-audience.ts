import * as g from './generated/admin';
import { AppError } from './errors';
import { transport, type Operation, type TransportOptions } from './transport';

export type EmailAudienceType = g.EmailAudienceType;
export type EmailAudiencePurpose = g.CommunicationPurpose;
export type EmailAudienceContact = g.EmailAudienceContactFieldsFragment;
export type EmailAudienceEntry =
  g.EmailAudienceMetaQuery['ownEmailAudienceMeta']['types'][number];
export type EmailAudienceFilterDefinition =
  EmailAudienceEntry['filters'][number];
export type EmailAudienceFilter = g.EmailAudienceFilterInput;
export type EmailAudiencePreview = g.EmailAudiencePreviewInput;
export type EmailAudienceSegment = g.EmailAudienceSegmentFieldsFragment;
export type EmailAudienceSegmentDetail = NonNullable<
  g.EmailAudienceSegmentQuery['ownEmailAudienceSegment']
>;
export type EmailAudienceEligibility = NonNullable<
  g.EmailAudienceListQuery['ownEmailAudience']['eligibility']
>;
export type EmailAudienceSegmentInput = g.EmailAudienceSegmentInput;
export type EmailAudiencePageInput = Pick<
  g.EmailAudiencePageInput,
  'audience'
> &
  Partial<g.EmailAudiencePageInput>;

export function createEmailAudienceApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  const execute = <R, V>(operation: Operation<'admin', R, V>, variables: V) =>
    run(operation, variables).catch((error: unknown) => {
      if (
        error instanceof AppError &&
        (error.kind === 'forbidden' || error.kind === 'authentication')
      )
        options.onAuthorityFailure?.();
      throw error;
    });
  return {
    meta: async () =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceMetaDocument },
          {},
        )
      ).ownEmailAudienceMeta,
    list: async (input: EmailAudiencePageInput) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceListDocument },
          {
            input: {
              preview: undefined,
              purpose: undefined,
              relationship: undefined,
              search: undefined,
              segmentId: undefined,
              skip: undefined,
              status: undefined,
              subscriberOnly: undefined,
              take: undefined,
              ...input,
            },
          },
        )
      ).ownEmailAudience,
    contact: async (audience: EmailAudienceType, reference: string) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceContactDocument },
          { audience, reference },
        )
      ).ownEmailAudienceContact,
    filterOptions: async (
      audience: EmailAudienceType,
      field: string,
      search: string,
      selected: string,
      skip: number,
    ) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceFilterOptionsDocument },
          { audience, field, search, selected: selected || undefined, skip },
        )
      ).ownEmailAudienceFilterOptions,
    segments: async (audience: EmailAudienceType, skip: number, take: number) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceSegmentsDocument },
          { audience, skip, take },
        )
      ).ownEmailAudienceSegments,
    segment: async (id: string) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceSegmentDocument },
          { id },
        )
      ).ownEmailAudienceSegment,
    save: async (input: EmailAudienceSegmentInput) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceSaveSegmentDocument },
          { input },
        )
      ).saveOwnEmailAudienceSegment,
    archive: async (id: string, revision: number) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceArchiveSegmentDocument },
          { id, revision },
        )
      ).archiveOwnEmailAudienceSegment,
    withdraw: async (
      audience: EmailAudienceType,
      reference: string,
      purpose: EmailAudiencePurpose,
    ) =>
      (
        await execute(
          { api: 'admin', document: g.EmailAudienceWithdrawDocument },
          { audience, reference, purpose },
        )
      ).withdrawOwnEmailAudienceConsent,
  };
}

export type EmailAudienceApi = ReturnType<typeof createEmailAudienceApi>;
