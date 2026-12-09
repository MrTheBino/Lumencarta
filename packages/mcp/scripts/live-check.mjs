// End-to-end check of live mode with the real app (phase 1, P1-13/P1-15):
// starts the built desktop app, connects the bundled MCP server over stdio like Claude Code does,
// and edits the open map. The app window stays open until you press Enter, so you can see the
// map and the shared undo history (History button).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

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
const env = { ...process.env, LUMENCARTA_DISCOVERY_DIR: dir };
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
  await client.close();

  if (process.stdin.isTTY && !process.env.CI) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    await rl.question(
      '\nThe app shows the same map and history (click "History"). Press Enter to close it… ',
    );
    rl.close();
  }
  console.log('live-check: ok');
} catch (error) {
  failed = true;
  console.error(`live-check: FAILED – ${error.message}`);
} finally {
  app.kill('SIGTERM');
  await sleep(300);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
