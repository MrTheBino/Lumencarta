import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, run, runFailing } from '../helpers';

const el = (m: MapState, id: string) =>
  m.floors
    .flatMap((f) => f.layers)
    .flatMap((l) => l.elements)
    .find((e) => e.id === id);
const base = createExampleMap();

describe('room.setStyle', () => {
  it('changes textures, join and the wall shadow switch; undo restores exactly', () => {
    const r = executeAndUndo(base, 'room.setStyle', {
      id: 'id-8',
      wall: { builtin: 'wall-wood' },
      floor: null,
      join: 'mitre',
      wallShadow: 'none',
    });
    expect(el(r.after, 'id-8')).toMatchObject({
      wall: { builtin: 'wall-wood' },
      floor: null,
      join: 'mitre',
      wallShadow: 'none',
    });
    expect(r.undone).toEqual(base);
    const back = run(r.after, 'room.setStyle', { id: 'id-8', wallShadow: 'default' }).state;
    expect(el(back, 'id-8')).not.toHaveProperty('wallShadow');
  });

  it('rejects other kinds, unknown IDs and no-ops', () => {
    expect(runFailing(base, 'room.setStyle', { id: 'id-10', join: 'mitre' }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(base, 'room.setStyle', { id: 'nope', join: 'mitre' }).code).toBe('not_found');
    expect(runFailing(base, 'room.setStyle', { id: 'id-8', join: 'bevel' }).code).toBe('no_change');
    expect(runFailing(base, 'room.setStyle', { id: 'id-8', wallShadow: 'default' }).code).toBe(
      'no_change',
    );
  });
});

describe('wall.setStyle', () => {
  it('changes texture, join, closed and shadow; undo restores exactly', () => {
    const three = run(base, 'wall.draw', {
      id: 'w3',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 3 },
      ],
    }).state;
    const r = executeAndUndo(three, 'wall.setStyle', {
      id: 'w3',
      wall: { builtin: 'wall-wood' },
      closed: true,
      wallShadow: 'none',
    });
    expect(el(r.after, 'w3')).toMatchObject({
      closed: true,
      wall: { builtin: 'wall-wood' },
      wallShadow: 'none',
    });
    expect(r.undone).toEqual(three);
    expect(runFailing(base, 'wall.setStyle', { id: 'id-10', closed: true }).message).toMatch(
      /three points/,
    );
  });
});

describe('portal.setStyle', () => {
  it('changes kind, texture, flip and width (kept on the wall); undo restores exactly', () => {
    const r = executeAndUndo(base, 'portal.setStyle', {
      id: 'id-9',
      portal: 'secret-door',
      flip: true,
      width: 2,
    });
    expect(el(r.after, 'id-9')).toMatchObject({ portal: 'secret-door', flip: true, width: 512 });
    expect(r.undone).toEqual(base);
    expect(runFailing(base, 'portal.setStyle', { id: 'id-8', flip: true }).code).toBe(
      'invalid_params',
    );
  });

  it('keeps a widened door on an open wall', () => {
    let m = run(base, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 10, y: 2.6 } }).state;
    m = run(m, 'portal.setStyle', { id: 'd', width: 3 }).state;
    const door = el(m, 'd') as unknown as { at: number; width: number };
    expect(door.at - door.width / 2).toBeGreaterThanOrEqual(0); // the wall is 3 cells long
  });
});

describe('water.setStyle and asset.replace', () => {
  it('change water and swap an asset image; undo restores exactly', () => {
    const w = executeAndUndo(base, 'water.setStyle', {
      id: 'id-13',
      deep: '1f4f8f',
      blend: 2,
      shoreline: false,
    });
    expect(el(w.after, 'id-13')).toMatchObject({
      deep: '1f4f8f',
      blend: 2,
      shoreline: false,
      shallow: '8bceb0',
    });
    expect(w.undone).toEqual(base);
    const a = executeAndUndo(base, 'asset.replace', {
      id: 'id-7',
      pack: 'mini0001',
      path: 'textures/objects/table_2x1.png',
    });
    expect(el(a.after, 'id-7')).toMatchObject({
      path: 'textures/objects/table_2x1.png',
      x: 384,
      y: 384,
    });
    expect(a.undone).toEqual(base);
    expect(
      runFailing(base, 'asset.replace', { id: 'id-8', pack: 'p', path: 'textures/x.png' }).code,
    ).toBe('invalid_params');
  });
});
