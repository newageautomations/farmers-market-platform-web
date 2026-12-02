import type { APIRoute } from 'astro';
import { AppError, safeError } from '@market/api';
import { boundedBody } from '@market/config';
import { preorderCookie, vendorPreorder } from '../../lib/vendor-preorder';
import { restartCheckout } from '../../lib/restart-checkout';
import { recoverEditableCart } from '../../lib/recover-editable-cart';
import { readCheckoutStatus } from '../../lib/checkout-status';
import { marketStockAvailability } from '../../lib/market-catalog';
import {
  requestShop,
  requestMarketShop,
  requestCheckout,
  requestPreferences,
} from '../../lib/shop';

export const POST: APIRoute = async (context) => {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Cache-Control': 'private, no-store',
  });
  let stage = 'storefront-resolution';
  try {
    if (!context.locals.storefront)
      throw context.locals.storefrontError ?? new AppError('unavailable');
    const storefront = context.locals.storefront;
    stage = 'origin-check';
    if (context.request.headers.get('origin') !== storefront.canonicalOrigin)
      throw new AppError('forbidden');
    stage = 'request-validation';
    if (
      !context.request.headers
        .get('content-type')
        ?.startsWith('application/json')
    )
      throw new AppError('validation');
    const text = await boundedBody(context.request);
    if (text.length > 4096) throw new AppError('validation');
    const input: Record<string, unknown> = JSON.parse(text);
    if (input.storefrontId !== storefront.storefrontId)
      throw new AppError('conflict');
    const api =
      storefront.kind === 'MARKET'
        ? requestMarketShop(context, headers)
        : requestShop(context, headers);
    const id = (value: unknown) => {
      if (typeof value !== 'string' || !/^[0-9]+$/.test(value))
        throw new AppError('validation');
      return value;
    };
    const quantity = () => {
      if (
        !Number.isSafeInteger(input.quantity) ||
        Number(input.quantity) < 1 ||
        Number(input.quantity) > 2147483647
      )
        throw new AppError('validation');
      return Number(input.quantity);
    };
    const rememberOccurrence = () =>
      context.cookies.set(
        preorderCookie(storefront.storefrontId ?? ''),
        id(input.occurrenceId),
        {
          path: '/',
          httpOnly: true,
          sameSite: 'lax',
          secure: context.url.protocol === 'https:',
          maxAge: 60 * 60 * 24 * 30,
        },
      );
    let result: unknown;
    const checkout = requestCheckout(context, headers);
    stage = 'shop-operation';
    if (
      (input.action === 'cart' && input.recoverCheckout === true) ||
      input.action === 'add'
    )
      await recoverEditableCart(context, headers);
    switch (input.action) {
      case 'checkout-restart':
        result = await restartCheckout(context, headers, id(input.orderId));
        break;
      case 'stripe-checkout-enabled':
        result = await checkout.stripeEnabled();
        break;
      case 'stripe-checkout-prepare':
        if (
          typeof input.reviewedTotal !== 'number' ||
          !Number.isSafeInteger(input.reviewedTotal) ||
          input.reviewedTotal < 0
        )
          throw new AppError('validation');
        result = await checkout.stripePrepare(input.reviewedTotal);
        break;
      case 'stripe-checkout-start':
        if (
          input.consent !== 'checkout-vendors-once-v1' ||
          typeof input.reviewedTotal !== 'number' ||
          !Number.isSafeInteger(input.reviewedTotal) ||
          input.reviewedTotal < 0
        )
          throw new AppError('validation');
        result = await checkout.stripeStart(
          input.consent,
          input.reviewedTotal,
          typeof input.termsToken === 'string' ? input.termsToken : undefined,
        );
        break;
      case 'stripe-checkout-advance':
        result = await checkout.stripeAdvance(id(input.groupId));
        break;
      case 'stripe-checkout-cancel':
        result = await checkout.stripeCancel(id(input.groupId));
        break;
      case 'stripe-checkout-status':
        result = await checkout.stripeStatus(id(input.orderId));
        break;
      case 'product-availability': {
        if (!Array.isArray(input.variantIds) || input.variantIds.length > 1000)
          throw new AppError('validation');
        const ids = [...new Set(input.variantIds.map(id))];
        if (storefront.kind === 'MARKET') {
          const occurrenceId = id(input.occurrenceId);
          const market = requestMarketShop(context, headers);
          if (!(await market.occurrence(occurrenceId)))
            throw new AppError('not-found');
          const items = [];
          for (let skip = 0; skip < ids.length; skip += 20) {
            const catalog = await market.catalog(occurrenceId, {
              variantIds: ids.slice(skip, skip + 20),
              take: 20,
              skip: 0,
            });
            items.push(...catalog.items);
          }
          result = await marketStockAvailability(
            market.availability,
            occurrenceId,
            items,
            ids,
          );
          break;
        }
        const facts = [];
        for (let skip = 0; skip < ids.length; skip += 20)
          facts.push(
            ...(await requestShop(context, headers).availability(
              id(input.occurrenceId),
              ids.slice(skip, skip + 20),
            )),
          );
        result = facts;
        break;
      }
      case 'communication-settings':
      case 'communication-change': {
        if (
          ['vendorId', 'marketId', 'customerId', 'subjectId'].some(
            (key) => key in input,
          )
        )
          throw new AppError('forbidden');
        const preferences = requestPreferences(context, headers);
        if (input.action === 'communication-settings')
          result = await preferences.read();
        else {
          if (
            !['EMAIL', 'SMS'].includes(String(input.medium)) ||
            ![
              'PREORDER_WINDOW_OPEN',
              'RESTOCK',
              'VENDOR_ANNOUNCEMENT',
              'MARKET_ANNOUNCEMENT',
              'APPLICATION_OPPORTUNITY',
              'LOYALTY_NOTIFICATION',
              'PURCHASE_REMINDER',
              'SALES_AND_PROMOTIONS',
            ].includes(String(input.purpose)) ||
            typeof input.subscribed !== 'boolean' ||
            typeof input.noticeVersion !== 'string' ||
            input.noticeVersion.length > 80
          )
            throw new AppError('validation');
          result = await preferences.change({
            medium: input.medium as 'EMAIL' | 'SMS',
            purpose: input.purpose as
              | 'PREORDER_WINDOW_OPEN'
              | 'RESTOCK'
              | 'VENDOR_ANNOUNCEMENT'
              | 'MARKET_ANNOUNCEMENT'
              | 'APPLICATION_OPPORTUNITY'
              | 'LOYALTY_NOTIFICATION'
              | 'PURCHASE_REMINDER'
              | 'SALES_AND_PROMOTIONS',
            subscribed: input.subscribed,
            noticeVersion: input.noticeVersion,
          });
        }
        break;
      }
      case 'checkout-clear-test-preorder-fee':
        result = await checkout.clearTestPreorderFee();
        break;
      case 'checkout-test-preorder-fee':
        result = await checkout.freezeTestPreorderFee();
        break;
      case 'checkout-status':
        result = await readCheckoutStatus(
          context,
          headers,
          input.orderId ? id(input.orderId) : undefined,
        );
        break;
      case 'checkout-contact': {
        const fields = [
          'firstName',
          'lastName',
          'emailAddress',
          'phoneNumber',
        ] as const;
        if (
          fields.some(
            (k) => k !== 'phoneNumber' && typeof input[k] !== 'string',
          )
        )
          throw new AppError('validation');
        result = await checkout.contact({
          firstName: String(input.firstName),
          lastName: String(input.lastName),
          emailAddress: String(input.emailAddress),
          phoneNumber:
            typeof input.phoneNumber === 'string'
              ? input.phoneNumber
              : undefined,
        });
        break;
      }
      case 'checkout-pickup':
        result = await checkout.pickup();
        break;
      case 'checkout-select-pickup':
        if (!Array.isArray(input.methodIds) || input.methodIds.length > 50)
          throw new AppError('validation');
        result = await checkout.selectPickup(input.methodIds.map(id));
        break;
      case 'checkout-begin': {
        const current = await checkout.status();
        if (!current || current.availability.state !== 'AVAILABLE')
          throw new AppError('unavailable');
        if (
          typeof input.reviewedTotal !== 'number' ||
          !Number.isSafeInteger(input.reviewedTotal) ||
          input.reviewedTotal < 0
        )
          throw new AppError('validation');
        result = await checkout.begin(
          current.availability.mode,
          input.reviewedTotal,
          typeof input.termsToken === 'string' ? input.termsToken : undefined,
        );
        break;
      }
      case 'checkout-finalize':
      case 'checkout-release': {
        const current = await checkout.status();
        if (
          !current?.attempt ||
          current.attempt.attemptId !== id(input.attemptId)
        )
          throw new AppError('conflict');
        result =
          input.action === 'checkout-finalize'
            ? await checkout.finalize(
                current.availability.mode,
                current.attempt.attemptId,
              )
            : await checkout.release(
                current.availability.mode,
                current.attempt.attemptId,
              );
        break;
      }
      case 'purchase-account-link':
        result = await checkout.purchaseLink(
          id(input.orderId),
          storefront.canonicalOrigin,
        );
        break;
      case 'logout':
        result = await checkout.logout();
        break;
      case 'cart':
        if (input.includePreorder === true && storefront.kind === 'VENDOR') {
          const bootstrap = await requestShop(context, headers).bootstrap();
          result = {
            ...bootstrap,
            preorder: await vendorPreorder(
              context,
              bootstrap.cart?.lines.map((line) => line.productVariant.id) ?? [],
              bootstrap.cart,
            ),
          };
          break;
        }
        result = await api.bootstrap();
        break;
      case 'session':
        result = await api.bootstrap();
        break;
      case 'login':
        return new Response(
          JSON.stringify({
            error: 'CENTRAL_ACCOUNT_REQUIRED',
            login: '/account/login',
          }),
          { status: 410, headers },
        );
      case 'add':
        result = {
          cart:
            storefront.kind === 'MARKET'
              ? await requestMarketShop(context, headers).add(
                  id(input.occurrenceId),
                  id(input.variantId),
                  quantity(),
                )
              : await requestShop(context, headers).add(
                  id(input.variantId),
                  quantity(),
                  id(input.occurrenceId),
                ),
        };
        rememberOccurrence();
        break;
      case 'select-occurrence':
        if (storefront.kind === 'VENDOR') {
          if (
            input.requireAvailable === true &&
            !(await requestShop(context, headers).appearances()).some(
              (row) =>
                row.id === id(input.occurrenceId) && row.preorderAvailable,
            )
          )
            throw new AppError('validation', 'PREORDER_OCCURRENCE_REQUIRED');
          await requestShop(context, headers).select(id(input.occurrenceId));
          rememberOccurrence();
          result = {
            cart: (await requestShop(context, headers).bootstrap()).cart,
          };
          break;
        }
        result = {
          // Save a browsing choice here. Adding an item binds the cart date.
          cart: await requestMarketShop(context, headers).chooseOccurrence(
            id(input.occurrenceId),
          ),
        };
        rememberOccurrence();
        break;
      case 'apply-coupon':
      case 'remove-coupon': {
        if (
          typeof input.code !== 'string' ||
          !/^[A-Za-z0-9_-]{1,80}$/.test(input.code.trim())
        )
          throw new AppError('validation');
        const marketApi = requestMarketShop(context, headers);
        result = {
          cart:
            input.action === 'apply-coupon'
              ? await marketApi.applyCoupon(input.code.trim())
              : await marketApi.removeCoupon(input.code.trim()),
        };
        break;
      }
      case 'adjust':
        result = { cart: await api.adjust(id(input.lineId), quantity()) };
        break;
      case 'remove':
        result = { cart: await api.remove(id(input.lineId)) };
        break;
      default:
        throw new AppError('validation');
    }
    return new Response(JSON.stringify({ result }), { headers });
  } catch (error) {
    const safe =
      error instanceof SyntaxError
        ? new AppError('validation')
        : safeError(error);
    const status =
      safe.kind === 'not-found'
        ? 404
        : safe.kind === 'unavailable' || safe.kind === 'network'
          ? 503
          : safe.kind === 'forbidden' || safe.kind === 'authentication'
            ? 403
            : 400;
    if (import.meta.env.DEV)
      console.info(
        JSON.stringify({
          event: 'shop_request_failed',
          stage,
          status,
          kind: safe.kind,
          code: safe.code,
          storefrontKind: context.locals.storefront?.kind,
        }),
      );
    return new Response(
      JSON.stringify({ error: { kind: safe.kind, code: safe.code } }),
      { status, headers },
    );
  }
};
