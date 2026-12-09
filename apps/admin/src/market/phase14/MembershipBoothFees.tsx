import { useCallback, useState } from 'react';
import type {
  MarketOperationsApi,
  AutomaticCollectionPreview,
  AutomaticCollectionResult,
  MarketOperationsData,
  OperationsCommand,
} from '@market/api';
import { Panel } from '../../vendor/application-detail';
import { ReadState, useRead } from '../../vendor/common';
import { useRefreshBoothFeesOnFocus } from '../../vendor/membership-agreements';
import { BoothFeesPanel, financialTermsPreviewer } from './BoothFees';
import { Badge, Dialog } from '@market/ui';
import { FarmstandButton, FarmstandTable } from '@market/ui/farmstand';
import {
  AutomaticCollectionReview,
  collectionDate,
  collectionReason,
  CollectionResult,
  useAutomaticCollection,
} from './AutomaticCollection';
import { moneyLabel } from './common';
import { StatusBadge } from '../presentation';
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

export function MembershipBoothFees({
  api,
  membership,
  directory,
  canManage,
  canReadInvoices,
  canCollectCards,
}: {
  api: MarketOperationsApi;
  membership: { id: string; marketId: string; vendorId: string };
  directory: MarketOperationsData;
  canManage: boolean;
  canReadInvoices: boolean;
  canCollectCards?: boolean;
}) {
  const { id, marketId, vendorId } = membership;
  const loadStatus = useCallback(
    () =>
      api.read('APPLICATIONS', undefined, {
        mode: 'MEMBERSHIP_PAYMENT_STATUS',
        membershipId: Number(id),
      }),
    [api, id],
  );
  const status = useRead(
    `market-membership-payment-status:${marketId}:${id}`,
    loadStatus,
    directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS',
  );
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
  useRefreshBoothFeesOnFocus(
    status.refresh,
    directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS',
  );
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState<AutomaticCollectionPreview>();
  const [collecting, setCollecting] = useState(false);
  const [collectionResult, setCollectionResult] =
    useState<AutomaticCollectionResult>();
  const collection = useAutomaticCollection(
    canCollectCards &&
      canReadInvoices &&
      directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS'
      ? api
      : undefined,
    { membershipId: Number(id) },
  );
  const collectionRows = (collection.data ?? []).map((row) => ({
    row,
    date: collectionDate(row),
  }));
  const dateCounts = new Map<string, number>();
  for (const { date } of collectionRows)
    dateCounts.set(date, (dateCounts.get(date) ?? 0) + 1);
  useRefreshBoothFeesOnFocus(
    collection.refresh,
    canCollectCards && canReadInvoices,
  );
  async function run(command: OperationsCommand) {
    setBusy(true);
    try {
      const result = await api.command(command);
      if (directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS') {
        status.refresh();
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
            onChanged={() => {
              series.refresh();
              collection.refresh();
            }}
          />
        )}
      {directory.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS' && (
        <>
          <ReadState
            loading={status.loading}
            error={status.error}
            retry={status.refresh}
          />
          {status.data?.membershipPaymentStatus && (
            <Panel icon={{ farmstand: 'tag' }} title="Automatic payment setup">
              <div className="vendor-panel-body">
                <Badge
                  tone={
                    status.data.membershipPaymentStatus === 'AUTHORIZED'
                      ? 'success'
                      : 'neutral'
                  }
                >
                  {
                    membershipPaymentSetupLabels[
                      status.data.membershipPaymentStatus
                    ]
                  }
                </Badge>
                {collectionResult && (
                  <CollectionResult result={collectionResult} />
                )}
                <ReadState
                  loading={collection.loading}
                  error={collection.error}
                  retry={collection.refresh}
                  label="Loading collection eligibility"
                />
                {collection.data &&
                  (collectionRows.length ? (
                    <FarmstandTable
                      label="Automatic payment eligibility by market date"
                      headings={[
                        'Market date',
                        'Market fees due',
                        'Invoice',
                        'Collection',
                      ]}
                    >
                      {collectionRows.map(({ row, date }) => (
                        <tr key={row.obligationKey ?? row.occurrenceId}>
                          <td>
                            {date}
                            {row.expenseLabel && ` · ${row.expenseLabel}`}
                            {(dateCounts.get(date) ?? 0) > 1 &&
                              ` · Occurrence #${row.occurrenceId}`}
                          </td>
                          <td>
                            {row.quote
                              ? moneyLabel(row.quote.base, row.quote.currency)
                              : 'Unavailable'}
                          </td>
                          <td>
                            {row.invoiceId
                              ? `#${row.invoiceId}`
                              : row.previewKey
                                ? 'Issued on confirmation'
                                : 'Unavailable'}
                            {row.invoiceStatus && (
                              <StatusBadge>{row.invoiceStatus}</StatusBadge>
                            )}
                          </td>
                          <td>
                            {row.previewKey ? (
                              <FarmstandButton
                                size="compact"
                                variant="secondary"
                                onClick={() => setReviewing(row)}
                              >
                                Review collection
                              </FarmstandButton>
                            ) : row.state ? (
                              <CollectionResult
                                result={{
                                  state: row.state,
                                  invoiceId: row.invoiceId!,
                                  reason: row.reason,
                                }}
                              />
                            ) : (
                              collectionReason(row.reason)
                            )}
                          </td>
                        </tr>
                      ))}
                    </FarmstandTable>
                  ) : (
                    <p>No confirmed market dates to review.</p>
                  ))}
              </div>
            </Panel>
          )}
        </>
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
      {reviewing && (
        <Dialog
          open
          title="Review collection"
          className="booth-invoice-dialog"
          busy={collecting}
          onClose={() => setReviewing(undefined)}
        >
          <div className="booth-invoice-body">
            <AutomaticCollectionReview
              api={api}
              target={{ membershipId: Number(id) }}
              preview={reviewing}
              onBusy={setCollecting}
              onBack={() => {
                setReviewing(undefined);
                collection.refresh();
              }}
              onResult={(result) => {
                setCollectionResult(result);
                setReviewing(undefined);
                collection.refresh();
                series.refresh();
              }}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}
