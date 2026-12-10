import {
  decodeTile,
  defaultTile,
  encodeTile,
  isDefaultTile,
  SPLAT_PER_CELL,
  SPLAT_TILE,
} from './codec';

/**
 * A working copy of a terrain splat (ADR-0014): tiles are decoded on first access and re-encoded
 * only when changed, so unchanged tiles keep their original strings.
 */
export class SplatRaster {
  readonly width: number;
  readonly height: number;
  readonly #tiles = new Map<string, Uint8Array>();
  readonly #dirty = new Set<string>();

  constructor(
    widthCells: number,
    heightCells: number,
    readonly slots: number,
    private readonly source: Readonly<Record<string, string>>,
    /** Raster pixels per cell edge: terrain 4 (Q-032), the mood brush 8 (Q-090). */
    readonly perCell: number = SPLAT_PER_CELL,
  ) {
    this.width = widthCells * perCell;
    this.height = heightCells * perCell;
  }

  /** The bytes of a tile (decoded or default). */
  tile(tx: number, ty: number): Uint8Array {
    const key = `${String(tx)},${String(ty)}`;
    let bytes = this.#tiles.get(key);
    if (!bytes) {
      const text = this.source[key];
      bytes =
        (text === undefined ? undefined : decodeTile(text, this.slots)) ?? defaultTile(this.slots);
      this.#tiles.set(key, bytes);
    }
    return bytes;
  }

  /** Weights of splat pixel (x, y), one per slot (a view: write through `set`). */
  get(x: number, y: number): Uint8Array {
    const tile = this.tile(Math.floor(x / SPLAT_TILE), Math.floor(y / SPLAT_TILE));
    const i = ((y % SPLAT_TILE) * SPLAT_TILE + (x % SPLAT_TILE)) * this.slots;
    return tile.subarray(i, i + this.slots);
  }

  set(x: number, y: number, weights: ArrayLike<number>): void {
    const tx = Math.floor(x / SPLAT_TILE);
    const ty = Math.floor(y / SPLAT_TILE);
    this.get(x, y).set(weights);
    this.#dirty.add(`${String(tx)},${String(ty)}`);
  }

  /** Keys of the tiles changed so far. */
  dirty(): string[] {
    return [...this.#dirty].sort();
  }

  /** The tile map after the changes: unchanged tiles keep their strings, default tiles are dropped. */
  toTiles(): Record<string, string> {
    const out = new Map(Object.entries(this.source));
    for (const key of this.#dirty) {
      const bytes = this.#tiles.get(key);
      if (!bytes || isDefaultTile(bytes, this.slots)) out.delete(key);
      else out.set(key, encodeTile(bytes, this.slots));
    }
    return Object.fromEntries([...out].sort(([a], [b]) => a.localeCompare(b)));
  }
}
