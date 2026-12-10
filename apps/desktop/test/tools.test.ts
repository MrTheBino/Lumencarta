import { describe, expect, it } from 'vitest';
import { smoothAnchors, ToolState, type ToolContext } from '../src/editor/tools';

const ctx = (over: Partial<ToolContext> = {}): ToolContext => ({
  tool: 'room',
  shape: 'rectangle',
  layerId: 'L',
  wall: { builtin: 'wall-stone' },
  floor: { builtin: 'floor-flagstone' },
  closeDistance: 10,
  ...over,
});
const p = (x: number, y: number) => ({ x, y });

describe('ToolState', () => {
  it('rectangle: drag from any corner gives one room.add in pixels', () => {
    const t = new ToolState();
    t.down(ctx(), p(300, 200), false);
    t.move(ctx(), p(100, 50), false);
    expect(t.preview(ctx())).toMatchObject({ kind: 'box', shape: 'rectangle' });
    expect(t.up(ctx(), p(100, 50))).toEqual({
      type: 'room.add',
      params: {
        layerId: 'L',
        unit: 'px',
        shape: { type: 'rectangle', x: 100, y: 50, width: 200, height: 150 },
        wall: { builtin: 'wall-stone' },
        floor: { builtin: 'floor-flagstone' },
      },
    });
    expect(t.busy).toBe(false);
  });

  it('ellipse with shift becomes a circle; a click without dragging creates nothing', () => {
    const t = new ToolState();
    const c = ctx({ shape: 'ellipse' });
    t.down(c, p(0, 0), true);
    t.move(c, p(100, 40), true);
    expect(t.up(c, p(100, 40))).toMatchObject({
      params: { shape: { type: 'ellipse', cx: 50, cy: 50, rx: 50, ry: 50 } },
    });
    t.down(c, p(5, 5), false);
    expect(t.up(c, p(5, 5))).toBeNull();
  });

  it('subtract uses room.subtract', () => {
    const t = new ToolState();
    const c = ctx({ tool: 'subtract' });
    t.down(c, p(0, 0), false);
    expect(t.up(c, p(10, 10))).toMatchObject({
      type: 'room.subtract',
      params: { layerId: 'L', shape: { type: 'rectangle' } },
    });
  });

  it('polygon: clicks add points, clicking the first point closes; Enter also finishes', () => {
    const t = new ToolState();
    const c = ctx({ shape: 'polygon' });
    for (const q of [p(0, 0), p(100, 0), p(100, 100)]) expect(t.down(c, q, false)).toBeNull();
    t.move(c, p(50, 120), false);
    expect(t.preview(c)).toMatchObject({
      kind: 'points',
      points: [p(0, 0), p(100, 0), p(100, 100)],
      cursor: p(50, 120),
      closedLoop: true,
    });
    expect(t.down(c, p(4, 3), false)).toMatchObject({
      type: 'room.add',
      params: { shape: { type: 'polygon', points: [p(0, 0), p(100, 0), p(100, 100)] } },
    });
    t.down(c, p(0, 0), false);
    t.down(c, p(10, 0), false);
    t.down(c, p(10, 10), false);
    expect(t.finish(c)).toMatchObject({ type: 'room.add' });
  });

  it('ignores repeated clicks on the same point, Backspace removes the last point, Escape cancels', () => {
    const t = new ToolState();
    const c = ctx({ shape: 'polygon' });
    t.down(c, p(0, 0), false);
    t.down(c, p(0, 0), false);
    t.down(c, p(10, 0), false);
    t.undoPoint();
    expect(t.preview(c)).toMatchObject({ points: [p(0, 0)] });
    t.cancel();
    expect(t.busy).toBe(false);
    expect(t.finish(c)).toBeNull(); // nothing to finish
  });

  it('curve: a smooth closed curve through the clicked points', () => {
    const t = new ToolState();
    const c = ctx({ shape: 'curve' });
    for (const q of [p(0, 0), p(100, 0), p(100, 100), p(0, 100)]) t.down(c, q, false);
    expect(t.preview(c)).toMatchObject({ curve: true });
    const cmd = t.finish(c);
    expect(cmd).toMatchObject({ type: 'room.add', params: { shape: { type: 'curve' } } });
  });

  it('wall: open with Enter, closed by clicking the first point; needs a layer', () => {
    const t = new ToolState();
    const c = ctx({ tool: 'wall' });
    t.down(c, p(0, 0), false);
    t.down(c, p(100, 0), false);
    expect(t.preview(c)).toMatchObject({ closedLoop: false, curve: false });
    expect(t.finish(c)).toEqual({
      type: 'wall.draw',
      params: {
        layerId: 'L',
        unit: 'px',
        points: [p(0, 0), p(100, 0)],
        closed: false,
        wall: { builtin: 'wall-stone' },
      },
    });
    t.down(c, p(0, 0), false);
    t.down(c, p(100, 0), false);
    expect(t.down(c, p(2, 2), false)).toMatchObject({ params: { closed: true } });
    const none = ctx({ tool: 'wall', layerId: null });
    t.down(none, p(0, 0), false);
    t.down(none, p(5, 0), false);
    expect(t.finish(none)).toBeNull();
    t.down(ctx({ layerId: null }), p(0, 0), false);
    expect(t.up(ctx({ layerId: null }), p(50, 50))).toBeNull();
  });

  it('the navigate tool does nothing', () => {
    const t = new ToolState();
    const c = ctx({ tool: 'navigate' });
    expect(t.down(c, p(0, 0), false)).toBeNull();
    expect(t.preview(c)).toBeNull();
  });
});

describe('smoothAnchors', () => {
  it('handles are a sixth of the vector between the neighbours', () => {
    const a = smoothAnchors([p(0, 0), p(60, 0), p(60, 60), p(0, 60)]);
    expect(a[1]).toEqual({ point: p(60, 0), in: p(50, -10), out: p(70, 10) });
  });
});

describe('ToolState: path', () => {
  const path = ctx({ tool: 'path', pathTexture: { builtin: 'path-cobble' } });

  it('click points, Enter: one open path.draw with the chosen texture; preview shows the curve', () => {
    const t = new ToolState();
    t.down(path, p(0, 0), false);
    t.down(path, p(100, 0), false);
    t.move(path, p(100, 100), false);
    expect(t.preview(path)).toMatchObject({ kind: 'points', path: true, closedLoop: false });
    t.down(path, p(100, 100), false);
    expect(t.finish(path)).toEqual({
      type: 'path.draw',
      params: {
        layerId: 'L',
        unit: 'px',
        points: [p(0, 0), p(100, 0), p(100, 100)],
        closed: false,
        texture: { builtin: 'path-cobble' },
      },
    });
    expect(t.busy).toBe(false);
  });

  it('clicking the first point after three points closes the path; one point is not a path', () => {
    const t = new ToolState();
    for (const q of [p(0, 0), p(100, 0), p(100, 100)]) t.down(path, q, false);
    expect(t.down(path, p(3, 2), false)).toMatchObject({
      type: 'path.draw',
      params: { closed: true, points: [p(0, 0), p(100, 0), p(100, 100)] },
    });
    t.down(path, p(5, 5), false);
    expect(t.finish(path)).toBeNull();
    expect(t.finish(ctx({ tool: 'path', layerId: null }))).toBeNull();
  });
});

describe('ToolState: water', () => {
  it('adds water with any shape, or cuts an island when waterCut is on', () => {
    const t = new ToolState();
    const water = ctx({ tool: 'water' });
    t.down(water, p(0, 0), false);
    expect(t.up(water, p(100, 50))).toEqual({
      type: 'water.add',
      params: {
        layerId: 'L',
        unit: 'px',
        shape: { type: 'rectangle', x: 0, y: 0, width: 100, height: 50 },
      },
    });
    const cut = ctx({ tool: 'water', waterCut: true, shape: 'ellipse' });
    t.down(cut, p(0, 0), false);
    expect(t.up(cut, p(40, 40))).toMatchObject({
      type: 'water.subtract',
      params: { shape: { type: 'ellipse' } },
    });
  });
});

describe('ToolState: openings and connections (phase 12)', () => {
  it('cuts an opening with any shape, or closes openings when openingClose is on', () => {
    const t = new ToolState();
    const cut = ctx({ tool: 'opening' });
    t.down(cut, p(0, 0), false);
    expect(t.up(cut, p(100, 50))).toEqual({
      type: 'opening.add',
      params: {
        layerId: 'L',
        unit: 'px',
        shape: { type: 'rectangle', x: 0, y: 0, width: 100, height: 50 },
      },
    });
    const close = ctx({ tool: 'opening', openingClose: true, shape: 'polygon' });
    t.down(close, p(0, 0), false);
    t.down(close, p(100, 0), false);
    t.down(close, p(100, 100), false);
    expect(t.down(close, p(0, 0), false)).toMatchObject({
      type: 'opening.subtract',
      params: { shape: { type: 'polygon' } },
    });
  });

  it('a connection is always a dragged rectangle to the target floor', () => {
    const t = new ToolState();
    const texture = { pack: 'p', path: 'textures/objects/stairs.png' };
    // The shape setting (a polygon here) does not matter: stairs are rectangles.
    const c = ctx({
      tool: 'connection',
      shape: 'polygon',
      connection: { type: 'ladder', toFloor: 'F2', texture },
    });
    t.down(c, p(300, 200), false);
    t.move(c, p(100, 0), true);
    expect(t.preview(c)).toMatchObject({ kind: 'box', shape: 'rectangle' });
    expect(t.up(c, p(100, 0))).toEqual({
      type: 'connection.add',
      params: {
        layerId: 'L',
        unit: 'px',
        type: 'ladder',
        x: 100,
        y: 0,
        width: 200,
        height: 200,
        toFloor: 'F2',
        texture,
      },
    });
  });

  it('adds no connection without another floor or a layer', () => {
    const t = new ToolState();
    const none = ctx({
      tool: 'connection',
      connection: { type: 'stairs', toFloor: null, texture: null },
    });
    t.down(none, p(0, 0), false);
    expect(t.up(none, p(100, 100))).toBeNull();
    const noLayer = ctx({
      tool: 'connection',
      layerId: null,
      connection: { type: 'stairs', toFloor: 'F2', texture: null },
    });
    t.down(noLayer, p(0, 0), false);
    expect(t.up(noLayer, p(100, 100))).toBeNull();
  });
});

describe('ToolState: keep doors (UI-8)', () => {
  it('passes the room tool keepDoors setting on to room.add', () => {
    const t = new ToolState();
    for (const keepDoors of [true, false]) {
      const c = ctx({ keepDoors });
      t.down(c, p(0, 0), false);
      expect(t.up(c, p(100, 100))).toMatchObject({ type: 'room.add', params: { keepDoors } });
    }
  });
});
