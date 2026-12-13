/**
 * Stroke icons drawn on a 16px grid (grip uses 20, flip 24). Each one names an action,
 * so an icon is only used where it says where the click goes. `fill` is an optional
 * second path painted solid in currentColor, for the rare glyph that needs a mass.
 */
export interface IconDef { box: number; d: string; fill?: string }

export const icons = {
  /** Scrolls down to a section on this page. */
  'arrow-down': { box: 16, d: 'M8 3v10M4 9l4 4 4-4' },
  /** Moves on: next page, or a section further along. */
  'arrow-right': { box: 16, d: 'M3 8h10M9 4l4 4-4 4' },
  /** Leaves the site. */
  external: { box: 16, d: 'M5 11 11 5M6 5h5v5' },
  /** Swaps between served and blueprint. */
  swap: { box: 16, d: 'M4 6h6.5a3 3 0 0 1 0 6H7M6.5 3.5 4 6l2.5 2.5' },
  /** Puts the lens away: its switch moves up into the header. */
  dock: { box: 16, d: 'M3 2.5h10M8 13.5V6M4.5 9.5 8 6l3.5 3.5' },
  /** Brings the inspector lens back out of the header. */
  lens: { box: 16, d: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM10.2 10.2l3.3 3.3' },
  /** Drag handle on the lens and the seam. */
  grip: { box: 20, d: 'M8 6 4 10l4 4M12 6l4 4-4 4' },
  /**
   * Turns the page over: the lens diamond, served half solid, blueprint half open with one construction line.
   * The half-filled glyph is the familiar "appearance mode" sign, drawn in the lens's shape.
   */
  flip: {
    box: 24,
    d: 'M12 3 21 12 12 21 3 12ZM12 3v18M16.25 7.25v9.5',
    fill: 'M12 3 3 12 12 21Z',
  },
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;
