import Lenis from 'lenis';

/**
 * One Lenis instance for the whole page. Lenis drives the native scroll
 * position, so `scroll` events, position: sticky and IntersectionObserver all
 * keep working. It honours prefers-reduced-motion by itself (respectReducedMotion).
 */
export const lenis = new Lenis({ autoRaf: true });

const header = document.querySelector<HTMLElement>('[data-site-header]');

// Keep --header-h true so scroll-padding-top and sticky offsets match the header at every width.
const syncHeaderHeight = () =>
  document.documentElement.style.setProperty('--header-h', `${header?.offsetHeight ?? 0}px`);
syncHeaderHeight();
if (header && 'ResizeObserver' in window) new ResizeObserver(syncHeaderHeight).observe(header);

// In-page anchors scroll through Lenis and move focus to the target. Lenis applies the
// html scroll-padding-top (the header height) itself.
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href*="#"]');
  if (!link) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
  const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (!target) return;

  event.preventDefault();
  lenis.scrollTo(target);
  target.focus({ preventScroll: true });
  history.pushState(null, '', url.hash);
});
