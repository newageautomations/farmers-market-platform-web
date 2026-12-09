import type { APIRoute } from 'astro';
import { boundedBody } from '@market/config';
import { AppError, safeError, applicationErrorMessage } from '@market/api';
import { requestPublicMarketOperations } from '../../lib/shop';

const id = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/**
 * Server-priced booth and rental terms for an application selection (Phase C). Prices always come from the
 * backend; this route only forwards ids and quantities with the visitor's own Shop session.
 */
export const POST: APIRoute = async (context) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'private, no-store',
  };
  try {
    if (
      context.locals.storefront?.kind !== 'MARKET' ||
      context.request.headers.get('origin') !==
        context.locals.storefront.canonicalOrigin ||
      !context.request.headers
        .get('content-type')
        ?.startsWith('application/json')
    )
      throw new AppError('forbidden');
    const input = JSON.parse(
      await boundedBody(context.request, 20000),
    ) as Record<string, unknown>;
    const allowed = [
      'slug',
      'versionId',
      'accountAnswer',
      'vendorId',
      'categoryId',
      'occurrenceIds',
      'rentals',
    ];
    if (
      Object.keys(input).some((k) => !allowed.includes(k)) ||
      typeof input.slug !== 'string' ||
      !id(input.versionId) ||
      !id(input.categoryId) ||
      !['YES', 'NO'].includes(String(input.accountAnswer)) ||
      (input.vendorId != null && !id(input.vendorId)) ||
      !Array.isArray(input.occurrenceIds) ||
      !input.occurrenceIds.every(id) ||
      !Array.isArray(input.rentals) ||
      !input.rentals.every(
        (r: { optionId?: unknown; quantity?: unknown }) =>
          id(r?.optionId) &&
          Number.isSafeInteger(r.quantity) &&
          Number(r.quantity) >= 0,
      )
    )
      throw new AppError('validation');
    const quote = await requestPublicMarketOperations(context).financialQuote(
      input as Parameters<
        ReturnType<typeof requestPublicMarketOperations>['financialQuote']
      >[0],
    );
    return new Response(JSON.stringify(quote), { status: 200, headers });
  } catch (error) {
    const safe = safeError(error);
    return new Response(
      JSON.stringify({
        code: safe.code ?? null,
        message:
          applicationErrorMessage(safe) ??
          'Booth fees could not be calculated. Check your booth type and dates, then try again.',
      }),
      { status: 400, headers },
    );
  }
};
