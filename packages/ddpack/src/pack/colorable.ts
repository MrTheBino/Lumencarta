import type { ColorLimits, PackContents } from './types';

/** Used when a pack sets no `custom_color_overrides` (or switches them off). */
export const DEFAULT_COLOR_LIMITS: ColorLimits = {
  minRedness: 0.1,
  minSaturation: 0,
  redTolerance: 0.04,
};

/**
 * The images of a pack that have a colourable part. Packs mark them in three ways (measured on the
 * maintainer's collection): the tag "Colorable", the word in the path, or a tileset definition of
 * the type `custom_color`. Other images with red in them (blood, red carpets) are not colourable.
 */
export function colorableImages(pack: PackContents): ReadonlySet<string> {
  const word = /colou?rable/i;
  const paths = new Set<string>();
  for (const [tag, tagged] of pack.tags)
    if (/^colou?rable$/i.test(tag)) for (const path of tagged) paths.add(path);
  for (const t of pack.textures) if (word.test(t.path)) paths.add(t.path);
  for (const t of pack.tilesets) if (t.type === 'custom_color') paths.add(t.texture);
  return paths;
}
