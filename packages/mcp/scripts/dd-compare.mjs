// Local only: compares Lumencarta's rendering of a DungeonDraft map with DungeonDraft's own PNG
// export, per layer (CLAUDE.md). Reads <name>.dungeondraft_map with the internal reader (a
// measuring tool: the app and MCP cannot import DungeonDraft maps, Q-074), opens the result in the
// built app over the live MCP bridge, exports a PNG at the same resolution and compares terrain
// and paths.
// With <name>_ohne.png (DungeonDraft's export without baked light) it also compares the light
// layer alone: the factor lit / unlit per pixel, ours against DungeonDraft's.
// Needs: pnpm smoke, pnpm build:mcp, the pack folder set in the app, and
//   LUMENCARTA_DD_SAMPLES=<folder with <name>.dungeondraft_map and <name>.png> node … <name>
import { spawn } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { PNG } from 'pngjs';

const name = process.argv[2] ?? 'beispiel_terrain2';
const samples = process.env.LUMENCARTA_DD_SAMPLES;
if (!samples) {
  console.error(
    'dd-compare: set LUMENCARTA_DD_SAMPLES to the folder with the DungeonDraft samples.',
  );
  process.exit(1);
}
const root = resolve(import.meta.dirname, '../../..');
const appBinary = join(root, 'apps/desktop/src-tauri/target/release/lumencarta-desktop');
const serverBundle = join(root, 'packages/mcp/dist/server.js');
const dir = mkdtempSync(join(tmpdir(), 'lumencarta-dd-compare-'));
const env = { ...process.env, LUMENCARTA_DISCOVERY_DIR: dir };
const app = spawn(appBinary, [], { env, stdio: ['ignore', 'ignore', 'inherit'] });

/** The internal DungeonDraft map reader and the map writer, bundled for this script. */
async function loadReader() {
  const reader = join(root, 'packages/export/src/import/dungeondraft-map.ts');
  const core = join(root, 'packages/core/src/index.ts');
  const result = await build({
    stdin: {
      contents: `export { importDungeondraftMap } from ${JSON.stringify(reader)};
export { randomIdGenerator, serializeMap } from ${JSON.stringify(core)};`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const file = join(dir, 'dd-reader.mjs');
  writeFileSync(file, result.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}

const BLOCK = 16;
/** Mean colour per 16 × 16 block, skipping pixels within 3 px of grid lines (DungeonDraft draws its grid). */
function blocks(png, cell) {
  const w = Math.floor(png.width / BLOCK);
  const h = Math.floor(png.height / BLOCK);
  const out = new Float64Array(w * h * 3);
  for (let by = 0; by < h; by++)
    for (let bx = 0; bx < w; bx++) {
      let n = 0;
      const sum = [0, 0, 0];
      for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) {
        if (Math.min(y % cell, cell - (y % cell)) <= 3) continue;
        for (let x = bx * BLOCK; x < (bx + 1) * BLOCK; x++) {
          if (Math.min(x % cell, cell - (x % cell)) <= 3) continue;
          const i = (y * png.width + x) * 4;
          for (let k = 0; k < 3; k++) sum[k] += png.data[i + k];
          n++;
        }
      }
      for (let k = 0; k < 3; k++) out[(by * w + bx) * 3 + k] = n ? sum[k] / n : 0;
    }
  return { w, h, data: out };
}

/**
 * The light layer alone: per pixel and channel the factor lit / unlit, ours against DungeonDraft's,
 * where both unlit images are bright enough for a stable ratio (every second pixel). Reports the
 * factor difference and how many pixels are lit in one image but not in the other (shadow shapes).
 */
function compareLight(oursLit, oursUnlit, ddLit, ddUnlit) {
  const diffs = [];
  let litOnlyOurs = 0;
  let litOnlyDd = 0;
  let lit = 0;
  for (let y = 0; y < oursLit.height; y += 2)
    for (let x = 0; x < oursLit.width; x += 2) {
      const i = (y * oursLit.width + x) * 4;
      let d = 0;
      let fo = 0;
      let fd = 0;
      let ok = true;
      for (let k = 0; k < 3; k++) {
        const uo = oursUnlit.data[i + k];
        const ud = ddUnlit.data[i + k];
        if (uo < 24 || ud < 24 || oursLit.data[i + k] >= 254 || ddLit.data[i + k] >= 254) {
          ok = false;
          break;
        }
        const a = oursLit.data[i + k] / uo;
        const b = ddLit.data[i + k] / ud;
        d += Math.abs(a - b) / 3;
        fo = Math.max(fo, a);
        fd = Math.max(fd, b);
      }
      if (!ok) continue;
      const oursOn = fo > 1.03;
      const ddOn = fd > 1.03;
      if (oursOn || ddOn) {
        lit++;
        diffs.push(d);
        if (oursOn && !ddOn) litOnlyOurs++;
        if (ddOn && !oursOn) litOnlyDd++;
      }
    }
  diffs.sort((p, q) => p - q);
  const q = (p) =>
    (diffs[Math.min(diffs.length - 1, Math.floor(p * diffs.length))] ?? 0).toFixed(3);
  const mean = (diffs.reduce((sum, v) => sum + v, 0) / Math.max(1, diffs.length)).toFixed(3);
  console.log(
    `light layer: factor lit/unlit, ${lit} lit sample pixels: |ours − DungeonDraft| mean ${mean}, p50 ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}; ` +
      `lit only in ours ${((litOnlyOurs / Math.max(1, lit)) * 100).toFixed(2)} %, only in DungeonDraft ${((litOnlyDd / Math.max(1, lit)) * 100).toFixed(2)} %`,
  );
}

let failed = false;
try {
  for (let i = 0; i < 100 && !existsSync(join(dir, 'app.json')); i++) await sleep(100);
  await sleep(2500); // packs load
  const client = new Client({ name: 'dd-compare', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({ command: 'node', args: [serverBundle], env, stderr: 'inherit' }),
  );
  const call = async (tool, args) => {
    const r = await client.callTool({ name: tool, arguments: args });
    const data = JSON.parse(r.content[0].text);
    if (r.isError || data.ok === false) throw new Error(`${tool}: ${r.content[0].text}`);
    return data;
  };
  const { importDungeondraftMap, randomIdGenerator, serializeMap } = await loadReader();
  const { map, warnings } = importDungeondraftMap(
    readFileSync(join(samples, `${name}.dungeondraft_map`), 'utf8'),
    { name, ids: randomIdGenerator },
  );
  const mapFile = join(dir, `${name}.lumencarta`);
  writeFileSync(mapFile, serializeMap(map));
  await call('open_map', { path: mapFile, force: true });
  console.log(`read ${name}; warnings:\n  ${warnings.join('\n  ') || '(none)'}`);
  const out = join(dir, `${name}.png`);
  await call('export_png', { path: out, pixelsPerGrid: 256, grid: false });
  const unlitTheirs = join(samples, `${name}_ohne.png`);
  const unlitOurs = join(dir, `${name}-unlit.png`);
  const lightLayer = existsSync(unlitTheirs);
  if (lightLayer)
    await call('export_png', { path: unlitOurs, pixelsPerGrid: 256, grid: false, light: false });
  await client.close();
  if (lightLayer) {
    compareLight(
      PNG.sync.read(readFileSync(out)),
      PNG.sync.read(readFileSync(unlitOurs)),
      PNG.sync.read(readFileSync(join(samples, `${name}.png`))),
      PNG.sync.read(readFileSync(unlitTheirs)),
    );
    if (process.env.LUMENCARTA_DD_COMPARE_OUT)
      copyFileSync(
        unlitOurs,
        join(process.env.LUMENCARTA_DD_COMPARE_OUT, `${name}-lumencarta-unlit.png`),
      );
  }

  if (process.env.LUMENCARTA_DD_COMPARE_OUT)
    copyFileSync(out, join(process.env.LUMENCARTA_DD_COMPARE_OUT, `${name}-lumencarta.png`));
  const ours = PNG.sync.read(readFileSync(out));
  const theirs = PNG.sync.read(readFileSync(join(samples, `${name}.png`)));
  if (ours.width !== theirs.width || ours.height !== theirs.height)
    throw new Error(
      `size differs: ours ${ours.width}×${ours.height}, DungeonDraft ${theirs.width}×${theirs.height}`,
    );
  const a = blocks(ours, 256);
  const b = blocks(theirs, 256);
  const diffs = [];
  for (let i = 0; i < a.w * a.h; i++) {
    let d = 0;
    for (let k = 0; k < 3; k++) d += Math.abs(a.data[i * 3 + k] - b.data[i * 3 + k]);
    diffs.push(d / 3);
  }
  const sorted = [...diffs].sort((x, y) => x - y);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].toFixed(2);
  const mean = (diffs.reduce((s, d) => s + d, 0) / diffs.length).toFixed(2);
  console.log(
    `block colour difference (0–255), ${diffs.length} blocks of ${BLOCK} px: mean ${mean}, p50 ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}, max ${q(1)}`,
  );
  const worst = diffs
    .map((d, i) => ({ d, x: (i % a.w) * BLOCK, y: Math.floor(i / a.w) * BLOCK }))
    .sort((p, r) => r.d - p.d)
    .slice(0, 8)
    .map((p) => `(${p.x},${p.y}) ${p.d.toFixed(1)}`);
  console.log(`worst blocks: ${worst.join('; ')}`);
} catch (error) {
  failed = true;
  console.error(`dd-compare: FAILED – ${error.message}`);
} finally {
  app.kill('SIGTERM');
  await sleep(300);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
