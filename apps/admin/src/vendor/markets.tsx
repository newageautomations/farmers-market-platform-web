import { ApplicationsWorkspace, MarketsWorkspace } from './MarketsWorkspace';
import { MarketDetailPage } from './MarketDetail';
import { MarketOccurrencePage } from './MarketOccurrence';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mayCommand } from '@market/admin-core';
import { Button } from '@market/ui';
import type { VendorService } from './service';
import { ReadState, useRead } from './common';
export { PublicationControls } from './PublicationControls';

function VendorLinkRequests({ service }: { service: VendorService }) {
  const read = useCallback(() => service.linkRequests!(), [service]);
  const query = useRead('vendor-link-requests', read);
  const requested = new URLSearchParams(window.location.search).get(
    'linkRequest',
  );
  const requestedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = requestedRef.current;
    if (target) {
      target.scrollIntoView?.({ block: 'center' });
      target.focus({ preventScroll: true });
    }
  }, [query.data]);
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  return (
    <section aria-label="Market identity link requests">
      <ReadState skeleton="table" rows={2} {...query} retry={query.refresh} />
      {query.data?.map((r) => (
        <div
          key={r.id}
          ref={String(r.id) === requested ? requestedRef : undefined}
          tabIndex={-1}
          aria-label={`Business link request from ${r.marketName}`}
        >
          <p>
            {r.marketName} requests verification that {r.businessName} is your
            business.
          </p>
          <p>{r.reason}</p>
          <p>
            Confirm only if this is your business. Confirmation grants access to
            future operations that explicitly use your verified identity.
          </p>
          {([true, false] as const).map((confirm) => (
            <Button
              variant="secondary"
              type="button"
              key={String(confirm)}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFailed(false);
                try {
                  await service.respondToLink!(r.id, r.revision, confirm);
                  query.refresh();
                } catch {
                  setFailed(true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {confirm ? 'Confirm this business link' : 'Decline link request'}
            </Button>
          ))}
        </div>
      ))}
      {failed && (
        <p className="alert ui-alert ui-alert-error" role="alert">
          The link response could not be saved. Refresh to check your current
          authority and request state.
        </p>
      )}
    </section>
  );
}
export function Markets({
  service,
  id,
  occurrenceId,
  initialView,
}: {
  service: VendorService;
  id?: string;
  occurrenceId?: string;
  /** `/vendor/applications`: the standalone Applications page. */
  initialView?: 'applications';
}) {
  if (id && occurrenceId)
    return (
      <MarketOccurrencePage
        service={service}
        membershipId={id}
        occurrenceId={occurrenceId}
      />
    );
  if (id) return <MarketDetailPage service={service} id={id} />;
  if (initialView === 'applications')
    return (
      <ApplicationsWorkspace
        key={service.vendorId}
        service={service}
        relationshipTools={
          service.linkRequests &&
          service.respondToLink &&
          mayCommand(service.context, 'ManageOwnMarketParticipation') && (
            <VendorLinkRequests service={service} />
          )
        }
      />
    );
  return <MarketsWorkspace key={service.vendorId} service={service} />;
}
