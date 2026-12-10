import {
  VendorPackingOccurrencesDocument,
  VendorMarketPackingDocument,
  UpdateVendorMarketPackingDocument,
  VendorPackingListsDocument,
  SaveVendorPackingListDocument,
  DeleteVendorPackingListDocument,
} from './generated/admin';
import { transport, type TransportOptions } from './transport';
import { AppError } from './errors';
export interface PackingOccurrence {
  id: number;
  marketName: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venue: string;
  status: string;
}
export interface PackingProduct {
  variantId: string;
  name: string;
  planned: number;
  preorders: number;
  required: number;
  packed: number;
  status: string;
  image?: string | null;
  availablePacked?: number;
}
export interface PackingCustomer {
  key: string;
  name: string;
  orderCodes: string[];
  required: number;
  packed: number;
  completed: boolean;
  status: string;
  availablePacked?: number;
  items: Array<{
    lineId: string;
    variantId: string;
    name: string;
    quantity: number;
    checked: boolean;
    packed?: number;
    availablePacked?: number;
    image?: string | null;
    orderCode: string;
    pickup: {
      venue?: string;
      startsAt?: string;
      endsAt?: string;
      instructions?: string;
    };
  }>;
}
export interface PackingView {
  occurrence: PackingOccurrence;
  revision: number;
  sourceVersion: string;
  products: PackingProduct[];
  customers: PackingCustomer[];
  summary: {
    gathered?: number;
    distinct: number;
    fullyPacked: number;
    partiallyPacked: number;
    required: number;
    packed: number;
    progress: number;
    status: string;
    customersRemaining: number;
  };
}
export interface PackingCommand {
  action:
    | 'PLAN'
    | 'PACK'
    | 'CHECK'
    | 'PACK_LINE'
    | 'USE_PACKED'
    | 'COMPLETE'
    | 'REOPEN'
    | 'APPLY_LIST';
  variantId?: string;
  quantity?: number;
  lineId?: string;
  checked?: boolean;
  customerKey?: string;
  /** APPLY_LIST: the saved list whose quantities replace this date's walk-up plan. */
  listId?: number;
}
/** A vendor-named, reusable walk-up plan. Not tied to a market or date. */
export interface PackingListItem {
  variantId: string;
  name: string;
  image: string | null;
  quantity: number;
  /** False when the product was deleted or is no longer the vendor's; applying skips it. */
  available: boolean;
}
export interface PackingList {
  id: number;
  name: string;
  updatedAt: string;
  items: PackingListItem[];
}
export interface PackingListInput {
  /** Omit or null to create; otherwise the name and items replace the list's. */
  id?: number | null;
  name: string;
  items: Array<{ variantId: string; quantity: number }>;
}
function packingLists(value: unknown): PackingList[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (list: unknown) =>
        !!list &&
        typeof list === 'object' &&
        'id' in list &&
        Number.isInteger(list.id) &&
        'name' in list &&
        typeof list.name === 'string' &&
        'items' in list &&
        Array.isArray(list.items) &&
        list.items.every(
          (item: unknown) =>
            !!item &&
            typeof item === 'object' &&
            'variantId' in item &&
            typeof item.variantId === 'string' &&
            'name' in item &&
            typeof item.name === 'string' &&
            'quantity' in item &&
            Number.isInteger(item.quantity) &&
            'available' in item &&
            typeof item.available === 'boolean',
        ),
    )
  )
    throw new AppError('graphql');
  return value as PackingList[];
}
function view(value: unknown): PackingView {
  if (
    !value ||
    typeof value !== 'object' ||
    !('products' in value) ||
    !Array.isArray(value.products) ||
    !('customers' in value) ||
    !Array.isArray(value.customers) ||
    !('revision' in value) ||
    !Number.isInteger(value.revision) ||
    !('sourceVersion' in value) ||
    typeof value.sourceVersion !== 'string' ||
    !('occurrence' in value) ||
    !value.occurrence ||
    typeof value.occurrence !== 'object' ||
    !('summary' in value) ||
    !value.summary ||
    typeof value.summary !== 'object'
  )
    throw new AppError('graphql');
  return value as PackingView;
}
export function createPackingApi(options: TransportOptions) {
  const execute = transport('admin', options);
  return {
    async occurrences(): Promise<PackingOccurrence[]> {
      const result = (
        await execute(
          { api: 'admin', document: VendorPackingOccurrencesDocument },
          {},
        )
      ).ownPackingOccurrences;
      if (!Array.isArray(result)) throw new AppError('graphql');
      return result as PackingOccurrence[];
    },
    async read(occurrenceId: number) {
      return view(
        (
          await execute(
            { api: 'admin', document: VendorMarketPackingDocument },
            { occurrenceId },
          )
        ).ownMarketPacking,
      );
    },
    async command(current: PackingView, command: PackingCommand) {
      return view(
        (
          await execute(
            { api: 'admin', document: UpdateVendorMarketPackingDocument },
            {
              input: {
                variantId: null,
                quantity: null,
                lineId: null,
                checked: null,
                customerKey: null,
                listId: null,
                ...command,
                occurrenceId: current.occurrence.id,
                expectedRevision: current.revision,
                sourceVersion: current.sourceVersion,
              },
            },
          )
        ).updateOwnMarketPacking,
      );
    },
    /** The vendor's saved lists, sorted by name. */
    async lists() {
      return packingLists(
        (
          await execute(
            { api: 'admin', document: VendorPackingListsDocument },
            {},
          )
        ).ownPackingLists,
      );
    },
    /** Creates or replaces one list; returns every saved list. */
    async saveList(input: PackingListInput) {
      return packingLists(
        (
          await execute(
            { api: 'admin', document: SaveVendorPackingListDocument },
            {
              input: {
                id: input.id ?? null,
                name: input.name,
                items: input.items.map(({ variantId, quantity }) => ({
                  variantId,
                  quantity,
                })),
              },
            },
          )
        ).saveOwnPackingList,
      );
    },
    /** Deletes one list; returns every remaining saved list. */
    async deleteList(id: number) {
      return packingLists(
        (
          await execute(
            { api: 'admin', document: DeleteVendorPackingListDocument },
            { id },
          )
        ).deleteOwnPackingList,
      );
    },
  };
}
export type PackingApi = ReturnType<typeof createPackingApi>;
