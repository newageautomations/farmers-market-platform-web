import { randomBytes } from 'node:crypto';
import type { APIRoute } from 'astro';
import { boundedBody } from '@market/config';
import { AppError, safeError, applicationErrorMessage } from '@market/api';
import { requestPublicMarketOperations } from '../../lib/shop';
/** Phase C booth choice, reviewed offer hash and the owner's separate acceptance. */
function validFinancial(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const f = value as Record<string, unknown>;
  return (
    Object.keys(f).every((k) =>
      [
        'categoryId',
        'offerHash',
        'accept',
        'acceptanceVersion',
        'feesAccepted',
        'termsAccepted',
        'paymentSetupId',
      ].includes(k),
    ) &&
    Number.isSafeInteger(f.categoryId) &&
    Number(f.categoryId) > 0 &&
    typeof f.offerHash === 'string' &&
    /^[a-f0-9]{64}$/.test(f.offerHash) &&
    typeof f.accept === 'boolean' &&
    (f.feesAccepted === undefined || typeof f.feesAccepted === 'boolean') &&
    (f.termsAccepted === undefined || typeof f.termsAccepted === 'boolean') &&
    (f.paymentSetupId === undefined ||
      (typeof f.paymentSetupId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
          f.paymentSetupId,
        ))) &&
    (f.acceptanceVersion === undefined ||
      (typeof f.acceptanceVersion === 'string' &&
        f.acceptanceVersion.length <= 40))
  );
}
export const POST: APIRoute = async (context) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'private, no-store',
  };
  try {
    if (
      context.locals.storefront?.kind !== 'MARKET' ||
      context.request.headers.get('origin') !==
        context.locals.storefront.canonicalOrigin
    )
      throw new AppError('forbidden');
    if (
      !context.request.headers
        .get('content-type')
        ?.startsWith('application/json')
    )
      throw new AppError('validation');
    const body = await boundedBody(context.request, 60000),
      input = JSON.parse(body) as Record<string, unknown>;
    if (
      Object.keys(input).some(
        (k) =>
          ![
            'slug',
            'versionId',
            'paymentArrangementVersion',
            'answers',
            'occurrenceIds',
            'rentals',
            'idempotencyKey',
            'accountAnswer',
            'vendorId',
            'acknowledgement',
            'financial',
          ].includes(k),
      )
    )
      throw new AppError('validation');
    if (
      typeof input.slug !== 'string' ||
      !['YES', 'NO'].includes(String(input.accountAnswer)) ||
      (input.vendorId !== undefined &&
        input.vendorId !== null &&
        (!Number.isSafeInteger(input.vendorId) ||
          Number(input.vendorId) <= 0)) ||
      typeof input.versionId !== 'number' ||
      (input.paymentArrangementVersion !== undefined &&
        (!Number.isInteger(input.paymentArrangementVersion) ||
          Number(input.paymentArrangementVersion) < 0 ||
          Number(input.paymentArrangementVersion) > 2147483647)) ||
      typeof input.idempotencyKey !== 'string' ||
      (input.acknowledgement !== undefined &&
        (typeof input.acknowledgement !== 'string' ||
          input.acknowledgement.length > 40)) ||
      !input.answers ||
      typeof input.answers !== 'object' ||
      Array.isArray(input.answers) ||
      !Array.isArray(input.occurrenceIds) ||
      !Array.isArray(input.rentals) ||
      (input.financial !== undefined && !validFinancial(input.financial))
    )
      throw new AppError('validation');
    let claimSecret: string | undefined;
    if (input.accountAnswer === 'NO') {
      // Keep one submission attempt's proof stable across transport retries.
      const cookieName =
        'application-attempt-' +
        String(input.idempotencyKey)
          .replace(/[^a-zA-Z0-9-]/g, '')
          .slice(0, 100);
      claimSecret = context.cookies.get(cookieName)?.value;
      if (!claimSecret || !/^[A-Za-z0-9_-]{43}$/.test(claimSecret))
        claimSecret = randomBytes(32).toString('base64url');
      context.cookies.set(cookieName, claimSecret, {
        httpOnly: true,
        secure: context.url.protocol === 'https:',
        sameSite: 'lax',
        path: '/',
        maxAge: 48 * 3600,
      });
      input.claimSecret = claimSecret;
    }
    const result = await requestPublicMarketOperations(context).submit(
      input as unknown as Parameters<
        ReturnType<typeof requestPublicMarketOperations>['submit']
      >[0],
    );
    if (claimSecret && result.submissionId)
      context.cookies.set(
        `application-claim-${result.submissionId}`,
        claimSecret,
        {
          httpOnly: true,
          secure: context.url.protocol === 'https:',
          sameSite: 'lax',
          path: '/',
          maxAge: 48 * 3600,
        },
      );
    return new Response(JSON.stringify(result), { status: 200, headers });
  } catch (error) {
    return new Response(
      JSON.stringify({
        message: applicationErrorMessage(safeError(error)),
        error:
          safeError(error).code === 'APPLICATION_DOCUMENTS_REQUIRED'
            ? 'APPLICATION_DOCUMENTS_REQUIRED'
            : 'APPLICATION_SUBMISSION_UNAVAILABLE',
        // Lets the form re-quote and clear acceptance when the reviewed offer changed.
        code: /^(FINANCIAL_|BOOTH_CATEGORY_|BOOTH_CARD_|AUTOMATIC_PAYMENTS_)/.test(
          safeError(error).code ?? '',
        )
          ? safeError(error).code
          : undefined,
      }),
      { status: 400, headers },
    );
  }
};
