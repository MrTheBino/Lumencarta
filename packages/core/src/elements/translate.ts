import type { Element } from '../model/types';
import { isAssetElement } from './asset';
import { isConnectionElement, isOpeningElement } from './floors';
import { isLightElement } from './light';
import { isPathElement } from './path';
import { isPatternElement } from './pattern';
import { isRoofElement } from './roof';
import { isRoomElement, isWallElement } from './structure';
import { isTextElement } from './text';
import { isWaterElement } from './water';

/**
 * The element moved by dx, dy (map pixels), or null for kinds without a place of their own: doors
 * and windows sit on their wall (ADR-0012), terrain and mood paint belong to the map's grid.
 */
export function translateElement(element: Element, dx: number, dy: number): Element | null {
  const shift = (p: { readonly x: number; readonly y: number }) => ({ x: p.x + dx, y: p.y + dy });
  if (
    isAssetElement(element) ||
    isLightElement(element) ||
    isConnectionElement(element) ||
    isTextElement(element)
  )
    return { ...element, ...shift(element) };
  if (isWallElement(element) || isPathElement(element))
    return { ...element, points: element.points.map(shift) };
  if (isRoofElement(element)) return { ...element, outline: element.outline.map(shift) };
  if (
    isRoomElement(element) ||
    isPatternElement(element) ||
    isWaterElement(element) ||
    isOpeningElement(element)
  )
    return {
      ...element,
      polygons: element.polygons.map((p) => ({
        outer: p.outer.map(shift),
        holes: p.holes.map((h) => h.map(shift)),
      })),
    };
  return null;
}
