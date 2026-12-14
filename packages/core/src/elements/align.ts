import type { Element } from '../model/types';
import { assetPixelScale, isAssetElement } from './asset';
import { isLightElement } from './light';
import { isTextElement, textExtent } from './text';

/** A box around something on the map, map pixels. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface BoxedElement extends Box {
  readonly id: string;
}

export const ALIGN_MODES = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;
export const DISTRIBUTE_MODES = ['horizontal', 'vertical'] as const;
export type AlignMode = (typeof ALIGN_MODES)[number];
export type DistributeMode = (typeof DISTRIBUTE_MODES)[number];

/** How far one element moves; elements that stay are left out. */
export interface ElementMove {
  readonly id: string;
  readonly dx: number;
  readonly dy: number;
}

/** Moves smaller than this (map pixels) are rounding, not a change. */
const EPSILON = 1e-6;
const moved = (moves: ElementMove[]) =>
  moves.filter((m) => Math.abs(m.dx) > EPSILON || Math.abs(m.dy) > EPSILON);

/** The box around an image of width × height map pixels, centred on x, y and turned (degrees). */
export function rotatedBox(
  x: number,
  y: number,
  width: number,
  height: number,
  degrees: number,
): Box {
  const r = (degrees * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  const hw = (width * c + height * s) / 2;
  const hh = (width * s + height * c) / 2;
  return { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh };
}

/**
 * The box an element is aligned by: an object's drawn image (`imageSize` in image pixels; a cell
 * when it is not known), a text with its outline and box, a light's centre. Null for other kinds: they cannot be aligned.
 */
export function alignBox(
  element: Element,
  cellSizePx: number,
  imageSize: (asset: {
    readonly pack: string;
    readonly path: string;
  }) => { readonly width: number; readonly height: number } | undefined,
): BoxedElement | null {
  if (isLightElement(element))
    return { id: element.id, x0: element.x, y0: element.y, x1: element.x, y1: element.y };
  if (isTextElement(element)) {
    const { width, height } = textExtent(element);
    const { x, y, rotation } = element;
    return {
      id: element.id,
      ...rotatedBox(x, y, width * cellSizePx, height * cellSizePx, rotation),
    };
  }
  if (!isAssetElement(element)) return null;
  const size = imageSize(element) ?? { width: 256, height: 256 };
  const f = assetPixelScale(cellSizePx, element.scale);
  return {
    id: element.id,
    ...rotatedBox(element.x, element.y, size.width * f, size.height * f, element.rotation),
  };
}

/** The box around several boxes. */
export function outerBox(boxes: readonly Box[]): Box {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
}

/** Moves every element so that the chosen edge or centre line meets that of `target` (Q-157). */
export function alignMoves(
  elements: readonly BoxedElement[],
  mode: AlignMode,
  target: Box,
): ElementMove[] {
  const line = (b: Box): number => {
    switch (mode) {
      case 'left':
        return b.x0;
      case 'center':
        return (b.x0 + b.x1) / 2;
      case 'right':
        return b.x1;
      case 'top':
        return b.y0;
      case 'middle':
        return (b.y0 + b.y1) / 2;
      case 'bottom':
        return b.y1;
    }
  };
  const across = mode === 'left' || mode === 'center' || mode === 'right';
  return moved(
    elements.map((e) => {
      const d = line(target) - line(e);
      return { id: e.id, dx: across ? d : 0, dy: across ? 0 : d };
    }),
  );
}

/**
 * Equal gaps between the elements, in the order of their centres; the first and the last stay.
 * Elements wider than the room between them overlap equally. Fewer than three cannot be spread.
 */
export function distributeMoves(
  elements: readonly BoxedElement[],
  mode: DistributeMode,
): ElementMove[] {
  const span = (b: Box) =>
    mode === 'horizontal' ? { from: b.x0, to: b.x1 } : { from: b.y0, to: b.y1 };
  const sorted = elements
    .map((e) => ({ id: e.id, ...span(e) }))
    .sort((a, b) => a.from + a.to - (b.from + b.to));
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last || sorted.length < 3) return [];
  const sizes = sorted.reduce((sum, e) => sum + e.to - e.from, 0);
  const gap = (last.to - first.from - sizes) / (sorted.length - 1);
  let at = first.from;
  return moved(
    sorted.map((e) => {
      const d = at - e.from;
      at += e.to - e.from + gap;
      return { id: e.id, dx: mode === 'horizontal' ? d : 0, dy: mode === 'vertical' ? d : 0 };
    }),
  );
}
