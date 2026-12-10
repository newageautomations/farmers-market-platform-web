import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type {
  AssistantAction,
  AssistantChatMessage,
  AssistantEffort,
  AssistantProviderRates,
} from '@market/api';
import { formatMoney } from '@market/config';
import {
  Alert,
  Badge,
  EmptyState,
  ErrorState,
  Field,
  LoadingSkeleton,
  SelectField,
  Spinner,
  Textarea,
} from '@market/ui';
import { FarmstandButton, FarmstandLink } from '@market/ui/farmstand';
import {
  BuyCreditsDialog,
  CheckoutReturn,
  purchaseStatus,
} from '../email/EmailCreditPurchases';
import { RouteLink, useRead } from '../vendor/common';
import { ActionPreview, type Confirmation, type EmailPreviewLoader } from './ActionPreview';
import { InvoiceResults, invoiceResults } from './InvoiceResults';
import { ResultTable, resultTable } from './ResultTable';
import { guidanceSources } from './links';
import { effortLabels } from './preferences';
import {
  maxChars,
  type AssistantChatState,
  type SendOptions,
} from './useAssistantChat';
import { when } from './when';

const credits = new Intl.NumberFormat(undefined, { maximumFractionDigits: 9 });
const amount = (millicredits: number, exact?: number) =>
  credits.format(exact ?? millicredits / 1000);
const dollars = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
});
function rateLine(rates: AssistantProviderRates) {
  return [
    ['Input', rates.input],
    ['Output', rates.output],
    ['Cache reads', rates.cacheRead],
    ['5-minute cache writes', rates.cacheWrite5m],
    ['1-hour cache writes', rates.cacheWrite1h],
  ]
    .map(([label, rate]) => `${label} ${dollars.format(Number(rate) / 1000)}`)
    .join(' · ');
}
const creditDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const billingRoutes = ['/vendor/billing', '/market/billing'];
const creditActivity = {
  SETTLED: 'Used',
  RESERVED: 'Reserved',
  RELEASED: 'Released',
  PENDING: 'Pending review',
};
import './assistant.css';

/**
 * The conversation list and the conversation itself, used by the assistant page and the floating
 * panel. Model and tool text is rendered as plain text (never markdown, HTML or links); links come
 * only from fixed route tables and server tool projections.
 *
 * New compositions: no existing chat or transcript component exists in @market/ui or the admin
 * app. These reuse FarmstandButton, Field + Textarea (TXT-01), Alert, Badge, EmptyState,
 * ErrorState, LoadingSkeleton and Spinner; only the transcript layout is new (assistant.css).
 */
export type PageAllowed = (path: string) => boolean;

export function ConversationList({
  chat,
  onPick,
}: {
  chat: AssistantChatState;
  onPick?: () => void;
}) {
  const { conversations, listError, activeId, sending, nextCursor } = chat;
  const pick = (id: string | null) => {
    chat.select(id);
    onPick?.();
  };
  return (
    <>
      <div className="assistant-history-head">
        <h2>Conversations</h2>
        <FarmstandButton
          variant="secondary"
          size="compact"
          disabled={sending}
          onClick={() => pick(null)}
        >
          New conversation
        </FarmstandButton>
      </div>
      {conversations === null ? (
        <LoadingSkeleton
          variant="detail"
          rows={4}
          label="Loading conversations"
        />
      ) : (
        <>
          {listError !== null && <ErrorState error={listError} />}
          {conversations.length === 0 && listError === null ? (
            <p className="assistant-muted">No conversations yet.</p>
          ) : (
            <ul className="assistant-history-list">
              {conversations.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="assistant-history-item"
                    aria-current={item.id === activeId ? 'true' : undefined}
                    disabled={sending}
                    onClick={() => pick(item.id)}
                  >
                    <span className="assistant-history-title">
                      {item.title || 'Untitled conversation'}
                    </span>
                    <span className="assistant-muted">
                      {when(item.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {nextCursor && (
            <FarmstandButton
              variant="tertiary"
              size="compact"
              onClick={() => void chat.loadList(nextCursor)}
            >
              Load older conversations
            </FarmstandButton>
          )}
        </>
      )}
    </>
  );
}

export function ConversationView({
  chat,
  allowed,
  empty,
  rows = 3,
  visible = true,
  sendOptions,
  onSent,
}: {
  chat: AssistantChatState;
  /** Extra data for the next message only, such as a private layout reference image. */
  sendOptions?: SendOptions;
  /** Called after a composer send; `accepted` is false when the turn was blocked. */
  onSent?: (accepted: boolean) => void;
  /** Which guidance links this person may open. Pages are authorized again when opened. */
  allowed: PageAllowed;
  empty: ReactNode;
  rows?: number;
  visible?: boolean;
}) {
  const { conversation, draft, sending, notice, sendError, deciding, balance } =
    chat;
  const billing = billingRoutes.find(allowed);
  const [creditDetails, setCreditDetails] = useState(false);
  const [buy, setBuy] = useState<true | string | null>(null);
  const [purchaseRevision, setPurchaseRevision] = useState(0);
  const returnParams = new URLSearchParams(window.location.search);
  const returnReference = returnParams.get('purchase');
  const returnState = returnParams.get('checkout');
  const checkReturn =
    returnReference && (returnState === 'return' || returnState === 'cancel');
  const offers = useRead(
    'assistant-credit-offers',
    chat.purchaseApi.creditOffers,
    Boolean(billing && balance?.config && (creditDetails || chat.needsCredits)),
  );
  const readPurchases = useCallback(
    () => chat.purchaseApi.creditPurchases(0, 5),
    [chat.purchaseApi],
  );
  const purchases = useRead(
    `assistant-credit-purchases:${purchaseRevision}`,
    readPurchases,
    Boolean(billing && balance?.config && creditDetails),
  );
  const { loadBalance } = chat;
  const refreshPurchase = useCallback(() => {
    void loadBalance();
    setPurchaseRevision((revision) => revision + 1);
  }, [loadBalance]);
  const canBuy = offers.data?.canPurchase && offers.data.packages.length > 0;
  const transcriptRef = useRef<HTMLOListElement>(null);
  const composerId = useId();
  const effortHelp = useId();
  const { catalog, model, effort, selected, settingsLocked } = chat;
  const availableModels =
    catalog?.models.filter((entry) => entry.enabled) ?? [];
  const messages = conversation?.messages ?? [];
  useEffect(() => {
    const list = transcriptRef.current;
    if (list && visible) list.scrollTop = list.scrollHeight;
  }, [messages.length, sending, visible]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void chat.send(sendOptions).then((accepted) => onSent?.(!!accepted));
  };
  const onComposerKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void chat.send(sendOptions).then((accepted) => onSent?.(!!accepted));
    }
  };

  return (
    <>
      {checkReturn && visible && billing && (
        <CheckoutReturn
          key={returnReference}
          api={chat.purchaseApi}
          reference={returnReference}
          cancelled={returnState === 'cancel'}
          onChange={refreshPurchase}
        />
      )}
      {buy && (
        <BuyCreditsDialog
          ai
          api={chat.purchaseApi}
          reference={typeof buy === 'string' ? buy : undefined}
          onClose={() => setBuy(null)}
          onPurchase={refreshPurchase}
        />
      )}
      {balance?.config ? (
        <details
          className="assistant-records"
          onToggle={(event) => setCreditDetails(event.currentTarget.open)}
        >
          <summary>
            {amount(balance.available, balance.availableCredits)} test AI
            credits available
          </summary>
          <ul>
            <li>
              Included credits available{' '}
              {amount(
                balance.available - balance.purchased,
                balance.includedCredits,
              )}{' '}
              of {amount(balance.allowance)}
            </li>
            <li>
              Purchased credits available{' '}
              {amount(balance.purchased, balance.purchasedCredits)}
            </li>
            {balance.reserved > 0 && (
              <li>
                Currently reserved{' '}
                {amount(balance.reserved, balance.reservedCredits)}
              </li>
            )}
            {balance.periodStart && balance.periodEnd && (
              <li>
                Current period began{' '}
                {creditDate.format(new Date(balance.periodStart))}. Renews{' '}
                {creditDate.format(new Date(balance.periodEnd))}.
              </li>
            )}
          </ul>
          {creditDetails && canBuy && (
            <FarmstandButton variant="secondary" onClick={() => setBuy(true)}>
              Buy AI credits
            </FarmstandButton>
          )}
          {offers.data?.canManage && offers.data.packages.length > 0 && (
            <ul aria-label="TEST AI credit packs">
              {offers.data.packages.map((pack) => (
                <li key={pack.id}>
                  {pack.name} · {pack.quantity}{' '}
                  {pack.quantity === 1 ? 'credit' : 'credits'} ·{' '}
                  {formatMoney(pack.amount, pack.currency)}
                </li>
              ))}
            </ul>
          )}
          {purchases.data?.items.length ? (
            <ul aria-label="Recent AI credit purchases">
              {purchases.data.items.map((purchase) => (
                <li key={purchase.reference}>
                  {when(purchase.createdAt)} · {purchase.packageName} ·{' '}
                  {purchaseStatus(purchase)}
                  {purchase.receiptUrl && (
                    <>
                      {' '}
                      <FarmstandLink
                        href={purchase.receiptUrl}
                        appearance="text"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View receipt
                      </FarmstandLink>
                    </>
                  )}
                  {offers.data?.canPurchase &&
                    purchase.paymentStatus === 'PENDING' &&
                    purchase.reconciliation === 'CLEAR' && (
                      <>
                        {' '}
                        <FarmstandButton
                          variant="tertiary"
                          onClick={() => setBuy(purchase.reference)}
                        >
                          Resume checkout
                        </FarmstandButton>
                      </>
                    )}
                </li>
              ))}
            </ul>
          ) : null}
          {(offers.error || purchases.error) && (
            <Alert severity="warning">
              AI credit purchase information is temporarily unavailable.
            </Alert>
          )}
          {balance.recent.length > 0 && (
            <ul aria-label="Recent AI credit activity">
              {balance.recent.map((entry, index) => (
                <li key={index}>
                  {when(entry.createdAt)} · {creditActivity[entry.status]}{' '}
                  {amount(
                    entry.status === 'SETTLED' ? entry.charged : entry.reserved,
                    entry.status === 'SETTLED'
                      ? entry.chargedCredits
                      : entry.reservedCredits,
                  )}{' '}
                  credits
                  {entry.effort &&
                    ` · ${catalog?.models.find((item) => item.apiModel === entry.model)?.label ?? entry.model} · ${effortLabels[entry.effort]}`}
                </li>
              ))}
            </ul>
          )}
          {billing && (
            <RouteLink to={billing} variant="text">
              Manage subscription
            </RouteLink>
          )}
        </details>
      ) : (
        (balance || chat.balanceError) && (
          <p className="assistant-muted">
            AI credit balance unavailable.
            {billing && (
              <>
                {' '}
                <RouteLink to={billing} variant="text">
                  Manage subscription
                </RouteLink>
              </>
            )}
          </p>
        )
      )}
      {chat.conversationError !== null && (
        <Alert severity="warning">
          That conversation is not available in this workspace. Start a new one.
        </Alert>
      )}
      {chat.loadingConversation && !conversation ? (
        <LoadingSkeleton
          variant="detail"
          rows={5}
          label="Loading conversation"
        />
      ) : messages.length === 0 ? (
        <EmptyState title="Start a conversation" level={3}>
          {empty}
        </EmptyState>
      ) : (
        <ol
          className="assistant-transcript"
          ref={transcriptRef}
          aria-live="polite"
        >
          {conversation?.hasEarlier && (
            <li className="assistant-muted assistant-earlier">
              Earlier messages are not shown.
            </li>
          )}
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              allowed={allowed}
              deciding={deciding}
              confirmations={chat.confirmations}
              onDecide={chat.decide}
              onCheck={chat.check}
              loadEmailPreview={chat.actionEmailPreview}
            />
          ))}
          {sending && (
            <li className="assistant-message assistant-message-notice">
              <Spinner label="The assistant is working" />
            </li>
          )}
        </ol>
      )}
      {notice && <Alert severity="warning">{notice}</Alert>}
      {balance?.config && chat.needsCredits && canBuy && !creditDetails && (
        <FarmstandButton variant="secondary" onClick={() => setBuy(true)}>
          Buy AI credits
        </FarmstandButton>
      )}
      {sendError !== null && <ErrorState error={sendError} />}
      <form className="assistant-composer" onSubmit={submit}>
        {availableModels.length > 0 && (
          <>
            <div className="assistant-model-controls">
              <SelectField
                label="Model"
                value={model?.id ?? ''}
                disabled={settingsLocked}
                onChange={(event) => chat.chooseModel(event.target.value)}
              >
                {!model && (
                  <option value="" disabled>
                    Choose a model
                  </option>
                )}
                {availableModels.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Reasoning effort"
                value={selected?.effort ?? ''}
                disabled={settingsLocked || !model}
                aria-describedby={effortHelp}
                onChange={(event) =>
                  chat.chooseEffort(event.target.value as AssistantEffort)
                }
              >
                {!selected && (
                  <option value="" disabled>
                    Choose effort
                  </option>
                )}
                {model?.efforts.map((value) => (
                  <option key={value} value={value}>
                    {effortLabels[value]}
                  </option>
                ))}
              </SelectField>
            </div>
            <p
              className="assistant-muted assistant-effort-help"
              id={effortHelp}
            >
              {model && `${model.description}. `}
              Higher effort may use more credits. Charges depend on usage.
            </p>
            {model?.pricing && (
              <details className="assistant-records">
                <summary>
                  {catalog?.synthetic ? 'Test pricing' : 'Usage pricing'} · rate{' '}
                  {model.rateId}
                </summary>
                <p>
                  Farmerlane charges {model.multiplier}× the applicable
                  Anthropic API cost.
                  {catalog?.synthetic && ' Local test usage is simulated.'}
                </p>
                <p>Anthropic rates in USD per million tokens</p>
                <p>{rateLine(model.pricing.standard)}</p>
                {model.pricing.longContext && (
                  <p>
                    Above {credits.format(model.pricing.longContext.above)}{' '}
                    prompt tokens · {rateLine(model.pricing.longContext.rates)}
                  </p>
                )}
                <p>Verified {model.pricing.verifiedOn}</p>
              </details>
            )}
          </>
        )}
        {(chat.catalogError || (catalog && availableModels.length === 0)) && (
          <Alert severity="warning">
            Model settings are unavailable.
            <FarmstandButton
              variant="tertiary"
              size="compact"
              onClick={() => void chat.loadModels()}
            >
              Retry
            </FarmstandButton>
          </Alert>
        )}
        <Field id={composerId} label="Message">
          <Textarea
            id={composerId}
            name="message"
            rows={rows}
            maxLength={maxChars}
            value={draft}
            disabled={sending}
            onChange={(event) => chat.setDraft(event.target.value)}
            onKeyDown={onComposerKey}
            placeholder="Ask the assistant…"
          />
        </Field>
        <div className="assistant-composer-actions">
          <span className="assistant-muted">
            {draft.length}/{maxChars}
          </span>
          {sending && (
            <FarmstandButton
              variant="secondary"
              onClick={() => void chat.cancel()}
            >
              Stop
            </FarmstandButton>
          )}
          <FarmstandButton
            type="submit"
            variant="primary"
            loading={sending}
            disabled={!draft.trim() || !effort || !selected || settingsLocked}
          >
            Send
          </FarmstandButton>
        </div>
      </form>
    </>
  );
}

const toolLabels: Record<string, string> = {
  'market.invoices.list': 'Invoices',
  'vendor.product.createDraft': 'Product draft',
  'vendor.catalog.read': 'Catalog',
  'vendor.inventory.read': 'Inventory',
  'vendor.product.update': 'Product change',
  'vendor.variants.save': 'Variants',
  'vendor.inventory.adjust': 'Stock change',
  'vendor.settings.read': 'Settings',
  'vendor.settings.tax.save': 'Tax rates',
  'vendor.settings.preorderFees.save': 'Pre-order fees',
  'vendor.settings.notifications.save': 'Notification preferences',
  'vendor.profileImage.set': 'Profile image',
  'vendor.storefront.enable': 'Storefront',
  'vendor.privateMarkets.read': 'Private markets',
  'vendor.privateMarket.create': 'New private market',
  'vendor.privateMarket.schedule.save': 'Market schedule',
  'vendor.privateMarket.dates.generate': 'Market dates',
  'vendor.privateMarket.date.save': 'Market date',
  'vendor.privateMarket.date.cancel': 'Cancel market date',
  'vendor.applications.read': 'Applications',
  'vendor.application.submit': 'Submit application',
  'vendor.application.withdraw': 'Withdraw application',
  'vendor.memberships.read': 'Memberships',
  'vendor.membership.request': 'Membership request',
  'vendor.orders.read': 'Orders',
  'vendor.customers.read': 'Customers',
  'vendor.order.fulfil': 'Fulfil order',
  'vendor.order.cancelQuantity': 'Cancel order units',
  'account.workspaces.read': 'Workspaces',
  'account.inbox.read': 'Inbox',
  'account.emailCredits.read': 'Email credits',
};
const routine = ['SUCCEEDED', 'APPROVAL_REQUIRED', 'ALREADY_COMPLETED'];

/** Plain text only. Values are stringified, never interpreted as markup or links. */
/**
 * Records for the existing facts list: an array of objects as before, or (P07) one
 * plain-object tool result without its `table` and `headline`, so reads without a
 * table still show their facts. An empty `table` is reported as no records.
 */
export function toolRecords(data: unknown): {
  records: Record<string, unknown>[];
  empty: boolean;
} {
  if (Array.isArray(data))
    return {
      records: data.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === 'object',
      ),
      empty: false,
    };
  if (!data || typeof data !== 'object') return { records: [], empty: false };
  const facts = Object.fromEntries(
    Object.entries(data).filter(
      ([key]) => key !== 'table' && key !== 'headline',
    ),
  );
  const table = (data as Record<string, unknown>).table;
  const rows = (table as { rows?: unknown } | undefined)?.rows;
  return {
    records: Object.keys(facts).length ? [facts] : [],
    empty: Array.isArray(rows) && rows.length === 0,
  };
}

function plain(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function Sources({ data, allowed }: { data: unknown; allowed: PageAllowed }) {
  const { sources, links } = guidanceSources(data);
  if (!sources.length) return null;
  const open = links.filter((link) => allowed(link.path));
  return (
    <div className="assistant-sources">
      <p className="assistant-muted">
        Related Farmerlane guidance:{' '}
        {sources
          .map(
            (source) =>
              `${source.title} (version ${source.version}, reviewed ${source.reviewed})`,
          )
          .join('; ')}
      </p>
      {open.length > 0 && (
        <div className="assistant-source-links">
          {open.map((link) => (
            <RouteLink key={link.path} variant="text" to={link.path}>
              {link.label}
            </RouteLink>
          ))}
        </div>
      )}
    </div>
  );
}

function Message({
  message,
  allowed,
  deciding,
  confirmations,
  onDecide,
  onCheck,
  loadEmailPreview,
}: {
  message: AssistantChatMessage;
  allowed: PageAllowed;
  deciding: string | null;
  confirmations: Record<string, Confirmation>;
  onDecide: (
    action: AssistantAction,
    approve: boolean,
    confirmation?: string,
  ) => void;
  onCheck: (action: AssistantAction) => void;
  loadEmailPreview?: EmailPreviewLoader;
}) {
  if (message.role === 'tool') {
    const invoices =
      message.toolName === 'market.invoices.list' &&
      message.toolOutcome === 'SUCCEEDED'
        ? invoiceResults(message.data)
        : null;
    const generic =
      !invoices && message.toolOutcome === 'SUCCEEDED'
        ? resultTable(message.data)
        : null;
    const { records, empty } = toolRecords(
      message.toolOutcome === 'SUCCEEDED' && !invoices && !generic
        ? message.data
        : Array.isArray(message.data)
          ? message.data
          : null,
    );
    return (
      <li className="assistant-message assistant-message-tool">
        <div className="assistant-tool-line">
          <Badge
            tone={
              message.toolOutcome && !routine.includes(message.toolOutcome)
                ? 'warning'
                : 'neutral'
            }
          >
            {toolLabels[message.toolName ?? ''] ?? message.toolName ?? 'Tool'}
          </Badge>
          <span>{message.text}</span>
        </div>
        {records.length > 0 && (
          <details className="assistant-records">
            <summary>Show {records.length} record(s)</summary>
            {records.map((record, index) => (
              <dl className="assistant-facts" key={index}>
                {Object.entries(record).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{plain(value)}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </details>
        )}
        {empty && <p className="assistant-muted">No records.</p>}
        {invoices && <InvoiceResults results={invoices} />}
        {generic && (
          <ResultTable
            table={generic}
            label={toolLabels[message.toolName ?? ''] ?? 'Results'}
          />
        )}
        {message.action && message.action.preview && (
          <ActionPreview
            action={message.action}
            deciding={deciding}
            confirmation={confirmations[message.action.id]}
            onDecide={onDecide}
            onCheck={onCheck}
            loadEmailPreview={loadEmailPreview}
          />
        )}
      </li>
    );
  }
  return (
    <li className={`assistant-message assistant-message-${message.role}`}>
      <span className="sr-only">
        {message.role === 'user'
          ? 'You said'
          : message.role === 'assistant'
            ? 'Assistant said'
            : 'Notice'}
        :{' '}
      </span>
      <p className="assistant-text">{message.text}</p>
      {message.role === 'assistant' && (
        <Sources data={message.data} allowed={allowed} />
      )}
    </li>
  );
}
