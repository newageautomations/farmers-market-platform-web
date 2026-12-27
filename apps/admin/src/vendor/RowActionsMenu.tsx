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
    // On a phone the row is a card (`.ui-record-row`) whose click-capture
    // opens the record sheet for any tap that is not on a button or link.
    // The trigger is a `summary`, so its tap opened the sheet over the menu.
    // Keep that tap for the menu; its native toggle still runs.
    const trigger = (event: MouseEvent) => {
      const summary = root.current?.querySelector('summary');
      if (
        event.target instanceof Node &&
        summary?.contains(event.target) &&
        summary.closest('.ui-record-row')
      )
        event.stopPropagation();
    };
    document.addEventListener('click', trigger, true);
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', scroll);
    return () => {
      document.removeEventListener('click', trigger, true);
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
        // Touch browsers and Safari do not focus a tapped button, so focus
        // leaves to nothing just before a menu item's click. Close only when
        // focus moves to another element; a tap elsewhere closes the menu
        // through the pointer listener above.
        if (
          event.relatedTarget instanceof Node &&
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
          // A transformed or filtered ancestor (a sheet, an animated card)
          // becomes the containing block of the fixed menu. Measure where
          // that block starts so the menu still lands under its trigger.
          let originLeft = 0;
          let originTop = 0;
          if (menu) {
            const { style } = menu;
            const previous = [style.animation, style.left, style.top];
            style.animation = 'none';
            style.left = '0px';
            style.top = '0px';
            const origin = menu.getBoundingClientRect();
            originLeft = origin.left;
            originTop = origin.top;
            [style.animation, style.left, style.top] = previous as [
              string,
              string,
              string,
            ];
          }
          const left = Math.max(
            8,
            Math.min(window.innerWidth - width - 8, rect.right - width),
          );
          const top = Math.max(
            8,
            rect.bottom + 8 + height > window.innerHeight
              ? rect.top - height - 8
              : rect.bottom + 8,
          );
          setPosition({
            '--reward-menu-left': `${left - originLeft}px`,
            '--reward-menu-top': `${top - originTop}px`,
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
