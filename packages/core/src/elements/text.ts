import { z } from 'zod';
import { colorSchema } from '../model/color';
import { idSchema } from '../model/schema';
import type { Element, Floor } from '../model/types';
import { fontFace } from '../text/fonts';
import { layoutText, type TextLayout } from '../text/layout';

export const TEXT_MAX_LENGTH = 2000;
/** Letter size in cells. */
export const TEXT_SIZE_LIMITS = { min: 0.05, max: 50 } as const;
/** Width of the border of a box, as a share of the letter size. */
export const TEXT_BORDER = 0.06;

// Line breaks are the only control characters.
const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
export const textContentSchema = z
  .string()
  .max(TEXT_MAX_LENGTH, `Texts are limited to ${String(TEXT_MAX_LENGTH)} characters`)
  .refine((t) => t.trim() !== '', 'A text must not be empty')
  .refine((t) => !CONTROL.test(t.replaceAll('\n', '')), 'A text must not have control characters');

/** A line around the letters, so they are readable on any ground. */
export const textOutlineSchema = z
  .object({
    color: colorSchema,
    /** How far it reaches beyond the letters, as a share of the letter size. */
    width: z.number().positive().max(0.5),
  })
  .strict();

/** A box behind the text. */
export const textBoxSchema = z
  .object({
    fill: colorSchema,
    /** How opaque the fill is. */
    opacity: z.number().min(0).max(1),
    /** Colour of the border; null: none. */
    border: colorSchema.nullable(),
    /** Space around the text, as a share of the letter size. */
    padding: z.number().min(0).max(5),
  })
  .strict();

export const textAlignSchema = z.enum(['left', 'center', 'right']);
export const textAudienceSchema = z.enum(['all', 'gm']);
export const textSizeSchema = z.number().min(TEXT_SIZE_LIMITS.min).max(TEXT_SIZE_LIMITS.max);
export const textWidthSchema = z.number().min(0.1).max(1000);

/**
 * Text on the map (ADR-0029): a place name, the number of a room, a note. Drawn above light and
 * look (Q-183).
 */
export const textElementSchema = z
  .object({
    id: idSchema,
    kind: z.literal('text'),
    text: textContentSchema,
    /** The middle of the text, in map pixels. */
    x: z.number(),
    y: z.number(),
    /** Degrees clockwise. */
    rotation: z.number(),
    /** ID of a font (MAP_FONTS); an unknown one is drawn in the plain font. */
    font: z.string().min(1).max(100),
    /** Letter size in cells. */
    size: textSizeSchema,
    align: textAlignSchema,
    color: colorSchema,
    /** Who sees it: everybody, or only the game master. */
    audience: textAudienceSchema,
    bold: z.literal(true).optional(),
    italic: z.literal(true).optional(),
    /** 0 invisible, 1 opaque; absent: 1. */
    opacity: z.number().min(0).max(1).optional(),
    /** Lines break at this width in cells; absent: only at line breaks. */
    width: textWidthSchema.optional(),
    outline: textOutlineSchema.optional(),
    box: textBoxSchema.optional(),
  })
  .strict();

export type TextElement = z.infer<typeof textElementSchema> & Element;
export type TextOutline = z.infer<typeof textOutlineSchema>;
export type TextBox = z.infer<typeof textBoxSchema>;

export function isTextElement(element: Element): element is TextElement {
  return element.kind === 'text';
}

/** The lines of a text; lengths are shares of its letter size. */
export function textLayout(element: TextElement): TextLayout {
  return layoutText(fontFace(element.font, element.bold, element.italic), element.text, {
    align: element.align,
    ...(element.width !== undefined && { width: element.width / element.size }),
  });
}

/**
 * Width and height of all that is drawn for a text, its outline and box included, in cells and
 * before it is turned.
 */
export function textExtent(element: TextElement): {
  readonly width: number;
  readonly height: number;
} {
  const { width, height } = textLayout(element);
  const border = element.box?.border == null ? 0 : TEXT_BORDER;
  const around = Math.max(
    element.outline?.width ?? 0,
    element.box ? element.box.padding + border : 0,
  );
  return {
    width: (width + 2 * around) * element.size,
    height: (height + 2 * around) * element.size,
  };
}

interface Corner {
  readonly x: number;
  readonly y: number;
}

/** The corners of all that is drawn for a text, turned, in map pixels; the upper left one first. */
export function textCorners(
  element: TextElement,
  cellSizePx: number,
): [Corner, Corner, Corner, Corner] {
  const { width, height } = textExtent(element);
  const [w, h] = [(width * cellSizePx) / 2, (height * cellSizePx) / 2];
  const r = (element.rotation * Math.PI) / 180;
  const at = (u: number, v: number) => ({
    x: element.x + u * Math.cos(r) - v * Math.sin(r),
    y: element.y + u * Math.sin(r) + v * Math.cos(r),
  });
  return [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
}

/** The texts an image of a floor shows: on visible layers, those for the game master only with `gm`. */
export function shownTexts(floor: Floor, gm: boolean): TextElement[] {
  return floor.layers
    .filter((layer) => layer.visible)
    .flatMap((layer) => layer.elements.filter(isTextElement))
    .filter((text) => gm || text.audience === 'all');
}

/** How many texts for the game master images of these floors leave out. */
export function gmTextCount(floors: readonly Floor[]): number {
  return floors.reduce(
    (sum, floor) => sum + shownTexts(floor, true).length - shownTexts(floor, false).length,
    0,
  );
}
