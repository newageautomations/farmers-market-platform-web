import { useCallback, useEffect, useRef, useState } from 'react';
import {
  safeError,
  type AppError,
  type AssistantStagingBusiness,
} from '@market/api';
import { Alert, Badge, EmptyState, ErrorState, Field } from '@market/ui';
import {
  FarmstandButton,
  FarmstandSearch,
  FarmstandTable,
} from '@market/ui/farmstand';
import { cardClassName } from '@market/ui/presentation';
import { IdentityIcon } from '@market/ui/workspace';
import type { ManagementService } from './service';
import { ReadState, date, text, useRead } from '../vendor/common';

type AccessService = Pick<
  ManagementService,
  'assistantStagingAccess' | 'setAssistantStagingAccess'
>;

/**
 * Hosted staging only. A SuperAdmin switches the sandbox AI plan on or off per business.
 * Composed from the shared Platform table, search, badge and button components (see StripeConnections).
 */
export function AssistantStagingAccess({
  service,
}: {
  service: AccessService;
}) {
  const [search, setSearch] = useState('');
  const read = useCallback(
    () => service.assistantStagingAccess(search),
    [service, search],
  );
  const result = useRead('platform-assistant-access:' + search, read);
  const refresh = result.refresh;
  const currentService = useRef<AccessService | undefined>(service);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<AppError>();
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    currentService.current = service;
    return () => {
      if (currentService.current === service)
        currentService.current = undefined;
    };
  }, [service]);

  async function change(business: AssistantStagingBusiness, enabled: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setActionError(undefined);
    setFeedback('');
    try {
      await service.setAssistantStagingAccess(business, enabled);
      if (currentService.current !== service) return;
      setFeedback(
        enabled
          ? `AI assistant switched on for ${business.name}.`
          : `AI assistant switched off for ${business.name}.`,
      );
      refresh();
    } catch (error) {
      if (currentService.current === service) setActionError(safeError(error));
    } finally {
      pending.current = false;
      if (currentService.current === service) setBusy(false);
    }
  }

  const data = result.data;
  return (
    <>
      {actionError && <ErrorState error={actionError} />}
      {feedback && <Alert role="status">{feedback}</Alert>}
      {data &&
        (data.available ? (
          <Alert severity="info">
            <strong>Staging sandbox</strong>
            {` · Each business you switch on gets the AI assistant with ${data.monthlyCredits} test credits a month. No one is charged. Owners see the assistant the next time they open their dashboard.`}
          </Alert>
        ) : (
          <Alert severity="warning">
            The AI assistant is not set up in this environment.
          </Alert>
        ))}

      <form
        className={cardClassName({ className: 'filter-bar ui-control-row' })}
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(text(new FormData(event.currentTarget), 'search'));
        }}
      >
        <Field label="Business name" id="assistant-access-search">
          <FarmstandSearch
            id="assistant-access-search"
            name="search"
            maxLength={80}
          />
        </Field>
        <div className="ui-field-action">
          <FarmstandButton type="submit">Search</FarmstandButton>
        </div>
      </form>

      <ReadState {...result} retry={refresh} />
      {data?.available &&
        (data.businesses.length ? (
          <FarmstandTable
            label="AI assistant access"
            wide
            headings={['Business', 'Business type', 'AI assistant', 'Actions']}
          >
            {data.businesses.map((business) => (
              <tr key={business.kind + ':' + business.id}>
                <th scope="row">
                  <div className="markets-identity">
                    <IdentityIcon
                      icon={business.kind === 'VENDOR' ? 'user-round' : 'store'}
                    />
                    <span>{business.name}</span>
                  </div>
                </th>
                <td>{business.kind === 'VENDOR' ? 'Vendor' : 'Market'}</td>
                <td>
                  <Badge
                    tone={
                      business.enabled
                        ? 'success'
                        : business.blocked
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {business.enabled
                      ? 'On'
                      : business.blocked
                        ? 'Has another plan'
                        : 'Off'}
                  </Badge>
                  {business.enabled && business.periodEnd && (
                    <> until {date(business.periodEnd)}</>
                  )}
                </td>
                <td>
                  {business.blocked ? (
                    <span aria-label="No actions available">-</span>
                  ) : (
                    <FarmstandButton
                      variant="secondary"
                      size="compact"
                      disabled={busy}
                      onClick={() => void change(business, !business.enabled)}
                    >
                      {business.enabled ? 'Switch off' : 'Switch on'}
                      <span className="sr-only"> for {business.name}</span>
                    </FarmstandButton>
                  )}
                </td>
              </tr>
            ))}
          </FarmstandTable>
        ) : (
          <EmptyState title="No matching businesses" />
        ))}
    </>
  );
}
