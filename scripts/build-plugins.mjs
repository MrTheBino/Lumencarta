// Bundles the plugins in plugins/ (ADR-0019): src/index.ts → plugins/<folder>/dist/plugin.js,
// next to a copy of plugin.json. With --install, copies each built plugin into the plugin folder
// (LUMENCARTA_PLUGINS_DIR, else <config>/lumencarta/plugins) under its id.
//
//   pnpm build:plugins                      all plugins
//   pnpm build:plugins random-traps         only these folders
//   pnpm build:plugins random-traps --install
//   pnpm build:plugins --pack                  also plugins/<folder>/dist/<id>-<version>.lcplugin
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const install = args.includes('--install');
const pack = args.includes('--pack');
const wanted = args.filter((a) => !a.startsWith('--'));
const pluginsSource = join(root, 'plugins');

function pluginsDir() {
  if (process.env.LUMENCARTA_PLUGINS_DIR) return process.env.LUMENCARTA_PLUGINS_DIR;
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(config, 'lumencarta', 'plugins');
}

/** The stored-zip writer of the pack format (ADR-0018), bundled for this script. */
async function zipWriter() {
  const result = await build({
    entryPoints: [join(root, 'packages/ddpack/src/lcpack/zip.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const dir = mkdtempSync(join(tmpdir(), 'lumencarta-build-plugins-'));
  const file = join(dir, 'zip.mjs');
  writeFileSync(file, result.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}
const zip = pack ? await zipWriter() : null;

const folders = readdirSync(pluginsSource, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(pluginsSource, d.name, 'plugin.json')))
  .map((d) => d.name)
  .filter((name) => wanted.length === 0 || wanted.includes(name));
for (const name of wanted) {
  if (!folders.includes(name)) {
    console.error(`build-plugins: no plugin folder plugins/${name} with a plugin.json`);
    process.exit(1);
  }
}

for (const folder of folders) {
  const dir = join(pluginsSource, folder);
  const manifest = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));
  const out = join(dir, 'dist');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [join(dir, 'src/index.ts')],
    outfile: join(out, manifest.main),
    bundle: true,
    format: 'iife',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
  });
  cpSync(join(dir, 'plugin.json'), join(out, 'plugin.json'));
  let line = `${manifest.id} ${manifest.version} → plugins/${folder}/dist`;
  if (zip) {
    // A .lcplugin: plugin.json and the script at the top of a stored zip (install in the app).
    const name = `${manifest.id}-${manifest.version}.lcplugin`;
    const files = ['plugin.json', manifest.main].map((path) => ({
      path,
      bytes: new Uint8Array(readFileSync(join(out, path))),
    }));
    writeFileSync(join(out, name), zip.buildZip(files));
    line += `, ${name}`;
  }
  if (install) {
    const target = join(pluginsDir(), manifest.id);
    rmSync(target, { recursive: true, force: true });
    cpSync(out, target, { recursive: true });
    line += `, installed in ${target}`;
  }
  console.log(line);
}
if (install)
  console.log('Reload plugins in the app (Plugins → Reload) and restart the MCP server.');
