import type { LayerArt, Project, StackLayer } from '../../data/projects';
import { LOGOS, type LogoId } from './logos';

/**
 * The face of a layer card: what a layer shows when it is pulled out of the
 * stack (Work section and build pages, blueprint side). A DOM element, not a
 * texture: the drawing is inline SVG and the first screen a real <img>, so the
 * browser draws text, lines and the screenshot sharp at whatever size and angle
 * the card ends up on screen. deck.ts places it over its layer every frame.
 *
 * Drawn for the size it is seen at: the card is the layer's size in world units
 * (CARD_PX, one CSS px per unit), which on screen is roughly 260 to 340 px wide,
 * seen at an angle. So one idea per card, few words, nothing under 11 px:
 *  - a header: the lead technology (mark and name) and the others as marks only;
 *  - under it, one drawing (screen, tree, flow, er, cluster) or the layer's nodes.
 * Colours are the blueprint tokens, read where the card lives.
 */

export const CARD_PX = { w: 320, h: 220 };
const W = CARD_PX.w;
const H = CARD_PX.h;

const PAD = 14;
/** Header band: the lead mark and name, the other marks on the right. */
const HEAD = 44;
/** The drawing's box, under the header. */
const BODY = { x: PAD, y: HEAD + 12, w: W - 2 * PAD, h: H - HEAD - 12 - PAD };
/** IBM Plex Mono advances 0.6 em per glyph: enough to lay text out without measuring it. */
const MONO_ADVANCE = 0.6;
/** Body text size; nothing on a card is smaller than MIN_PX. */
const TEXT_PX = 12;
const MIN_PX = 11;
const LINE = 1.25;

const C = {
  ground: 'var(--surface)',
  fill: 'var(--surface-raised)',
  ink: 'var(--ink)',
  muted: 'var(--ink-muted)',
  wire: 'var(--wire)',
  measure: 'var(--measure)',
};

type Align = 'left' | 'center' | 'right';
const ANCHOR = { left: 'start', center: 'middle', right: 'end' } as const;

const n = (v: number) => String(Math.round(v * 100) / 100);
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const textW = (s: string, px: number) => s.length * px * MONO_ADVANCE;

/** Stroke style: colour, width, optional opacity and dash. */
const stroke = (color: string, width = LINE, opacity = 1, dash?: string) =>
  `fill:none;stroke:${color};stroke-width:${width}${opacity < 1 ? `;stroke-opacity:${opacity}` : ''}${dash ? `;stroke-dasharray:${dash}` : ''}`;

/** Live dashes: 5 on, 4 off, one period every 500 ms. */
const FLOW_DASH = '5 4';
const FLOW_PERIOD = 9;
const FLOW_MS = 500;

export class LayerCard {
  readonly el = document.createElement('div');
  /** True when the drawing moves (data flowing in): play() runs it while the card is open. */
  readonly live: boolean;
  private out: string[] = [];
  private flows: Animation[] = [];
  private playing = false;

  constructor(private layer: StackLayer, private index: number, project: Project) {
    const art = layer.art ?? (layer.kind === 'design' ? { kind: 'shot' as const } : undefined);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.live = art?.kind === 'flow' && !!art.live && !reduced;
    const src = art?.kind === 'shot' ? project.shots[0]?.src : undefined;

    this.draw(art, !!src);
    this.el.style.cssText =
      `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;visibility:hidden`;
    this.el.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ` +
      `style="display:block;overflow:visible;font-family:var(--font-mono);font-weight:500" aria-hidden="true">${this.out.join('')}</svg>`;
    this.out = [];
    if (src) this.el.append(this.shotImage(src));

    if (this.live) {
      this.flows = Array.from(this.el.querySelectorAll<SVGElement>('[data-flow]'), (path) => {
        const a = path.animate(
          [{ strokeDashoffset: '0' }, { strokeDashoffset: String(-FLOW_PERIOD) }],
          { duration: FLOW_MS, iterations: Infinity },
        );
        a.pause();
        return a;
      });
    }
  }

  /** Run or hold the flowing data (live drawings only). */
  play(on: boolean) {
    if (on === this.playing || !this.flows.length) return;
    this.playing = on;
    for (const a of this.flows) on ? a.play() : a.pause();
  }

  destroy() {
    for (const a of this.flows) a.cancel();
    this.el.remove();
  }

  private draw(art: LayerArt | undefined, hasShot: boolean) {
    this.rect(0, 0, W, H, `fill:${C.fill}`);
    // The design card is the screen itself, edge to edge: no header.
    if (art?.kind === 'shot') {
      if (!hasShot) this.shotPlaceholder();
      this.rect(0.5, 0.5, W - 1, H - 1, stroke(C.measure, 1));
      return;
    }
    this.header();
    const a = BODY;
    if (!art) this.nodes(a);
    else if (art.kind === 'tree') this.tree(art, a);
    else if (art.kind === 'flow') this.flow(art, a);
    else if (art.kind === 'er') this.er(art, a);
    else if (art.kind === 'cluster') this.cluster(art, a);
    this.rect(0.5, 0.5, W - 1, H - 1, stroke(C.measure, 1));
  }

  // Primitives -----------------------------------------------------------------------------------

  private rect(x: number, y: number, w: number, h: number, style: string) {
    this.out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" style="${style}"/>`);
  }

  private path(d: string, style: string, attrs = '') {
    this.out.push(`<path d="${d}" style="${style}"${attrs}/>`);
  }

  /** One line of text, centred on y. Squeezed to maxW (as a last resort) when it would run longer. */
  private text(s: string, x: number, y: number, px: number, color: string, align: Align = 'center', maxW?: number) {
    const fit = maxW && textW(s, px) > maxW ? ` textLength="${n(maxW)}" lengthAdjust="spacingAndGlyphs"` : '';
    this.out.push(
      `<text x="${n(x)}" y="${n(y)}" font-size="${px}" text-anchor="${ANCHOR[align]}" dominant-baseline="central"` +
      ` style="fill:${color}"${fit}>${esc(s)}</text>`,
    );
  }

  /**
   * A label inside a box, centred: on one line if it fits, else broken at spaces (or underscores)
   * into two, else a step smaller; squeezed only if nothing else fits.
   */
  private label(s: string, cx: number, cy: number, maxW: number, maxH: number, px = TEXT_PX, color = C.ink) {
    for (const size of [px, Math.max(MIN_PX, px - 1)]) {
      if (textW(s, size) <= maxW) return this.text(s, cx, cy, size, color, 'center');
      const lines = this.wrap(s.replace(/_/g, ' '), size, maxW);
      if (lines && lines.length * size * 1.15 <= maxH) {
        const lh = size * 1.15;
        lines.forEach((l, k) => this.text(l, cx, cy + (k - (lines.length - 1) / 2) * lh, size, color, 'center'));
        return;
      }
    }
    this.text(s, cx, cy, MIN_PX, color, 'center', maxW);
  }

  /** Two lines at most, each within maxW; null when the words do not fit that way. */
  private wrap(s: string, px: number, maxW: number): string[] | null {
    const words = s.split(' ');
    if (words.length < 2) return null;
    for (let cut = 1; cut < words.length; cut++) {
      const a = words.slice(0, cut).join(' ');
      const b = words.slice(cut).join(' ');
      if (textW(a, px) <= maxW && textW(b, px) <= maxW) return [a, b];
    }
    return null;
  }

  private logo(id: LogoId, x: number, y: number, size: number, color = C.ink) {
    const L: { d: string[]; evenodd?: boolean } = LOGOS[id];
    const rule = L.evenodd ? 'evenodd' : 'nonzero';
    this.out.push(
      `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})" style="fill:${color};fill-rule:${rule}">` +
      L.d.map((d) => `<path d="${d}"/>`).join('') + '</g>',
    );
  }

  /** Diagonal hatching inside a box (a nested svg clips it). */
  private hatch(x: number, y: number, w: number, h: number, color: string, opacity: number, step: number) {
    let d = '';
    for (let k = -h; k < w; k += step) d += `M${n(k)} ${n(h)}L${n(k + h)} 0`;
    this.out.push(
      `<svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"><path d="${d}" style="${stroke(color, 1, opacity)}"/></svg>`,
    );
  }

  private box(x: number, y: number, w: number, h: number, label: string, strong = false, px = TEXT_PX) {
    this.rect(x, y, w, h, `fill:${C.ground};stroke:${strong ? C.measure : C.wire};stroke-width:${strong ? 1.5 : LINE}`);
    if (label) this.label(label, x + w / 2, y + h / 2, w - 10, h - 4, px);
  }

  /** @param flow a live dash that play() sets moving */
  private arrow(x0: number, y0: number, x1: number, y1: number, color: string, flow = false) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    const head = 7;
    const ex = x1 - Math.cos(a) * head * 0.8, ey = y1 - Math.sin(a) * head * 0.8;
    this.path(`M${n(x0)} ${n(y0)}L${n(ex)} ${n(ey)}`, stroke(color, LINE, 1, flow ? FLOW_DASH : undefined), flow ? ' data-flow=""' : '');
    const p = [
      [x1, y1],
      [x1 - Math.cos(a - 0.45) * head, y1 - Math.sin(a - 0.45) * head],
      [x1 - Math.cos(a + 0.45) * head, y1 - Math.sin(a + 0.45) * head],
    ];
    this.out.push(`<polygon points="${p.map(([px, py]) => `${n(px)},${n(py)}`).join(' ')}" style="fill:${color}"/>`);
  }

  // Header ---------------------------------------------------------------------------------------

  /**
   * The layer number, then the lead technology (mark and name), the other marks small and muted on
   * the right. A layer without logos shows its label instead.
   */
  private header() {
    const cy = PAD + 14;
    const num = String(this.index + 1).padStart(2, '0');
    this.text(num, PAD, cy, MIN_PX, C.measure, 'left');
    let x = PAD + textW(num, MIN_PX) + 10;
    const [lead, ...rest] = this.layer.logos ?? [];

    const restW = rest.length * 24;
    if (lead) {
      this.logo(lead.id, x, cy - 12, 24);
      x += 32;
    }
    const name = lead ? (lead.note ?? LOGOS[lead.id].name) : this.layer.label;
    this.text(name, x, cy, 15, C.ink, 'left', W - PAD - restW - 8 - x);
    rest.forEach((l, k) => {
      this.logo(l.id, W - PAD - 16 - (rest.length - 1 - k) * 24, cy - 8, 16, C.muted);
    });
    this.path(`M${PAD} ${HEAD + 0.5}H${W - PAD}`, stroke(C.wire, 1, 0.45));
  }

  // Drawings -------------------------------------------------------------------------------------

  private shotPlaceholder() {
    this.hatch(0, 0, W, H, C.wire, 0.3, 10);
    this.rect(W / 2 - 62, H / 2 - 14, 124, 28, `fill:${C.fill}`);
    this.text('[screenshot]', W / 2, H / 2, 13, C.muted);
  }

  /** The first screen, edge to edge, anchored at the top like the served frame. */
  private shotImage(src: string) {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    img.style.cssText =
      `position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;` +
      `object-fit:cover;object-position:center top;border:1px solid var(--measure);background:var(--surface)`;
    return img;
  }

  /** No drawing given: the layer's nodes as boxes, three to a row. */
  private nodes(a: Area) {
    const nodes = this.layer.nodes;
    const count = nodes.length;
    if (!count) return;
    const cols = Math.min(3, count);
    const rows = Math.ceil(count / cols);
    const gap = 10;
    const cw = (a.w - gap * (cols - 1)) / cols;
    const ch = Math.min(44, (a.h - gap * (rows - 1)) / rows);
    const y0 = a.y + (a.h - (ch * rows + gap * (rows - 1))) / 2;
    nodes.forEach((node, k) => {
      const x = a.x + (cw + gap) * (k % cols);
      const y = y0 + (ch + gap) * Math.floor(k / cols);
      this.box(x, y, cw, ch, node.redacted ? '' : node.n, k === 0);
      if (node.redacted) this.hatch(x, y, cw, ch, C.measure, 0.55, 7);
    });
  }

  /** One box feeding the ones under it. */
  private tree(art: Extract<LayerArt, { kind: 'tree' }>, a: Area) {
    const rw = 116, rh = 34;
    const rx = a.x + (a.w - rw) / 2, ry = a.y + 8;
    const count = art.leaves.length;
    const gap = 16;
    const lw = Math.min(140, (a.w - gap * (count - 1)) / count);
    const lh = 38;
    const ly = a.y + a.h - lh - 6;
    const busY = (ry + rh + ly) / 2;
    const total = lw * count + gap * (count - 1);
    const lx0 = a.x + (a.w - total) / 2;
    const centres = art.leaves.map((_, k) => lx0 + k * (lw + gap) + lw / 2);
    this.path(
      `M${n(rx + rw / 2)} ${n(ry + rh)}V${n(busY)}M${n(centres[0])} ${n(busY)}H${n(centres[count - 1])}`,
      stroke(C.wire),
    );
    art.leaves.forEach((leaf, k) => {
      this.arrow(centres[k], busY, centres[k], ly, C.wire);
      this.box(centres[k] - lw / 2, ly, lw, lh, leaf, false, 13);
    });
    this.box(rx, ry, rw, rh, art.root, true, 13);
  }

  /** Sources on the left, an optional gate, one target on the right. */
  private flow(art: Extract<LayerArt, { kind: 'flow' }>, a: Area) {
    const count = art.sources.length;
    const sw = Math.min(128, a.w * 0.44);
    const rowH = Math.min(44, a.h / count);
    const sh = Math.min(32, rowH - 8);
    const sy0 = a.y + (a.h - rowH * count) / 2 + (rowH - sh) / 2;
    const tw = Math.min(88, a.w * 0.3);
    const th = Math.min(a.h - 8, rowH * count - 8);
    const tx = a.x + a.w - tw;
    const ty = a.y + (a.h - th) / 2;
    const gx = art.gate ? a.x + sw + (tx - a.x - sw) * 0.62 : 0;

    art.sources.forEach((s, k) => {
      const y = sy0 + k * rowH;
      const cy = y + sh / 2;
      this.box(a.x, y, sw, sh, '');
      if (s.logo) {
        this.logo(s.logo, a.x + 8, cy - 8, 16);
        this.text(s.name, a.x + 32, cy, TEXT_PX, C.ink, 'left', sw - 40);
      } else {
        this.label(s.name, a.x + sw / 2, cy, sw - 12, sh - 4);
      }
      const ey = ty + th * ((k + 0.5) / count);
      this.arrow(a.x + sw, cy, tx - 1, ey, C.measure, !!art.live);
    });

    if (art.gate) {
      this.path(`M${n(gx)} ${n(ty - 4)}V${n(ty + th + 4)}`, stroke(C.ink, 2.5));
      this.rect(gx - textW(art.gate, MIN_PX) / 2 - 4, ty - 20, textW(art.gate, MIN_PX) + 8, 15, `fill:${C.fill}`);
      this.text(art.gate, gx, ty - 12, MIN_PX, C.ink);
    }
    this.box(tx, ty, tw, th, art.into, true, 13);
  }

  /** Tables by name only (columns would be unreadable at this size), joined by crow's feet. */
  private er(art: Extract<LayerArt, { kind: 'er' }>, a: Area) {
    const cols = Math.max(...art.tables.map((t) => t.at[0])) + 1;
    const rows = Math.max(...art.tables.map((t) => t.at[1])) + 1;
    const gx = 16, gy = 16;
    const bw = (a.w - gx * (cols - 1)) / cols;
    const bh = Math.min(32, (a.h - gy * (rows - 1)) / rows);
    const y0 = a.y + (a.h - (bh * rows + gy * (rows - 1))) / 2;
    const boxes = art.tables.map((t) => ({ x: a.x + (bw + gx) * t.at[0], y: y0 + (bh + gy) * t.at[1], w: bw, h: bh }));

    // Relations under the tables: a bar at the "one" end, a crow's foot at the "many" end.
    let d = '';
    for (const [one, many] of art.rels) {
      const A = boxes[one], B = boxes[many];
      if (!A || !B) continue;
      const ta = art.tables[one].at, tb = art.tables[many].at;
      let p0: [number, number], p1: [number, number];
      if (ta[1] === tb[1]) {
        const y = A.y + A.h / 2;
        p0 = [ta[0] < tb[0] ? A.x + A.w : A.x, y];
        p1 = [ta[0] < tb[0] ? B.x : B.x + B.w, y];
      } else {
        const x = ta[0] === tb[0] ? A.x + A.w / 2 : (A.x + A.w / 2 + B.x + B.w / 2) / 2;
        p0 = [x, ta[1] < tb[1] ? A.y + A.h : A.y];
        p1 = [x, ta[1] < tb[1] ? B.y : B.y + B.h];
      }
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      const ux = (p1[0] - p0[0]) / len, uy = (p1[1] - p0[1]) / len;
      d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`;
      // one: a bar across the line
      d += `M${n(p0[0] + ux * 4 - uy * 4)} ${n(p0[1] + uy * 4 + ux * 4)}L${n(p0[0] + ux * 4 + uy * 4)} ${n(p0[1] + uy * 4 - ux * 4)}`;
      // many: three prongs opening onto the table
      const bx = p1[0] - ux * 6, by = p1[1] - uy * 6;
      for (const s of [-1, 0, 1]) d += `M${n(bx)} ${n(by)}L${n(p1[0] - uy * 4.5 * s)} ${n(p1[1] + ux * 4.5 * s)}`;
    }
    if (d) this.path(d, stroke(C.wire));

    art.tables.forEach((t, k) => {
      const b = boxes[k];
      this.box(b.x, b.y, b.w, b.h, '');
      this.label(t.name, b.x + b.w / 2, b.y + b.h / 2, b.w - 8, b.h - 2, MIN_PX);
    });
  }

  /** Machines with workloads on them: the first workload marked. */
  private cluster(art: Extract<LayerArt, { kind: 'cluster' }>, a: Area) {
    this.rect(a.x, a.y, a.w, a.h, stroke(C.wire, LINE, 0.8, '5 4'));
    const count = Math.max(1, art.machines);
    const pad = 12;
    const mw = (a.w - pad * (count + 1)) / count;
    const my = a.y + pad, mh = a.h - 2 * pad;
    for (let m = 0; m < count; m++) {
      const mx = a.x + pad + m * (mw + pad);
      this.rect(mx, my, mw, mh, `fill:${C.ground};stroke:${C.wire};stroke-width:${LINE}`);
      const r = Math.min(mw * 0.22, mh / (art.pods * 2.5));
      for (let p = 0; p < art.pods; p++) {
        const cy = my + (mh / art.pods) * (p + 0.5);
        this.hex(mx + mw / 2, cy, r, m === 0 && p === 0);
      }
    }
  }

  private hex(cx: number, cy: number, r: number, strong: boolean) {
    const pts: string[] = [];
    for (let k = 0; k < 6; k++) {
      const ang = Math.PI / 6 + (k * Math.PI) / 3;
      pts.push(`${n(cx + Math.cos(ang) * r)},${n(cy + Math.sin(ang) * r)}`);
    }
    this.out.push(`<polygon points="${pts.join(' ')}" style="${stroke(strong ? C.measure : C.ink, strong ? 1.75 : LINE)}"/>`);
  }
}

interface Area { x: number; y: number; w: number; h: number }
