import {
  checkElements,
  checkInvariants,
  createBuiltinRegistry,
  randomIdGenerator,
  type Element,
  type IdGenerator,
  type LightElement,
  type Lighting,
  type MapState,
  type TextureRef,
  DEFAULT_LIGHTING,
  DEFAULT_SHADOWS,
  DEFAULT_TERRAIN_SLOTS,
  encodeTile,
  isDefaultTile,
  SPLAT_PER_CELL,
  SPLAT_TILE,
} from '@lumencarta/core';
import { normalizeArea, subtractArea } from '@lumencarta/geometry';
import { parsePoolByteArray, parsePoolVector2Array, parseVector2, type Vec2 } from './godot';

/** DungeonDraft world units per grid cell (docs/behavior/dungeondraft-map-and-scale.md). */
const DD_UNITS_PER_CELL = 256;

export interface DungeondraftImportOptions {
  /** Name of the new map. Default: "Imported map". */
  readonly name?: string;
  /** ID generator (tests pass a sequential one). */
  readonly ids?: IdGenerator;
}

export interface DungeondraftImport {
  readonly map: MapState;
  /** What was skipped or replaced, one line each, ready to show to the user. */
  readonly warnings: string[];
}

/** Raised for files that are not DungeonDraft maps or are broken; the message says what is wrong. */
export class DungeondraftImportError extends Error {
  override name = 'DungeondraftImportError';
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Imports walls, doors, terrain and paths of a `.dungeondraft_map` (phases 5 and 6). Every
 * DungeonDraft level becomes a floor with a layer "Ground" (terrain, paths) and a layer "Walls";
 * walls become free walls, portals on walls become doors or windows anchored on them (ADR-0012).
 * Objects, water and lights (a layer "Lights" on top, ambient light from the first level) are
 * imported too. Everything else follows with the complete import in phase 10 and is reported in
 * `warnings`.
 *
 * Textures from packs keep their pack ID and path (CLAUDE.md rule 5). DungeonDraft's own built-in
 * textures are not available to Lumencarta; they are replaced by Lumencarta's built-ins.
 */
export function importDungeondraftMap(
  text: string,
  options: DungeondraftImportOptions = {},
): DungeondraftImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new DungeondraftImportError(
      `The file is not valid JSON, so it is not a DungeonDraft map (${(error as Error).message}).`,
    );
  }
  const world = isObject(json) ? json['world'] : undefined;
  if (!isObject(world) || !isObject(world['levels'])) {
    throw new DungeondraftImportError(
      'The file has no "world.levels", so it is not a DungeonDraft map (.dungeondraft_map).',
    );
  }
  const width = world['width'];
  const height = world['height'];
  if (!isCount(width) || !isCount(height)) {
    throw new DungeondraftImportError(
      'The map size ("world.width" and "world.height" in cells) is missing or not a positive whole number.',
    );
  }

  const ids = options.ids ?? randomIdGenerator;
  const warnings = new Warnings();
  const replacedBuiltins = new Set<string>();
  const floors: MapState['floors'][number][] = [];
  let lighting: Lighting | undefined;

  const levels = Object.entries(world['levels']).sort(([a], [b]) => Number(a) - Number(b));
  for (const [levelKey, level] of levels) {
    if (!isObject(level)) {
      warnings.add(`Level ${levelKey} is not readable and was skipped.`);
      continue;
    }
    const label =
      typeof level['label'] === 'string' && level['label'] !== ''
        ? level['label']
        : `Level ${levelKey}`;
    const elements: Element[] = [];
    const walls = Array.isArray(level['walls']) ? level['walls'] : [];
    walls.forEach((wall, index) => {
      const where = `${label}, wall ${index + 1}`;
      if (!isObject(wall)) {
        warnings.add(`${where}: not readable, skipped.`);
        return;
      }
      const raw = parsePoolVector2Array(wall['points']) ?? [];
      const points = dedupe(raw);
      if (points.length < 2) {
        warnings.add(`${where}: fewer than 2 points, skipped.`);
        return;
      }
      const closed = wall['loop'] === true;
      const wallId = ids();
      elements.push({
        id: wallId,
        kind: 'wall',
        points, // 256 px per cell: map pixels are DungeonDraft units
        closed,
        wall: texture(wall['texture'], 'wall-stone', replacedBuiltins),
        join: 'bevel',
      });
      const portals = Array.isArray(wall['portals']) ? wall['portals'] : [];
      portals.forEach((portal, p) => {
        const at = isObject(portal) ? portalDistance(raw, closed, portal) : undefined;
        const radius = isObject(portal) ? portal['radius'] : undefined;
        if (!isObject(portal) || at === undefined || typeof radius !== 'number' || radius <= 0) {
          warnings.add(`${where}, portal ${p + 1}: position or width not readable, skipped.`);
          return;
        }
        const window = isWindowTexture(portal['texture']);
        const scale = parseVector2(portal['scale']);
        if (scale && (scale.x !== 1 || scale.y !== 1))
          warnings.add(`${where}, portal ${p + 1}: scale ${scale.x}×${scale.y} is drawn at 1×1.`);
        const state = portal['closed'] === false ? 'open' : 'closed';
        elements.push({
          id: ids(),
          kind: 'portal',
          host: { element: wallId, ring: 0 },
          at,
          width: 2 * radius,
          texture: texture(
            portal['texture'],
            window ? 'window-glass' : 'door-wood',
            replacedBuiltins,
          ),
          portal: window ? 'window' : 'door',
          state,
          bakeState: state,
          flip: false,
        });
      });
    });
    const freePortals = Array.isArray(level['portals']) ? level['portals'].length : 0;
    if (freePortals > 0)
      warnings.add(`${label}: ${freePortals} free-standing portal(s) skipped (not supported yet).`);
    const ground: Element[] = [];
    const terrain = importTerrain(level['terrain'], width, height, ids, replacedBuiltins, (m) => {
      warnings.add(`${label}: ${m}`);
    });
    if (terrain) ground.push(terrain);
    ground.push(
      ...importWater(level['water'], ids, (m) => {
        warnings.add(`${label}: ${m}`);
      }),
    );
    const paths = Array.isArray(level['paths']) ? level['paths'] : [];
    paths.forEach((path, index) => {
      const element = importPath(path, ids, replacedBuiltins, (m) => {
        warnings.add(`${label}, path ${String(index + 1)}: ${m}`);
      });
      if (element) ground.push(element);
    });
    const objectLayers = importObjects(level, ids, (m) => {
      warnings.add(`${label}: ${m}`);
    });
    const lights = importLights(level['lights'], ids, replacedBuiltins, (m) => {
      warnings.add(`${label}: ${m}`);
    });
    const environment = importEnvironment(level['environment']);
    if (environment) {
      if (!lighting) lighting = environment;
      else if (JSON.stringify(environment) !== JSON.stringify(lighting))
        warnings.add(
          `${label}: its ambient light differs from the first level's; Lumencarta has one ambient light per map (the first level's is used).`,
        );
    }
    const skipped = ['texts', 'patterns'].filter(
      (key) => Array.isArray(level[key]) && (level[key] as unknown[]).length > 0,
    );
    if (skipped.length > 0)
      warnings.add(
        `${label}: ${skipped.join(', ')} are not imported yet (complete import in phase 10).`,
      );
    floors.push({
      id: ids(),
      name: label,
      layers: [
        ...(ground.length > 0
          ? [{ id: ids(), name: 'Ground', visible: true, elements: ground }]
          : []),
        // DungeonDraft draws its user layers under the walls and "Above Walls" (700) and higher
        // above them.
        ...objectLayers.filter((l) => l.order < 700).map((l) => l.layer),
        { id: ids(), name: 'Walls', visible: true, elements },
        ...objectLayers.filter((l) => l.order >= 700).map((l) => l.layer),
        ...(lights.length > 0
          ? [{ id: ids(), name: 'Lights', visible: true, elements: lights }]
          : []),
      ],
    });
  }
  if (floors.length === 0) throw new DungeondraftImportError('The map has no readable level.');
  if (replacedBuiltins.size > 0)
    warnings.add(
      `DungeonDraft's own textures are replaced by Lumencarta's built-ins: ${[...replacedBuiltins].sort().join(', ')}.`,
    );

  const map: MapState = {
    id: ids(),
    name: options.name ?? 'Imported map',
    widthCells: width,
    heightCells: height,
    cellSizePx: DD_UNITS_PER_CELL,
    floors,
    // Imported maps already contain hand-made shadows (dungeondraft-shadows.md): ours start off.
    shadows: {
      objects: { ...DEFAULT_SHADOWS.objects, enabled: false },
      walls: { ...DEFAULT_SHADOWS.walls, enabled: false },
    },
    lighting: lighting ?? DEFAULT_LIGHTING,
  };
  const problems = [...checkInvariants(map), ...checkElements(map, createBuiltinRegistry())];
  if (problems.length > 0) {
    throw new DungeondraftImportError(
      `The imported map is not valid: ${problems.slice(0, 3).join('; ')}. Please report this with the map file.`,
    );
  }
  return { map, warnings: warnings.list };
}

/** DungeonDraft's own light textures; `soft` is measured and rebuilt exactly (dungeondraft-lights.md). */
const BUILTIN_LIGHTS: Readonly<Record<string, string>> = { soft: 'light-soft' };

/**
 * Lights of a level (dungeondraft-lights.md): position in world units (= map pixels at 256 per
 * cell), range in cells, intensity, colour ARGB, a light texture, rotation and the shadow switch.
 */
function importLights(
  raw: unknown,
  ids: IdGenerator,
  replaced: Set<string>,
  warn: (message: string) => void,
): Element[] {
  if (!Array.isArray(raw)) return [];
  const out: Element[] = [];
  let unreadable = 0;
  let rotated = 0;
  let translucent = 0;
  for (const l of raw) {
    const position = isObject(l) ? parseVector2(l['position']) : undefined;
    const color = isObject(l) ? argb(l['color']) : undefined;
    if (!isObject(l) || !position || !color) {
      unreadable++;
      continue;
    }
    const num = (key: string, fallback: number) =>
      typeof l[key] === 'number' && Number.isFinite(l[key]) ? l[key] : fallback;
    const path = typeof l['texture'] === 'string' ? l['texture'] : '';
    const pack = /^res:\/\/packs\/([^/]+)\/(textures\/.+)$/.exec(path);
    const own = /^res:\/\/textures\/lights\/([^/]+)\.[a-z]+$/i.exec(path)?.[1];
    let texture: LightElement['texture'];
    if (pack?.[1] && pack[2]) texture = { pack: pack[1], path: pack[2] };
    else {
      const builtin = own ? BUILTIN_LIGHTS[own] : undefined;
      if (!builtin) replaced.add(path.replace(/^res:\/\//, '') || 'light without texture');
      texture = { builtin: builtin ?? 'light-soft' };
    }
    const rotation = num('rotation', 0);
    if (rotation !== 0) rotated++;
    if (color.alpha !== 255) translucent++;
    out.push({
      id: ids(),
      kind: 'light',
      x: position.x,
      y: position.y,
      range: Math.min(100, Math.max(0.1, num('range', 5))),
      intensity: Math.min(10, Math.max(0, num('intensity', 1))),
      color: color.rgb,
      texture,
      // Not measured for lights; converted like object rotation (radians, clockwise).
      rotation: Math.round(((rotation * 180) / Math.PI) * 1e4) / 1e4,
      shadows: l['shadows'] !== false,
      bake: true,
      export: true,
    } satisfies LightElement);
  }
  if (unreadable > 0) warn(`${String(unreadable)} light(s) not readable; skipped.`);
  if (rotated > 0)
    warn(
      `${String(rotated)} rotated light(s): DungeonDraft's light rotation is not measured yet; converted like object rotation.`,
    );
  if (translucent > 0)
    warn(`${String(translucent)} light colour(s) have transparency, which Lumencarta ignores.`);
  return out;
}

/** `environment` of a level: ambient light (ARGB) and whether light is baked. */
function importEnvironment(raw: unknown): Lighting | undefined {
  if (!isObject(raw)) return undefined;
  const ambient = argb(raw['ambient_light']);
  return {
    ambient: ambient?.rgb ?? DEFAULT_LIGHTING.ambient,
    baked: raw['baked_lighting'] !== false,
    foundry: DEFAULT_LIGHTING.foundry,
  };
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

/** Drops repeated consecutive points (DungeonDraft writes some, docs/behavior/dungeondraft-walls.md). */
function dedupe(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last?.x !== p.x || last.y !== p.y) out.push(p);
  }
  return out;
}

/**
 * Distance along the wall in DungeonDraft units (docs/behavior/dungeondraft-portals.md). The
 * centre `position` projected onto segment `point_index` is exact; `wall_distance` (segment index
 * + fraction) is rounded to six decimals by DungeonDraft and is only the fallback. Measured on the
 * wall's original points.
 */
function portalDistance(
  points: readonly Vec2[],
  closed: boolean,
  portal: Json,
): number | undefined {
  const segments: { a: Vec2; b: Vec2; length: number; start: number }[] = [];
  const count = closed ? points.length : points.length - 1;
  let start = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    segments.push({ a, b, length, start });
    start += length;
  }
  const position = parseVector2(portal['position']);
  const index = portal['point_index'];
  const segment = typeof index === 'number' ? segments[index] : undefined;
  if (position && segment && segment.length > 0) {
    const { a, b, length } = segment;
    const t = ((position.x - a.x) * (b.x - a.x) + (position.y - a.y) * (b.y - a.y)) / length;
    return segment.start + Math.max(0, Math.min(length, t));
  }
  const wd = portal['wall_distance'];
  if (typeof wd !== 'number' || !(wd >= 0)) return undefined;
  const fallback = segments[Math.floor(wd)];
  return fallback ? fallback.start + (wd - Math.floor(wd)) * fallback.length : undefined;
}

/**
 * Not measured how DungeonDraft tells windows from doors (docs/behavior/dungeondraft-portals.md,
 * M4). Lumencarta treats a portal as a window when its texture file name contains "window". This
 * only affects the portal kind in Lumencarta; dd2vtt writes both as portals.
 */
function isWindowTexture(path: unknown): boolean {
  return typeof path === 'string' && /window/i.test(path.split('/').at(-1) ?? '');
}

function texture(path: unknown, builtinFallback: string, replaced: Set<string>): TextureRef {
  if (typeof path === 'string') {
    const m = /^res:\/\/packs\/([^/]+)\/(.+)$/.exec(path);
    if (m?.[1] && m[2]) return { pack: m[1], path: m[2] };
    replaced.add(path.replace(/^res:\/\//, ''));
  }
  return { builtin: builtinFallback };
}

class Warnings {
  readonly list: string[] = [];
  add(message: string): void {
    if (!this.list.includes(message)) this.list.push(message);
  }
}

/** DungeonDraft's own terrain textures mapped to Lumencarta's built-ins by name (else by slot). */
const BUILTIN_TERRAIN: Readonly<Record<string, string>> = {
  dirt: 'terrain-dirt',
  grass: 'terrain-grass',
  sand: 'terrain-sand',
  gravel: 'terrain-rock',
  rock: 'terrain-rock',
  stone: 'terrain-rock',
};

/**
 * Terrain of a level (docs/behavior/dungeondraft-terrain.md): slots `texture_1` … `texture_8` and
 * the splat (4 × 4 weights per cell, one byte per slot), cut into Lumencarta's 64 × 64 tiles.
 */
function importTerrain(
  raw: unknown,
  widthCells: number,
  heightCells: number,
  ids: IdGenerator,
  replaced: Set<string>,
  warn: (message: string) => void,
): Element | undefined {
  if (!isObject(raw) || raw['enabled'] === false) return undefined;
  const w = widthCells * SPLAT_PER_CELL;
  const h = heightCells * SPLAT_PER_CELL;
  const splat = parsePoolByteArray(raw['splat']);
  const slots = raw['expand_slots'] === true ? 8 : 4;
  if (splat?.length !== w * h * slots) {
    warn(
      `terrain skipped: its weights have ${String(splat?.length ?? 0)} bytes, expected ${String(w * h * slots)} (${String(slots)} per splat pixel).`,
    );
    return undefined;
  }
  if (raw['smooth_blending'] === false)
    warn(
      'terrain uses sharp blending in DungeonDraft; Lumencarta blends smoothly (not measured yet).',
    );
  const textures: TextureRef[] = [];
  for (let k = 0; k < slots; k++) {
    const path = raw[`texture_${String(k + 1)}`];
    const slotDefault = DEFAULT_TERRAIN_SLOTS[k % 4];
    const fallback = slotDefault && 'builtin' in slotDefault ? slotDefault.builtin : 'terrain-dirt';
    const named =
      typeof path === 'string'
        ? Object.entries(BUILTIN_TERRAIN).find(([name]) =>
            (path.split('/').pop() ?? '').includes(name),
          )?.[1]
        : undefined;
    textures.push(texture(path, named ?? fallback, replaced));
  }
  const tiles: Record<string, string> = {};
  for (let ty = 0; ty * SPLAT_TILE < h; ty++) {
    for (let tx = 0; tx * SPLAT_TILE < w; tx++) {
      const tile = new Uint8Array(SPLAT_TILE * SPLAT_TILE * slots);
      for (let i = 0; i < SPLAT_TILE * SPLAT_TILE; i++) tile[i * slots] = 255; // default outside
      for (let y = 0; y < SPLAT_TILE && ty * SPLAT_TILE + y < h; y++) {
        for (let x = 0; x < SPLAT_TILE && tx * SPLAT_TILE + x < w; x++) {
          const src = ((ty * SPLAT_TILE + y) * w + tx * SPLAT_TILE + x) * slots;
          const pixel = splat.subarray(src, src + slots);
          let sum = 0;
          for (const v of pixel) sum += v;
          // DungeonDraft's weights sum to 255 (sometimes 254); others are normalised to slot 1.
          const dst = (y * SPLAT_TILE + x) * slots;
          if (sum >= 254 && sum <= 255) tile.set(pixel, dst);
        }
      }
      if (!isDefaultTile(tile, slots))
        tiles[`${String(tx)},${String(ty)}`] = encodeTile(tile, slots);
    }
  }
  return { id: ids(), kind: 'terrain', slots: textures, tiles };
}

/** A DungeonDraft path: `position` plus relative `edit_points`, `loop`, `texture`, `width`. */
function importPath(
  raw: unknown,
  ids: IdGenerator,
  replaced: Set<string>,
  warn: (message: string) => void,
): Element | undefined {
  if (!isObject(raw)) {
    warn('not readable, skipped.');
    return undefined;
  }
  const origin = parseVector2(raw['position']) ?? { x: 0, y: 0 };
  const points = dedupe(parsePoolVector2Array(raw['edit_points']) ?? []).map((p) => ({
    x: p.x + origin.x,
    y: p.y + origin.y,
  }));
  const closed = raw['loop'] === true;
  if (points.length < (closed ? 3 : 2)) {
    warn('fewer points than a path needs, skipped.');
    return undefined;
  }
  const scale = parseVector2(raw['scale']);
  if (
    (typeof raw['rotation'] === 'number' && raw['rotation'] !== 0) ||
    (scale && (scale.x !== 1 || scale.y !== 1))
  )
    warn('rotation or scale of the path is not applied (not measured yet).');
  if (typeof raw['smoothness'] === 'number' && raw['smoothness'] !== 1)
    warn(`smoothness ${String(raw['smoothness'])} is drawn as smoothness 1 (only 1 is measured).`);
  const effects = ['fade_in', 'fade_out', 'grow', 'shrink'].filter((k) => raw[k] === true);
  if (effects.length > 0) warn(`${effects.join(', ')} not supported yet; drawn without.`);
  const width = typeof raw['width'] === 'number' && raw['width'] > 0 ? raw['width'] : null;
  return {
    id: ids(),
    kind: 'path',
    points,
    closed,
    texture: texture(raw['texture'], 'path-trail', replaced),
    width,
  };
}

/** ARGB hex (`ff3aa19a`) to `{ alpha, rgb }`; undefined if not readable. */
function argb(value: unknown): { alpha: number; rgb: string } | undefined {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}$/i.test(value)) return undefined;
  return { alpha: parseInt(value.slice(0, 2), 16), rgb: value.slice(2).toLowerCase() };
}

/**
 * Water of a level (docs/behavior/dungeondraft-water.md): a tree whose coloured nodes are water
 * bodies; their transparent children are islands (holes), and coloured nodes inside islands are
 * water bodies again. `disable_border` turns the shoreline off for all of them.
 */
function importWater(raw: unknown, ids: IdGenerator, warn: (message: string) => void): Element[] {
  if (!isObject(raw) || !isObject(raw['tree'])) return [];
  const shoreline = raw['disable_border'] !== true;
  const out: Element[] = [];
  const children = (node: Json): Json[] =>
    Array.isArray(node['children']) ? node['children'].filter(isObject) : [];
  const ring = (node: Json): Vec2[] => dedupe(parsePoolVector2Array(node['polygon']) ?? []);
  const visitBody = (node: Json): void => {
    const deep = argb(node['deep_color']);
    const shallow = argb(node['shallow_color']);
    if (node['is_open'] === true) {
      warn('open water (rivers) is not supported yet; skipped.');
      return;
    }
    const outer = ring(node);
    if (!deep || !shallow || outer.length < 3) {
      warn('a water body without readable colours or outline was skipped.');
      return;
    }
    const islands = children(node).filter((c) => (argb(c['deep_color'])?.alpha ?? 0) === 0);
    const holes = islands.map(ring).filter((r) => r.length >= 3);
    // Islands are cut out (their winding in the file may match the lake's, so no plain union).
    const polygons = subtractArea(
      normalizeArea([{ outer, holes: [] }]),
      normalizeArea(holes.map((h) => ({ outer: h, holes: [] }))),
    );
    const blendRaw = node['blend_distance'];
    const blend = typeof blendRaw === 'number' && blendRaw > 0 ? Math.min(blendRaw, 100) : 1.5;
    if (!(typeof blendRaw === 'number' && blendRaw > 0))
      warn('a water body had no blend distance; 1.5 cells is used.');
    if (polygons.length > 0)
      out.push({
        id: ids(),
        kind: 'water',
        polygons: polygons.map((p) => ({ outer: [...p.outer], holes: p.holes.map((h) => [...h]) })),
        deep: deep.rgb,
        shallow: shallow.rgb,
        blend,
        shoreline,
      });
    // Water inside islands, and water nested directly (unusual) are bodies of their own.
    for (const island of islands) for (const inner of children(island)) visitBody(inner);
    for (const c of children(node)) if (!islands.includes(c)) visitBody(c);
  };
  for (const body of children(raw['tree'])) {
    if ((argb(body['deep_color'])?.alpha ?? 0) === 0) {
      for (const inner of children(body)) visitBody(inner);
      continue;
    }
    visitBody(body);
  }
  return out;
}

/**
 * Objects of a level (docs/behavior/dungeondraft-objects.md): position, rotation (radians,
 * clockwise like ours), scale, mirror, tint, grouped by DungeonDraft layer number into layers named
 * like DungeonDraft's. DungeonDraft's own object images are not available and are skipped.
 */
function importObjects(
  level: Json,
  ids: IdGenerator,
  warn: (message: string) => void,
): { order: number; layer: { id: string; name: string; visible: boolean; elements: Element[] } }[] {
  const objects = Array.isArray(level['objects']) ? level['objects'] : [];
  if (objects.length === 0) return [];
  const names = isObject(level['layers']) ? level['layers'] : {};
  const byLayer = new Map<number, Element[]>();
  let builtins = 0;
  let unreadable = 0;
  let mirrored = 0;
  let tinted = 0;
  let stretched = 0;
  for (const o of objects) {
    if (!isObject(o)) {
      unreadable++;
      continue;
    }
    const position = parseVector2(o['position']);
    const path = typeof o['texture'] === 'string' ? o['texture'] : '';
    const pack = /^res:\/\/packs\/([^/]+)\/(textures\/.+)$/.exec(path);
    if (!pack?.[1] || !pack[2]) {
      if (path.startsWith('res://textures/')) builtins++;
      else unreadable++;
      continue;
    }
    if (!position) {
      unreadable++;
      continue;
    }
    const scale = parseVector2(o['scale']) ?? { x: 1, y: 1 };
    if (Math.abs(Math.abs(scale.x) - Math.abs(scale.y)) > 1e-6) stretched++;
    const rotation = typeof o['rotation'] === 'number' ? (o['rotation'] * 180) / Math.PI : 0;
    const color = argb(o['custom_color']);
    const tint = color && color.rgb !== 'ffffff' ? color.rgb : null;
    if (tint) tinted++;
    const mirror = o['mirror'] === true;
    if (mirror) mirrored++;
    const blocksLight = o['block_light'] === true;
    const layer = typeof o['layer'] === 'number' ? o['layer'] : 100;
    const list = byLayer.get(layer) ?? [];
    list.push({
      id: ids(),
      kind: 'asset',
      pack: pack[1],
      path: pack[2],
      x: position.x,
      y: position.y,
      rotation: Math.round(rotation * 1e4) / 1e4,
      scale: Math.min(20, Math.max(0.05, Math.abs(scale.x))),
      mirror,
      tint,
      shadow: 'default',
      ...(blocksLight && { blocksLight: true }),
    });
    byLayer.set(layer, list);
  }
  if (builtins > 0)
    warn(
      `${String(builtins)} object(s) use DungeonDraft's own images, which Lumencarta does not have; skipped.`,
    );
  if (unreadable > 0) warn(`${String(unreadable)} object(s) not readable; skipped.`);
  if (stretched > 0)
    warn(`${String(stretched)} object(s) are stretched unevenly; drawn with their width scale.`);
  if (mirrored > 0)
    warn(
      `${String(mirrored)} mirrored object(s): DungeonDraft's mirror axis is not measured yet; mirrored horizontally.`,
    );
  if (tinted > 0)
    warn(
      `${String(tinted)} tinted object(s): tint is measured for mask images only; coloured images may differ.`,
    );
  return [...byLayer]
    .sort(([a], [b]) => a - b)
    .map(([order, elements]) => {
      const named = names[String(order)];
      return {
        order,
        layer: {
          id: ids(),
          name: typeof named === 'string' && named !== '' ? named : `Layer ${String(order)}`,
          visible: true,
          elements,
        },
      };
    });
}
