import * as g from './generated/admin';
import { AppError } from './errors';
import { transport, type Operation, type TransportOptions } from './transport';

export type ProductSaleInput = g.ProductSaleInput;
export type ProductSaleStatus = g.ProductSaleStatus;
export type VendorProductSale = g.VendorSaleFragment;
export type VendorProductSalePreview =
  g.VendorProductSalePreviewQuery['ownProductSalePreview'];
export type VendorProductSaleChoices =
  g.VendorProductSaleChoicesQuery['ownProductSaleChoices'];

export function createProductSalesApi(
  options: TransportOptions & {
    channelToken: string;
    onAuthorityFailure?: () => void;
  },
) {
  const run = transport('admin', options);
  const request = <R, V>(operation: Operation<'admin', R, V>, variables: V) =>
    run(operation, variables).catch((error: unknown) => {
      if (
        error instanceof AppError &&
        ['authentication', 'forbidden'].includes(error.kind)
      )
        options.onAuthorityFailure?.();
      throw error;
    });
  return {
    list: async (
      search: string,
      status: ProductSaleStatus | null,
      skip: number,
    ) =>
      (
        await request(
          { api: 'admin', document: g.VendorProductSalesDocument },
          { search, status, skip },
        )
      ).ownProductSales,
    choices: async () =>
      (
        await request(
          { api: 'admin', document: g.VendorProductSaleChoicesDocument },
          {},
        )
      ).ownProductSaleChoices,
    preview: async (input: ProductSaleInput) =>
      (
        await request(
          { api: 'admin', document: g.VendorProductSalePreviewDocument },
          { input },
        )
      ).ownProductSalePreview,
    save: async (
      input: ProductSaleInput,
      publish: boolean,
      prior?: VendorProductSale,
    ) =>
      (
        await request(
          { api: 'admin', document: g.VendorProductSaleSaveDocument },
          {
            input,
            publish,
            id: prior?.id ?? null,
            revision: prior?.revision ?? null,
          },
        )
      ).saveOwnProductSale,
    end: async (sale: VendorProductSale, archive: boolean) =>
      (
        await request(
          { api: 'admin', document: g.VendorProductSaleEndDocument },
          { id: sale.id, revision: sale.revision, archive },
        )
      ).endOwnProductSale,
  };
}

export type ProductSalesApi = ReturnType<typeof createProductSalesApi>;
