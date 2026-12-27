import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { FarmstandIcon, FarmstandPanel } from '@market/ui/farmstand';
import { useDashboardPhone } from '../market/mobile';
import { SettingsPanel } from './SettingsPanel';

const CollapseContext = createContext(false);

/**
 * Turns the Settings sections below it into collapsed dropdowns on a phone.
 * Settings enables it for the Vendor and Market Manager dashboards only.
 */
export function SettingsSectionsProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const phone = useDashboardPhone();
  return (
    <CollapseContext.Provider value={enabled && phone}>
      {children}
    </CollapseContext.Provider>
  );
}

/**
 * One section of a Settings view. On desktop and tablets, and anywhere
 * outside `SettingsSectionsProvider`, it is exactly the shared
 * `SettingsPanel`. On a Vendor or Market Manager phone the same card is a
 * dropdown: its heading (icon and title) is the toggle and the body opens
 * with the DDN-03 `.ui-disclosure` animation. Sections start collapsed
 * unless `defaultOpen` is set. The body stays mounted while closed, so
 * unsaved form values survive a collapse.
 *
 * Why a local wrapper: `SettingsPanel` renders a fixed header and body with
 * no slot for a toggle, and it is shared with pages (Documents, Market Day,
 * Email and others) that must not collapse. This composes the same
 * `FarmstandPanel`, icon tile and `settings-panel-*` classes around the
 * shared native disclosure; it adds no new primitive.
 */
export function SettingsSection({
  defaultOpen = false,
  ...panel
}: ComponentProps<typeof SettingsPanel> & {
  /** Phones: start expanded (for a view with a single section). */
  defaultOpen?: boolean;
}) {
  const collapse = useContext(CollapseContext);
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  if (!collapse) return <SettingsPanel {...panel} />;
  const {
    icon,
    media,
    title,
    description,
    className = '',
    module,
    actions,
    children,
  } = panel;
  return (
    <FarmstandPanel
      as="section"
      className={`settings-panel settings-section ${className}`.trim()}
      aria-labelledby={id}
    >
      <details
        className="ui-disclosure settings-section-disclosure"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="settings-panel-heading">
          {media ?? (
            <span className="markets-stat-icon">
              <FarmstandIcon name={icon} />
            </span>
          )}
          <h2 id={id}>{title}</h2>
        </summary>
        <div
          className={`settings-panel-body farmstand-controls ${module ?? ''}`.trim()}
        >
          {description && (
            <p className="settings-note settings-section-description">
              {description}
            </p>
          )}
          {actions && <div className="settings-panel-actions">{actions}</div>}
          {children}
        </div>
      </details>
    </FarmstandPanel>
  );
}
