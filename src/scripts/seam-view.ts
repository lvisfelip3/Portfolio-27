import type { Mode } from '../components/blueprint/mode';
import { MODE_CHANGE, MODE_REQUEST, type ModeDetail } from './seam-events';
import { currentPrefs, onPrefs, readPrefs, rememberMode, setPref, startMode } from './view-prefs';
import { ENTRY, INTRO_DONE, introDone } from './entry';
import { DEPTHS, LensDepth, MAX_DEPTH } from './lens-depth';

/**
 * <seam-view>: owns the served/blueprint mode of the page and the inspector lens.
 *
 * Two stacked layers: served (base, interactive) and blueprint (on top,
 * pointer-events: none, aria-hidden, inert). The blueprint layer is clipped:
 *   mode served    -> blueprint shows only inside the lens diamond
 *   mode blueprint -> blueprint shows everywhere except the lens diamond (even-odd hole)
 * The lens is a diamond, so it never reads as a second glass disc: the disc is the toy, the
 * diamond is the window to the other side. `r` is its half-diagonal.
 *
 * One control: drag it to inspect, click it (or Enter) to turn the whole page over. Switching
 * floods the diamond past every corner of the viewport, flips the mode, then reopens a lens on
 * the new side. Escape, on the blueprint side, turns the page back.
 *
 * Docked (pref lens = false, html[data-lens="docked"]): no lens; the header switch (ModeSwitch)
 * takes over and the flood starts from the button pressed there.
 */

interface Lens { x: number; y: number; r: number; tr: number }
interface Segment { at: number; ms: number; raw?: boolean; fn: (k: number) => void; fin?: boolean }
interface Timeline { done: boolean; stop(): void }

const inOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const backOut = (k: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

const LABEL_IDLE = 'Drag to inspect · click to flip';
const R_MIN = 70;
const R_MAX = 380;
/** A press that moves less than this (px) and lasts less than CLICK_MS is a click: it flips the page. */
const CLICK_PX = 5;
const CLICK_MS = 450;
/**
 * Depth is an easter egg: shake the held lens to break through a level. A shake is SHAKE_FLIPS sharp
 * reversals, each after a stroke of at least SHAKE_REACH px, inside SHAKE_WINDOW ms. After a level
 * the next needs a fresh shake (SHAKE_CALM ms later). Page Down / Page Up do it from the keyboard.
 */
const SHAKE_FLIPS = 5;
const SHAKE_REACH = 28;
const SHAKE_WINDOW = 900;
const SHAKE_CALM = 500;
/** Grow/shrink on hover: time constant (ms) and top speed (px/s), so a big lens does not snap. */
const EASE_MS = 150;
const MAX_SPEED = 1100;
/** Wait this long after the pointer leaves before the lens shrinks back to its parked size. */
const LEAVE_MS = 350;

export class SeamViewElement extends HTMLElement {
  mode: Mode = 'served';

  private layers!: HTMLElement;
  private bp!: HTMLElement;
  private loupe!: HTMLElement;
  private hit!: HTMLButtonElement;
  private labelEl!: HTMLElement;
  private labelW = 0;
  private ripple: HTMLElement | null = null;
  private status: HTMLElement | null = null;

  private L: Lens = { x: -400, y: -400, r: 0, tr: 0 };
  private R = 180;
  private Rpark = 76;
  private reduced = false;
  private hovering = false;
  private focused = false;
  private drag: { dx: number; dy: number; x0: number; y0: number; t0: number; moved: boolean } | null = null;
  private lingering = false;
  private touched = false;
  private switching = false;
  private docked = false;
  private raf = 0;
  private lastTick = 0;
  private lingerTimer = 0;
  private leaveTimer = 0;
  private tl: Timeline | null = null;
  private ac: AbortController | null = null;
  private depth: LensDepth | null = null;
  /** Depth the lens is going to (1 = the other side), the depth drawn (eases toward it), the still time held. */
  private level = 1;
  private shown = 1;
  /** Shake tracking while the lens is held: last point, stroke direction and length, reversal times. */
  private shake = { px: 0, py: 0, dx: 0, dy: 0, seg: 0, flips: [] as number[], calm: 0 };
  private digRaf = 0;
  private digLast = 0;

  connectedCallback() {
    const layers = this.querySelector<HTMLElement>('[data-layers]');
    const bp = this.querySelector<HTMLElement>('[data-layer="blueprint"]');
    const loupe = this.querySelector<HTMLElement>('[data-loupe]');
    const hit = this.querySelector<HTMLButtonElement>('[data-lens-move]');
    const labelEl = this.querySelector<HTMLElement>('[data-lens-label]');
    if (!layers || !bp || !loupe || !hit || !labelEl) return;
    Object.assign(this, { layers, bp, loupe, hit, labelEl });
    const canvas = this.querySelector<HTMLCanvasElement>('[data-depth]');
    const served = this.querySelector<HTMLElement>('[data-layer="served"]');
    if (canvas && served) this.depth = new LensDepth(canvas, served, bp);
    this.ripple = this.querySelector('[data-ripple]');
    this.status = this.querySelector('[data-lens-status]');
    this.docked = !currentPrefs().lens;
    this.toggleAttribute('data-docked', this.docked);

    this.ac = new AbortController();
    const { signal } = this.ac;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = innerWidth <= 720;
    const r0 = Number(this.dataset.lensRadius) || 180;
    this.R = small ? Math.min(120, r0) : r0;
    this.Rpark = small ? 52 : 76;

    this.wireLens(signal);
    this.hit.setAttribute('aria-label', this.hitLabel());
    addEventListener('scroll', () => this.kick(), { passive: true, signal });
    let vw = innerWidth, vh = innerHeight;
    addEventListener('resize', () => {
      this.followResize(innerWidth - vw, innerHeight - vh);
      vw = innerWidth;
      vh = innerHeight;
      this.depth?.resize();
      this.kick();
    }, { signal });
    addEventListener(MODE_REQUEST, (e) => {
      const { mode, from } = (e as CustomEvent<ModeDetail>).detail;
      this.setMode(mode, from);
    }, { signal });
    onPrefs((p) => this.setDocked(!p.lens), signal);
    // Escape turns a flipped page back, unless focus is in a field that uses it.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.mode !== 'blueprint' || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
      this.setMode('served');
    }, { signal });

    // The label's width changes once the mono font arrives.
    document.fonts?.ready.then(() => { this.labelW = this.labelEl.offsetWidth; this.kick(); });
    // Start on the side the URL asks for, else the last one saved (BaseLayout already painted it).
    const start = startMode();
    if (start !== this.mode) this.flip(start);
    else {
      this.dataset.mode = this.mode;
      rememberMode(this.mode);
      this.emit();
    }
    document.documentElement.removeAttribute('data-start');
    // Once the tour has run (or been cut short), later visits skip it.
    addEventListener(INTRO_DONE, () => setPref('seen', true), { once: true, signal });
    this.intro();
  }

  disconnectedCallback() {
    this.ac?.abort();
    this.tl?.stop();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.lingerTimer);
    clearTimeout(this.leaveTimer);
  }

  /**
   * Switch the whole page to the other side. Ignored while a switch is running.
   * `from`: where the flood starts when the lens is docked (the header button).
   */
  setMode(to: Mode, from?: { x: number; y: number }) {
    if (to === this.mode || this.switching) return;
    if (this.busy()) this.tl?.stop();
    const L = this.L;
    if (this.docked) Object.assign(L, from ?? { x: innerWidth - 120, y: 36 }, { r: 0, tr: 0 });
    else if (L.x < 0 || L.y < 0) Object.assign(L, this.parkPos());

    if (this.reduced) {
      this.flip(to);
      L.r = L.tr = this.targetR();
      this.paint();
      return;
    }

    this.switching = true;
    this.loupe.setAttribute('data-busy', '');
    const r0 = L.r;
    const rFull = this.floodR();
    const target = this.R;
    let flipped = false;
    this.tl = this.timeline(
      [
        // Flood: the lens grows past every corner of the viewport.
        { at: 0, ms: 720, raw: true, fn: (k) => { L.r = r0 + (rFull - r0) * k * k * k; } },
        // Flip, then open a fresh lens on the new side with a small overshoot (none when docked).
        { at: 760, ms: 640, raw: true, fn: (k) => {
          if (!flipped) { flipped = true; this.flip(to); this.fireRipple(); }
          L.r = this.docked ? 0 : target * backOut(k);
        } },
      ],
      () => {
        this.switching = false;
        this.loupe.removeAttribute('data-busy');
        L.tr = L.r;
        if (!this.docked) this.linger();
        this.kick();
      },
    );
  }

  // ---------- mode ----------

  private flip(to: Mode) {
    this.mode = to;
    this.dataset.mode = to;
    document.querySelectorAll<HTMLElement>('[data-follow-mode]').forEach((el) => (el.dataset.theme = to));
    rememberMode(to);
    this.setLabel(this.restLabel());
    this.hit.setAttribute('aria-label', this.hitLabel());
    if (this.status) {
      this.status.textContent = to === 'blueprint'
        ? 'Blueprint view on. It is a drawing of this page; the content is unchanged.'
        : 'Served view on.';
    }
    this.emit();
  }

  private emit() {
    dispatchEvent(new CustomEvent<ModeDetail>(MODE_CHANGE, { detail: { mode: this.mode } }));
  }

  private other(): Mode {
    return this.mode === 'served' ? 'blueprint' : 'served';
  }

  private hitLabel() {
    return `Inspector lens. Drag it, or use the arrow keys, to look at the ${this.other()} side. Click it or press Enter to turn the whole page to the ${this.other()} side${this.mode === 'blueprint' ? '; Escape also does' : ''}. Plus and minus change its size.`;
  }

  // ---------- docking ----------

  /** Hide the lens and hand the switch to the header, or bring the lens back. */
  private setDocked(on: boolean) {
    if (on === this.docked) return;
    this.docked = on;
    this.toggleAttribute('data-docked', on);
    clearTimeout(this.leaveTimer);
    this.hovering = false;
    this.drag = null;
    if (this.busy() && !this.switching) this.tl?.stop();
    if (on) {
      // The button that was pressed is gone: keep focus nearby, on the header button that undoes it.
      if (this.contains(document.activeElement)) document.querySelector<HTMLElement>('[data-lens-undock]')?.focus();
      this.focused = false;
    } else {
      Object.assign(this.L, this.parkPos(), { r: 0, tr: 0 });
      this.setLabel(this.restLabel());
      this.linger();
      if (document.activeElement?.closest('[data-mode-switch]')) this.hit.focus();
    }
    this.kick();
  }

  // ---------- lens geometry ----------

  private parkPos() {
    const small = innerWidth <= 720;
    return { x: innerWidth - (small ? 72 : 128), y: innerHeight - (small ? 88 : 128) };
  }

  private clamp() {
    const L = this.L;
    L.x = Math.max(8, Math.min(innerWidth - 8, L.x));
    L.y = Math.max(8, Math.min(innerHeight - 8, L.y));
  }

  /**
   * The viewport changed size: a lens on the right or bottom half keeps its distance from that
   * edge (so a parked lens stays parked), then the whole parked diamond, flip tab included, is
   * brought back into view.
   */
  private followResize(dw: number, dh: number) {
    const L = this.L;
    if (L.x < 0 || L.y < 0) return;
    if (L.x > (innerWidth - dw) / 2) L.x += dw;
    if (L.y > (innerHeight - dh) / 2) L.y += dh;
    const m = this.Rpark;
    L.x = Math.max(m, Math.min(innerWidth - m, L.x));
    L.y = Math.max(m, Math.min(innerHeight - m, L.y));
  }

  /**
   * Where the lens is drawn. A lens parked near an edge that grows on hover (or opens after a
   * switch) is pulled inward just enough to keep the whole diamond, flip tab included, in view;
   * as it shrinks it slides back to where it was parked. The pull is computed from min(r, R), so
   * it stays put while a switch floods past R. Docked switches start at the header button as is.
   */
  private centre() {
    const L = this.L;
    if (this.docked || L.x < 0 || L.y < 0) return { x: L.x, y: L.y };
    const m = Math.min(Math.max(0, L.r), this.R) + 8;
    const fit = (v: number, max: number) => (max > 2 * m ? Math.max(m, Math.min(max - m, v)) : max / 2);
    return { x: fit(L.x, innerWidth), y: fit(L.y, innerHeight) };
  }

  /** Before a drag or a key move: take the drawn position as the real one, so nothing jumps. */
  private settle() {
    Object.assign(this.L, this.centre());
  }

  /** Half-diagonal of a diamond that covers the whole viewport from the lens centre. */
  private floodR() {
    const { x, y } = this.centre();
    const dx = Math.max(x, innerWidth - x);
    const dy = Math.max(y, innerHeight - y);
    return dx + dy + 24;
  }

  /** Full size while in use (or just after a switch), parked size otherwise. */
  private targetR() {
    if (this.docked) return 0;
    if (this.lingering || this.hovering || this.drag || this.focused) return this.R;
    return this.Rpark;
  }

  private setR(r: number) {
    this.R = Math.max(R_MIN, Math.min(R_MAX, r));
    this.setLabel(`r ${Math.round(this.R)}`);
  }

  // ---------- render loop ----------

  private busy() {
    return !!this.tl && !this.tl.done;
  }

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  }

  private tick() {
    this.raf = 0;
    const now = performance.now();
    const gap = now - this.lastTick;
    const dt = gap > 100 ? 16.7 : gap; // first frame after a rest: one frame, not the whole rest
    this.lastTick = now;
    if (this.busy()) { this.paint(); return; }
    const L = this.L;
    L.tr = this.targetR();
    const d = L.tr - L.r;
    if (this.reduced || Math.abs(d) < 0.4) L.r = L.tr;
    else {
      // Ease toward the target over ~EASE_MS, never faster than MAX_SPEED, so big lenses grow and shrink calmly.
      const ease = d * (1 - Math.exp(-dt / EASE_MS));
      const cap = (MAX_SPEED * dt) / 1000;
      L.r += Math.max(-cap, Math.min(cap, ease));
      this.kick();
    }
    this.paint();
  }

  private paint() {
    const L = this.L;
    const c = this.centre();
    const b = this.layers.getBoundingClientRect();
    const lx = (c.x - b.left).toFixed(1);
    const ly = (c.y - b.top).toFixed(1);
    const r = Math.max(0, L.r);

    // The diamond: its four vertices, r away from the centre along each axis.
    const cx = c.x - b.left, cy = c.y - b.top;
    const top = (cy - r).toFixed(1), bot = (cy + r).toFixed(1), left = (cx - r).toFixed(1), right = (cx + r).toFixed(1);
    if (this.mode === 'served') {
      this.bp.style.clipPath = `polygon(${lx}px ${top}px, ${right}px ${ly}px, ${lx}px ${bot}px, ${left}px ${ly}px)`;
    } else {
      const w = b.width.toFixed(0);
      const h = b.height.toFixed(0);
      this.bp.style.clipPath =
        `path(evenodd, "M0 0H${w}V${h}H0Z M${lx} ${top}L${right} ${ly}L${lx} ${bot}L${left} ${ly}Z")`;
    }

    const ring = this.switching ? r : Math.min(r, Math.max(this.R, this.Rpark));
    this.loupe.style.width = `${(ring * 2).toFixed(1)}px`;
    this.loupe.style.height = `${(ring * 2).toFixed(1)}px`;
    this.loupe.style.transform = `translate(${(c.x - ring).toFixed(1)}px, ${(c.y - ring).toFixed(1)}px)`;
    this.loupe.toggleAttribute('data-small', ring < 96);
    // A lens still opening (or not yet popped in) shows no tab or label floating over nothing.
    this.loupe.toggleAttribute('data-closed', ring < 28);
    if (this.depth && (this.shown > 1.001 || this.level > 1)) this.depth.draw(c.x, c.y, ring, this.shown);
    else this.depth?.clear();
    // The label is centred over the lens unless that would cut it at a viewport edge.
    const half = this.labelW / 2 + 8;
    const vw = document.documentElement.clientWidth;
    this.loupe.dataset.labelSide = c.x + half > vw ? 'end' : c.x - half < 0 ? 'start' : 'mid';
  }

  private timeline(segs: Segment[], onDone?: () => void): Timeline {
    const t0 = performance.now();
    let id = 0;
    const tl: Timeline = { done: false, stop: () => { cancelAnimationFrame(id); tl.done = true; } };
    const step = (now: number) => {
      if (tl.done) return;
      const t = now - t0;
      let alive = false;
      for (const s of segs) {
        if (s.fin) continue;
        if (t < s.at) { alive = true; continue; }
        const k = Math.min(1, (t - s.at) / s.ms);
        s.fn(s.raw ? k : inOutCubic(k));
        if (k >= 1) s.fin = true;
        else alive = true;
      }
      this.paint();
      if (alive) id = requestAnimationFrame(step);
      else { tl.done = true; onDone?.(); }
    };
    id = requestAnimationFrame(step);
    return tl;
  }

  // ---------- intro ----------

  /** After the hero copy and the disc (entry.ts): grow a lens over the hero name, sweep across it, then park bottom-right. */
  private intro() {
    const L = this.L;
    const park = this.parkPos();
    this.toggleAttribute('data-lens', true);
    this.setLabel(this.restLabel());

    const name = this.querySelector('[data-layer="served"] [data-lens-intro]');
    let path: { y: number; x0: number; x1: number } | null = null;
    if (name) {
      const range = document.createRange();
      range.selectNodeContents(name);
      const b = range.getBoundingClientRect();
      if (b.width > 0 && b.bottom > 0 && b.top < innerHeight) {
        path = { y: b.top + b.height / 2, x0: b.left + 70, x1: b.right - 30 };
      }
    }

    if (this.docked) {
      Object.assign(L, park, { r: 0, tr: 0 });
      this.paint();
      window.setTimeout(introDone, this.reduced ? 0 : ENTRY.lens);
      return;
    }
    if (!path || this.reduced || this.dataset.intro === 'off') {
      Object.assign(L, park, { r: this.Rpark, tr: this.Rpark });
      this.paint();
      window.setTimeout(introDone, this.reduced ? 0 : ENTRY.lens);
      return;
    }
    // Been here before: no tour. The lens pops in where it parks, on the usual entry beat.
    if (readPrefs().seen) {
      Object.assign(L, park, { r: 0, tr: 0 });
      this.paint();
      this.tl = this.timeline([
        { at: ENTRY.lens, ms: 420, raw: true, fn: (k) => { L.r = L.tr = this.Rpark * backOut(k); } },
      ]);
      window.setTimeout(introDone, ENTRY.lens);
      return;
    }

    const { y, x0, x1 } = path;
    Object.assign(L, { x: x0, y, r: 0, tr: 0 });
    this.paint();
    const t = ENTRY.lens;
    this.tl = this.timeline([
      { at: t, ms: 450, fn: (e) => { L.r = L.tr = this.R * e; } },
      { at: t + 450, ms: 1200, fn: (e) => { L.x = x0 + (x1 - x0) * e; } },
      { at: t + 1950, ms: 1000, fn: (e) => {
        L.x = x1 + (park.x - x1) * e;
        L.y = y + (park.y - y) * e;
        L.r = L.tr = this.R + (this.Rpark - this.R) * e;
      } },
    ], introDone);
  }

  // ---------- depth ----------

  /** Go to a depth (clamped). Leaving the surface measures the served page, so what is drawn is current. */
  private setDepth(to: number) {
    const next = Math.max(1, Math.min(MAX_DEPTH, to));
    if (next === this.level || !this.depth) return;
    if (this.level === 1) this.depth.measure();
    this.level = next;
    const d = DEPTHS[next - 1];
    this.setLabel(next > 1 ? `depth ${d.level} · ${d.name}` : this.restLabel());
    if (this.status) this.status.textContent = next > 1 ? `Depth ${d.level}: ${d.name}.` : '';
  }

  /** Let go: back up to the surface. */
  private surface() {
    if (this.level > 1) this.setDepth(1);
    this.shake.flips = [];
    this.loupe.style.setProperty('--dig', '0');
    this.digKick();
  }

  private digKick() {
    if (this.digRaf) return;
    this.digLast = performance.now();
    this.digRaf = requestAnimationFrame(() => this.digTick());
  }

  /** A held lens moved: count sharp reversals, and break through a level on a full shake. */
  private shook(x: number, y: number) {
    const k = this.shake, now = performance.now();
    const mx = x - k.px, my = y - k.py;
    const len = Math.hypot(mx, my);
    if (len < 3) return; // jitter: keep the last point until the move is real
    k.px = x;
    k.py = y;
    const ux = mx / len, uy = my / len;
    if (k.seg > 0 && ux * k.dx + uy * k.dy < -0.5) {
      if (k.seg >= SHAKE_REACH) k.flips.push(now);
      k.seg = len;
    } else k.seg += len;
    k.dx = ux;
    k.dy = uy;
    k.flips = k.flips.filter((t) => now - t < SHAKE_WINDOW);
    if (k.flips.length >= SHAKE_FLIPS && now > k.calm && this.level < MAX_DEPTH && !this.switching) {
      this.setDepth(this.level + 1);
      k.flips = [];
      k.calm = now + SHAKE_CALM;
    }
  }

  /** While held: show how close a shake is (only from its second reversal on). Always: ease the drawn depth. */
  private digTick() {
    this.digRaf = 0;
    const now = performance.now();
    const dt = Math.min(50, now - this.digLast);
    this.digLast = now;
    const d = this.drag;
    const flips = d ? this.shake.flips.filter((t) => now - t < SHAKE_WINDOW).length : 0;
    const ring = flips >= 2 && this.level < MAX_DEPTH ? flips / SHAKE_FLIPS : 0;
    this.loupe.style.setProperty('--dig', ring.toFixed(3));
    const target = this.level;
    this.shown = this.reduced ? target : this.shown + (target - this.shown) * (1 - Math.exp(-dt / 140));
    if (Math.abs(target - this.shown) < 0.004) this.shown = target;
    this.paint();
    if (d || this.shown !== target) this.digKick();
  }

  // ---------- labels and feedback ----------

  private setLabel(text: string) {
    this.labelEl.setAttribute('data-v', text);
    this.labelW = this.labelEl.offsetWidth;
  }

  private restLabel() {
    return this.touched ? `click: ${this.other()}` : LABEL_IDLE;
  }

  private touch() {
    if (!this.touched) { this.touched = true; this.setLabel(this.restLabel()); }
  }

  private stopTour() {
    if (this.busy() && !this.switching) {
      this.tl?.stop();
      introDone();
    }
  }

  private linger() {
    this.lingering = true;
    clearTimeout(this.lingerTimer);
    this.lingerTimer = window.setTimeout(() => { this.lingering = false; this.kick(); }, 1600);
  }

  private fireRipple() {
    const rp = this.ripple;
    if (!rp) return;
    rp.removeAttribute('data-go');
    const c = this.centre();
    rp.style.left = `${c.x}px`;
    rp.style.top = `${c.y}px`;
    rp.style.setProperty('--rw', `${(this.R * 3.2).toFixed(0)}px`);
    void rp.offsetWidth;
    rp.setAttribute('data-go', '');
  }

  // ---------- input ----------

  private wireLens(signal: AbortSignal) {
    const { hit } = this;
    const opts = { signal };

    // One control: a drag inspects, a click (no real movement, short press) turns the page over.
    hit.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.switching) return;
      e.preventDefault();
      this.stopTour();
      this.settle();
      Object.assign(this.shake, { px: e.clientX, py: e.clientY, seg: 0, flips: [] });
      this.digKick();
      this.drag = { dx: e.clientX - this.L.x, dy: e.clientY - this.L.y, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false };
      hit.setPointerCapture(e.pointerId);
      this.touch();
      this.kick();
    }, opts);
    hit.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < CLICK_PX) return;
      d.moved = true;
      this.shook(e.clientX, e.clientY);
      this.L.x = e.clientX - d.dx;
      this.L.y = e.clientY - d.dy;
      this.clamp();
      this.kick();
    }, opts);
    hit.addEventListener('pointerup', () => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      if (!d.moved && performance.now() - d.t0 < CLICK_MS) this.setMode(this.other());
      this.surface();
      this.kick();
    }, opts);
    hit.addEventListener('pointercancel', () => { if (this.drag) { this.drag = null; this.surface(); this.kick(); } }, opts);
    // A long press on touch would open the context menu instead of digging.
    hit.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    // Pointer clicks are handled on pointerup; a keyboard Enter or Space reaches onMoveKey.
    hit.addEventListener('click', (e) => e.preventDefault(), opts);
    hit.addEventListener('keydown', (e) => this.onMoveKey(e), opts);

    hit.addEventListener('pointerenter', () => {
      clearTimeout(this.leaveTimer);
      this.hovering = true;
      this.kick();
    }, opts);
    // A quick exit should not shrink it.
    hit.addEventListener('pointerleave', () => {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = window.setTimeout(() => { this.hovering = false; this.kick(); }, LEAVE_MS);
    }, opts);
    hit.addEventListener('focus', () => { this.focused = true; this.kick(); }, opts);
    hit.addEventListener('blur', () => { this.focused = false; this.surface(); this.kick(); }, opts);
  }

  private onMoveKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 96 : 24;
    const L = this.L;
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        this.setMode(this.other());
        return;
      case '+': case '=': case ']':
        e.preventDefault(); this.setR(this.R + 20); this.touch(); this.kick();
        return;
      case '-': case '[':
        e.preventDefault(); this.setR(this.R - 20); this.touch(); this.kick();
        return;
      case 'PageDown': case 'PageUp':
        e.preventDefault();
        this.setDepth(this.level + (e.key === 'PageDown' ? 1 : -1));
        this.digKick();
        return;
    }
    const move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!move) return;
    e.preventDefault();
    this.stopTour();
    this.settle();
    L.x += move[0];
    L.y += move[1];
    this.touch();
    this.clamp();
    this.kick();
  }
}

if (!customElements.get('seam-view')) customElements.define('seam-view', SeamViewElement);
