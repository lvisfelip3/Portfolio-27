import { buildHref, type Project } from '../data/projects';
import type { WorkStack } from './stack/work-stack';

/**
 * Work section controller. Keeps the served cards and their blueprint twins in
 * step, swaps the panel beside them (served: showcase, blueprint: stack legend;
 * both sides hold both, see Work.astro), switches screenshots, and lazy-loads
 * the 3D stack on the blueprint side (three.js is only fetched when the cell
 * comes near the viewport).
 */
const dataEl = document.querySelector<HTMLScriptElement>('script[data-projects]');
const projects: Project[] = dataEl ? JSON.parse(dataEl.textContent || '[]') : [];

const q = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const qa = <T extends Element>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));

// The served cell is in flow and never clipped, so it is the one to observe and measure.
const cell = q<HTMLElement>('[data-work-cell="served"]');
const stage = q<HTMLElement>('[data-stack-stage="blueprint"]');

if (projects.length && cell) {
  const tabs = qa<HTMLButtonElement>('[data-project-tab]');
  const twins = qa<HTMLElement>('[data-project-tab-twin]');
  const panels = qa<HTMLElement>('[data-show], [data-spec]');
  const visitLinks = qa<HTMLElement>('[data-project-link="visit"]');
  const buildLinks = qa<HTMLElement>('[data-project-link="build"]');
  const statuses = qa<HTMLElement>('[data-stack-status]');
  let current = 0;
  let view: WorkStack | null = null;

  const setStatus = (text: string) => statuses.forEach((el) => (el.textContent = text));
  const setHref = (el: HTMLElement, href: string) => {
    if (el instanceof HTMLAnchorElement) el.href = href;
  };

  const select = (i: number) => {
    if (i === current || !projects[i]) return;
    current = i;
    const p = projects[i];
    tabs.forEach((t, k) => {
      t.classList.toggle('on', k === i);
      t.setAttribute('aria-pressed', String(k === i));
    });
    twins.forEach((t, k) => t.classList.toggle('on', k === i));
    panels.forEach((el) => (el.hidden = Number(el.dataset.show ?? el.dataset.spec) !== i));
    visitLinks.forEach((el) => {
      el.hidden = !p.url;
      if (p.url) setHref(el, p.url);
    });
    buildLinks.forEach((el) => setHref(el, buildHref(p)));
    view?.setProject(p);
  };
  tabs.forEach((tab, i) => tab.addEventListener('click', () => select(i)));

  // Screenshots: a thumbnail shows its screen in the frame above it, on both sides.
  qa<HTMLButtonElement>('[data-shot-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const show = btn.closest<HTMLElement>('[data-show]');
      if (!show) return;
      const k = Number(btn.dataset.shotBtn);
      qa<HTMLButtonElement>('[data-shot-btn]', show).forEach((b) => {
        const on = Number(b.dataset.shotBtn) === k;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      qa<HTMLElement>(`[data-show="${show.dataset.show}"]`).forEach((s) => {
        qa<HTMLElement>('[data-shot]', s).forEach((shot) => (shot.hidden = Number(shot.dataset.shot) !== k));
        qa<HTMLElement>('.wthumb', s).forEach((t, n) => t.classList.toggle('on', n === k));
      });
    });
  });

  // The legend under the stack: pointing at a row opens its layer; an open layer fades the other rows.
  const legendAt = (x: number, y: number) => {
    for (const row of qa<HTMLElement>(`[data-work-cell="blueprint"] [data-spec="${current}"] [data-row]`)) {
      const r = row.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return Number(row.dataset.row);
    }
    return -1;
  };
  const onActive = (i: number) => {
    qa<HTMLElement>('[data-spec]').forEach((legend) => {
      legend.toggleAttribute('data-active', i >= 0);
      qa<HTMLElement>('[data-row]', legend).forEach((row) => row.toggleAttribute('data-on', Number(row.dataset.row) === i));
    });
  };

  const load = async () => {
    const canvas = q<HTMLCanvasElement>('[data-stack-canvas]');
    const labels = q<HTMLElement>('[data-stack-labels]');
    const served = cell.closest('[data-theme="served"]');
    const blueprint = stage?.closest('[data-theme="blueprint"]');
    if (!stage || !canvas || !labels || !served || !blueprint) return setStatus('');
    try {
      const { WorkStack } = await import('./stack/work-stack');
      view = WorkStack.create({
        stage,
        track: cell,
        canvas,
        labels,
        themeEls: { served, blueprint },
        readout: q('[data-stack-readout]'),
        project: projects[current],
        legendAt,
        onActive,
      });
      setStatus(view ? '' : 'webgl is off here · the stack still reads below');
    } catch {
      setStatus('the 3D stack did not load · the stack still reads below');
    }
  };

  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      load();
    },
    { rootMargin: '600px 0px' },
  );
  io.observe(cell);
}
