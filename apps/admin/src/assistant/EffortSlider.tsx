import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import './effort-slider.css';

export interface EffortSliderProps {
  /** Accessible name of the slider, e.g. "Reasoning effort". */
  label: string;
  /** Ordered levels, fastest first. */
  levels: readonly { value: string; label: string }[];
  /** Committed value; undefined or unknown shows the first level visually and sets aria-valuetext to "Not chosen". */
  value: string | undefined;
  onChange: (value: string) => void;
  /** Level that gets the taller tick and the "Recommended" caption. */
  recommended?: string;
  disabled?: boolean;
  /** id of an element describing the control. */
  describedBy?: string;
  className?: string;
  /**
   * Gives the last level its signature effect: a dot-lattice light trail behind the thumb, an
   * arrival burst (sparks, rings, flashes) when the thumb lands on it, and a lit state. Decorative.
   */
  showcaseLast?: boolean;
  /** Visible heading in the card's header row. Default "Effort". */
  title?: string;
  /** Captions at the two ends of the track, first then last. Default ["Faster", "Smarter"]. */
  ends?: readonly [string, string];
  /**
   * The header's help button (`title` is its accessible name) and the note it shows. Defaults to
   * the effort help; null hides the button and the note.
   */
  help?: { title: string; body: ReactNode } | null;
  /** Caption under the `recommended` tick. Default "Recommended"; null hides it. */
  recommendedCaption?: string | null;
}

const effortHelp = {
  title: 'About effort',
  body: 'Higher effort thinks longer before answering and may use more credits.',
};
const effortEnds = ['Faster', 'Smarter'] as const;

const THUMB_WIDTH = 16;
const STIFFNESS = 700;
const DAMPING = 34; // damping ratio ~0.64: a small, quick overshoot
const ROLL_TIMING: KeyframeAnimationOptions = { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' };
const ROLL_REST: Keyframe = { transform: 'rotateX(0deg)', opacity: 1, filter: 'blur(0px)' };
const rollTilt = (deg: number): Keyframe => ({ transform: `rotateX(${deg}deg)`, opacity: 0, filter: 'blur(2px)' });

function motionAllowed(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const fractionOf = (index: number, n: number) => (n > 1 ? index / (n - 1) : 0);
const nearestIndex = (fraction: number, n: number) => (n > 1 ? Math.round(fraction * (n - 1)) : 0);

/* ---- Last-level showcase (decorative canvases and one-shot animations) ---- */

const DOT_PITCH = 3.5;
const DOT_SIZE = 1.5;
/** How far the effects canvas extends past the track on each side, in CSS px. */
const FX_X = 32;
const FX_Y = 40;
const GROW_S = 0.6;
const RETRACT_S = 0.35;
/** Within this many level steps of the last stop, the thumb counts as landed. */
const LANDED = 0.12;
const BURST_GLOW_MS = 280;
const BURST_WINDOW_MS = 1500;
const STREAK_MS = 420;
const SPARKS = 110;
const SPARKS_ALONG_TRAIL = 78;

type Rgb = [number, number, number];
interface Palette {
  accent: Rgb;
  glint: Rgb;
  grey: Rgb;
}
interface Dot {
  x: number;
  y: number;
  density: number;
  jitter: number;
  phase: number;
  speed: number;
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  heat: number;
}
interface ShowcaseElements {
  root: HTMLElement;
  track: HTMLElement;
  dots: HTMLCanvasElement;
  fx: HTMLCanvasElement;
  probe: HTMLElement;
  knob: HTMLElement | null;
  flash: HTMLElement | null;
  rings: (HTMLElement | null)[];
  roll: HTMLElement | null;
}

const fract = (x: number) => x - Math.floor(x);
const hash = (seed: number) => fract(Math.sin(seed * 127.1) * 43758.5453);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const rgbCss = (c: Rgb, alpha = 1) =>
  `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${clamp01(alpha).toFixed(3)})`;

/** Parses computed colors: `rgb(r, g, b)`, `rgb(r g b)`, `color(srgb r g b)` and `#rrggbb`. */
function parseColor(value: string): Rgb | null {
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(value);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const srgb = /^color\(\s*srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)/i.exec(value);
  if (srgb) return [1, 2, 3].map((i) => Math.min(255, Math.max(0, Number(srgb[i]) * 255))) as Rgb;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(value);
  if (hex) return [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16), parseInt(hex[3]!, 16)];
  return null;
}

/** Resolves the dashboard palette tokens to numbers through a hidden probe inside the slider. */
function resolvePalette(probe: HTMLElement): Palette | null {
  const read = (color: string) => {
    probe.style.color = '';
    probe.style.color = color;
    return parseColor(getComputedStyle(probe).color);
  };
  const accent =
    read('var(--brand-primary)') ?? read('color-mix(in srgb, var(--brand-primary) 100%, var(--brand-surface))');
  const glint = read('color-mix(in srgb, var(--brand-primary) 35%, var(--brand-surface))');
  const grey = read('color-mix(in srgb, var(--brand-muted) 67%, var(--brand-surface))');
  return accent && glint && grey ? { accent, glint, grey } : null;
}

/**
 * Drives the last level's trail and arrival burst. It only touches the elements it is given and
 * reads the thumb position and spring target through `readPos`/`readTarget`. Canvases are used only where `matchMedia` exists
 * (real browsers), so jsdom never calls the unimplemented canvas API.
 */
function createShowcase(readPos: () => number, readTarget: () => number) {
  let els: ShowcaseElements | null = null;
  let palette: Palette | null = null;
  let dotsCtx: CanvasRenderingContext2D | null = null;
  let fxCtx: CanvasRenderingContext2D | null = null;
  let observer: ResizeObserver | null = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let dots: Dot[] = [];
  let sparks: Spark[] = [];
  let ultra = 0;
  let growing = false;
  let prevOn = false;
  let fresh = true;
  let burstAt = -Infinity;
  let raf: number | null = null;
  let last = 0;
  let lastShown = false;
  let dragging = false;
  let n = 0;

  const animated = () => motionAllowed() && typeof requestAnimationFrame === 'function';
  const landed = (fraction: number) => fraction * (n - 1) >= n - 1 - LANDED;
  // Once on, it stays on while the thumb is still headed for the last stop (e.g. a drag released
  // short of it springs on), so the arrival fires once.
  // While dragging, the thumb's own nearest stop counts (a press glides there on the spring first).
  const isOn = () =>
    lastShown &&
    ((dragging && readPos() * (n - 1) >= n - 1.5) || landed(readPos()) || (prevOn && landed(readTarget())));
  const thumbCenter = () => THUMB_WIDTH / 2 + Math.max(0, width - THUMB_WIDTH) * clamp01(readPos());
  const setLit = (on: boolean) => els?.root.toggleAttribute('data-lit', on);

  function measure() {
    if (!els) return;
    width = els.track.clientWidth;
    height = els.track.clientHeight;
    dpr = window.devicePixelRatio || 1;
    const size = (canvas: HTMLCanvasElement, w: number, h: number) => {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    };
    size(els.dots, width, height);
    size(els.fx, width + 2 * FX_X, height + 2 * FX_Y);
    const cols = Math.max(0, Math.floor((width - 4) / DOT_PITCH));
    const rows = Math.max(0, Math.floor((height - 4) / DOT_PITCH));
    const x0 = (width - (cols - 1) * DOT_PITCH) / 2;
    const y0 = (height - (rows - 1) * DOT_PITCH) / 2;
    dots = [];
    for (let c = 0; c < cols; c++)
      for (let r = 0; r < rows; r++) {
        const seed = c * 31 + r * 7 + 1;
        dots.push({
          x: x0 + c * DOT_PITCH,
          y: y0 + r * DOT_PITCH,
          density: hash(seed),
          jitter: hash(seed + 1.37),
          phase: hash(seed + 2.71) * Math.PI * 2,
          speed: 2 + hash(seed + 4.13) * 5,
        });
      }
  }

  function drawTrail(now: number, motion: boolean) {
    const ctx = dotsCtx;
    if (!ctx || !palette) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    const growth = motion ? easeOutCubic(ultra) : ultra;
    if (growth <= 0 || width <= 0) return;
    const { accent, glint, grey } = palette;
    const t = now / 1000;
    const start = thumbCenter() - 8;
    const length = width * 0.75;
    const sinceBurst = now - burstAt;
    const burstGlow = motion && sinceBurst >= 0 && sinceBurst < BURST_WINDOW_MS ? Math.exp(-sinceBurst / BURST_GLOW_MS) : 0;

    // Soft bloom behind the dots.
    const bloom = ctx.createLinearGradient(start, 0, start - length, 0);
    bloom.addColorStop(0, rgbCss(accent, 0.26 * smoothstep(0, 0.35, growth)));
    bloom.addColorStop(1, rgbCss(accent, 0));
    ctx.fillStyle = bloom;
    ctx.fillRect(start - length, 0, length, height);

    const p1 = (t * 0.48) % 1.3;
    const p2 = (t * 0.48 + 0.62) % 1.3;
    const sigma2 = 2 * 0.045 * 0.045;
    for (const dot of dots) {
      const d = (start - dot.x) / length;
      if (d < 0 || d > 1) continue;
      const threshold = d * 0.82 + dot.jitter * 0.18;
      const appear = clamp01((growth - threshold) / 0.07);
      if (appear <= 0) continue;
      const pulse = motion
        ? Math.min(1, Math.exp(-((d - p1) ** 2) / sigma2) + Math.exp(-((d - p2) ** 2) / sigma2)) *
          smoothstep(0.55, 1, growth) *
          (1 - d * 0.35)
        : 0;
      if (dot.density > 0.9 - 0.8 * d ** 0.85 + pulse * 0.25 + burstGlow * 0.75) continue;
      let alpha = 0.95 - 0.68 * d;
      const tint = 1 - smoothstep(0.2, 1, d) * 0.85;
      let white = 0;
      if (motion && growing) {
        const flash = Math.exp(-(growth - threshold) / 0.05) * (1 - smoothstep(0.9, 1, growth));
        alpha += flash * 0.5;
        white += flash * 0.7;
      }
      if (motion) alpha *= 0.66 + 0.34 * Math.sin(t * dot.speed + dot.phase);
      alpha += pulse * 0.6 + burstGlow * 0.7;
      white += pulse * 0.55 + burstGlow * 0.55;
      alpha = clamp01(alpha * appear * (1 - smoothstep(0.82, 1, d) * 0.6));
      if (alpha < 0.02) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = rgbCss(mixRgb(mixRgb(grey, accent, tint), glint, clamp01(white)));
      ctx.fillRect(dot.x - DOT_SIZE / 2, dot.y - DOT_SIZE / 2, DOT_SIZE, DOT_SIZE);
    }
    ctx.globalAlpha = 1;
  }

  function drawEffects(now: number, dt: number) {
    const ctx = fxCtx;
    if (!ctx) return;
    const w = width + 2 * FX_X;
    const h = height + 2 * FX_Y;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    if (!palette) return;
    const { accent, glint } = palette;
    const cx = thumbCenter() + FX_X;
    const cy = height / 2 + FX_Y;

    // Shock streak: a beam from the thumb along the trail.
    const k = (now - burstAt) / STREAK_MS;
    if (k >= 0 && k < 1) {
      const reach = easeOutCubic(k * 1.6) * width * 0.9;
      const thick = 3 + 8 * (1 - k);
      if (reach > 0) {
        const beam = ctx.createLinearGradient(cx, 0, cx - reach, 0);
        beam.addColorStop(0, rgbCss(glint, 0.55 * (1 - k)));
        beam.addColorStop(0.35, rgbCss(accent, 0.35 * (1 - k)));
        beam.addColorStop(1, rgbCss(accent, 0));
        ctx.fillStyle = beam;
        ctx.fillRect(cx - reach, cy - thick / 2, reach, thick);
      }
    }

    // Sparks.
    const drag = Math.exp(-dt * 3.4);
    sparks = sparks.filter((spark) => {
      spark.age += dt;
      if (spark.age >= spark.life) return false;
      spark.vx *= drag;
      spark.vy *= drag;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      const color = spark.age < 0.12 ? glint : mixRgb(accent, glint, spark.heat);
      ctx.globalAlpha = (1 - spark.age / spark.life) ** 1.3;
      ctx.fillStyle = rgbCss(color);
      ctx.fillRect(spark.x - spark.size / 2, spark.y - spark.size / 2, spark.size, spark.size);
      return true;
    });
    ctx.globalAlpha = 1;
  }

  function arrive(now: number) {
    burstAt = now;
    if (!els) return;
    const cx = thumbCenter() + FX_X;
    const cy = height / 2 + FX_Y;
    sparks = [];
    for (let i = 0; i < SPARKS; i++) {
      const along = i < SPARKS_ALONG_TRAIL;
      const angle = along ? Math.PI + (Math.random() * 2 - 1) * 0.65 : Math.random() * Math.PI * 2;
      const speed = along ? 160 + Math.random() * 520 : 70 + Math.random() * 230;
      sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * (along ? 0.75 : 1),
        age: 0,
        life: 0.45 + Math.random() * 0.75,
        size: Math.random() < 0.25 ? 2.5 : 1.5,
        heat: Math.random(),
      });
    }
    const play = (el: HTMLElement | null, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      if (el && typeof el.animate === 'function') el.animate(keyframes, options);
    };
    play(
      els.flash,
      [
        { transform: 'scale(0.3)', opacity: 1 },
        { transform: 'scale(1.9)', opacity: 0 },
      ],
      { duration: 550, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
    );
    const ringTimings = [
      { duration: 900, delay: 80 },
      { duration: 1050, delay: 180 },
      { duration: 750, delay: 0 },
    ];
    els.rings.forEach((ring, i) =>
      play(
        ring,
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(4.2, 2.8)', opacity: 0 },
        ],
        { ...ringTimings[i], easing: 'cubic-bezier(0.15, 0.6, 0.3, 1)' },
      ),
    );
    play(
      els.knob,
      [{ transform: 'scale(0.82)' }, { transform: 'scale(1.28, 1.16)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: 550, easing: 'ease-out' },
    );
    if (palette) {
      const style = getComputedStyle(els.root);
      const baseShadow = style.boxShadow && style.boxShadow !== 'none' ? `, ${style.boxShadow}` : '';
      const { accent } = palette;
      const glow = (a: number) =>
        `0 0 0 1px ${rgbCss(accent, 0.6 * a)}, 0 0 22px ${rgbCss(accent, 0.45 * a)}${baseShadow}`;
      play(
        els.root,
        [
          { borderColor: rgbCss(accent), boxShadow: glow(1) },
          { borderColor: style.borderTopColor, boxShadow: glow(0) },
        ],
        { duration: 1000, easing: 'ease-out' },
      );
    }
    play(
      els.roll,
      [
        { transform: 'scale(0.75)', filter: 'blur(3px) brightness(1)' },
        { transform: 'scale(1.16)', filter: 'blur(0px) brightness(1.4)', offset: 0.45 },
        { transform: 'scale(1)', filter: 'blur(0px) brightness(1)' },
      ],
      { duration: 560, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
    );
  }

  function frame(now: number) {
    raf = null;
    if (!els) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const on = isOn();
    if (on && !prevOn) arrive(now);
    if (on !== prevOn) setLit(on);
    prevOn = on;
    growing = on && ultra < 1;
    ultra = clamp01(ultra + (on ? dt / GROW_S : -dt / RETRACT_S));
    drawTrail(now, true);
    drawEffects(now, dt);
    if (lastShown || ultra > 0 || sparks.length > 0 || now - burstAt < STREAK_MS) {
      raf = requestAnimationFrame(frame);
    }
  }

  function stopLoop() {
    if (raf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    raf = null;
  }

  /** Motion off: the trail is simply out (fully drawn, no twinkle or pulses) or not. */
  function drawStatic() {
    const on = isOn();
    ultra = on ? 1 : 0;
    prevOn = on;
    growing = false;
    sparks = [];
    burstAt = -Infinity;
    setLit(on);
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    drawTrail(now, false);
    drawEffects(now, 0);
  }

  return {
    attach(elements: ShowcaseElements) {
      els = elements;
      fresh = true;
      prevOn = false;
      if (typeof window.matchMedia === 'function') {
        palette = resolvePalette(elements.probe);
        dotsCtx = typeof elements.dots.getContext === 'function' ? elements.dots.getContext('2d') : null;
        fxCtx = typeof elements.fx.getContext === 'function' ? elements.fx.getContext('2d') : null;
      }
      measure();
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(() => {
          measure();
          if (raf === null) {
            if (animated()) drawTrail(performance.now(), true);
            else drawStatic();
          }
        });
        observer.observe(elements.track);
      }
    },
    detach() {
      stopLoop();
      observer?.disconnect();
      observer = null;
      els?.root.removeAttribute('data-lit');
      els = null;
      dotsCtx = null;
      fxCtx = null;
      sparks = [];
    },
    /** Call after every change of the shown level or drag state (and after the spring was retargeted). */
    update(state: { lastShown: boolean; dragging: boolean; n: number }) {
      lastShown = state.lastShown;
      dragging = state.dragging;
      n = state.n;
      if (!els) return;
      if (fresh) {
        // Shown already at the last level: the trail is simply out, no burst.
        fresh = false;
        const on = isOn();
        ultra = on ? 1 : 0;
        prevOn = on;
        setLit(on);
      }
      if (!animated()) {
        stopLoop();
        drawStatic();
        return;
      }
      if (raf === null) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    },
  };
}

interface RollItem {
  id: number;
  text: string;
  dir: 1 | -1;
  leaving: boolean;
}

export function EffortSlider({
  label,
  levels,
  value,
  onChange,
  recommended,
  disabled = false,
  describedBy,
  className,
  showcaseLast = false,
  title = 'Effort',
  ends = effortEnds,
  help = effortHelp,
  recommendedCaption = 'Recommended',
}: EffortSliderProps): JSX.Element {
  const n = levels.length;
  const committedIndex = levels.findIndex((level) => level.value === value);
  const visualIndex = Math.max(0, committedIndex);
  const recommendedIndex = recommended === undefined ? -1 : levels.findIndex((level) => level.value === recommended);

  const [dragging, setDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const noteId = useId();

  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLSpanElement>(null);
  const draggingRef = useRef(false);
  const lastFractionRef = useRef(0);
  const [origin] = useState(() => fractionOf(visualIndex, n));
  const leftFractionRef = useRef(origin); // fraction currently written to the thumb's CSS left
  const springRef = useRef({ pos: origin, vel: 0, target: origin });
  const rafRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const rollRef = useRef<HTMLSpanElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const dotsRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const flashRef = useRef<HTMLSpanElement>(null);
  const ringRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [showcase] = useState(() =>
    createShowcase(
      () => springRef.current.pos,
      () => springRef.current.target,
    ),
  );
  const showcaseOn = showcaseLast && n > 1;

  // Thumb position: transform while moving, CSS left once settled (stays correct on resize).
  // Clamped so end-stop overshoot never leaves the track.
  const write = useCallback((raw: number, settled: boolean) => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;
    const pos = clamp01(raw);
    track.style.setProperty('--effort-slider-pos', String(pos));
    if (settled) {
      leftFractionRef.current = pos;
      thumb.style.left = `calc((100% - ${THUMB_WIDTH}px) * ${pos})`;
      thumb.style.transform = '';
    } else {
      const span = track.clientWidth - THUMB_WIDTH;
      thumb.style.transform = `translate3d(${(pos - leftFractionRef.current) * span}px, 0, 0)`;
    }
  }, []);

  const stopSpring = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const animateTo = useCallback(
    (target: number) => {
      const s = springRef.current;
      s.target = target;
      if (!motionAllowed() || typeof requestAnimationFrame !== 'function') {
        stopSpring();
        s.pos = target;
        s.vel = 0;
        write(target, true);
        return;
      }
      if (rafRef.current !== null) return;
      if (s.pos === target && s.vel === 0) {
        // Already there (e.g. a drag released on an end stop): settle to CSS left.
        write(target, true);
        return;
      }
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min((now - last) / 1000, 1 / 30);
        last = now;
        s.vel += (STIFFNESS * (s.target - s.pos) - DAMPING * s.vel) * dt;
        s.pos += s.vel * dt;
        if (Math.abs(s.target - s.pos) < 0.0005 && Math.abs(s.vel) < 0.01) {
          s.pos = s.target;
          s.vel = 0;
          rafRef.current = null;
          write(s.pos, true);
          return;
        }
        write(s.pos, false);
        rafRef.current = requestAnimationFrame(step);
      };
      rafRef.current = requestAnimationFrame(step);
    },
    [stopSpring, write],
  );

  useEffect(() => stopSpring, [stopSpring]);

  // Controlled value changed from outside, or a drag ended: spring to the committed value
  // (a drag the parent rejected snaps back).
  useEffect(() => {
    if (!draggingRef.current) animateTo(fractionOf(visualIndex, n));
  }, [visualIndex, n, dragging, animateTo]);

  // Settings locked mid-drag: abort without committing.
  useEffect(() => {
    if (!disabled || !draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    setDragIndex(null);
    animateTo(fractionOf(visualIndex, n));
  }, [disabled, visualIndex, n, animateTo]);

  const commit = (index: number) => {
    const next = levels[index];
    if (next && next.value !== value) onChange(next.value);
  };

  const pointerFraction = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= THUMB_WIDTH) return 0;
    return clamp01((clientX - rect.left - THUMB_WIDTH / 2) / (rect.width - THUMB_WIDTH));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || n < 2) return;
    event.preventDefault();
    const track = event.currentTarget;
    track.focus();
    if (typeof track.setPointerCapture === 'function') track.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    setDragging(true);
    const fraction = pointerFraction(event.clientX);
    lastFractionRef.current = fraction;
    setDragIndex(nearestIndex(fraction, n));
    animateTo(fraction);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const fraction = pointerFraction(event.clientX);
    lastFractionRef.current = fraction;
    if (rafRef.current !== null) {
      animateTo(fraction); // still gliding from the press: retarget instead of jumping
    } else {
      springRef.current = { pos: fraction, vel: 0, target: fraction };
      write(fraction, false);
    }
    setDragIndex(nearestIndex(fraction, n));
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    setDragIndex(null);
    const index = nearestIndex(lastFractionRef.current, n);
    if (disabled) {
      animateTo(fractionOf(visualIndex, n));
      return;
    }
    animateTo(fractionOf(index, n));
    commit(index);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || n < 2) return;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = visualIndex + 1;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = visualIndex - 1;
        break;
      case 'Home':
      case 'PageDown':
        next = 0;
        break;
      case 'End':
      case 'PageUp':
        next = n - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    commit(Math.min(n - 1, Math.max(0, next)));
  };

  // Rolling level name.
  const shownIndex = dragIndex ?? visualIndex;
  const shownText = levels[shownIndex]?.label ?? '';
  const [roll, setRoll] = useState<RollItem[]>(() => [{ id: 0, text: shownText, dir: 1, leaving: false }]);
  const rollPrevIndexRef = useRef(shownIndex);
  const rollIdRef = useRef(0);
  const rollEls = useRef(new Map<number, HTMLSpanElement>());

  useLayoutEffect(() => {
    const prevIndex = rollPrevIndexRef.current;
    rollPrevIndexRef.current = shownIndex;
    setRoll((items) => {
      const current = items[items.length - 1];
      if (current && current.text === shownText) return items;
      const id = ++rollIdRef.current;
      if (!motionAllowed()) return [{ id, text: shownText, dir: 1, leaving: false }];
      const dir: 1 | -1 = shownIndex >= prevIndex ? 1 : -1;
      const outgoing = items.map((item) => (item.leaving ? item : { ...item, dir, leaving: true })).slice(-2);
      return [...outgoing, { id, text: shownText, dir, leaving: false }];
    });
  }, [shownIndex, shownText]);

  useLayoutEffect(() => {
    if (!motionAllowed()) return;
    for (const item of roll) {
      const el = rollEls.current.get(item.id);
      const phase = item.leaving ? 'out' : 'in';
      if (!el || (item.id === 0 && !item.leaving) || el.dataset.rollPhase === phase) continue;
      if (typeof el.animate !== 'function') continue;
      el.dataset.rollPhase = phase;
      if (item.leaving) {
        el.getAnimations?.().forEach((animation) => animation.cancel());
        const exit = el.animate([ROLL_REST, rollTilt(item.dir * 88)], { ...ROLL_TIMING, fill: 'forwards' });
        exit.onfinish = () => setRoll((items) => items.filter((entry) => entry.id !== item.id));
      } else {
        el.animate([rollTilt(item.dir * -88), ROLL_REST], ROLL_TIMING);
      }
    }
  }, [roll]);

  const captionShown = recommendedIndex >= 0 && recommendedCaption !== null;

  // "Recommended" caption: centered under its tick, clamped inside the panel.
  useLayoutEffect(() => {
    const caption = captionRef.current;
    const row = caption?.parentElement;
    if (!caption || !row || !captionShown) return;
    const place = () => {
      const rowWidth = row.clientWidth;
      const tickX = THUMB_WIDTH / 2 + (rowWidth - THUMB_WIDTH) * fractionOf(recommendedIndex, n);
      const width = caption.offsetWidth;
      caption.style.left = `${Math.max(0, Math.min(tickX - width / 2, rowWidth - width))}px`;
    };
    place();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(place);
    observer.observe(row);
    return () => observer.disconnect();
  }, [recommendedIndex, n, captionShown]);

  // Last-level showcase: attached while mounted (the palette is read here, so a palette change in
  // Settings is picked up the next time the slider mounts or opens), cancelled on unmount.
  useEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    const dots = dotsRef.current;
    const fx = fxRef.current;
    const probe = probeRef.current;
    if (!showcaseOn || !root || !track || !dots || !fx || !probe) return;
    showcase.attach({
      root,
      track,
      dots,
      fx,
      probe,
      knob: knobRef.current,
      flash: flashRef.current,
      rings: ringRefs.current,
      roll: rollRef.current,
    });
    return () => showcase.detach();
  }, [showcase, showcaseOn]);

  // Declared after the spring effect, so with motion off the thumb is already at its target.
  useEffect(() => {
    showcase.update({ lastShown: showcaseOn && shownIndex === n - 1, dragging, n });
  }, [showcase, showcaseOn, shownIndex, visualIndex, dragging, n]);

  const rootClass = ['effort-slider', disabled ? 'effort-slider--disabled' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={rootRef} className={rootClass}>
      {showcaseOn ? <span ref={probeRef} className="effort-slider-probe" aria-hidden="true" /> : null}
      <div className="effort-slider-header">
        <span className="effort-slider-title">{title}</span>
        <span ref={rollRef} className="effort-slider-roll" aria-hidden="true">
          {roll.map((item) => (
            <span
              key={item.id}
              className="effort-slider-roll-item"
              data-leaving={item.leaving || undefined}
              ref={(el) => {
                if (el) rollEls.current.set(item.id, el);
                else rollEls.current.delete(item.id);
              }}
            >
              {item.text}
            </span>
          ))}
        </span>
        {help ? (
          <button
            type="button"
            className="effort-slider-help"
            aria-label={help.title}
            aria-expanded={helpOpen}
            aria-controls={noteId}
            disabled={disabled}
            onClick={() => setHelpOpen((open) => !open)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
              <path
                d="M8 1.25a6.75 6.75 0 1 1 0 13.5a6.75 6.75 0 1 1 0-13.5M6.2 6.3a1.85 1.85 0 0 1 3.6.5c0 1.2-1.8 1.5-1.8 2.6M8 11.6v.1"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          </button>
        ) : null}
      </div>
      {help ? (
        <p id={noteId} className="effort-slider-note" hidden={!helpOpen}>
          {help.body}
        </p>
      ) : null}
      <div className="effort-slider-ends" aria-hidden="true">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
      <div
        ref={trackRef}
        className="effort-slider-track"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, n - 1)}
        aria-valuenow={visualIndex}
        aria-valuetext={committedIndex < 0 ? 'Not chosen' : levels[committedIndex]?.label}
        aria-disabled={disabled || undefined}
        aria-describedby={describedBy}
        data-dragging={dragging || undefined}
        style={{ '--effort-slider-pos': origin } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={onKeyDown}
      >
        <span className="effort-slider-fill" aria-hidden="true" />
        {showcaseOn ? <canvas ref={dotsRef} className="effort-slider-dots" aria-hidden="true" /> : null}
        {levels.map((level, i) => (
          <span
            key={level.value}
            aria-hidden="true"
            className={`effort-slider-tick${i === recommendedIndex ? ' effort-slider-tick--recommended' : ''}`}
            style={{ left: `calc(8px + (100% - ${THUMB_WIDTH}px) * ${fractionOf(i, n)})` }}
          />
        ))}
        {showcaseOn ? <canvas ref={fxRef} className="effort-slider-fx" aria-hidden="true" /> : null}
        <div
          ref={thumbRef}
          className="effort-slider-thumb"
          aria-hidden="true"
          style={{ left: `calc((100% - ${THUMB_WIDTH}px) * ${origin})` }}
        >
          {showcaseOn ? (
            <>
              <span ref={flashRef} className="effort-slider-flash" />
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  ref={(el) => {
                    ringRefs.current[i] = el;
                  }}
                  className="effort-slider-ring"
                />
              ))}
            </>
          ) : null}
          <span ref={knobRef} className="effort-slider-knob" />
        </div>
      </div>
      <div className="effort-slider-caption-row" aria-hidden="true">
        {captionShown ? (
          <span ref={captionRef} className="effort-slider-caption">
            {recommendedCaption}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export interface EffortDropdownProps extends EffortSliderProps {
  /** Visible prefix of the toggle, e.g. "Effort" for "Effort: High". */
  prefix?: string;
  /**
   * Disables the toggle and closes the panel. Default: the slider's `disabled`, so locked settings
   * close the panel as before. Pass it separately to keep the panel open while only the slider is
   * disabled (for example while a change is being saved).
   */
  toggleDisabled?: boolean;
  /** Extra content shown under the slider inside the panel, such as consequence text. Default none. */
  children?: ReactNode;
}

type DropdownPhase = 'closed' | 'opening' | 'open' | 'closing';
const PANEL_TIMING: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
const panelLook = (shown: number): Keyframe => ({
  opacity: shown,
  transform: `translateY(${(-6 * (1 - shown)).toFixed(2)}px) scale(${(0.98 + 0.02 * shown).toFixed(4)})`,
});

/**
 * The effort slider card behind a compact disclosure button ("Effort: High"). The panel expands
 * inline (never as an overlay, because the dock and drawer clip overflow). The slider is mounted
 * only while the panel is not fully closed, so its effects never run while closed.
 */
export function EffortDropdown({
  prefix = 'Effort',
  className,
  toggleDisabled,
  children,
  ...sliderProps
}: EffortDropdownProps): JSX.Element {
  const { levels, value } = sliderProps;
  const disabled = toggleDisabled ?? sliderProps.disabled ?? false;
  const [phase, setPhase] = useState<DropdownPhase>('closed');
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const animationsRef = useRef<Animation[]>([]);
  const fromRef = useRef({ height: 0, shown: 0 });
  const focusTrackRef = useRef(false);
  const expanded = phase === 'opening' || phase === 'open';
  const current = levels.find((level) => level.value === value)?.label ?? 'Not chosen';

  const stopAnimations = useCallback(() => {
    for (const animation of animationsRef.current) animation.cancel();
    animationsRef.current = [];
  }, []);

  const toggle = (open: boolean) => {
    const panel = panelRef.current;
    const body = bodyRef.current;
    // Measure before cancelling, so a reversal starts where the panel is now.
    fromRef.current =
      panel && body && phase !== 'closed'
        ? { height: panel.getBoundingClientRect().height, shown: Number(getComputedStyle(body).opacity) || 0 }
        : { height: 0, shown: 0 };
    stopAnimations();
    if (open) focusTrackRef.current = true;
    const motion = motionAllowed();
    setPhase(open ? (motion ? 'opening' : 'open') : motion ? 'closing' : 'closed');
  };

  useLayoutEffect(() => {
    if (phase === 'closed') {
      stopAnimations();
      return;
    }
    if (phase === 'open') return;
    const panel = panelRef.current;
    const body = bodyRef.current;
    const opening = phase === 'opening';
    if (!panel || !body || typeof panel.animate !== 'function' || typeof body.animate !== 'function') {
      setPhase(opening ? 'open' : 'closed');
      return;
    }
    const from = fromRef.current;
    const to = opening ? body.offsetHeight : 0;
    const timing: KeyframeAnimationOptions = { ...PANEL_TIMING, fill: opening ? 'none' : 'forwards' };
    const height = panel.animate([{ height: `${from.height}px` }, { height: `${to}px` }], timing);
    const look = body.animate([panelLook(from.shown), panelLook(opening ? 1 : 0)], timing);
    animationsRef.current = [height, look];
    height.onfinish = () => setPhase((now) => (now === phase ? (opening ? 'open' : 'closed') : now));
  }, [phase, stopAnimations]);

  // Opening moves focus to the slider (after the commit that mounted it).
  useEffect(() => {
    if (!expanded || !focusTrackRef.current) return;
    focusTrackRef.current = false;
    panelRef.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true });
  }, [expanded]);

  // Locked settings close the panel at once.
  useEffect(() => {
    if (!disabled || phase === 'closed') return;
    stopAnimations();
    setPhase('closed');
  }, [disabled, phase, stopAnimations]);

  useEffect(() => stopAnimations, [stopAnimations]);

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || !expanded) return;
    event.preventDefault();
    event.stopPropagation(); // the floating dock minimizes on Escape
    toggle(false);
    buttonRef.current?.focus();
  };

  return (
    <div className={['effort-dropdown', className ?? ''].filter(Boolean).join(' ')} data-phase={phase}>
      <button
        ref={buttonRef}
        type="button"
        className="effort-dropdown-button"
        aria-expanded={expanded}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => toggle(!expanded)}
      >
        <span className="effort-dropdown-prefix">{prefix}:</span>{' '}
        <span className="effort-dropdown-value">{current}</span>
        <svg
          className="effort-dropdown-chevron"
          viewBox="0 0 16 16"
          width="14"
          height="14"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 6.25l4 4l4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        className="effort-dropdown-panel"
        data-phase={phase}
        hidden={phase === 'closed'}
        inert={phase === 'closing'}
        onKeyDown={onPanelKeyDown}
      >
        <div ref={bodyRef} className="effort-dropdown-body">
          {phase !== 'closed' ? (
            <>
              <EffortSlider {...sliderProps} />
              {children}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
