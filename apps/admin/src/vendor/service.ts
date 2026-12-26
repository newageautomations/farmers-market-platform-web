import { createPreparationApi, type PreparationApi } from '@market/api';
import { createMarketDayApi, type MarketDayApi } from '@market/api';
import {
  createProductSalesApi,
  createVendorCouponsApi,
  type ProductSalesApi,
  type VendorCouponsApi,
} from '@market/api';
import {
  createVendorManagedMarketsApi,
  type VendorManagedMarketsApi,
} from '@market/api';
import { createOrderRefundsApi, type OrderRefundsApi } from '@market/api';
import { orderFinancials } from './order-financials';
import { createBoothInvoiceApi, type BoothInvoiceApi } from '@market/api';
import { createProductTaxonomyApi, type ProductTaxonomyApi } from '@market/api';
import { createTeamService } from '../team/service';
import type { MarketDiscoveryApi } from './market-applications-data';
import type { TeamApi } from '@market/api';
import {
  createPackingApi,
  type PackingApi,
  createAttendanceApi,
  type AttendanceApi,
} from '@market/api';
import {
  createApplicantApplicationsApi,
  createMarketDiscoveryApi,
  type ApplicantApplicationsApi,
} from '@market/api';
import { createVendorCategoryApi, type VendorCategoryApi } from '@market/api';
import {
  createBusinessProfileImageApi,
  type BusinessProfileImageApi,
} from '@market/api';
import {
  createFinanceApi,
  type FinanceApi,
  createInPersonApi,
  type InPersonApi,
  AppError,
  createVendorApi,
  createVendorMarketPickupApi,
  createLoyaltyApi,
  type LoyaltyApi,
  createNotificationsApi,
  type NotificationsApi,
  createDocumentsApi,
  type DocumentsApi,
  createVendorDashboardLayoutApi,
  type VendorDashboardLayoutApi,
  createMarketOperationsApi,
  type VendorBoothAssignment,
  safeError,
  type VendorApi,
  type VendorMarketPickupApi,
  type OwnedCatalogProduct,
  type OwnedCatalogPage,
  type Purchase,
  type Portion,
} from '@market/api';
import { hasPermission } from '@market/auth';
import { mayCommand, type AdminContext } from '@market/admin-core';

export type CatalogProduct = OwnedCatalogProduct;
export type CatalogVariant = CatalogProduct['variants'][number];
export type CatalogPage = OwnedCatalogPage;
export interface OrderView {
  portion: Portion;
  context: Pick<
    Purchase,
    | 'kind'
    | 'marketId'
    | 'occurrenceId'
    | 'financialStatus'
    | 'currency'
    | 'original'
    | 'refunded'
    | 'remaining'
  > | null;
}
export interface OrderPage {
  items: readonly OrderView[];
  totalItems: number;
}
export type Availability = 'allowed' | 'denied' | 'unknown' | 'unconfigured';
export interface VendorService extends VendorApi {
  productSales?: ProductSalesApi;
  vendorCoupons?: VendorCouponsApi;
  marketPickup?: VendorMarketPickupApi;
  managedMarkets?: VendorManagedMarketsApi;
  preparation?: PreparationApi;
  marketDay?: MarketDayApi;
  team?: TeamApi;
  packing?: PackingApi;
  marketAttendance?: AttendanceApi;
  applications?: ApplicantApplicationsApi;
  marketDiscovery?: MarketDiscoveryApi;
  categories?: VendorCategoryApi;
  /** This Vendor's own profile picture, and other businesses' for tables. */
  profileImage?: BusinessProfileImageApi;
  taxonomy?: ProductTaxonomyApi;
  finance?: FinanceApi;
  pos?: InPersonApi;
  orderRefunds?: OrderRefundsApi;
  boothInvoices?: BoothInvoiceApi;
  loyalty?: LoyaltyApi;
  notifications?: NotificationsApi;
  /** Document library and Market requests, for dashboard reminders. */
  documents?: DocumentsApi;
  /** Saved per-account dashboard arrangement. */
  dashboardLayout?: VendorDashboardLayoutApi;
  linkRequests?: ReturnType<
    typeof createMarketOperationsApi
  >['vendorLinkRequests'];
  respondToLink?: ReturnType<
    typeof createMarketOperationsApi
  >['respondToVendorLink'];
  requestRelationship?: ReturnType<
    typeof createMarketOperationsApi
  >['requestRelationship'];
  boothAssignments?: () => Promise<VendorBoothAssignment[]>;
  context: AdminContext;
  vendorId: string;
  availability: () => Promise<Availability>;
  catalog: (search: string, skip: number) => Promise<CatalogPage>;
  product: (id: string) => Promise<CatalogProduct>;
  orders: (skip: number, kind: string) => Promise<OrderPage>;
  order: (id: string) => Promise<OrderView>;
  variantName: (id: string) => string;
  marketName: (id: string) => string;
}
export function createLiveVendorService(
  context: AdminContext,
  endpoint: string,
  channelToken: string,
  onAuthorityFailure: () => void,
): VendorService {
  if (
    context.scope !== 'VENDOR' ||
    !context.subject ||
    !('vendorId' in context.subject)
  )
    throw new AppError('forbidden');
  const vendorId = context.subject.vendorId;
  const api = createVendorApi({ endpoint, channelToken });
  const finance = createFinanceApi({
    endpoint,
    channelToken,
    onAuthorityFailure,
  });
  const catalogCommands = [
    'createProduct',
    'saveTaxSettings',
    'updateProduct',
    'createVariant',
    'updateVariant',
    'price',
  ];
  const stockCommands = [
    'restock',
    'adjust',
    'fulfill',
    'cancelQuantity',
    'cancelFulfillment',
  ];
  const marketCommands = [
    'marketDefault',
    'autoEnroll',
    'attendance',
    'requestListing',
    'offering',
  ];
  const crmReads = ['customers', 'customer', 'history'];
  const analyticsReads = [
    'totals',
    'trend',
    'productAnalytics',
    'marketAnalytics',
    'occurrenceAnalytics',
  ];
  // Guards supplement backend authority. They never grant authority from URL or identifiers.
  const guarded = new Proxy(api, {
    get(target, property: keyof VendorApi) {
      const method = target[property];
      return async (...args: unknown[]) => {
        const permission = [
          'preorderFeeSettings',
          'savePreorderFeeSettings',
        ].includes(property)
          ? 'ReadOwnPaymentAccount'
          : property === 'featureAvailability'
            ? 'ReadOwnBilling'
            : property === 'inventory'
              ? 'ReadOwnInventory'
              : ['catalogRead', 'productRead'].includes(property)
                ? 'ReadOwnCatalog'
                : ['orderList', 'portion'].includes(property)
                  ? 'ReadOwnOrders'
                  : property === 'fulfill'
                    ? 'FulfillOwnOrders'
                    : ['cancelQuantity', 'cancelFulfillment'].includes(property)
                      ? 'CancelOwnOrders'
                      : catalogCommands.includes(property)
                        ? 'ManageOwnCatalog'
                        : stockCommands.includes(property)
                          ? 'ManageOwnInventory'
                          : marketCommands.includes(property)
                            ? 'ManageOwnMarketParticipation'
                            : ['publish', 'unpublish'].includes(property)
                              ? 'ManageCatalogPublication'
                              : crmReads.includes(property)
                                ? 'ReadOwnCRM'
                                : analyticsReads.includes(property)
                                  ? 'ReadOwnVendorAnalytics'
                                  : 'ReadOwnVendorIdentity';
        const command =
          catalogCommands.includes(property) ||
          stockCommands.includes(property) ||
          marketCommands.includes(property) ||
          ['publish', 'unpublish'].includes(property);
        if (
          !hasPermission(context.permissions, permission) ||
          (command && !mayCommand(context, permission))
        )
          throw new AppError('forbidden');
        try {
          return await Reflect.apply(method, target, args);
        } catch (error) {
          const safe = safeError(error);
          if (['forbidden', 'authentication'].includes(safe.kind))
            onAuthorityFailure();
          throw safe;
        }
      };
    },
  });
  return {
    ...guarded,
    productSales: createProductSalesApi({
      endpoint,
      channelToken,
      onAuthorityFailure,
    }),
    vendorCoupons: createVendorCouponsApi({
      endpoint,
      channelToken,
      onAuthorityFailure,
    }),
    marketPickup: createVendorMarketPickupApi({ endpoint, channelToken }),
    managedMarkets: createVendorManagedMarketsApi({ endpoint, channelToken }),
    marketAttendance: createAttendanceApi({ endpoint, channelToken }),
    preparation: createPreparationApi({ endpoint, channelToken }),
    marketDay: createMarketDayApi({ endpoint, channelToken }),
    packing: createPackingApi({ endpoint, channelToken }),
    applications: createApplicantApplicationsApi(
      { endpoint, channelToken },
      'admin',
    ),
    marketDiscovery: createMarketDiscoveryApi({ endpoint, channelToken }),
    taxonomy: createProductTaxonomyApi({ endpoint, channelToken }),
    categories: createVendorCategoryApi({ endpoint, channelToken }),
    profileImage: createBusinessProfileImageApi({ endpoint, channelToken }),
    finance,
    pos: createInPersonApi({ endpoint, channelToken }),
    orderRefunds: createOrderRefundsApi({ endpoint, channelToken }),
    boothInvoices: createBoothInvoiceApi({ endpoint, channelToken }),
    loyalty: createLoyaltyApi({ endpoint, channelToken }, 'admin'),
    notifications: createNotificationsApi({
      endpoint,
      channelToken,
      onAuthorityFailure,
    }),
    documents: createDocumentsApi({
      endpoint,
      channelToken,
      onAuthorityFailure,
    }),
    dashboardLayout: createVendorDashboardLayoutApi({ endpoint, channelToken }),
    linkRequests: createMarketOperationsApi({ endpoint, channelToken })
      .vendorLinkRequests,
    respondToLink: createMarketOperationsApi({ endpoint, channelToken })
      .respondToVendorLink,
    requestRelationship: createMarketOperationsApi({ endpoint, channelToken })
      .requestRelationship,
    boothAssignments: async () => {
      try {
        return await createMarketOperationsApi({
          endpoint,
          channelToken,
        }).vendorAssignments();
      } catch (error) {
        if (['authentication', 'forbidden'].includes(safeError(error).kind))
          onAuthorityFailure();
        throw error;
      }
    },
    team: createTeamService(
      context,
      endpoint,
      channelToken,
      onAuthorityFailure,
    ),
    context,
    vendorId,
    availability: async () => {
      if (!hasPermission(context.permissions, 'ReadOwnVendorAnalytics'))
        return 'denied';
      if (!hasPermission(context.permissions, 'ReadOwnBilling'))
        return 'unknown';
      const result = await guarded.featureAvailability('analytics.vendor.read');
      const states = {
        ALLOWED: 'allowed',
        DENIED: 'denied',
        UNKNOWN: 'unknown',
        UNCONFIGURED: 'unconfigured',
      } as const;
      return states[result.state];
    },
    catalog: (search, skip) =>
      guarded.catalogRead({ search, skip, take: 20, sort: 'NAME_ASC' }),
    product: (id) => guarded.productRead(id),
    orders: async (skip, kind) => {
      if (!['all', 'DIRECT_VENDOR', 'MARKET_OCCURRENCE'].includes(kind))
        throw new AppError('validation');
      const page = await guarded.orderList({
        skip,
        take: 20,
        kind:
          kind === 'DIRECT_VENDOR'
            ? 'DIRECT_VENDOR'
            : kind === 'MARKET_OCCURRENCE'
              ? 'MARKET_OCCURRENCE'
              : null,
      });
      return {
        totalItems: page.totalItems,
        items: context.permissions.includes('ReadOwnVendorFinance')
          ? await orderFinancials(finance, page.items)
          : page.items.map((portion) => ({ portion, context: null })),
      };
    },
    order: async (id) => {
      const portion = await guarded.portion(id);
      return context.permissions.includes('ReadOwnVendorFinance')
        ? (await orderFinancials(finance, [portion]))[0]!
        : { portion, context: null };
    },
    variantName: (id) => `Variant reference ${id}`,
    marketName: (id) => `Market reference ${id}`,
  };
}
