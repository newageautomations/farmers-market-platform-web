import { useEffect, useState, type JSX } from 'react';
import './assistant-status.css';

export type AssistantStatusTone = 'thinking' | 'writing' | 'tool' | 'stopping';

export interface AssistantStatusProps {
  state: 'processing' | 'complete';
  title: string;
  subtitle?: string;
  /** Short right-aligned text, for example an elapsed time. Not announced. */
  meta?: string;
  tone?: AssistantStatusTone;
  className?: string;
}

/** Cross-fade length for outgoing content; matches the CSS keyframes. */
const SWAP_MS = 220;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

interface Snapshot {
  state: AssistantStatusProps['state'];
  title: string;
  subtitle?: string;
  meta?: string;
  tone: AssistantStatusTone;
}

interface Outgoing {
  snap: Snapshot;
  /** 'state' cross-fades the whole content; 'title' rolls only the title line. */
  kind: 'state' | 'title';
}

function motionAllowed(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia(REDUCED_MOTION).matches
  );
}

/** True only when the browser can report the preference and it allows motion. */
function useMotionAllowed(): boolean {
  const [allowed, setAllowed] = useState(motionAllowed);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(REDUCED_MOTION);
    const update = () => setAllowed(!query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return allowed;
}

function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return (
    a.state === b.state &&
    a.title === b.title &&
    a.subtitle === b.subtitle &&
    a.meta === b.meta &&
    a.tone === b.tone
  );
}

function SparkleGlyph(): JSX.Element {
  return (
    <svg className="assistant-status-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 2.5c.6 5.2 4.3 8.9 9.5 9.5-5.2.6-8.9 4.3-9.5 9.5-.6-5.2-4.3-8.9-9.5-9.5 5.2-.6 8.9-4.3 9.5-9.5Z"
      />
    </svg>
  );
}

function ToolGlyph(): JSX.Element {
  return (
    <svg className="assistant-status-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="7" height="7" rx="2" fill="currentColor" />
      <rect x="13" y="4" width="7" height="7" rx="2" fill="currentColor" opacity="0.55" />
      <rect x="4" y="13" width="7" height="7" rx="2" fill="currentColor" opacity="0.55" />
      <rect x="13" y="13" width="7" height="7" rx="2" fill="currentColor" />
    </svg>
  );
}

interface LayerProps {
  snap: Snapshot;
  phase: 'enter' | 'leave' | 'idle';
  /** Previous title while it rolls out above the new one. */
  titleOut?: string;
  titleKey: number;
}

function StatusLayer({ snap, phase, titleOut, titleKey }: LayerProps): JSX.Element {
  const className = `assistant-status-layer assistant-status-layer-${snap.state}${
    phase === 'idle' ? '' : ` assistant-status-${phase}`
  }`;
  const title = (
    <span className="assistant-status-title">
      {titleOut === undefined ? null : (
        <span className="assistant-status-title-text assistant-status-title-out">{titleOut}</span>
      )}
      <span
        key={titleKey}
        className={`assistant-status-title-text${titleOut === undefined ? '' : ' assistant-status-title-in'}`}
      >
        {snap.title}
      </span>
    </span>
  );
  const subtitle = snap.subtitle ? <span className="assistant-status-subtitle">{snap.subtitle}</span> : null;

  if (snap.state === 'complete') {
    return (
      <div className={className} aria-hidden="true">
        <span className="assistant-status-done">
          <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
            <path className="assistant-status-check" d="M10 16.5l4.2 4.2L22.5 12" pathLength={1} />
          </svg>
        </span>
        <span className="assistant-status-text">
          {title}
          {subtitle}
        </span>
      </div>
    );
  }

  return (
    <div className={className} aria-hidden="true">
      <span className="assistant-status-orb">
        <svg className="assistant-status-ring" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
          <circle className="assistant-status-ring-track" cx="20" cy="20" r="18.5" />
          <circle className="assistant-status-ring-arc" cx="20" cy="20" r="18.5" pathLength={100} />
        </svg>
        {snap.tone === 'tool' ? <ToolGlyph /> : <SparkleGlyph />}
      </span>
      <span className="assistant-status-text">
        {title}
        {subtitle}
        <span className="assistant-status-bar">
          {snap.tone === 'tool' ? (
            <>
              <span className="assistant-status-block" />
              <span className="assistant-status-block" />
              <span className="assistant-status-block" />
            </>
          ) : (
            <span className="assistant-status-segment" />
          )}
        </span>
      </span>
      {snap.meta ? <span className="assistant-status-meta">{snap.meta}</span> : null}
    </div>
  );
}

export function AssistantStatus(props: AssistantStatusProps): JSX.Element {
  const { state, title, subtitle, meta, tone = 'thinking', className } = props;
  const motion = useMotionAllowed();
  const snap: Snapshot = { state, title, subtitle, meta, tone };

  // Previous-props pattern: detect changes during render so the outgoing content
  // is painted in the same frame as the incoming content (no flash).
  const [prev, setPrev] = useState<Snapshot>(snap);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [swapKey, setSwapKey] = useState(0);
  if (!sameSnapshot(prev, snap)) {
    setPrev(snap);
    const stateChanged = prev.state !== state;
    const titleRolled = !stateChanged && state === 'processing' && prev.title !== title;
    if (motion && (stateChanged || titleRolled)) {
      setOutgoing({ snap: prev, kind: stateChanged ? 'state' : 'title' });
      setSwapKey((key) => key + 1);
    }
  }

  useEffect(() => {
    if (!outgoing) return undefined;
    const timer = window.setTimeout(() => setOutgoing(null), SWAP_MS);
    return () => window.clearTimeout(timer);
  }, [outgoing]);

  const announcement = subtitle ? `${title}. ${subtitle}` : title;
  const stateSwap = outgoing?.kind === 'state' ? outgoing : null;
  const titleOut = outgoing?.kind === 'title' ? outgoing.snap.title : undefined;

  return (
    <div
      className={`assistant-status${className ? ` ${className}` : ''}`}
      data-state={state}
      data-tone={tone}
      data-motion={motion ? 'on' : 'off'}
    >
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      {stateSwap ? (
        <StatusLayer key={`leave-${swapKey}`} snap={stateSwap.snap} phase="leave" titleKey={-1} />
      ) : null}
      <StatusLayer
        key={state}
        snap={snap}
        phase={stateSwap ? 'enter' : 'idle'}
        titleOut={titleOut}
        titleKey={swapKey}
      />
    </div>
  );
}
