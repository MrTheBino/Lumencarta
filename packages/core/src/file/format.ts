import { checkElements } from '../elements/validate';
import { checkInvariants, formatPath } from '../model/invariants';
import { mapSchema } from '../model/schema';
import { DEFAULT_LIGHTING, DEFAULT_SHADOWS } from '../model/factory';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';

/** Identifies a Lumencarta map file (ADR-0009). */
export const FILE_FORMAT = 'lumencarta-map';

/** File extension for maps (Q-011). */
export const FILE_EXTENSION = '.lumencarta';

/** Upgrades raw file content from version `from` to `from + 1`. */
export interface Migration {
  readonly from: number;
  migrate(map: unknown): unknown;
}

export interface FormatSpec {
  /** Version written by `serializeMap` and the highest version `parseMap` accepts. */
  readonly currentVersion: number;
  /** Migrations in any order; `parseMap` applies them from the file's version upwards. */
  readonly migrations: readonly Migration[];
}

/**
 * The current format. Every format change: bump the version, add a migration and its test,
 * update the reference file (CLAUDE.md rule 4, ADR-0009).
 *
 * - v1 (phase 1): map, floors, layers; elements without registered kinds.
 * - v2 (phase 2): asset elements (`kind: "asset"`). v1 files contain no assets, so the
 *   migration does not change data.
 * - v3 (phase 3): room and wall elements (`kind: "room"`, `kind: "wall"`). v2 files contain
 *   neither, so the migration does not change data.
 * - v4 (phase 4): portal elements (`kind: "portal"`). v3 files contain none, so the migration
 *   does not change data.
 * - v5 (phase 6): terrain elements (`kind: "terrain"`, ADR-0014). v4 files contain none, so the
 *   migration does not change data.
 * - v6 (phase 6): path elements (`kind: "path"`, ADR-0014). v5 files contain none, so the
 *   migration does not change data.
 * - v7 (phase 6): water elements (`kind: "water"`, ADR-0014). v6 files contain none, so the
 *   migration does not change data.
 * - v8 (phase 7): the map's shadow style and asset `mirror`, `tint`, `shadow` (ADR-0015). The
 *   migration adds the default shadow style and `mirror: false`, `tint: null`,
 *   `shadow: "default"` to every asset (the first migration that changes data).
 * - v9 (phase 7): optional `wallShadow: "none"` on rooms and free walls. v8 files have none (the
 *   map's style applies), so the migration does not change data.
 * - v10 (phase 7 follow-up): painted floor elements (`kind: "pattern"`). v9 files contain none, so
 *   the migration does not change data.
 * - v11 (phase 8): light elements (`kind: "light"`), the map's `lighting` and optional asset
 *   `blocksLight` (ADR-0016). The migration adds the default lighting (white ambient, baked,
 *   Foundry mode vision); v10 files have no lights, so they look the same.
 * - v12 (phase 10): optional `locked: true` on layers (locked against changes by hand, UI-2). The
 *   migration does not change data: v11 layers are unlocked.
 * - v13 (phase 10): optional `packs` on the map (the packs it uses, UI-3). The migration does not
 *   change data: without `packs` a map uses every pack, as before.
 * - v14 (phase 12): optional `storyHeightCells` on the map, elements `connection` (stairs, ladder,
 *   trapdoor to another floor) and `opening` (floor cut away). The migration does not change data:
 *   older maps have the default height and neither element.
 * - v15 (phase 13, ADR-0021): optional `look` on the map (grading, vignette, glow), optional
 *   `glow` on lights, element `paint` (mood brush); nothing to migrate (absent means off).
 * - v16 (UI-11): optional `fadeStart`, `fadeEnd` and `softEdge` on paths (soft ends and sides);
 *   nothing to migrate (absent means hard, as before).
 * - v17 (phase 15, ADR-0023): optional `lighting.sun` (moon or sun light) and optional asset
 *   `height`; nothing to migrate (absent means no sun and the default height).
 * - v18 (phase 15, ADR-0024): element `roof`; nothing to migrate (older maps have no roofs).
 * - v19 (UI-12): optional `posts` on rooms and free walls; nothing to migrate (absent: no posts).
 * - v20 (UI-25): optional asset `opacity`; nothing to migrate (absent: opaque, as before).
 * - v21 (phase 17): optional colours on rooms, walls, doors, paths and painted floors (`color`,
 *   rooms `wallColor` and `floorColor`), `tintMode` and `adjust` on assets; `flip`, `offset`,
 *   `taperStart`, `taperEnd` and `smoothness` on paths; `edge` on painted floors. Nothing to
 *   migrate (absent: as before).
 * - v22 (phase 18): optional `tracing` on floors (ADR-0028; the picture's path is relative to the
 *   map file when the picture lies beside or below it), `colors` on terrain (by slot number) and
 *   `gradient` in colours and on assets. Nothing to migrate (absent: as before).
 * - v23 (phase 20): text elements (`kind: "text"`, ADR-0029). v22 files contain none, so the
 *   migration does not change data.
 */
export const CURRENT_FORMAT: FormatSpec = {
  currentVersion: 23,
  migrations: [
    { from: 1, migrate: (map) => map },
    { from: 2, migrate: (map) => map },
    { from: 3, migrate: (map) => map },
    { from: 4, migrate: (map) => map },
    { from: 5, migrate: (map) => map },
    { from: 6, migrate: (map) => map },
    { from: 7, migrate: migrateTo8 },
    { from: 8, migrate: (map) => map },
    { from: 9, migrate: (map) => map },
    { from: 10, migrate: migrateTo11 },
    { from: 11, migrate: (map) => map },
    { from: 12, migrate: (map) => map },
    { from: 13, migrate: (map) => map },
    { from: 14, migrate: (map) => map },
    { from: 15, migrate: (map) => map },
    { from: 16, migrate: (map) => map },
    { from: 17, migrate: (map) => map },
    { from: 18, migrate: (map) => map },
    { from: 19, migrate: (map) => map },
    { from: 20, migrate: (map) => map },
    { from: 21, migrate: (map) => map },
    { from: 22, migrate: (map) => map },
  ],
};

export type FileErrorCode =
  | 'invalid_json'
  | 'not_a_map_file'
  | 'unsupported_version'
  | 'newer_version'
  | 'missing_migration'
  | 'invalid_map';

export interface FileError {
  readonly code: FileErrorCode;
  readonly message: string;
}

export type ParseResult =
  | { readonly ok: true; readonly map: MapState; readonly migratedFrom: number | null }
  | { readonly ok: false; readonly error: FileError };

/** Serialises a map: two-space indent, sorted keys, trailing newline (stable diffs). */
export function serializeMap(map: MapState, spec: FormatSpec = CURRENT_FORMAT): string {
  const envelope = { format: FILE_FORMAT, version: spec.currentVersion, map };
  return `${JSON.stringify(sortKeys(envelope), null, 2)}\n`;
}

/**
 * Parses and validates file content, migrating older versions. Never throws.
 * With a registry, elements of registered kinds are validated against their schema.
 */
export function parseMap(
  text: string,
  spec: FormatSpec = CURRENT_FORMAT,
  registry?: ExtensionRegistry,
): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return failure('invalid_json', `The file is not valid JSON: ${(error as Error).message}`);
  }
  if (!isRecord(raw) || raw['format'] !== FILE_FORMAT) {
    return failure(
      'not_a_map_file',
      `This is not a Lumencarta map file (expected "format": "${FILE_FORMAT}").`,
    );
  }
  const version = raw['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return failure(
      'unsupported_version',
      `The file has no valid format version (found ${JSON.stringify(version)}).`,
    );
  }
  if (version > spec.currentVersion) {
    return failure(
      'newer_version',
      `This map was saved by a newer Lumencarta (format ${version}; this version reads up to ${spec.currentVersion}). Please update Lumencarta.`,
    );
  }

  let map: unknown = raw['map'];
  for (let v = version; v < spec.currentVersion; v++) {
    const step = spec.migrations.find((m) => m.from === v);
    if (!step) {
      return failure(
        'missing_migration',
        `Cannot upgrade format ${v} to ${v + 1}: no migration available.`,
      );
    }
    map = step.migrate(map);
  }

  const parsed = mapSchema.safeParse(map);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `map.${formatPath(i.path)}: ${i.message}`)
      .join('; ');
    return failure('invalid_map', `The map in this file is invalid: ${details}`);
  }
  const problems = [
    ...checkInvariants(parsed.data),
    ...(registry ? checkElements(parsed.data, registry) : []),
  ];
  if (problems.length > 0) {
    return failure('invalid_map', `The map in this file is inconsistent: ${problems.join('; ')}`);
  }
  return {
    ok: true,
    map: parsed.data,
    migratedFrom: version < spec.currentVersion ? version : null,
  };
}

function failure(code: FileErrorCode, message: string): ParseResult {
  return { ok: false, error: { code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

/** v7 → v8: default shadow style; assets get `mirror`, `tint`, `shadow`. Leaves bad data to the validator. */
export function migrateTo8(map: unknown): unknown {
  if (!isRecord(map)) return map;
  const floors = Array.isArray(map['floors'])
    ? (map['floors'] as unknown[]).map((floor: unknown) => {
        if (!isRecord(floor) || !Array.isArray(floor['layers'])) return floor;
        return {
          ...floor,
          layers: (floor['layers'] as unknown[]).map((layer: unknown) => {
            if (!isRecord(layer) || !Array.isArray(layer['elements'])) return layer;
            return {
              ...layer,
              elements: (layer['elements'] as unknown[]).map((e: unknown) =>
                isRecord(e) && e['kind'] === 'asset'
                  ? { mirror: false, tint: null, shadow: 'default', ...e }
                  : e,
              ),
            };
          }),
        };
      })
    : map['floors'];
  return { ...map, floors, shadows: map['shadows'] ?? DEFAULT_SHADOWS };
}

/** v10 → v11: default lighting. Leaves bad data to the validator. */
export function migrateTo11(map: unknown): unknown {
  if (!isRecord(map)) return map;
  return { ...map, lighting: map['lighting'] ?? DEFAULT_LIGHTING };
}
