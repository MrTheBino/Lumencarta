import type { Page } from '@playwright/test';
import { dispatch, settled } from './scenes';

/** A room with inner walls: tees on the room wall and on a free wall, a corner and a crossing. */
export async function junctionScene(page: Page): Promise<void> {
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 1, y: 1, width: 14, height: 9 },
    floor: { builtin: 'floor-wood' },
  });
  const wall = (id: string, points: [number, number][]) =>
    dispatch(page, 'wall.draw', { id, points: points.map(([x, y]) => ({ x, y })) });
  await wall('across', [
    [1, 5],
    [8, 5],
  ]); // tee on the room wall at its start, free end
  await wall('down', [
    [4, 5],
    [4, 10],
  ]); // tee on "across" and on the room wall
  await wall('up', [
    [6, 1],
    [6, 3],
  ]); // tee on the room wall, free end
  await wall('l1', [
    [10, 3],
    [13, 3],
  ]);
  await wall('l2', [
    [13, 3],
    [13, 5],
  ]); // corner with l1
  await wall('x1', [
    [9, 7.5],
    [13, 7.5],
  ]);
  await wall('x2', [
    [11, 6],
    [11, 9],
  ]); // crosses x1
  await settled(page);
}
