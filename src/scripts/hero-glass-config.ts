/**
 * Hero glass disc: the numbers both sides share. The served markup, the simulation, the
 * displacement map and the blueprint labels all read from here, so a label can never drift
 * from what is drawn.
 */
export const GLASS = {
  /** Disc radius in px. */
  r: 150,
  /** Extra magnification at the rim (scale = 1.06 + refraction · f^5, f = distance / r). */
  refraction: 0.6,
  /** feDisplacementMap scale: the largest displacement the map can encode is half of it, in px. */
  mapScale: 128,
  /** Energy kept on a bounce. Low, so a throw dies against an edge instead of ping-ponging. */
  restitution: 0.38,
  /** Push from scrolling: px/s of velocity per px scrolled, against the scroll direction. */
  scrollPush: 5,
  /** Radii listed in the blueprint readout with their scale factor (and drawn as rings, but 1). */
  readout: [
    { name: 'rim', f: 1 },
    { name: 'mid', f: 0.82 },
    { name: 'core', f: 0.4 },
  ],
  /**
   * The disc's home: the ring it lives in. In the hero it is the disc plus `gap` on every side;
   * scrolled past the hero it shrinks to `corner` px and sits `margin` px from the bottom-left corner.
   */
  home: {
    gap: 12,
    corner: 62,
    margin: 24,
    /** A dropped disc docks when its centre lands within a quarter of the home's width plus this. */
    snap: 48,
    /**
     * The home leaves for the corner once its ring would slide under the header, and comes back
     * once it would sit `back` px below it again (the gap keeps it from flickering at the line).
     */
    back: 24,
    /**
     * The trip runs on springs (stiffness 1/s², damping ratio `zeta`): y stiffer than x, so the path
     * curves; just under critical, so it lands with a hair of give instead of a long crawl. ~0.6 s.
     */
    trip: { kx: 70, ky: 120, zeta: 0.85 },
  },
  /**
   * Throw: let go faster than `min` px/s and the disc glides, losing speed fast (`friction` per
   * 60 Hz frame), so it stops within ~0.7 s. Aimed within `aim` degrees of the home, it is caught.
   */
  throw: {
    min: 800,
    friction: 0.93,
    aim: 25,
    /** Spring that flies the disc into its home (stiffness, 1/s², critically damped). */
    k: 120,
  },
  /**
   * First-visit fall (ENTRY.fall is its flight time): a throw from off the left edge. Air drag
   * (`drag`, 1/s) slows it along x, so it crosses the name slowing down; gravity, solved so the arc
   * lands exactly in the home, never lifts its top edge closer than `clear` px to the header.
   * The home catches it on an under-damped spring (`catchK` 1/s², damping ratio `zeta`), so the
   * momentum it lands with carries it a little past, then back.
   */
  fall: {
    drag: 1.2,
    clear: 16,
    catchK: 260,
    zeta: 0.42,
  },
  /**
   * Liquid split: thrown harder than `min` px/s, the disc breaks into a main drop and droplets.
   * Area is kept: each droplet takes a share of the disc's area (`drops`), the main drop the rest.
   * They glide apart, then cohesion pulls them back (a spring, after `hold` s, easing in over
   * `ramp` s) and each is absorbed when its centre comes within `merge` of the two radii summed
   * (0.95: as soon as they touch), dissolving into the main drop over `sink` s.
   */
  split: {
    min: 2600,
    drops: [0.18, 0.13, 0.09],
    /** Droplets leave within this many degrees either side of the throw. */
    spread: 34,
    hold: 0.3,
    ramp: 0.5,
    /** Cohesion stiffness, 1/s². */
    k: 30,
    merge: 0.95,
    /** Seconds a droplet takes to sink into the main drop. */
    sink: 0.22,
  },
} as const;

export const glassScale = (f: number) => 1.06 + GLASS.refraction * f ** 5;

/** Diameter of the home ring in the hero. */
export const HOME_D = GLASS.r * 2 + GLASS.home.gap * 2;
