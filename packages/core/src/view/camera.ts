/**
 * Camera and grid snapping: pure math for the editor view (phase 1).
 * View state is not part of the map and is not undoable (ADR-0006).
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** `x`, `y`: world point (map pixels) shown at the top-left of the viewport. */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface ZoomLimits {
  readonly min: number;
  readonly max: number;
}

/** Proposal from the phase 1 plan: 5 % to 800 %. */
export const DEFAULT_ZOOM_LIMITS: ZoomLimits = { min: 0.05, max: 8 };

export function worldToScreen(camera: Camera, p: Point): Point {
  return { x: (p.x - camera.x) * camera.zoom, y: (p.y - camera.y) * camera.zoom };
}

export function screenToWorld(camera: Camera, p: Point): Point {
  return { x: p.x / camera.zoom + camera.x, y: p.y / camera.zoom + camera.y };
}

export function clampZoom(zoom: number, limits: ZoomLimits = DEFAULT_ZOOM_LIMITS): number {
  return Math.min(limits.max, Math.max(limits.min, zoom));
}

/** Zooms by `factor` around a screen point; the world point under it stays where it is. */
export function zoomAt(
  camera: Camera,
  screenPoint: Point,
  factor: number,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Camera {
  const zoom = clampZoom(camera.zoom * factor, limits);
  const anchor = screenToWorld(camera, screenPoint);
  return { x: anchor.x - screenPoint.x / zoom, y: anchor.y - screenPoint.y / zoom, zoom };
}

/** Moves the view by a screen-space delta (e.g. a mouse drag). */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom };
}

/** Camera that shows the whole map centred in the viewport with `padding` screen pixels around it. */
export function fitToViewport(
  map: Size,
  viewport: Size,
  padding = 24,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): Camera {
  const availableW = Math.max(1, viewport.width - 2 * padding);
  const availableH = Math.max(1, viewport.height - 2 * padding);
  const zoom = clampZoom(Math.min(availableW / map.width, availableH / map.height), limits);
  return {
    x: map.width / 2 - viewport.width / 2 / zoom,
    y: map.height / 2 - viewport.height / 2 / zoom,
    zoom,
  };
}

/** Allowed grid subdivisions for snapping: whole cells, halves, quarters. */
export type SnapSubdivisions = 1 | 2 | 4;

/** Snaps a world point to the nearest grid intersection (with subdivisions per cell). */
export function snapToGrid(
  p: Point,
  cellSizePx: number,
  subdivisions: SnapSubdivisions = 1,
): Point {
  const step = cellSizePx / subdivisions;
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}
