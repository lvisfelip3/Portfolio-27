/**
 * First load, in order: the hero copy rises (reveal.ts), the glass disc is thrown in from the left,
 * arcs across the name and lands in its home (first visit; later visits pop it in), the lens tour runs
 * over the name, and only then does the rest of the page reveal (or as soon as the visitor scrolls
 * or interacts). One thing starts at a time instead of everything in the first second.
 */
export const ENTRY = {
  /** ms after load: the disc's home appears and the disc starts its fall (later visits: it pops in). */
  glass: 600,
  /** ms the disc flies, from off the left edge into the home; the catch settles it ~0.4s more. */
  fall: 1300,
  /** ms after load: the lens grows over the hero name, once the disc has landed. */
  lens: 2300,
  /** ms after load: reveal the rest even if the tour never reports back. */
  fallback: 6900,
  /** ms the visitor stays on the hero, without touching anything, after the tour before the disc shows it can be dragged. */
  hint: 4000,
} as const;

/** Fired on window (and html[data-intro-done] set) when the lens tour has parked. */
export const INTRO_DONE = 'seam:intro-done';

export const introDone = () => {
  document.documentElement.setAttribute('data-intro-done', '');
  window.dispatchEvent(new Event(INTRO_DONE));
};
