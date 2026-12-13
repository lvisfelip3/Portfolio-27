/** backdrop-filter: url() only bends the backdrop in Chromium; other engines get a tint or a frost. */
export const canRefract = () => {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => b.brand === 'Chromium') && CSS.supports('backdrop-filter', 'url(#x)');
};

/** Header island glass. SiteHeader's filter and header-glass.ts both read from here. */
export const ISLAND = {
  /** How far in from the edge the glass bends, in px. */
  bezel: 20,
  /** Largest pull at the very edge, in px. Must stay under mapScale / 2. */
  pull: 18,
  /** feDisplacementMap scale. */
  mapScale: 48,
  /** Frost (feGaussianBlur stdDeviation) and colour boost behind the island. */
  blur: 2.5,
  saturate: 1.6,
} as const;
