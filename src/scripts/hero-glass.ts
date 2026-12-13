/**
 * Hero glass disc. One body, fixed over the viewport, two renders:
 * - served: moves the lens, rim and grab button with one transform. In Chromium the lens bends
 *   whatever is behind it (backdrop-filter + a displacement map built here from glassScale);
 *   elsewhere it tints it. The rim catches the light from the pointer.
 * - blueprint: moves the drawing (outline, zone rings, velocity and acceleration vectors, trail,
 *   the home ring) and a readout beside it. Every number shown is read from this simulation.
 *
 * The disc has a home: a ring in the hero that, once the page scrolls past the hero, shrinks and
 * slides to the bottom-left corner. On a first visit the disc falls in from the left after the hero
 * copy, crossing the name (so the visitor sees it bend what it passes over), and lands in its home;
 * later visits pop it in, and out again if the visitor left it out. After the lens tour, a visitor who
 * stays on the hero without touching anything for ENTRY.hint ms gets a drag hint on the disc (a grip
 * badge, and the disc tugs at its home), until they first pick it up (`grabbed` pref).
 * It goes back (and stays, shrunk to fit, until it is pulled out) when:
 * - the home is clicked, or Escape is pressed on the disc,
 * - it is dropped on the home,
 * - it is thrown toward the home (within GLASS.throw.aim degrees), or glides into it.
 * Where it is (home or out) is saved like the other view prefs (`glass`: true = out).
 *
 * Out of its home it drifts slowly, is pushed against the page scroll and bounces off the edges.
 * Dragged from any non-interactive point inside it (so links under it still work). Let go slowly,
 * it stays; let go fast, it glides a short way and stops (strong friction). Hovering never moves it.
 * Reduced motion: no drift, no wobble, no scroll push, no throw; it moves only while held or with
 * the arrows, and flies home instantly.
 */
import { GLASS, HOME_D, glassScale } from './hero-glass-config';
import { currentPrefs, readPrefs, setPref } from './view-prefs';
import { canRefract } from './glass-optics';
import { ENTRY } from './entry';

interface Pt { x: number; y: number; t: number }
/** A droplet of the liquid split. `sink` is -1 while it is free, then 0 → 1 as it is absorbed. */
interface Drop {
  x: number; y: number; vx: number; vy: number;
  m: number; d: number; sa: number; sink: number;
  lens: HTMLElement; rim: HTMLElement; bp: SVGEllipseElement | null;
}
type Where = 'out' | 'flying' | 'home' | 'entering';

const R = GLASS.r;
const D = R * 2;
const H = GLASS.home;
const T = GLASS.throw;
const SP = GLASS.split;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
// tabindex="-1" marks focus targets (main, sections), not controls, so it does not count.
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [tabindex]:not([tabindex="-1"]), [contenteditable]';

const hero = document.querySelector<HTMLElement>('[data-hero]');
const lens = document.querySelector<HTMLElement>('[data-glass-lens]');
const rim = document.querySelector<HTMLElement>('[data-glass-rim]');
const grab = document.querySelector<HTMLButtonElement>('[data-glass-grab]');
const homeBtn = document.querySelector<HTMLButtonElement>('[data-glass-home]');
const homeAt = document.querySelector<HTMLElement>('[data-glass-home-at]');
const hintEl = document.querySelector<HTMLElement>('[data-glass-hint]');

/** Encode glassScale as a displacement map: each pixel points to where the lens samples from. */
const buildMap = () => {
  const c = document.createElement('canvas');
  c.width = D;
  c.height = D;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(D, D);
  const k = 255 / GLASS.mapScale;
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < D; i++) {
      const px = i + 0.5 - R, py = j + 0.5 - R;
      const f = Math.hypot(px, py) / R;
      // Sample toward the centre: magnification glassScale(f), so the rim swells the most.
      const pull = f <= 1 ? 1 - 1 / glassScale(f) : 0;
      const o = (j * D + i) * 4;
      img.data[o] = clamp(Math.round(127.5 - px * pull * k), 0, 255);
      img.data[o + 1] = clamp(Math.round(127.5 - py * pull * k), 0, 255);
      img.data[o + 2] = 128;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
};

/**
 * The map read backwards. A point p of the disc (|p| = f·R) shows the backdrop at p / glassScale(f),
 * so the distance it samples from is R·h(f), h(f) = f / glassScale(f). h rises to a peak, then falls
 * toward the rim: the rim band folds back over what lies just inside it (the swell). Given a
 * backdrop distance u·R, `unbend` returns the disc distances f that show it: one on the rising
 * branch, and a second on the rim fold when u is in range.
 */
const H_N = 600;
const hTab = Float64Array.from({ length: H_N + 1 }, (_, i) => (i / H_N) / glassScale(i / H_N));
const hPeak = hTab.reduce((best, v, i) => (v > hTab[best] ? i : best), 0);
const H_MAX = hTab[hPeak];
const search = (u: number, lo: number, hi: number, rising: boolean) => {
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((hTab[mid] < u) === rising) lo = mid;
    else hi = mid;
  }
  const a = hTab[lo], b = hTab[hi];
  return (lo + (b === a ? 0 : (u - a) / (b - a))) / H_N;
};
const unbend = (u: number): [number, number | null] | null => {
  if (u > H_MAX) return null;
  const rise = search(u, 0, hPeak, true);
  const fold = u >= hTab[H_N] ? search(u, hPeak, H_N, false) : null;
  return [rise, fold];
};

if (hero && lens && rim && grab && homeBtn && homeAt) {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = matchMedia('(max-width: 1100px)');
  const inactive = () => narrow.matches;

  let optics = 'tint';
  if (canRefract()) {
    const map = buildMap();
    const fe = document.querySelector<SVGFEImageElement>('[data-glass-map]');
    if (map && fe) {
      fe.setAttribute('href', map);
      lens.dataset.optics = 'refract';
      optics = 'refract';
    }
  }

  // Blueprint drawing. Optional: the sim still drives the served side without it.
  const bp = document.querySelector<HTMLElement>('[data-hero-bp]');
  const g = <T extends Element>(k: string) => bp?.querySelector<T>(`[data-g="${k}"]`) ?? null;
  const draw = {
    body: g<SVGEllipseElement>('body'),
    mask: g<SVGEllipseElement>('mask'),
    warp: g<SVGPathElement>('warp'),
    rings: [...(bp?.querySelectorAll<SVGEllipseElement>('[data-g-ring]') ?? [])],
    radius: g<SVGLineElement>('radius'),
    vel: g<SVGLineElement>('vel'),
    head: g<SVGPolygonElement>('head'),
    acc: g<SVGLineElement>('acc'),
    centre: g<SVGCircleElement>('centre'),
    trail: [...(bp?.querySelectorAll<SVGCircleElement>('[data-g-trail]') ?? [])],
    home: g<SVGCircleElement>('home'),
    snap: g<SVGCircleElement>('snap'),
    hlabel: g<HTMLElement>('hlabel'),
    vpill: g<HTMLElement>('vpill'),
    rlabel: g<HTMLElement>('rlabel'),
    readout: g<HTMLElement>('readout'),
  };
  const ro = new Map<string, HTMLElement>();
  bp?.querySelectorAll<HTMLElement>('[data-ro]').forEach((n) => ro.set(n.dataset.ro!, n));
  bp?.querySelector<HTMLElement>('.bp-glass')?.setAttribute('data-optics', optics);
  // The drafting grid the warp redraws: the blueprint layer's own background (cell, page origin).
  const bpLayer = document.querySelector<HTMLElement>('[data-layer="blueprint"]');
  const cell = parseFloat(getComputedStyle(root).getPropertyValue('--blueprint-cell')) || 24;
  let gridX = 0, gridY = 0;

  // Viewport bounds: the disc stays below the sticky header.
  let W = 0, Hh = 0, top = 0;
  const measure = () => {
    W = root.clientWidth;
    Hh = root.clientHeight;
    top = parseFloat(getComputedStyle(root).getPropertyValue('--header-h')) || 0;
    if (bpLayer) {
      const b = bpLayer.getBoundingClientRect();
      gridX = b.left;
      gridY = b.top + window.scrollY;
    }
  };
  measure();

  /**
   * Where the home is now: in the hero, or (scrolled past it) small in the bottom-left corner.
   * Which one is decided by scroll (the ring leaves once it would slide under the header, and comes
   * back with H.back px to spare), but the trip itself runs in time, on springs, so it is as smooth
   * at any scroll speed. y runs on a stiffer spring than x, so the path curves (it drops, then
   * slides; coming back it rises, then slides), and the ring shrinks early, before it crosses the copy.
   * Velocity (px/s) is kept so the disc riding in it can stretch along the trip.
   */
  const home = { x: 0, y: 0, d: HOME_D, k: 1, vx: 0, vy: 0 };
  const trip = { corner: false, ready: false, mx: 0, my: 0, vx: 0, vy: 0 };
  const placeHome = (dt = 0) => {
    const a = homeAt.getBoundingClientRect();
    if (trip.corner ? a.top > top + H.back : a.top < top) trip.corner = !trip.corner;
    const to = trip.corner ? 1 : 0;
    if (!trip.ready || reduce) {
      // First placement (a reload mid-page starts in the corner) and reduced motion: no trip.
      trip.ready = true;
      trip.mx = trip.my = to;
      trip.vx = trip.vy = 0;
    } else if (dt > 0) {
      const sx = H.trip.kx, sy = H.trip.ky, z = 2 * H.trip.zeta;
      trip.vx += (sx * (to - trip.mx) - z * Math.sqrt(sx) * trip.vx) * dt;
      trip.vy += (sy * (to - trip.my) - z * Math.sqrt(sy) * trip.vy) * dt;
      trip.mx += trip.vx * dt;
      trip.my += trip.vy * dt;
    }
    const cr = H.corner / 2;
    const px = home.x, py = home.y;
    home.x = lerp(a.left + a.width / 2, H.margin + cr, trip.mx);
    // The hero end never rises past where the ring meets the header: a big scroll jump starts the
    // trip from there, not from off the top of the screen.
    home.y = lerp(Math.max(a.top + a.height / 2, top + HOME_D / 2), Hh - H.margin - cr, trip.my);
    home.d = lerp(HOME_D, H.corner, 1 - (1 - clamp(Math.max(trip.mx, trip.my), 0, 1)) ** 2);
    const moving = Math.abs(trip.mx - to) + Math.abs(trip.my - to) > 1e-3;
    home.vx = dt > 0 && moving ? (home.x - px) / dt : 0;
    home.vy = dt > 0 && moving ? (home.y - py) / dt : 0;
    home.k = home.d / HOME_D; // the disc's scale when it sits in the home
    homeBtn.style.width = homeBtn.style.height = `${home.d.toFixed(1)}px`;
    homeBtn.style.transform = `translate(${(home.x - home.d / 2).toFixed(1)}px, ${(home.y - home.d / 2).toFixed(1)}px)`;
  };
  placeHome();

  const saved = currentPrefs().glass;
  const s = {
    x: home.x, y: home.y,
    vx: 0, vy: 0,
    ax: 0, ay: 0,
    k: home.k, // scale: 1 out, home.k at home
    m: 1, // share of the disc's area in the main drop (below 1 while split)
    d: 0, dv: 0, sa: 0, // stretch, its rate, its axis in degrees
    where: 'home' as Where,
    thrown: false,
    held: false, idle: 0, t: 0,
    trail: [] as { x: number; y: number }[], tt: 0,
    bounces: 0,
    dx: 0, dy: 0, samples: [] as Pt[], moveAt: 0,
    down: null as { x: number; y: number; fromHome: boolean } | null,
    light: null as { x: number; y: number } | null, lt: 9,
    push: 0, // page scroll speed, px/s
    frame: 16.7,
    // First-visit fall: a ballistic arc (time t of T s, launch point and velocity, drag c, gravity g)
    // aimed at the home as it was at launch (hx, hy); then `caught`: the home's spring settles it.
    fall: { t: 0, T: 1, x0: 0, y0: 0, vx0: 0, vy0: 0, c: 1, g: 0, hx: 0, hy: 0, caught: false },
    // Tug while at home (the drag hint): an offset along x on an under-damped spring.
    tx: 0, tv: 0,
  };

  const setWhere = (w: Where) => {
    s.where = w;
    root.toggleAttribute('data-glass-docked', w !== 'out');
    root.toggleAttribute('data-glass-fall', w === 'entering');
    homeBtn.setAttribute('aria-label', w === 'out' ? 'Call the glass disc home' : 'Let the glass disc out');
  };

  /** Send the disc home: it flies there on a spring (instantly under reduced motion). */
  const dock = () => {
    s.thrown = false;
    mergeAll();
    if (reduce) {
      s.x = home.x; s.y = home.y; s.vx = s.vy = 0; s.k = home.k;
      setWhere('home');
    } else setWhere('flying');
    setPref('glass', false);
  };
  /** Take the disc out of its home. `toss`: give it a push toward the middle of the viewport. */
  const undock = (toss: boolean) => {
    setWhere('out');
    markGrabbed();
    s.idle = 0;
    setPref('glass', true);
    if (!toss) return;
    if (reduce) { s.x = clamp(W / 2, R, W - R); s.y = clamp(Hh / 2, top + R, Hh - R); return; }
    const dx = W / 2 - s.x, dy = (top + Hh) / 2 - s.y, l = Math.hypot(dx, dy) || 1;
    s.vx = (dx / l) * 1100;
    s.vy = (dy / l) * 1100;
    s.thrown = true;
  };
  const homeDist = () => Math.hypot(home.x - s.x, home.y - s.y);
  /** Dropped here, it docks: its centre within a quarter of the home's width plus the snap. */
  const dropsHome = () => homeDist() <= home.d / 4 + H.snap;
  /** Gliding, it is caught when its edge reaches the home while it still moves toward it. */
  const glidesHome = () =>
    homeDist() <= home.d / 2 + R * s.k && s.vx * (home.x - s.x) + s.vy * (home.y - s.y) > 0;

  /** Keep the disc inside the viewport. With `bounce`, reflect the velocity too. */
  const resolve = (bounce: boolean) => {
    const e = GLASS.restitution;
    const r = R * Math.sqrt(s.m);
    const x0 = r, x1 = Math.max(r, W - r), y0 = top + r, y1 = Math.max(y0, Hh - r);
    const hit = (v: number, axisDeg: number) => {
      if (!bounce || Math.abs(v) <= 40) return;
      s.bounces++;
      s.sa = axisDeg;
      s.dv -= Math.min(4, Math.abs(v) / 260);
    };
    if (s.x < x0) { s.x = x0; hit(s.vx, 0); if (bounce) s.vx = Math.abs(s.vx) * e; }
    if (s.x > x1) { s.x = x1; hit(s.vx, 0); if (bounce) s.vx = -Math.abs(s.vx) * e; }
    if (s.y < y0) { s.y = y0; hit(s.vy, 90); if (bounce) s.vy = Math.abs(s.vy) * e; }
    if (s.y > y1) { s.y = y1; hit(s.vy, 90); if (bounce) s.vy = -Math.abs(s.vy) * e; }
  };

  // ---------- liquid split ----------

  // Droplets reuse the disc's own glass (a scaled clone refracts exactly like the disc does), and
  // exist only while split: hidden, they cost nothing.
  const svgNS = 'http://www.w3.org/2000/svg';
  const bpDraw = bp?.querySelector<SVGSVGElement>('.bp-glass__draw') ?? null;
  const field = bpDraw ? document.createElementNS(svgNS, 'path') : null;
  if (field) {
    field.setAttribute('class', 'g-field');
    draw.body?.after(field);
  }
  const pool: Drop[] = SP.drops.map(() => {
    const l = lens.cloneNode(false) as HTMLElement;
    const r = rim.cloneNode(false) as HTMLElement;
    for (const el of [l, r]) {
      el.removeAttribute('data-glass-lens');
      el.removeAttribute('data-glass-rim');
      el.removeAttribute('style');
      el.hidden = true;
    }
    grab.after(l, r);
    let e: SVGEllipseElement | null = null;
    if (bpDraw && field) {
      e = document.createElementNS(svgNS, 'ellipse');
      e.setAttribute('class', 'g-drop');
      e.setAttribute('display', 'none');
      field.after(e);
    }
    return { x: 0, y: 0, vx: 0, vy: 0, m: 0, d: 0, sa: 0, sink: -1, lens: l, rim: r, bp: e };
  });
  let drops: Drop[] = [];
  let splitAt = 0;

  const retire = (p: Drop) => {
    p.lens.hidden = p.rim.hidden = true;
    p.bp?.setAttribute('display', 'none');
  };

  /** Thrown hard: the disc breaks into a main drop and droplets fanned around the throw. */
  const split = (sp: number) => {
    const th = Math.atan2(s.vy, s.vx);
    const share = SP.drops.reduce((a, b) => a + b, 0);
    s.m = 1 - share;
    // Area is kept at once: the main drop is already its smaller self as the droplets leave its edge,
    // so the two glasses barely overlap (overlapping tints darken).
    s.k = Math.sqrt(s.m);
    const rm = R * s.k;
    s.sa = th * 180 / Math.PI;
    s.dv -= 2.4;
    splitAt = s.t;
    const n = pool.length;
    drops = pool.map((p, i) => {
      const off = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      const a = th + (off * SP.spread + (Math.random() - 0.5) * 12) * Math.PI / 180;
      const v = sp * (0.78 + Math.random() * 0.24);
      const at = rm + R * Math.sqrt(SP.drops[i]) * 0.45;
      Object.assign(p, {
        x: s.x + Math.cos(a) * at, y: s.y + Math.sin(a) * at,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        m: SP.drops[i], d: 0.12, sa: a * 180 / Math.PI, sink: -1,
      });
      p.lens.hidden = p.rim.hidden = false;
      p.bp?.removeAttribute('display');
      return p;
    });
    s.vx *= 0.7;
    s.vy *= 0.7;
  };

  /** Every free droplet starts sinking into the main drop now (called home, or the disc hides). */
  const mergeAll = () => {
    for (const p of drops) if (p.sink < 0) { p.sink = 0; s.m += p.m; }
  };

  const updateDrops = (dt: number) => {
    const age = s.t - splitAt;
    const pull = age < SP.hold ? 0 : Math.min(1, (age - SP.hold) / SP.ramp);
    const rm = R * s.k;
    const e = GLASS.restitution;
    for (const p of drops) {
      const rd = R * Math.sqrt(p.m);
      if (p.sink >= 0) {
        // Absorbed: it slides into the main drop's centre and shrinks to nothing.
        p.sink = Math.min(1, p.sink + dt / SP.sink);
        const f = 1 - Math.exp(-dt * 22);
        p.x += (s.x - p.x) * f;
        p.y += (s.y - p.y) * f;
        continue;
      }
      if (pull === 0) {
        const f = Math.pow(T.friction, dt * 60);
        p.vx *= f;
        p.vy *= f;
      } else {
        // Cohesion: a spring toward the main drop, a little under-damped so it swings in.
        const k = SP.k * pull, c = 1.1 * Math.sqrt(SP.k);
        p.vx += (k * (s.x - p.x) - c * p.vx) * dt;
        p.vy += (k * (s.y - p.y) - c * p.vy) * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < rd) { p.x = rd; p.vx = Math.abs(p.vx) * e; }
      if (p.x > W - rd) { p.x = W - rd; p.vx = -Math.abs(p.vx) * e; }
      if (p.y < top + rd) { p.y = top + rd; p.vy = Math.abs(p.vy) * e; }
      if (p.y > Hh - rd) { p.y = Hh - rd; p.vy = -Math.abs(p.vy) * e; }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 60) p.sa = Math.atan2(p.vy, p.vx) * 180 / Math.PI;
      p.d += (Math.min(0.16, sp / 9000) - p.d) * (1 - Math.exp(-dt * 12));
      if (age > 0.15 && Math.hypot(p.x - s.x, p.y - s.y) < SP.merge * (rm + rd)) {
        p.sink = 0;
        s.m += p.m;
        // The main drop takes the droplet in with a wobble along the line it came from.
        s.sa = Math.atan2(p.y - s.y, p.x - s.x) * 180 / Math.PI;
        s.dv -= 1.4 * (p.m / SP.drops[0]);
      }
    }
    const done = drops.filter((p) => p.sink >= 1);
    if (done.length) {
      done.forEach(retire);
      drops = drops.filter((p) => p.sink < 1);
      if (!drops.length) s.m = 1;
    }
  };

  /**
   * Blueprint: the cohesion field. Each drop contributes r² / distance², and the line where the sum
   * is 1 is drawn (marching squares, 10px cells). A lone drop's line is its own outline; drops near
   * each other bridge, which is when cohesion is about to take one in.
   */
  const fieldPath = (balls: { x: number; y: number; r: number }[]) => {
    const cs = 10;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of balls) {
      x0 = Math.min(x0, b.x - b.r * 1.6); x1 = Math.max(x1, b.x + b.r * 1.6);
      y0 = Math.min(y0, b.y - b.r * 1.6); y1 = Math.max(y1, b.y + b.r * 1.6);
    }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(Hh, y1);
    const nx = Math.ceil((x1 - x0) / cs), ny = Math.ceil((y1 - y0) / cs);
    if (nx <= 0 || ny <= 0) return '';
    const v = new Float32Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const px = x0 + i * cs, py = y0 + j * cs;
        let f = 0;
        for (const b of balls) f += (b.r * b.r) / ((px - b.x) ** 2 + (py - b.y) ** 2 + 1e-3);
        v[j * (nx + 1) + i] = f - 1;
      }
    }
    let d = '';
    const pts: number[] = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = v[j * (nx + 1) + i], b = v[j * (nx + 1) + i + 1];
        const c = v[(j + 1) * (nx + 1) + i + 1], e = v[(j + 1) * (nx + 1) + i];
        const X = x0 + i * cs, Y = y0 + j * cs;
        pts.length = 0;
        if ((a > 0) !== (b > 0)) pts.push(X + cs * a / (a - b), Y);
        if ((b > 0) !== (c > 0)) pts.push(X + cs, Y + cs * b / (b - c));
        if ((e > 0) !== (c > 0)) pts.push(X + cs * e / (e - c), Y + cs);
        if ((a > 0) !== (e > 0)) pts.push(X, Y + cs * a / (a - e));
        for (let k = 0; k + 3 < pts.length; k += 4) d += `M${n1(pts[k])} ${n1(pts[k + 1])}L${n1(pts[k + 2])} ${n1(pts[k + 3])}`;
      }
    }
    return d;
  };

  let last = performance.now();
  let lastScroll = window.scrollY;
  let roAt = 0;

  const step = (now: number) => {
    const raw = now - last;
    const dt = Math.min(0.033, raw / 1000);
    last = now;
    s.frame += (raw - s.frame) * 0.1;
    s.t += dt;
    s.lt += dt;
    const pvx = s.vx, pvy = s.vy;
    placeHome(dt);

    // Scroll push: the page moves under the disc, the disc is shoved the other way. Only when out.
    const sy = window.scrollY;
    const scrolled = clamp(sy - lastScroll, -240, 240);
    lastScroll = sy;
    if (dt > 0) s.push += (scrolled / dt - s.push) * 0.2;
    const out = s.where === 'out' && !s.held;
    const push = out && !reduce ? -scrolled * GLASS.scrollPush : 0;
    if (push) {
      s.vy += push;
      s.idle = 0;
      const sp0 = Math.hypot(s.vx, s.vy), cap = 3000;
      if (sp0 > cap) { s.vx *= cap / sp0; s.vy *= cap / sp0; }
    }

    if (s.where === 'entering' && !s.held) {
      const f = s.fall;
      if (!f.caught) {
        // In flight: drag slows it along x (exactly, not stepped), gravity bends it down.
        f.t = Math.min(f.T, f.t + dt);
        const t = f.t, e = Math.exp(-f.c * t), u = t / f.T;
        // If the home moved since launch (scroll, resize), the arc bends toward where it is now.
        s.x = f.x0 + (f.vx0 * (1 - e)) / f.c + (home.x - f.hx) * u;
        s.y = f.y0 + f.vy0 * t + 0.5 * f.g * t * t + (home.y - f.hy) * u;
        s.vx = f.vx0 * e;
        s.vy = f.vy0 + f.g * t;
        if (t >= f.T) {
          // Lands: a squash along the impact, as hard as it hit; it keeps its momentum.
          f.caught = true;
          s.sa = Math.atan2(s.vy, s.vx) * 180 / Math.PI;
          s.dv -= clamp(Math.hypot(s.vx, s.vy) / 240, 0.8, 2.4);
        }
      } else {
        // Caught: an under-damped spring in the ring, so it runs a little past and comes back.
        f.t += dt;
        const k = GLASS.fall.catchK, c = 2 * GLASS.fall.zeta * Math.sqrt(k);
        s.vx += (k * (home.x - s.x) - c * s.vx) * dt;
        s.vy += (k * (home.y - s.y) - c * s.vy) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if ((homeDist() < 0.5 && Math.hypot(s.vx, s.vy) < 8) || f.t > f.T + 1.5) {
          setWhere('home');
          s.vx = s.vy = 0;
        }
      }
    } else if (s.where === 'home' && !s.held) {
      if (!reduce) {
        const k = 160, c = 2 * 0.45 * Math.sqrt(k);
        s.tv += (-k * s.tx - c * s.tv) * dt;
        s.tx += s.tv * dt;
      }
      s.x = home.x + s.tx;
      s.y = home.y;
      // Riding the home to the corner (or back), it carries the home's speed: it stretches along the trip.
      s.vx = reduce ? 0 : home.vx;
      s.vy = reduce ? 0 : home.vy;
    } else if (s.where === 'flying' && !s.held) {
      // Critically damped spring into the home; the velocity it had bends the path into a curve.
      const c = 2 * Math.sqrt(T.k);
      s.vx += (T.k * (home.x - s.x) - c * s.vx) * dt;
      s.vy += (T.k * (home.y - s.y) - c * s.vy) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (Math.hypot(home.x - s.x, home.y - s.y) < 1 && Math.hypot(s.vx, s.vy) < 12) setWhere('home');
    } else if (out && !reduce) {
      s.idle += dt;
      if (s.thrown) {
        // A throw glides a short way: strong friction, and the home catches it on the way past.
        const f = Math.pow(T.friction, dt * 60);
        s.vx *= f;
        s.vy *= f;
        s.idle = 0;
        if (glidesHome()) dock();
        else if (Math.hypot(s.vx, s.vy) < 30) s.thrown = false;
      } else if (s.idle > 2.5) {
        // Idle drift: a slow Lissajous over the viewport.
        const x0 = R, x1 = W - R, y0 = top + R, y1 = Hh - R;
        const cx = (x0 + x1) / 2, hx = Math.max(0, (x1 - x0) / 2 - 24);
        const cy = (y0 + y1) / 2, hy = Math.max(0, (y1 - y0) / 2 - 8);
        const tx = cx + hx * Math.sin(s.t * 0.11), ty = cy + hy * Math.sin(s.t * 0.17);
        s.vx += ((tx - s.x) * 0.6 - s.vx * 0.9) * dt;
        s.vy += ((ty - s.y) * 0.6 - s.vy * 0.9) * dt;
      }
      if (!s.thrown) {
        const f = Math.pow(0.988, dt * 60);
        s.vx *= f;
        s.vy *= f;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.where === 'out') resolve(true);
    }

    if (drops.length) updateDrops(dt);
    updateHint(dt, scrolled);

    // Scale: full size out (and while held), the home's size in it. Eased, so it shrinks on the way in.
    const kTarget = s.where === 'out' || s.held ? Math.sqrt(s.m) : home.k;
    s.k = reduce || s.where === 'home' ? kTarget : s.k + (kTarget - s.k) * (1 - Math.exp(-dt * 9));

    if (dt > 0) {
      s.ax += ((s.vx - pvx) / dt - s.ax) * 0.2;
      s.ay += ((s.vy - pvy) / dt - s.ay) * 0.2;
    }
    const sp = Math.hypot(s.vx, s.vy);
    if (!reduce) {
      const target = Math.min(0.1, sp / 11000);
      if (sp > 60 && Math.abs(s.d - target) < 0.02) s.sa = Math.atan2(s.vy, s.vx) * 180 / Math.PI;
      s.dv += (-420 * (s.d - target) - 8 * s.dv) * dt;
      s.d = clamp(s.d + s.dv * dt, -0.22, 0.22);
    }
    s.tt += dt;
    if (s.tt > 0.03) {
      s.tt = 0;
      if (sp > 20) s.trail.push({ x: s.x, y: s.y });
      else if (s.trail.length) s.trail.shift();
      if (s.trail.length > draw.trail.length) s.trail.shift();
    }
    render(now, sp);
  };

  const set = (el: Element | null, attrs: Record<string, number | string>) => {
    if (!el) return;
    for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  };
  const n1 = (n: number) => n.toFixed(1);

  /**
   * The blueprint's drafting grid as the glass shows it: every grid line behind the disc, redrawn
   * where the displacement map puts it (the same glassScale the map is built from), through the
   * disc's own scale and stretch. Lines the rim folds back are drawn a second time on the fold.
   */
  const warpPath = () => {
    const a = s.sa * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const sx = s.k * (1 + s.d), sy = s.k * (1 - s.d);
    // M = k · Rot(a) · diag(1+d, 1-d) · Rot(-a), the served transform without its translation.
    const m00 = c * c * sx + sn * sn * sy, m01 = c * sn * (sx - sy), m11 = sn * sn * sx + c * c * sy;
    const det = m00 * m11 - m01 * m01;
    const i00 = m11 / det, i01 = -m01 / det, i11 = m00 / det;
    const ext = R * Math.max(sx, sy) * H_MAX + 2;
    const oy = gridY - window.scrollY;
    let d = '';
    const line = (x0: number, y0: number, dx: number, dy: number) => {
      let runA = '', runB = '';
      const flush = () => { d += runA + runB; runA = runB = ''; };
      for (let t = -ext; t <= ext; t += 3) {
        const X = x0 + dx * t - s.x, Y = y0 + dy * t - s.y;
        const qx = i00 * X + i01 * Y, qy = i01 * X + i11 * Y;
        const q = Math.hypot(qx, qy), u = q / R;
        const fs = unbend(u);
        if (!fs) { flush(); continue; }
        const put = (f: number) => {
          const g = u < 1e-6 ? glassScale(0) : f / u;
          const px = qx * g, py = qy * g;
          return `${n1(s.x + m00 * px + m01 * py)} ${n1(s.y + m01 * px + m11 * py)}`;
        };
        runA += (runA ? 'L' : 'M') + put(fs[0]);
        if (fs[1] !== null) runB += (runB ? 'L' : 'M') + put(fs[1]);
        else if (runB) { d += runB; runB = ''; }
      }
      flush();
    };
    const vx0 = Math.ceil((s.x - ext - gridX) / cell), vx1 = Math.floor((s.x + ext - gridX) / cell);
    for (let n = vx0; n <= vx1; n++) line(gridX + n * cell + 0.5, s.y, 0, 1);
    const hy0 = Math.ceil((s.y - ext - oy) / cell), hy1 = Math.floor((s.y + ext - oy) / cell);
    for (let n = hy0; n <= hy1; n++) line(s.x, oy + n * cell + 0.5, 1, 0);
    return d;
  };

  const render = (now: number, sp: number) => {
    const th = Math.atan2(s.vy, s.vx);

    // One transform for the three served layers: place, scale to its home, then stretch along the axis sa.
    // --glass-pop (Hero.astro) runs 0 → 1 when the disc first pops in (not when it falls in: it arrives whole).
    const pop = s.where === 'entering' ? '' : ' scale(var(--glass-pop, 1))';
    const tf = `translate(${n1(s.x - R)}px, ${n1(s.y - R)}px)${pop} scale(${s.k.toFixed(4)}) rotate(${n1(s.sa)}deg) scale(${(1 + s.d).toFixed(4)}, ${(1 - s.d).toFixed(4)}) rotate(${n1(-s.sa)}deg)`;
    lens.style.transform = tf;
    rim.style.transform = tf;
    grab.style.transform = tf;
    if (hintEl && hint.on) hintEl.style.transform = `translate(${n1(s.x)}px, ${n1(s.y)}px)`;

    // Light: the pointer while it moved recently, else a slow ambient sweep leaning into the motion.
    let lx: number, ly: number;
    if (s.light && s.lt < 2) {
      lx = s.light.x - s.x;
      ly = s.light.y - s.y;
    } else {
      const a = -2.2 + 0.6 * Math.sin(s.t * 0.35) + (sp > 60 ? Math.sin(th) * 0.4 : 0);
      lx = Math.cos(a);
      ly = Math.sin(a);
    }
    const ll = Math.hypot(lx, ly) || 1;
    rim.style.setProperty('--glx', (lx / ll).toFixed(3));
    rim.style.setProperty('--gly', (ly / ll).toFixed(3));

    for (const p of drops) {
      const k = Math.sqrt(p.m) * (p.sink >= 0 ? 1 - p.sink : 1);
      const ptf = `translate(${n1(p.x - R)}px, ${n1(p.y - R)}px) scale(${k.toFixed(4)}) rotate(${n1(p.sa)}deg) scale(${(1 + p.d).toFixed(4)}, ${(1 - p.d).toFixed(4)}) rotate(${n1(-p.sa)}deg)`;
      p.lens.style.transform = ptf;
      p.rim.style.transform = ptf;
      // Sinking, it dissolves instead of stacking a second tint on the main drop.
      const o = p.sink >= 0 ? (1 - p.sink).toFixed(3) : '';
      p.lens.style.opacity = o;
      p.rim.style.opacity = o;
      p.rim.style.setProperty('--glx', (lx / ll).toFixed(3));
      p.rim.style.setProperty('--gly', (ly / ll).toFixed(3));
      set(p.bp, { cx: p.x, cy: p.y, rx: R * k * (1 + p.d), ry: R * k * (1 - p.d), transform: `rotate(${n1(p.sa)} ${n1(p.x)} ${n1(p.y)})` });
    }

    if (!bp) return;
    const rx = R * s.k * (1 + s.d), ry = R * s.k * (1 - s.d);
    const rot = `rotate(${n1(s.sa)} ${n1(s.x)} ${n1(s.y)})`;
    set(draw.body, { cx: s.x, cy: s.y, rx, ry, transform: rot });
    if (draw.warp && optics === 'refract' && s.where === 'out') {
      set(draw.mask, { cx: s.x, cy: s.y, rx, ry, transform: rot });
      draw.warp.setAttribute('d', warpPath());
    }
    if (field) {
      field.setAttribute('d', drops.length
        ? fieldPath([{ x: s.x, y: s.y, r: R * s.k }, ...drops.map((p) => ({ x: p.x, y: p.y, r: R * Math.sqrt(p.m) * (p.sink >= 0 ? 1 - p.sink : 1) }))])
        : '');
    }
    for (const ring of draw.rings) {
      const f = Number(ring.dataset.gRing);
      set(ring, { cx: s.x, cy: s.y, rx: rx * f, ry: ry * f, transform: rot });
    }
    set(draw.radius, { x1: s.x, y1: s.y, x2: s.x + rx, y2: s.y, transform: rot });
    set(draw.centre, { cx: s.x, cy: s.y });
    set(draw.home, { cx: home.x, cy: home.y, r: home.d / 2 });
    set(draw.snap, { cx: home.x, cy: home.y, r: home.d / 2 + H.snap, opacity: s.held || s.thrown || s.where === 'flying' ? 0.9 : 0 });
    // Above the home's top-left, clear of the readout (which sits beside the disc, to its right when it can).
    if (draw.hlabel) draw.hlabel.style.transform = `translate(${n1(home.x - home.d / 2)}px, ${n1(home.y - home.d / 2 - 24)}px)`;

    const ux = Math.cos(th), uy = Math.sin(th);
    const er = Math.max(rx, ry), vl = Math.min(170, sp * 0.14);
    const vx1 = s.x + ux * er, vy1 = s.y + uy * er, vx2 = vx1 + ux * vl, vy2 = vy1 + uy * vl;
    const hx = vx2 - ux * 10, hy = vy2 - uy * 10;
    const vOn = sp > 20 ? '1' : '0';
    set(draw.vel, { x1: vx1, y1: vy1, x2: vx2, y2: vy2, opacity: vOn });
    set(draw.head, {
      points: `${vx2},${vy2} ${hx - uy * 5},${hy + ux * 5} ${hx + uy * 5},${hy - ux * 5}`,
      opacity: vOn,
    });
    const am = Math.hypot(s.ax, s.ay), al = Math.min(120, am * 0.05), ath = Math.atan2(s.ay, s.ax);
    set(draw.acc, { x1: s.x, y1: s.y, x2: s.x + Math.cos(ath) * al, y2: s.y + Math.sin(ath) * al, opacity: am > 30 ? 0.9 : 0 });

    const n = s.trail.length;
    draw.trail.forEach((dot, i) => {
      const p = s.trail[i];
      if (p) set(dot, { cx: p.x, cy: p.y, opacity: (((i + 1) / n) * 0.7).toFixed(2) });
      else dot.setAttribute('opacity', '0');
    });

    if (draw.vpill) {
      draw.vpill.style.transform = `translate(${n1(clamp(vx2 + 8, 4, W - 90))}px, ${n1(clamp(vy2 - 10, top + 4, Hh - 22))}px)`;
      draw.vpill.style.opacity = vOn;
    }
    if (draw.rlabel) {
      draw.rlabel.style.transform = `translate(${n1(s.x + 12)}px, ${n1(s.y - 20)}px)`;
      draw.rlabel.style.opacity = s.k > 0.6 ? '1' : '0';
    }

    // Readout beside the disc, on the side with room, kept inside the viewport.
    if (draw.readout) {
      const rw = draw.readout.offsetWidth, rh = draw.readout.offsetHeight;
      const gap = 28, er2 = R * s.k;
      const right = s.x + er2 + gap + rw <= W - 8;
      let px = right ? s.x + er2 + gap : s.x - er2 - gap - rw;
      let py = clamp(s.y - rh / 2, top + 8, Hh - rh - 8);
      // At home in the hero the disc does not move: keep the readout under the ring, off the hero copy.
      if (s.where === 'home' && home.k > 0.9 && home.y + home.d / 2 + 16 + rh <= Hh - 8) {
        px = home.x - home.d / 2;
        py = home.y + home.d / 2 + 16;
      }
      draw.readout.style.transform = `translate(${n1(clamp(px, 8, W - rw - 8))}px, ${n1(py)}px)`;
    }

    // Text changes at 10 Hz so the numbers can be read.
    if (now - roAt < 100) return;
    roAt = now;
    const state = drops.length ? `split · ${drops.length}`
      : s.held ? 'held'
      : s.where === 'entering' ? (s.fall.caught ? 'landing' : 'falling in')
      : s.where === 'home' ? 'at home'
      : s.where === 'flying' ? 'going home'
      : s.thrown ? 'thrown'
      : !reduce && s.idle > 2.5 ? 'drifting' : sp > 20 ? 'free' : 'at rest';
    const text = (k: string, v: string) => {
      const el = ro.get(k);
      if (el && el.textContent !== v) el.textContent = v;
    };
    text('state', state);
    text('speed', `${Math.round(sp)} px/s`);
    text('acc', `${Math.round(am)} px/s²`);
    text('heading', `${sp > 20 ? Math.round((th * 180 / Math.PI + 360) % 360) : 0}°`);
    text('stretch', `${(Math.abs(s.d) * 100).toFixed(1)} %`);
    text('bounces', String(s.bounces));
    text('push', `${Math.round(s.push)} px/s`);
    text('optics', optics === 'refract' ? 'svg displace' : 'tint');
    text('pos', `${Math.round(s.x)}, ${Math.round(s.y)}`);
    text('home', `r ${Math.round(home.d / 2)} · × ${s.k.toFixed(2)}`);
    text('viewport', `${W} × ${Hh}`);
    text('frame', `${s.frame.toFixed(1)} ms`);
    if (draw.hlabel) {
      const v = `home · r ${Math.round(home.d / 2)}`;
      if (draw.hlabel.textContent !== v) draw.hlabel.textContent = v;
    }
    if (draw.vpill) {
      const v = `v ${Math.round(sp)}`;
      if (draw.vpill.textContent !== v) draw.vpill.textContent = v;
    }
  };

  // Is a viewport point on the disc (its stretched ellipse)?
  const onDisc = (x: number, y: number) => {
    const a = -s.sa * Math.PI / 180;
    const dx = x - s.x, dy = y - s.y;
    const u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
    return (u / (R * s.k * (1 + s.d))) ** 2 + (v / (R * s.k * (1 - s.d))) ** 2 <= 1;
  };
  // ---------- drag hint ----------

  // Shown once the lens tour has parked, when the disc sits in its home in the hero and the visitor
  // has stayed ENTRY.hint ms without scrolling, pressing or typing. It stays until the disc is
  // picked up (then never again: `grabbed`), and steps aside while the hero is scrolled away.
  // While it shows, the disc tugs toward the page three times, in step with the badge's ring.
  let grabbed = readPrefs().grabbed;
  const hint = { idle: 0, on: false, t: 0, beats: 0 };
  const BEAT = 1.8, BEATS = 3;
  const showHint = (on: boolean) => {
    if (!hintEl || hint.on === on) return;
    hint.on = on;
    hint.t = 0;
    hint.beats = 0;
    hintEl.toggleAttribute('data-on', on);
    if (on) hintEl.style.transform = `translate(${n1(s.x)}px, ${n1(s.y)}px)`;
  };
  const markGrabbed = () => {
    showHint(false);
    hint.idle = 0;
    if (grabbed) return;
    grabbed = true;
    setPref('grabbed', true);
  };
  const updateHint = (dt: number, scrolled: number) => {
    if (!hintEl || grabbed) return;
    const fits = root.hasAttribute('data-intro-done') && s.where === 'home' && !s.held
      && home.k > 0.95 && root.dataset.theme !== 'blueprint';
    if (!fits || scrolled) {
      hint.idle = 0;
      showHint(false);
      return;
    }
    if (!hint.on) {
      hint.idle += dt;
      if (hint.idle * 1000 >= ENTRY.hint) showHint(true);
      return;
    }
    hint.t += dt;
    // A tug toward the page on each beat, a little after the ring starts.
    if (!reduce && hint.beats < BEATS && hint.t >= hint.beats * BEAT + 0.2) {
      hint.beats++;
      s.tv -= 260;
      s.sa = 0;
      s.dv -= 0.9;
    }
  };
  const quiet = () => { if (!hint.on) hint.idle = 0; };
  window.addEventListener('keydown', quiet);
  window.addEventListener('pointerdown', quiet);

  const grabbable = (e: PointerEvent) =>
    !root.hasAttribute('data-glass-wait') && s.where !== 'home' && onDisc(e.clientX, e.clientY) && !(e.target instanceof Element && e.target.closest(INTERACTIVE));

  const hold = (e: PointerEvent, fromHome: boolean) => {
    e.preventDefault();
    try { root.setPointerCapture(e.pointerId); } catch { /* the window still gets the moves */ }
    s.held = true;
    s.thrown = false;
    s.idle = 0;
    s.tx = s.tv = 0;
    markGrabbed();
    s.dx = s.x - e.clientX;
    s.dy = s.y - e.clientY;
    s.down = { x: e.clientX, y: e.clientY, fromHome };
    s.samples = [{ x: s.x, y: s.y, t: performance.now() }];
    s.moveAt = performance.now();
    root.setAttribute('data-glass-held', '');
    root.removeAttribute('data-glass-hover');
  };

  // Hover only lights the rim and shows the grab cursor. It never pushes the disc.
  window.addEventListener('pointermove', (e) => {
    if (inactive()) return;
    const p = { x: e.clientX, y: e.clientY, t: performance.now() };
    s.light = p;
    s.lt = 0;
    if (s.held) {
      // Pulled out of its home: it leaves as soon as the pointer really moves.
      if (s.where !== 'out' && s.down && Math.hypot(p.x - s.down.x, p.y - s.down.y) > 4) undock(false);
      // Held, the centre may reach a corner (the corner home sits closer to the edge than a radius).
      s.x = clamp(p.x + s.dx, H.margin, W - H.margin);
      s.y = clamp(p.y + s.dy, top + H.margin, Hh - H.margin);
      s.moveAt = p.t;
      s.samples.push({ x: s.x, y: s.y, t: p.t });
      s.samples = s.samples.filter((q) => p.t - q.t < 90);
      const a = s.samples[0], dtt = (p.t - a.t) / 1000;
      if (dtt > 0.008) {
        s.vx = (s.x - a.x) / dtt;
        s.vy = (s.y - a.y) / dtt;
      }
      return;
    }
    root.toggleAttribute('data-glass-hover', e.pointerType !== 'touch' && grabbable(e));
  }, { passive: true });

  // Drag from anywhere on the disc that is not a link, button or other control.
  window.addEventListener('pointerdown', (e) => {
    if (inactive() || e.button !== 0 || !grabbable(e)) return;
    hold(e, false);
  });
  // At home the disc sits over its home button: pressing there pulls it out (a drag) or lets it out (a click).
  let skipClick = false;
  homeBtn.addEventListener('pointerdown', (e) => {
    if (inactive() || e.button !== 0 || s.where !== 'home' || root.hasAttribute('data-glass-wait')) return;
    skipClick = true;
    hold(e, true);
  });
  homeBtn.addEventListener('click', (e) => {
    if (skipClick) { skipClick = false; return; }
    if (e.detail === 0 && s.where !== 'out') { undock(true); return; } // keyboard: Enter or Space
    if (s.where === 'out') dock();
  });

  const release = () => {
    if (!s.held) return;
    s.held = false;
    s.idle = 0;
    root.removeAttribute('data-glass-held');
    const down = s.down;
    s.down = null;
    // Still at home: it was a click on it, not a pull. Let it out with a toss.
    if (s.where !== 'out') {
      if (down?.fromHome) undock(true);
      return;
    }
    // Stopped before letting go: no throw.
    if (performance.now() - s.moveAt > 80) { s.vx = 0; s.vy = 0; }
    const sp = Math.hypot(s.vx, s.vy);
    if (dropsHome()) { dock(); return; }
    if (reduce || sp < T.min) { s.vx = 0; s.vy = 0; return; }
    // Thrown. Aimed at the home (within T.aim degrees): it is caught and flies in.
    const hx = home.x - s.x, hy = home.y - s.y;
    const cos = (s.vx * hx + s.vy * hy) / (sp * (Math.hypot(hx, hy) || 1));
    if (cos >= Math.cos(T.aim * Math.PI / 180)) dock();
    else {
      s.thrown = true;
      if (sp > SP.min && !drops.length) split(sp);
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);

  // Keyboard: arrows nudge (a push, or a 24px step under reduced motion); Escape sends it home.
  grab.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (s.where === 'out') { e.preventDefault(); dock(); homeBtn.focus(); }
      return;
    }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    if (s.where !== 'out') undock(false);
    s.idle = 0;
    if (reduce) {
      s.x += d[0] * 24;
      s.y += d[1] * 24;
      resolve(false);
    } else {
      s.vx += d[0] * 360;
      s.vy += d[1] * 360;
    }
  });

  // Run only while the disc shows (rAF already pauses in background tabs).
  let raf = 0;
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    step(t);
  };
  const sync = () => {
    if (!inactive() && !raf) {
      measure();
      if (s.where === 'out') resolve(false);
      last = performance.now();
      lastScroll = window.scrollY;
      raf = requestAnimationFrame(tick);
    } else if (inactive() && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      release();
      mergeAll();
      drops.forEach(retire);
      drops = [];
      s.m = 1;
      root.removeAttribute('data-glass-hover');
    }
  };
  narrow.addEventListener('change', sync);

  // Entry. First visit: it is thrown in from off the left edge, arcs across the hero name and
  // lands in its home. Later visits: it pops in at home, and out again if the visitor left it out.
  const fall = () => {
    const nb = hero.querySelector('[data-hero-name]')?.getBoundingClientRect();
    const ny = nb && nb.height ? nb.top + nb.height / 2 : home.y - 80;
    // The arc's top crosses the name's middle, but the whole disc stays below the header.
    const apex = Math.min(Math.max(top + R + GLASS.fall.clear, ny), home.y - 24);
    const drop = home.y - apex;
    const rise = Math.max(R * 0.9, drop * 1.6);
    const T_s = ENTRY.fall / 1000;
    // Rise `rise`, fall `drop`, in T_s: g = 2(√rise + √drop)² / T², launched up at √(2g·rise).
    const g = (2 * (Math.sqrt(rise) + Math.sqrt(drop)) ** 2) / (T_s * T_s);
    const c = GLASS.fall.drag, x0 = -R;
    s.fall = {
      t: 0, T: T_s, x0, y0: apex + rise,
      vx0: ((home.x - x0) * c) / (1 - Math.exp(-c * T_s)),
      vy0: -Math.sqrt(2 * g * rise),
      c, g, hx: home.x, hy: home.y, caught: false,
    };
    s.x = s.fall.x0;
    s.y = s.fall.y0;
    s.vx = s.fall.vx0;
    s.vy = s.fall.vy0;
    s.k = 1;
    setWhere('entering');
  };
  const firstVisit = !readPrefs().seen;
  setWhere('home');
  window.setTimeout(() => {
    if (!saved && firstVisit && !reduce && !inactive() && !s.held && s.where === 'home' && home.k > 0.95) fall();
    root.removeAttribute('data-glass-wait');
    if (saved && !s.held && s.where === 'home') {
      setWhere('out');
      if (!reduce) { s.vx = -260; s.vy = 120; }
    }
  }, reduce ? 0 : ENTRY.glass);
  window.addEventListener('resize', () => { measure(); if (s.where === 'out') resolve(false); });
  sync();
}
