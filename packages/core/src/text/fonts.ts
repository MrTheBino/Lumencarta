import data from './font-metrics.json' with { type: 'json' };

/**
 * The fonts for text on maps (ADR-0029, Q-184) and their numbers, taken from the font files by
 * `packages/core/scripts/text-fonts.py`. All lengths are shares of the letter size.
 */
export type FaceName = 'regular' | 'bold' | 'italic' | 'boldItalic';

export interface FontFace {
  readonly font: string;
  readonly name: FaceName;
  /** From the base line up to the top of a line, and down to its bottom. */
  readonly ascent: number;
  readonly descent: number;
  /** The width of a letter; undefined when the font does not have it. */
  width(letter: string): number | undefined;
  /** How much farther `second` stands from `first` than their widths say; negative: closer. */
  kerning(first: string, second: string): number;
}

export interface MapFont {
  readonly id: string;
  readonly title: string;
  readonly faces: Readonly<Partial<Record<FaceName, FontFace>>> & { readonly regular: FontFace };
}

interface FaceData {
  readonly ascent: number;
  readonly descent: number;
  readonly widths: readonly (number | null)[];
  readonly kernRows: readonly Readonly<Record<string, string | undefined>>[];
  readonly kernRowOf: readonly string[];
}

interface FontData {
  readonly id: string;
  readonly title: string;
  readonly faces: Readonly<Record<string, FaceData>>;
}

const { chars, fonts } = data as unknown as { chars: string; fonts: readonly FontData[] };
const LETTERS = Array.from(chars);

function readFace(font: string, name: FaceName, face: FaceData): FontFace {
  const widths = new Map<string, number>();
  LETTERS.forEach((letter, i) => {
    const width = face.widths[i];
    if (typeof width === 'number') widths.set(letter, width / 1000);
  });
  // Letters that kern alike share one map.
  const rows = new Map<string, ReadonlyMap<string, number>>();
  face.kernRows.forEach((row, i) => {
    const values = new Map<string, number>();
    for (const [value, letters] of Object.entries(row))
      for (const letter of letters ?? '') values.set(letter, Number(value) / 1000);
    for (const first of face.kernRowOf[i] ?? '') rows.set(first, values);
  });
  return {
    font,
    name,
    ascent: face.ascent / 1000,
    descent: face.descent / 1000,
    width: (letter) => widths.get(letter),
    kerning: (first, second) => rows.get(first)?.get(second) ?? 0,
  };
}

/** All fonts in the order they are offered. */
export const MAP_FONTS: readonly MapFont[] = fonts.map((font) => {
  const faces = Object.fromEntries(
    Object.entries(font.faces).map(([name, face]) => [
      name,
      readFace(font.id, name as FaceName, face),
    ]),
  ) as MapFont['faces'];
  return { id: font.id, title: font.title, faces };
});

/** The plain font: the default, and what an unknown font falls back to. */
export const DEFAULT_FONT = 'alegreya-sans';

const byId = new Map(MAP_FONTS.map((font) => [font.id, font]));

/** The font with this ID, or undefined. */
export function findFont(id: string): MapFont | undefined {
  return byId.get(id);
}

/**
 * The face a text is set in. A font without a bold or italic face gives the nearest it has; an
 * unknown font (a map from a newer version) gives the plain one.
 */
export function fontFace(id: string, bold = false, italic = false): FontFace {
  const font = findFont(id) ?? findFont(DEFAULT_FONT);
  if (!font) throw new Error(`The font "${DEFAULT_FONT}" is missing in font-metrics.json`);
  const { faces } = font;
  if (bold && italic) return faces.boldItalic ?? faces.bold ?? faces.italic ?? faces.regular;
  return (bold ? faces.bold : italic ? faces.italic : undefined) ?? faces.regular;
}
