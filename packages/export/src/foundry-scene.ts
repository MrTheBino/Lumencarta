/**
 * The Foundry V14 scene of a map with floors (ADR-0020, docs/behavior/foundry-levels.md): levels with
 * elevations and images, walls, doors, windows and lights per level, a Change Level region per
 * connection and a floor surface per upper floor. Pure: the images are rendered by the caller.
 */
import {
  DEFAULT_STORY_HEIGHT_CELLS,
  dropShadowFactor,
  footprint,
  isAssetElement,
  isConnectionElement,
  isLightElement,
  isOpeningElement,
  isPathElement,
  isRoofElement,
  isPatternElement,
  isRoomElement,
  isTerrainElement,
  isWallElement,
  isWaterElement,
  shownTexts,
  textCorners,
  wallLines,
  type Element,
  type Floor,
  type ImageSizeOf,
  type MapState,
} from '@lumencarta/core';
import {
  closeGaps,
  growRing,
  intersectAreas,
  obstacleArea,
  rectangle,
  subtractArea,
  unionAll,
  unionAreas,
  type Area,
  type Point,
  type Polygon,
} from '@lumencarta/geometry';

export interface FoundrySceneOptions {
  /** Pixels per grid cell of the images (and of the scene). Default: the map's cell size. */
  readonly pixelsPerGrid?: number;
  /** Scene units per grid cell (Foundry's grid distance). Default 5. */
  readonly gridDistance?: number;
  readonly gridUnits?: string;
  /** The Lumencarta version written into the file. */
  readonly app?: string;
  /**
   * Sizes of pack images: how much of a floor its objects and paths cover (Q-180). Objects whose
   * size is not known are left out.
   */
  readonly imageSize?: ImageSizeOf;
  /** The images show the texts for the game master too (ADR-0029): then they have to fade as well. */
  readonly gmTexts?: boolean;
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

/** For the IDs and names of the regions of one floor: the first keeps the plain ID. */
const part = (k: number) => (k === 0 ? '' : `:${String(k + 1)}`);
const numbered = (name: string, k: number, count: number) =>
  count === 1 ? name : `${name} ${String(k + 1)}`;

const round = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
};

/** Foundry's door states: closed 0, open 1, locked 2. */
const DOOR_STATE = { closed: 0, open: 1, locked: 2 } as const;

/** Foundry's wall restriction values: 0 none, 10 limited, 20 normal (checked in P12-09). */
const WALL = { light: 20, sight: 20, sound: 20, move: 20 } as const;
const THRESHOLD = { light: null, sight: null, sound: null, attenuation: false } as const;

/**
 * How far below the top of its level a roof's ceiling ends, in cells. The roof is the level's
 * foreground, at its top, and Foundry fades a foreground only for a surface below it (Q-181).
 */
const ROOF_CEILING_GAP_CELLS = 0.02;

/** Gaps between things drawn on a floor up to this many cells are closed in the ceiling (Q-180). */
const CEILING_GAP_CELLS = 0.5;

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
  const sizeOf: ImageSizeOf = options.imageSize ?? (() => undefined);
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

  const polygonShapes = (area: Area) =>
    area.flatMap((poly) => [
      { type: 'polygon', points: poly.outer.flatMap((p) => [px(p.x), px(p.y)]), hole: false },
      ...poly.holes.map((h) => ({
        type: 'polygon',
        points: h.flatMap((p) => [px(p.x), px(p.y)]),
        hole: true,
      })),
    ]);
  /**
   * A ceiling over an area of floor `i`, from the floor's bottom to `top` (the floor's own): it
   * blocks nothing, but while a token is inside, Foundry fades every background drawn at its top or
   * higher, and every foreground above it.
   */
  const ceiling = (i: number, seed: string, name: string, area: Area, top = bottomOf(i + 1)) => ({
    _id: foundryId(seed),
    name,
    color: '#c128cc',
    shapes: polygonShapes(area),
    elevation: { bottom: bottomOf(i), top, topInclusive: false },
    levels: allLevels,
    restriction: { enabled: false, type: 'move', priority: 0 },
    visibility: 4,
    highlightMode: 'shapes',
    behaviors: [
      {
        _id: foundryId(seed.replace('ceiling', 'ceiling-surface')),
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

  const houses = map.floors.map((_, i) => housesOf(map, i, sizeOf, options.gmTexts === true));

  map.floors.forEach((floor, i) => {
    const level = levelId.get(floor.id) ?? '';
    const { pieces, chords } = wallLines(floor, { cutSecretDoors: true });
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
    for (const { points, closed } of pieces)
      for (let k = 0; k < points.length - (closed ? 0 : 1); k++) {
        const a = points[k];
        const b = points[(k + 1) % points.length];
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
    // A ceiling per roof, as the demo has one per room: Foundry hides the roof (the foreground)
    // over it while a token is inside (docs/behavior/foundry-levels.md, P15-02).
    for (const roof of roofsOf(floor))
      regions.push(
        ceiling(
          i,
          `ceiling:${roof.id}`,
          `${floor.name} roof`,
          [{ outer: roof.outline, holes: [] }],
          bottomOf(i + 1) - ROOF_CEILING_GAP_CELLS * distance,
        ),
      );
    if (i > 0) {
      const areas = splitBy(floorArea(floor, map, sizeOf), houses[i - 1] ?? []);
      areas.forEach((area, k) => {
        regions.push({
          _id: foundryId(`surface:${floor.id}${part(k)}`),
          name: numbered(`${floor.name} floor`, k, areas.length),
          color: '#c128cc',
          shapes: polygonShapes(area),
          elevation: { bottom: bottomOf(i), top: bottomOf(i), topInclusive: false },
          levels: allLevels,
          behaviors: [
            {
              _id: foundryId(`define-surface:${floor.id}${part(k)}`),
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
      });
    }
  });

  // Ceilings for each storey with another above it (Q-174): the surface of the floor above leaves out its
  // openings, so without it a token on stairs or under a gallery is under nothing, and Foundry draws
  // the floor above over it. They cover the storey's own rooms, so a hall is seen whole also where only
  // a part of it is built over, and everything drawn above it – not the storey's own terrain, or a
  // house would vanish for a token in its garden. Foundry fades exactly what lies in the region, so it
  // has to cover all that is drawn. And it fades a region as a whole: one per house (Q-182).
  map.floors.forEach((floor, i) => {
    const areas = houses[i] ?? [];
    areas.forEach((area, k) => {
      const name = numbered(`${floor.name} ceiling`, k, areas.length);
      regions.push(ceiling(i, `ceiling:floor:${floor.id}${part(k)}`, name, area));
    });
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
        // The light is in the images: without Foundry's global light they are dark for tokens
        // wherever no light reaches (Q-173). At any darkness of the scene.
        environment: { globalLight: { enabled: true, darkness: { min: 0, max: 1 } } },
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

/** Where a storey has rooms or painted floors, its openings included (map pixels). */
function builtArea(floor: Floor): Area {
  let area: Area = [];
  for (const layer of floor.layers)
    if (layer.visible)
      for (const e of layer.elements)
        if (isRoomElement(e) || isPatternElement(e)) area = unionAreas(area, e.polygons);
  return area;
}

/** Terrain counts as the whole map (Q-177: else only a carpet painted on it would fade). */
const hasTerrain = (floor: Floor) =>
  floor.layers.some((l) => l.visible && l.elements.some(isTerrainElement));

const wholeMap = (map: MapState): Area => [
  rectangle(0, 0, map.widthCells * map.cellSizePx, map.heightCells * map.cellSizePx),
];

/** Paths and objects may reach over the edge of the map, where nothing is drawn. */
const withinMap = (areas: readonly Area[], map: MapState): Area =>
  intersectAreas(unionAll(areas), wholeMap(map));

/** How far the drop shadow of an object or the soft shadow of a wall reaches, in cells. */
function shadowReach(e: Element, map: MapState): number {
  const { objects, walls } = map.shadows;
  if (isWallElement(e)) return walls.enabled && e['shadow'] !== 'none' ? walls.width : 0;
  if (!isAssetElement(e) || !objects.enabled || e.shadow === 'none') return 0;
  const own = e.shadow === 'default' ? {} : e.shadow;
  const sun = map.lighting.sun;
  const factor = sun?.enabled ? dropShadowFactor(sun) : 1;
  return (own.distance ?? objects.distance) * factor + 2 * (own.softness ?? objects.softness);
}

/**
 * What a storey's image shows, its openings included (map pixels): the whole map when it has terrain,
 * else its rooms and painted floors and, with narrow gaps between them closed, its paths, objects,
 * free walls, water and stairs with their shadows (Q-180). Roofs count without their eaves, so a token
 * beside the house leaves them shut (Q-181).
 */
function seenArea(floor: Floor, map: MapState, sizeOf: ImageSizeOf): Area {
  if (hasTerrain(floor)) return wholeMap(map);
  const roofs = roofAreas(floor);
  const built = roofs.length > 0 ? unionAll([builtArea(floor), ...roofs]) : builtArea(floor);
  const things: Area[] = [];
  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    for (const e of layer.elements) {
      const counts =
        isPathElement(e) ||
        isWallElement(e) ||
        isWaterElement(e) ||
        isConnectionElement(e) ||
        isAssetElement(e);
      const taken = counts ? footprint(e, map.cellSizePx, sizeOf) : null;
      if (!taken) continue;
      const radius = taken.radius + shadowReach(e, map) * map.cellSizePx;
      // Walls have round ends with a shadow around them.
      things.push(obstacleArea({ ...taken, radius }, isWallElement(e) ? 'square' : 'flat'));
    }
  }
  if (things.length === 0) return built;
  return closeGaps(unionAreas(built, withinMap(things, map)), CEILING_GAP_CELLS * map.cellSizePx);
}

/** The roofs of a storey without their eaves (map pixels). */
const roofAreas = (floor: Floor) =>
  roofsOf(floor).map((r): Area => [{ outer: r.outline, holes: [] }]);

/**
 * What has to fade over storey `i`, one area per house: its own rooms and all that the storeys above
 * show, split where nothing connects it. Walkways, trees and the like away from every house share
 * the last area: a wood must not become hundreds of regions. Empty when nothing is above.
 */
function housesOf(map: MapState, i: number, sizeOf: ImageSizeOf, gmTexts: boolean): Area[] {
  const upper = map.floors.slice(i + 1);
  const houses = buildingsOf(map, i, upper, sizeOf);
  // Texts have to fade too, but neither join houses nor open one for a token outside: what of them
  // lies beside the houses goes to the loose things.
  const words = upper.flatMap((f) =>
    shownTexts(f, gmTexts).map((t): Area => [{ outer: textCorners(t, map.cellSizePx), holes: [] }]),
  );
  if (words.length === 0) return houses.areas;
  const eaves = upper.flatMap((f) =>
    roofsOf(f).map((r) => ({ outer: growRing(r.outline, r.overhang * map.cellSizePx), holes: [] })),
  );
  const beside = subtractArea(withinMap(words, map), [...houses.areas.flat(), ...eaves]);
  if (beside.length === 0) return houses.areas;
  if (!houses.loose) return [...houses.areas, beside];
  return [...houses.areas.slice(0, -1), unionAreas(houses.areas.at(-1) ?? [], beside)];
}

/** The areas of `housesOf` without texts; `loose`: the last one holds the things without a house. */
function buildingsOf(
  map: MapState,
  i: number,
  upper: readonly Floor[],
  sizeOf: ImageSizeOf,
): { readonly areas: Area[]; readonly loose: boolean } {
  const above = unionAll(upper.map((f) => seenArea(f, map, sizeOf)));
  const own = map.floors[i];
  if (above.length === 0 || !own) return { areas: [], loose: false };
  const all = unionAreas(builtArea(own), above);
  const buildings = unionAll([
    builtArea(own),
    ...upper.flatMap((f) => [builtArea(f), ...roofAreas(f)]),
  ]);
  const houses: Area[] = [];
  const loose: Polygon[] = [];
  for (const polygon of all)
    if (intersectAreas([polygon], buildings).length > 0) houses.push([polygon]);
    else loose.push(polygon);
  return loose.length > 0
    ? { areas: [...houses, loose], loose: true }
    : { areas: houses, loose: false };
}

/** The parts of an area that lie in each of `houses`, without the empty ones. */
function splitBy(area: Area, houses: readonly Area[]): Area[] {
  if (area.length < 2 || houses.length < 2) return area.length > 0 ? [area] : [];
  const parts = houses.map((): Polygon[] => []);
  for (const polygon of area) {
    const at = houses.findIndex((house) => intersectAreas([polygon], house).length > 0);
    parts[Math.max(0, at)]?.push(polygon);
  }
  return parts.filter((p) => p.length > 0);
}

/**
 * The floor of a storey one can stand on (map pixels): its terrain, or its rooms, painted floors and
 * paths (walkways, bridges), without its openings. Objects are none: a tree top or a barrel would
 * block sight and movement like a floor.
 */
function floorArea(floor: Floor, map: MapState, sizeOf: ImageSizeOf): Area {
  let openings: Area = [];
  const paths: Area[] = [];
  for (const layer of floor.layers)
    if (layer.visible)
      for (const e of layer.elements) {
        if (isOpeningElement(e)) openings = unionAreas(openings, e.polygons);
        const path = isPathElement(e) ? footprint(e, map.cellSizePx, sizeOf) : null;
        if (path) paths.push(obstacleArea(path));
      }
  let area = hasTerrain(floor) ? wholeMap(map) : builtArea(floor);
  if (paths.length > 0) area = unionAreas(area, withinMap(paths, map));
  return openings.length > 0 ? subtractArea(area, openings) : area;
}
