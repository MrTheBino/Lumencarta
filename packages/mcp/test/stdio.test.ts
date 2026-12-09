import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { describe, expect, it } from 'vitest';

const packageDir = fileURLToPath(new URL('..', import.meta.url));

describe('bundled server over stdio (as Claude Code starts it)', () => {
  it('starts, lists tools and answers get_map_state', async () => {
    execFileSync('node', ['build.mjs'], { cwd: packageDir });
    const client = new Client({ name: 'stdio-test', version: '1.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: 'node',
        args: ['dist/server.js'],
        cwd: packageDir,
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
  }, 30_000);
});
