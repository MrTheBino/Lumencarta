import type { FontFace } from '@lumencarta/core';

/**
 * The outlines of the letters for text on maps (ADR-0029), written by
 * `packages/core/scripts/text-fonts.py`. Each face is a file of its own, loaded when a map needs it.
 */
interface OutlineFile {
  /** Units of the font per letter size. */
  readonly em: number;
  /** SVG paths, y upwards; letters without ink (spaces) are left out. */
  readonly letters: Readonly<Record<string, string | undefined>>;
}

// Written out, so every bundler finds the files.
const FILES: Readonly<Record<string, (() => Promise<{ default: OutlineFile }>) | undefined>> = {
  'alegreya-sans-regular': () => import('./text-outlines/alegreya-sans-regular.json'),
  'alegreya-sans-bold': () => import('./text-outlines/alegreya-sans-bold.json'),
  'alegreya-sans-italic': () => import('./text-outlines/alegreya-sans-italic.json'),
  'alegreya-sans-boldItalic': () => import('./text-outlines/alegreya-sans-boldItalic.json'),
  'signika-regular': () => import('./text-outlines/signika-regular.json'),
  'signika-bold': () => import('./text-outlines/signika-bold.json'),
  'im-fell-english-regular': () => import('./text-outlines/im-fell-english-regular.json'),
  'im-fell-english-italic': () => import('./text-outlines/im-fell-english-italic.json'),
  'cinzel-regular': () => import('./text-outlines/cinzel-regular.json'),
  'cinzel-bold': () => import('./text-outlines/cinzel-bold.json'),
  'grenze-gotisch-regular': () => import('./text-outlines/grenze-gotisch-regular.json'),
  'grenze-gotisch-bold': () => import('./text-outlines/grenze-gotisch-bold.json'),
  'kalam-regular': () => import('./text-outlines/kalam-regular.json'),
  'kalam-bold': () => import('./text-outlines/kalam-bold.json'),
};

/** One face, ready to draw; each letter's path is made once. */
export class LetterOutlines {
  readonly #paths = new Map<string, Path2D | null>();

  constructor(private readonly file: OutlineFile) {}

  /** Units of the paths per letter size. */
  get em(): number {
    return this.file.em;
  }

  path(letter: string): Path2D | null {
    let path = this.#paths.get(letter);
    if (path === undefined) {
      const outline = this.file.letters[letter];
      path = outline === undefined ? null : new Path2D(outline);
      this.#paths.set(letter, path);
    }
    return path;
  }
}

export async function loadOutlines(face: FontFace): Promise<LetterOutlines> {
  const load = FILES[`${face.font}-${face.name}`];
  if (!load) throw new Error(`No outlines for the font ${face.font} (${face.name}).`);
  return new LetterOutlines((await load()).default);
}
