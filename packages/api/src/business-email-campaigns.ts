import { AppError } from './errors';
import * as g from './generated/admin';
import { transport, type Operation } from './transport';

export type CampaignPurpose = g.EmailCampaignPurpose;
export type CampaignStatus = g.EmailCampaignStatus;
export type CampaignDraft = g.EmailCampaignDraftInput;
export type CampaignDetail = g.EmailCampaignDetailQuery['ownEmailCampaign'];
export type CampaignReview =
  g.EmailCampaignReviewQuery['ownEmailCampaignReview'];
export type CampaignQuietHours = g.CampaignQuietHoursFragment;
export type CampaignCategory =
  g.EmailCampaignMetaQuery['ownEmailCampaignMeta']['categories'][number];
export type MarketingAddress = g.MarketingMailingAddressInput;

export function createEmailCampaignApi(options: {
  endpoint: string;
  channelToken?: string;
  onAuthorityFailure?: () => void;
}) {
  const run = transport('admin', options);
  const execute = <R, V>(operation: Operation<'admin', R, V>, variables: V) =>
    run(operation, variables, { timeoutMs: 30000 }).catch((error: unknown) => {
      if (
        error instanceof AppError &&
        ['forbidden', 'authentication'].includes(error.kind)
      )
        options.onAuthorityFailure?.();
      throw error;
    });

  return {
    meta: async () =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignMetaDocument },
          {},
        )
      ).ownEmailCampaignMeta,
    list: async (page: g.EmailCampaignPageInput) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignListDocument },
          { page },
        )
      ).ownEmailCampaigns,
    detail: async (id: string, skip = 0, take = 20) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignDetailDocument },
          { id, skip, take },
        )
      ).ownEmailCampaign,
    review: async (id: string, revision: number) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignReviewDocument },
          { id, revision },
        )
      ).ownEmailCampaignReview,
    save: async (input: CampaignDraft) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignSaveDocument },
          { input },
        )
      ).saveOwnEmailCampaign,
    duplicate: async (id: string) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignDuplicateDocument },
          { id },
        )
      ).duplicateOwnEmailCampaign,
    change: async (id: string, action: g.EmailCampaignAction) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignChangeDocument },
          { id, action },
        )
      ).changeOwnEmailCampaign,
    confirm: async (
      id: string,
      revision: number,
      reviewToken: string,
      quietHoursAcknowledged = false,
    ) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignConfirmDocument },
          { id, revision, reviewToken, quietHoursAcknowledged },
        )
      ).confirmOwnEmailCampaign,
    releaseDeferred: async (id: string, revision: number) =>
      (
        await execute(
          { api: 'admin', document: g.EmailCampaignReleaseDeferredDocument },
          { id, revision, quietHoursAcknowledged: true },
        )
      ).releaseDeferredOwnEmailCampaign,
    settings: async () =>
      (
        await execute(
          { api: 'admin', document: g.MarketingEmailSettingsDocument },
          {},
        )
      ).ownMarketingEmailSettings,
    saveAddress: async (
      revision: number,
      address: MarketingAddress | null,
      confirmed: boolean,
    ) =>
      (
        await execute(
          { api: 'admin', document: g.MarketingEmailAddressSaveDocument },
          { revision, address, confirmed },
        )
      ).saveOwnMarketingMailingAddress,
  };
}

export type EmailCampaignApi = ReturnType<typeof createEmailCampaignApi>;
