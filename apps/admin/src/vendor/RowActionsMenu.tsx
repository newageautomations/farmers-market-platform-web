import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Dropdown, UtilityIcon } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import './row-actions-menu.css';

export type RowAction = {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
};

/**
 * Compact "Actions" menu for a table row, extracted from the loyalty rewards
 * table so other vendor tables share it. The trigger shows "Actions" and
 * names the record for screen readers; the menu is fixed-positioned so the
 * table's scroll container cannot clip it. Composes the shared Dropdown.
 */
export function RowActionsMenu({
  name,
  items,
}: {
  name: string;
  items: readonly RowAction[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const close = useCallback((restoreFocus = false) => {
    const details = root.current?.querySelector('details');
    if (details?.open) {
      details.open = false;
      if (restoreFocus) root.current?.querySelector('summary')?.focus();
    }
  }, []);
  useEffect(() => {
    const pointer = (event: PointerEvent) => {
      if (
        !(event.target instanceof Node) ||
        !root.current?.contains(event.target)
      )
        close();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    const scroll = (event: Event) => {
      if (
        !(event.target instanceof Node) ||
        !root.current?.contains(event.target)
      )
        close();
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', scroll);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', scroll);
    };
  }, [close]);
  return (
    <div
      ref={root}
      className="reward-actions"
      style={position}
      onBlur={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          close();
      }}
    >
      <Dropdown
        onToggle={(event) => {
          if (!event.currentTarget.open) return;
          const rect = root.current!.getBoundingClientRect();
          const menu = event.currentTarget.querySelector<HTMLElement>(
            '.ui-disclosure-content',
          );
          const width = menu?.offsetWidth ?? 180;
          const height = menu?.offsetHeight ?? 180;
          setPosition({
            '--reward-menu-left': `${Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width))}px`,
            '--reward-menu-top': `${Math.max(8, rect.bottom + 8 + height > window.innerHeight ? rect.top - height - 8 : rect.bottom + 8)}px`,
          } as CSSProperties);
        }}
        label={
          <>
            <span aria-hidden="true">Actions</span>
            <span className="sr-only">Actions for {name}</span>
            <UtilityIcon name="chevron-down" />
          </>
        }
      >
        {items.map((item) => (
          <FarmstandButton
            key={item.label}
            variant="tertiary"
            disabled={item.disabled}
            onClick={() => {
              close(true);
              item.onSelect();
            }}
          >
            {item.icon}
            {item.label}
          </FarmstandButton>
        ))}
      </Dropdown>
    </div>
  );
}
