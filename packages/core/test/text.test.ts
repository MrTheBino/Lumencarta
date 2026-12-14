import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FONT, findFont, fontFace, MAP_FONTS } from '../src/text/fonts';
import { layoutText, measureText, MISSING_LETTER_WIDTH } from '../src/text/layout';

const plain = fontFace(DEFAULT_FONT);

describe('the fonts for text on maps (ADR-0029)', () => {
  it('are the six chosen ones, with the faces their files have', () => {
    expect(MAP_FONTS.map((f) => [f.id, Object.keys(f.faces)])).toEqual([
      ['alegreya-sans', ['regular', 'bold', 'italic', 'boldItalic']],
      ['signika', ['regular', 'bold']],
      ['im-fell-english', ['regular', 'italic']],
      ['cinzel', ['regular', 'bold']],
      ['grenze-gotisch', ['regular', 'bold']],
      ['kalam', ['regular', 'bold']],
    ]);
  });

  it('every face has the letters of German, French, Spanish and the Nordic languages', () => {
    const needed = Array.from(
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' +
        'äöüÄÖÜßéèêëàâçîïôûùœÉÈÀÇñáíóúÑåæøÅÆØ .,:;!?\'"()-–—…„“”‚‘’&+/%€',
    );
    for (const font of MAP_FONTS)
      for (const face of Object.values(font.faces)) {
        const missing = needed.filter((letter) => face.width(letter) === undefined);
        expect([font.id, face.name, missing]).toEqual([font.id, face.name, []]);
      }
  });

  // Measured in Chromium 159 at 1000 px, without hinting (docs/behavior/text-rendering.md).
  it.each([
    ['alegreya-sans', 'regular', 'Wölfe', 2333],
    ['cinzel', 'regular', 'AVATAR', 3843],
    ['im-fell-english', 'regular', 'Tür 35', 2544],
    ['kalam', 'bold', 'Höhle', 2420],
  ] as const)('%s %s sets "%s" as wide as a browser', (id, face, text, width) => {
    expect(Math.round(measureText(fontFace(id, face === 'bold'), text) * 1000)).toBe(width);
  });

  it('a missing face gives the nearest, an unknown font the plain one', () => {
    const name = (id: string, bold: boolean, italic: boolean) => {
      const face = fontFace(id, bold, italic);
      return `${face.font} ${face.name}`;
    };
    expect(name('cinzel', false, true)).toBe('cinzel regular');
    expect(name('cinzel', true, true)).toBe('cinzel bold');
    expect(name('im-fell-english', true, false)).toBe('im-fell-english regular');
    expect(name('im-fell-english', true, true)).toBe('im-fell-english italic');
    expect(name('alegreya-sans', true, true)).toBe('alegreya-sans boldItalic');
    expect(name('from-the-future', true, false)).toBe('alegreya-sans bold');
    expect(findFont('from-the-future')).toBeUndefined();
  });
});

describe('layoutText', () => {
  const lines = (text: string, width?: number) =>
    layoutText(plain, text, width === undefined ? {} : { width }).lines.map((l) => l.text);

  it('keeps line breaks, empty lines too, and stacks the lines', () => {
    const layout = layoutText(plain, 'one\n\nthree');
    expect(layout.lines.map((l) => l.text)).toEqual(['one', '', 'three']);
    expect(layout.height).toBeCloseTo(3 * layout.lineHeight, 9);
    expect(layout.lines.map((l) => l.y)).toEqual([
      plain.ascent,
      plain.ascent + layout.lineHeight,
      plain.ascent + 2 * layout.lineHeight,
    ]);
  });

  it('breaks at spaces and drops them there, keeps them elsewhere', () => {
    expect(lines('a chest with gold', measureText(plain, 'a chest with'))).toEqual([
      'a chest with',
      'gold',
    ]);
    expect(lines('a  b', 10)).toEqual(['a  b']);
    expect(lines('a    b', measureText(plain, 'a  '))).toEqual(['a', 'b']);
  });

  it('cuts a word that is wider than the line; a letter always fits', () => {
    expect(lines('Donaudampfschiff', measureText(plain, 'Donaud'))[0]).toBe('Donaud');
    expect(lines('Donaudampfschiff', 3).join('')).toBe('Donaudampfschiff');
    expect(lines('WW', 0.01)).toEqual(['W', 'W']);
  });

  it('aligns the lines within the widest', () => {
    const first = (align: 'left' | 'center' | 'right') =>
      layoutText(plain, 'wide line\nx', { align }).lines[1]?.letters[0]?.x ?? -1;
    const spare = measureText(plain, 'wide line') - measureText(plain, 'x');
    expect([first('left'), first('center'), first('right')]).toEqual([0, spare / 2, spare]);
  });

  it('gives a letter the font does not have a box and names it once', () => {
    const layout = layoutText(plain, 'ΩaΩ龍');
    expect(layout.missing).toEqual(['Ω', '龍']);
    expect(layout.lines[0]?.letters.map((l) => l.missing)).toEqual([true, false, true, true]);
    expect(layout.lines[0]?.letters[1]?.x).toBe(MISSING_LETTER_WIDTH);
  });

  it('property: no letter is lost, no line too wide, the same at every letter size', () => {
    const word = fc.string({
      unit: fc.constantFrom(...Array.from('abcWäöß.Ω')),
      minLength: 1,
      maxLength: 12,
    });
    fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 12 }),
        fc.double({ min: 0.7, max: 20, noNaN: true }),
        fc.constantFrom(...MAP_FONTS),
        (words, width, font) => {
          const face = font.faces.regular;
          const layout = layoutText(face, words.join(' '), { width });
          expect(layout.lines.map((l) => l.text.replaceAll(' ', '')).join('')).toBe(words.join(''));
          for (const line of layout.lines) {
            if (Array.from(line.text).length > 1) expect(line.width).toBeLessThanOrEqual(width);
            expect(line.width).toBeLessThanOrEqual(layout.width);
            expect(line.letters.map((l) => l.letter).join('')).toBe(line.text);
          }
        },
      ),
      { numRuns: 400 },
    );
  });
});
