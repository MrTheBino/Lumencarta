import type { FontFace } from './fonts';

/** Width of the box drawn for a letter the font does not have, as a share of the letter size. */
export const MISSING_LETTER_WIDTH = 0.6;

export type TextAlign = 'left' | 'center' | 'right';

/** One letter: where its origin lies on the base line of its line. */
export interface PlacedLetter {
  readonly letter: string;
  readonly x: number;
  /** The font does not have it: a box is drawn instead. */
  readonly missing: boolean;
}

export interface TextLine {
  readonly text: string;
  readonly width: number;
  readonly letters: readonly PlacedLetter[];
  /** The base line, from the top of the text. */
  readonly y: number;
}

/**
 * A text set in lines. Lengths are shares of the letter size, from the upper left corner of the
 * text, so the same layout serves every zoom and export (ADR-0029).
 */
export interface TextLayout {
  readonly lines: readonly TextLine[];
  readonly width: number;
  readonly height: number;
  readonly lineHeight: number;
  /** Letters the font does not have, each once. */
  readonly missing: readonly string[];
}

const letterWidth = (face: FontFace, letter: string) => face.width(letter) ?? MISSING_LETTER_WIDTH;

/** The width of a piece of text on one line. */
export function measureText(face: FontFace, text: string): number {
  let width = 0;
  let before: string | undefined;
  for (const letter of text) {
    if (before !== undefined) width += face.kerning(before, letter);
    width += letterWidth(face, letter);
    before = letter;
  }
  return width;
}

/** The most letters of `text` that fit into `width`, at least one. */
function fitting(face: FontFace, text: string, width: number): string {
  let used = 0;
  let before: string | undefined;
  let taken = '';
  for (const letter of text) {
    used += (before === undefined ? 0 : face.kerning(before, letter)) + letterWidth(face, letter);
    if (taken !== '' && used > width) return taken;
    taken += letter;
    before = letter;
  }
  return taken;
}

/**
 * Breaks one paragraph at spaces so that no line is wider than `width`. Spaces at a break are
 * dropped. A word that is wider than the line is cut.
 */
function breakParagraph(face: FontFace, paragraph: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  // A word together with the spaces before it.
  for (const piece of paragraph.match(/ *[^ ]+/g) ?? []) {
    if (line !== '' && measureText(face, line + piece) <= width) {
      line += piece;
      continue;
    }
    let word = line === '' ? piece : piece.trimStart();
    if (line !== '') lines.push(line);
    while (measureText(face, word) > width) {
      const part = fitting(face, word, width);
      if (part.length === word.length) break; // a single letter wider than the line
      lines.push(part);
      word = word.slice(part.length);
    }
    line = word;
  }
  lines.push(line);
  return lines;
}

/**
 * Sets a text in lines: at its line breaks and, with `width` (a share of the letter size, like
 * every length here), where it would get wider. Pure and the same on every system.
 */
export function layoutText(
  face: FontFace,
  text: string,
  options: { readonly width?: number; readonly align?: TextAlign } = {},
): TextLayout {
  const { width: limit, align = 'left' } = options;
  const texts = text
    .split('\n')
    .flatMap((p) => (limit === undefined ? [p] : breakParagraph(face, p, limit)));
  const widths = texts.map((line) => measureText(face, line));
  const width = Math.max(0, ...widths);
  const lineHeight = face.ascent + face.descent;
  const missing = new Set<string>();
  const lines = texts.map((line, i): TextLine => {
    const own = widths[i] ?? 0;
    let x = align === 'left' ? 0 : align === 'center' ? (width - own) / 2 : width - own;
    let before: string | undefined;
    const letters: PlacedLetter[] = [];
    for (const letter of line) {
      if (before !== undefined) x += face.kerning(before, letter);
      const known = face.width(letter) !== undefined;
      if (!known) missing.add(letter);
      letters.push({ letter, x, missing: !known });
      x += letterWidth(face, letter);
      before = letter;
    }
    return { text: line, width: own, letters, y: i * lineHeight + face.ascent };
  });
  return { lines, width, height: texts.length * lineHeight, lineHeight, missing: [...missing] };
}
