/**
 * Header island. At the top of the page the header is part of the ground: full width, no box.
 * Once the page scrolls it gathers into a floating pill of liquid glass, the same optics as the
 * hero disc: in Chromium the backdrop is bent at the rim (a displacement map built here for the
 * island's real size) and frosted; elsewhere it is only frosted. The rim catches the light from
 * the pointer, like the disc.
 */
import { canRefract, ISLAND } from './glass-optics';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Rounded-rect displacement map: near the edge each pixel samples from further inside. */
const buildMap = (w: number, h: number, radius: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const rr = Math.min(radius, w / 2, h / 2);
  const b = Math.min(ISLAND.bezel, rr);
  const k = 255 / ISLAND.mapScale;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i + 0.5, y = j + 0.5;
      const dx = x - clamp(x, rr, w - rr), dy = y - clamp(y, rr, h - rr);
      const dist = Math.hypot(dx, dy);
      const edge = rr - dist;
      let vx = 0, vy = 0;
      if (dist > 0 && edge > 0 && edge < b) {
        const pull = ISLAND.pull * (1 - edge / b) ** 2;
        vx = (-dx / dist) * pull;
        vy = (-dy / dist) * pull;
      }
      const o = (j * w + i) * 4;
      img.data[o] = clamp(Math.round(127.5 + vx * k), 0, 255);
      img.data[o + 1] = clamp(Math.round(127.5 + vy * k), 0, 255);
      img.data[o + 2] = 128;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
};

const header = document.querySelector<HTMLElement>('[data-site-header]');
const island = header?.querySelector<HTMLElement>('[data-island]');
const mark = island?.querySelector<HTMLElement>('[data-island-mark]');
const right = island?.querySelector<HTMLElement>('[data-island-r]');

if (header && island && mark && right) {
  // Scrolled: the island floats.
  const sync = () => header.toggleAttribute('data-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', sync, { passive: true });
  sync();

  // Island width: its content side by side plus its own padding and gap, so max-width can ease to it.
  const measure = () => {
    const cs = getComputedStyle(island);
    const gap = parseFloat(cs.getPropertyValue('--island-gap')) || 0;
    const pad = parseFloat(cs.getPropertyValue('--island-pad-l')) + parseFloat(cs.getPropertyValue('--island-pad-r'));
    const w = Math.ceil(mark.getBoundingClientRect().width + right.scrollWidth + gap + pad) + 1;
    header.style.setProperty('--island-w', `${w}px`);
  };
  const ro = new ResizeObserver(measure);
  ro.observe(mark);
  ro.observe(right);
  measure();

  // Blueprint measurements: the island's real box, rewritten whenever it changes size.
  const bp = (k: string) => island.querySelector<HTMLElement>(`[data-bp="${k}"]`);
  const out = { w: bp('w'), h: bp('h'), top: bp('top'), note: bp('note') };
  let mraf = 0;
  const label = () => {
    mraf = 0;
    const r = island.getBoundingClientRect();
    const cs = getComputedStyle(island);
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2, r.width / 2);
    const px = (v: string) => Math.round(parseFloat(v) || 0);
    if (out.w) out.w.textContent = `w ${Math.round(r.width)}`;
    if (out.h) out.h.textContent = `h ${Math.round(r.height)}`;
    if (out.top) out.top.textContent = String(Math.round(r.top));
    if (out.note) out.note.textContent = `r ${Math.round(rad)} · pad ${px(cs.paddingTop)} ${px(cs.paddingRight)} ${px(cs.paddingBottom)} ${px(cs.paddingLeft)} · gap ${px(cs.columnGap)}`;
  };
  new ResizeObserver(() => { if (!mraf) mraf = requestAnimationFrame(label); }).observe(island);
  island.addEventListener('transitionend', () => { if (!mraf) mraf = requestAnimationFrame(label); });
  label();

  // Optics: rebuild the map whenever the island changes size (at most once a frame).
  const filter = document.getElementById('hdr-glass-refract');
  const fe = filter?.querySelector<SVGFEImageElement>('[data-island-map]');
  if (filter && fe && canRefract()) {
    let raf = 0;
    let last = '';
    const rebuild = () => {
      raf = 0;
      const w = Math.round(island.offsetWidth), h = Math.round(island.offsetHeight);
      const radius = parseFloat(getComputedStyle(island).borderTopLeftRadius) || 0;
      const key = `${w}x${h}r${radius}`;
      if (!w || !h || key === last) return;
      const map = buildMap(w, h, radius);
      if (!map) return;
      last = key;
      for (const el of [filter, fe]) {
        el.setAttribute('width', String(w));
        el.setAttribute('height', String(h));
      }
      fe.setAttribute('href', map);
      island.dataset.optics = 'refract';
    };
    new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(rebuild); }).observe(island);
    rebuild();
  }

  // Rim light: from the pointer, like the hero disc.
  let lraf = 0;
  let px = 0, py = 0;
  const light = () => {
    lraf = 0;
    if (!header.hasAttribute('data-scrolled')) return;
    const r = island.getBoundingClientRect();
    const lx = px - (r.left + r.width / 2), ly = (py - (r.top + r.height / 2)) * 4;
    const l = Math.hypot(lx, ly) || 1;
    island.style.setProperty('--glx', (lx / l).toFixed(3));
    island.style.setProperty('--gly', (ly / l).toFixed(3));
  };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    px = e.clientX;
    py = e.clientY;
    if (!lraf) lraf = requestAnimationFrame(light);
  }, { passive: true });
}
