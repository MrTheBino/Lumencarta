import {
  curveTolerancePx,
  pathCurve,
  rectangle,
  ringsOf,
  type Area,
  type Obstacle,
} from '@lumencarta/geometry';
import type { Element } from '../model/types';
import { assetPixelScale, isAssetElement } from './asset';
import { findBuiltin } from './builtin-styles';
import { isConnectionElement, isOpeningElement } from './floors';
import { isPathElement } from './path';
import { isPatternElement } from './pattern';
import { isRoofElement } from './roof';
import { isRoomElement, isWallElement, type TextureRef } from './structure';
import { isWaterElement } from './water';

/** Kinds of elements that take up room on the ground. */
export const FOOTPRINT_KINDS = [
  'path',
  'wall',
  'room',
  'pattern',
  'water',
  'roof',
  'opening',
  'connection',
  'asset',
] as const;
export type FootprintKind = (typeof FOOTPRINT_KINDS)[number];

/** The size of a pack image in pixels; undefined when it is not known. */
export type ImageSizeOf = (ref: {
  readonly pack: string;
  readonly path: string;
}) => { readonly width: number; readonly height: number } | undefined;

/** Widths taken when an image's size is not known: those of the built-in wall and path. */
const USUAL_WALL = 48;
const USUAL_PATH = 96;

/** Height of a wall or path texture in pixels at 256 per cell. */
function textureHeight(ref: TextureRef, sizeOf: ImageSizeOf, usual: number): number {
  const size = 'builtin' in ref ? findBuiltin(ref.builtin) : sizeOf(ref);
  return size?.height ?? usual;
}

const outlined = (area: Area, radius: number, filled = true): Obstacle => ({
  lines: ringsOf(area).map((points) => ({ points, closed: true })),
  radius,
  ...(filled && { area }),
});

/**
 * The ground an element takes up (Q-162): a path by its curve and width, a wall by its thickness,
 * an object by the box of its image, everything else by its area. `walls` takes only the walls of
 * a room. Null for elements without a place of their own (terrain, light, mood, doors).
 */
export function footprint(
  element: Element,
  cellSizePx: number,
  sizeOf: ImageSizeOf,
  walls = false,
): Obstacle | null {
  const s = cellSizePx / 256;
  if (isPathElement(element)) {
    const { points, closed, smoothness } = element;
    const width = element.width ?? textureHeight(element.texture, sizeOf, USUAL_PATH) * s;
    const line = pathCurve(points, closed, curveTolerancePx(cellSizePx), smoothness);
    return { lines: [{ points: line, closed }], radius: width / 2 };
  }
  if (isWallElement(element)) {
    const radius = (textureHeight(element.wall, sizeOf, USUAL_WALL) * s) / 2;
    return { lines: [{ points: element.points, closed: element.closed }], radius };
  }
  if (isRoomElement(element)) {
    const radius = (textureHeight(element.wall, sizeOf, USUAL_WALL) * s) / 2;
    return outlined(element.polygons, radius, !walls);
  }
  if (isPatternElement(element) || isWaterElement(element) || isOpeningElement(element))
    return outlined(element.polygons, 0);
  if (isRoofElement(element))
    return outlined([{ outer: element.outline, holes: [] }], element.overhang * cellSizePx);
  if (isConnectionElement(element)) {
    const { x, y, width, height } = element;
    return outlined([rectangle(x, y, width, height)], 0);
  }
  if (isAssetElement(element)) {
    const size = sizeOf(element);
    const at = { x: element.x, y: element.y };
    if (!size) return { lines: [{ points: [at], closed: false }], radius: 0 };
    const k = assetPixelScale(cellSizePx, element.scale);
    const angle = (element.rotation * Math.PI) / 180;
    const [w, h] = [(size.width * k) / 2, (size.height * k) / 2];
    const corner = (x: number, y: number) => ({
      x: at.x + x * Math.cos(angle) - y * Math.sin(angle),
      y: at.y + x * Math.sin(angle) + y * Math.cos(angle),
    });
    const outer = [corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)];
    return outlined([{ outer, holes: [] }], 0);
  }
  return null;
}
