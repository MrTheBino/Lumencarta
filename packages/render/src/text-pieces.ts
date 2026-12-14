import type { ImageTile } from './image-plan';

/** Pieces of a text are at most this many pixels wide and high (ADR-0029). */
export const TEXT_PIECE_PX = 1024;

export interface Bounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * The pieces a text is drawn in: whole pixels on a grid that starts at the text's own upper left
 * pixel, only those that reach into `visible`. All in pixels of the image being drawn, so a text of
 * any size needs no more memory than what is seen of it.
 */
export function textPieces(
  text: Bounds,
  visible: Bounds | null,
  piece = TEXT_PIECE_PX,
): ImageTile[] {
  const left = Math.floor(text.x0);
  const top = Math.floor(text.y0);
  const right = Math.ceil(text.x1);
  const bottom = Math.ceil(text.y1);
  const seen = visible ?? text;
  const first = (from: number, start: number) => Math.max(0, Math.floor((from - start) / piece));
  const pieces: ImageTile[] = [];
  for (let y = top + first(seen.y0, top) * piece; y < Math.min(bottom, seen.y1); y += piece)
    for (let x = left + first(seen.x0, left) * piece; x < Math.min(right, seen.x1); x += piece)
      pieces.push({
        x,
        y,
        width: Math.min(piece, right - x),
        height: Math.min(piece, bottom - y),
      });
  // The grid may have a last piece that ends before the view begins.
  return pieces.filter((p) => p.x + p.width > seen.x0 && p.y + p.height > seen.y0);
}

/**
 * The resolution texts are drawn in for a zoom: the next step up (steps of √2), so they are not
 * drawn again for every small change and never enlarged.
 */
export function textResolution(zoom: number): number {
  return 2 ** (Math.ceil(Math.log2(zoom) * 2 - 1e-9) / 2);
}
