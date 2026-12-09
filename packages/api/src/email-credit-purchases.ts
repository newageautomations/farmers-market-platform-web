import { parse, visit, type DocumentNode } from 'graphql';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { transport, type TransportOptions } from './transport';

export type EmailCreditBusinessType = 'VENDOR' | 'MARKET';
export type EmailCreditPackageStatus = 'ENABLED' | 'DISABLED' | 'ARCHIVED';

export interface EmailCreditOffer {
  id: string;
  name: string;
  description: string;
  quantity: number;
  currency: string;
  amount: number;
  revision: number;
}

export interface EmailCreditOffers {
  canManage: boolean;
  canPurchase: boolean;
  packages: EmailCreditOffer[];
}

export interface PlatformEmailCreditPackage extends EmailCreditOffer {
  code: string;
  status: EmailCreditPackageStatus;
  displayOrder: number;
  businessTypes: EmailCreditBusinessType[];
  planIds: string[];
  updatedAt: string;
}

export type SaveEmailCreditPackage = Omit<
  PlatformEmailCreditPackage,
  'id' | 'revision' | 'updatedAt'
> & { id?: string; expectedRevision?: number };

export interface EmailCreditPurchase {
  reference: string;
  createdAt: string;
  packageName: string;
  packageRevision: number;
  quantity: number;
  amount: number;
  currency: string;
  totalPaid: number | null;
  refundedAmount: number;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
  fulfillmentStatus: 'PENDING' | 'GRANTED' | 'WITHHELD';
  reconciliation: 'CLEAR' | 'REFUNDED' | 'REVIEW' | 'EVIDENCE_MISMATCH';
  receiptUrl: string | null;
}

export interface StartEmailCreditPurchase {
  packageId: string;
  packageRevision: number;
  requestKey: string;
}

export interface EmailCreditCheckout {
  reference: string;
  state:
    | 'PREPARING'
    | 'READY'
    | 'RETRYABLE'
    | 'UNAVAILABLE'
    | 'EXPIRED'
    | 'FAILED'
    | 'INELIGIBLE'
    | 'PROCESSING'
    | 'REVIEW';
  url: string | null;
}

const offerFields = 'id name description quantity currency amount revision';
const checkoutFields = 'reference state url';
const packageFields = `${offerFields} code status displayOrder businessTypes planIds updatedAt`;
const purchaseFields = `
  reference createdAt packageName packageRevision quantity amount currency totalPaid refundedAmount
  paymentStatus fulfillmentStatus reconciliation receiptUrl
`;
const offers = parse(`
  query OwnEmailCreditOffers {
    ownEmailCreditOffers { canManage canPurchase packages { ${offerFields} } }
  }
`) as TypedDocumentNode<
  { ownEmailCreditOffers: EmailCreditOffers },
  Record<string, never>
>;
const purchases = parse(`
  query OwnEmailCreditPurchases($skip: Int!, $take: Int!, $paymentStatus: PlatformPurchasePaymentStatus) {
    ownEmailCreditPurchases(skip: $skip, take: $take, paymentStatus: $paymentStatus) { total items { ${purchaseFields} } }
  }
`) as TypedDocumentNode<
  { ownEmailCreditPurchases: { total: number; items: EmailCreditPurchase[] } },
  {
    skip: number;
    take: number;
    paymentStatus?: EmailCreditPurchase['paymentStatus'];
  }
>;
const purchase = parse(`
  query OwnEmailCreditPurchase($reference: String!) {
    ownEmailCreditPurchase(reference: $reference) { ${purchaseFields} }
  }
`) as TypedDocumentNode<
  { ownEmailCreditPurchase: EmailCreditPurchase },
  { reference: string }
>;
const start = parse(`
  mutation StartEmailCreditPurchase($input: StartEmailCreditPurchaseInput!) {
    startEmailCreditPurchase(input: $input) { ${checkoutFields} }
  }
`) as TypedDocumentNode<
  { startEmailCreditPurchase: EmailCreditCheckout },
  { input: StartEmailCreditPurchase }
>;
const checkout = parse(`
  query OwnEmailCreditCheckout($reference: String!) {
    ownEmailCreditCheckout(reference: $reference) { ${checkoutFields} }
  }
`) as TypedDocumentNode<
  { ownEmailCreditCheckout: EmailCreditCheckout },
  { reference: string }
>;
const resume = parse(`
  mutation ResumeEmailCreditCheckout($reference: String!) {
    resumeEmailCreditCheckout(reference: $reference) { ${checkoutFields} }
  }
`) as TypedDocumentNode<
  { resumeEmailCreditCheckout: EmailCreditCheckout },
  { reference: string }
>;
const list = parse(`
  query PlatformEmailCreditPackages {
    platformEmailCreditPackages { ${packageFields} }
  }
`) as TypedDocumentNode<
  { platformEmailCreditPackages: PlatformEmailCreditPackage[] },
  Record<string, never>
>;
const save = parse(`
  mutation SavePlatformEmailCreditPackage($input: SavePlatformCreditPackageInput!) {
    savePlatformEmailCreditPackage(input: $input) { ${packageFields} }
  }
`) as TypedDocumentNode<
  { savePlatformEmailCreditPackage: PlatformEmailCreditPackage },
  { input: SaveEmailCreditPackage }
>;

function aiDocument<Result, Variables>(
  document: TypedDocumentNode<Result, Variables>,
): TypedDocumentNode<Result, Variables> {
  return visit(document as unknown as DocumentNode, {
    OperationDefinition(node) {
      if (node.name)
        return {
          ...node,
          name: {
            ...node.name,
            value: node.name.value.replace('EmailCredit', 'AiCredit'),
          },
        };
    },
    Field(node) {
      const value = node.name.value.replace('EmailCredit', 'AiCredit');
      if (value !== node.name.value)
        return { ...node, alias: node.name, name: { ...node.name, value } };
    },
    NamedType(node) {
      if (node.name.value === 'StartEmailCreditPurchaseInput')
        return {
          ...node,
          name: { ...node.name, value: 'StartAiCreditPurchaseInput' },
        };
    },
  }) as unknown as TypedDocumentNode<Result, Variables>;
}

const emailDocuments = {
  offers,
  purchases,
  purchase,
  start,
  checkout,
  resume,
  list,
  save,
};
const aiDocuments = {
  offers: aiDocument(offers),
  purchases: aiDocument(purchases),
  purchase: aiDocument(purchase),
  start: aiDocument(start),
  checkout: aiDocument(checkout),
  resume: aiDocument(resume),
  list: aiDocument(list),
  save: aiDocument(save),
};

export function createEmailCreditPurchaseApi(
  options: TransportOptions,
  kind: 'email' | 'ai' = 'email',
) {
  const { offers, purchases, purchase, start, checkout, resume } =
    kind === 'ai' ? aiDocuments : emailDocuments;
  const run = transport('admin', options);
  return {
    creditOffers: () =>
      run({ api: 'admin', document: offers }, {}).then(
        (r) => r.ownEmailCreditOffers,
      ),
    creditPurchases: (
      skip: number,
      take: number,
      paymentStatus?: EmailCreditPurchase['paymentStatus'],
    ) =>
      run(
        { api: 'admin', document: purchases },
        { skip, take, paymentStatus },
      ).then((r) => r.ownEmailCreditPurchases),
    creditPurchase: (reference: string) =>
      run({ api: 'admin', document: purchase }, { reference }).then(
        (r) => r.ownEmailCreditPurchase,
      ),
    startCreditPurchase: (
      input: StartEmailCreditPurchase,
      signal?: AbortSignal,
    ) =>
      run(
        { api: 'admin', document: start },
        { input },
        { signal, timeoutMs: 40_000 },
      ).then((r) => r.startEmailCreditPurchase),
    creditCheckout: (reference: string, signal?: AbortSignal) =>
      run(
        { api: 'admin', document: checkout },
        { reference },
        { signal, timeoutMs: 20_000 },
      ).then((r) => r.ownEmailCreditCheckout),
    resumeCreditCheckout: (reference: string, signal?: AbortSignal) =>
      run(
        { api: 'admin', document: resume },
        { reference },
        { signal, timeoutMs: 40_000 },
      ).then((r) => r.resumeEmailCreditCheckout),
  };
}

export interface PlatformAiCreditPurchase extends EmailCreditPurchase {
  id: string;
  billingAccountId: string;
  paymentId: string | null;
  chargeId: string | null;
  mode: 'TEST';
  canRefund: boolean;
  grant?: {
    businessType: 'vendor' | 'market';
    businessId: number;
    state: string;
    granted: string;
    consumed: string;
    reserved: string;
    unspent: string;
    available: string;
    reversed: string;
    unrecovered: string;
  };
  events: { state: string; evidence: unknown; createdAt: string }[];
  attribution: {
    runId: string;
    ordinal: number;
    reservedExact: string;
    chargedExact: string;
    status: string | null;
  }[];
}

const inspect =
  parse(`query InspectAiCreditPurchases($reference: String, $accountId: ID, $purchaseId: ID) {
  platformAiCreditPurchases(reference: $reference, accountId: $accountId, purchaseId: $purchaseId)
}`) as TypedDocumentNode<
    { platformAiCreditPurchases: PlatformAiCreditPurchase[] },
    { reference?: string; accountId?: string; purchaseId?: string }
  >;
const refund = parse(`mutation RefundAiCreditPurchase($reference: String!) {
  refundPlatformAiCreditPurchase(reference: $reference)
}`) as TypedDocumentNode<
  { refundPlatformAiCreditPurchase: boolean },
  { reference: string }
>;

export function createPlatformEmailCreditCatalogApi(options: TransportOptions) {
  const run = transport('admin', options);
  return {
    emailCreditPackages: () =>
      run({ api: 'admin', document: list }, {}).then(
        (r) => r.platformEmailCreditPackages,
      ),
    saveEmailCreditPackage: (input: SaveEmailCreditPackage) =>
      run({ api: 'admin', document: save }, { input }).then(
        (r) => r.savePlatformEmailCreditPackage,
      ),
    aiCreditPackages: () =>
      run({ api: 'admin', document: aiDocuments.list }, {}).then(
        (r) => r.platformEmailCreditPackages,
      ),
    saveAiCreditPackage: (input: SaveEmailCreditPackage) =>
      run({ api: 'admin', document: aiDocuments.save }, { input }).then(
        (r) => r.savePlatformEmailCreditPackage,
      ),
    aiCreditPurchases: (
      reference?: string,
      accountId?: string,
      purchaseId?: string,
    ) =>
      run(
        { api: 'admin', document: inspect },
        { reference, accountId, purchaseId },
      ).then((r) => r.platformAiCreditPurchases),
    refundAiCreditPurchase: (reference: string) =>
      run(
        { api: 'admin', document: refund },
        { reference },
        { timeoutMs: 90_000 },
      ).then((r) => r.refundPlatformAiCreditPurchase),
  };
}
