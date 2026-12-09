import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  decodeTile,
  defaultTile,
  encodeTile,
  isDefaultTile,
  SPLAT_TILE,
} from '../../src/terrain/codec';
import { fromBase64, toBase64 } from '../../src/util/base64';

const N = SPLAT_TILE * SPLAT_TILE;

/** A tile with random weights summing to 255 per pixel, in runs (as painting produces). */
const tileArb = (slots: number) =>
  fc
    .array(
      fc.record({
        run: fc.integer({ min: 1, max: 600 }),
        weights: fc.array(fc.nat(255), { minLength: slots, maxLength: slots }),
      }),
      { minLength: 1, maxLength: 30 },
    )
    .map((runs) => {
      const bytes = defaultTile(slots);
      let p = 0;
      for (const { run, weights } of runs) {
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        const w = weights.map((v) => Math.floor((v * 255) / total));
        w[0] = (w[0] ?? 0) + 255 - w.reduce((a, b) => a + b, 0);
        for (let r = 0; r < run && p < N; r++, p++) bytes.set(w, p * slots);
      }
      return bytes;
    });

describe('base64', () => {
  it('round-trips arbitrary bytes and matches Buffer', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (bytes) => {
        const text = toBase64(bytes);
        expect(text).toBe(Buffer.from(bytes).toString('base64'));
        expect(fromBase64(text)).toEqual(bytes);
      }),
    );
  });

  it('rejects text that is not base64', () => {
    expect(fromBase64('abc')).toBeUndefined();
    expect(fromBase64('ab!d')).toBeUndefined();
    expect(fromBase64('a=bc')).toBeUndefined();
  });
});

describe('terrain tile codec', () => {
  it('round-trips 4- and 8-slot tiles exactly', () => {
    for (const slots of [4, 8]) {
      fc.assert(
        fc.property(tileArb(slots), (bytes) => {
          expect(decodeTile(encodeTile(bytes, slots), slots)).toEqual(bytes);
        }),
        { numRuns: 60 },
      );
    }
  });

  it('encodes the default tile compactly and recognises it', () => {
    const tile = defaultTile(4);
    expect(isDefaultTile(tile, 4)).toBe(true);
    expect(encodeTile(tile, 4).length).toBeLessThan(120);
    tile[1] = 1;
    tile[0] = 254;
    expect(isDefaultTile(tile, 4)).toBe(false);
  });

  it('rejects broken data instead of crashing', () => {
    const good = encodeTile(defaultTile(4), 4);
    expect(decodeTile(good, 8)).toBeUndefined(); // wrong slot count
    expect(decodeTile('', 4)).toBeUndefined(); // too short
    expect(decodeTile(toBase64(Uint8Array.from([0, 255, 0, 0, 0])), 4)).toBeUndefined(); // run 0
    expect(decodeTile(toBase64(Uint8Array.from([1, 1, 1, 1, 1])), 4)).toBeUndefined(); // sum
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (text) => {
        const r = decodeTile(text, 4);
        expect(r === undefined || r.length === N * 4).toBe(true);
      }),
    );
  });
});
