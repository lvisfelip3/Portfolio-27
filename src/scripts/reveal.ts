/**
 * Reveal [data-rv] elements as they scroll into view.
 *
 * Not IntersectionObserver on purpose: the blueprint layer is clipped by the
 * lens, and IntersectionObserver applies clip-path, so blueprint twins would
 * never count as visible. Measuring rects works for both layers alike.
 *
 * Kinds (data-rv="<kind>", styles in global.css): rise (plain data-rv), head, deal, row, sweep,
 * open. This script numbers each block's [data-rv-i] parts (--k) for the stagger, decodes the
 * eyebrow of a head, and on the blueprint side writes one string beside a block while its reveal
 * runs: the kind, what moves, and its real length and progress, read from the running animations.
 *
 * Entry order (entry.ts): on a page with the seam view, only the first section reveals on load.
 * Everything below waits for the lens tour to finish, or for the visitor to scroll or interact.
 */
import { ENTRY, INTRO_DONE } from './entry';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let pending = Array.from(document.querySelectorAll<HTMLElement>('[data-rv]'));

pending.forEach((el) => {
  el.querySelectorAll<HTMLElement>('[data-rv-i]').forEach((part, k) => part.style.setProperty('--k', String(k)));
});

/** What each kind moves, for the blueprint note. */
const WHAT: Record<string, (el: HTMLElement) => string> = {
  rise: () => 'rise · 28px up',
  head: () => 'head · decode + wipe up',
  deal: (el) => `deal · ${el.querySelectorAll('.ptab').length} cards 90ms apart + focus`,
  row: () => 'row · draw line + slide in',
  sweep: () => 'sweep · mask left → right',
  open: () => 'open · inset 50% → 0',
};

/** Eyebrow decode: glyphs settle into the real text, left to right. Mono, so the width never changes. */
const GLYPHS = '01<>/_=+#';
const decode = (el: HTMLElement) => {
  const text = el.textContent ?? '';
  const t0 = performance.now();
  const dur = 560;
  const tick = (now: number) => {
    const p = Math.min(1, (now - t0) / dur);
    const fixed = Math.floor(p * text.length);
    el.textContent = [...text]
      .map((ch, i) => (i < fixed || ch === ' ' || ch === '·' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]))
      .join('');
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = text;
  };
  requestAnimationFrame(tick);
};

// Blueprint notes live in the blueprint layer, so the lens clips them like everything else there.
const layer = document.querySelector<HTMLElement>('[data-layer="blueprint"]');
let notes: HTMLElement | null = null;
interface Note { el: HTMLElement; block: HTMLElement; what: string; done: boolean }
const live: Note[] = [];
let noteFrame = 0;

const finite = (a: Animation) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime));

const tickNotes = () => {
  noteFrame = 0;
  for (const n of live) {
    if (n.done) continue;
    const anims = n.block.getAnimations({ subtree: true }).filter(finite);
    let end = 0;
    let at = 0;
    for (const a of anims) {
      end = Math.max(end, Number(a.effect?.getComputedTiming().endTime));
      at = Math.max(at, Number(a.currentTime ?? 0));
    }
    const finished = !anims.length || anims.every((a) => a.playState === 'finished');
    const pct = finished ? 100 : Math.min(99, Math.round((at / (end || 1)) * 100));
    n.el.textContent = `${n.what} · ${Math.round(end)}ms · ${pct}%`;
    if (finished) {
      n.done = true;
      const el = n.el;
      window.setTimeout(() => {
        el.removeAttribute('data-live');
        window.setTimeout(() => el.remove(), 500);
      }, 1100);
    }
  }
  for (let i = live.length - 1; i >= 0; i--) if (live[i].done) live.splice(i, 1);
  if (live.length) noteFrame = requestAnimationFrame(tickNotes);
};

const note = (block: HTMLElement) => {
  if (!layer) return;
  if (!notes) {
    notes = document.createElement('div');
    notes.className = 'rv-notes';
    layer.append(notes);
  }
  const kind = block.dataset.rv || 'rise';
  const what = WHAT[kind]?.(block) ?? kind;
  const L = layer.getBoundingClientRect();
  const r = block.getBoundingClientRect();
  const el = document.createElement('span');
  el.className = 'seam-spec seam-spec--tag rv-note';
  // Top-right corner, just above the block: tall blocks start revealing with only their top in view,
  // and the left corner is where component tags already sit.
  el.style.left = `${Math.round(r.right - L.left)}px`;
  el.style.top = `${Math.round(r.top - L.top - 26)}px`;
  el.textContent = what;
  notes.append(el);
  // Next frame: the animations exist once styles have been recalculated.
  requestAnimationFrame(() => {
    el.setAttribute('data-live', '');
    live.push({ el, block, what, done: false });
    if (!noteFrame) noteFrame = requestAnimationFrame(tickNotes);
  });
};

const reveal = (el: HTMLElement) => {
  el.setAttribute('data-in', '');
  if (reduced) return;
  if (el.dataset.rv === 'head') {
    const eyebrow = el.querySelector<HTMLElement>(':scope > .seam-eyebrow');
    if (eyebrow) decode(eyebrow);
  }
  if (layer?.contains(el)) note(el);
};

if (reduced) {
  pending.forEach(reveal);
  pending = [];
} else {
  let frame = 0;
  const root = document.documentElement;
  let held = !!document.querySelector('seam-view') && !root.hasAttribute('data-intro-done');
  const inFirst = (el: HTMLElement) =>
    !!el.closest('[data-layer="served"] > main > :first-child, [data-layer="blueprint"] > :first-child');
  const check = () => {
    frame = 0;
    const line = window.innerHeight * 0.92;
    pending = pending.filter((el) => {
      if (held && !inFirst(el)) return true;
      if (el.getBoundingClientRect().top < line) {
        reveal(el);
        return false;
      }
      return true;
    });
    if (!pending.length) {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);

  if (held) {
    const ac = new AbortController();
    const release = () => {
      if (!held) return;
      held = false;
      ac.abort();
      schedule();
    };
    const opts = { passive: true, signal: ac.signal };
    window.addEventListener(INTRO_DONE, release, { signal: ac.signal });
    for (const type of ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(type, release, opts);
    window.setTimeout(release, ENTRY.fallback);
  }
  schedule();
}
