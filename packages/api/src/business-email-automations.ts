import { parse } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { AppError } from './errors';
import { transport, type TransportOptions } from './transport';

type FieldValue = string | boolean | number;
export type AutomationFields = Record<string, FieldValue>;
export type AutomationTiming =
  | { kind: 'IMMEDIATE' }
  | { kind: 'ELAPSED_HOURS'; hours: number }
  | { kind: 'LOCAL_DATE'; days: number; time: string }
  | { kind: 'HOURS_BEFORE'; hours: number };
export type AutomationOperation =
  'CREATE' | 'EDIT' | 'ENABLE' | 'DISABLE' | 'DUPLICATE' | 'ARCHIVE';
export type AutomationFilterStatus =
  'ACTIVE' | 'ENABLED' | 'DISABLED' | 'BLOCKED' | 'ARCHIVED';
export interface AutomationConfiguration {
  trigger: string;
  fields: AutomationFields;
  conditions: { key: string; fields: AutomationFields }[];
  recipient: string;
  actions: { key: string; timing: AutomationTiming }[];
}
export interface AutomationField {
  key: string;
  label: string;
  type: 'SELECT' | 'INTEGER' | 'TIME' | 'CHECKBOX';
  defaultValue: FieldValue;
  options: { value: string; label: string }[] | null;
  min: number | null;
  max: number | null;
}
type Definition = {
  key: string;
  version: number;
  label: string;
  description: string;
};
export type AutomationCategory =
  'ORDERS' | 'INVOICES' | 'MARKETS' | 'APPLICATIONS' | 'LOYALTY' | 'PRODUCTS';
/** An essential route that runs without configuration. It cannot be disabled or duplicated. */
export interface AutomationBuiltInRule {
  key: string;
  label: string;
  description: string;
  category: AutomationCategory;
  purpose: string;
  trigger: string;
  recipient: string;
  credits: string;
  coexistence: string;
}
export interface AutomationDefinition extends Definition {
  category: AutomationCategory;
  unavailableReason: string | null;
  dayRange: [number, number] | null;
  followUpTiming: AutomationTiming['kind'][] | null;
  pattern: string;
  sourceType: string;
  canPublish: boolean;
  fields: AutomationField[];
  conditions: (Definition & { fields: AutomationField[] })[];
  recipients: (Definition & {
    purpose: string;
    kind: string;
    classification: string;
  })[];
  actions: (Definition & {
    purpose: string;
    classification: string;
    credits: string;
    permissions: string[];
    contentLabel: string;
  })[];
  timing: AutomationTiming['kind'][];
  followUps: boolean;
}
export interface AutomationItem {
  id: string;
  version: number;
  revision: number;
  name: string;
  description: string | null;
  status: Exclude<AutomationFilterStatus, 'ACTIVE'>;
  blockedReason: string | null;
  triggerKey: string;
  triggerLabel: string;
  lastExecution: string | null;
  nextExecution: string | null;
  executions: number;
  configuration: AutomationConfiguration;
  canPublish: boolean;
}
export type AutomationList = {
  total: number;
  items: AutomationItem[];
  definitions: AutomationDefinition[];
  builtIns: AutomationBuiltInRule[];
  canManage: boolean;
};
export type AutomationExecution = {
  id: string;
  revision: number;
  triggerLabel: string;
  sourceReference: string | null;
  createdAt: string;
  scheduledAt: string | null;
  status: string;
  actions: {
    step: number;
    label: string;
    status: string;
    reason: string | null;
    scheduledAt: string | null;
    submittedAt: string | null;
    generatedEmails: number;
    activityIds: string[];
  }[];
};
type Page = { take: number; skip: number; executionId?: string };
type Filter = Pick<Page, 'skip' | 'take'> & {
  search?: string;
  status: AutomationFilterStatus;
};
type Command = {
  operation: AutomationOperation;
  id?: string;
  version?: number;
  name?: string;
  description?: string;
  configuration?: AutomationConfiguration;
};
type History = {
  total: number;
  items: AutomationExecution[];
  automation: AutomationItem;
};
export type AutomationSummary = {
  active: number;
  scheduled: number;
  recentStatus: string | null;
};

const item =
  'id version revision name description status blockedReason triggerKey triggerLabel lastExecution nextExecution executions configuration canPublish';
const definition = 'key version label description';
const field = 'key label type defaultValue min max options { value label }';
const list = parse(`query OwnEmailAutomations($filter: EmailAutomationFilter!) {
  ownEmailAutomations(filter: $filter) { total canManage items { ${item} }
    definitions { ${definition} sourceType pattern canPublish timing followUps category unavailableReason dayRange followUpTiming
      fields { ${field} } conditions { ${definition} fields { ${field} } }
      recipients { ${definition} purpose kind classification }
      actions { ${definition} purpose contentLabel classification credits permissions }
    }
    builtIns { key label description category purpose trigger recipient credits coexistence }
  }
}`) as TypedDocumentNode<
  { ownEmailAutomations: AutomationList },
  { filter: Filter }
>;
const history =
  parse(`query OwnEmailAutomationHistory($id: ID!, $page: EmailAutomationPage!) {
  ownEmailAutomationHistory(id:$id, page:$page) { total automation { ${item} }
    items { id revision triggerLabel sourceReference createdAt scheduledAt status
      actions { step label status reason scheduledAt submittedAt generatedEmails activityIds }
    }
  }
}`) as TypedDocumentNode<
    { ownEmailAutomationHistory: History | null },
    { id: string; page: Page }
  >;
const summary = parse(
  `query OwnEmailAutomationSummary { ownEmailAutomationSummary { active scheduled recentStatus } }`,
) as TypedDocumentNode<
  { ownEmailAutomationSummary: AutomationSummary },
  Record<string, never>
>;
const command =
  parse(`mutation OwnEmailAutomationCommand($input: EmailAutomationCommandInput!) {
  ownEmailAutomationCommand(input:$input) { id version }
}`) as TypedDocumentNode<
    { ownEmailAutomationCommand: { id: string; version: number } },
    { input: Command }
  >;

export function createEmailAutomationApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  function handle(error: unknown): never {
    if (
      error instanceof AppError &&
      (error.kind === 'forbidden' || error.kind === 'authentication')
    )
      options.onAuthorityFailure?.();
    throw error;
  }
  return {
    list: (filter: Filter) =>
      run({ api: 'admin', document: list }, { filter })
        .then((result) => result.ownEmailAutomations)
        .catch(handle),
    history: (id: string, page: Page) =>
      run({ api: 'admin', document: history }, { id, page })
        .then((result) => result.ownEmailAutomationHistory)
        .catch(handle),
    summary: () =>
      run({ api: 'admin', document: summary }, {})
        .then((result) => result.ownEmailAutomationSummary)
        .catch(handle),
    command: (input: Command) =>
      run({ api: 'admin', document: command }, { input })
        .then((result) => result.ownEmailAutomationCommand)
        .catch(handle),
  };
}
export type EmailAutomationApi = ReturnType<typeof createEmailAutomationApi>;
