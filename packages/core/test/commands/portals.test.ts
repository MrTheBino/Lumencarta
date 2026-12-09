import { pointAtDistance, polylineLength } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import {
  cutHostLine,
  hostLine,
  isPortalElement,
  portalCentre,
  type PortalElement,
} from '../../src/elements/portal';
import type { Element, MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const layer = (m: MapState) => m.floors[0]?.layers[0]?.elements ?? [];
const byId = (m: MapState, id: string) => layer(m).find((e) => e.id === id);
const portals = (m: MapState) => layer(m).filter(isPortalElement);
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const withRoom = () =>
  run(freshMap(), 'room.add', { id: 'r', layerId: 'id-3', shape: rect(2, 2, 4, 3) }).state;
const centreOf = (m: MapState, portal: PortalElement) => {
  const line = hostLine(byId(m, portal.host.element), portal.host.ring);
  if (!line) throw new Error('portal without host line');
  return portalCentre(line, portal.at);
};

describe('door.place', () => {
  it('execute: snaps to the nearest wall with the built-in width', () => {
    const { after } = executeAndUndo(withRoom(), 'door.place', {
      id: 'd',
      layerId: 'id-3',
      near: { x: 4, y: 2.2 },
    });
    const door = portals(after)[0];
    expect(door).toMatchObject({
      id: 'd',
      host: { element: 'r', ring: 0 },
      width: 256,
      portal: 'door',
      state: 'closed',
      bakeState: 'closed',
      flip: false,
      texture: { builtin: 'door-wood' },
    });
    if (door) expect(centreOf(after, door)).toEqual({ x: 1024, y: 512 });
  });

  it('undo: restores the previous map exactly', () => {
    const before = withRoom();
    expect(
      executeAndUndo(before, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 2 } })
        .undone,
    ).toEqual(before);
  });

  it('places secret doors, pack textures with a width, and keeps portals within open walls', () => {
    let m = run(freshMap(), 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
      ],
    }).state;
    m = run(m, 'door.place', {
      id: 'd',
      layerId: 'id-3',
      near: { x: 0, y: 0 },
      portal: 'secret-door',
      texture: { pack: 'p', path: 'textures/portals/x.png' },
      width: 1,
    }).state;
    expect(portals(m)[0]).toMatchObject({ portal: 'secret-door', width: 256, at: 128 }); // clamped to fit
  });

  it('rejects points far from any wall, unknown layers and used IDs', () => {
    expect(
      runFailing(withRoom(), 'door.place', { id: 'd', layerId: 'id-3', near: { x: 15, y: 15 } })
        .message,
    ).toMatch(/No wall within 0.75 cells/);
    expect(
      runFailing(withRoom(), 'door.place', { id: 'd', layerId: 'nope', near: { x: 4, y: 2 } }).code,
    ).toBe('not_found');
    expect(
      runFailing(withRoom(), 'door.place', { id: 'r', layerId: 'id-3', near: { x: 4, y: 2 } }).code,
    ).toBe('conflict');
  });
});

describe('window.place', () => {
  it('execute and undo', () => {
    const before = withRoom();
    const { after, undone } = executeAndUndo(before, 'window.place', {
      id: 'w1',
      layerId: 'id-3',
      near: { x: 2, y: 3.5 },
    });
    expect(portals(after)[0]).toMatchObject({
      portal: 'window',
      texture: { builtin: 'window-glass' },
      width: 256,
    });
    expect(undone).toEqual(before);
  });
});

describe('portal.setState', () => {
  const withDoor = () =>
    run(withRoom(), 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 2 } }).state;

  it('execute: changes only what is given', () => {
    const { after } = executeAndUndo(withDoor(), 'portal.setState', {
      id: 'd',
      state: 'locked',
      flip: true,
    });
    expect(portals(after)[0]).toMatchObject({
      state: 'locked',
      flip: true,
      portal: 'door',
      bakeState: 'closed',
    });
  });

  it('undo: restores exactly', () => {
    const before = withDoor();
    expect(
      executeAndUndo(before, 'portal.setState', {
        id: 'd',
        portal: 'secret-door',
        bakeState: 'open',
      }).undone,
    ).toEqual(before);
  });

  it('rejects unknown IDs and elements that are not portals', () => {
    expect(runFailing(withDoor(), 'portal.setState', { id: 'nope', state: 'open' }).code).toBe(
      'not_found',
    );
    expect(runFailing(withDoor(), 'portal.setState', { id: 'r', state: 'open' }).message).toMatch(
      /is a room, not a door or window/,
    );
  });
});

describe('room.move and wall.move', () => {
  it('roadmap phase 4: moving a room moves its doors with it', () => {
    const before = run(withRoom(), 'door.place', {
      id: 'd',
      layerId: 'id-3',
      near: { x: 4, y: 2 },
    }).state;
    const { after, undone } = executeAndUndo(before, 'room.move', { id: 'r', dx: 3, dy: 1 });
    const [door] = portals(after);
    if (!door) throw new Error('door missing');
    expect(centreOf(after, door)).toEqual({ x: 1024 + 768, y: 512 + 256 });
    expect(door).toBe(portals(before)[0]); // the door element itself is untouched
    expect(undone).toEqual(before);
  });

  it('moves free walls with their doors, in pixels too', () => {
    let m = run(freshMap(), 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
    }).state;
    m = run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 2, y: 0 } }).state;
    const { after, undone } = executeAndUndo(m, 'wall.move', {
      id: 'w',
      dx: 10,
      dy: 5,
      unit: 'px',
    });
    const door = portals(after)[0];
    if (!door) throw new Error('door missing');
    expect(centreOf(after, door)).toEqual({ x: 522, y: 5 });
    expect(undone).toEqual(m);
  });

  it('rejects unknown IDs and the wrong kind', () => {
    expect(runFailing(withRoom(), 'room.move', { id: 'nope', dx: 1, dy: 0 }).code).toBe(
      'not_found',
    );
    const m = run(withRoom(), 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    }).state;
    expect(runFailing(m, 'room.move', { id: 'w', dx: 1, dy: 0 }).message).toMatch(
      /is a wall, not a room/,
    );
    expect(runFailing(m, 'wall.move', { id: 'r', dx: 1, dy: 0 }).message).toMatch(
      /is a room, not a wall/,
    );
  });
});

describe('doors on curved walls (beyond DungeonDraft)', () => {
  it('roadmap phase 4: a door in a round wall sits on the ring and rotates with it', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'c',
      layerId: 'id-3',
      shape: { type: 'ellipse', cx: 5, cy: 5, rx: 2, ry: 2 },
    }).state;
    m = run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 7.1, y: 5.3 } }).state; // right side, slightly below
    const door = portals(m)[0];
    if (!door) throw new Error('door missing');
    const ring = hostLine(byId(m, 'c'), 0);
    if (!ring) throw new Error('no ring');
    const centre = portalCentre(ring, door.at);
    expect(Math.hypot(centre.x - 1280, centre.y - 1280)).toBeGreaterThan(510); // on the circle (r = 512)
    const tangent = pointAtDistance(ring.points, true, door.at).tangent;
    expect(Math.abs(tangent.x)).toBeLessThan(0.4); // right side of a circle: wall runs mostly vertically
    expect(door.at).toBeLessThan(polylineLength(ring.points, true));
  });
});

describe('portals when rooms change', () => {
  const doorOn = (m: MapState) =>
    run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 2 } }).state;

  it('a merge moves doors of merged rooms onto the new outline, in the same undo step', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'a',
      layerId: 'id-3',
      shape: rect(6, 6, 2, 2),
    }).state;
    m = run(m, 'room.add', { id: 'r', layerId: 'id-3', shape: rect(2, 2, 4, 3) }).state;
    m = doorOn(m); // door on room r's top wall
    const before = m;
    const { after, undone } = executeAndUndo(before, 'room.add', {
      id: 'x',
      layerId: 'id-3',
      shape: rect(5, 4, 2, 3),
    }); // joins r and a
    const door = portals(after)[0];
    expect(door?.host.element).toBe('a'); // the merged room keeps the first touched room's ID
    if (door) expect(centreOf(after, door)).toEqual({ x: 1024, y: 512 });
    expect(undone).toEqual(before);
  });

  it('a cut that removes the wall under a door removes the door; undo brings both back', () => {
    const before = doorOn(withRoom());
    const { after, undone } = executeAndUndo(before, 'room.subtract', {
      layerId: 'id-3',
      shape: rect(3, 1, 2, 2),
    });
    expect(portals(after)).toEqual([]);
    expect(undone).toEqual(before);
  });

  it('a cut elsewhere keeps the door where it was', () => {
    const before = doorOn(withRoom());
    const { after } = executeAndUndo(before, 'room.subtract', {
      layerId: 'id-3',
      shape: rect(3, 3.5, 1, 1),
    });
    const door = portals(after)[0];
    if (!door) throw new Error('door missing');
    expect(centreOf(after, door)).toEqual({ x: 1024, y: 512 });
  });

  it('deleting a room deletes its doors; undo restores both exactly', () => {
    const before = doorOn(withRoom());
    const { after, undone } = executeAndUndo(before, 'element.remove', { id: 'r' });
    expect(layer(after)).toEqual([]);
    expect(undone).toEqual(before);
  });
});

describe('layer diffs', () => {
  it('setLayerElements produces exact inverses for arbitrary replacements', async () => {
    const { setLayerElements } = await import('../../src/commands/builtin/layer-diff');
    const note = (id: string): Element => ({ id, kind: 'note' });
    let m = freshMap();
    const a = note('a');
    const b = note('b');
    const c = note('c');
    m = setLayerElementsOk(setLayerElements(m, 'id-3', [a, b, c]));
    const before = m;
    const out = setLayerElements(m, 'id-3', [note('x'), b, note('y')]);
    if (!out.ok) throw new Error(out.error.message);
    expect(layer(out.state).map((e) => e.id)).toEqual(['x', 'b', 'y']);
    expect(run(out.state, out.inverse.type, out.inverse.params).state).toEqual(before);
    expect(setLayerElements(m, 'nope', []).ok).toBe(false);
  });
});

function setLayerElementsOk(
  outcome: { ok: true; state: MapState } | { ok: false; error: { message: string } },
): MapState {
  if (!outcome.ok) throw new Error(outcome.error.message);
  return outcome.state;
}

describe('cutHostLine', () => {
  it('cuts doors and windows out, keeps secret doors in the wall and returns their chords apart', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: rect(1, 1, 6, 4),
    }).state;
    m = run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 1 } }).state;
    m = run(m, 'door.place', {
      id: 's',
      layerId: 'id-3',
      near: { x: 1, y: 3 },
      portal: 'secret-door',
    }).state;
    const line = hostLine(byId(m, 'r'), 0);
    if (!line) throw new Error('room has a ring');
    const { pieces, chords, secrets } = cutHostLine(line, portals(m));
    expect(pieces).toHaveLength(1); // one cut opens the ring into one piece
    expect(chords.map((c) => c.portal.id)).toEqual(['d']);
    expect(secrets.map((c) => c.portal.id)).toEqual(['s']);
    const [secret] = secrets;
    expect(secret && Math.hypot(secret.b.x - secret.a.x, secret.b.y - secret.a.y)).toBeCloseTo(256);
    expect(secret?.a.x).toBe(256);
    const total = polylineLength(line.points, true);
    expect(polylineLength(pieces[0]?.points ?? [], false)).toBeCloseTo(total - 256);
  });
});
