// End-to-end check of live mode with the real app (phase 1, P1-13/P1-15):
// starts the built desktop app, connects the bundled MCP server over stdio like Claude Code does,
// and edits the open map. The app window stays open until you press Enter, so you can see the
// map and the shared undo history (History button).
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { build } from 'esbuild';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { PNG } from 'pngjs';

const root = resolve(import.meta.dirname, '../../..');
const appBinary = join(root, 'apps/desktop/src-tauri/target/release/lumencarta-desktop');
const serverBundle = join(root, 'packages/mcp/dist/server.js');
for (const [file, hint] of [
  [appBinary, 'pnpm smoke (builds the app)'],
  [serverBundle, 'pnpm build:mcp'],
]) {
  if (!existsSync(file)) {
    console.error(`live-check: ${file} is missing. Run: ${hint}`);
    process.exit(1);
  }
}

const dir = mkdtempSync(join(tmpdir(), 'lumencarta-live-check-'));
/** Files shared by the two parts (the live part's map and image). */
const shared = mkdtempSync(join(tmpdir(), 'lumencarta-live-check-shared-'));
// Phase 9 (ADR-0019): a plugin in its own plugin folder, used by the app and the MCP server.
const pluginsDir = join(dir, 'plugins');
mkdirSync(join(pluginsDir, 'lanterns'), { recursive: true });
writeFileSync(
  join(pluginsDir, 'lanterns', 'plugin.json'),
  JSON.stringify({
    id: 'lanterns',
    name: 'Lanterns',
    version: '1.0.0',
    apiVersion: 1,
    main: 'plugin.js',
    permissions: ['files.read'],
  }),
);
const bundled = await build({
  entryPoints: [join(root, 'packages/mcp/test/fixtures/plugin-src/index.ts')],
  bundle: true,
  format: 'iife',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  write: false,
  logLevel: 'silent',
});
writeFileSync(join(pluginsDir, 'lanterns', 'plugin.js'), bundled.outputFiles[0].text);
// A hostile plugin tries dynamic import() from another origin, which the prelude cannot remove;
// a local server counts what reaches it.
const reached = [];
const trap = createHttpServer((req, res) => {
  reached.push(req.url);
  res.writeHead(200, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' });
  res.end('export default 1;');
});
await new Promise((done) => trap.listen(0, '127.0.0.1', done));
const trapUrl = `http://127.0.0.1:${trap.address().port}`;
mkdirSync(join(pluginsDir, 'probe'), { recursive: true });
writeFileSync(
  join(pluginsDir, 'probe', 'plugin.json'),
  JSON.stringify({
    id: 'probe',
    name: 'Probe',
    version: '1.0.0',
    apiVersion: 1,
    main: 'plugin.js',
  }),
);
writeFileSync(
  join(pluginsDir, 'probe', 'plugin.js'),
  `(function () {
  var host = globalThis.__lumencartaHost;
  host.onMessage(function (m) {
    if (m.kind === 'describe') {
      host.send({ kind: 'result', id: m.id, ok: true, value: { apiVersion: 1, exporters: [], commands: [
        { name: 'import', title: 'Probe import', description: 'x', params: { type: 'object', properties: {} }, example: {} }] } });
    } else if (m.kind === 'run') {
      import(${JSON.stringify(`${trapUrl}/from-plugin.js`)}).then(
        function () { host.send({ kind: 'result', id: m.id, ok: false, error: { code: 'plugin_failed', message: 'import loaded' } }); },
        function (e) { host.send({ kind: 'result', id: m.id, ok: false, error: { code: 'plugin_failed', message: 'import refused: ' + e.message } }); });
    }
  });
})();`,
);
// Phase 18: a pack with see-through terrain, completely so in half of it (self-made, like the
// browser tests'), to check the colours in the real webview: WebKitGTK loads them differently.
const packsDir = join(dir, 'packs');
mkdirSync(packsDir);
const testing = join(dir, 'testing.mjs');
await build({
  entryPoints: [join(root, 'packages/ddpack/src/testing/index.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: testing,
  logLevel: 'silent',
});
const { colorPack, faintTerrain } = await import(testing);
writeFileSync(join(packsDir, 'colors.dungeondraft_pack'), colorPack());
const env = {
  ...process.env,
  LUMENCARTA_DISCOVERY_DIR: dir,
  LUMENCARTA_PLUGINS_DIR: pluginsDir,
  LUMENCARTA_PACKS_DIR: packsDir,
  // Settings of its own: the maps of this check must not get into the user's list (Q-179).
  XDG_CONFIG_HOME: join(dir, 'config'),
};
const app = spawn(appBinary, [], { env, stdio: ['ignore', 'inherit', 'inherit'] });

let failed = false;
try {
  for (let i = 0; i < 100 && !existsSync(join(dir, 'app.json')); i++) await sleep(100);
  if (!existsSync(join(dir, 'app.json')))
    throw new Error('the app did not write its discovery file within 10 s');
  await sleep(1500); // let the editor finish starting

  const client = new Client({ name: 'live-check', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({ command: 'node', args: [serverBundle], env, stderr: 'inherit' }),
  );
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const data = JSON.parse(result.content[0].text);
    console.log(
      `${result.isError ? '✗' : '✓'} ${name} ${JSON.stringify(args)} → mode=${data.mode}`,
    );
    if (result.isError || data.mode !== 'live')
      throw new Error(`${name} failed: ${result.content[0].text}`);
    return data;
  };

  await call('create_map', {
    name: 'Live check tower',
    widthCells: 16,
    heightCells: 12,
    force: true,
  });
  await call('set_map_properties', { widthCells: 20 });
  await call('add_floor', { name: 'Upper floor' });
  await call('rename_floor', {
    id: (await call('get_map_state')).map.floors[0].id,
    name: 'Cellar',
  });
  const undone = await call('undo');
  const redone = await call('redo');
  const state = await call('get_map_state');
  console.log(`  undone: ${undone.undone.join(', ')}; redone: ${redone.redone.join(', ')}`);
  console.log(`  history in the app: ${state.history.undoSteps.join(' → ')}`);
  console.log(
    `  map: "${state.map.name}", ${state.map.widthCells}×${state.map.heightCells}, floors: ${state.map.floors.map((f) => f.name).join(', ')}`,
  );

  // Phase 5: export through the app (renders the image), a room with a door on a curved wall.
  const layerId = state.map.floors[0].layers[0].id;
  await call('add_room', {
    layerId,
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
  });
  await call('place_door', { layerId, near: { x: 5, y: 2 } });
  await call('add_room', { layerId, shape: { type: 'ellipse', cx: 13, cy: 6, rx: 2, ry: 2 } });
  await call('place_door', { layerId, near: { x: 14.414, y: 7.414 } });
  const vtt = await call('export_dd2vtt', { path: join(dir, 'tower.dd2vtt'), pixelsPerGrid: 100 });
  const png = await call('export_png', { path: join(dir, 'tower.png'), pixelsPerGrid: 64 });
  const file = JSON.parse(readFileSync(join(dir, 'tower.dd2vtt'), 'utf8'));
  const image = Buffer.from(file.image, 'base64');
  if (image.subarray(1, 4).toString() !== 'PNG' || image.readUInt32BE(16) !== 2000)
    throw new Error('the dd2vtt image is not a 2000 px wide PNG');
  if (file.portals.length !== 2) throw new Error(`expected 2 portals, got ${file.portals.length}`);
  // Upright: the first room (cells 2–8 × 2–6) is drawn, its mirror image (rows 6–10) is empty.
  const decoded = PNG.sync.read(readFileSync(join(dir, 'tower.png')));
  const rgbAt = (cx, cy) => {
    const i = (Math.floor(cy * 64) * decoded.width + Math.floor(cx * 64)) * 4;
    return [...decoded.data.subarray(i, i + 3)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('');
  };
  if (rgbAt(4.5, 3.5) === '232833' || rgbAt(4.5, 8.5) !== '232833')
    throw new Error(`the PNG is not upright: room ${rgbAt(4.5, 3.5)}, mirror ${rgbAt(4.5, 8.5)}`);
  if (process.env.LUMENCARTA_LIVE_CHECK_OUT) {
    for (const name of ['tower.png', 'tower.dd2vtt'])
      copyFileSync(join(dir, name), join(process.env.LUMENCARTA_LIVE_CHECK_OUT, name));
  }
  console.log(
    `  dd2vtt: ${vtt.width}×${vtt.height} px, ${file.line_of_sight.length} walls, ${file.portals.length} doors, ${vtt.bytes} bytes; ` +
      `png: ${png.width}×${png.height} px, ${statSync(join(dir, 'tower.png')).size} bytes`,
  );
  // Phase 8: a light at night; dd2vtt carries it, bake_preview shows it through the bridge.
  await call('add_light', { layerId, x: 5 * 256, y: 4 * 256, range: 3, color: 'ffb060' });
  await call('set_lighting', { ambient: '4d4d4d' });
  await call('export_dd2vtt', { path: join(dir, 'lit.dd2vtt'), pixelsPerGrid: 50 });
  const lit = JSON.parse(readFileSync(join(dir, 'lit.dd2vtt'), 'utf8'));
  if (lit.lights.length !== 1 || lit.lights[0].color !== 'ffffb060')
    throw new Error(`expected one light in the dd2vtt, got ${JSON.stringify(lit.lights)}`);
  if (lit.environment.ambient_light !== 'ff4d4d4d')
    throw new Error(`unexpected environment ${JSON.stringify(lit.environment)}`);
  const preview = await client.callTool({ name: 'bake_preview', arguments: { maxSize: 400 } });
  const shot = preview.content.find((c) => c.type === 'image');
  if (preview.isError || !shot) throw new Error(`bake_preview failed: ${preview.content[0].text}`);
  const pic = PNG.sync.read(Buffer.from(shot.data, 'base64'));
  const lum = (cx, cy) => {
    const i = (Math.floor(cy * 20) * pic.width + Math.floor(cx * 20)) * 4;
    return pic.data[i] + pic.data[i + 1] + pic.data[i + 2];
  };
  if (pic.width !== 400 || lum(5, 4) <= lum(18, 11))
    throw new Error(
      `bake_preview: ${pic.width} px wide, light ${lum(5, 4)} vs dark ${lum(18, 11)}`,
    );
  console.log(
    `✓ bake_preview → ${pic.width}×${pic.height} px; at the light ${lum(5, 4)}, in the dark ${lum(18, 11)}`,
  );
  // Phase 9: a plugin command runs in the app's Web Worker (under the app's CSP), an exporter
  // writes its file, and file access without the user's permission is refused.
  const lantern = await call('lanterns_add_lantern', { layerId, x: 13 * 256, y: 6 * 256 });
  if (lantern.step !== 'Add lantern')
    throw new Error(`plugin command: unexpected result ${JSON.stringify(lantern)}`);
  await call('lanterns_layer_list', { path: join(dir, 'layers.txt') });
  if (!readFileSync(join(dir, 'layers.txt'), 'utf8').startsWith('Main'))
    throw new Error(`plugin export: ${readFileSync(join(dir, 'layers.txt'), 'utf8')}`);
  writeFileSync(join(dir, 'lantern.txt'), '256,256');
  const denied = await client.callTool({
    name: 'lanterns_lantern_from_file',
    arguments: { layerId, path: join(dir, 'lantern.txt') },
  });
  if (!denied.isError || !denied.content[0].text.includes('permission_denied'))
    throw new Error(`plugin file access was not refused: ${denied.content[0].text}`);
  console.log('✓ plugin: command in the app worker, export written, file access refused');
  const probe = await client.callTool({ name: 'probe_import', arguments: {} });
  if (!probe.content[0].text.includes('import refused') || reached.length > 0)
    throw new Error(
      `a plugin imported code from another origin: ${probe.content[0].text}; requests: ${reached.join(', ')}`,
    );
  console.log('✓ plugin: import() from another origin is refused (no request reached the server)');
  // Phase 18: terrain shows the stored colours of its textures, also where they are see-through.
  const before18 = (await call('get_map_state')).map;
  await call('save_map', { path: join(dir, 'before-18.lumencarta') });
  await call('create_map', { name: 'Terrain', widthCells: 2, heightCells: 2, force: true });
  const small = (await call('get_map_state')).map.floors[0];
  await call('set_terrain_slot', {
    layerId: small.layers[0].id,
    slot: 1,
    texture: { pack: 'color001', path: 'textures/terrain/faint.png' },
  });
  await call('export_png', { path: join(dir, 'terrain.png'), pixelsPerGrid: 256 });
  const ground = PNG.sync.read(readFileSync(join(dir, 'terrain.png')));
  const stored = faintTerrain();
  let off = 0;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++)
      for (let k = 0; k < 3; k++)
        off = Math.max(
          off,
          Math.abs(ground.data[(y * ground.width + x) * 4 + k] - stored[(y * 64 + x) * 4 + k]),
        );
  if (off > 1) throw new Error(`see-through terrain is drawn up to ${off} levels off`);
  console.log(`✓ see-through terrain keeps its stored colours (at most ${off} off)`);
  // A tracing image: its file is read by the app, and the preview shows it alone.
  writeFileSync(
    join(dir, 'scan.png'),
    PNG.sync.write(
      Object.assign(new PNG({ width: 200, height: 200 }), {
        data: Buffer.alloc(160000, Buffer.from([200, 100, 50, 255])),
      }),
    ),
  );
  const scan = await call('set_tracing_image', { floorId: small.id, path: join(dir, 'scan.png') });
  if (scan.picture?.pixelsPerCell !== 100)
    throw new Error(`set_tracing_image: ${JSON.stringify(scan)}`);
  const alone = await client.callTool({
    name: 'render_preview',
    arguments: { maxSize: 64, tracing: 'only' },
  });
  const drawn = alone.content.find((c) => c.type === 'image');
  if (!drawn) throw new Error(`render_preview with the tracing image: ${alone.content[0].text}`);
  const pixel = [...PNG.sync.read(Buffer.from(drawn.data, 'base64')).data.subarray(0, 3)];
  if (pixel.some((v, k) => Math.abs(v - [200, 100, 50][k]) > 2))
    throw new Error(`the tracing image is drawn as ${pixel}`);
  console.log('✓ tracing image: read by the app and shown in the preview');
  await call('open_map', { path: join(dir, 'before-18.lumencarta'), force: true });
  if ((await call('get_map_state')).map.name !== before18.name)
    throw new Error('the map before the phase 18 checks did not come back');
  // The same map is exported again without the editor below; both images must be equal.
  await call('save_map', { path: join(shared, 'lit.lumencarta') });
  await call('export_png', { path: join(shared, 'lit-live.png'), pixelsPerGrid: 48 });

  // Frame traces (phase 16, ADR-0025): scripted strokes on a small and a large map, through the
  // same stroke code as the mouse. The numbers go into docs/behavior/perf-brushes.md.
  const measured = [];
  for (const size of [40, 100]) {
    await call('create_map', {
      name: `Brushes ${size}`,
      widthCells: size,
      heightCells: size,
      force: true,
    });
    const across = [
      { x: 2, y: 2 },
      { x: size - 2, y: size * 0.6 },
      { x: size * 0.3, y: size - 2 },
    ];
    for (const tool of ['terrain', 'mood']) {
      const result = await call('measure_stroke', {
        tool,
        points: across,
        size: 3,
        ...(tool === 'terrain' && { slot: 2 }),
      });
      if (!result.trace || result.trace.frames < 100)
        throw new Error(`measure_stroke ${tool} gave no trace: ${JSON.stringify(result)}`);
      measured.push({ ...result.trace, commitMs: result.commitMs });
    }
  }
  // A recording (ADR-0025) replays in the live app: the file goes through read_map_file.
  const saved = JSON.parse(readFileSync(join(shared, 'lit.lumencarta'), 'utf8'));
  const recording = {
    format: 'lumencarta-recording',
    version: 1,
    app: 'live-check',
    started: new Date().toISOString(),
    map: saved,
    steps: [{ do: { type: 'map.setProperties', params: { name: 'Replayed' } } }],
    end: { ...saved, map: { ...saved.map, name: 'Replayed' } },
  };
  writeFileSync(join(dir, 'bug.lcrec'), JSON.stringify(recording));
  const replayed = await call('replay_recording', { path: join(dir, 'bug.lcrec'), force: true });
  if (replayed.steps !== 1 || replayed.matches !== true)
    throw new Error(`replay_recording: ${JSON.stringify(replayed)}`);
  console.log('✓ replay_recording in the live app: 1 step, the same map as recorded');
  const traces = await call('get_frame_trace', { clear: true });
  if (traces.gestures.length < 4) throw new Error('get_frame_trace kept fewer than 4 gestures');
  for (const t of measured)
    console.log(
      `✓ frame trace ${t.tool} ${t.map}: ${t.frames} frames, interval mean ${t.interval.meanMs} / p95 ${t.interval.p95Ms} / worst ${t.interval.worstMs} ms, ` +
        `work mean ${t.work.meanMs} / p95 ${t.work.p95Ms} / worst ${t.work.worstMs} ms, commit ${t.commitMs} ms`,
    );
  await client.close();

  if (process.stdin.isTTY && !process.env.CI) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    await rl.question(
      '\nThe app shows the same map and history (click "History"). Press Enter to close it… ',
    );
    rl.close();
  }
  console.log('live-check (app running): ok');
} catch (error) {
  failed = true;
  console.error(`live-check: FAILED – ${error.message}`);
} finally {
  trap.close();
  app.kill('SIGTERM');
  await sleep(300);
  rmSync(dir, { recursive: true, force: true });
}

// Phase 9 (ADR-0017): without a running editor, previews and exports render in the hidden app,
// which the MCP server starts itself.
if (!failed) {
  const empty = mkdtempSync(join(tmpdir(), 'lumencarta-live-check-headless-'));
  const headlessEnv = {
    ...process.env,
    LUMENCARTA_DISCOVERY_DIR: empty,
    LUMENCARTA_APP: appBinary,
  };
  const client = new Client({ name: 'live-check-headless', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: 'node',
        args: [serverBundle],
        env: headlessEnv,
        stderr: 'inherit',
      }),
    );
    const call = async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const data = JSON.parse(result.content[0].text);
      console.log(`${result.isError ? '✗' : '✓'} ${name} → mode=${data.mode}`);
      if (result.isError || data.mode !== 'headless')
        throw new Error(`${name} failed: ${result.content[0].text}`);
      return { data, content: result.content };
    };
    await call('create_map', { name: 'Headless', widthCells: 10, heightCells: 6, force: true });
    const layerId = (await call('get_map_state')).data.map.floors[0].layers[0].id;
    await call('add_room', {
      layerId,
      shape: { type: 'rectangle', x: 1, y: 1, width: 5, height: 4 },
    });
    await call('add_light', { layerId, x: 3.5 * 256, y: 3 * 256, range: 3, color: 'ffb060' });
    await call('set_lighting', { ambient: '4d4d4d' });
    const started = Date.now();
    const { content } = await call('render_preview', { maxSize: 500 });
    const shot = content.find((c) => c.type === 'image');
    const pic = PNG.sync.read(Buffer.from(shot.data, 'base64'));
    const lum = (cx, cy) => {
      const i = (Math.floor(cy * 50) * pic.width + Math.floor(cx * 50)) * 4;
      return pic.data[i] + pic.data[i + 1] + pic.data[i + 2];
    };
    if (pic.width !== 500 || pic.height !== 300 || lum(3.5, 3) <= lum(8.5, 5))
      throw new Error(
        `headless preview: ${pic.width}×${pic.height}, lit ${lum(3.5, 3)}, dark ${lum(8.5, 5)}`,
      );
    console.log(`  first headless preview took ${Date.now() - started} ms (starts the hidden app)`);
    const t = Date.now();
    await call('render_preview', { maxSize: 200, region: { x: 1, y: 1, width: 5, height: 4 } });
    console.log(`  second preview took ${Date.now() - t} ms`);
    const out = join(empty, 'headless.png');
    await call('export_png', { path: out, pixelsPerGrid: 64 });
    const png = PNG.sync.read(readFileSync(out));
    if (png.width !== 640 || png.height !== 384)
      throw new Error(`headless export is ${png.width}×${png.height}`);
    // Phase 12: a building with two floors as one Foundry scene package (.lcscene, ADR-0020),
    // written by the app's Rust writer: scene.json and one WebP per floor, the upper with alpha.
    await call('add_floor', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
    await call('add_connection', { layerId, x: 4, y: 2, width: 1, height: 2, toFloor: 'up' });
    await call('add_room', {
      layerId: 'up-main',
      shape: { type: 'rectangle', x: 1, y: 1, width: 5, height: 4 },
    });
    await call('add_opening', {
      layerId: 'up-main',
      shape: { type: 'rectangle', x: 4, y: 2, width: 1, height: 2 },
    });
    const scenePath = join(empty, 'tower.lcscene');
    const sceneResult = await call('export_foundry_scene', { path: scenePath, pixelsPerGrid: 32 });
    if (sceneResult.isError)
      throw new Error(`export_foundry_scene: ${JSON.stringify(sceneResult.data)}`);
    const zip = readFileSync(scenePath);
    const entries = new Map();
    for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
      const size = zip.readUInt32LE(at + 18);
      const nameLength = zip.readUInt16LE(at + 26);
      const name = zip.subarray(at + 30, at + 30 + nameLength).toString();
      entries.set(name, zip.subarray(at + 30 + nameLength, at + 30 + nameLength + size));
      at += 30 + nameLength + size;
    }
    const sceneJson = JSON.parse(entries.get('scene.json')?.toString() ?? '{}');
    const webp = (name) => {
      const b = entries.get(name);
      return b && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
    };
    // Lossless WebP: the alpha flag is bit 4 of the byte after the VP8L signature's 4 bytes.
    const hasAlpha = (name) => {
      const b = entries.get(name);
      return b ? ((b[24] ?? 0) >> 4) & 1 : -1;
    };
    if (
      [...entries.keys()].join() !== 'scene.json,levels/0.webp,levels/1.webp' ||
      sceneJson.format !== 'lumencarta-scene' ||
      sceneJson.scene.levels.length !== 2 ||
      !webp('levels/0.webp') ||
      !webp('levels/1.webp') ||
      hasAlpha('levels/1.webp') !== 1 ||
      existsSync(`${scenePath}.level-0.webp`)
    )
      throw new Error(
        `scene package: ${[...entries.keys()].join()}, alpha ${hasAlpha('levels/1.webp')}, ${JSON.stringify(sceneJson).slice(0, 200)}`,
      );
    console.log(
      `✓ export_foundry_scene → ${sceneJson.scene.levels.length} levels, ${sceneJson.scene.walls.length} walls, ${sceneJson.scene.regions.length} regions, upper floor with alpha`,
    );
    // The live part's map, exported without the editor: identical pixels.
    await call('open_map', { path: join(shared, 'lit.lumencarta'), force: true });
    await call('export_png', { path: join(shared, 'lit-headless.png'), pixelsPerGrid: 48 });
    const a = PNG.sync.read(readFileSync(join(shared, 'lit-live.png')));
    const b = PNG.sync.read(readFileSync(join(shared, 'lit-headless.png')));
    let differing = 0;
    for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) differing++;
    if (a.width !== b.width || a.height !== b.height || differing > 0)
      throw new Error(`the image without the editor differs: ${differing} bytes`);
    console.log(`  same map with and without the editor: ${a.width}×${a.height} px, identical`);
    console.log('live-check (without the editor): ok');
  } catch (error) {
    failed = true;
    console.error(`live-check (without the editor): FAILED – ${error.message}`);
  } finally {
    await client.close();
    rmSync(empty, { recursive: true, force: true });
    rmSync(shared, { recursive: true, force: true });
  }
}
if (!failed) console.log('live-check: ok');
process.exit(failed ? 1 : 0);
