// The text of the licence list (Q-176), apart from reading files so it can be tested.

const LICENCE = /^(un)?licen[cs]e|^copying|^copyright|^notice|^patents/i;

/**
 * The licence texts among a package's files. A package offered under several licences to choose from
 * is taken under MIT where it says so and has that text; notices stay in any case.
 */
export function licenceFiles(files, licence) {
  const found = files.filter((f) => LICENCE.test(f.name));
  const choice = /\bOR\b|\//.test(licence) && !/\bAND\b/.test(licence) && /\bMIT\b/.test(licence);
  const mit = choice ? found.filter((f) => /mit/i.test(f.name)) : [];
  const notice = (f) => /^(notice|copyright|patents)/i.test(f.name);
  return (mit.length > 0 ? found.filter((f) => mit.includes(f) || notice(f)) : found).map((f) =>
    f.text(),
  );
}

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const tidy = (text) =>
  text
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();

/** Licences whose text is the same for everybody and names no author. */
const COMMON = ['MPL-2.0', 'Apache-2.0'];

/**
 * A text for a package that brings none: from a package of the same project (same repository and
 * licence), a common licence's text from any package under it, or MIT with the authors it names.
 */
function borrowed(p, packages) {
  const others = packages.filter((o) => o !== p && o.licence === p.licence && o.texts.length > 0);
  const from =
    others.find((o) => o.repository && o.repository === p.repository) ??
    (COMMON.includes(p.licence) ? others[0] : undefined);
  if (from) return from.texts;
  if (/\bMIT\b/.test(p.licence))
    return [`MIT License\n\nCopyright (c) ${p.author || `the authors of ${p.name}`}\n\n${MIT}`];
  return [];
}

/**
 * The list: every text once, under the names of all packages that come with it.
 * `problems` names packages without a licence text, for which none could be given.
 */
export function render(packages, marks) {
  const groups = new Map();
  const problems = [];
  const title = (p) => [p.name, p.version, p.licence && `(${p.licence})`].filter(Boolean).join(' ');
  for (const p of packages) {
    let texts = [...new Set(p.texts.map(tidy).filter(Boolean))];
    if (texts.length === 0) texts = borrowed(p, packages).map(tidy);
    if (texts.length === 0) {
      problems.push(`${title(p)} has no licence text`);
      texts = [`No licence text comes with this package. Its authors: ${p.author || 'not named'}.`];
    }
    for (const text of texts) groups.set(text, (groups.get(text) ?? new Set()).add(title(p)));
  }
  const line = '='.repeat(78);
  const sections = [...groups]
    .map(([text, names]) => ({ text, names: [...names].sort((a, b) => a.localeCompare(b, 'en')) }))
    .sort((a, b) => a.names[0].localeCompare(b.names[0], 'en') || (a.text < b.text ? -1 : 1));
  const text = [
    'Lumencarta is released under the MIT licence. It contains the work of many others, under the',
    'licences below. Some libraries are used on one system only. The source code of every library is',
    'public: https://crates.io/crates/<name> for Rust, https://www.npmjs.com/package/<name> for',
    'JavaScript.',
    '',
    ...marks,
    ...sections.flatMap((s) => ['', line, ...s.names, line, '', s.text]),
    '',
  ].join('\n');
  return { text, problems };
}
