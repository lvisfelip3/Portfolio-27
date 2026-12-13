import { OrthographicCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Project } from '../../data/projects';
import { onModeChange } from '../seam-events';
import { buildStack, disposeStack, layoutStack, orbit, readPalettes, smoothstep, type Palettes, type Stack } from './kit';
import {
  cardAt, CLOSE_MS, disposeCards, dressStack, easePulls, labelAt, makeCardHost, makeLayerLabels, placeCards, placeLayerLabels,
  poseStack, restingLayerAt, type Card,
} from './deck';

/**
 * The 3D stack in the Work section, drawn on the blueprint side only (the
 * served side shows the product instead). Scrolling the cell into view takes
 * the stack apart. Each layer carries its card (layer-art.ts): what that part
 * is made of, a DOM element laid flat over the layer (deck.ts placeCards). In blueprint mode, pointing at a layer
 * (or at its label or legend row) slides it out of the stack toward its near
 * edge (south), nothing else about it changes, while the other layers and legend rows
 * fade. Picking another project collapses, swaps and rebuilds the stack.
 */

export interface WorkStackOptions {
  /** The blueprint stage: sets the canvas size. */
  stage: HTMLElement;
  /** The served cell at the same place: in flow and never clipped, so it is observed, measured and pointed at. */
  track: HTMLElement;
  canvas: HTMLCanvasElement;
  labels: HTMLElement;
  readout: HTMLElement | null;
  themeEls: { served: Element; blueprint: Element };
  project: Project;
  /** The legend row under a point, as an index into project.layers (top first), or -1. */
  legendAt?: (x: number, y: number) => number;
  /** The open layer changed: an index into project.layers (top first), or -1. */
  onActive?: (i: number) => void;
}

export class WorkStack {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private stack: Stack | null = null;
  private cards: Card[] = [];
  private cardHost: HTMLElement;
  private cam = new OrthographicCamera(-1, 1, 1, -1, -3000, 6000);
  private v = new Vector3();
  private w = 1;
  private h = 1;
  private gap = 0.8;
  private palettes: Palettes;
  private project: Project;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private hoverable = matchMedia('(hover: hover)').matches;
  private s = { pe: 0, tpe: 0, d: 0 };
  /** Pull-out progress per layer, 3D index (bottom = 0). */
  private k: number[] = [];
  /** The open layer, 3D index, or -1. */
  private active = -1;
  private closeT = 0;
  private swapping: { t0: number; to: Project; done: boolean } | null = null;
  private raf = 0;
  private visible = true;
  private ac = new AbortController();
  private ro: ResizeObserver | null = null;
  private io: IntersectionObserver | null = null;
  private ray = new Raycaster();
  private ndc = new Vector2();

  /** Returns null when WebGL is not available. */
  static create(opts: WorkStackOptions): WorkStack | null {
    try {
      return new WorkStack(opts);
    } catch {
      return null;
    }
  }

  private constructor(private opts: WorkStackOptions) {
    this.palettes = readPalettes(opts.themeEls.served, opts.themeEls.blueprint);
    this.project = opts.project;
    this.renderer = new WebGLRenderer({ canvas: opts.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.cardHost = makeCardHost(opts.canvas);
    this.rebuild(this.project);

    const { stage, track } = opts;
    const { signal } = this.ac;
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(stage);
    this.io = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.kick();
    });
    this.io.observe(track);
    addEventListener('scroll', () => this.kick(), { passive: true, signal });

    // The blueprint layer takes no pointer events, so the pointer is read on the served cell under it.
    // Only in blueprint mode, when the stack is what you see.
    const seam = track.closest<HTMLElement>('seam-view');
    const blueprint = () => seam?.dataset.mode === 'blueprint';
    track.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') this.point(blueprint() ? e : null);
    }, { signal });
    // Touch has no hover: a tap opens a layer, a tap on nothing closes it.
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && blueprint()) this.point(e, true);
    }, { signal });
    track.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.point(null);
    }, { signal });
    onModeChange((mode) => { if (mode !== 'blueprint') this.open(-1); }, signal);

    this.kick();
  }

  /** Swap to another project: collapse, rebuild at the midpoint, open again with a half turn. */
  setProject(p: Project) {
    if (p === this.project && !this.swapping) return;
    this.open(-1);
    if (this.reduced) { this.project = p; this.rebuild(p); this.kick(); return; }
    this.swapping = { t0: performance.now(), to: p, done: false };
    this.kick();
  }

  destroy() {
    this.ac.abort();
    this.ro?.disconnect();
    this.io?.disconnect();
    clearTimeout(this.closeT);
    cancelAnimationFrame(this.raf);
    disposeCards(this.cards);
    disposeStack(this.scene, this.stack);
    this.cardHost.remove();
    this.renderer.dispose();
  }

  /** Open the layer under the pointer, keep the open one while the pointer is on it, close on nothing. */
  private point(e: PointerEvent | null, tap = false) {
    const hit = e ? this.hitAt(e.clientX, e.clientY) : -1;
    if (hit >= 0 || (tap && hit < 0)) {
      clearTimeout(this.closeT);
      this.closeT = 0;
      this.open(hit);
      return;
    }
    if (this.active >= 0 && !this.closeT) {
      this.closeT = window.setTimeout(() => { this.closeT = 0; this.open(-1); }, CLOSE_MS);
    }
  }

  private open(li: number) {
    if (li === this.active) return;
    this.active = li;
    const S = this.stack;
    this.opts.onActive?.(li < 0 || !S ? -1 : S.n - 1 - li);
    this.kick();
  }

  /** The layer at a point (3D index), from the legend rows or the stack itself; -1 for none. */
  private hitAt(x: number, y: number): number {
    const S = this.stack;
    if (!S || this.swapping || this.s.pe < 0.6) return -1;
    const row = this.opts.legendAt?.(x, y) ?? -1;
    if (row >= 0) return S.n - 1 - row;
    // The open card, where it has lifted to (over the labels): keep it open while the pointer reads it.
    if (this.active >= 0 && cardAt(this.cards, this.active, x, y)) return this.active;
    // The layer labels beside the stack.
    const label = labelAt(this.opts.labels, x, y);
    if (label >= 0) return label;

    const r = this.opts.stage.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return -1;
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
    return restingLayerAt(S, this.ray.ray, this.gap);
  }

  private resize() {
    this.w = Math.max(1, this.opts.stage.clientWidth);
    this.h = Math.max(1, this.opts.stage.clientHeight);
    this.renderer.setSize(this.w, this.h, false);
    this.kick();
  }

  private rebuild(p: Project) {
    disposeCards(this.cards);
    disposeStack(this.scene, this.stack);
    const S = (this.stack = buildStack(this.scene, p, 'blueprint', this.palettes));
    this.k = new Array(S.n).fill(0);
    this.active = -1;
    this.cards = dressStack(S, p, this.cardHost);
    makeLayerLabels(this.opts.labels, p);
  }

  private kick() {
    if (!this.raf && this.visible) this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame() {
    this.raf = 0;
    const s = this.s;
    if (this.reduced) s.tpe = 1;
    else {
      const r = this.opts.track.getBoundingClientRect();
      const vh = innerHeight;
      s.tpe = smoothstep((vh * 0.95 - r.top) / (vh * 0.6));
    }
    const ease = (from: number, to: number, rate: number) => (this.reduced ? to : from + (to - from) * rate);
    s.pe = ease(s.pe, s.tpe, 0.1);
    s.d = ease(s.d, this.active >= 0 ? 1 : 0, 0.14);
    let moving = Math.abs(s.tpe - s.pe) > 0.001 || Math.abs(s.d - (this.active >= 0 ? 1 : 0)) > 0.002;
    if (easePulls(this.k, this.active, 0.13, this.reduced)) moving = true;

    let swapF = 1;
    let spin = 0;
    if (this.swapping) {
      const t = (performance.now() - this.swapping.t0) / 1000;
      if (t < 0.45) swapF = 1 - smoothstep(t / 0.45);
      else {
        if (!this.swapping.done) {
          this.swapping.done = true;
          this.project = this.swapping.to;
          this.rebuild(this.project);
        }
        swapF = smoothstep((t - 0.45) / 0.5);
      }
      spin = 50 * Math.sin(Math.min(1, t / 0.95) * Math.PI);
      if (t >= 0.95) this.swapping = null;
      moving = true;
    }

    this.draw(s.pe * swapF, spin);
    if (moving) this.kick();
  }

  private draw(pe: number, azOff: number) {
    const sr = this.stack;
    if (!sr) return;
    const gap = (this.gap = 0.8 + 52 * pe);

    const elDeg = 30 - 6 * (1 - pe);
    const azDeg = 38 + azOff;
    const ty = ((sr.n - 1) / 2) * gap;
    orbit(this.cam, azDeg, elDeg, ty);
    const aspect = this.w / this.h;
    // Narrow stages: zoom out a little and push the stack left so the layer labels fit on the right.
    const narrow = this.w < 560;
    const V = Math.max(520, (narrow ? 820 : 640) / aspect);
    const bias = narrow ? 0.24 : 0.46;
    this.cam.left = -V * aspect * bias;
    this.cam.right = V * aspect * (1 - bias);
    this.cam.top = V / 2;
    this.cam.bottom = -V / 2;
    this.cam.updateProjectionMatrix();

    layoutStack(sr, gap, [], pe, this.active);
    sr.linkLines.visible = false;
    poseStack(sr, this.k, this.s.d, this.active);
    this.renderer.render(this.scene, this.cam);
    placeCards(this.cards, sr, this.cam, { w: this.w, h: this.h }, this.k, this.s.d, this.active);
    placeLayerLabels(this.opts.labels, sr, this.cam, this.v, { w: this.w, h: this.h, gap }, Math.max(0, Math.min(1, (pe - 0.35) / 0.4)), this.k, this.s.d);
    if (this.opts.readout) {
      const S = this.stack;
      const what = this.active >= 0 && S
        ? `open · ${this.project.layers[S.n - 1 - this.active]?.label ?? ''}`
        : `${this.hoverable ? 'point at' : 'tap'} a layer`;
      this.opts.readout.textContent = `az ${Math.round(azDeg)}° · el ${Math.round(elDeg)}° · gap ${Math.round(gap)} · ${what}`;
    }
  }
}
