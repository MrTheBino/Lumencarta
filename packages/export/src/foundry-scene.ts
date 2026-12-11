/**
 * The Foundry V14 scene of a map with floors (ADR-0020, docs/behavior/foundry-levels.md): levels with
 * elevations and images, walls, doors, windows and lights per level, a Change Level region per
 * connection and a floor surface per upper floor. Pure: the images are rendered by the caller.
 */
import {
  cutHostLine,
  DEFAULT_STORY_HEIGHT_CELLS,
  isConnectionElement,
  isLightElement,
  isOpeningElement,
  isRoofElement,
  isPatternElement,
  isPortalElement,
  isRoomElement,
  isWallElement,
  type Floor,
  type MapState,
  type PortalElement,
} from '@lumencarta/core';
import { ringsOf, subtractArea, unionAreas, type Area, type Point } from '@lumencarta/geometry';

export interface FoundrySceneOptions {
  /** Pixels per grid cell of the images (and of the scene). Default: the map's cell size. */
  readonly pixelsPerGrid?: number;
  /** Scene units per grid cell (Foundry's grid distance). Default 5. */
  readonly gridDistance?: number;
  readonly gridUnits?: string;
  /** The Lumencarta version written into the file. */
  readonly app?: string;
}

/** One image to render for the package: a floor, its path in the package, transparent or opaque. */
export interface FoundrySceneImage {
  readonly floorId: string;
  readonly path: string;
  /** Floors above the lowest are transparent where they have no content and in openings. */
  readonly transparent: boolean;
  /**
   * "background": the floor as drawn (without roofs). "foreground": the floor's roofs alone, on a
   * transparent image – the level's foreground, which Foundry draws over tokens (ADR-0024).
   */
  readonly layer: 'background' | 'foreground';
}

/** The visible roofs of a floor. */
const roofsOf = (floor: Floor) =>
  floor.layers.filter((l) => l.visible).flatMap((l) => l.elements.filter(isRoofElement));

export interface FoundrySceneExport {
  /** The content of `scene.json`. */
  readonly file: {
    readonly format: 'lumencarta-scene';
    readonly formatVersion: 1;
    readonly lumencarta: string;
    readonly scene: Record<string, unknown>;
  };
  readonly images: readonly FoundrySceneImage[];
  /** What was left out, in plain words. */
  readonly warnings: readonly string[];
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** A Foundry document ID (16 characters) derived from `seed`: the same map gives the same IDs. */
export function foundryId(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519) ^ (h1 >>> 13);
  }
  let out = '';
  let a = h1 >>> 0;
  let b = h2 >>> 0;
  for (let i = 0; i < 16; i++) {
    const v = i % 2 === 0 ? a : b;
    out += ID_CHARS[v % 62] ?? 'A';
    if (i % 2 === 0) a = Math.imul(a ^ (a >>> 7), 2654435761) >>> 0;
    else b = Math.imul(b ^ (b >>> 11), 1597334677) >>> 0;
  }
  return out;
}

const round = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
};

/** Foundry's door states: closed 0, open 1, locked 2. */
const DOOR_STATE = { closed: 0, open: 1, locked: 2 } as const;

/** Foundry's wall restriction values: 0 none, 10 limited, 20 normal (checked in P12-09). */
const WALL = { light: 20, sight: 20, sound: 20, move: 20 } as const;
const THRESHOLD = { light: null, sight: null, sound: null, attenuation: false } as const;

/** The full-light factor of the dd2vtt export (Q-060), applied the same way. */
const FULL_LIGHT_FACTOR = 10;

export function toFoundryScene(
  map: MapState,
  options: FoundrySceneOptions = {},
): FoundrySceneExport {
  const ppg = options.pixelsPerGrid ?? map.cellSizePx;
  const distance = options.gridDistance ?? 5;
  const s = ppg / map.cellSizePx;
  const px = (v: number) => round(v * s);
  const story = (map.storyHeightCells ?? DEFAULT_STORY_HEIGHT_CELLS) * distance;
  const warnings: string[] = [];
  const levelId = new Map(map.floors.map((f) => [f.id, foundryId(`level:${f.id}`)]));
  const bottomOf = (i: number) => i * story;
  const allLevels = map.floors.map((f) => levelId.get(f.id) ?? '');

  const levels = map.floors.map((f, i) => ({
    _id: levelId.get(f.id),
    name: f.name,
    elevation: { bottom: bottomOf(i), top: bottomOf(i + 1) },
    background: { src: `levels/${String(i)}.webp`, tint: '#ffffff', alphaThreshold: 0.75 },
    // Roofs go into the level's foreground (ADR-0024), as in the measured demo.
    foreground: {
      src: roofsOf(f).length > 0 ? `levels/${String(i)}-roofs.webp` : null,
      tint: '#ffffff',
      alphaThreshold: 0.75,
    },
    fog: { src: null },
    textures: {
      anchorX: 0.5,
      anchorY: 0.5,
      fit: 'fill',
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
    },
    visibility: { levels: allLevels.filter((id) => id !== levelId.get(f.id)) },
    sort: i,
  }));

  const walls: Record<string, unknown>[] = [];
  const lights: Record<string, unknown>[] = [];
  const regions: Record<string, unknown>[] = [];
  const lightFactor = map.lighting.foundry === 'full' ? FULL_LIGHT_FACTOR : 1;

  map.floors.forEach((floor, i) => {
    const level = levelId.get(floor.id) ?? '';
    const { pieces, chords } = floorLines(floor);
    let n = 0;
    const wall = (a: Point, b: Point, extra: Record<string, unknown>) => {
      walls.push({
        _id: foundryId(`wall:${floor.id}:${String(n++)}`),
        c: [px(a.x), px(a.y), px(b.x), px(b.y)],
        levels: [level],
        ...WALL,
        dir: 0,
        door: 0,
        ds: 0,
        threshold: THRESHOLD,
        flags: {},
        ...extra,
      });
    };
    for (const piece of pieces)
      for (let k = 0; k + 1 < piece.length; k++) {
        const a = piece[k];
        const b = piece[k + 1];
        if (a && b) wall(a, b, {});
      }
    for (const { portal, a, b } of chords) {
      if (portal.portal === 'window')
        wall(a, b, { light: 0, sight: 0, sound: 10 }); // blocks movement, not sight or light
      else
        wall(a, b, {
          door: portal.portal === 'secret-door' ? 2 : 1,
          ds: DOOR_STATE[portal.state],
        });
    }
    for (const layer of floor.layers) {
      if (!layer.visible) continue;
      for (const e of layer.elements) {
        if (isLightElement(e) && e.export) {
          const dim = round(e.range * distance);
          lights.push({
            _id: foundryId(`light:${e.id}`),
            x: px(e.x),
            y: px(e.y),
            rotation: 0,
            elevation: bottomOf(i),
            levels: [level],
            walls: true,
            vision: false,
            hidden: false,
            config: {
              angle: 360,
              color: `#${e.color}`,
              dim,
              bright: round(dim / 2),
              alpha: round(0.05 * e.intensity * lightFactor),
            },
            flags: {},
          });
        }
        if (isConnectionElement(e)) {
          const to = map.floors.findIndex((f) => f.id === e.toFloor);
          if (to < 0) {
            warnings.push(
              `The ${e.type} "${e.id}" leads to a floor that no longer exists; left out.`,
            );
            continue;
          }
          const lower = Math.min(i, to);
          const upper = Math.max(i, to);
          regions.push({
            _id: foundryId(`connection:${e.id}`),
            name: `${e.type[0]?.toUpperCase() ?? ''}${e.type.slice(1)} (${floor.name} – ${map.floors[to]?.name ?? ''})`,
            color: '#28c9cc',
            shapes: [
              {
                type: 'rectangle',
                x: px(e.x),
                y: px(e.y),
                width: px(e.width),
                height: px(e.height),
                hole: false,
                anchorX: 0,
                anchorY: 0,
                rotation: 0,
                gridBased: false,
              },
            ],
            elevation: {
              bottom: bottomOf(lower),
              top: bottomOf(upper) + distance,
              topInclusive: false,
            },
            levels: [
              levelId.get(map.floors[lower]?.id ?? '') ?? '',
              levelId.get(map.floors[upper]?.id ?? '') ?? '',
            ],
            behaviors: [
              {
                _id: foundryId(`change-level:${e.id}`),
                name: 'Change Level',
                type: 'changeLevel',
                system: { movementActions: ['climb'] },
                disabled: false,
              },
            ],
          });
        }
      }
    }
    // A ceiling per roof, as the demo has one per room: occlusion only, from the floor's bottom to
    // its top – Foundry hides the roof (the foreground) over it while a token is inside
    // (docs/behavior/foundry-levels.md, P15-02).
    for (const roof of roofsOf(floor))
      regions.push({
        _id: foundryId(`ceiling:${roof.id}`),
        name: `${floor.name} roof`,
        color: '#c128cc',
        shapes: [
          { type: 'polygon', points: roof.outline.flatMap((p) => [px(p.x), px(p.y)]), hole: false },
        ],
        elevation: { bottom: bottomOf(i), top: bottomOf(i + 1), topInclusive: false },
        levels: allLevels,
        restriction: { enabled: false, type: 'move', priority: 0 },
        visibility: 4,
        highlightMode: 'shapes',
        behaviors: [
          {
            _id: foundryId(`ceiling-surface:${roof.id}`),
            name: 'Define Surface',
            type: 'defineSurface',
            system: {
              placement: 'top',
              light: false,
              move: false,
              sight: false,
              sound: false,
              occlusion: true,
              exposure: false,
              culling: false,
            },
            disabled: false,
          },
        ],
      });
    if (i > 0) {
      const area = floorArea(floor);
      if (area.length > 0)
        regions.push({
          _id: foundryId(`surface:${floor.id}`),
          name: `${floor.name} floor`,
          color: '#c128cc',
          shapes: area.flatMap((poly) => [
            { type: 'polygon', points: poly.outer.flatMap((p) => [px(p.x), px(p.y)]), hole: false },
            ...poly.holes.map((h) => ({
              type: 'polygon',
              points: h.flatMap((p) => [px(p.x), px(p.y)]),
              hole: true,
            })),
          ]),
          elevation: { bottom: bottomOf(i), top: bottomOf(i), topInclusive: false },
          levels: allLevels,
          behaviors: [
            {
              _id: foundryId(`define-surface:${floor.id}`),
              name: 'Define Surface',
              type: 'defineSurface',
              system: {
                placement: 'bottom',
                light: true,
                move: true,
                sight: true,
                sound: true,
                occlusion: true,
                exposure: true,
                culling: false,
              },
              disabled: false,
            },
          ],
        });
    }
  });

  const initial =
    map.floors.find((f) => f.layers.some((l) => l.elements.some(isRoomElement))) ?? map.floors[0];
  return {
    file: {
      format: 'lumencarta-scene',
      formatVersion: 1,
      lumencarta: options.app ?? '',
      scene: {
        name: map.name,
        width: map.widthCells * ppg,
        height: map.heightCells * ppg,
        padding: 0,
        grid: { type: 1, size: ppg, distance, units: options.gridUnits ?? 'ft' },
        tokenVision: true,
        levels,
        initialLevel: levelId.get(initial?.id ?? '') ?? null,
        walls,
        lights,
        regions,
      },
    },
    images: map.floors.flatMap((f, i) => [
      {
        floorId: f.id,
        path: `levels/${String(i)}.webp`,
        transparent: i > 0,
        layer: 'background' as const,
      },
      ...(roofsOf(f).length > 0
        ? [
            {
              floorId: f.id,
              path: `levels/${String(i)}-roofs.webp`,
              transparent: true,
              layer: 'foreground' as const,
            },
          ]
        : []),
    ]),
    warnings,
  };
}

/** Wall pieces (map pixels) and portal chords of the visible layers of a floor, as for dd2vtt –
 * but secret doors are cut out too: Foundry has secret doors (`door: 2`). */
function floorLines(floor: Floor): {
  pieces: Point[][];
  chords: { portal: PortalElement; a: Point; b: Point }[];
} {
  const pieces: Point[][] = [];
  const chords: { portal: PortalElement; a: Point; b: Point }[] = [];
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    const byHost = new Map<string, PortalElement[]>();
    for (const e of layer.elements)
      if (isPortalElement(e))
        byHost.set(e.host.element, [...(byHost.get(e.host.element) ?? []), e]);
    for (const e of layer.elements) {
      const own = byHost.get(e.id) ?? [];
      const lines: { points: readonly Point[]; closed: boolean; portals: PortalElement[] }[] = [];
      if (isRoomElement(e))
        ringsOf(e.polygons).forEach((points, ring) =>
          lines.push({ points, closed: true, portals: own.filter((p) => p.host.ring === ring) }),
        );
      else if (isWallElement(e)) lines.push({ points: e.points, closed: e.closed, portals: own });
      for (const line of lines) {
        // Cut secret doors like doors; keep the original portal for its kind.
        const asDoor = line.portals.map((p) =>
          p.portal === 'secret-door' ? { ...p, portal: 'door' as const } : p,
        );
        const original = new Map(line.portals.map((p) => [p.id, p]));
        const cut = cutHostLine(line, asDoor);
        for (const piece of cut.pieces) {
          const pts = [...piece.points];
          const first = pts[0];
          if (piece.closed && first) pts.push(first);
          pieces.push(pts);
        }
        for (const c of cut.chords)
          chords.push({ ...c, portal: original.get(c.portal.id) ?? c.portal });
      }
    }
  }
  return { pieces, chords };
}

/** The floor of a storey: its rooms and painted floors, without its openings (map pixels). */
function floorArea(floor: Floor): Area {
  let area: Area = [];
  let openings: Area = [];
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    for (const e of layer.elements) {
      if (isRoomElement(e) || isPatternElement(e)) area = unionAreas(area, e.polygons);
      if (isOpeningElement(e)) openings = unionAreas(openings, e.polygons);
    }
  }
  return openings.length > 0 ? subtractArea(area, openings) : area;
}
