import { BlurFilter, type FilterSystem, type RenderSurface, type Texture } from 'pixi.js';

/**
 * PixiJS's blur, but every picture in between starts empty (Q-172). The blur takes them from a pool
 * and, with WebGL, does not clear them (`BlurFilterPass`, PixiJS 8.23). They are larger than what is
 * blurred, and the blur reads past the edge: it found there what an earlier picture had left.
 */
export class CleanBlurFilter extends BlurFilter {
  override apply(
    filterManager: FilterSystem,
    input: Texture,
    output: RenderSurface,
    clearMode: boolean,
  ): void {
    // All that the blur uses of the filter system.
    const clearing: Pick<FilterSystem, 'renderer' | 'applyFilter'> = {
      renderer: filterManager.renderer,
      applyFilter: (filter, from, to, clear) => {
        filterManager.applyFilter(filter, from, to, clear || to !== output);
      },
    };
    super.apply(clearing as FilterSystem, input, output, clearMode);
  }
}
