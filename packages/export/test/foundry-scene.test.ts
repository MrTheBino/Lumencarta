import { areaOf, pointInRing } from '@lumencarta/geometry';
import {
  applyInvocation,
  createBuiltinRegistry,
  createMap,
  NEW_MAP_DEFAULTS,
  sequentialIdGenerator,
  type MapState,
} from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { foundryId, toFoundryScene } from '../src/foundry-scene';

const registry = createBuiltinRegistry();
function run(state: MapState, type: string, params: unknown): MapState {
  const r = applyInvocation(registry, state, { type, params });
  if (!r.ok) throw new Error(`${type}: ${r.error.message}`);
  return r.state;
}
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** A two-storey house: ground floor (id-2, layer id-3) and upper floor (up, layer up-main). */
function house(): MapState {
  let m = createMap(
    { ...NEW_MAP_DEFAULTS, widthCells: 12, heightCells: 8 },
    sequentialIdGenerator(),
  );
  m = run(m, 'room.add', { id: 'hall', layerId: 'id-3', shape: rect(1, 1, 8, 5) });
  m = run(m, 'door.place', { id: 'door', layerId: 'id-3', near: { x: 4, y: 1 } });
  m = run(m, 'window.place', { id: 'win', layerId: 'id-3', near: { x: 9, y: 3 } });
  m = run(m, 'door.place', {
    id: 'secret',
    layerId: 'id-3',
    near: { x: 1, y: 3 },
    portal: 'secret-door',
  });
  m = run(m, 'portal.setState', { id: 'door', state: 'locked' });
  m = run(m, 'light.add', {
    id: 'lamp',
    layerId: 'id-3',
    x: 1280,
    y: 768,
    range: 4,
    color: 'ffb060',
  });
  m = run(m, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
  m = run(m, 'connection.add', {
    id: 'stairs',
    layerId: 'id-3',
    x: 6,
    y: 2,
    width: 1,
    height: 3,
    toFloor: 'up',
  });
  m = run(m, 'room.add', { id: 'loft', layerId: 'up-main', shape: rect(1, 1, 8, 5) });
  m = run(m, 'opening.add', { id: 'well', layerId: 'up-main', shape: rect(6, 2, 1, 3) });
  return m;
}

describe('toFoundryScene (ADR-0020, docs/behavior/foundry-levels.md)', () => {
  it('one level per floor with elevations from the story height, images transparent above', () => {
    const { file, images } = toFoundryScene(house(), { pixelsPerGrid: 100, app: '0.14.0' });
    const scene = file.scene as {
      width: number;
      height: number;
      grid: unknown;
      levels: {
        _id: string;
        name: string;
        elevation: unknown;
        background: { src: string };
        visibility: { levels: string[] };
      }[];
      initialLevel: string;
    };
    expect(file).toMatchObject({
      format: 'lumencarta-scene',
      formatVersion: 1,
      lumencarta: '0.14.0',
    });
    expect([scene.width, scene.height]).toEqual([1200, 800]);
    expect(scene.grid).toEqual({ type: 1, size: 100, distance: 5, units: 'ft' });
    expect(scene.levels.map((l) => [l.name, l.elevation, l.background.src])).toEqual([
      ['Ground floor', { bottom: 0, top: 20 }, 'levels/0.webp'],
      ['Upper floor', { bottom: 20, top: 40 }, 'levels/1.webp'],
    ]);
    const [ground, upper] = scene.levels;
    expect(ground?.visibility.levels).toEqual([upper?._id]);
    expect(scene.initialLevel).toBe(ground?._id);
    expect(images).toEqual([
      { floorId: 'id-2', path: 'levels/0.webp', transparent: false, layer: 'background' },
      { floorId: 'up', path: 'levels/1.webp', transparent: true, layer: 'background' },
    ]);
    const tall = toFoundryScene(run(house(), 'map.setStoryHeight', { cells: 3 }), {
      gridDistance: 10,
    });
    expect((tall.file.scene as { levels: { elevation: unknown }[] }).levels[1]?.elevation).toEqual({
      bottom: 30,
      top: 60,
    });
  });

  it('walls, a locked door, a secret door and a window of a floor get its level', () => {
    const { file } = toFoundryScene(house(), { pixelsPerGrid: 100 });
    const scene = file.scene as { walls: Record<string, unknown>[]; levels: { _id: string }[] };
    const ground = scene.levels[0]?._id;
    const upper = scene.levels[1]?._id;
    const of = (level: string | undefined) =>
      scene.walls.filter((w) => (w['levels'] as string[])[0] === level);
    expect(of(ground).length).toBeGreaterThan(4);
    expect(of(upper).length).toBe(4); // the loft's four sides
    const doors = scene.walls.filter((w) => w['door'] !== 0);
    expect(doors.map((d) => [d['door'], d['ds']]).sort()).toEqual([
      [1, 2], // locked door
      [2, 0], // secret door
    ]);
    const windows = scene.walls.filter((w) => w['sight'] === 0);
    expect(windows).toEqual([
      expect.objectContaining({ door: 0, move: 20, light: 0, sight: 0, sound: 10 }),
    ]);
    // Every wall lies on the scene (pixels per grid 100) and has a 16-character ID.
    for (const w of scene.walls) {
      expect(w['_id']).toMatch(/^[A-Za-z0-9]{16}$/);
      for (const v of w['c'] as number[]) expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(scene.walls.map((w) => w['_id'])).size).toBe(scene.walls.length);
  });

  it('lights like the dd2vtt importer makes them, on their floor', () => {
    const scene = toFoundryScene(house(), { pixelsPerGrid: 100 }).file.scene as {
      lights: unknown[];
      levels: { _id: string }[];
    };
    expect(scene.lights).toEqual([
      expect.objectContaining({
        x: 500,
        y: 300,
        elevation: 0,
        levels: [scene.levels[0]?._id],
        config: { angle: 360, color: '#ffb060', dim: 20, bright: 10, alpha: 0.05 },
      }),
    ]);
  });

  it('stairs become a Change Level region over both floors; the upper floor a surface without its opening', () => {
    const { file } = toFoundryScene(house(), { pixelsPerGrid: 100 });
    const scene = file.scene as { regions: Record<string, unknown>[]; levels: { _id: string }[] };
    const [stairs, surface] = scene.regions;
    expect(stairs).toMatchObject({
      shapes: [{ type: 'rectangle', x: 600, y: 200, width: 100, height: 300, hole: false }],
      elevation: { bottom: 0, top: 25, topInclusive: false },
      levels: [scene.levels[0]?._id, scene.levels[1]?._id],
      behaviors: [{ type: 'changeLevel', system: { movementActions: ['climb'] } }],
    });
    expect(surface).toMatchObject({
      name: 'Upper floor floor',
      elevation: { bottom: 20, top: 20, topInclusive: false },
      behaviors: [
        { type: 'defineSurface', system: { placement: 'bottom', sight: true, move: true } },
      ],
    });
    // The surface covers the loft (8 × 5 cells) without the stairwell (1 × 3).
    const shapes = surface?.['shapes'] as { points: number[]; hole: boolean }[];
    const area = shapes.reduce((sum, s) => {
      const ring = [];
      for (let i = 0; i < s.points.length; i += 2)
        ring.push({ x: s.points[i] ?? 0, y: s.points[i + 1] ?? 0 });
      const a = areaOf([{ outer: ring, holes: [] }]);
      return sum + (s.hole ? -a : a);
    }, 0);
    expect(area).toBeCloseTo((8 * 5 - 3) * 100 * 100, 3);
  });

  it('a token in an opening is still under a ceiling, so the floor above fades (Q-174)', () => {
    const { file } = toFoundryScene(house(), { pixelsPerGrid: 100 });
    const scene = file.scene as { regions: Record<string, unknown>[]; levels: { _id: string }[] };
    const ceilings = scene.regions.filter((r) => (r['name'] as string).endsWith('ceiling'));
    // The ground floor only: nothing is above the upper floor.
    expect(ceilings).toHaveLength(1);
    expect(ceilings[0]).toMatchObject({
      name: 'Ground floor ceiling',
      elevation: { bottom: 0, top: 20, topInclusive: false },
      levels: scene.levels.map((l) => l._id),
      behaviors: [
        {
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
        },
      ],
    });
    // The whole hall (8 × 5 cells), also under the stairwell.
    const shapes = ceilings[0]?.['shapes'] as { points: number[]; hole: boolean }[];
    expect(shapes).toHaveLength(1);
    expect([...(shapes[0]?.points ?? [])].sort((a, b) => a - b)).toEqual(
      [100, 100, 100, 100, 600, 600, 900, 900].sort((a, b) => a - b),
    );
  });

  it('a storey with openings of its own has a ceiling over them too; its courtyard stays open', () => {
    let m = run(house(), 'floor.add', { id: 'attic', layerId: 'attic-main', name: 'Attic' });
    m = run(m, 'room.add', { id: 'top', layerId: 'attic-main', shape: rect(4, 1, 4, 3) });
    m = run(m, 'room.subtract', { layerId: 'up-main', shape: rect(3, 3, 1, 1) });
    const scene = toFoundryScene(m, { pixelsPerGrid: 100 }).file.scene as {
      regions: { name: string; elevation: unknown; shapes: { hole: boolean }[] }[];
    };
    const ceilings = scene.regions.filter((r) => r.name.endsWith('ceiling'));
    expect(ceilings.map((c) => [c.name, c.elevation, c.shapes.map((x) => x.hole)])).toEqual([
      ['Ground floor ceiling', { bottom: 0, top: 20, topInclusive: false }, [false]],
      // The courtyard is a hole; the stairwell is not.
      ['Upper floor ceiling', { bottom: 20, top: 40, topInclusive: false }, [false, true]],
    ]);
  });

  describe('storeys drawn on terrain (Q-177)', () => {
    const areas = (m: MapState) => {
      const scene = toFoundryScene(m, { pixelsPerGrid: 100 }).file.scene as {
        regions: { name: string; shapes: { points: number[]; hole: boolean }[] }[];
      };
      return Object.fromEntries(
        scene.regions
          .filter((r) => /(floor|ceiling)$/.test(r.name))
          .map((r) => [
            r.name,
            r.shapes.reduce((sum, s) => {
              const outer = Array.from({ length: s.points.length / 2 }, (_, i) => ({
                x: (s.points[2 * i] ?? 0) / 100,
                y: (s.points[2 * i + 1] ?? 0) / 100,
              }));
              const cells = areaOf([{ outer, holes: [] }]);
              return sum + (s.hole ? -cells : cells);
            }, 0),
          ]),
      );
    };
    const grass = { texture: { builtin: 'terrain-grass' } };

    it('terrain on an upper floor covers the whole map, not only a carpet painted on it', () => {
      let m = house(); // 12 × 8 cells
      m = run(m, 'floor.add', { id: 'top', layerId: 'top-main', name: 'Top' });
      m = run(m, 'terrain.setSlot', { id: 't', layerId: 'top-main', slot: 1, ...grass });
      m = run(m, 'pattern.add', { id: 'carpet', layerId: 'top-main', shape: rect(4, 0, 1, 8) });
      m = run(m, 'opening.add', { id: 'hatch', layerId: 'top-main', shape: rect(2, 2, 2, 1) });
      expect(areas(m)).toEqual({
        'Upper floor floor': 8 * 5 - 3,
        'Top floor': 12 * 8 - 2, // all but the hatch
        'Ground floor ceiling': 12 * 8,
        'Upper floor ceiling': 12 * 8, // the hatch too: a token on its ladder sees its own floor
      });
    });

    it('terrain around a house is no ceiling: in the garden the house keeps its upper floor', () => {
      const m = run(house(), 'terrain.setSlot', { id: 't', layerId: 'id-3', slot: 1, ...grass });
      expect(areas(m)).toEqual({ 'Upper floor floor': 8 * 5 - 3, 'Ground floor ceiling': 8 * 5 });
    });

    it('a hall built over in part is seen whole, and so is what sticks out above it', () => {
      let m = run(house(), 'floor.add', { id: 'top', layerId: 'top-main', name: 'Top' });
      m = run(m, 'room.add', { id: 'bay', layerId: 'top-main', shape: rect(7, 1, 4, 2) });
      // The loft (8 × 5) and what the bay has beyond it (2 × 2).
      expect(areas(m)['Upper floor ceiling']).toBeCloseTo(8 * 5 + 2 * 2, 6);
    });
  });

  describe('storeys drawn with paths, objects, free walls or water only (Q-180)', () => {
    interface Ring {
      points: number[];
      hole: boolean;
    }
    const CRATE = { pack: 'mini', path: 'textures/objects/crate.png' };
    const imageSize = () => ({ width: 512, height: 256 }); // 2 × 1 cells
    const empty = () => {
      const m = createMap(
        { ...NEW_MAP_DEFAULTS, widthCells: 16, heightCells: 12 },
        sequentialIdGenerator(),
      );
      return run(m, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper' });
    };
    /** The floor surface and the ceiling below it, in cells. */
    const regions = (m: MapState, size: typeof imageSize | null = imageSize) => {
      const scene = toFoundryScene(m, { pixelsPerGrid: 100, ...(size && { imageSize: size }) }).file
        .scene as { regions: { name: string; shapes: Ring[] }[] };
      const area = (name: string) =>
        scene.regions
          .filter((r) => r.name === name)
          .flatMap((r) => r.shapes)
          .map((s) => ({
            hole: s.hole,
            points: Array.from({ length: s.points.length / 2 }, (_, i) => ({
              x: (s.points[2 * i] ?? 0) / 100,
              y: (s.points[2 * i + 1] ?? 0) / 100,
            })),
          }));
      const covers = (name: string, x: number, y: number) =>
        area(name).filter((r) => pointInRing(r.points, { x, y })).length % 2 === 1;
      return {
        names: scene.regions.map((r) => r.name),
        floor: (x: number, y: number) => covers('Upper floor', x, y),
        ceiling: (x: number, y: number) => covers('Ground floor ceiling', x, y),
        ceilings: area('Ground floor ceiling'),
      };
    };
    const line = (y: number, id: string, more: object = {}) => ({
      id,
      layerId: 'up-main',
      points: [
        { x: 1, y },
        { x: 10, y },
      ],
      ...more,
    });

    it('a walkway is a floor to stand on and fades, in its width', () => {
      const r = regions(run(empty(), 'path.draw', line(3, 'walk', { width: 1.5 })));
      expect(r.names).toEqual(['Upper floor', 'Ground floor ceiling']);
      for (const at of [r.floor, r.ceiling]) {
        expect([at(5, 3), at(5, 2.3), at(5, 3.7)]).toEqual([true, true, true]);
        expect([at(5, 2.2), at(5, 3.8), at(0.9, 3), at(10.1, 3)]).toEqual([
          false,
          false,
          false,
          false,
        ]);
      }
    });

    it('a path without a width of its own takes the height of its image', () => {
      const texture = { pack: 'mini', path: 'textures/paths/planks.png' };
      const m = run(empty(), 'path.draw', line(3, 'walk', { texture }));
      expect([regions(m).floor(5, 3.45), regions(m).floor(5, 3.55)]).toEqual([true, false]);
    });

    it('an opening cuts the floor of a walkway, not the ceiling', () => {
      let m = run(empty(), 'path.draw', line(3, 'walk', { width: 1.5 }));
      m = run(m, 'opening.add', { id: 'hatch', layerId: 'up-main', shape: rect(4, 2, 1, 2) });
      const r = regions(m);
      expect([r.floor(4.5, 3), r.ceiling(4.5, 3), r.floor(6, 3)]).toEqual([false, true, true]);
    });

    it('narrow gaps are closed in the ceiling, not in the floor; wide ones stay open', () => {
      let m = run(empty(), 'path.draw', line(2, 'a', { width: 1 }));
      m = run(m, 'path.draw', line(3.4, 'b', { width: 1 })); // 0.4 cells apart
      m = run(m, 'path.draw', line(5, 'c', { width: 1 })); // 0.6 cells apart
      const r = regions(m);
      expect([r.ceiling(5, 2.7), r.floor(5, 2.7)]).toEqual([true, false]);
      expect([r.ceiling(5, 4.2), r.floor(5, 4.2)]).toEqual([false, false]);
    });

    it('objects fade with their turned image and drop shadow, but are no floor', () => {
      let m = run(empty(), 'asset.place', {
        id: 'crate',
        layerId: 'up-main',
        ...CRATE,
        x: 5 * 256,
        y: 5 * 256,
        rotation: 90, // 1 cell wide, 2 high
      });
      const r = regions(m);
      expect(r.names).toEqual(['Ground floor ceiling']);
      expect([r.ceiling(5, 5.9), r.ceiling(5.1, 6.1), r.ceiling(5.9, 5)]).toEqual([
        true,
        true, // its shadow: 0.08 + 2 × 0.05 cells
        false,
      ]);
      // Without a shadow only the image itself.
      m = run(m, 'asset.update', { assets: [{ id: 'crate', shadow: 'none' }] });
      expect([regions(m).ceiling(5, 5.95), regions(m).ceiling(5.1, 6.1)]).toEqual([true, false]);
    });

    it('free walls and water fade, but are no floor; a hidden layer does not count', () => {
      let m = run(empty(), 'wall.draw', line(3, 'rail'));
      m = run(m, 'water.add', { id: 'pool', layerId: 'up-main', shape: rect(3, 7, 3, 2) });
      const r = regions(m);
      expect(r.names).toEqual(['Ground floor ceiling']);
      expect([r.ceiling(5, 3), r.ceiling(5, 3.3), r.ceiling(5, 3.4)]).toEqual([true, true, false]);
      // The round ends and their shadow too, or they stay behind when the rest fades.
      expect([r.ceiling(0.7, 3), r.ceiling(10.3, 3), r.ceiling(10.4, 3)]).toEqual([
        true,
        true,
        false,
      ]);
      expect([r.ceiling(4, 8), r.ceiling(2.9, 8)]).toEqual([true, false]);
      const hidden = run(m, 'layer.setVisible', { id: 'up-main', visible: false });
      expect(regions(hidden).names).toEqual([]);
    });

    it('an object whose image is not known is left out', () => {
      const m = run(empty(), 'asset.place', {
        id: 'crate',
        layerId: 'up-main',
        ...CRATE,
        x: 1280,
        y: 1280,
      });
      expect(regions(m, null).names).toEqual([]);
    });

    it('nothing reaches over the edge of the map, with terrain and without', () => {
      const over = {
        points: [
          { x: -3, y: 0 },
          { x: 20, y: 0 },
        ],
        width: 2,
      };
      let m = run(empty(), 'path.draw', line(0, 'edge', over));
      const inside = (map: MapState) =>
        (
          toFoundryScene(map, { pixelsPerGrid: 100, imageSize }).file.scene as {
            regions: { shapes: Ring[] }[];
          }
        ).regions.map((r) => {
          const all = r.shapes.flatMap((s) => s.points);
          return [Math.min(...all), Math.max(...all)];
        });
      expect(inside(m)).toEqual([
        [0, 1600],
        [0, 1600],
      ]);
      const grass = { slot: 1, texture: { builtin: 'terrain-grass' } };
      m = run(m, 'terrain.setSlot', { id: 't', layerId: 'up-main', ...grass });
      expect(inside(m)).toEqual([
        [0, 1600],
        [0, 1600],
      ]);
    });

    it('rooms alone keep their exact outline', () => {
      const r = regions(
        run(empty(), 'room.add', { id: 'r', layerId: 'up-main', shape: rect(2, 2, 4, 3) }),
      );
      expect(r.ceilings.map((c) => c.points.length)).toEqual([4]);
    });
  });

  it('switches global illumination on, at any darkness (Q-173)', () => {
    expect(toFoundryScene(house()).file.scene).toMatchObject({
      environment: { globalLight: { enabled: true, darkness: { min: 0, max: 1 } } },
    });
  });

  it('the same map gives the same file; a connection to a removed floor is left out with a warning', () => {
    expect(JSON.stringify(toFoundryScene(house()))).toBe(JSON.stringify(toFoundryScene(house())));
    const dangling = run(house(), 'floor.remove', { id: 'up' });
    const r = toFoundryScene(dangling);
    expect((r.file.scene as { regions: unknown[] }).regions).toEqual([]);
    expect(r.warnings).toEqual([
      'The stairs "stairs" leads to a floor that no longer exists; left out.',
    ]);
    expect(foundryId('a')).not.toBe(foundryId('b'));
  });
});

describe('toFoundryScene: edge cases', () => {
  it('full light, free walls, hidden layers, stairs placed on the upper floor, a floor without area', () => {
    let m = house();
    m = run(m, 'map.setLighting', { foundry: 'full' });
    m = run(m, 'wall.draw', {
      id: 'fence',
      layerId: 'id-3',
      points: [
        { x: 0, y: 7 },
        { x: 4, y: 7 },
      ],
    });
    m = run(m, 'layer.add', { floorId: 'id-2', id: 'hidden', name: 'Hidden' });
    m = run(m, 'room.add', { id: 'ghost', layerId: 'hidden', shape: rect(10, 6, 1, 1) });
    m = run(m, 'layer.setVisible', { id: 'hidden', visible: false });
    m = run(m, 'connection.add', {
      id: 'ladder',
      layerId: 'up-main',
      type: 'ladder',
      x: 2,
      y: 2,
      width: 1,
      height: 1,
      toFloor: 'id-2',
    });
    m = run(m, 'floor.add', { id: 'roof', layerId: 'roof-main', name: 'Roof' });
    const scene = toFoundryScene(m, { pixelsPerGrid: 100, gridUnits: 'm', gridDistance: 1.5 }).file
      .scene as {
      grid: { units: string };
      lights: { config: { alpha: number } }[];
      walls: { c: number[]; levels: string[] }[];
      regions: { name: string; elevation: unknown; levels: string[] }[];
      levels: { _id: string; elevation: unknown }[];
    };
    expect(scene.grid.units).toBe('m');
    expect(scene.lights[0]?.config.alpha).toBe(0.5); // ten times the weak vision light
    expect(scene.walls.some((w) => w.c.join() === '0,700,400,700')).toBe(true); // the free wall
    expect(scene.walls.some((w) => w.c.includes(1100))).toBe(false); // the hidden room is left out
    const ladder = scene.regions.find((r) => r.name.startsWith('Ladder'));
    // Placed on the upper floor, leading down: still from the lower floor to the upper one.
    expect(ladder).toMatchObject({
      name: 'Ladder (Upper floor – Ground floor)',
      elevation: { bottom: 0, top: 7.5, topInclusive: false },
      levels: [scene.levels[0]?._id, scene.levels[1]?._id],
    });
    expect(scene.levels[2]?.elevation).toEqual({ bottom: 12, top: 18 });
    // The roof floor has nothing on it: no surface for it.
    expect(scene.regions.filter((r) => r.name.endsWith('floor')).map((r) => r.name)).toEqual([
      'Upper floor floor',
    ]);
  });

  it('a map without rooms starts on its lowest floor; a floor without openings keeps its whole area', () => {
    let m = createMap(
      { ...NEW_MAP_DEFAULTS, widthCells: 6, heightCells: 4 },
      sequentialIdGenerator(),
    );
    m = run(m, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper' });
    m = run(m, 'pattern.add', { id: 'boards', layerId: 'up-main', shape: rect(0, 0, 2, 2) });
    const scene = toFoundryScene(m).file.scene as {
      initialLevel: string;
      levels: { _id: string }[];
      regions: { shapes: { points: number[] }[] }[];
    };
    expect(scene.initialLevel).toBe(scene.levels[0]?._id);
    expect(scene.regions[0]?.shapes).toEqual([
      { type: 'polygon', points: expect.arrayContaining([0, 512]) as unknown, hole: false },
    ]);
  });

  it('roofs: the floor gets a foreground image of its roofs and a ceiling per roof (ADR-0024)', () => {
    let m = house();
    m = run(m, 'roof.add', { id: 'roof', layerId: 'up-main', shape: rect(1, 1, 8, 5) });
    const { file, images } = toFoundryScene(m, { pixelsPerGrid: 100 });
    const scene = file.scene as {
      levels: { _id: string; foreground: { src: string | null } }[];
      regions: {
        _id: string;
        name: string;
        elevation: unknown;
        levels: string[];
        shapes: { points: number[] }[];
        behaviors: { system: Record<string, unknown> }[];
      }[];
    };
    expect(scene.levels.map((l) => l.foreground.src)).toEqual([null, 'levels/1-roofs.webp']);
    expect(images).toEqual([
      { floorId: 'id-2', path: 'levels/0.webp', transparent: false, layer: 'background' },
      { floorId: 'up', path: 'levels/1.webp', transparent: true, layer: 'background' },
      { floorId: 'up', path: 'levels/1-roofs.webp', transparent: true, layer: 'foreground' },
    ]);
    const ceiling = scene.regions.find((r) => r._id === foundryId('ceiling:roof'));
    expect(ceiling).toMatchObject({
      name: 'Upper floor roof',
      // Below the roof's image at 40: Foundry does not fade a foreground at its own height (Q-181).
      elevation: { bottom: 20, top: 39.9, topInclusive: false },
      levels: scene.levels.map((l) => l._id),
    });
    // The roof's outline as drawn (the building), not its eaves; in scene pixels.
    expect([...(ceiling?.shapes[0]?.points ?? [])].sort((a, b) => a - b)).toEqual(
      [100, 100, 100, 600, 900, 100, 900, 600].sort((a, b) => a - b),
    );
    expect(ceiling?.behaviors[0]?.system).toEqual({
      placement: 'top',
      light: false,
      move: false,
      sight: false,
      sound: false,
      occlusion: true,
      exposure: false,
      culling: false,
    });
  });

  it('a floor with nothing but a roof fades over the house below (Q-181)', () => {
    const roofed = (shape: object, unit = 5) => {
      let m = run(house(), 'room.subtract', { layerId: 'up-main', shape: rect(0, 0, 12, 8) });
      m = run(m, 'opening.subtract', { layerId: 'up-main', shape: rect(0, 0, 12, 8) });
      m = run(m, 'roof.add', { id: 'roof', layerId: 'up-main', overhang: 0.5, shape });
      const scene = toFoundryScene(m, { pixelsPerGrid: 100, gridDistance: unit }).file.scene as {
        levels: { elevation: { top: number } }[];
        regions: { name: string; elevation: { top: number }; shapes: { points: number[] }[] }[];
      };
      return scene;
    };
    const below = (shape: object) => {
      const { regions } = roofed(shape);
      expect(regions.filter((r) => r.name.endsWith(' floor'))).toEqual([]); // a roof is no floor
      const ring = regions.find((r) => r.name === 'Ground floor ceiling')?.shapes[0]?.points ?? [];
      return [Math.min(...ring), Math.max(...ring)];
    };
    expect(below(rect(1, 1, 8, 5))).toEqual([100, 900]); // as the hall, without the eaves
    expect(below(rect(1, 1, 10, 5))).toEqual([100, 1100]); // a porch beside it
    // Below the image in other units too.
    const metres = roofed(rect(1, 1, 8, 5), 1.5);
    const top = metres.regions.find((r) => r.name === 'Upper floor roof')?.elevation.top ?? 99;
    expect(top).toBeLessThan(metres.levels[1]?.elevation.top ?? 0);
    expect(top).toBeGreaterThan((metres.levels[1]?.elevation.top ?? 0) - 0.1);
  });

  describe('texts on the floors above (ADR-0029, Q-189)', () => {
    const sign = (more: object, gmTexts = false) => {
      let m = run(house(), 'floor.add', { id: 'top', layerId: 'top-main', name: 'Top' });
      m = run(m, 'text.add', { id: 't', layerId: 'up-main', text: 'Inn', x: 10.5, y: 3, ...more });
      const scene = toFoundryScene(m, { pixelsPerGrid: 100, gmTexts }).file.scene as {
        regions: { name: string; shapes: { points: number[] }[] }[];
      };
      return scene.regions
        .filter((r) => r.name.startsWith('Ground floor ceiling'))
        .map((r) => {
          const xs = r.shapes.flatMap((s) => s.points.filter((_, i) => i % 2 === 0));
          return [Math.min(...xs) / 100, Math.max(...xs) / 100];
        });
    };

    it('fade too, but do not open the house for a token beside it', () => {
      // The house (1 to 9) keeps its region; the text reaches from inside it to beyond its wall.
      const [own, beside, more] = sign({ x: 9, size: 1 });
      expect(own).toEqual([1, 9]);
      expect(beside?.[0]).toBe(9);
      expect(beside?.[1]).toBeGreaterThan(9.4);
      expect(more).toBeUndefined();
      // Inside the house it needs no region of its own.
      expect(sign({ x: 5 })).toEqual([[1, 9]]);
    });

    it('leave the eaves of a roof whole for a token under them', () => {
      let m = run(house(), 'roof.add', {
        id: 'roof',
        layerId: 'up-main',
        shape: rect(1, 1, 8, 5),
        overhang: 0.5,
      });
      m = run(m, 'text.add', { id: 't', layerId: 'up-main', text: 'Inn', x: 9, y: 3, size: 2 });
      const scene = toFoundryScene(m, { pixelsPerGrid: 100 }).file.scene as {
        regions: { name: string; shapes: { points: number[] }[] }[];
      };
      const beside = scene.regions.find((r) => r.name === 'Ground floor ceiling 2');
      const xs = beside?.shapes.flatMap((s) => s.points.filter((_, i) => i % 2 === 0)) ?? [];
      expect(Math.min(...xs)).toBe(950);
    });

    it('for the game master only when the images show them', () => {
      expect(sign({ audience: 'gm' })).toHaveLength(1);
      expect(sign({ audience: 'gm' }, true)).toHaveLength(2);
    });

    it('a long sign over two houses does not make them one', () => {
      let m = run(house(), 'floor.remove', { id: 'up' });
      m = run(m, 'room.subtract', { layerId: 'id-3', shape: rect(4, 0, 2, 8) });
      m = run(m, 'floor.add', { id: 'up2', layerId: 'up2-main', name: 'Upper' });
      m = run(m, 'room.add', { id: 'a', layerId: 'up2-main', shape: rect(1, 1, 3, 5) });
      m = run(m, 'room.add', { id: 'b', layerId: 'up2-main', shape: rect(6, 1, 3, 5) });
      const ceilings = (state: MapState) =>
        (toFoundryScene(state).file.scene as { regions: { name: string }[] }).regions.filter((r) =>
          r.name.startsWith('Ground floor ceiling'),
        ).length;
      expect(ceilings(m)).toBe(2);
      const label = { id: 's', layerId: 'up2-main', text: 'Marktplatz', x: 5, y: 3, size: 1.5 };
      expect(ceilings(run(m, 'text.add', label))).toBe(3); // and the part between them
    });
  });

  describe('several houses on one floor (Q-182)', () => {
    const village = () => {
      let m = createMap(
        { ...NEW_MAP_DEFAULTS, widthCells: 30, heightCells: 12 },
        sequentialIdGenerator(),
      );
      m = run(m, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper' });
      m = run(m, 'room.add', { id: 'a', layerId: 'id-3', shape: rect(1, 1, 6, 6) });
      m = run(m, 'room.add', { id: 'a2', layerId: 'up-main', shape: rect(1, 1, 6, 6) });
      m = run(m, 'room.add', { id: 'b', layerId: 'id-3', shape: rect(10, 1, 6, 6) });
      m = run(m, 'room.add', { id: 'b2', layerId: 'up-main', shape: rect(10, 1, 6, 6) });
      return run(m, 'room.add', { id: 'shed', layerId: 'id-3', shape: rect(19, 1, 3, 3) });
    };
    /** Name and reach (smallest and largest x, in cells) of the floors and ceilings. */
    const spans = (m: MapState) => {
      const scene = toFoundryScene(m, { pixelsPerGrid: 100 }).file.scene as {
        regions: { _id: string; name: string; shapes: { points: number[] }[] }[];
      };
      expect(new Set(scene.regions.map((r) => r._id)).size).toBe(scene.regions.length);
      return scene.regions.map((r) => {
        const xs = r.shapes
          .flatMap((s) => s.points.filter((_, i) => i % 2 === 0))
          .map((x) => x / 100);
        return [r.name, Math.min(...xs), Math.max(...xs)] as const;
      });
    };
    const reach = (m: MapState, kind: string) =>
      spans(m)
        .filter(([name]) => name.includes(kind))
        .map(([, from, to]) => [from, to])
        .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));

    it('each house has a floor and a ceiling of its own', () => {
      const m = village();
      expect(reach(m, 'Upper floor')).toEqual([
        [1, 7],
        [10, 16],
      ]);
      expect(reach(m, 'Ground floor ceiling')).toEqual([
        [1, 7],
        [10, 16],
        [19, 22],
      ]);
      expect(spans(m).map(([name]) => name)).toContain('Ground floor ceiling 3');
    });

    it('houses joined by a room or a walkway above are one', () => {
      const bridge = { id: 'bridge', layerId: 'up-main', width: 1 };
      const points = [
        { x: 6, y: 3 },
        { x: 11, y: 3 },
      ];
      const m = run(village(), 'path.draw', { ...bridge, points });
      expect(reach(m, 'Upper floor')).toEqual([[1, 16]]);
      expect(reach(m, 'Ground floor ceiling')).toEqual([
        [1, 16],
        [19, 22],
      ]);
    });

    it('an opening that cuts a floor in two leaves it one house', () => {
      const cut = { id: 'cut', layerId: 'up-main', shape: rect(3, 0, 1, 8) };
      const m = run(village(), 'opening.add', cut);
      expect(reach(m, 'Upper floor')).toEqual([
        [1, 7],
        [10, 16],
      ]);
    });

    it('walkways and other loose things without a house share one region', () => {
      let m = village();
      for (const [i, y] of [9, 10.5].entries())
        m = run(m, 'path.draw', {
          id: `walk-${String(i)}`,
          layerId: 'up-main',
          points: [
            { x: 2 + 6 * i, y },
            { x: 6 + 6 * i, y },
          ],
          width: 0.5,
        });
      expect(reach(m, 'Upper floor')).toEqual([
        [1, 7],
        [2, 12],
        [10, 16],
      ]);
      expect(reach(m, 'Ground floor ceiling')).toHaveLength(4);
    });

    it('terrain on the upper floor makes all one, as it covers the whole map', () => {
      const grass = { slot: 1, texture: { builtin: 'terrain-grass' } };
      const m = run(village(), 'terrain.setSlot', { id: 't', layerId: 'up-main', ...grass });
      expect(spans(m)).toEqual([
        ['Upper floor', 0, 30],
        ['Ground floor ceiling', 0, 30],
      ]);
    });
  });
});
