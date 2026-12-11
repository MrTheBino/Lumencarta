import { describe, expect, it } from 'vitest';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const element = (m: MapState, id: string) =>
  m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements)).find((e) => e.id === id);

describe('posts at wall corners (UI-12)', () => {
  const base = () => {
    let m = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 1, y: 1, width: 4, height: 3 },
    }).state;
    m = run(m, 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 7, y: 1 },
        { x: 9, y: 1 },
        { x: 9, y: 4 },
      ],
    }).state;
    return m;
  };
  const wood = { texture: { builtin: 'post-wood' }, size: 0.4 };

  it('set_room_style sets and removes posts in one undo step each', () => {
    const before = base();
    expect(element(before, 'r')).not.toHaveProperty('posts');
    const set = executeAndUndo(before, 'room.setStyle', { id: 'r', posts: wood });
    expect(element(set.after, 'r')).toMatchObject({ posts: wood });
    expect(set.undone).toEqual(before);
    const removed = executeAndUndo(set.after, 'room.setStyle', { id: 'r', posts: null });
    expect(element(removed.after, 'r')).not.toHaveProperty('posts');
    expect(removed.undone).toEqual(set.after);
    // Other changes keep them.
    const floor = run(set.after, 'room.setStyle', { id: 'r', floor: null }).state;
    expect(element(floor, 'r')).toMatchObject({ posts: wood });
  });

  it('set_wall_style sets posts on a free wall; bad sizes and textures are refused', () => {
    const before = base();
    const stone = { texture: { builtin: 'post-stone' }, size: 0.5 };
    const r = executeAndUndo(before, 'wall.setStyle', { id: 'w', posts: stone });
    expect(element(r.after, 'w')).toMatchObject({ posts: stone });
    expect(r.undone).toEqual(before);
    expect(
      runFailing(before, 'wall.setStyle', { id: 'w', posts: { ...stone, size: 3 } }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(before, 'room.setStyle', {
        id: 'r',
        posts: { texture: { builtin: 'nope' }, size: 0.4 },
      }).code,
    ).toBe('invalid_params');
    expect(runFailing(before, 'room.setStyle', { id: 'r', posts: null }).code).toBe('no_change');
  });
});
