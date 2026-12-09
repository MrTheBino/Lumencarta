import { BUILTIN_TEXTURES, type LightTexture } from '@lumencarta/core';
import type { EditorUiState } from './ui-state.svelte';

/** Values of a light shown in the light fields (`rotation` and the switches for placed lights). */
export interface LightValues {
  range: number;
  intensity: number;
  color: string;
  texture: LightTexture;
  rotation?: number;
  shadows?: boolean;
  bake?: boolean;
  export?: boolean;
}

export type LightChange = Partial<LightValues>;

export interface LightTextureOption {
  readonly key: string;
  readonly ref: LightTexture;
  readonly title: string;
}

export const lightTextureKey = (ref: LightTexture): string =>
  'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;

/** Built-in light textures and the light textures of the loaded packs (`textures/lights/…`). */
export function lightTextureOptions(
  ui: EditorUiState,
  current: LightTexture | null = null,
): LightTextureOption[] {
  const list: LightTextureOption[] = BUILTIN_TEXTURES.filter((t) => t.kind === 'light').map(
    (t) => ({ key: lightTextureKey({ builtin: t.id }), ref: { builtin: t.id }, title: t.title }),
  );
  for (const e of ui.catalog.searchAll({ kinds: ['lights'] }).slice(0, 400)) {
    const ref = { pack: e.packId, path: e.path };
    list.push({ key: lightTextureKey(ref), ref, title: `${e.name} (${e.packId})` });
  }
  if (current && !list.some((o) => o.key === lightTextureKey(current)))
    list.unshift({
      key: lightTextureKey(current),
      ref: current,
      title:
        'builtin' in current ? current.builtin : (current.path.split('/').pop() ?? current.path),
    });
  return list;
}

/** Ambient presets of the lighting panel and the export (rrggbb). */
export const AMBIENT_PRESETS = [
  { id: 'day', title: 'Day', ambient: 'ffffff' },
  { id: 'night', title: 'Night', ambient: '4d4d4d' },
] as const;
