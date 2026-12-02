import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { AppError } from './errors';
import { uploadDocumentFile } from './document-upload';
import { transport, type TransportOptions } from './transport';

/** Mirrors the server's email design settings. The server validates and owns every value. */
export type EmailThemeId = 'harvest' | 'pasture';
export type EmailColorKey =
  | 'background'
  | 'content'
  | 'text'
  | 'accent'
  | 'buttonBackground'
  | 'buttonText'
  | 'footerBackground'
  | 'footerText';
export interface EmailImage {
  assetId: string;
  url: string;
  alt: string;
}
export interface EmailDesignSettings {
  theme: EmailThemeId;
  colors: Partial<Record<EmailColorKey, string>>;
  fonts: Partial<Record<'heading' | 'body', string>>;
  baseSize: number | null;
  logo: EmailImage | null;
  showBusinessName: boolean;
  headerAlign: 'left' | 'center' | null;
  footerNote: string;
}
export type EmailRequiredBlock = 'details' | 'action' | 'message';
export type EmailSection =
  | { id: string; type: 'heading'; text: string | null }
  | { id: string; type: 'text' | 'callout'; text: string }
  | { id: string; type: 'divider' }
  | { id: string; type: 'spacer'; size: 'small' | 'medium' | 'large' }
  | { id: string; type: 'image'; image: EmailImage; href: string | null }
  | { id: string; type: 'button'; label: string; url: string }
  | { id: string; type: 'block'; block: EmailRequiredBlock };
export interface EmailTemplateSettings {
  design: {
    theme?: EmailThemeId;
    colors?: Partial<Record<EmailColorKey, string>>;
    fonts?: Partial<Record<'heading' | 'body', string>>;
  } | null;
  content:
    | { mode: 'visual'; sections: EmailSection[] }
    | { mode: 'html'; source: string; images: EmailImage[] };
}
export type EmailTemplateStatus = 'DEFAULT' | 'DRAFT' | 'PUBLISHED' | 'CHANGED';
export interface EmailThemeSummary {
  id: EmailThemeId;
  label: string;
  description: string;
  palette: Record<EmailColorKey, string>;
  fonts: { heading: string; body: string };
}
export interface EmailTemplatesOverview {
  canManage: boolean;
  business: string;
  themes: EmailThemeSummary[];
  fonts: { id: string; label: string }[];
  design: {
    theme: EmailThemeId;
    published: boolean;
    status: EmailTemplateStatus;
    updatedAt: string | null;
  };
  categories: string[];
  templates: {
    key: string;
    label: string;
    description: string;
    category: string;
    classification: 'TRANSACTIONAL' | 'MARKETING';
    status: EmailTemplateStatus;
    customized: boolean;
    updatedAt: string | null;
  }[];
  campaignDesigns: {
    key: string;
    name: string;
    status: EmailTemplateStatus;
    updatedAt: string;
  }[];
}
export interface EmailTemplateDetail {
  key: string;
  name: string;
  classification: 'TRANSACTIONAL' | 'MARKETING';
  canManage: boolean;
  draft: EmailDesignSettings | EmailTemplateSettings;
  draftRevision: number;
  published: EmailDesignSettings | EmailTemplateSettings | null;
  publishedVersion: number | null;
  hasUnpublishedChanges: boolean;
  businessDesign: EmailDesignSettings;
  businessDesignPublished: boolean;
  variables: { name: string; label: string; url: boolean; sample: string }[];
  blocks: { name: EmailRequiredBlock; label: string }[];
  sampleSubject: string;
}
export interface EmailTemplateIssue {
  path: string;
  message: string;
  line: number | null;
}
export interface EmailTemplatePreview {
  subject: string;
  html: string;
  text: string;
  issues: EmailTemplateIssue[];
  warnings: EmailTemplateIssue[];
  fallback: boolean;
}
export interface EmailTemplateImageOption {
  id: string;
  name: string;
  preview: string;
  width: number | null;
  height: number | null;
}
export type EmailTemplateTestResult =
  | 'CAPTURED'
  | 'CAPTURE_UNCONFIRMED'
  | 'SENDER_UNAVAILABLE'
  | 'TEST_RECIPIENT_REQUIRED'
  | 'RATE_LIMITED'
  | 'EMAIL_TEMPLATE_INVALID';

const issue = 'path message line';
const doc = <R, V>(source: string) => parse(source) as TypedDocumentNode<R, V>;
const overview = doc<
  { ownEmailTemplates: EmailTemplatesOverview },
  Record<string, never>
>('query OwnEmailTemplates { ownEmailTemplates }');
const detail = doc<{ ownEmailTemplate: EmailTemplateDetail }, { key: string }>(
  'query OwnEmailTemplate($key: String!) { ownEmailTemplate(key: $key) }',
);
const preview = doc<
  { ownEmailTemplatePreview: EmailTemplatePreview },
  { key: string; config: unknown }
>(
  `query OwnEmailTemplatePreview($key: String!, $config: JSON!) {
    ownEmailTemplatePreview(key: $key, config: $config) { subject html text fallback issues { ${issue} } warnings { ${issue} } }
  }`,
);
const images = doc<
  { ownEmailTemplateImages: EmailTemplateImageOption[] },
  { skip: number }
>(
  'query OwnEmailTemplateImages($skip: Int) { ownEmailTemplateImages(skip: $skip) { id name preview width height } }',
);
const designOptions = doc<
  { ownCampaignDesignOptions: { value: string; label: string }[] },
  Record<string, never>
>(
  'query OwnCampaignDesignOptions { ownCampaignDesignOptions { value label } }',
);
const save = doc<
  { saveOwnEmailTemplate: { revision: number; issues: EmailTemplateIssue[] } },
  { key: string; revision: number; config: unknown; name?: string | null }
>(
  `mutation SaveOwnEmailTemplate($key: String!, $revision: Int!, $config: JSON!, $name: String) {
    saveOwnEmailTemplate(key: $key, revision: $revision, config: $config, name: $name) { revision issues { ${issue} } }
  }`,
);
const publish = doc<
  {
    publishOwnEmailTemplate: {
      version: number | null;
      issues: EmailTemplateIssue[];
    };
  },
  { key: string; revision: number }
>(
  `mutation PublishOwnEmailTemplate($key: String!, $revision: Int!) {
    publishOwnEmailTemplate(key: $key, revision: $revision) { version issues { ${issue} } }
  }`,
);
const reset = doc<
  { resetOwnEmailTemplate: { revision: number; issues: EmailTemplateIssue[] } },
  { key: string; revision: number }
>(
  `mutation ResetOwnEmailTemplate($key: String!, $revision: Int!) {
    resetOwnEmailTemplate(key: $key, revision: $revision) { revision issues { ${issue} } }
  }`,
);
const create = doc<
  { createOwnCampaignDesign: string },
  { name: string; from?: string | null }
>(
  'mutation CreateOwnCampaignDesign($name: String!, $from: String) { createOwnCampaignDesign(name: $name, from: $from) }',
);
const archive = doc<{ archiveOwnCampaignDesign: boolean }, { key: string }>(
  'mutation ArchiveOwnCampaignDesign($key: String!) { archiveOwnCampaignDesign(key: $key) }',
);
const test = doc<
  { sendOwnEmailTemplateTest: EmailTemplateTestResult },
  { key: string }
>(
  'mutation SendOwnEmailTemplateTest($key: String!) { sendOwnEmailTemplateTest(key: $key) }',
);

export function createEmailTemplateApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  const call = async <R, V>(
    document: TypedDocumentNode<R, V>,
    variables: V,
    timeoutMs = 30000,
  ) => {
    try {
      return await run({ api: 'admin', document }, variables, { timeoutMs });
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
    overview: async () => (await call(overview, {})).ownEmailTemplates,
    detail: async (key: string) =>
      (await call(detail, { key })).ownEmailTemplate,
    preview: async (key: string, config: unknown) =>
      (await call(preview, { key, config })).ownEmailTemplatePreview,
    images: async (skip = 0) =>
      (await call(images, { skip })).ownEmailTemplateImages,
    designOptions: async () =>
      (await call(designOptions, {})).ownCampaignDesignOptions,
    save: async (
      key: string,
      revision: number,
      config: unknown,
      name?: string | null,
    ) =>
      (await call(save, { key, revision, config, name })).saveOwnEmailTemplate,
    publish: async (key: string, revision: number) =>
      (await call(publish, { key, revision })).publishOwnEmailTemplate,
    reset: async (key: string, revision: number) =>
      (await call(reset, { key, revision })).resetOwnEmailTemplate,
    createCampaignDesign: async (name: string, from?: string | null) =>
      (await call(create, { name, from })).createOwnCampaignDesign,
    archiveCampaignDesign: async (key: string) =>
      (await call(archive, { key })).archiveOwnCampaignDesign,
    /** The shared business image upload (PNG or JPEG, at most 10 MB). */
    upload: (file: File) =>
      uploadDocumentFile(
        options,
        parse(
          'mutation UploadOwnEmailTemplateImage($input: JSON!, $file: Upload!) { uploadOwnEmailTemplateImage(input: $input, file: $file) }',
        ),
        'uploadOwnEmailTemplateImage',
        file,
        {},
      ) as Promise<EmailTemplateImageOption>,
    sendTest: async (key: string) =>
      (await call(test, { key }, 30000)).sendOwnEmailTemplateTest,
  };
}
export type EmailTemplateApi = ReturnType<typeof createEmailTemplateApi>;
