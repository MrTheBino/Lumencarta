// The licences of everything the app ships (Q-176): apps/desktop/src/licenses/third-party.txt, shown
// under Help → About. `pnpm licenses:update` writes it, `pnpm lint:licenses` fails when the shipped
// libraries changed since. Only what is really built in counts: the JavaScript modules in the two
// bundles (app and MCP server), and the Rust crates linked on any of the supported systems, without
// build tools, macros and tests.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { licenceFiles, render } from './third-party-text.mjs';

const root = join(import.meta.dirname, '..');
const desktop = join(root, 'apps/desktop');
const tauri = join(desktop, 'src-tauri');
const out = join(desktop, 'src/licenses/third-party.txt');
const TARGETS = [
  'x86_64-unknown-linux-gnu',
  'x86_64-pc-windows-msvc',
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
];

/** The npm package a bundled module belongs to: its folder, or null for our own code. */
function packageOf(id) {
  const path = id.replace(/^\0/, '').replace(/\?.*$/, '');
  const at = path.lastIndexOf('/node_modules/');
  if (at < 0) return null;
  const parts = path.slice(at + '/node_modules/'.length).split('/');
  const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return join(path.slice(0, at), 'node_modules', name);
}

async function javascript() {
  const load = (from, name) =>
    import(pathToFileURL(createRequire(join(root, from, 'package.json')).resolve(name)).href);
  const folders = new Set();
  const add = (id) => {
    const folder = packageOf(id);
    if (folder) folders.add(folder);
  };
  const { build: vite } = await load('apps/desktop', 'vite');
  const collect = {
    name: 'third-party',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle))
        if (chunk.type === 'chunk') for (const id of Object.keys(chunk.modules)) add(id);
    },
  };
  await vite({
    root: desktop,
    configFile: join(desktop, 'vite.config.ts'),
    logLevel: 'error',
    plugins: [collect],
    worker: { plugins: () => [collect] },
    build: { write: false },
  });
  const { build: esbuild } = await load('packages/mcp', 'esbuild');
  const { metafile } = await esbuild({
    entryPoints: [join(root, 'packages/mcp/src/main.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    metafile: true,
    absWorkingDir: root,
    logLevel: 'error',
  });
  for (const output of Object.values(metafile.outputs))
    for (const [id, { bytesInOutput }] of Object.entries(output.inputs))
      if (bytesInOutput > 0) add(join(root, id));
  return [...folders].map((folder) => {
    const p = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    const author = typeof p.author === 'string' ? p.author : (p.author?.name ?? '');
    return { name: p.name, version: p.version, licence: p.license ?? '', author, folder };
  });
}

function rust() {
  const crates = new Map();
  for (const target of TARGETS) {
    const meta = JSON.parse(
      execFileSync(
        'cargo',
        ['metadata', '--format-version', '1', '--locked', '--filter-platform', target],
        { cwd: tauri, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] },
      ).toString('utf8'),
    );
    const packages = new Map(meta.packages.map((p) => [p.id, p]));
    const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
    const isMacro = (p) => p.targets.some((t) => t.kind.includes('proc-macro'));
    const seen = new Set();
    const queue = [meta.resolve.root];
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      const p = packages.get(id);
      if (seen.has(id) || !p || isMacro(p)) continue;
      seen.add(id);
      for (const d of nodes.get(id)?.deps ?? [])
        if (d.dep_kinds.some((k) => k.kind === null)) queue.push(d.pkg);
      if (id !== meta.resolve.root)
        crates.set(id, {
          name: p.name,
          version: p.version,
          licence: p.license ?? '',
          author: p.authors.join(', '),
          repository: p.repository ?? '',
          folder: dirname(p.manifest_path),
        });
    }
  }
  return [...crates.values()];
}

const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** The locked crates without our own version, which changes with every release. */
const lock = readFileSync(join(tauri, 'Cargo.lock'), 'utf8')
  .replaceAll('\r\n', '\n')
  .replace(/(name = "lumencarta-desktop"\nversion = )"[^"]*"/, '$1""');

const js = await javascript();
const marks = [
  `Rust crates: ${sha(lock)}`,
  `JavaScript packages: ${sha(
    js
      .map((p) => `${p.name}@${p.version}`)
      .sort()
      .join('\n'),
  )}`,
];

if (process.argv.includes('--check')) {
  const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (!marks.every((m) => current.includes(m))) {
    console.error(
      'The libraries in the app changed since the list of their licences was made.\nRun: pnpm licenses:update',
    );
    process.exit(1);
  }
} else {
  const files = (folder) =>
    existsSync(folder)
      ? readdirSync(folder, { withFileTypes: true })
          .filter((f) => f.isFile())
          .map((f) => ({ name: f.name, text: () => readFileSync(join(folder, f.name), 'utf8') }))
      : [];
  const withTexts = (list) =>
    list.map((p) => ({
      ...p,
      // C sources that a crate brings along have notices of their own (libwebp).
      texts: [
        ...licenceFiles(files(p.folder), p.licence),
        ...licenceFiles(files(join(p.folder, 'vendor')), ''),
      ],
    }));
  const fonts = {
    name: 'Noto Sans, Noto Sans Mono, Noto Sans Symbols 2, Noto Sans Math',
    version: '',
    licence: 'OFL-1.1',
    author: 'The Noto Project Authors',
    texts: [readFileSync(join(desktop, 'src/fonts/OFL.txt'), 'utf8')],
  };
  const mapFonts = {
    name: 'Alegreya Sans, Signika, IM Fell English, Cinzel, Grenze Gotisch, Kalam (text on maps)',
    version: '',
    licence: 'OFL-1.1',
    author: 'see the notices',
    texts: [readFileSync(join(root, 'packages/render/src/text-outlines/OFL.txt'), 'utf8')],
  };
  const { text, problems } = render(
    [fonts, mapFonts, ...withTexts(js), ...withTexts(rust())],
    marks,
  );
  writeFileSync(out, text);
  console.log(`${out}: ${String(Math.round(text.length / 1024))} KB`);
  for (const p of problems) console.error(`  ${p}`);
  if (problems.length > 0) process.exit(1);
}
