import {
  invoiceBillsAssignment,
  layoutSpaceInputs,
  type AppError,
  type BoothInvoice,
  type CustomExpense,
} from '@market/api';
import { MarketDialog as Dialog } from '../presentation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  MarketOperationsApi,
  MarketOperationsData,
  OccurrenceApproval,
  OperationsCommand,
  SpaceAssignment,
  RentalSnapshot,
  SpaceDetails,
} from '@market/api';
import {
  Alert,
  Button,
  CheckboxOption,
  Select,
  Card,
  MarketMap,
  ErrorState,
  Field,
  IconButton,
  Input,
  Textarea,
  UtilityIcon,
} from '@market/ui';
import { boothRateLabel, Control, Entry, moneyLabel } from './common';
import { Invoice } from './Billing';
import { OccurrenceLayoutActions } from './OccurrenceLayoutActions';
import { assignmentBalance, boothStatus } from './booth-status';
import './assignment-rentals.css';
import { ManagerAdditionalCharges } from './AdditionalCharges';
import './booth-dialog.css';
import { BoothDetailsFields } from './BoothDetailsFields';
import { useWizardDialogHeight } from '../../WizardProgress';
import { MinorPriceInput } from '../../PriceInput';
import { FarmstandIcon, FarmstandTable } from '@market/ui/farmstand';
import { expenseAction } from './ExpenseApprovalRequest';
import { useRead } from '../../vendor/common';
import {
  amenityText,
  missingAmenities,
  requiredAmenities,
} from './booth-amenities';
export { boothStatus } from './booth-status';

type Run = (c: OperationsCommand) => Promise<unknown>;
export const AssignmentPricingApi = createContext<MarketOperationsApi | null>(
  null,
);
/**
 * Phase G.4: the operations controller's last command error and data refresh.
 * `run` reports failures by returning undefined, so assignment dialogs read
 * the error here to explain it in place, and refresh after a saved-card
 * collection (which does not go through `run`).
 */
export const AssignmentOperations = createContext<{
  error?: AppError | null;
  refresh?: () => void;
}>({});

/** Phase G.4: assignment command errors explained in the assignment editor itself. */
const assignmentErrors: Record<string, string> = {
  BOOTH_ALREADY_ASSIGNED:
    'Another vendor was assigned to this booth in the meantime. The assignments were refreshed. Review the current occupant, then replace them or choose another booth.',
  STALE_DOMAIN_VERSION:
    'This booth or assignment changed in the meantime. The assignments were refreshed. Review them and try again.',
  EXPLICIT_DRAFT_INVOICE_VOID_REQUIRED:
    'This booth is on a draft invoice. Select “Void affected draft invoices” to release it, or ask a manager with billing permission.',
  FINANCIAL_BOOTH_TYPE_REQUIRED:
    'This booth has no booth type. This vendor’s fees are charged per booth, so edit the booth and select its type before assigning it.',
  BOOTH_CATEGORY_REQUIRED:
    'This booth has no booth type. Edit the booth and select its type before assigning this vendor.',
  RENTAL_CAPACITY_CONFLICT:
    'Other vendors reserved more of a rental in the meantime. The assignments were refreshed. Review the rental quantities and save again.',
};
function assignmentError(error?: AppError | null) {
  return error?.code ? assignmentErrors[error.code] : undefined;
}

/**
 * Phase G.4: how far a manager's rental quantity goes past the option's
 * per-vendor maximum or the date's remaining stock (null capacity is
 * unlimited). Other assignments' allocations count against stock; the
 * assignment being saved (`excludeAssignmentId`) does not. Zero when within
 * both limits.
 */
export function rentalExceededBy(
  data: MarketOperationsData,
  occurrenceId: number,
  optionId: number,
  quantity: number,
  excludeAssignmentId?: number,
) {
  const option = data.rentals?.find((r) => r.id === optionId);
  if (!option || !(quantity > 0)) return 0;
  const { maxQuantity, capacity } = option.details;
  const others =
    capacity == null
      ? 0
      : (data.allocations ?? [])
          .filter(
            (x) =>
              x.optionId === optionId &&
              x.occurrenceId === occurrenceId &&
              x.assignmentId !== excludeAssignmentId,
          )
          .reduce((sum, x) => sum + x.quantity, 0);
  return Math.max(
    0,
    quantity - maxQuantity,
    capacity == null ? 0 : quantity + others - capacity,
  );
}

/**
 * Why a directory business cannot be approved for the selected date, or null.
 * Verified platform Vendors need an approved membership and confirmed
 * attendance (the backend's rule); external businesses have no such check.
 */
export function approvalBlocker(
  data: MarketOperationsData,
  directoryId: number,
): string | null {
  const state = data.platformEligibility?.find(
    (e) => e.directoryId === directoryId,
  )?.state;
  const name =
    data.directory?.find((d) => d.id === directoryId)?.contact.businessName ??
    'This vendor';
  if (state === 'MEMBERSHIP_REQUIRED')
    return `${name} needs an approved market membership before it can be approved for a date.`;
  if (state === 'PARTICIPATION_CANCELLED')
    return `${name} cancelled attendance for this date. They need to confirm attendance again before you can approve them.`;
  if (state === 'PARTICIPATION_REQUIRED')
    return `${name} has not confirmed attendance for this date yet. You can approve them after they confirm.`;
  return null;
}
/** Short dropdown suffix for a business that cannot be approved yet. */
export function approvalBlockerLabel(
  data: MarketOperationsData,
  directoryId: number,
) {
  const state = data.platformEligibility?.find(
    (e) => e.directoryId === directoryId,
  )?.state;
  return state === 'MEMBERSHIP_REQUIRED'
    ? ' · Membership not approved'
    : state === 'PARTICIPATION_CANCELLED'
      ? ' · Attendance cancelled'
      : state === 'PARTICIPATION_REQUIRED'
        ? ' · Attendance not confirmed'
        : '';
}

/** One date's plan, layout, approvals, assignments and booths. */
export function occurrenceBooths(
  data: MarketOperationsData,
  occurrenceId: number,
) {
  const plan = data.plans?.find((p) => p.occurrenceId === occurrenceId),
    version = data.layoutVersions?.find((v) => v.id === plan?.layoutVersionId),
    assignments =
      data.assignments?.filter((a) => a.occurrenceId === occurrenceId) ?? [],
    approvals =
      data.approvals?.filter((a) => a.occurrenceId === occurrenceId) ?? [],
    spaces =
      data.spaces?.filter((s) => s.layoutVersionId === version?.id) ?? [];
  return { plan, version, assignments, approvals, spaces };
}

/**
 * The date's booth map with assignment statuses, invoice/rental overlays and
 * booth facts. Shared by the Assignments workspace and the Market Day page.
 */
export function BoothMap({
  data,
  occurrenceId,
  selectedId,
  onSelect,
  showBoothList = true,
}: {
  data: MarketOperationsData;
  occurrenceId: number;
  selectedId: string;
  onSelect: (elementId: string) => void;
  /** Off where the page shows its own booth table. */
  showBoothList?: boolean;
}) {
  const { version, assignments, approvals, spaces } = occurrenceBooths(
    data,
    occurrenceId,
  );
  if (!version) return null;
  const statuses = Object.fromEntries(
    spaces.map((s) => [
      s.elementId,
      boothStatus(
        assignments.find((a) => a.spaceId === s.id),
        data.invoices,
      ),
    ]),
  );
  const mapSpaces = spaces.map((s) => ({
    elementId: s.elementId,
    label: s.details.label,
    widthFeet: s.details.widthFeet,
    depthFeet: s.details.depthFeet,
    spaceType: s.details.spaceType,
    amenities: s.details.amenities,
    vendor:
      assignments.find((a) => a.spaceId === s.id)?.businessSnapshot ?? null,
  }));
  const overlays = Object.fromEntries(
    assignments.map((a) => {
      const s = spaces.find((s) => s.id === a.spaceId),
        approval = approvals.find((p) => p.id === a.approvalId),
        invoice = assignmentInvoice(data.invoices, a.id);
      return [
        s?.elementId ?? '',
        `${invoiceSummary(invoice, assignmentBalance(a, data.invoices)) ?? 'No invoice'} · ${data.allocations?.filter((r) => r.assignmentId === a.id).reduce((n, r) => n + r.quantity, 0) ?? 0} rentals${approval?.managerNotes ? ' · Note' : ''}`,
      ];
    }),
  );
  return (
    <MarketMap
      key={`map:${version.id}`}
      boothListLimit={10}
      boothCards
      showBoothList={showBoothList}
      definition={version.definition}
      spaces={mapSpaces}
      overlays={overlays}
      statuses={statuses}
      renderSpaceDetails={(id) => {
        const booth = spaces.find((s) => s.elementId === id)!;
        return (
          <dl className="facts">
            <div>
              <dt>Booth type</dt>
              <dd>
                {booth.details.spaceType.toLowerCase().replaceAll('_', ' ')}
              </dd>
            </div>
            <div>
              <dt>Booth fee</dt>
              <dd>{boothRateLabel(booth.details)}</dd>
            </div>
            {booth.details.description && (
              <div>
                <dt>Description</dt>
                <dd>{booth.details.description}</dd>
              </div>
            )}
            {booth.details.managerNotes && (
              <div>
                <dt>Manager notes</dt>
                <dd>{booth.details.managerNotes}</dd>
              </div>
            )}
            {booth.details.preferredDirectoryId && (
              <div>
                <dt>Preferred business</dt>
                <dd>
                  {data.directory?.find(
                    (d) => d.id === booth.details.preferredDirectoryId,
                  )?.contact.businessName ?? 'Not available'}
                </dd>
              </div>
            )}
          </dl>
        );
      }}
      selectedId={selectedId}
      onSelect={(id) => {
        if (spaces.some((s) => s.elementId === id)) onSelect(id);
      }}
    />
  );
}

/**
 * Market Day map, vendor list and closeout. The Assignments route uses
 * `AssignmentsWorkspace`, which owns date approval, copying and the summary.
 */
export function Assignments({
  data,
  run,
  occurrenceId,
  day = false,
  canAssign,
  canDay,
  canBill,
  commandError,
  canEditLayout = false,
}: {
  data: MarketOperationsData;
  run: Run;
  occurrenceId: number;
  day?: boolean;
  canAssign: boolean;
  canDay: boolean;
  canBill: boolean;
  commandError?: unknown;
  canEditLayout?: boolean;
}) {
  const [search, setSearch] = useState(''),
    [mapSelection, setMapSelection] = useState(''),
    [vendorDetail, setVendorDetail] = useState<number | null>(null);
  const { plan, version, assignments, approvals, spaces } = occurrenceBooths(
    data,
    occurrenceId,
  );
  const selectedBooth = spaces.find((s) => s.elementId === mapSelection);
  return (
    <>
      <Card as="section" className="attendance-map-card">
        <div className="attendance-map-actions">
          <OccurrenceLayoutActions
            key={`occurrence-layout:${occurrenceId}`}
            data={data}
            occurrenceId={occurrenceId}
            run={run}
            canChange={canAssign}
            canEdit={canAssign && canEditLayout}
          />
          {plan && (
            <div className="ops-toolbar">
              <p>
                Map {plan.state.toLowerCase()} ·{' '}
                {plan.operationsComplete
                  ? 'Day operations complete'
                  : 'Operations open'}
              </p>
              {canAssign && (
                <Button
                  variant="secondary"
                  size="compact"
                  type="button"
                  onClick={() =>
                    run({
                      action: 'PUBLISH_MAP',
                      id: plan.id,
                      expectedRevision: plan.revision,
                      data: { published: plan.state !== 'PUBLISHED' },
                    })
                  }
                >
                  {plan.state === 'PUBLISHED' ? 'Unpublish map' : 'Publish map'}
                </Button>
              )}
            </div>
          )}
        </div>
        {version && (
          <BoothMap
            data={data}
            occurrenceId={occurrenceId}
            selectedId={mapSelection}
            onSelect={setMapSelection}
          />
        )}
      </Card>
      {selectedBooth && (
        <BoothAssignmentDialog
          key={mapSelection}
          data={data}
          occurrenceId={occurrenceId}
          elementId={mapSelection}
          run={run}
          canAssign={canAssign}
          canDay={canDay && day}
          canBill={canBill}
          commandError={commandError}
          onClose={() => setMapSelection('')}
        />
      )}
      <Card as="section" className="attendance-vendors-card">
        <Entry
          label="Search vendors"
          type="search"
          value={search}
          onChange={setSearch}
        />
        <ul
          className="attendance-record-grid"
          role="region"
          aria-label="Expected vendors"
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- Keyboard users need to scroll the bounded vendor list.
          tabIndex={0}
        >
          {approvals
            .filter((a) =>
              data.directory
                ?.find((d) => d.id === a.directoryId)
                ?.contact.businessName.toLowerCase()
                .includes(search.toLowerCase()),
            )
            .map((a) => (
              <li key={a.id}>
                <Button
                  variant="disclosure"
                  onClick={() => setVendorDetail(a.id)}
                >
                  <span>
                    {assignments
                      .filter((x) => x.approvalId === a.id)
                      .map((x) => x.spaceSnapshot.label)
                      .join(', ')}
                    {assignments.some((x) => x.approvalId === a.id)
                      ? ' - '
                      : ''}
                    {data.directory?.find((d) => d.id === a.directoryId)
                      ?.contact.businessName ?? 'Unknown business'}
                  </span>
                  <span
                    className={`booth-state ${assignments.some((x) => x.approvalId === a.id) ? 'assigned' : 'unassigned'}`}
                  >
                    {assignments.some((x) => x.approvalId === a.id)
                      ? 'assigned'
                      : 'unassigned'}
                  </span>
                </Button>
                <Dialog
                  open={vendorDetail === a.id}
                  onClose={() => setVendorDetail(null)}
                  title={
                    data.directory?.find((d) => d.id === a.directoryId)?.contact
                      .businessName ?? 'Vendor'
                  }
                >
                  <AssignmentCard
                    embedded
                    key={`${a.id}:${a.revision}:${assignments
                      .filter((x) => x.approvalId === a.id)
                      .map((x) => x.revision)
                      .join(':')}`}
                    approval={a}
                    data={data}
                    assignments={assignments.filter(
                      (x) => x.approvalId === a.id,
                    )}
                    run={run}
                    canAssign={canAssign}
                    canDay={canDay && day}
                    canBill={canBill}
                  />
                </Dialog>
              </li>
            ))}
        </ul>
      </Card>
      {day && plan && canDay && (
        <Card as="section" className="ops-editor">
          <h2 className="ui-section-title-dashboard">Day closeout</h2>
          <p>
            {data.daySummary?.attendance.NOT_RECORDED ?? 0} attendance records
            missing · {data.billingSummary?.open ?? 0} unpaid invoices ·{' '}
            {data.daySummary?.unassigned ?? 0} unassigned Vendors ·{' '}
            {data.daySummary?.notes ?? 0} manager notes
          </p>
          <Button
            variant="secondary"
            size="compact"
            type="button"
            disabled={plan.operationsComplete}
            onClick={() =>
              run({
                action: 'CLOSE_DAY',
                id: plan.id,
                expectedRevision: plan.revision,
                data: {},
              })
            }
          >
            Mark day operations complete
          </Button>
        </Card>
      )}
    </>
  );
}
/**
 * One booth's assignment dialog: its details, the business dropdown, date
 * approval and the assignment form. Shared by the Assignments workspace and
 * the occurrence detail map; callers own the selection and command runner.
 */
export function BoothAssignmentDialog({
  data,
  occurrenceId,
  elementId,
  run,
  canAssign,
  canDay,
  canBill,
  commandError,
  onClose,
  presentation = 'dialog',
}: {
  data: MarketOperationsData;
  occurrenceId: number;
  elementId: string;
  run: Run;
  canAssign: boolean;
  canDay: boolean;
  canBill: boolean;
  commandError?: unknown;
  onClose: () => void;
  /** `panel` renders inline (the Assignments booth side panel). */
  presentation?: 'dialog' | 'panel';
}) {
  const mapSelection = elementId;
  const plan = data.plans?.find((p) => p.occurrenceId === occurrenceId),
    assignments =
      data.assignments?.filter((a) => a.occurrenceId === occurrenceId) ?? [],
    approvals =
      data.approvals?.filter((a) => a.occurrenceId === occurrenceId) ?? [],
    spaces =
      data.spaces?.filter((s) => s.layoutVersionId === plan?.layoutVersionId) ??
      [];
  const selectedBooth = spaces.find((s) => s.elementId === elementId),
    selectedAssignment = assignments.find(
      (a) => a.spaceId === selectedBooth?.id,
    );
  const [mapDirectory, setMapDirectory] = useState(
    String(
      selectedAssignment?.directoryId ??
        selectedBooth?.details.preferredDirectoryId ??
        '',
    ),
  );
  // Edit swaps the dialog body for the booth details form; the dialog eases
  // between the two heights, as the wizard dialogs do.
  const [editing, setEditing] = useState<SpaceDetails | null>(null),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const captureHeight = useWizardDialogHeight(root, editing ? 'edit' : 'view');
  if (!selectedBooth) return null;
  const version = data.layoutVersions?.find(
    (v) => v.id === plan?.layoutVersionId,
  );
  const canEditBooth = canAssign && !!plan && !!version;
  function switchView(next: SpaceDetails | null) {
    captureHeight();
    setSaveError('');
    setEditing(next);
  }
  async function saveBooth() {
    if (!editing || !plan || !version || saving) return;
    setSaving(true);
    setSaveError('');
    const result = await run({
      action: 'SAVE_LAYOUT',
      id: version.id,
      expectedRevision: version.revision,
      data: {
        definition: version.definition,
        spaces: layoutSpaceInputs(
          Object.fromEntries(
            spaces.map((s) => [
              s.elementId,
              s.elementId === elementId ? editing : s.details,
            ]),
          ),
        ),
        occurrenceId,
        expectedPlanRevision: plan.revision,
      },
    });
    setSaving(false);
    if (result) switchView(null);
    else
      setSaveError(
        'The booth could not be saved. Your changes are still here.',
      );
  }
  const title = editing
    ? `Edit booth ${selectedBooth.details.label}`
    : `Booth ${selectedBooth.details.label}`;
  const editButton = canEditBooth && !editing && (
    <Button
      variant="secondary"
      size="compact"
      type="button"
      onClick={() => switchView({ ...selectedBooth.details })}
    >
      <UtilityIcon name="edit" />
      Edit booth
    </Button>
  );
  const editActions = editing && (
    <>
      <Button
        variant="secondary"
        type="button"
        disabled={saving}
        onClick={() => switchView(null)}
      >
        Cancel
      </Button>
      <Button
        variant="primary"
        type="button"
        disabled={saving}
        onClick={saveBooth}
      >
        {saving ? 'Saving booth...' : 'Save booth'}
      </Button>
    </>
  );
  const body = editing ? (
    <div ref={root} key="edit" className="booth-dialog-view booth-edit">
      <p className="booth-modal-info">
        {selectedBooth.details.widthFeet} × {selectedBooth.details.depthFeet} ft
        · Changes apply to this market date only. Assignments and accepted
        rentals are kept.
      </p>
      {saveError && <Alert severity="error">{saveError}</Alert>}
      {!!commandError && <ErrorState error={commandError} />}
      <BoothDetailsFields
        details={editing}
        data={data}
        onChange={(patch) =>
          setEditing((current) => current && { ...current, ...patch })
        }
      />
      {presentation === 'panel' && (
        <div className="ui-actions booth-edit-actions">{editActions}</div>
      )}
    </div>
  ) : (
    <div ref={root} key="view" className="booth-dialog-view">
      <p className="booth-modal-info">
        {selectedBooth.details.widthFeet} × {selectedBooth.details.depthFeet} ft
        · {boothRateLabel(selectedBooth.details)}
      </p>
      {selectedBooth.details.amenities.length > 0 && (
        <p>
          Amenities:{' '}
          {selectedBooth.details.amenities
            .map((a) => a.toLowerCase().replaceAll('_', ' '))
            .join(', ')}
        </p>
      )}
      {!!commandError && <ErrorState error={commandError} />}
      {selectedAssignment && (
        <p>
          Assigned to {selectedAssignment.businessSnapshot.businessName}. You
          can update its existing assignment below.
        </p>
      )}
      {canAssign ? (
        <>
          <div className="attendance-business-selector">
            <Control label="Business for selected booth">
              {(id) => (
                <Select
                  id={id}
                  value={mapDirectory}
                  onChange={(e) => setMapDirectory(e.target.value)}
                >
                  <option value="">Choose business</option>
                  {data.directory?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.contact.businessName}
                      {assignments.some((a) => a.directoryId === d.id)
                        ? ` · Assigned to Booth ${assignments
                            .filter((a) => a.directoryId === d.id)
                            .map((a) => a.spaceSnapshot.label)
                            .join(', ')}`
                        : ' · Unassigned'}
                      {approvals.some((a) => a.directoryId === d.id)
                        ? ''
                        : approvalBlockerLabel(data, d.id)}
                    </option>
                  ))}
                </Select>
              )}
            </Control>
          </div>
          {mapDirectory &&
            !approvals.some((a) => a.directoryId === Number(mapDirectory)) && (
              <Card as="div" className="dashboard-card">
                <p>
                  This business needs approval for this market date before it
                  can receive a booth.
                </p>
                {approvalBlocker(data, Number(mapDirectory)) && (
                  <Alert severity="warning">
                    {approvalBlocker(data, Number(mapDirectory))}
                  </Alert>
                )}
                <Button
                  variant="secondary"
                  size="compact"
                  type="button"
                  disabled={!!approvalBlocker(data, Number(mapDirectory))}
                  onClick={() =>
                    run({
                      action: 'APPROVE_OCCURRENCE',
                      data: {
                        occurrenceId,
                        directoryId: Number(mapDirectory),
                      },
                    })
                  }
                >
                  Approve business for this date
                </Button>
              </Card>
            )}
          {approvals
            .filter((a) => a.directoryId === Number(mapDirectory))
            .map((a) => (
              <AssignmentCard
                key={`map:${mapSelection}:${a.id}:${a.revision}:${assignments.map((x) => x.revision).join(':')}`}
                approval={a}
                data={data}
                assignments={assignments.filter((x) => x.approvalId === a.id)}
                run={run}
                canAssign={canAssign}
                canDay={canDay}
                canBill={canBill}
                embedded={presentation === 'panel'}
                initialSpaceId={
                  spaces.find((s) => s.elementId === mapSelection)?.id
                }
              />
            ))}
        </>
      ) : (
        <p>
          {selectedAssignment
            ? 'You have read-only access to this assignment.'
            : 'This booth is available. Assignment permission is required to add a business.'}
        </p>
      )}
    </div>
  );
  if (presentation === 'panel')
    return (
      <section
        className="booth-panel"
        aria-label={title}
        aria-busy={saving}
        data-height-ease=""
      >
        <header className="booth-panel-header">
          <h2>
            <FarmstandIcon name="store" />
            {title}
          </h2>
          {editButton}
        </header>
        {body}
      </section>
    );
  return (
    <Dialog
      open
      title={title}
      focusTitle
      className="booth-dialog"
      busy={saving}
      onClose={onClose}
      headerActions={editButton || undefined}
      actions={editActions || undefined}
    >
      {body}
    </Dialog>
  );
}

export function AssignmentCard({
  approval: a,
  data,
  assignments,
  run,
  canAssign,
  canDay,
  canBill,
  initialSpaceId,
  embedded = false,
}: {
  approval: OccurrenceApproval;
  data: MarketOperationsData;
  assignments: SpaceAssignment[];
  run: Run;
  canAssign: boolean;
  canDay: boolean;
  canBill: boolean;
  initialSpaceId?: number;
  embedded?: boolean;
}) {
  const [selected, setSelected] = useState(
      assignments.find((a) => a.spaceId === initialSpaceId)?.id ??
        assignments[0]?.id ??
        0,
    ),
    [space, setSpace] = useState(
      String(initialSpaceId ?? assignments[0]?.spaceId ?? ''),
    ),
    [notes, setNotes] = useState(a.managerNotes),
    [confirmAssignment, setConfirmAssignment] = useState(false),
    // Amenities the chosen booth lacks, awaiting the manager's choice.
    [amenityGap, setAmenityGap] = useState<string[] | null>(null),
    [allowMissing, setAllowMissing] = useState(false),
    [savingAssignment, setSavingAssignment] = useState(false),
    // Phase G.4: which of several booths a move takes (0 until chosen).
    [moveSource, setMoveSource] = useState(0),
    // Phase G.4: a save waiting for the manager to confirm replacing the booth's occupant.
    [replacing, setReplacing] = useState<{
      additional: boolean;
      allow: boolean;
    } | null>(null),
    [unassigning, setUnassigning] = useState(false),
    [voidDrafts, setVoidDrafts] = useState(false),
    // Phase G.5.1: the Add custom expense dialog, rendered after the booth form.
    [addingCustom, setAddingCustom] = useState(false),
    // The last assignment command that failed here, so its error shows in place.
    [failed, setFailed] = useState<'assign' | 'replace' | 'unassign' | null>(
      null,
    );
  const operations = useContext(AssignmentOperations);
  const assignment = assignments.find((x) => x.id === selected),
    plan = data.plans?.find((p) => p.occurrenceId === a.occurrenceId),
    booths =
      data.spaces?.filter((s) => s.layoutVersionId === plan?.layoutVersionId) ??
      [],
    prior =
      data.allocations
        ?.filter((r) => r.assignmentId === assignment?.id)
        .map((r) => r.snapshot) ?? [],
    submission = data.submissions?.find((s) => s.id === a.submissionId);
  const [rentals, setRentals] = useState<RentalSnapshot[]>(
    prior.length ? prior : (submission?.rentalRequests ?? []),
  );
  const api = useContext(AssignmentPricingApi);
  const readPricing = useCallback(
    () =>
      api!.read('ASSIGNMENTS', a.occurrenceId, {
        mode: 'BOOTH_PRICING',
        directoryId: a.directoryId,
        spaceId: Number(space),
        assignmentId: assignment?.id,
      }),
    [a.occurrenceId, a.directoryId, api, assignment?.id, space],
  );
  const selectedSpace = booths.find((booth) => booth.id === Number(space));
  const { data: pricingData } = useRead(
    `assignment-pricing:${a.id}:${a.revision}:${assignment?.id}:${space}:${selectedSpace?.revision}`,
    readPricing,
    !!api && canAssign && !!selectedSpace,
  );
  const pricing = pricingData?.assignmentPricing;
  // Phase G.4: another vendor holding the chosen booth. The booth preview
  // reports it; until it loads, the loaded assignments are used.
  const loadedOccupant = (data.assignments ?? []).find(
    (x) =>
      x.occurrenceId === a.occurrenceId &&
      x.spaceId === Number(space) &&
      x.directoryId !== a.directoryId,
  );
  const occupant =
    pricingData && 'occupant' in pricingData
      ? (pricingData.occupant ?? null)
      : loadedOccupant
        ? {
            assignmentId: loadedOccupant.id,
            revision: loadedOccupant.revision,
            vendorName: loadedOccupant.businessSnapshot.businessName,
            directoryId: loadedOccupant.directoryId,
          }
        : null;
  const balance = assignmentBalance(assignment, data.invoices);
  const billed = [...balance.billed].sort(
      (x, y) =>
        (invoicePriority[x.status] ?? 2) - (invoicePriority[y.status] ?? 2) ||
        y.id - x.id,
    ),
    issued = billed.some((i) => i.status !== 'DRAFT');
  const boothLabel = (spaceId: number) =>
    booths.find((s) => s.id === spaceId)?.details.label ?? '';
  // Phase G.5.1: shown right above Save booth and rental changes when the booth form is open.
  const customExpenseAssignment =
    api &&
    canBill &&
    assignment?.verifiedVendorId &&
    data.paymentArrangement?.arrangement === 'AUTOMATIC_PAYMENTS' &&
    ((data.customExpenseAssignmentIds ?? []).includes(assignment.id) ||
      customExpenses(data, assignment.id).length > 0)
      ? assignment
      : null;
  const customExpensesPanel = customExpenseAssignment && (
    <CustomExpenses
      key={`custom:${customExpenseAssignment.id}`}
      assignment={customExpenseAssignment}
      expenses={customExpenses(data, customExpenseAssignment.id)}
      run={run}
      error={operations.error}
      onAdd={() => setAddingCustom(true)}
    />
  );
  // What the vendor asked for on the application, shown first; every other
  // enabled rental sits in the Additional rentals disclosure.
  const requests = submission?.rentalRequests ?? [];
  const requestedRentals = (data.rentals ?? []).filter((r) =>
      requests.some((x) => x.optionId === r.id),
    ),
    additionalRentals = (data.rentals ?? []).filter(
      (r) => r.details.enabled && !requests.some((x) => x.optionId === r.id),
    );
  const rentalField = (
    r: NonNullable<MarketOperationsData['rentals']>[number],
  ) => {
    const accepted = rentals.find((x) => x.optionId === r.id),
      requested = requests.find((x) => x.optionId === r.id),
      // Phase G.4: managers may go past the limits; they see a warning instead.
      exceededBy = rentalExceededBy(
        data,
        a.occurrenceId,
        r.id,
        accepted?.quantity ?? 0,
        assignment?.id,
      );
    return (
      <div className="assignment-rental" key={r.id}>
        <Entry
          label={`${r.details.name} quantity`}
          type="number"
          min={0}
          // The platform hard cap; per-vendor and stock limits only warn.
          max={1000}
          step={1}
          value={accepted?.quantity ?? 0}
          onChange={(v) =>
            setRentals((rows) => [
              ...rows.filter((x) => x.optionId !== r.id),
              {
                optionId: r.id,
                // Whole numbers of zero or more; an empty field is zero.
                quantity: Math.max(0, Math.trunc(Number(v) || 0)),
                unitMinor: accepted?.unitMinor ?? r.details.priceMinor,
                currency: accepted?.currency ?? r.details.currency,
                name: accepted?.name ?? r.details.name,
                requiredAmenity: r.details.requiredAmenity,
              },
            ])
          }
        />
        {exceededBy > 0 && (
          <Alert severity="warning">
            You are exceeding the available quantity by {exceededBy}. You can
            still save this assignment.
          </Alert>
        )}
        {requested && (
          <p className="assignment-rental-requested">
            Requested {requested.quantity}
            {!r.details.enabled && ' · no longer offered'}
          </p>
        )}
        {accepted && (
          <Control label={`${r.details.name} price`}>
            {(id) => (
              <MinorPriceInput
                id={id}
                currency={accepted.currency}
                valueMinor={accepted.unitMinor}
                onMinorChange={(unitMinor) =>
                  setRentals((rows) =>
                    rows.map((x) =>
                      x.optionId === r.id ? { ...x, unitMinor } : x,
                    ),
                  )
                }
              />
            )}
          </Control>
        )}
      </div>
    );
  };
  const otherAssignments = assignments.filter(
    (x) => x.spaceId !== Number(space),
  );
  const required = requiredAmenities(
    a.requirements ?? submission?.requirements,
    rentals,
  );
  /** After any amenity gap is accepted: ask about an existing booth, or save. */
  function proceed(allow: boolean) {
    setAllowMissing(allow);
    setFailed(null);
    if (otherAssignments.length && assignment?.spaceId !== Number(space)) {
      // Phase G.4: a vendor with several booths chooses which one moves.
      setMoveSource(otherAssignments.length > 1 ? 0 : otherAssignments[0]!.id);
      setConfirmAssignment(true);
      return;
    }
    return saveAssignment(false, allow);
  }
  async function saveAssignment(
    additional = false,
    allow = allowMissing,
    release = false,
  ) {
    if (savingAssignment) return;
    // Phase G.4: an occupied booth needs an explicit replace-or-choose decision first.
    if (occupant && !release) {
      setConfirmAssignment(false);
      setReplacing({ additional, allow });
      return;
    }
    const source = additional
      ? undefined
      : (assignments.find((x) => x.id === moveSource) ?? assignment);
    // A booth moved from elsewhere keeps its own rentals, not the edited ones.
    const sentRentals =
      source && source.id !== assignment?.id
        ? (data.allocations
            ?.filter((r) => r.assignmentId === source.id)
            .map((r) => r.snapshot) ?? [])
        : rentals;
    // Phase G.4: confirm going past a rental limit only when a quantity does.
    const overallocated = sentRentals.some(
      (r) =>
        rentalExceededBy(
          data,
          a.occurrenceId,
          r.optionId,
          r.quantity,
          source?.id,
        ) > 0,
    );
    setSavingAssignment(true);
    setFailed(null);
    let result: unknown;
    try {
      result = await run({
        action: 'ASSIGN',
        id: source?.id,
        expectedRevision: source?.revision,
        data: {
          occurrenceId: a.occurrenceId,
          directoryId: a.directoryId,
          spaceId: Number(space),
          rentals: sentRentals,
          allowMultipleSpaces: additional,
          billingAction: null,
          allowMissingAmenities: allow,
          ...(overallocated && { allowOverallocation: true }),
          ...(release &&
            occupant && {
              releaseOccupant: {
                assignmentId: occupant.assignmentId,
                expectedRevision: occupant.revision,
              },
              ...(canBill && voidDrafts && { voidDraftInvoices: true }),
            }),
        },
      });
    } finally {
      setSavingAssignment(false);
      setConfirmAssignment(false);
    }
    if (result) setReplacing(null);
    else {
      setFailed(release ? 'replace' : 'assign');
      // A booth taken in the meantime (or any stale revision) needs fresh data.
      operations.refresh?.();
    }
  }
  async function unassign() {
    if (!assignment || savingAssignment) return;
    setSavingAssignment(true);
    setFailed(null);
    let result: unknown;
    try {
      result = await run({
        action: 'UNASSIGN_BOOTH',
        data: {
          assignmentId: assignment.id,
          expectedRevision: assignment.revision,
          ...(canBill && { voidDraftInvoices: voidDrafts }),
        },
      });
    } finally {
      setSavingAssignment(false);
    }
    if (result) setUnassigning(false);
    else {
      setFailed('unassign');
      operations.refresh?.();
    }
  }
  const inlineError = (kind: typeof failed) =>
    failed === kind && operations.error ? (
      assignmentError(operations.error) ? (
        <Alert severity="error">{assignmentError(operations.error)}</Alert>
      ) : (
        <ErrorState error={operations.error} />
      )
    ) : null;
  const voidDraftsOption = (
    <CheckboxOption
      checked={voidDrafts}
      disabled={savingAssignment}
      onChange={(e) => setVoidDrafts(e.target.checked)}
    >
      Void affected draft invoices
    </CheckboxOption>
  );
  const update = (d: Record<string, unknown>) =>
    run({
      action: 'DAY_UPDATE',
      id: a.id,
      expectedRevision: a.revision,
      data: d,
    });
  return (
    <Card
      as="article"
      className="ops-day-card"
      surface={embedded ? 'embedded' : 'card'}
    >
      <h2 className="ui-section-title-dashboard">
        {
          data.directory?.find((d) => d.id === a.directoryId)?.contact
            .businessName
        }
      </h2>
      <p>
        {assignments.map((x) => x.spaceSnapshot.label).join(', ') ||
          'Needs a booth'}
      </p>
      {canDay && (
        <>
          <Button
            variant="secondary"
            size="compact"
            type="button"
            onClick={() =>
              update({
                checkIn:
                  a.checkIn === 'CHECKED_IN' ? 'NOT_CHECKED_IN' : 'CHECKED_IN',
              })
            }
          >
            {a.checkIn === 'CHECKED_IN' ? 'Undo check-in' : 'Check in'}
          </Button>
          <Control label="Final attendance">
            {(id) => (
              <Select
                id={id}
                value={a.attendance}
                onChange={(e) => update({ attendance: e.target.value })}
              >
                {[
                  'NOT_RECORDED',
                  'ATTENDED',
                  'APPROVED_ABSENCE',
                  'UNAPPROVED_ABSENCE',
                  'NO_SHOW',
                ].map((s) => (
                  <option key={s} value={s}>
                    {s.toLowerCase().replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            )}
          </Control>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              return update({ managerNotes: notes });
            }}
          >
            <Entry
              label="Private occurrence notes"
              value={notes}
              onChange={setNotes}
            />
            <Button type="submit" variant="primary" size="compact">
              Save manager note
            </Button>
          </form>
        </>
      )}
      {canAssign && plan && (
        <form
          className="ops-assignment"
          onSubmit={(e) => {
            e.preventDefault();
            const missing = missingAmenities(
              required,
              booths.find((s) => s.id === Number(space))?.details.amenities ??
                [],
            );
            if (missing.length) {
              setAmenityGap(missing);
              return;
            }
            return proceed(false);
          }}
        >
          {assignments.length > 1 && (
            <Control label="Assignment to edit">
              {(id) => (
                <Select
                  id={id}
                  value={selected}
                  onChange={(e) => {
                    const row = assignments.find(
                      (x) => x.id === Number(e.target.value),
                    )!;
                    setSelected(row.id);
                    setSpace(String(row.spaceId));
                    setRentals(
                      data.allocations
                        ?.filter((r) => r.assignmentId === row.id)
                        .map((r) => r.snapshot) ?? [],
                    );
                  }}
                >
                  {assignments.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.spaceSnapshot.label}
                    </option>
                  ))}
                </Select>
              )}
            </Control>
          )}
          <Control label="Booth assignment">
            {(id) => (
              <Select
                id={id}
                required
                value={space}
                onChange={(e) => setSpace(e.target.value)}
              >
                <option value="">Choose booth</option>
                {booths.map((s) => {
                  // Phase G.4: an occupied booth can be chosen; saving asks to replace its occupant.
                  const holder = data.assignments?.find(
                    (x) =>
                      x.spaceId === s.id &&
                      x.occurrenceId === a.occurrenceId &&
                      x.id !== assignment?.id,
                  );
                  return (
                    <option
                      key={s.id}
                      value={s.id}
                      disabled={holder?.directoryId === a.directoryId}
                    >
                      {s.details.label} · {s.details.widthFeet} ×{' '}
                      {s.details.depthFeet} ft{' '}
                      {s.details.preferredDirectoryId === a.directoryId
                        ? ' · Preferred'
                        : ''}
                      {holder && holder.directoryId !== a.directoryId
                        ? ` · Assigned to ${holder.businessSnapshot.businessName}`
                        : ''}
                    </option>
                  );
                })}
              </Select>
            )}
          </Control>
          {occupant && (
            <Alert severity="warning">
              Booth {boothLabel(Number(space))} is assigned to{' '}
              {occupant.vendorName}. Saving asks you to replace them, or you can
              choose another booth.
            </Alert>
          )}
          {pricing?.baseBoothMinor !== undefined && (
            <p>
              Accepted base{' '}
              {moneyLabel(pricing.baseBoothMinor, pricing.currency)} · Maximum{' '}
              {moneyLabel(pricing.maximumBoothMinor!, pricing.currency)} ·{' '}
              {pricing.configuredBoothMinor == null
                ? 'Booth price unset'
                : `Configured booth price ${moneyLabel(pricing.configuredBoothMinor, pricing.spaceCurrency)}`}
              {pricing.actualBoothMinor != null &&
                ` · Applicable fee ${moneyLabel(pricing.actualBoothMinor, pricing.currency)}`}
            </p>
          )}
          {pricing?.blocked && (
            <Alert severity="warning">
              {pricing.blocked === 'FINANCIAL_BOOTH_TYPE_REQUIRED'
                ? 'Select a booth type before this expense can be approved for automatic payment.'
                : pricing.blocked === 'FINANCIAL_BOOTH_TYPE_NOT_COVERED'
                  ? 'The vendor’s current terms do not cover this booth type. Ask the vendor to approve it.'
                  : pricing.blocked === 'FINANCIAL_APPROVAL_REQUIRED'
                    ? "This booth exceeds the vendor’s accepted maximum. Additional approval is required to charge this vendor's saved payment method."
                    : pricing.blocked === 'FINANCIAL_CURRENCY_MISMATCH'
                      ? 'The booth and the accepted agreement use different currencies. Resolve the price before invoicing.'
                      : pricing.blocked === 'FINANCIAL_SINGLE_BOOTH_REQUIRED'
                        ? "The agreement covers the first booth assigned for this date. Additional approval is required to charge this vendor's saved payment method."
                        : 'This date needs a confirmed participation commitment and applicable accepted terms before invoicing.'}
            </Alert>
          )}
          {requestedRentals.length > 0 ? (
            <section
              className="assignment-rentals"
              aria-label="Requested rentals"
            >
              <h3>Requested rentals</h3>
              <div className="assignment-rental-grid">
                {requestedRentals.map(rentalField)}
              </div>
            </section>
          ) : (
            <p className="assignment-rentals-none">
              {submission
                ? 'No rentals were requested on the application.'
                : 'No application is linked, so no rentals were requested.'}
            </p>
          )}
          {additionalRentals.length > 0 && (
            // Phase G.5.1: closed by default and left to the manager; a save never reopens it.
            <details className="ui-disclosure assignment-rentals-more">
              <summary>Additional rentals ({additionalRentals.length})</summary>
              <div className="ui-disclosure-content assignment-rental-grid">
                {additionalRentals.map(rentalField)}
              </div>
            </details>
          )}
          {issued && (
            <p>
              Issued invoices stay unchanged. New charges from this change go on
              the vendor’s draft invoice for this market date.
            </p>
          )}
          {customExpensesPanel}
          {failed === 'assign' && assignmentError(operations.error) && (
            <Alert severity="error">{assignmentError(operations.error)}</Alert>
          )}
          <div className="ui-actions attendance-assignment-actions">
            <Button
              type="submit"
              variant="primary"
              size="compact"
              disabled={savingAssignment}
            >
              {assignment
                ? 'Save booth and rental changes'
                : 'Confirm booth and accepted rentals'}
            </Button>
            {assignment && (
              <Button
                type="button"
                variant="secondary"
                size="compact"
                disabled={savingAssignment}
                onClick={() => {
                  setFailed(null);
                  setUnassigning(true);
                }}
              >
                Unassign booth {assignment.spaceSnapshot.label}
              </Button>
            )}
          </div>
        </form>
      )}
      {customExpenseAssignment && (
        <CustomExpenseDialog
          key={`custom-dialog:${customExpenseAssignment.id}`}
          assignment={customExpenseAssignment}
          currency={pricing?.currency ?? balance.currency}
          run={run}
          error={operations.error}
          open={addingCustom}
          onClose={() => setAddingCustom(false)}
        />
      )}
      <Dialog
        open={confirmAssignment}
        title="Vendor already has a booth"
        size="standard"
        className="farmstand-controls"
        busy={savingAssignment}
        onClose={() => setConfirmAssignment(false)}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={savingAssignment}
              onClick={() => saveAssignment(true)}
            >
              Keep existing booth and add this booth
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={savingAssignment || !moveSource}
              onClick={() => saveAssignment()}
            >
              Move to this booth
            </Button>
          </>
        }
      >
        <p>
          This vendor is already assigned to Booth{' '}
          {otherAssignments.map((x) => x.spaceSnapshot.label).join(', ')} for
          this market date.{' '}
          {otherAssignments.length > 1
            ? `Choose which booth moves to Booth ${boothLabel(Number(space))}`
            : `Move their selected assignment to Booth ${boothLabel(Number(space))}`}
          , or keep their existing booths and add this one.
        </p>
        {otherAssignments.length > 1 && (
          <Control label="Booth to move">
            {(id) => (
              <Select
                id={id}
                value={moveSource}
                disabled={savingAssignment}
                onChange={(e) => setMoveSource(Number(e.target.value))}
              >
                <option value={0}>Choose a booth</option>
                {otherAssignments.map((x) => (
                  <option key={x.id} value={x.id}>
                    Booth {x.spaceSnapshot.label} ·{' '}
                    {x.spaceSnapshot.spaceType
                      .toLowerCase()
                      .replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            )}
          </Control>
        )}
      </Dialog>
      <Dialog
        open={!!replacing}
        title={`Booth ${boothLabel(Number(space))} is already assigned`}
        size="standard"
        className="farmstand-controls"
        busy={savingAssignment}
        onClose={() => setReplacing(null)}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={savingAssignment}
              onClick={() => {
                setReplacing(null);
                setFailed(null);
                setSpace(String(assignment?.spaceId ?? ''));
              }}
            >
              Choose another booth
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={savingAssignment || !occupant}
              onClick={() =>
                replacing &&
                saveAssignment(replacing.additional, replacing.allow, true)
              }
            >
              Replace {occupant?.vendorName ?? 'the current vendor'}
            </Button>
          </>
        }
      >
        <p>
          {occupant?.vendorName ?? 'Another vendor'} is assigned to Booth{' '}
          {boothLabel(Number(space))} for this market date. Replacing them
          unassigns them from this booth only: they stay in the market and
          approved for this date, and keep their attendance, agreements, issued
          invoices and payments. Nothing is refunded. The map returns to draft
          and needs publishing again.
        </p>
        {canBill && voidDraftsOption}
        {inlineError('replace')}
      </Dialog>
      <Dialog
        open={unassigning}
        title={`Unassign booth ${assignment?.spaceSnapshot.label ?? ''}`}
        size="standard"
        className="farmstand-controls"
        busy={savingAssignment}
        onClose={() => setUnassigning(false)}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={savingAssignment}
              onClick={() => setUnassigning(false)}
            >
              Keep booth
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={savingAssignment}
              onClick={() => void unassign()}
            >
              Unassign booth
            </Button>
          </>
        }
      >
        <p>
          {assignment?.businessSnapshot.businessName} will no longer have Booth{' '}
          {assignment?.spaceSnapshot.label} on this market date. This only
          releases the booth: it does not cancel the vendor&apos;s attendance.
          They stay in the market and approved for this date, and keep their
          agreements, issued invoices and payments. Nothing is refunded. The map
          returns to draft and needs publishing again.
        </p>
        {canBill ? (
          voidDraftsOption
        ) : (
          <p>
            If this booth is on a draft invoice, a manager with billing
            permission needs to release it.
          </p>
        )}
        {inlineError('unassign')}
      </Dialog>
      <Dialog
        open={!!amenityGap}
        title="Booth is missing requested amenities"
        size="standard"
        className="farmstand-controls"
        busy={savingAssignment}
        onClose={() => setAmenityGap(null)}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={savingAssignment}
              onClick={() => setAmenityGap(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={savingAssignment}
              onClick={() => {
                setAmenityGap(null);
                void proceed(true);
              }}
            >
              Assign booth
            </Button>
          </>
        }
      >
        <p>
          Booth {booths.find((s) => s.id === Number(space))?.details.label}{' '}
          doesn&apos;t have the requested amenities:{' '}
          <strong>{amenityText(amenityGap ?? [])}</strong>. Would you still like
          to assign this vendor to it?
        </p>
      </Dialog>
      <div className="assignment-rentals-summary">
        <span>Required amenities:</span>
        {required.length ? (
          <span>{amenityText(required)}</span>
        ) : (
          <span className="assignment-rentals-summary-none">None</span>
        )}
      </div>
      <div className="assignment-rentals-summary">
        <span>Rentals:</span>
        {prior.length ? (
          <ul>
            {prior.map((r) => (
              <li key={r.optionId}>
                {r.name} <strong>× {r.quantity}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <span className="assignment-rentals-summary-none">None</span>
        )}
      </div>
      {billed.length > 0 && (
        <details className="ui-disclosure assignment-invoice">
          <summary>
            Invoice{' '}
            {
              (balance.paid && balance.dueMinor > 0
                ? (billed.find((i) => i.status === 'PAID') ?? billed[0]!)
                : billed[0]!
              ).id
            }
            : {invoiceSummary(billed[0], balance)}
            {billed.length > 1 && ` · ${billed.length} invoices`}
          </summary>
          <div className="ui-disclosure-content">
            {/* Every invoice billing this booth opens the shared invoice modal with the list's data. */}
            {billed.map((i) => (
              <Invoice
                key={i.id}
                invoice={i}
                run={run}
                canManage={canBill}
                payments={data.payments}
                collections={data.invoiceCollections}
                removedAfterBilling={data.removedAfterBilling}
                reconciliationReviews={data.invoiceReconciliationReviews}
                collectionApi={api ?? undefined}
                error={operations.error}
                refresh={operations.refresh}
              />
            ))}
          </div>
        </details>
      )}
      {/* Without the booth form (billing-only access) the custom expenses keep their own place. */}
      {!(canAssign && plan) && customExpensesPanel}
      {api && canBill && assignment?.verifiedVendorId && (
        <ManagerAdditionalCharges
          key={`${assignment.id}:${assignment.revision}`}
          api={api}
          assignmentId={assignment.id}
          occurrenceId={a.occurrenceId}
        />
      )}
    </Card>
  );
}

// A booth can appear on several vendor invoices for one market date. Show the
// one that still needs action: the draft, then an open invoice, then the rest.
const invoicePriority: Record<string, number> = { DRAFT: 0, OPEN: 1 };
/** Phase G.4: "paid · $10.00 due" when a paid invoice has later charges outstanding. */
function invoiceSummary(
  invoice: BoothInvoice | undefined,
  balance: ReturnType<typeof assignmentBalance>,
) {
  if (!invoice) return undefined;
  if (balance.paid && balance.dueMinor > 0)
    return `paid · ${moneyLabel(balance.dueMinor, balance.currency)} due`;
  return (invoice.billingStatus ?? invoice.status)
    .toLowerCase()
    .replaceAll('_', ' ');
}
function assignmentInvoice(
  invoices: BoothInvoice[] | undefined,
  assignmentId: number | undefined,
): BoothInvoice | undefined {
  return (invoices ?? [])
    .filter(
      (i) => i.status !== 'VOID' && invoiceBillsAssignment(i, assignmentId),
    )
    .sort(
      (a, b) =>
        (invoicePriority[a.status] ?? 2) - (invoicePriority[b.status] ?? 2) ||
        b.id - a.id,
    )[0];
}

/** Phase G.5: the ASSIGNMENTS read's active custom expenses for one booth assignment. */
function customExpenses(data: MarketOperationsData, assignmentId: number) {
  return (data.customExpenses ?? []).filter(
    (expense) => expense.assignmentId === assignmentId,
  );
}

/** One custom-expense command at a time; `failed` names the command whose error shows in place. */
function useCustomExpenseCommand(run: Run) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  async function send(
    action: 'ADD_CUSTOM_EXPENSE' | 'REMOVE_CUSTOM_EXPENSE',
    data: Record<string, unknown>,
  ) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    let result: unknown;
    try {
      result = await run({ action: expenseAction(action), data });
    } finally {
      lock.current = false;
      setBusy(false);
    }
    if (!result) setFailed(true);
    return !!result;
  }
  return { busy, failed, setFailed, send };
}

/**
 * Phase G.5: custom expenses on a per-unit vendor's booth assignment under
 * Automatic payments. Each is a persisted chargeable unit that appears on the
 * vendor's draft invoice and always needs the vendor's one-time approval. The
 * legacy additional-charge dialog cannot be reused: it rejects per-unit terms.
 * Phase G.5.1: the table and Add custom expense sit above Save booth and rental
 * changes, inside the booth form; the dialog (CustomExpenseDialog) is rendered
 * after that form, so its fields never take part in the booth form's validation.
 */
function CustomExpenses({
  assignment,
  expenses,
  run,
  error,
  onAdd,
}: {
  assignment: SpaceAssignment;
  expenses: CustomExpense[];
  run: Run;
  error?: AppError | null;
  onAdd: () => void;
}) {
  const { busy, failed, setFailed, send } = useCustomExpenseCommand(run);
  return (
    <div className="assignment-custom-expenses">
      {expenses.length > 0 && (
        <FarmstandTable
          label={`Custom expenses for booth ${assignment.spaceSnapshot.label}`}
          headings={['Expense', 'Amount', '']}
          className="assignment-custom-expenses-table"
        >
          {expenses.map((expense) => (
            <tr key={expense.unitId}>
              <th scope="row">{expense.description}</th>
              <td>{moneyLabel(expense.amountMinor, expense.currency)}</td>
              <td>
                {/* On an issued invoice it can only change through that invoice. */}
                {!expense.invoiceId && (
                  <IconButton
                    type="button"
                    icon="trash"
                    variant="destructive-outline"
                    size="compact"
                    label={`Remove ${expense.description}`}
                    disabled={busy}
                    onClick={() =>
                      void send('REMOVE_CUSTOM_EXPENSE', {
                        unitId: expense.unitId,
                      })
                    }
                  />
                )}
              </td>
            </tr>
          ))}
        </FarmstandTable>
      )}
      {failed && error && <Alert severity="error">{error.message}</Alert>}
      <Button
        type="button"
        variant="secondary"
        size="compact"
        disabled={busy}
        onClick={() => {
          setFailed(false);
          onAdd();
        }}
      >
        Add custom expense
      </Button>
    </div>
  );
}

function CustomExpenseDialog({
  assignment,
  currency,
  run,
  error,
  open,
  onClose,
}: {
  assignment: SpaceAssignment;
  currency: string;
  run: Run;
  error?: AppError | null;
  open: boolean;
  onClose: () => void;
}) {
  const [description, setDescription] = useState('');
  const [amountMinor, setAmountMinor] = useState(0);
  const [reason, setReason] = useState('');
  const [invalid, setInvalid] = useState('');
  const { busy, failed, setFailed, send } = useCustomExpenseCommand(run);
  const formId = `custom-expense-${assignment.id}`;
  // Each opening starts without the previous attempt's messages.
  useEffect(() => {
    if (!open) return;
    setInvalid('');
    setFailed(false);
  }, [open, setFailed]);
  async function add() {
    const text = description.trim(),
      why = reason.trim();
    if (text.length < 3 || text.length > 120)
      return setInvalid('Enter a description of 3 to 120 characters.');
    if (!(amountMinor > 0)) return setInvalid('Enter an amount above zero.');
    if (why.length < 5)
      return setInvalid('Enter a reason of at least 5 characters.');
    setInvalid('');
    if (
      await send('ADD_CUSTOM_EXPENSE', {
        assignmentId: assignment.id,
        description: text,
        amountMinor,
        reason: why,
      })
    ) {
      onClose();
      setDescription('');
      setAmountMinor(0);
      setReason('');
    }
  }
  return (
    <Dialog
      open={open}
      title="Add custom expense"
      size="standard"
      className="farmstand-controls"
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={busy}>
            Add custom expense
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <p>
          Custom expenses go on the vendor’s draft invoice for this market date.
          Under Automatic payments they are outside the vendor’s accepted terms,
          so the vendor owner must approve each one before their saved card is
          charged: request approval from the draft invoice. Each custom expense
          is approved for this date only.
        </p>
        <p>
          For {assignment.businessSnapshot.businessName}, booth{' '}
          {assignment.spaceSnapshot.label}.
        </p>
        <Field id={`${formId}-description`} label="Description">
          <Input
            id={`${formId}-description`}
            required
            minLength={3}
            maxLength={120}
            value={description}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Control label="Amount">
          {(id) => (
            <MinorPriceInput
              id={id}
              currency={currency}
              valueMinor={amountMinor}
              disabled={busy}
              onMinorChange={setAmountMinor}
            />
          )}
        </Control>
        <Field id={`${formId}-reason`} label="Reason shown to the vendor">
          <Textarea
            id={`${formId}-reason`}
            required
            minLength={5}
            maxLength={1000}
            value={reason}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {invalid && <Alert severity="error">{invalid}</Alert>}
        {failed && error && <Alert severity="error">{error.message}</Alert>}
      </form>
    </Dialog>
  );
}
