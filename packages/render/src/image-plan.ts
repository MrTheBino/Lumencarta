/** Pure planning of a tiled map image export (no PixiJS, unit-tested in Node). */

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** One rectangle of the output image, rendered in one pass. */
export interface ImageTile {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A horizontal strip of the output image, made of tiles side by side; written as whole rows. */
export interface ImageBand {
  readonly y: number;
  readonly height: number;
  readonly tiles: readonly ImageTile[];
}

/** Output size in pixels of a map exported at `pixelsPerGrid`. */
export function exportImageSize(
  map: { readonly widthCells: number; readonly heightCells: number },
  pixelsPerGrid: number,
): ImageSize {
  return {
    width: Math.round(map.widthCells * pixelsPerGrid),
    height: Math.round(map.heightCells * pixelsPerGrid),
  };
}

/**
 * Splits the image into bands of whole rows and each band into tiles no wider than `maxTile`.
 * Band height is at most `maxTile` and small enough that one band of RGBA stays under `maxBandBytes`
 * (the webview never holds the whole image).
 */
export function planImageBands(
  size: ImageSize,
  maxTile: number,
  maxBandBytes: number,
): ImageBand[] {
  if (!(maxTile >= 1) || !(maxBandBytes >= 4))
    throw new Error('Tile size and band bytes must be positive.');
  const rowsByMemory = Math.max(1, Math.floor(maxBandBytes / (size.width * 4)));
  const bandHeight = Math.max(1, Math.min(Math.floor(maxTile), rowsByMemory));
  const tileWidth = Math.max(1, Math.floor(maxTile));
  const bands: ImageBand[] = [];
  for (let y = 0; y < size.height; y += bandHeight) {
    const height = Math.min(bandHeight, size.height - y);
    const tiles: ImageTile[] = [];
    for (let x = 0; x < size.width; x += tileWidth)
      tiles.push({ x, y, width: Math.min(tileWidth, size.width - x), height });
    bands.push({ y, height, tiles });
  }
  return bands;
}

/** Copies an RGBA tile into its place in an RGBA band buffer. */
export function blitTile(
  band: Uint8Array,
  bandWidth: number,
  tile: ImageTile,
  bandY: number,
  pixels: Uint8Array | Uint8ClampedArray,
): void {
  const rowBytes = tile.width * 4;
  for (let row = 0; row < tile.height; row++) {
    const src = row * rowBytes;
    const dst = ((tile.y - bandY + row) * bandWidth + tile.x) * 4;
    band.set(pixels.subarray(src, src + rowBytes), dst);
  }
}
