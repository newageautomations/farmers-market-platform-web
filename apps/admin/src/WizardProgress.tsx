import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { UtilityIcon } from '@market/ui';
import './vendor/loyalty-reward-wizard.css';

/**
 * Step caption and numbered progress list, extracted from the loyalty reward
 * wizard so other multi-step dialogs share the same presentation. Callers
 * own the current step, validation and submission. Render inside an element
 * carrying the `reward-wizard` class, which supplies the border tokens.
 */
export function WizardProgress({
  steps,
  step,
  label,
}: {
  steps: readonly string[];
  step: number;
  label: string;
}) {
  return (
    <>
      <p className="reward-step-caption" role="status">
        Step {step + 1} of {steps.length} · {steps[step]}
      </p>
      <ol
        className="reward-progress"
        aria-label={label}
        style={{ ['--wizard-steps' as string]: steps.length }}
      >
        {steps.map((name, index) => (
          <li
            key={name}
            aria-current={index === step ? 'step' : undefined}
            data-complete={index < step}
          >
            <span className="reward-step-number" aria-hidden="true">
              {index < step ? <UtilityIcon name="check" /> : index + 1}
            </span>
            <span>{name}</span>
            {index < step && <span className="sr-only">Completed</span>}
          </li>
        ))}
      </ol>
    </>
  );
}

function findHeightEasingDialog(root: RefObject<HTMLElement | null>) {
  return root.current?.closest<HTMLElement>('dialog, [data-height-ease]');
}

/**
 * Animates the enclosing dialog's size between wizard stages. Call
 * `capture()` immediately before changing stage; the effect then eases from
 * the captured height (and width, when a stage changes the dialog's width) to
 * the new one (reduced motion jumps directly).
 */
export function useWizardDialogHeight(
  root: RefObject<HTMLElement | null>,
  stage: unknown,
) {
  const size = useRef<{ height: number; width: number } | null>(null);
  useLayoutEffect(() => {
    // Dialogs, or an inline container that opts in (a side panel).
    const dialog = findHeightEasingDialog(root);
    if (!dialog) return;
    const box = dialog.getBoundingClientRect();
    // A dialog that is not shown yet measures 0×0 (the wizard's effects run
    // before Dialog's showModal, and StrictMode replays them). Never ease from
    // or toward an empty box: that grew every wizard from nothing on open,
    // squeezing the content so a scrollbar flashed mid-animation.
    const target =
      box.width && box.height ? { height: box.height, width: box.width } : null;
    const previous = size.current;
    size.current = target;
    if (previous == null || target == null) return;
    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    )?.matches;
    const widthChanged = previous.width !== target.width;
    const frame = (s: { height: number; width: number }) => ({
      height: `${s.height}px`,
      ...(widthChanged ? { width: `${s.width}px` } : {}),
    });
    const animation =
      (previous.height !== target.height || widthChanged) && !reduced
        ? dialog.animate([frame(previous), frame(target)], {
            duration: 300,
            easing: 'cubic-bezier(.22,1,.36,1)',
          })
        : undefined;
    return () => {
      animation?.cancel();
    };
  }, [root, stage]);
  return useCallback(() => {
    const box = findHeightEasingDialog(root)?.getBoundingClientRect();
    size.current =
      box?.width && box.height
        ? { height: box.height, width: box.width }
        : null;
  }, [root]);
}
