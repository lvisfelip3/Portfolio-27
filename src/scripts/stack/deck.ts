import { Vector3, type Camera, type Material, type Object3D, type Ray } from 'three';
import type { Project } from '../../data/projects';
import { smoothstep, type Stack } from './kit';
import { CARD_PX, LayerCard } from './layer-art';

/**
 * The deck: a stack whose layers carry cards (layer-art.ts) instead of node
 * drawings, and where one layer at a time slides out toward its near edge
 * (south) while the others fade. Shared by the Work section (hover opens a
 * layer) and the build pages (scroll opens a layer, hover too).
 *
 * The cards are DOM elements over the WebGL canvas, not textures: placeCards
 * projects each layer's corners with the stack's camera and gives its card the
 * matching 2D transform. The camera is orthographic, so a flat layer maps to the
 * screen by an affine transform exactly, and the browser draws the card sharp.
 */

/** Layer half sizes, as in kit.ts. */
export const W2 = 160;
export const D2 = 110;
/** How much the other layers keep of their opacity while one is out. */
export const DIM = 0.18;
/** A short grace before closing, so moving across the gap between two layers does not flicker. */
export const CLOSE_MS = 160;
/** How far an open layer slides toward its near edge, south (layer depth is 220). */
export const SLIDE = 150;
/**
 * As a layer slides out its card turns to face the viewer: from lying on the layer (seen at an angle,
 * half its height) to flat on the screen, at most this scale, inside the stage by these margins
 * (top and bottom clear the stage's tag and readout).
 */
const FLAT_MAX = 1.3;
const FLAT_MX = 16;
const FLAT_MY = 40;
/** Card opacity at rest, like the layer plates under it. */
export const CARD_O = 0.94;

/** Height of a card above its layer's plate. */
const CARD_Y = 0.8;

export interface Card {
  card: LayerCard;
}

type Faded = Object3D & { material: Material; userData: { o0?: number; ro0?: number } };

/**
 * Dress a freshly built stack as a deck: remember every material's own opacity and draw order
 * (so fading and lifting can scale them), hide the node drawings and links, make a card for each
 * layer in host (an element over the canvas, the stage's size).
 */
export function dressStack(S: Stack, p: Project, host: HTMLElement): Card[] {
  S.layers.forEach((g) => g.traverse((o) => {
    const f = o as Faded;
    if (!f.material) return;
    f.userData.o0 = f.material.opacity;
    f.userData.ro0 = f.renderOrder;
  }));

  S.linkLines.visible = false;
  const cards = S.layers.map((g, li) => {
    g.children.forEach((o, n) => { if (n > 1) o.visible = false; });
    const top = S.n - 1 - li;
    return { card: new LayerCard(p.layers[top], top, p) };
  });
  host.replaceChildren(...cards.map((c) => c.card.el));
  return cards;
}

export function disposeCards(cards: Card[]) {
  for (const c of cards) c.card.destroy();
}

/** The element the cards live in: right over the canvas, the stage's size, clipped, takes no pointer. */
export function makeCardHost(canvas: HTMLCanvasElement): HTMLElement {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  // isolate: the cards' z-index (up to 2000+) orders them here only, so the glass disc still passes over.
  host.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;isolation:isolate';
  canvas.after(host);
  return host;
}

const c0 = new Vector3();
const cu = new Vector3();
const cv = new Vector3();

/** A point on a layer (layer-local x, z) to stage pixels. */
function toStage(S: Stack, li: number, x: number, z: number, cam: Camera, size: { w: number; h: number }, out: Vector3) {
  S.layers[li].localToWorld(out.set(x, CARD_Y, z)).project(cam);
  out.set((out.x * 0.5 + 0.5) * size.w, (-out.y * 0.5 + 0.5) * size.h, 0);
}

/**
 * Lay each card over its layer as it is now drawn, and fade, order and run them like the layers.
 * A card sliding out turns to face the viewer as it goes, ending flat and whole on the screen near
 * where its layer slid to, so it reads at full size. Call after poseStack and the render (it reads
 * the layers' world matrices).
 * @param k pull-out progress per layer, 3D index (bottom = 0)
 * @param d how far the deck is in its "one layer open" state, 0..1
 * @param active the open layer, 3D index, or -1
 */
export function placeCards(
  cards: Card[], S: Stack, cam: Camera, size: { w: number; h: number }, k: number[], d: number, active: number,
) {
  cards.forEach(({ card }, li) => {
    if (!S.layers[li]) return;
    // The card's top left corner is the layer's far left corner (north west); its x runs east, its y south.
    toStage(S, li, -W2, -D2, cam, size, c0);
    toStage(S, li, W2, -D2, cam, size, cu);
    toStage(S, li, -W2, D2, cam, size, cv);
    let ax = (cu.x - c0.x) / CARD_PX.w, ay = (cu.y - c0.y) / CARD_PX.w;
    let bx = (cv.x - c0.x) / CARD_PX.h, by = (cv.y - c0.y) / CARD_PX.h;
    let tx = c0.x, ty = c0.y;
    const kl = k[li] ?? 0;
    const t = smoothstep(kl);
    if (t > 0) {
      // Flat: scaled to fit, centred where the slid layer's centre is, kept inside the stage.
      const sc = Math.min(FLAT_MAX, (size.w - 2 * FLAT_MX) / CARD_PX.w, (size.h - 2 * FLAT_MY) / CARD_PX.h);
      const hw = (CARD_PX.w * sc) / 2, hh = (CARD_PX.h * sc) / 2;
      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      const cx = clamp((cu.x + cv.x) / 2, FLAT_MX + hw, size.w - FLAT_MX - hw);
      const cy = clamp((cu.y + cv.y) / 2, FLAT_MY + hh, size.h - FLAT_MY - hh);
      const mix = (from: number, to: number) => from + (to - from) * t;
      ax = mix(ax, sc); ay = mix(ay, 0); bx = mix(bx, 0); by = mix(by, sc);
      tx = mix(tx, cx - hw); ty = mix(ty, cy - hh);
    }
    const f = 1 - (1 - DIM) * d * (1 - kl);
    // The open layer (and one on its way back) draws over the rest, so its card reads whole.
    const lift = li === active ? 2000 : kl > 0.001 ? 1000 : 0;
    const s = card.el.style;
    s.transform = `matrix(${ax.toFixed(5)},${ay.toFixed(5)},${bx.toFixed(5)},${by.toFixed(5)},${tx.toFixed(2)},${ty.toFixed(2)})`;
    // Lifted, the card is opaque: nothing under it should show through the text.
    s.opacity = (CARD_O + (1 - CARD_O) * t) * f + '';
    s.zIndex = String(li + lift);
    s.visibility = 'visible';
    card.play(li === active && kl > 0.05);
  });
}

/** Whether a point (client px) is on a card: the open one is read where it is, not where its layer rests. */
export function cardAt(cards: Card[], li: number, x: number, y: number): boolean {
  const el = cards[li]?.card.el;
  if (!el) return false;
  const b = el.getBoundingClientRect();
  return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
}

/** One label per layer, top layer first in the DOM; data-li is the 3D index (bottom = 0). */
export function makeLayerLabels(container: HTMLElement, p: Project) {
  container.replaceChildren(
    ...p.layers.map((layer, i) => {
      const span = document.createElement('span');
      span.className = 'seam-spec lbl';
      span.dataset.li = String(p.layers.length - 1 - i);
      span.textContent = layer.label;
      return span;
    }),
  );
}

/**
 * Slide the open layer out toward its near edge (south) and fade the others. Call after layoutStack.
 * @param k pull-out progress per layer, 3D index (bottom = 0)
 * @param d how far the deck is in its "one layer open" state, 0..1
 * @param active the open layer, 3D index, or -1
 */
export function poseStack(S: Stack, k: number[], d: number, active: number) {
  for (let li = 0; li < S.n; li++) {
    const g = S.layers[li];
    const kl = k[li] ?? 0;
    const sk = smoothstep(kl);
    g.position.z = SLIDE * sk;

    // The others fade; the open layer's own slab fades as its card lifts off it (placeCards).
    const f = (1 - (1 - DIM) * d * (1 - kl)) * (1 - sk);
    // The open layer (and one on its way back) draws over the rest, so its card reads whole.
    const lift = li === active ? 2000 : kl > 0.001 ? 1000 : 0;
    g.traverse((o) => {
      const x = o as Faded;
      if (!x.material || x.userData.ro0 === undefined) return;
      x.renderOrder = x.userData.ro0 + lift;
      if (o === S.edges[li]) return;
      x.material.opacity = (x.userData.o0 ?? 1) * f;
    });
    S.edges[li].material.opacity *= f;
  }
  S.leaders.material.opacity *= 1 - (1 - DIM) * d;
}

/**
 * The layer a ray meets where the layers rest (never where an open one has slid to), so moving down
 * the stack opens each layer in turn: the highest one first. 3D index, or -1.
 */
export function restingLayerAt(S: Stack, ray: Ray, gap: number): number {
  const { origin: o, direction: d } = ray;
  if (Math.abs(d.y) < 1e-6) return -1;
  for (let li = S.n - 1; li >= 0; li--) {
    const t = (li * gap - o.y) / d.y;
    const px = o.x + d.x * t;
    const pz = o.z + d.z * t;
    if (Math.abs(px) <= W2 && Math.abs(pz) <= D2) return li;
  }
  return -1;
}

/** The layer label (beside the stack) under a point, 3D index, or -1. */
export function labelAt(labels: HTMLElement, x: number, y: number): number {
  for (const el of Array.from(labels.children) as HTMLElement[]) {
    if (el.style.opacity === '0') continue;
    const b = el.getBoundingClientRect();
    if (x >= b.left - 6 && x <= b.right + 6 && y >= b.top - 6 && y <= b.bottom + 6) return Number(el.dataset.li);
  }
  return -1;
}

/**
 * Put each label beside the far right corner of its layer, where it rests. While a card is out the
 * labels stay as a way to pick another layer: the open one full, the others faint.
 * @param vis how much the labels below the top one show (they come in as the stack opens)
 */
export function placeLayerLabels(
  labels: HTMLElement, S: Stack, cam: Camera, v: Vector3,
  size: { w: number; h: number; gap: number }, vis: number, k: number[], d: number,
) {
  for (const el of Array.from(labels.children) as HTMLElement[]) {
    const li = Number(el.dataset.li);
    if (!S.layers[li]) continue;
    v.set(W2, li * size.gap, -D2).project(cam);
    const x = (v.x * 0.5 + 0.5) * size.w;
    const y = (-v.y * 0.5 + 0.5) * size.h;
    el.style.transform = `translate(${(x + 14).toFixed(1)}px, ${(y - 10).toFixed(1)}px)`;
    const f = 1 - 0.55 * d * (1 - (k[li] ?? 0));
    el.style.opacity = String((li === S.n - 1 ? 1 : vis) * f);
  }
}

/** Ease every layer's pull-out toward 1 for the open one, 0 for the rest. Returns true while any still moves. */
export function easePulls(k: number[], active: number, rate: number, reduced: boolean): boolean {
  let moving = false;
  for (let li = 0; li < k.length; li++) {
    const to = li === active ? 1 : 0;
    const next = reduced ? to : k[li] + (to - k[li]) * rate;
    if (Math.abs(next - to) > 0.002) { moving = true; k[li] = next; }
    else k[li] = to;
  }
  return moving;
}
