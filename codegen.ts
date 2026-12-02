import type { CodegenConfig } from '@graphql-codegen/cli';
const config: CodegenConfig = {
  generates: Object.fromEntries(
    ['shop', 'admin'].map((api) => [
      `packages/api/src/generated/${api}.ts`,
      {
        schema: `packages/api/schema/${api}.graphql`,
        documents:
          api === 'admin'
            ? [
                'packages/api/operations/admin.graphql',
                'packages/api/operations/preorder-fees.graphql',
                'packages/api/operations/order-refunds.graphql',
                'packages/api/operations/booth-invoice.graphql',
                'packages/api/operations/packing.graphql',
                'packages/api/operations/market.graphql',
                'packages/api/operations/management.graphql',
                'packages/api/operations/documents.graphql',
                'packages/api/operations/notifications.graphql',
                'packages/api/operations/market-operations.graphql',
                'packages/api/operations/email-audience.graphql',
                'packages/api/operations/email-campaigns.graphql',
                'packages/api/operations/product-sales.graphql',
              ]
            : [
                'packages/api/operations/shop.graphql',
                'packages/api/operations/checkout.graphql',
                'packages/api/operations/stripe-checkout.graphql',
                'packages/api/operations/customer-dashboard.graphql',
                'packages/api/operations/preferences.graphql',
                'packages/api/operations/public-market-operations.graphql',
                'packages/api/operations/application-documents.graphql',
              ],
        plugins: ['typescript-operations', 'typed-document-node'],
        config: {
          enumsAsTypes: true,
          useTypeImports: true,
          strictScalars: true,
          defaultScalarType: 'unknown',
          scalars: {
            DateTime: 'string',
            JSON: 'unknown',
            Money: 'number',
            Upload: 'unknown',
          },
          avoidOptionals:
            api === 'shop' ? { field: true, inputValue: false } : true,
          immutableTypes: true,
        },
      },
    ]),
  ),
};
export default config;
