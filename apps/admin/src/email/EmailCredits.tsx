import type {
  BusinessEmailCredits,
  createBusinessEmailCreditsApi,
} from '@market/api';
import type { ReactNode } from 'react';
import { Alert } from '@market/ui';
import { SettingsPanel } from '@market/ui/workspace';
import { ReadState, useRead } from '../vendor/common';

export type EmailCreditClient = ReturnType<
  typeof createBusinessEmailCreditsApi
>;

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const percent = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
});

function CreditWarnings({ balance }: { balance: BusinessEmailCredits }) {
  return (
    <>
      {balance.simulated && (
        <Alert>
          Development simulation. These balances apply to Mailpit captures for
          this QA business.
        </Alert>
      )}
      {!balance.configured && (
        <Alert severity="warning">
          There is no active email allowance for this business.
        </Alert>
      )}
      {balance.configured && !balance.enabled && (
        <Alert>
          Business email credit enforcement is off in this environment.
        </Alert>
      )}
      {balance.enabled &&
      (balance.availableState === 'EXHAUSTED' ||
        balance.availableState === 'LOW') ? (
        <Alert severity="warning">
          {balance.availableState === 'EXHAUSTED'
            ? 'Email credits are exhausted. Bulk emails and optional reminders need available credits.'
            : 'Email credits are running low.'}
        </Alert>
      ) : null}
    </>
  );
}

function CreditMeter({
  label,
  used,
  allowance,
  details,
}: {
  label: string;
  used: number;
  allowance: number;
  details: ReactNode;
}) {
  const share = allowance > 0 ? Math.min(used / allowance, 1) : 0;
  return (
    <div className="email-credit-meter">
      <div>
        <strong>
          {used.toLocaleString()} of {allowance.toLocaleString()} credits used
        </strong>
        <span>{percent.format(share)}</span>
      </div>
      <progress max={100} value={Math.round(share * 100)} aria-label={label} />
      <p>{details}</p>
    </div>
  );
}

export function EmailCreditUsage({
  api,
  revision = 0,
  showDetails = false,
  actions,
}: {
  api: EmailCreditClient;
  revision?: number;
  showDetails?: boolean;
  actions?: ReactNode;
}) {
  const query = useRead(`email-credit-summary:${revision}`, api.balance);
  const balance = query.data;
  return (
    <SettingsPanel
      icon="credit-card"
      title="Email credit usage"
      description="Essential notifications, including order confirmations and payment updates, are included and do not use email credits."
      className="email-credit-usage"
      actions={actions}
    >
      <ReadState
        {...query}
        retry={query.refresh}
        skeleton="spinner"
        label="Loading email credits"
      />
      {balance && (
        <>
          <CreditMeter
            label="Monthly included email credits used"
            used={Math.min(balance.includedConsumed, balance.includedAllowance)}
            allowance={balance.includedAllowance}
            details={
              <>
                {balance.includedRemaining.toLocaleString()} included credits
                remaining
                {balance.includedReserved > 0 &&
                  ` · ${balance.includedReserved.toLocaleString()} reserved`}
                {balance.nextRenewal &&
                  ` · Renews ${date.format(new Date(balance.nextRenewal))}`}
              </>
            }
          />
          {(balance.purchasedAvailable + balance.purchasedReserved > 0 ||
            (showDetails && balance.purchasedAllowance > 0)) && (
            <div>
              <p>
                <strong>Additional purchased credits</strong>
              </p>
              <CreditMeter
                label="Additional email credits used"
                used={balance.purchasedConsumed}
                allowance={balance.purchasedAllowance}
                details={
                  <>
                    {(
                      balance.purchasedAvailable + balance.purchasedReserved
                    ).toLocaleString()}{' '}
                    remaining
                    {balance.purchasedReserved > 0 &&
                      ` · ${balance.purchasedReserved.toLocaleString()} of those reserved`}
                    {' · Never expires'}
                  </>
                }
              />
            </div>
          )}
          {showDetails && (
            <div>
              <p>
                <strong>{balance.totalRemaining.toLocaleString()}</strong> total
                remaining, including reservations
              </p>
              <p>
                <strong>{balance.totalAvailable.toLocaleString()}</strong> total
                available after reservations
              </p>
              <p>
                Monthly included credits are used first and renew each billing
                period. Any unused monthly credits expire at renewal.
              </p>
              <p>
                Additional purchased credits are used after the monthly
                allowance is exhausted and never expire.
              </p>
              {balance.previousIncludedReserved > 0 && (
                <p>
                  {balance.previousIncludedReserved.toLocaleString()} reserved
                  in earlier included periods
                </p>
              )}
            </div>
          )}
          <CreditWarnings balance={balance} />
        </>
      )}
    </SettingsPanel>
  );
}
