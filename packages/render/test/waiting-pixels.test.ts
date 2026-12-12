import { describe, expect, it } from 'vitest';
import type { StraightImage } from '../src/straight-pixels';
import { WaitingPixels } from '../src/waiting-pixels';

const image = (): StraightImage => ({
  width: 1,
  height: 1,
  rgba: Uint8ClampedArray.from([1, 2, 3, 4]),
});

describe('pixels for several recoloured copies of one image', () => {
  it('reads an image once for copies asked for together, and each gets pixels of its own', async () => {
    const pixels = new WaitingPixels();
    let reads = 0;
    const read = () => {
      reads++;
      return Promise.resolve(image());
    };
    const ask = async (value: number) => {
      const own = await pixels.copy('a', read);
      expect([...(own?.rgba ?? [])]).toEqual([1, 2, 3, 4]); // not what another copy made of it
      own?.rgba.fill(value);
      return own;
    };
    const all = await Promise.all([ask(10), ask(20), ask(30)]);
    expect(reads).toBe(1);
    expect(all.map((i) => i?.rgba[0])).toEqual([10, 20, 30]);
    expect(pixels.size).toBe(0); // nothing stays in memory
    expect((await ask(40))?.rgba[0]).toBe(40);
    expect(reads).toBe(2);
  });

  it('keeps different images apart', async () => {
    const pixels = new WaitingPixels();
    const other = { ...image(), width: 7 };
    const [a, b] = await Promise.all([
      pixels.copy('a', () => Promise.resolve(image())),
      pixels.copy('b', () => Promise.resolve(other)),
    ]);
    expect([a?.width, b?.width]).toEqual([1, 7]);
  });

  it('a missing or broken image reaches every copy and is read again the next time', async () => {
    const pixels = new WaitingPixels();
    const missing = () => Promise.resolve(null);
    expect(await Promise.all([pixels.copy('a', missing), pixels.copy('a', missing)])).toEqual([
      null,
      null,
    ]);
    const broken = () => Promise.reject(new Error('broken'));
    const results = await Promise.allSettled([pixels.copy('a', broken), pixels.copy('a', broken)]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(pixels.size).toBe(0);
    expect((await pixels.copy('a', () => Promise.resolve(image())))?.width).toBe(1);
  });
});
