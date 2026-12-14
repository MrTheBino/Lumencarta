import { createFloor, createLayer, DEFAULT_LIGHTING, DEFAULT_SHADOWS } from '../model/factory';
import type { MapState } from '../model/types';
import { DEFAULT_TERRAIN_SLOTS } from '../elements/terrain';
import { paintStroke } from '../terrain/brush';
import { SplatRaster } from '../terrain/raster';
import { PAINT_PER_CELL } from '../elements/paint';
import { LOOK_PRESETS } from '../model/look';
import { SUN_PRESETS } from '../model/sun';

/**
 * The map every command `example` refers to. Shown to MCP clients so the examples make sense.
 *
 * - `id-1` map "Example map", 30×20 cells, 256 px per cell
 * - `id-2` floor "Ground floor" with layers `id-3` "Main" and `id-4` "Props"
 * - `id-5` floor "Upper floor" with layer `id-6` "Main", and a tracing image over it
 * - `id-7` asset (crate from the test pack `mini0001`) on layer `id-4`, 1 cell high for long shadows,
 *   at 80 % opacity, its own colours a little stronger
 * - `id-8` room (4×3 cells at cell 2,2, default styles, wooden posts at its corners, sandy walls and
 *   a greyer floor) on layer `id-3`
 * - `id-9` door on the top wall of room `id-8` (centre at cell 4,2)
 * - `id-10` free wall on layer `id-3` from cell 10,2 to 10,5
 * - `id-11` terrain on layer `id-3` (built-in slots; a grass stroke from cell 1,8 to 6,10; the sand of
 *   slot 3 a little redder)
 * - `id-12` path on layer `id-3` (built-in trail through cells 1,15 → 6,12 → 12,16; it runs out
 *   over its last 2 cells, starts as a point, has soft sides and a brown colour gradient)
 * - `id-13` water on layer `id-3` (a 4 × 3 cell pond at cell 22,13, default colours)
 * - `id-14` painted wooden floor on layer `id-3` (5 × 3 cells at cell 12,10, soft edge of half a cell)
 * - `id-15` light on layer `id-3` (soft, warm, range 3 cells, in the room's centre)
 * - `id-16` stairs on layer `id-3` (1 × 2 cells at cell 3,3, in the room) leading to floor `id-5`
 * - `id-17` opening on layer `id-6` (1 × 2 cells at cell 3,3, the stairwell above the stairs)
 * - `id-18` mood paint on layer `id-3` (darken: gloom along the room's top wall, cells 2–6 × 2)
 * - the map has the "gloom" look, and light `id-15` glows a little more (glow 1.5)
 * - the map has the moon light's values, switched off (`lighting.sun`, ADR-0023)
 * - `id-19` hip roof on layer `id-6` over the outline of room `id-8` (built-in red tiles, ADR-0024)
 */
export function createExampleMap(): MapState {
  const main = createLayer('id-3', 'Main');
  const room = {
    id: 'id-8',
    kind: 'room',
    polygons: [
      {
        outer: [
          { x: 512, y: 512 },
          { x: 1536, y: 512 },
          { x: 1536, y: 1280 },
          { x: 512, y: 1280 },
        ],
        holes: [],
      },
    ],
    wall: { builtin: 'wall-stone' },
    floor: { builtin: 'floor-flagstone' },
    join: 'bevel',
    posts: { texture: { builtin: 'post-wood' }, size: 0.4 },
    wallColor: { tint: 'c8b89a' },
    floorColor: { adjust: { saturation: -0.3, brightness: -0.1 } },
  };
  const door = {
    id: 'id-9',
    kind: 'portal',
    host: { element: 'id-8', ring: 0 },
    at: 512,
    width: 256,
    texture: { builtin: 'door-wood' },
    portal: 'door',
    state: 'closed',
    bakeState: 'closed',
    flip: false,
    color: { tint: '7a4a2c', tintMode: 'recolor' },
  };
  const wall = {
    id: 'id-10',
    kind: 'wall',
    points: [
      { x: 2560, y: 512 },
      { x: 2560, y: 1280 },
    ],
    closed: false,
    wall: { builtin: 'wall-stone' },
    color: { adjust: { hue: 20 } },
    join: 'bevel',
  };
  const raster = new SplatRaster(30, 20, 4, {});
  paintStroke(raster, 256, {
    points: [
      { x: 256, y: 2048 },
      { x: 1536, y: 2560 },
    ],
    radius: 256,
    softness: 0.5,
    opacity: 1,
    fray: 0,
    seed: 1,
    slot: 1,
  });
  const terrain = {
    id: 'id-11',
    kind: 'terrain',
    slots: [...DEFAULT_TERRAIN_SLOTS],
    colors: { '3': { adjust: { hue: -15 } } },
    tiles: raster.toTiles(),
  };
  const path = {
    id: 'id-12',
    kind: 'path',
    points: [
      { x: 256, y: 3840 },
      { x: 1536, y: 3072 },
      { x: 3072, y: 4096 },
    ],
    closed: false,
    texture: { builtin: 'path-trail' },
    width: null,
    fadeEnd: 512,
    softEdge: 0.3,
    flip: true,
    offset: 0.25,
    taperStart: 256,
    smoothness: 0.8,
    color: {
      adjust: { contrast: 0.2 },
      gradient: [
        { at: 0, color: '2a1a10' },
        { at: 1, color: 'd8b890' },
      ],
    },
  };
  const water = {
    id: 'id-13',
    kind: 'water',
    polygons: [
      {
        outer: [
          { x: 5632, y: 3328 },
          { x: 6656, y: 3328 },
          { x: 6656, y: 4096 },
          { x: 5632, y: 4096 },
        ],
        holes: [],
      },
    ],
    deep: '3aa19a',
    shallow: '8bceb0',
    blend: 1.5,
    shoreline: true,
  };
  const pattern = {
    id: 'id-14',
    kind: 'pattern',
    polygons: [
      {
        outer: [
          { x: 3072, y: 2560 },
          { x: 4352, y: 2560 },
          { x: 4352, y: 3328 },
          { x: 3072, y: 3328 },
        ],
        holes: [],
      },
    ],
    texture: { builtin: 'floor-wood' },
    color: { tint: 'd0c0a0' },
    edge: { width: 0.5, smoothness: 0.4 },
  };
  const light = {
    id: 'id-15',
    kind: 'light',
    x: 1024,
    y: 896,
    range: 3,
    intensity: 1,
    color: 'ffb060',
    texture: { builtin: 'light-soft' },
    rotation: 0,
    shadows: true,
    bake: true,
    export: true,
    glow: 1.5,
  };
  const gloomRaster = new SplatRaster(30, 20, 2, {}, PAINT_PER_CELL);
  paintStroke(gloomRaster, 256, {
    points: [
      { x: 512, y: 576 },
      { x: 1536, y: 576 },
    ],
    radius: 128,
    softness: 0.8,
    opacity: 0.6,
    fray: 0,
    seed: 1,
    slot: 1,
  });
  const gloom = {
    id: 'id-18',
    kind: 'paint',
    mode: 'darken',
    color: '0e1018',
    opacity: 1,
    tiles: gloomRaster.toTiles(),
  };
  const stairs = {
    id: 'id-16',
    kind: 'connection',
    type: 'stairs',
    x: 768,
    y: 768,
    width: 256,
    height: 512,
    toFloor: 'id-5',
    texture: null,
  };
  const roof = {
    id: 'id-19',
    kind: 'roof',
    outline: room.polygons[0]?.outer ?? [],
    form: 'hip',
    style: { builtin: 'roof-red-tiles' },
    pitch: 35,
    overhang: 0.2,
    shade: 0.5,
  };
  const label = {
    id: 'id-20',
    kind: 'text',
    text: 'Die Goblinhöhle',
    x: 3712,
    y: 1280,
    rotation: -5,
    font: 'cinzel',
    size: 1,
    align: 'center',
    color: '2a211a',
    audience: 'all',
    bold: true,
    outline: { color: 'f5eed9', width: 0.08 },
  };
  const note = {
    id: 'id-21',
    kind: 'text',
    text: '1. A chest with 35 gold pieces.\nThe lid is trapped.',
    x: 5632,
    y: 3840,
    rotation: 0,
    font: 'alegreya-sans',
    size: 0.4,
    align: 'left',
    color: '2a211a',
    audience: 'gm',
    opacity: 0.9,
    width: 5,
    box: { fill: 'f5eed9', opacity: 0.9, border: '2a211a', padding: 0.5 },
  };
  const stairwell = {
    id: 'id-17',
    kind: 'opening',
    polygons: [
      {
        outer: [
          { x: 768, y: 768 },
          { x: 1024, y: 768 },
          { x: 1024, y: 1280 },
          { x: 768, y: 1280 },
        ],
        holes: [],
      },
    ],
  };
  const ground = createFloor('id-2', 'Ground floor', {
    ...main,
    elements: [terrain, water, pattern, room, door, wall, path, light, stairs, gloom, label, note],
  });
  return {
    id: 'id-1',
    name: 'Example map',
    widthCells: 30,
    heightCells: 20,
    cellSizePx: 256,
    shadows: DEFAULT_SHADOWS,
    lighting: { ...DEFAULT_LIGHTING, sun: { ...SUN_PRESETS.moon.sun, enabled: false } },
    look: { preset: 'gloom', ...LOOK_PRESETS.gloom },
    floors: [
      {
        ...ground,
        layers: [
          ...ground.layers,
          {
            ...createLayer('id-4', 'Props'),
            elements: [
              {
                id: 'id-7',
                kind: 'asset',
                pack: 'mini0001',
                path: 'textures/objects/crate_1x1.png',
                x: 384,
                y: 384,
                rotation: 0,
                scale: 1,
                mirror: false,
                tint: null,
                shadow: 'default',
                height: 1,
                opacity: 0.8,
                adjust: { saturation: 0.2 },
              },
            ],
          },
        ],
      },
      {
        ...createFloor('id-5', 'Upper floor', {
          ...createLayer('id-6', 'Main'),
          elements: [stairwell, roof],
        }),
        tracing: {
          path: 'upper-floor.png',
          x: -0.5,
          y: 0,
          width: 31,
          opacity: 0.4,
          visible: true,
          place: 'over',
        },
      },
    ],
  };
}
