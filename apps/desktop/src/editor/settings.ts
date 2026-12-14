/**
 * The app's own settings (P11-02): stored in settings.json (Tauri) or local storage (browser
 * build), checked here, with defaults for everything missing or broken.
 */
import { invoke } from '@tauri-apps/api/core';
import {
  DEFAULT_WEBP_QUALITY,
  LIMITS,
  namedGradientSchema,
  NEW_MAP_DEFAULTS,
  webpQualitySchema,
} from '@lumencarta/core';
import { z } from 'zod';
import { RECENT_MAX } from './recent';

const cells = z.number().int().min(LIMITS.minCells).max(LIMITS.maxCells);
const NEW_MAP = {
  widthCells: NEW_MAP_DEFAULTS.widthCells,
  heightCells: NEW_MAP_DEFAULTS.heightCells,
  cellSizePx: NEW_MAP_DEFAULTS.cellSizePx,
};

const isPath = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** Every field falls back to its default on its own, so one bad value never loses the others. */
const settingsSchema = z.object({
  /** Minutes between autosaves; 0 switches autosave off (P11-03). */
  autosaveMinutes: z.number().min(0).max(60).catch(2).default(2),
  newMap: z
    .object({
      widthCells: cells.catch(NEW_MAP_DEFAULTS.widthCells).default(NEW_MAP_DEFAULTS.widthCells),
      heightCells: cells.catch(NEW_MAP_DEFAULTS.heightCells).default(NEW_MAP_DEFAULTS.heightCells),
      cellSizePx: z
        .number()
        .int()
        .min(LIMITS.minCellSizePx)
        .max(LIMITS.maxCellSizePx)
        .catch(NEW_MAP_DEFAULTS.cellSizePx)
        .default(NEW_MAP_DEFAULTS.cellSizePx),
    })
    .catch({ ...NEW_MAP })
    .default({ ...NEW_MAP }),
  gridAtStart: z.boolean().catch(true).default(true),
  snapAtStart: z.boolean().catch(false).default(false),
  /** Show the floor below faintly under the active floor (phase 12; editor only). */
  floorBelow: z.boolean().catch(true).default(true),
  /** The quality of WebP images in the last export (Q-175); the export panel starts with it. */
  webpQuality: webpQualitySchema.catch(DEFAULT_WEBP_QUALITY).default(DEFAULT_WEBP_QUALITY),
  /** The user's own colour gradients (phase 18, Q-163); one broken entry does not lose the others. */
  gradients: z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((list) => list.flatMap((g) => namedGradientSchema.safeParse(g).data ?? [])),
  /** Files of the maps opened or saved last, newest first (Q-179). */
  recentMaps: z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((list) => list.filter(isPath).slice(0, RECENT_MAX)),
});

export type AppSettings = z.output<typeof settingsSchema>;

/** The settings from stored JSON; anything missing or invalid takes its default. */
export function parseSettings(raw: unknown): AppSettings {
  const parsed = settingsSchema.safeParse(typeof raw === 'object' && raw !== null ? raw : {});
  return parsed.success ? parsed.data : settingsSchema.parse({});
}

export const DEFAULT_SETTINGS: AppSettings = parseSettings({});

export interface SettingsHost {
  load(): Promise<unknown>;
  save(settings: AppSettings): Promise<void>;
}

export const tauriSettingsHost: SettingsHost = {
  load: () => invoke<unknown>('get_app_settings'),
  save: (settings) => invoke<undefined>('set_app_settings', { settings }),
};

const KEY = 'lumencarta.settings';

export function localSettingsHost(storage: Storage = localStorage): SettingsHost {
  return {
    load: () => {
      try {
        return Promise.resolve(JSON.parse(storage.getItem(KEY) ?? 'null') as unknown);
      } catch {
        return Promise.resolve(null);
      }
    },
    save: (settings) => {
      storage.setItem(KEY, JSON.stringify(settings));
      return Promise.resolve();
    },
  };
}
