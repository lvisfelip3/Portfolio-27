/**
 * The two sides of the page.
 * - served: the finished page a visitor uses. Always interactive, always read by assistive tech.
 * - blueprint: the same page as a drawing (outlined type, measurements, component tags).
 *   Visual only: aria-hidden, inert, never takes a click.
 */
export type Mode = 'served' | 'blueprint';

export const MODES: readonly Mode[] = ['served', 'blueprint'];

export const isBlueprint = (mode: Mode) => mode === 'blueprint';

/**
 * A section that can render itself for either side. SeamView renders every
 * twin twice, once per mode, so both layers always come from the same source.
 * It takes `mode`, plus whatever SeamView's `props` carries (a build page passes its project).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TwinComponent = (props: { mode: Mode } & any) => any;
