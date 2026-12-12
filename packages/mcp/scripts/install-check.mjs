// The fresh-install check (R-06, Q-145): plays the first use of an installed Lumencarta with an
// empty user folder and only what the package brought along.
//   1. First start without settings: the app renders its first frame.
//   2. The pack folder is set (a self-made mini pack): the app loads the pack.
//   3. The MCP server the app installed, started from its fixed place, finds the app, builds a
//      map with an asset from the pack and exports it as PNG and dd2vtt through the app.
// Usage: pnpm install-check <path of the installed app>
// CI runs it on Linux, Windows and macOS after installing the built packages.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { build } from 'esbuild';
import { PNG } from 'pngjs';

const app = process.argv[2] ? resolve(process.argv[2]) : null;
if (!app || !existsSync(app)) {
  console.error(`install-check: no app at ${app ?? '(no path given)'}`);
  console.error('Usage: pnpm install-check <path of the installed app>');
  process.exit(1);
}

function check(ok, what, detail = '') {
  if (!ok) throw new Error(`${what}${detail ? `: ${detail}` : ''}`);
  console.log(`install-check: ok – ${what}`);
}

const dir = mkdtempSync(join(tmpdir(), 'lumencarta-install-check-'));
const config = join(dir, 'config');
const packs = join(dir, 'packs');
const out = join(dir, 'out');
for (const d of [config, packs, out, join(dir, 'discovery')]) mkdirSync(d, { recursive: true });

// A new user's environment: own settings, cache and discovery folder, no LUMENCARTA_ overrides.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('LUMENCARTA_')),
);
Object.assign(env, {
  XDG_CONFIG_HOME: config,
  XDG_CACHE_HOME: join(dir, 'cache'),
  LUMENCARTA_DISCOVERY_DIR: join(dir, 'discovery'),
});

/** Starts the app until its first frame; returns what it printed. */
function start(label) {
  const r = spawnSync(app, [], {
    env: { ...env, LUMENCARTA_SMOKE: '1' },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.error || r.status !== 0) console.error(text);
  check(
    !r.error && r.status === 0,
    label,
    r.error ? r.error.message : `exit code ${String(r.status)}, signal ${String(r.signal)}`,
  );
  return text;
}

let client;
try {
  start('the first start without settings renders its first frame');
  const server = join(config, 'lumencarta', 'mcp', 'server.js');
  check(existsSync(server), 'the app installed its MCP server', server);

  // The mini pack of the tests, written like a downloaded pack.
  const bundled = await build({
    stdin: {
      contents: "export { miniPack } from '@lumencarta/ddpack/testing';",
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const helper = join(dir, 'mini-pack.mjs');
  writeFileSync(helper, bundled.outputFiles[0].text);
  const { miniPack } = await import(pathToFileURL(helper).href);
  writeFileSync(join(packs, 'mini.dungeondraft_pack'), miniPack());
  // What choosing the folder in Settings writes.
  writeFileSync(join(config, 'lumencarta', 'settings.json'), JSON.stringify({ packsDir: packs }));
  const log = start('the second start, with the pack folder set');
  check(/\[packs\] 1 files: 1 loaded/.test(log), 'the app loads the pack', log.slice(0, 2000));

  client = new Client({ name: 'install-check', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [server],
    env,
    cwd: dir,
    stderr: 'inherit',
  });
  await client.connect(transport);
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 });
    const text = r.content.find((c) => c.type === 'text')?.text ?? '';
    if (r.isError) throw new Error(`${name}: ${text}`);
    return JSON.parse(text);
  };
  await call('create_map', { name: 'Fresh install', widthCells: 10, heightCells: 8 });
  const { map } = await call('get_map_state');
  const layerId = map.floors[0].layers[0].id;
  await call('add_room', {
    layerId,
    shape: { type: 'rectangle', x: 1, y: 1, width: 8, height: 6 },
  });
  const found = await call('search_assets', { query: 'crate' });
  const { pack, path } = found.items[0];
  await call('place_asset', { layerId, pack, path, x: 5 * 256, y: 4 * 256 });
  check(true, 'Claude builds a map with an asset from the pack');

  const png = join(out, 'map.png');
  await call('export_png', { path: png, pixelsPerGrid: 64 });
  const image = PNG.sync.read(readFileSync(png));
  check(
    image.width === 640 && image.height === 512,
    'the PNG export has the map’s size',
    `${String(image.width)}×${String(image.height)}`,
  );
  // Beside the crate's diagonal: its own colour, so the installed app drew the pack's image.
  const i = (Math.round(3.8 * 64) * image.width + Math.round(5.2 * 64)) * 4;
  const rgb = [...image.data.subarray(i, i + 3)];
  check(
    [196, 140, 72].every((c, k) => Math.abs(c - rgb[k]) <= 3),
    'the exported image shows the asset',
    `rgb ${rgb.join(',')}`,
  );

  const vtt = join(out, 'map.dd2vtt');
  await call('export_dd2vtt', { path: vtt, pixelsPerGrid: 64 });
  const scene = JSON.parse(readFileSync(vtt, 'utf8'));
  check(
    scene.resolution.map_size.x === 10 && scene.line_of_sight.length > 0 && scene.image.length > 0,
    'the dd2vtt export has the map’s size, walls and image',
  );
  console.log('install-check: ok – a fresh install loads packs, builds a map and exports it');
} catch (error) {
  console.error(
    `install-check: FAILED – ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  await client?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
