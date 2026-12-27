import { mayCommand } from '@market/admin-core';
import { AppError } from '@market/api';
import { disclosureClassName } from '@market/ui/presentation';
import { FarmstandTable } from '@market/ui/farmstand';
import type { OrderView, VendorService } from './service';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Button, Dialog, Field } from '@market/ui';
import { CommandForm, TextField, Unavailable, integer } from './common';
import { OrderStatus } from './OrderStatus';
import { QuantityStepper } from './QuantityStepper';
import { usePhoneRecords, usePhoneSheet } from '../market/mobile';
// The phone sheet shares the stock adjuster's identity, rows and actions.
import './stock-adjustment-dialog.css';

type Line = OrderView['portion']['lines'][number];
type Commands = { service: VendorService; id: string; refresh: () => void };
/** Presentation-only extras; the command, its validation and confirmation stay fixed. */
type FormExtras = Pick<
  ComponentProps<typeof CommandForm>,
  'hideTitle' | 'secondaryAction' | 'onPendingChange'
> & { children: ReactNode };

/** Fulfill part of a line. `children` supplies the `quantity` field. */
function FulfillForm({
  service,
  id,
  refresh,
  line,
  children,
  ...extras
}: Commands & FormExtras & { line: Line }) {
  const remaining = line.remainingQuantity;
  return (
    <CommandForm
      embedded
      submitClassName="farmstand-button"
      title="Fulfill quantity"
      validate={(d) => {
        if (integer(d.get('quantity')) > remaining)
          throw new AppError('validation');
      }}
      run={(d, operationKey) =>
        service.fulfill({
          operationKey,
          orderId: id,
          orderLineId: line.operationalLineId,
          quantity: integer(d.get('quantity')),
          fulfillmentId: null,
        })
      }
      onDone={refresh}
      submitLabel="Fulfill"
      {...extras}
    >
      {children}
    </CommandForm>
  );
}

/** Cancel unfulfilled units of a line. `children` supplies the `quantity` field. */
function CancelForm({
  service,
  id,
  refresh,
  line,
  children,
  ...extras
}: Commands & FormExtras & { line: Line }) {
  const remaining = line.remainingQuantity;
  return (
    <CommandForm
      embedded
      submitClassName="farmstand-button"
      title="Cancel unfulfilled quantity"
      submitVariant="destructive-outline"
      confirm="Cancel this unfulfilled operational quantity? The backend restores eligible allocations. Financial attribution and payments do not change."
      validate={(d) => {
        if (integer(d.get('quantity')) > remaining)
          throw new AppError('validation');
      }}
      run={(d, operationKey) =>
        service.cancelQuantity({
          operationKey,
          orderId: id,
          orderLineId: line.operationalLineId,
          quantity: integer(d.get('quantity')),
          fulfillmentId: null,
        })
      }
      onDone={refresh}
      submitLabel="Review cancellation"
      {...extras}
    >
      {children}
    </CommandForm>
  );
}

function MixedLineNotice() {
  return (
    <Unavailable>
      Unfulfilled cancellation on a mixed fulfilled line is not supported by the
      backend. Fulfillment cancellation is a separate command.
    </Unavailable>
  );
}

/** The `quantity` field as the stock adjuster's large minus / total / plus control. */
function QuantityField({
  label,
  max,
  initial,
}: {
  label: string;
  max: number;
  initial: number;
}) {
  const id = useId();
  const [value, setValue] = useState(String(initial));
  return (
    <Field id={id} label={label}>
      <QuantityStepper
        id={id}
        name="quantity"
        label={label}
        value={value}
        max={max}
        onChange={(event) => setValue(event.target.value)}
        onStep={(delta) =>
          setValue((current) =>
            String(
              Math.max(
                0,
                Math.min(
                  max,
                  (/^\d+$/.test(current) ? Number(current) : 0) + delta,
                ),
              ),
            ),
          )
        }
      />
    </Field>
  );
}

/**
 * Vendor phone: "Manage <item>" opens a bottom sheet modelled on the stock
 * adjuster instead of an inline disclosure. One decision at a time: choose
 * what to do, then set the quantity, with the action at the bottom. The
 * commands are the same `FulfillForm` and `CancelForm` the desktop uses.
 */
function ManageLineSheet({
  line,
  canFulfill,
  canCancel,
  commands,
}: {
  line: Line;
  canFulfill: boolean;
  canCancel: boolean;
  commands: Commands;
}) {
  // A line with fulfilled units cannot cancel its unfulfilled remainder.
  const cancellable = canCancel && line.fulfilledQuantity === 0;
  // With nothing to choose between, the sheet opens on the one action.
  const only =
    canFulfill && !canCancel
      ? 'fulfill'
      : cancellable && !canFulfill
        ? 'cancel'
        : null;
  const [stage, setStage] = useState<
    'closed' | 'choose' | 'fulfill' | 'cancel'
  >('closed');
  const [pending, setPending] = useState(false);
  const remaining = line.remainingQuantity;
  const back = only ? undefined : (
    <Button variant="secondary" onClick={() => setStage('choose')}>
      Back
    </Button>
  );
  return (
    <>
      <Button
        variant="secondary"
        className="order-manage-button"
        aria-haspopup="dialog"
        onClick={() => setStage(only ?? 'choose')}
      >
        Manage {line.variantName}
      </Button>
      {stage !== 'closed' && (
        <Dialog
          open
          title={
            stage === 'fulfill'
              ? 'Fulfill items'
              : stage === 'cancel'
                ? 'Cancel items'
                : 'Manage item'
          }
          size="standard"
          drawer
          dismissOnBackdrop={!pending}
          busy={pending}
          className="catalog-stock-dialog order-manage-sheet ui-record-sheet farmstand-controls"
          onClose={() => setStage('closed')}
        >
          <div key={stage} className="catalog-stock-stage">
            <div className="catalog-stock-identity">
              <p className="catalog-stock-product">{line.variantName}</p>
              {line.sku && <p className="catalog-stock-sku">{line.sku}</p>}
            </div>
            {stage === 'choose' ? (
              <>
                <dl className="catalog-stock-rows">
                  {[
                    ['Ordered', line.quantity],
                    ['Fulfilled', line.fulfilledQuantity],
                    ['Cancelled', line.cancelledQuantity],
                    ['Left to fulfill', remaining],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                {canCancel && !cancellable && (
                  <p className="catalog-stock-note">
                    Part of this item is already fulfilled, so the rest cannot
                    be cancelled here.
                  </p>
                )}
                <div className="order-manage-choices">
                  {canFulfill && (
                    <Button onClick={() => setStage('fulfill')}>
                      Fulfill items
                    </Button>
                  )}
                  {cancellable && (
                    <Button
                      variant="destructive-outline"
                      onClick={() => setStage('cancel')}
                    >
                      Cancel items
                    </Button>
                  )}
                </div>
              </>
            ) : stage === 'fulfill' ? (
              <FulfillForm
                line={line}
                {...commands}
                hideTitle
                secondaryAction={back}
                onPendingChange={setPending}
              >
                <QuantityField
                  label="Quantity to fulfill"
                  max={remaining}
                  initial={remaining}
                />
                <p className="catalog-stock-note">
                  {remaining} left to fulfill.
                </p>
              </FulfillForm>
            ) : (
              <CancelForm
                line={line}
                {...commands}
                hideTitle
                secondaryAction={back}
                onPendingChange={setPending}
              >
                <QuantityField
                  label="Quantity to cancel"
                  max={remaining}
                  initial={1}
                />
                <p className="catalog-stock-note">
                  {remaining} not fulfilled yet. Cancelling here does not refund
                  any money.
                </p>
              </CancelForm>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

export function OrderOperations({
  service,
  id,
  view,
  refresh,
}: {
  service: VendorService;
  id: string;
  view: OrderView;
  refresh: () => void;
}) {
  const records = usePhoneRecords();
  const phone = usePhoneSheet();
  const query = { data: view, refresh };
  const commands = { service, id, refresh };
  const canFulfill = mayCommand(service.context, 'FulfillOwnOrders');
  const canCancel = mayCommand(service.context, 'CancelOwnOrders');
  return (
    <div className="order-operations">
      {query.data.portion.kind !== 'IN_PERSON' && (
        <p>
          Operational cancellation does not move money. Refunds and payment
          administration are unavailable here.
        </p>
      )}
      {(canFulfill || canCancel) &&
        query.data.portion.kind !== 'IN_PERSON' &&
        [
          'PaymentSettled',
          'PartiallyShipped',
          'Shipped',
          'PartiallyDelivered',
          'Delivered',
        ].includes(query.data.portion.nativeState) &&
        query.data.portion.lines.map((line) =>
          line.remainingQuantity <= 0 ? null : phone ? (
            <ManageLineSheet
              key={line.operationalLineId}
              line={line}
              canFulfill={canFulfill}
              canCancel={canCancel}
              commands={commands}
            />
          ) : (
            <details
              key={line.operationalLineId}
              className={disclosureClassName()}
            >
              <summary>Manage {line.variantName}</summary>
              <div className="ui-disclosure-content">
                {canFulfill && (
                  <FulfillForm line={line} {...commands}>
                    <TextField name="quantity" label="Quantity to fulfill" />
                    <p>
                      Remaining operational quantity: {line.remainingQuantity}.
                    </p>
                  </FulfillForm>
                )}
                {canCancel &&
                  (line.fulfilledQuantity === 0 ? (
                    <CancelForm line={line} {...commands}>
                      <TextField name="quantity" label="Quantity to cancel" />
                    </CancelForm>
                  ) : (
                    <MixedLineNotice />
                  ))}
              </div>
            </details>
          ),
        )}
      <FarmstandTable
        label="Existing fulfillments"
        recordDetails={records({ status: 1, action: 3 })}
        headings={['Fulfillment', 'State', 'Lines', 'Actions']}
      >
        {query.data.portion.fulfillments.map((f) => (
          <tr key={f.id}>
            <th scope="row">Fulfillment {f.id}</th>
            <td>
              <OrderStatus domain="fulfillment" value={f.state} />
            </td>
            <td>{f.lines.map((l) => `${l.quantity} units`).join(', ')}</td>
            <td>
              {(canFulfill || canCancel) &&
                f.state !== 'Cancelled' &&
                f.lines.length === 1 && (
                  <CommandForm
                    embedded
                    submitClassName="farmstand-button"
                    title="Cancel fulfillment"
                    submitSize="compact"
                    hideTitle
                    submitVariant="destructive-outline"
                    confirm="Cancel this existing fulfillment? Eligible sold stock restoration is backend controlled. This is not a financial refund."
                    run={(_d, operationKey) =>
                      service.cancelFulfillment({
                        operationKey,
                        orderId: id,
                        orderLineId: null,
                        quantity: null,
                        fulfillmentId: f.id,
                      })
                    }
                    onDone={query.refresh}
                    submitLabel="Cancel fulfillment"
                  >
                    <span className="sr-only">
                      Cancel the entire selected fulfillment.
                    </span>
                  </CommandForm>
                )}
            </td>
          </tr>
        ))}
      </FarmstandTable>
    </div>
  );
}
