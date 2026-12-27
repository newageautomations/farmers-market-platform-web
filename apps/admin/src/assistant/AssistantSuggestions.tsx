import { useEffect, useId, useRef, useState } from 'react';
import { FarmstandButton } from '@market/ui/farmstand';

/**
 * The Assistant page's empty state: one suggested question at a time, from eight for the
 * workspace's role. With motion allowed the suggestion changes every few seconds (cross-fade),
 * pausing while it is hovered or holds focus; with reduced motion one is picked per visit and
 * stays. "Another suggestion" always steps by hand. Choosing a suggestion hands its text to the
 * caller, which puts it in the composer (nothing is sent).
 *
 * Every prompt names something the assistant can do today (see the tool registry in the API
 * repository): reads of the workspace's own records, guidance, and changes that wait for approval.
 *
 * Why new: no shared rotating-prompt component exists. It composes FarmstandButton; only the
 * stacking and fade are new (assistant.css).
 */
export const assistantSuggestions = {
  vendor: [
    'Which of my products are running low on stock?',
    'Create a draft product called "Heirloom tomatoes"',
    'Which orders have I not fulfilled yet?',
    'Which orders are waiting for pickup?',
    'Who ordered from me most recently?',
    'How do I put a product on sale?',
    'Which markets am I a member of, and when is my next market date?',
    'How did my sales do last month?',
  ],
  market: [
    'Which vendors have overdue booth invoices?',
    'Which vendor applications are waiting for my review?',
    'How do I accept a vendor application?',
    'Which booths are still open for the next market date?',
    'When are my next market dates?',
    'Which vendors were absent at the last market?',
    'Draft an email to my vendors about the next market',
    'Which vendors have documents that expire soon?',
  ],
} as const;
/** Without a known role (never on the Assistant page's own routes), questions that suit both. */
const sharedSuggestions = [
  'What can you help me with?',
  'Who is on my team, and what can they do?',
  'What is in my inbox?',
  'How many email credits do I have left?',
  'Which workspaces can I open?',
  'How do I invite a team member?',
  'What does my dashboard show?',
  'Which email templates do I have?',
] as const;

const rotateMs = 5000;
const fadeMs = 400;

function motionAllowed() {
  return (
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function AssistantSuggestions({
  kind,
  onPick,
}: {
  kind: 'market' | 'vendor' | null;
  onPick: (text: string) => void;
}) {
  const list = kind ? assistantSuggestions[kind] : sharedSuggestions;
  const [motion] = useState(motionAllowed);
  // One picked per visit; rotation (when allowed) continues from it.
  const [shown, setShown] = useState(() => ({
    index: Math.floor(Math.random() * list.length),
    previous: null as number | null,
  }));
  const [paused, setPaused] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const next = () =>
    setShown((current) => ({
      index: (current.index + 1) % list.length,
      previous: current.index,
    }));

  useEffect(() => {
    if (!motion || paused) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) next();
    }, rotateMs);
    return () => window.clearInterval(timer);
    // `next` only uses the state setter and the fixed list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, paused, list]);
  // The outgoing suggestion leaves the page once it has faded.
  useEffect(() => {
    if (shown.previous === null) return;
    const timer = window.setTimeout(
      () => setShown((current) => ({ ...current, previous: null })),
      motion ? fadeMs : 0,
    );
    return () => window.clearTimeout(timer);
  }, [shown, motion]);

  const text = list[shown.index % list.length]!;
  return (
    <div className="assistant-suggestions">
      <p className="assistant-muted" id={labelId}>
        Try asking
      </p>
      <div
        ref={stage}
        className="assistant-suggestion-stage"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() =>
          setPaused(stage.current?.contains(document.activeElement) ?? false)
        }
        onFocus={() => setPaused(true)}
        onBlur={(event) => {
          const to = event.relatedTarget;
          if (!(to instanceof Node && event.currentTarget.contains(to)))
            setPaused(false);
        }}
      >
        <FarmstandButton
          // One button for every suggestion, so keyboard focus survives the change.
          variant="secondary"
          className="assistant-suggestion"
          aria-describedby={labelId}
          onClick={() => onPick(text)}
        >
          <span className="assistant-suggestion-stack">
            {shown.previous !== null && motion && (
              <span
                key={`out:${shown.previous}`}
                className="assistant-suggestion-out"
                aria-hidden="true"
              >
                {list[shown.previous]}
              </span>
            )}
            <span key={shown.index} className="assistant-suggestion-text">
              {text}
            </span>
          </span>
        </FarmstandButton>
      </div>
      <FarmstandButton
        variant="tertiary"
        size="compact"
        className="assistant-suggestion-next"
        onClick={next}
      >
        Another suggestion
      </FarmstandButton>
    </div>
  );
}
