import type { Mode } from '../components/blueprint/mode';

/**
 * The contract between SeamView (which owns the mode) and anything that wants
 * to change it or react to it. Both events are dispatched on window.
 *
 *   seam:request  { mode, from? }  ask SeamView to switch (it may ignore it mid-transition).
 *                                 `from` is a viewport point the flood starts at when the lens is docked.
 *   seam:change   { mode }  SeamView switched; fired once on load with the initial mode
 */
export const MODE_REQUEST = 'seam:request';
export const MODE_CHANGE = 'seam:change';

export interface ModeDetail {
  mode: Mode;
  from?: { x: number; y: number };
}

export const requestMode = (mode: Mode, from?: { x: number; y: number }) =>
  window.dispatchEvent(new CustomEvent<ModeDetail>(MODE_REQUEST, { detail: { mode, from } }));

export const onModeChange = (fn: (mode: Mode) => void, signal?: AbortSignal) =>
  window.addEventListener(MODE_CHANGE, (e) => fn((e as CustomEvent<ModeDetail>).detail.mode), { signal });
