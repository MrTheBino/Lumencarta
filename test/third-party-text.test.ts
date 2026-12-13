import { describe, expect, it } from 'vitest';
import { licenceFiles, render } from '../scripts/third-party-text.mjs';

const file = (name: string, text = name) => ({ name, text: () => text });
const pkg = (name: string, licence: string, texts: string[], more: object = {}) => ({
  name,
  version: '1.0.0',
  licence,
  author: '',
  texts,
  ...more,
});

describe('licence texts of the shipped libraries (Q-176)', () => {
  it('takes licences and notices, nothing else', () => {
    const files = [
      file('README.md'),
      file('LICENSE'),
      file('COPYING'),
      file('PATENTS'),
      file('NOTICE'),
    ];
    expect(licenceFiles(files, 'BSD-3-Clause')).toEqual([
      'LICENSE',
      'COPYING',
      'PATENTS',
      'NOTICE',
    ]);
  });

  it('where MIT may be chosen, takes it alone, but keeps notices', () => {
    const files = [file('LICENSE-APACHE'), file('LICENSE-MIT'), file('NOTICE')];
    for (const choice of ['MIT OR Apache-2.0', 'Apache-2.0/MIT', 'Zlib OR Apache-2.0 OR MIT'])
      expect(licenceFiles(files, choice)).toEqual(['LICENSE-MIT', 'NOTICE']);
    // Both apply: both stay. No text of its own: what there is stays.
    expect(licenceFiles(files, 'Apache-2.0 AND MIT')).toHaveLength(3);
    expect(licenceFiles([file('LICENSE')], 'MIT OR Apache-2.0')).toEqual(['LICENSE']);
  });

  it('gives every text once, under all its packages', () => {
    const { text, problems } = render(
      [
        pkg('b', 'MIT', ['Same\r\ntext  ']),
        pkg('a', 'MIT', ['Same\ntext']),
        pkg('c', 'ISC', ['Other']),
      ],
      ['mark: 1'],
    );
    expect(problems).toEqual([]);
    expect(text).toContain('mark: 1');
    expect(text.match(/Same\ntext/g)).toHaveLength(1);
    expect(text).toContain('a 1.0.0 (MIT)\nb 1.0.0 (MIT)\n');
  });

  it('finds a text for packages that bring none, or names them', () => {
    const project = { repository: 'https://example.org/p' };
    const { text, problems } = render(
      [
        pkg('std', 'BSD-3-Clause', [], project),
        pkg('stranger', 'BSD-3-Clause', ['Copyright somebody else']),
        pkg('no-std', 'BSD-3-Clause', ['Copyright the project'], project),
        pkg('moz', 'MPL-2.0', []),
        pkg('zilla', 'MPL-2.0', ['Mozilla Public License']),
        pkg('plain', 'MIT', [], { author: 'Ada' }),
        pkg('alone', 'BSD-2-Clause', []),
      ],
      [],
    );
    expect(text).toMatch(/no-std [^\n]*\nstd [^\n]*\n=+\n\nCopyright the project/);
    expect(text).toMatch(/moz [^\n]*\nzilla [^\n]*\n=+\n\nMozilla/);
    expect(text).toContain('Copyright (c) Ada');
    // Never another author's copyright line.
    expect(problems).toEqual(['alone 1.0.0 (BSD-2-Clause) has no licence text']);
  });
});
