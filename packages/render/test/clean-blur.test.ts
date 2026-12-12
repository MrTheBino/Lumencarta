import { BlurFilter, DOMAdapter, Texture, type FilterSystem, type RenderSurface } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CleanBlurFilter } from '../src/clean-blur';

/** What a blur asks the filter system to do: per pass, whether its output is the final one, and cleared. */
function passes(filter: BlurFilter): { final: boolean; clear: boolean }[] {
  const output = Texture.EMPTY as unknown as RenderSurface;
  const done: { final: boolean; clear: boolean }[] = [];
  const system = {
    renderer: { type: 1 }, // WebGL
    applyFilter: (_filter: unknown, _input: unknown, to: unknown, clear: boolean) => {
      done.push({ final: to === output, clear });
    },
  } as unknown as FilterSystem;
  filter.apply(system, Texture.WHITE, output, false);
  return done;
}

// Making a shader asks a canvas for the precision of the graphics card; Node has none.
DOMAdapter.set({
  ...DOMAdapter.get(),
  createCanvas: () => ({ getContext: () => null }) as unknown as HTMLCanvasElement,
});

describe('a blur without leftovers (Q-172)', () => {
  it('clears every picture in between; only the final one is left to the caller', () => {
    const done = passes(new CleanBlurFilter({ strength: 8, quality: 4 }));
    expect(done.length).toBeGreaterThan(4);
    for (const pass of done) expect(pass.clear).toBe(!pass.final);
  });

  it('PixiJS’s own blur does not, which is why it exists', () => {
    const done = passes(new BlurFilter({ strength: 8, quality: 4 }));
    expect(done.some((p) => !p.final && !p.clear)).toBe(true);
  });
});
