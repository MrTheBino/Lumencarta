import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  getDefaultEnvironment,
  StdioClientTransport,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import { describe, expect, it } from 'vitest';

const packageDir = fileURLToPath(new URL('..', import.meta.url));

describe('bundled server over stdio (as Claude Code starts it)', () => {
  it('starts, lists tools and answers get_map_state', async () => {
    execFileSync('node', ['build.mjs'], { cwd: packageDir });
    // Its own empty discovery folder: the test must never reach a Lumencarta app that happens to
    // run on this machine (the maintainer's open map).
    const discovery = mkdtempSync(join(tmpdir(), 'lumencarta-stdio-test-'));
    const client = new Client({ name: 'stdio-test', version: '1.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: 'node',
        args: ['dist/server.js'],
        cwd: packageDir,
        env: { ...getDefaultEnvironment(), LUMENCARTA_DISCOVERY_DIR: discovery },
        stderr: 'ignore',
      }),
    );
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('create_map');
    const result = (await client.callTool({ name: 'get_map_state', arguments: {} })) as {
      content: { text: string }[];
    };
    expect(JSON.parse(result.content[0]?.text ?? '{}')).toMatchObject({
      mode: 'headless',
      ok: true,
      map: { name: 'Untitled map' },
    });
    await client.close();
    rmSync(discovery, { recursive: true, force: true });
  }, 30_000);
});
