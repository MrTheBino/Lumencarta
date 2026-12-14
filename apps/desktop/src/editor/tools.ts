import type { FloorEdge, Invocation, Point, SurfaceColor, TextureRef } from '@lumencarta/core';

export type ToolKind =
  | 'navigate'
  | 'room'
  | 'subtract'
  | 'wall'
  | 'door'
  | 'window'
  | 'move'
  | 'terrain'
  | 'path'
  | 'water'
  | 'select'
  | 'pick'
  | 'scatter'
  | 'floor'
  | 'light'
  | 'opening'
  | 'connection'
  | 'mood'
  | 'roof'
  | 'text';
export type ShapeKind = 'rectangle' | 'ellipse' | 'polygon' | 'curve';

/** What the tool would create right now, for the preview overlay (map pixels). */
export type Preview =
  | {
      readonly kind: 'box';
      readonly shape: 'rectangle' | 'ellipse';
      readonly from: Point;
      readonly to: Point;
      readonly circle: boolean;
    }
  | {
      readonly kind: 'points';
      readonly points: readonly Point[];
      readonly cursor: Point | null;
      readonly curve: boolean;
      readonly closedLoop: boolean;
      /** Draw the smoothed path curve of the points (path tool). */
      readonly path: boolean;
    };

export interface ToolContext {
  readonly tool: ToolKind;
  readonly shape: ShapeKind;
  readonly layerId: string | null;
  readonly wall: TextureRef;
  readonly floor: TextureRef | null;
  /** Room tool: keep doors on the seam with touching rooms (UI-8). */
  readonly keepDoors?: boolean;
  /** Path texture and width (map pixels; null = texture height). */
  readonly pathTexture?: TextureRef;
  /** Path tool (UI-11): soft ends in map pixels and soft sides (0–1) of new paths. */
  readonly pathSoft?: {
    readonly fadeStart: number;
    readonly fadeEnd: number;
    readonly softEdge: number;
    readonly taperStart?: number;
    readonly taperEnd?: number;
    readonly smoothness?: number;
    readonly flip?: boolean;
    readonly offset?: number;
  };
  /** Colours of new elements, taken over from a picked one (phase 17). */
  readonly colors?: {
    readonly wall?: SurfaceColor;
    readonly floor?: SurfaceColor;
    readonly pattern?: SurfaceColor;
    readonly path?: SurfaceColor;
  };
  /** Floor tool: the soft edge of new floors. */
  readonly floorEdge?: FloorEdge | null;
  /** Water tool: cut islands instead of adding water. */
  readonly waterCut?: boolean;
  /** Floor tool: texture, and erase instead of paint. */
  readonly floorTexture?: TextureRef;
  readonly floorErase?: boolean;
  /** Opening tool: close openings instead of cutting them. */
  readonly openingClose?: boolean;
  /** Connection tool: what to add and where it leads (null: no other floor, nothing to add). */
  readonly connection?: {
    readonly type: 'stairs' | 'ladder' | 'trapdoor';
    readonly toFloor: string | null;
    readonly texture: TextureRef | null;
  };
  /** Roof tool (ADR-0024): form, style and pitch of new roofs. */
  readonly roof?: {
    readonly form: 'hip' | 'gable';
    readonly style: Record<string, unknown>;
    readonly pitch: number;
  };
  /** Distance in map pixels within which a click on the first point closes a shape. */
  readonly closeDistance: number;
}

/**
 * Turns pointer and key input into room, cut and wall commands (pure state machine, no
 * rendering). Points arrive already snapped. Every finished shape is one command (one undo step).
 */
export class ToolState {
  #drag: { from: Point; to: Point; circle: boolean } | null = null;
  #points: Point[] = [];
  #cursor: Point | null = null;

  /** Left button pressed. Returns a command when the click finished a shape. */
  down(ctx: ToolContext, p: Point, shift: boolean): Invocation | null {
    if (
      ctx.tool === 'navigate' ||
      ctx.tool === 'door' ||
      ctx.tool === 'window' ||
      ctx.tool === 'move' ||
      ctx.tool === 'terrain' ||
      ctx.tool === 'select' ||
      ctx.tool === 'scatter' ||
      ctx.tool === 'light' ||
      ctx.tool === 'text' ||
      ctx.tool === 'mood'
    )
      return null;
    if (this.#usesDrag(ctx)) {
      this.#drag = { from: p, to: p, circle: shift };
      return null;
    }
    const first = this.#points[0];
    if (
      first &&
      this.#points.length >= (ctx.tool === 'wall' ? 2 : 3) &&
      Math.hypot(p.x - first.x, p.y - first.y) <= ctx.closeDistance
    ) {
      return this.#finish(ctx, true);
    }
    const last = this.#points.at(-1);
    const repeated = last !== undefined ? last.x === p.x && last.y === p.y : false;
    if (!repeated) this.#points.push(p);
    return null;
  }

  move(_ctx: ToolContext, p: Point, shift: boolean): void {
    this.#cursor = p;
    if (this.#drag) this.#drag = { ...this.#drag, to: p, circle: shift };
  }

  /** Left button released. Returns a command when a dragged shape is finished. */
  up(ctx: ToolContext, p: Point): Invocation | null {
    if (!this.#drag) return null;
    const drag = { ...this.#drag, to: p };
    this.#drag = null;
    const width = Math.abs(drag.to.x - drag.from.x);
    const height = Math.abs(drag.to.y - drag.from.y);
    if (width < 1 || height < 1) return null; // a click, not a drag
    if (ctx.tool === 'connection')
      return this.#connectionCommand(ctx, this.#boxShape('rectangle', drag.from, drag.to, false));
    return this.#shapeCommand(ctx, this.#boxShape(ctx.shape, drag.from, drag.to, drag.circle));
  }

  /** Enter: finishes a polygon, curve or open wall. */
  finish(ctx: ToolContext): Invocation | null {
    return this.#finish(ctx, false);
  }

  /** Backspace: removes the last placed point. */
  undoPoint(): void {
    this.#points.pop();
  }

  cancel(): void {
    this.#drag = null;
    this.#points = [];
  }

  get busy(): boolean {
    return this.#drag !== null || this.#points.length > 0;
  }

  preview(ctx: ToolContext): Preview | null {
    if (
      ctx.tool === 'navigate' ||
      ctx.tool === 'door' ||
      ctx.tool === 'window' ||
      ctx.tool === 'move' ||
      ctx.tool === 'terrain' ||
      ctx.tool === 'select' ||
      ctx.tool === 'scatter' ||
      ctx.tool === 'light' ||
      ctx.tool === 'text' ||
      ctx.tool === 'mood'
    )
      return null;
    if (this.#drag) {
      return {
        kind: 'box',
        shape: ctx.shape === 'ellipse' && ctx.tool !== 'connection' ? 'ellipse' : 'rectangle',
        from: this.#drag.from,
        to: this.#drag.to,
        circle: this.#drag.circle,
      };
    }
    if (this.#points.length === 0) return null;
    return {
      kind: 'points',
      points: this.#points,
      cursor: this.#cursor,
      curve: ctx.tool !== 'wall' && ctx.tool !== 'path' && ctx.shape === 'curve',
      closedLoop: ctx.tool !== 'wall' && ctx.tool !== 'path',
      path: ctx.tool === 'path',
    };
  }

  #usesDrag(ctx: ToolContext): boolean {
    if (ctx.tool === 'connection') return true; // always a rectangle
    return (
      ctx.tool !== 'wall' &&
      ctx.tool !== 'path' &&
      (ctx.shape === 'rectangle' || ctx.shape === 'ellipse')
    );
  }

  #finish(ctx: ToolContext, closed: boolean): Invocation | null {
    const points = this.#points;
    this.#points = [];
    if (ctx.tool === 'wall') {
      if (points.length < 2 || !ctx.layerId) return null;
      return {
        type: 'wall.draw',
        params: {
          layerId: ctx.layerId,
          unit: 'px',
          points,
          closed,
          wall: ctx.wall,
          ...(ctx.colors?.wall && { color: ctx.colors.wall }),
        },
      };
    }
    if (ctx.tool === 'path') {
      if (points.length < (closed ? 3 : 2) || !ctx.layerId) return null;
      return {
        type: 'path.draw',
        params: {
          layerId: ctx.layerId,
          unit: 'px',
          points,
          closed,
          ...(ctx.pathTexture && { texture: ctx.pathTexture }),
          ...(ctx.pathSoft && ctx.pathSoft),
          ...(ctx.colors?.path && { color: ctx.colors.path }),
        },
      };
    }
    if (points.length < 3) return null;
    const shape =
      ctx.shape === 'curve'
        ? { type: 'curve', anchors: smoothAnchors(points) }
        : { type: 'polygon', points };
    return this.#shapeCommand(ctx, shape);
  }

  #boxShape(shape: ShapeKind, a: Point, b: Point, circle: boolean): Record<string, unknown> {
    let w = Math.abs(b.x - a.x);
    let h = Math.abs(b.y - a.y);
    if (circle) w = h = Math.max(w, h);
    const x = b.x < a.x ? a.x - w : a.x;
    const y = b.y < a.y ? a.y - h : a.y;
    if (shape === 'ellipse')
      return { type: 'ellipse', cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 };
    return { type: 'rectangle', x, y, width: w, height: h };
  }

  #connectionCommand(ctx: ToolContext, box: Record<string, unknown>): Invocation | null {
    const c = ctx.connection;
    if (!ctx.layerId || !c?.toFloor) return null;
    return {
      type: 'connection.add',
      params: {
        layerId: ctx.layerId,
        unit: 'px',
        type: c.type,
        x: box['x'],
        y: box['y'],
        width: box['width'],
        height: box['height'],
        toFloor: c.toFloor,
        texture: c.texture,
      },
    };
  }

  #shapeCommand(ctx: ToolContext, shape: Record<string, unknown>): Invocation | null {
    if (!ctx.layerId) return null;
    if (ctx.tool === 'opening')
      return ctx.openingClose
        ? { type: 'opening.subtract', params: { layerId: ctx.layerId, unit: 'px', shape } }
        : { type: 'opening.add', params: { layerId: ctx.layerId, unit: 'px', shape } };
    if (ctx.tool === 'roof')
      return {
        type: 'roof.add',
        params: {
          layerId: ctx.layerId,
          unit: 'px',
          shape,
          ...(ctx.roof && { form: ctx.roof.form, style: ctx.roof.style, pitch: ctx.roof.pitch }),
        },
      };
    if (ctx.tool === 'subtract')
      return { type: 'room.subtract', params: { layerId: ctx.layerId, unit: 'px', shape } };
    if (ctx.tool === 'floor')
      return ctx.floorErase
        ? { type: 'pattern.subtract', params: { layerId: ctx.layerId, unit: 'px', shape } }
        : {
            type: 'pattern.add',
            params: {
              layerId: ctx.layerId,
              unit: 'px',
              shape,
              ...(ctx.floorTexture && { texture: ctx.floorTexture }),
              ...(ctx.colors?.pattern && { color: ctx.colors.pattern }),
              ...(ctx.floorEdge && { edge: ctx.floorEdge }),
            },
          };
    if (ctx.tool === 'water')
      return ctx.waterCut
        ? { type: 'water.subtract', params: { layerId: ctx.layerId, unit: 'px', shape } }
        : { type: 'water.add', params: { layerId: ctx.layerId, unit: 'px', shape } };
    return {
      type: 'room.add',
      params: {
        layerId: ctx.layerId,
        unit: 'px',
        shape,
        wall: ctx.wall,
        floor: ctx.floor,
        ...(ctx.colors?.wall && { wallColor: ctx.colors.wall }),
        ...(ctx.colors?.floor && { floorColor: ctx.colors.floor }),
        ...(ctx.keepDoors !== undefined && { keepDoors: ctx.keepDoors }),
      },
    };
  }
}

/**
 * A smooth closed curve through the clicked points (Catmull-Rom), as Bézier anchors with handles:
 * each handle is a sixth of the vector between the neighbouring points.
 */
export function smoothAnchors(points: readonly Point[]): { point: Point; in: Point; out: Point }[] {
  const n = points.length;
  return points.map((p, i) => {
    const prev = points[(i - 1 + n) % n] ?? p;
    const next = points[(i + 1) % n] ?? p;
    const t = { x: (next.x - prev.x) / 6, y: (next.y - prev.y) / 6 };
    return { point: p, in: { x: p.x - t.x, y: p.y - t.y }, out: { x: p.x + t.x, y: p.y + t.y } };
  });
}
