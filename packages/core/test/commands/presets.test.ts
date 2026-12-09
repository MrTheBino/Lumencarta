import { describe, expect, it } from 'vitest';
import { STYLE_PRESETS } from '../../src/styles/presets';
import { findBuiltin } from '../../src/elements/builtin-styles';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const elements = (m: MapState) => m.floors[0]?.layers[0]?.elements ?? [];

function scene(): MapState {
  let m = run(freshMap(), 'room.add', {
    id: 'room',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
  }).state;
  m = run(m, 'door.place', { id: 'door', layerId: 'id-3', near: { x: 5, y: 2 } }).state;
  m = run(m, 'window.place', { id: 'win', layerId: 'id-3', near: { x: 5, y: 6 } }).state;
  m = run(m, 'wall.draw', {
    id: 'wall',
    layerId: 'id-3',
    points: [
      { x: 10, y: 2 },
      { x: 10, y: 8 },
    ],
  }).state;
  return run(m, 'light.add', { id: 'lamp', layerId: 'id-3', x: 1280, y: 1024 }).state;
}

describe('style.apply', () => {
  it('restyles rooms, walls, doors, windows and lights of a layer and the ambient light; undo restores exactly', () => {
    const before = scene();
    const r = executeAndUndo(before, 'style.apply', { style: 'tavern', layerId: 'id-3' });
    const byId = new Map(elements(r.after).map((e) => [e.id, e]));
    expect(byId.get('room')).toMatchObject({
      wall: { builtin: 'wall-wood' },
      floor: { builtin: 'floor-wood' },
    });
    expect(byId.get('wall')).toMatchObject({ wall: { builtin: 'wall-wood' } });
    expect(byId.get('door')).toMatchObject({ texture: { builtin: 'door-wood' } });
    expect(byId.get('win')).toMatchObject({ texture: { builtin: 'window-glass' } });
    expect(byId.get('lamp')).toMatchObject({ color: 'ffb060' });
    expect(r.after.lighting.ambient).toBe('7a7068');
    expect(r.undone).toEqual(before);
  });

  it('keeps the ambient light with lighting false; reports no change the second time', () => {
    const once = run(scene(), 'style.apply', {
      style: 'cave',
      layerId: 'id-3',
      lighting: false,
    }).state;
    expect(once.lighting.ambient).toBe('ffffff');
    expect(elements(once).find((e) => e.id === 'room')).toMatchObject({
      floor: { builtin: 'floor-cave' },
    });
    expect(
      runFailing(once, 'style.apply', { style: 'cave', layerId: 'id-3', lighting: false }).code,
    ).toBe('no_change');
    expect(runFailing(scene(), 'style.apply', { style: 'crypt', layerId: 'x' }).code).toBe(
      'not_found',
    );
    expect(runFailing(scene(), 'style.apply', { style: 'swamp', layerId: 'id-3' }).code).toBe(
      'invalid_params',
    );
  });

  it('every preset uses built-in textures that exist, a valid colour and search terms', () => {
    for (const p of STYLE_PRESETS) {
      for (const ref of [p.wall, p.floor, p.door, p.window])
        if (ref && 'builtin' in ref) expect(findBuiltin(ref.builtin), p.id).toBeDefined();
      expect(p.ambient).toMatch(/^[0-9a-f]{6}$/);
      expect(p.light.color).toMatch(/^[0-9a-f]{6}$/);
      expect(p.objects.length).toBeGreaterThan(3);
    }
  });
});
