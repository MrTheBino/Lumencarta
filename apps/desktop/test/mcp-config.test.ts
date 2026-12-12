import { describe, expect, it } from 'vitest';
import { claudeConfig } from '../src/editor/mcp-config';

describe('claudeConfig (R-04)', () => {
  it('gives the Claude Code command and the Claude Desktop entry for the installed server', () => {
    const c = claudeConfig('/home/ann/.config/lumencarta/mcp/server.js');
    expect(c.claudeCode).toBe(
      'claude mcp add --scope user lumencarta -- node "/home/ann/.config/lumencarta/mcp/server.js"',
    );
    expect(JSON.parse(c.claudeDesktop)).toEqual({
      mcpServers: {
        lumencarta: { command: 'node', args: ['/home/ann/.config/lumencarta/mcp/server.js'] },
      },
    });
  });

  it('keeps spaces and Windows backslashes; JSON escapes them', () => {
    const path = 'C:\\Users\\Ann Lee\\.config\\lumencarta\\mcp\\server.js';
    const c = claudeConfig(path);
    expect(c.claudeCode).toBe(`claude mcp add --scope user lumencarta -- node "${path}"`);
    expect(c.claudeDesktop).toContain('C:\\\\Users\\\\Ann Lee');
    expect(
      (JSON.parse(c.claudeDesktop) as { mcpServers: { lumencarta: { args: string[] } } }).mcpServers
        .lumencarta.args,
    ).toEqual([path]);
  });
});
