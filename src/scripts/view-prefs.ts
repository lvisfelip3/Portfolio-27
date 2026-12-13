/**
 * Visitor view preferences, kept in localStorage and mirrored on <html> so CSS
 * can read them before any script runs (BaseLayout applies them inline):
 *
 *   glass  true: the hero glass disc is out      html[data-glass="home"] when false (the default:
 *                                                a first visit lands it in its home ring, hero-glass.ts)
 *   lens   true: the inspector lens floats       html[data-lens="docked"] when false:
 *                                                no lens, the Served | Blueprint switch sits in the header
 *   mode   the side the page was last on         a reload starts there (?mode= in the URL wins);
 *                                                BaseLayout sets html[data-start] before first paint
 *   seen   true once the lens tour has run      later visits skip the tour (and the disc's fall-in):
 *                                                the lens pops in parked
 *   grabbed true once the disc has been picked up  the drag hint on the disc never shows again
 *
 * `seam:prefs` fires on window after every change.
 */
import type { Mode } from '../components/blueprint/mode';

export interface ViewPrefs {
  glass: boolean;
  lens: boolean;
  mode: Mode;
  seen: boolean;
  grabbed: boolean;
}

export const PREFS_KEY = 'seam:view';
export const PREFS_CHANGE = 'seam:prefs';

const DEFAULTS: ViewPrefs = { glass: false, lens: true, mode: 'served', seen: false, grabbed: false };

/** Query parameter that picks the side: ?mode=blueprint (served is the default and leaves no param). */
export const MODE_PARAM = 'mode';

const isMode = (v: unknown): v is Mode => v === 'served' || v === 'blueprint';

export const readPrefs = (): ViewPrefs => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
};

/** Mirror prefs on <html>. Keep in step with the inline copy in BaseLayout.astro. */
export const applyPrefs = (p: ViewPrefs) => {
  const html = document.documentElement;
  if (p.glass) delete html.dataset.glass;
  else html.dataset.glass = 'home';
  if (p.lens) delete html.dataset.lens;
  else html.dataset.lens = 'docked';
};

export const setPref = <K extends keyof ViewPrefs>(key: K, value: ViewPrefs[K]) => {
  const next = { ...readPrefs(), [key]: value };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the change still applies to this visit */
  }
  applyPrefs(next);
  dispatchEvent(new CustomEvent<ViewPrefs>(PREFS_CHANGE, { detail: next }));
};

/** Current prefs as the page shows them (glass and lens work even when storage is blocked). */
export const currentPrefs = (): ViewPrefs => {
  const html = document.documentElement;
  return { ...readPrefs(), glass: html.dataset.glass !== 'home', lens: html.dataset.lens !== 'docked' };
};

/** The side a page load starts on: ?mode= in the URL, else the last side saved, else served. Keep in step with BaseLayout. */
export const startMode = (): Mode => {
  const q = new URLSearchParams(location.search).get(MODE_PARAM);
  if (isMode(q)) return q;
  const saved = readPrefs().mode;
  return isMode(saved) ? saved : 'served';
};

/** Save the side and mirror it in the URL (?mode=blueprint, or no param for served), so the address can be shared. */
export const rememberMode = (mode: Mode) => {
  if (readPrefs().mode !== mode) setPref('mode', mode);
  const url = new URL(location.href);
  if (mode === 'blueprint') url.searchParams.set(MODE_PARAM, mode);
  else url.searchParams.delete(MODE_PARAM);
  if (url.href !== location.href) history.replaceState(history.state, '', url);
};

export const onPrefs = (fn: (p: ViewPrefs) => void, signal?: AbortSignal) =>
  addEventListener(PREFS_CHANGE, (e) => fn((e as CustomEvent<ViewPrefs>).detail), { signal });
