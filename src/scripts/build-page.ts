import { decisionOf, type Project } from '../data/projects';
import type { BuildStack } from './stack/build-stack';

/**
 * Build page controller. Measures the scroll once for both sides: how far the stack has opened and
 * which step is in the middle of the view. That step is highlighted on both sides, the served stage
 * shows the screen where its decision lives, and the blueprint deck slides its layer out.
 * three.js loads on page load (a separate chunk).
 */
const dataEl = document.querySelector<HTMLScriptElement>('script[data-build-project]');
const q = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const qa = <T extends Element>(sel: string) => Array.from(document.querySelectorAll<T>(sel));

// The served side is in flow and never clipped, so it is the one to measure.
const track = q<HTMLElement>('[data-build-track="served"]');
const sStage = q<HTMLElement>('[data-build-stage="served"]');
const bStage = q<HTMLElement>('[data-build-stage="blueprint"]');
const canvas = q<HTMLCanvasElement>('[data-build-canvas]');
const labels = q<HTMLElement>('[data-build-labels]');
const status = q<HTMLElement>('[data-build-status]');
const servedLayer = q('[data-layer="served"]');
const bpLayer = q('[data-layer="blueprint"]');
const cells = qa<HTMLElement>('[data-layer="served"] [data-step-cell]');
const shots = qa<HTMLElement>('[data-build-shot]');
const where = q<HTMLElement>('[data-build-where]');
const rail = qa<HTMLElement>('[data-rail]');

const setStatus = (text: string) => { if (status) status.textContent = text; };

if (dataEl && track && sStage && cells.length) {
  const project: Project = JSON.parse(dataEl.textContent || '{}');
  let view: BuildStack | null = null;
  let step = -2;
  let open = 0;
  let frame = 0;

  const setStep = (i: number) => {
    if (i === step) return;
    step = i;
    qa<HTMLElement>('[data-step]').forEach((el) => el.toggleAttribute('data-on', Number(el.dataset.step) === i));
    rail.forEach((el) => el.toggleAttribute('data-on', Number(el.dataset.rail) === i));
    // Before the first step the first screen shows; past the last, the last one stays.
    if (i < 0) return;
    const shot = Math.min(shots.length - 1, decisionOf(project.layers[i]).shot ?? 0);
    shots.forEach((el) => (el.hidden = Number(el.dataset.buildShot) !== shot));
    if (where) where.textContent = project.shots[shot]?.label ?? '';
  };

  const measure = () => {
    frame = 0;
    const tr = track.getBoundingClientRect();
    const st = sStage.getBoundingClientRect();
    const c0 = cells[0].getBoundingClientRect();
    const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
    // Side by side, the steps read in the middle of the view; stacked (narrow), in the part under the stage.
    const stacked = c0.left < st.right - 1;
    const areaTop = stacked ? Math.max(headerH, st.bottom) : headerH;
    const mid = (areaTop + innerHeight) / 2;
    const band = (innerHeight - areaTop) * 0.45;

    let best = -1;
    let bestD = Infinity;
    cells.forEach((cell, i) => {
      const r = cell.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestD) { bestD = d; best = i; }
    });
    setStep(bestD < band ? best : -1);

    // The stack opens while the track comes in, and is open by the time the first step is in reach.
    const firstOff = c0.top + c0.height / 2 - tr.top;
    const start = innerHeight * 0.6;
    const end = Math.min(start - 1, mid + band - firstOff);
    open = Math.max(0, Math.min(1, (start - tr.top) / (start - end)));
    view?.setScroll(open, step);
  };

  const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  measure();

  if (bStage && canvas && labels && servedLayer && bpLayer) {
    import('./stack/build-stack')
      .then(({ BuildStack }) => {
        view = BuildStack.create({
          stage: bStage,
          pointer: sStage,
          canvas,
          labels,
          readout: q('[data-build-readout]'),
          hint: q('[data-build-hint]'),
          themeEls: { served: servedLayer, blueprint: bpLayer },
          project,
        });
        view?.setScroll(open, step);
        setStatus(view ? '' : 'webgl is off here · the steps still read');
      })
      .catch(() => setStatus('the 3D view did not load · the steps still read'));
  } else {
    setStatus('the 3D view did not load · the steps still read');
  }
} else {
  setStatus('the 3D view did not load · the steps still read');
}
