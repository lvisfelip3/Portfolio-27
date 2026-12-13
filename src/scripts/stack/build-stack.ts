import { OrthographicCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Project } from '../../data/projects';
import { onModeChange } from '../seam-events';
import { buildStack, disposeStack, layoutStack, orbit, readPalettes, smoothstep, type Palettes, type Stack } from './kit';
import {
  cardAt, CLOSE_MS, disposeCards, dressStack, easePulls, labelAt, makeCardHost, makeLayerLabels, placeCards, placeLayerLabels,
  poseStack, restingLayerAt, type Card,
} from './deck';

/**
 * The deck on a build page (blueprint side): the Work section's layer stack, driven by scroll.
 * build-page.ts reports two things as the page scrolls: how far the stack has opened (top-down view
 * of the design card, then tilting and spreading into its layers) and which step is in the middle of
 * the view. That step's layer slides out, exactly as pointing at it does in the Work section, and the
 * others fade. Pointing at a layer or its label (blueprint mode) opens that one instead until the
 * pointer leaves or the page scrolls to another step: the last input wins.
 */

export interface BuildStackOptions {
  /** The blueprint stage: sets the canvas size and frames the hit test. */
  stage: HTMLElement;
  /** The served stage at the same place: in flow, never clipped, so it takes the pointer. */
  pointer: HTMLElement;
  canvas: HTMLCanvasElement;
  labels: HTMLElement;
  readout: HTMLElement | null;
  hint: HTMLElement | null;
  /** Elements carrying data-theme="served" and data-theme="blueprint", for colours. */
  themeEls: { served: Element; blueprint: Element };
  project: Project;
}

export class BuildStack {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, -3000, 6000);
  private stack: Stack;
  private cards: Card[];
  private cardHost: HTMLElement;
  private palettes: Palettes;
  private v = new Vector3();
  private w = 1;
  private h = 1;
  private gap = 0.8;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private hoverable = matchMedia('(hover: hover)').matches;
  /** x: how far the stack has opened (eased), tx: target; d: how far "one layer open" is. */
  private s = { x: 0, tx: 0, d: 0 };
  /** Pull-out progress per layer, 3D index (bottom = 0). */
  private k: number[];
  /** The layer the scroll opens and the one the pointer opens, 3D index, or -1. */
  private scrollLi = -1;
  private hoverLi = -1;
  private active = -1;
  private closeT = 0;
  private raf = 0;
  private ac = new AbortController();
  private ro: ResizeObserver;
  private ray = new Raycaster();
  private ndc = new Vector2();

  static create(opts: BuildStackOptions): BuildStack | null {
    try {
      return new BuildStack(opts);
    } catch {
      return null;
    }
  }

  private constructor(private opts: BuildStackOptions) {
    this.renderer = new WebGLRenderer({ canvas: opts.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.palettes = readPalettes(opts.themeEls.served, opts.themeEls.blueprint);
    this.stack = buildStack(this.scene, opts.project, 'blueprint', this.palettes);
    this.k = new Array(this.stack.n).fill(0);
    this.cardHost = makeCardHost(opts.canvas);
    this.cards = dressStack(this.stack, opts.project, this.cardHost);
    makeLayerLabels(opts.labels, opts.project);

    const { signal } = this.ac;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(opts.stage);
    this.resize();

    // The blueprint layer takes no pointer events, so the pointer is read on the served stage under it.
    // Only in blueprint mode, when the stack is what you see.
    const { pointer } = opts;
    const seam = pointer.closest<HTMLElement>('seam-view');
    const blueprint = () => seam?.dataset.mode === 'blueprint';
    pointer.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') this.point(blueprint() ? e : null);
    }, { signal });
    // Touch has no hover: a tap opens a layer, a tap on nothing hands it back to the scroll.
    pointer.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && blueprint()) this.point(e, true);
    }, { signal });
    pointer.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.point(null);
    }, { signal });
    onModeChange((mode) => { if (mode !== 'blueprint') this.hover(-1); }, signal);

    this.kick();
  }

  /**
   * @param open how far the stack has opened, 0 (top-down, closed) to 1 (spread)
   * @param step the step in the middle of the view, as an index into project.layers (top first), or -1
   */
  setScroll(open: number, step: number) {
    this.s.tx = Math.max(0, Math.min(1, open));
    const li = step < 0 ? -1 : this.stack.n - 1 - step;
    if (li !== this.scrollLi) {
      this.scrollLi = li;
      // Scrolling to another step hands the stack back to the scroll.
      this.hover(-1);
    }
    this.kick();
  }

  destroy() {
    this.ac.abort();
    this.ro.disconnect();
    clearTimeout(this.closeT);
    cancelAnimationFrame(this.raf);
    disposeCards(this.cards);
    disposeStack(this.scene, this.stack);
    this.cardHost.remove();
    this.renderer.dispose();
  }

  private point(e: PointerEvent | null, tap = false) {
    const hit = e ? this.hitAt(e.clientX, e.clientY) : -1;
    if (hit >= 0 || tap) {
      clearTimeout(this.closeT);
      this.closeT = 0;
      this.hover(hit);
      return;
    }
    if (this.hoverLi >= 0 && !this.closeT) {
      this.closeT = window.setTimeout(() => { this.closeT = 0; this.hover(-1); }, CLOSE_MS);
    }
  }

  private hover(li: number) {
    if (li < 0) { clearTimeout(this.closeT); this.closeT = 0; }
    if (li === this.hoverLi) return;
    this.hoverLi = li;
    this.kick();
  }

  /** The layer at a point (3D index), from its label or the stack itself; -1 for none. */
  private hitAt(x: number, y: number): number {
    const S = this.stack;
    if (this.opened() < 0.6) return -1;
    // The open card, where it has lifted to (over the labels): keep it open while the pointer reads it.
    if (this.active >= 0 && cardAt(this.cards, this.active, x, y)) return this.active;
    const label = labelAt(this.opts.labels, x, y);
    if (label >= 0) return label;
    const r = this.opts.stage.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return -1;
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
    return restingLayerAt(S, this.ray.ray, this.gap);
  }

  /** Spread progress: the layers part once the view has mostly tilted. */
  private opened() {
    return smoothstep((this.s.x - 0.15) / 0.85);
  }

  private resize() {
    this.w = Math.max(1, this.opts.stage.clientWidth);
    this.h = Math.max(1, this.opts.stage.clientHeight);
    this.renderer.setSize(this.w, this.h, false);
    this.kick();
  }

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame() {
    this.raf = 0;
    const s = this.s;
    const ease = (from: number, to: number, rate: number) => (this.reduced ? to : from + (to - from) * rate);
    s.x = ease(s.x, s.tx, 0.12);
    if (Math.abs(s.tx - s.x) < 0.0004) s.x = s.tx;

    // The pointer wins while it is on a layer; otherwise the scroll, once the stack has spread.
    this.active = this.hoverLi >= 0 ? this.hoverLi : this.opened() >= 0.6 ? this.scrollLi : -1;
    const on = this.active >= 0 ? 1 : 0;
    s.d = ease(s.d, on, 0.14);
    let moving = s.x !== s.tx || Math.abs(s.d - on) > 0.002;
    if (easePulls(this.k, this.active, 0.13, this.reduced)) moving = true;

    this.draw();
    if (moving) this.kick();
  }

  private draw() {
    const S = this.stack;
    const x = this.s.x;
    const pa = smoothstep(x / 0.55);
    const pe = this.opened();
    const gap = (this.gap = 0.8 + 56 * pe);
    const elDeg = 88 - 58 * pa;
    const azDeg = 38 * pa;
    orbit(this.cam, azDeg, elDeg, ((S.n - 1) / 2) * gap);

    // From the design card filling the stage (top-down) to the whole deck with room for the labels
    // on the right and the open layer sliding out toward the bottom left.
    // Phone-sized stages have no room for the labels beside the stack: they hide (the readout and
    // the step card name the open layer) and the stack takes the middle.
    const aspect = this.w / this.h;
    const tiny = this.w < 420;
    const narrow = this.w < 560;
    this.opts.labels.hidden = tiny;
    const V0 = Math.max(300, 400 / aspect);
    const V1 = tiny ? Math.max(520, 600 / aspect) : Math.max(500, (narrow ? 800 : 640) / aspect);
    const V = V0 + (V1 - V0) * pa;
    const bias = 0.5 + ((tiny ? 0.55 : narrow ? 0.26 : 0.44) - 0.5) * pa;
    this.cam.left = -V * aspect * bias;
    this.cam.right = V * aspect * (1 - bias);
    this.cam.top = V / 2;
    this.cam.bottom = -V / 2;
    this.cam.updateProjectionMatrix();

    layoutStack(S, gap, [], pe, this.active);
    S.linkLines.visible = false;
    poseStack(S, this.k, this.s.d, this.active);
    this.renderer.render(this.scene, this.cam);
    placeCards(this.cards, S, this.cam, { w: this.w, h: this.h }, this.k, this.s.d, this.active);
    placeLayerLabels(this.opts.labels, S, this.cam, this.v, { w: this.w, h: this.h, gap }, Math.max(0, Math.min(1, (pe - 0.35) / 0.4)), this.k, this.s.d);

    if (this.opts.readout) {
      const label = this.active >= 0 ? this.opts.project.layers[S.n - 1 - this.active]?.label : '';
      const by = this.hoverLi >= 0 ? 'pointed' : 'scrolled';
      const what = label ? `open · ${label} · ${by}` : pe < 0.6 ? 'scroll to open' : `scroll or ${this.hoverable ? 'point at' : 'tap'} a layer`;
      this.opts.readout.textContent = tiny
        ? what
        : `ortho · az ${Math.round(azDeg)}° · el ${Math.round(elDeg)}° · gap ${Math.round(gap)} · ${what}`;
    }
    if (this.opts.hint) this.opts.hint.style.opacity = !this.reduced && x < 0.03 ? '1' : '0';
  }
}
