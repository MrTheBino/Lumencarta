import type { TextureRef } from '../elements/structure';

/**
 * A style preset (phase 9, Q-063): the look of a kind of place. Textures are built-ins, so a
 * preset always works; objects are named by search terms for the loaded packs (pack assets cannot
 * ship with Lumencarta). The light values are Lumencarta's own design (no DungeonDraft reference),
 * tuned on screenshots.
 */
export interface StylePreset {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly wall: TextureRef;
  /** Room floor; null leaves rooms without a floor. */
  readonly floor: TextureRef | null;
  readonly door: TextureRef;
  readonly window: TextureRef;
  /** Ambient light `rrggbb` (white = daylight, nothing darkened). */
  readonly ambient: string;
  /** Colour and range (cells) of lights in this style. */
  readonly light: { readonly color: string; readonly range: number; readonly intensity: number };
  /** Words to search the loaded packs for objects that fit (search_assets). */
  readonly objects: readonly string[];
}

export const STYLE_PRESETS: readonly StylePreset[] = [
  {
    id: 'crypt',
    title: 'Crypt',
    description: 'Cold stone halls in near darkness, lit by a few candles.',
    wall: { builtin: 'wall-stone' },
    floor: { builtin: 'floor-flagstone' },
    door: { builtin: 'door-wood' },
    window: { builtin: 'window-glass' },
    ambient: '3a3a48',
    light: { color: 'ffb060', range: 3, intensity: 1 },
    objects: ['sarcophagus', 'coffin', 'skull', 'bones', 'candle', 'urn', 'statue', 'altar'],
  },
  {
    id: 'tavern',
    title: 'Tavern',
    description: 'Warm wooden rooms with a fireplace and lanterns.',
    wall: { builtin: 'wall-wood' },
    floor: { builtin: 'floor-wood' },
    door: { builtin: 'door-wood' },
    window: { builtin: 'window-glass' },
    ambient: '7a7068',
    light: { color: 'ffb060', range: 4, intensity: 1.2 },
    objects: ['table', 'chair', 'bench', 'barrel', 'keg', 'mug', 'fireplace', 'bar'],
  },
  {
    id: 'cave',
    title: 'Cave',
    description: 'Rough rock and earth, dark, with a torch here and there.',
    wall: { builtin: 'wall-stone' },
    floor: { builtin: 'floor-cave' },
    door: { builtin: 'door-wood' },
    window: { builtin: 'window-glass' },
    ambient: '33302c',
    light: { color: 'ff9a40', range: 4, intensity: 1 },
    objects: ['rock', 'boulder', 'stalagmite', 'mushroom', 'crystal', 'puddle', 'torch'],
  },
  {
    id: 'castle',
    title: 'Castle',
    description: 'Stone halls in daylight through tall windows.',
    wall: { builtin: 'wall-stone' },
    floor: { builtin: 'floor-flagstone' },
    door: { builtin: 'door-double' },
    window: { builtin: 'window-glass' },
    ambient: 'd8d8e0',
    light: { color: 'ffe6b4', range: 5, intensity: 1 },
    objects: ['throne', 'banner', 'table', 'chair', 'rug', 'armor', 'weapon rack', 'chest'],
  },
];

export function findStylePreset(id: string): StylePreset | undefined {
  return STYLE_PRESETS.find((p) => p.id === id);
}
