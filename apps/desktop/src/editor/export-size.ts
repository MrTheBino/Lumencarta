/**
 * Image sizes offered by the export panel (UI-20): the longest side of the image, with how well
 * Foundry handles a scene of that size (the maintainer's table, 2026-12-11).
 */
export const IMAGE_SIZES = [
  { maxSide: 2048, title: '2048 px – very fast' },
  { maxSide: 4096, title: '4096 px – good, also on weaker computers' },
  { maxSide: 6144, title: '6144 px – good on modern hardware' },
  { maxSide: 8192, title: '8192 px – sensible limit for large maps' },
  { maxSide: 12288, title: '12288 px – depends on the hardware' },
  { maxSide: 16384, title: '16384 px – very demanding' },
] as const;

/** The size the export panel starts with (UI-20). */
export const DEFAULT_MAX_SIDE = 4096;

/** Limits of the panel's pixels-per-grid-cell field. */
export const PIXELS_PER_GRID = { min: 16, max: 1024 } as const;

/**
 * The most whole pixels per grid cell at which the image's longest side stays within `maxSide`.
 * Whole pixels per cell keep the grid exact in Foundry. At least the field's minimum, even when
 * the map is too large for `maxSide` with it.
 */
export function pixelsPerGridFor(
  map: { readonly widthCells: number; readonly heightCells: number },
  maxSide: number,
): number {
  const cells = Math.max(map.widthCells, map.heightCells, 1e-9);
  let ppg = Math.min(PIXELS_PER_GRID.max, Math.floor(maxSide / cells));
  // The image size is rounded (exportImageSize): step down until it fits.
  while (ppg > PIXELS_PER_GRID.min && Math.round(cells * ppg) > maxSide) ppg--;
  return Math.max(PIXELS_PER_GRID.min, ppg);
}
