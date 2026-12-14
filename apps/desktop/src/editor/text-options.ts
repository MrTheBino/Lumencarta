import type { TextBox, TextElement, TextOutline } from '@lumencarta/core';

/** Values of a text shown in the text fields; null: none (no limit, outline or box). */
export interface TextValues {
  text: string;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  align: TextElement['align'];
  color: string;
  opacity: number;
  rotation: number;
  width: number | null;
  outline: TextOutline | null;
  box: TextBox | null;
  audience: TextElement['audience'];
}

export type TextChange = Partial<TextValues>;

const INK = '2a211a';
const PAPER = 'f5eed9';
export const DEFAULT_OUTLINE: TextOutline = { color: PAPER, width: 0.05 };
export const DEFAULT_BOX: TextBox = { fill: PAPER, opacity: 0.9, border: INK, padding: 0.5 };

const PLAIN = {
  bold: false,
  italic: false,
  align: 'center',
  color: INK,
  opacity: 1,
  rotation: 0,
  width: null,
  outline: DEFAULT_OUTLINE,
  box: null,
  audience: 'all',
} as const;

/** Ready looks of the text tool: they change everything but the words. */
export const TEXT_STYLES: readonly {
  readonly id: string;
  readonly title: string;
  readonly values: Omit<TextValues, 'text'>;
}[] = [
  { id: 'place', title: 'Place name', values: { ...PLAIN, font: 'cinzel', size: 1 } },
  {
    id: 'number',
    title: 'Room number',
    values: { ...PLAIN, font: 'cinzel', size: 0.8, bold: true },
  },
  {
    id: 'note',
    title: 'Note',
    values: {
      ...PLAIN,
      font: 'alegreya-sans',
      size: 0.4,
      align: 'left',
      width: 5,
      outline: null,
      box: DEFAULT_BOX,
      audience: 'gm',
    },
  },
];

export const DEFAULT_TEXT: TextValues = {
  ...PLAIN,
  text: '',
  font: 'cinzel',
  size: 1,
};

/** The values of a text on the map. */
export function textValues(e: TextElement): TextValues {
  return {
    text: e.text,
    font: e.font,
    size: e.size,
    bold: e.bold === true,
    italic: e.italic === true,
    align: e.align,
    color: e.color,
    opacity: e.opacity ?? 1,
    rotation: e.rotation,
    width: e.width ?? null,
    outline: e.outline ?? null,
    box: e.box ?? null,
    audience: e.audience,
  };
}
