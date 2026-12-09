import { useEffect } from 'react';
import type { ApplicationOnboardingSummary } from '@market/api';

/** Phase C.1 onboarding verifies the application directory link and membership consent. */
export function matchesAgreementMembership(
  onboarding: ApplicationOnboardingSummary | null | undefined,
  membership: { id: string; vendorId: string },
  audience: 'market' | 'vendor',
) {
  const href = onboarding?.steps.find(
    (step) => step.key === 'membership',
  )?.href;
  const base =
    audience === 'market' ? '/market/vendors/memberships' : '/vendor/markets';
  return (
    onboarding?.consentVerified === true &&
    String(onboarding.platformVendorId) === String(membership.vendorId) &&
    href?.split(/[?#]/, 1)[0] === `${base}/${membership.id}`
  );
}

export function useRefreshBoothFeesOnFocus(
  refresh: () => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh, enabled]);
}

export function useBoothFeesAnchor(ready: boolean) {
  useEffect(() => {
    if (
      ready &&
      (window.location.hash === '#booth-fees' ||
        new URLSearchParams(window.location.search).get('section') ===
          'booth-fees')
    )
      document
        .getElementById('booth-fees')
        ?.scrollIntoView?.({ block: 'start' });
  }, [ready]);
}
