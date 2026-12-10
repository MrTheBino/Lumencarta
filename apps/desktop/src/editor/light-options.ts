import type { LightTexture } from '@lumencarta/core';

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

/** Ambient presets of the lighting panel and the export (rrggbb). */
export const AMBIENT_PRESETS = [
  { id: 'day', title: 'Day', ambient: 'ffffff' },
  { id: 'night', title: 'Night', ambient: '4d4d4d' },
] as const;
