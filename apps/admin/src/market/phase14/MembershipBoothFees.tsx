import { useCallback, useState } from 'react';
import type {
  MarketOperationsApi,
  MarketOperationsData,
  OperationsCommand,
} from '@market/api';
import { Panel } from '../../vendor/application-detail';
import { ReadState, useRead } from '../../vendor/common';
import { useRefreshBoothFeesOnFocus } from '../../vendor/membership-agreements';
import { BoothFeesPanel, financialTermsPreviewer } from './BoothFees';
import { Badge } from '@market/ui';
import { ManagerAdditionalCharges } from './AdditionalCharges';

export const membershipPaymentSetupLabels = {
  AWAITING_ACCEPTANCE: 'Awaiting vendor acceptance',
  AWAITING_AUTHORIZATION: 'Terms accepted · awaiting payment authorization',
  AGREEMENT_REQUIRED: 'Financial agreement required',
  AUTHORIZED: 'Payment method authorized',
  NEEDS_ATTENTION: 'Payment setup requires attention',
  WITHDRAWN: 'Authorization withdrawn',
  CARD_REQUIRED: 'Payment method required',
} satisfies Record<
  NonNullable<MarketOperationsData['membershipPaymentStatus']>,
  string
>;

/**
 * Saved-card payment setup status for one membership. The membership overview
 * shows it as the "Automatic payment" line of the Vendor card.
 */
export function useMembershipPaymentStatus(
  api: MarketOperationsApi | undefined,
  membership: { id: string; marketId: string },
  enabled: boolean,
) {
  const { id, marketId } = membership;
  const load = useCallback(
    () =>
      api!.read('APPLICATIONS', undefined, {
        mode: 'MEMBERSHIP_PAYMENT_STATUS',
        membershipId: Number(id),
      }),
    [api, id],
  );
  const status = useRead(
    `market-membership-payment-status:${marketId}:${id}`,
    load,
    enabled && !!api,
  );
  useRefreshBoothFeesOnFocus(status.refresh, enabled && !!api);
  return status;
}

export function MembershipPaymentStatusBadge({
  status,
}: {
  status: NonNullable<MarketOperationsData['membershipPaymentStatus']>;
}) {
  return (
    <Badge tone={status === 'AUTHORIZED' ? 'success' : 'neutral'}>
      {membershipPaymentSetupLabels[status]}
    </Badge>
  );
}

/**
 * Vendor membership Booth fees: financial terms and agreement history. The
 * payment setup status is in the overview's Vendor card. Phase G.4: invoices and per-date
 * saved-card collection live in the membership Invoices tab
 * (`MembershipInvoices`).
 */
export function MembershipBoothFees({
  api,
  membership,
  directory,
  canManage,
  canReadInvoices,
  canCollectCards,
  onChanged,
}: {
  api: MarketOperationsApi;
  membership: { id: string; marketId: string; vendorId: string };
  directory: MarketOperationsData;
  canManage: boolean;
  canReadInvoices: boolean;
  canCollectCards?: boolean;
  /** Called after a booth fee command, e.g. to re-read the payment setup status. */
  onChanged?: () => void;
}) {
  const { id, marketId, vendorId } = membership;
  const loadSeries = useCallback(
    () =>
      api.read('APPLICATIONS', undefined, {
        mode: 'MEMBERSHIP_FINANCIAL',
        membershipId: Number(id),
      }),
    [api, id],
  );
  const series = useRead(
    `market-membership-series:${marketId}:${id}`,
    loadSeries,
    directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS',
    { retainPreviousData: true },
  );
  useRefreshBoothFeesOnFocus(
    series.refresh,
    directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS',
  );
  const [busy, setBusy] = useState(false);
  async function run(command: OperationsCommand) {
    setBusy(true);
    try {
      const result = await api.command(command);
      if (directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS') {
        onChanged?.();
        series.refresh();
      }
      return result;
    } finally {
      setBusy(false);
    }
  }
  const member = series.data?.membershipFinancial;
  const belongsToMembership =
    !!member &&
    String(series.data?.marketId) === marketId &&
    String(member.membershipId) === id &&
    String(member.vendorId) === vendorId;
  const seriesShown =
    belongsToMembership &&
    (member.verified || !!member.financial.versions.length);
  return (
    <div className="application-detail-main" id="booth-fees">
      {canReadInvoices &&
        directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS' && (
          <ManagerAdditionalCharges
            api={api}
            membershipId={Number(id)}
            canManage={!!canCollectCards}
            allowRequests={false}
            onChanged={() => series.refresh()}
          />
        )}
      <ReadState
        loading={!series.data && series.loading}
        error={series.error}
        retry={series.refresh}
        skeleton="detail"
        label="Loading booth fees"
      />
      {seriesShown && series.data && member && (
        <BoothFeesPanel
          title="Booth fees"
          membershipId={
            member.financial.proposalSubmissionId == null
              ? member.membershipId
              : undefined
          }
          submission={{
            id: member.financial.proposalSubmissionId ?? member.membershipId,
            status: 'ACCEPTED',
            applicantVendorId: member.vendorId,
            requestedOccurrenceIds: (series.data.occurrences ?? []).map(
              (o) => o.id,
            ),
            rentalRequests: member.rentals.map((r) => ({
              ...r,
              requiredAmenity: null,
            })),
            financial: member.financial,
            boothCategories: member.boothCategories,
          }}
          data={{
            timeZone: series.data.timeZone,
            occurrences: series.data.occurrences ?? [],
            approvals: [],
          }}
          busy={busy}
          canManage={canManage && member.verified}
          canReadInvoices={canReadInvoices}
          run={run}
          refresh={series.refresh}
          previewTerms={financialTermsPreviewer(api)}
        />
      )}
      {belongsToMembership && !seriesShown && (
        <Panel icon={{ farmstand: 'tag' }} title="Booth fees">
          <p className="application-detail-empty">
            This membership needs booth fee setup. Booth fees can be proposed
            once the vendor's membership is verified.
          </p>
        </Panel>
      )}
    </div>
  );
}
