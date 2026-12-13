/**
 * Lens depth, an easter egg: what lies under both sides. Shake the held lens (or press Page Down
 * while it has focus) and it breaks through a level; let go and it comes back up, so a visitor can
 * never get lost down there. Nothing on the page points to it.
 *
 *   depth 2 · structure   the bare skeleton: every box the served page lays out, no text
 *   depth 3 · source      the page as markup, each element's own tag written where it sits
 *
 * Everything is measured from the live served layer when a dive starts (so it is always true),
 * cached in page coordinates, and drawn on one fixed canvas only inside the lens diamond.
 * Colours come from the blueprint tokens.
 */

export const DEPTHS = [
  { level: 1, name: 'blueprint' },
  { level: 2, name: 'structure' },
  { level: 3, name: 'source' },
] as const;
export const MAX_DEPTH = DEPTHS.length;

interface Item {
  x: number; y: number; w: number; h: number;
  /** Nesting below the served layer: deeper boxes draw fainter. */
  nest: number;
  tag: string;
  /** Depth 3: wrapped lines of this element's markup (only elements that hold text, or sections). */
  src: string[] | null;
  /** Depth 3: the markup's size, up to the element's own font size, so big type stays big. */
  fs: number;
  section: boolean;
}

interface Palette { surface: string; wire: string; line: string; measure: string; muted: string }

const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const font = (px: number) => `500 ${px}px ${MONO}`;
const LABEL = 11;
/** Markup never runs past this many lines, and never grows past this size. */
const MAX_LINES = 3;
const MAX_FS = 64;
const SKIP = '.glass, .glass-home, .glass-hint, .glass-defs, .home-at, script, style, br';

/** The same colour at alpha 0, so a gradient to it fades without passing through grey. */
const clearOf = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 'transparent';
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, 0)`;
};

export class LensDepth {
  private ctx: CanvasRenderingContext2D;
  private items: Item[] = [];
  private pal: Palette;
  private dpr = 1;
  private dirty: { x: number; y: number; w: number; h: number } | null = null;

  constructor(private canvas: HTMLCanvasElement, private served: HTMLElement, themeEl: HTMLElement) {
    this.ctx = canvas.getContext('2d')!;
    const cs = getComputedStyle(themeEl);
    const v = (n: string) => cs.getPropertyValue(n).trim();
    this.pal = { surface: v('--surface'), wire: v('--wire'), line: v('--line'), measure: v('--measure'), muted: v('--ink-muted') };
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(innerWidth * this.dpr);
    this.canvas.height = Math.round(innerHeight * this.dpr);
    this.dirty = null;
  }

  /** Read the served page: every laid-out box, and the markup of the ones that hold text. */
  measure() {
    const sy = scrollY, sx = scrollX;
    const out: Item[] = [];
    const walk = (el: Element, nest: number) => {
      for (const c of el.children) {
        if (c.matches(SKIP)) continue;
        const st = getComputedStyle(c);
        if (st.display === 'none' || st.position === 'fixed') continue;
        const r = c.getBoundingClientRect();
        const svg = c instanceof SVGElement;
        if (st.visibility === 'visible' && r.width >= 2 && r.height >= 2) {
          const tag = c.tagName.toLowerCase();
          const section = tag === 'section' || tag === 'footer';
          const text = [...c.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
          let src: string[] | null = null;
          let fs = LABEL;
          if (text || section || svg || tag === 'img') {
            const cls = [...c.classList].filter((k) => !k.startsWith('astro-')).slice(0, 2).join(' ');
            const id = c.id ? ` id="${c.id}"` : '';
            const open = `<${tag}${id}${cls ? ` class="${cls}"` : ''}>`;
            const markup = section ? open : svg || tag === 'img' ? `<${tag}${cls ? ` class="${cls}"` : ''} />` : `${open}${text}</${tag}>`;
            // As large as the element's own type allows while it fits its box in MAX_LINES.
            const width = Math.max(140, r.width);
            fs = section ? LABEL : Math.min(MAX_FS, parseFloat(st.fontSize) || LABEL);
            src = this.wrap(markup, width, fs);
            while (fs > LABEL && src.length > MAX_LINES) {
              fs = Math.max(LABEL, Math.floor(fs * 0.82));
              src = this.wrap(markup, width, fs);
            }
            src = src.slice(0, MAX_LINES);
          }
          out.push({ x: r.left + sx, y: r.top + sy, w: r.width, h: r.height, nest, tag, src, fs, section });
        }
        if (!svg) walk(c, nest + 1);
      }
    };
    walk(this.served, 0);
    this.items = out;
  }

  private wrap(text: string, width: number, px: number) {
    this.ctx.font = font(px);
    const words = text.split(/(?<=[\s>])/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      if (line && this.ctx.measureText(line + w).width > width) { lines.push(line); line = w.trimStart(); }
      else line += w;
      if (lines.length > MAX_LINES) break;
    }
    if (line && lines.length <= MAX_LINES) lines.push(line);
    return lines;
  }

  clear() {
    const d = this.dirty;
    if (!d) return;
    const k = this.dpr;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(d.x * k, d.y * k, d.w * k, d.h * k);
    this.dirty = null;
  }

  /**
   * Draw the lens at (cx, cy), half-diagonal r. `depth` runs 1 → 3 and may be fractional while it
   * sinks or rises: 1 draws nothing, 2 is the skeleton, between 2 and 3 the source fades in over it.
   */
  draw(cx: number, cy: number, r: number, depth: number) {
    this.clear();
    if (depth <= 1.001 || r < 2) return;
    const ctx = this.ctx, k = this.dpr, p = this.pal;
    const box = { x: cx - r - 2, y: cy - r - 2, w: r * 2 + 4, h: r * 2 + 4 };
    this.dirty = box;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.clip();

    // Sinking from the blueprint into the structure: the ground comes up over what was there.
    const a2 = Math.min(1, depth - 1);
    ctx.globalAlpha = a2;
    ctx.fillStyle = p.surface;
    ctx.fillRect(box.x, box.y, box.w, box.h);

    const ox = scrollX, oy = scrollY;
    const hit = this.items.filter((it) => {
      const x = it.x - ox, y = it.y - oy;
      return x < box.x + box.w && x + it.w > box.x && y < box.y + box.h && y + it.h > box.y;
    });

    // Depth 2: the skeleton. Deeper nesting, fainter line; the source fades it back as it comes in.
    const a3 = Math.max(0, Math.min(1, depth - 2));
    ctx.lineWidth = 1;
    ctx.font = font(LABEL);
    ctx.textBaseline = 'top';
    for (const it of hit) {
      const x = it.x - ox, y = it.y - oy;
      ctx.globalAlpha = a2 * (1 - a3 * 0.75) * Math.max(0.4, 1 - it.nest * 0.06);
      ctx.strokeStyle = p.wire;
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(it.w) - 1, Math.round(it.h) - 1);
      if (it.w >= 72 && it.h >= 26 && a3 < 0.5) {
        ctx.fillStyle = p.muted;
        ctx.fillText(it.tag, x + 6, y + 6);
      }
    }

    // Depth 3: the markup, in redline, where each element sits.
    if (a3 > 0) {
      for (const it of hit) {
        if (!it.src) continue;
        const x = it.x - ox, y = it.y - oy;
        const lh = Math.round(it.fs * 1.3);
        ctx.globalAlpha = a3;
        ctx.font = font(it.fs);
        ctx.fillStyle = it.section ? p.measure : p.muted;
        it.src.forEach((ln, i) => {
          if (it.section) { ctx.fillText(ln, x, y + 8 + i * lh); return; }
          // Tags in redline, the text they hold in muted ink.
          const parts = ln.split(/(<[^>]*>?)/);
          let tx = x;
          for (const part of parts) {
            if (!part) continue;
            ctx.fillStyle = part.startsWith('<') ? p.measure : p.muted;
            ctx.fillText(part, tx, y + i * lh);
            tx += ctx.measureText(part).width;
          }
        });
      }
    }

    // The deeper it goes, the more the edges close in.
    const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r * 0.95);
    g.addColorStop(0, clearOf(p.surface));
    g.addColorStop(1, p.surface);
    ctx.globalAlpha = Math.min(0.7, (depth - 1) * 0.35);
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.restore();
  }
}
