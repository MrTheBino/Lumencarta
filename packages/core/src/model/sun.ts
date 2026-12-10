/**
 * Directional light of the whole map: moon or sun with long shadows (ADR-0023). Lumencarta's own
 * design; DungeonDraft has no directional light.
 */
import { z } from 'zod';
import { colorSchema } from './color';

export const sunSchema = z
  .object({
    enabled: z.boolean(),
    /** Where the shadows fall, degrees clockwise from +x (as object shadows, ADR-0015). */
    direction: z.number().min(-360).max(360),
    /** Height of the light above the horizon in degrees: low gives long shadows. */
    elevation: z.number().min(5).max(85),
    color: colorSchema,
    intensity: z.number().min(0).max(2),
    /** Blur of the shadow edges in cells. */
    softness: z.number().min(0).max(2),
  })
  .strict();

export type Sun = z.infer<typeof sunSchema>;

export const SUN_PRESET_NAMES = ['moon', 'sun'] as const;
export type SunPreset = (typeof SUN_PRESET_NAMES)[number];

/**
 * Presets set the sun and the ambient light together: moonlight only shows on a dark ambient, and
 * full sun needs a lower ambient so lit areas do not wash out (ADR-0023; tuned on screenshots).
 */
export const SUN_PRESETS: Readonly<Record<SunPreset, { ambient: string; sun: Sun }>> = {
  moon: {
    ambient: '303848',
    sun: {
      enabled: true,
      direction: 45,
      elevation: 25,
      color: 'a0b0d8',
      intensity: 0.55,
      softness: 0.15,
    },
  },
  sun: {
    ambient: '9a9aa6',
    sun: {
      enabled: true,
      direction: 45,
      elevation: 50,
      color: 'fff2dc',
      intensity: 0.5,
      softness: 0.1,
    },
  },
};

/** Limits of an object's height in cells. */
export const OBJECT_HEIGHT_LIMITS = { min: 0, max: 20 } as const;

/** Length in cells of the shadow of something `heightCells` high: height ÷ tan(elevation). */
export function shadowLengthCells(heightCells: number, sun: Pick<Sun, 'elevation'>): number {
  return heightCells / Math.tan((sun.elevation * Math.PI) / 180);
}

/**
 * Factor on the object drop shadow's distance while the sun is on (ADR-0023, Q-113): the longer
 * the sun's shadows, the farther the drop shadow, 1 at 45°, clamped to 0.5–3.
 */
export function dropShadowFactor(sun: Pick<Sun, 'elevation'>): number {
  return Math.min(3, Math.max(0.5, shadowLengthCells(1, sun)));
}

/** Words in an object's image path and the height they give, first match wins (ADR-0023). */
const HEIGHT_WORDS: readonly (readonly [number, readonly string[]])[] = [
  [
    0,
    [
      'rug',
      'carpet',
      'decal',
      'stain',
      'blood',
      'puddle',
      'leaf',
      'grass',
      'flower',
      'path',
      'floor',
    ],
  ],
  [4, ['tree', 'pine', 'oak']],
  [2, ['statue', 'pillar', 'column', 'tower', 'pole']],
  [1, ['rock', 'boulder', 'wagon', 'cart']],
  [0.75, ['table', 'chair', 'bench', 'bed', 'crate', 'barrel', 'chest', 'shelf']],
];

/** Height in cells of an object without its own height, from words in its image path. */
export function defaultObjectHeight(path: string): number {
  const name = path.toLowerCase().replace(/^textures\/objects\//, '');
  for (const [height, words] of HEIGHT_WORDS)
    if (words.some((word) => name.includes(word))) return height;
  return 0.5;
}

/** Height in cells an object casts its long shadow from: its own, else the default for its kind. */
export function objectHeight(asset: { readonly path: string; readonly height?: number }): number {
  return asset.height ?? defaultObjectHeight(asset.path);
}
