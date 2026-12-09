import { fromBase64, toBase64 } from '../util/base64';

/** Terrain weights per cell edge: 4 × 4 splat pixels per cell, like DungeonDraft (Q-032). */
export const SPLAT_PER_CELL = 4;
/** Splat pixels per tile edge (Q-034). */
export const SPLAT_TILE = 64;
/** Tile keys are `"tx,ty"`. */
export const TILE_KEY = /^(0|[1-9]\d{0,4}),(0|[1-9]\d{0,4})$/;

/** A tile that is all slot 1 (the default, never stored). */
export function defaultTile(slots: number): Uint8Array {
  const bytes = new Uint8Array(SPLAT_TILE * SPLAT_TILE * slots);
  for (let i = 0; i < bytes.length; i += slots) bytes[i] = 255;
  return bytes;
}

export function isDefaultTile(bytes: Uint8Array, slots: number): boolean {
  for (let i = 0; i < bytes.length; i++) if (bytes[i] !== (i % slots === 0 ? 255 : 0)) return false;
  return true;
}

/**
 * Run-length encodes a tile per pixel: repeated `[count, w1 … wSlots]` with count 1–255, then
 * base64 (ADR-0014). Deterministic: equal tiles give equal strings.
 */
export function encodeTile(bytes: Uint8Array, slots: number): string {
  const out: number[] = [];
  const pixels = bytes.length / slots;
  const same = (a: number, b: number) => {
    for (let k = 0; k < slots; k++) if (bytes[a * slots + k] !== bytes[b * slots + k]) return false;
    return true;
  };
  for (let p = 0; p < pixels;) {
    let run = 1;
    while (run < 255 && p + run < pixels && same(p, p + run)) run++;
    out.push(run);
    for (let k = 0; k < slots; k++) out.push(bytes[p * slots + k] ?? 0);
    p += run;
  }
  return toBase64(Uint8Array.from(out));
}

/** Decodes a tile; undefined if it is not a valid tile for this slot count. */
export function decodeTile(text: string, slots: number): Uint8Array | undefined {
  const data = fromBase64(text);
  if (!data) return undefined;
  const bytes = new Uint8Array(SPLAT_TILE * SPLAT_TILE * slots);
  let p = 0;
  for (let i = 0; i < data.length;) {
    const run = data[i] ?? 0;
    if (run === 0 || i + 1 + slots > data.length) return undefined;
    const pixel = data.subarray(i + 1, i + 1 + slots);
    let sum = 0;
    for (const w of pixel) sum += w;
    if (sum < 254 || sum > 255) return undefined; // weights sum to 255 (DungeonDraft also writes 254)
    if (p + run > SPLAT_TILE * SPLAT_TILE) return undefined;
    for (let r = 0; r < run; r++) bytes.set(pixel, (p + r) * slots);
    p += run;
    i += 1 + slots;
  }
  return p === SPLAT_TILE * SPLAT_TILE ? bytes : undefined;
}
