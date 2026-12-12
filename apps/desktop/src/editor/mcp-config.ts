/**
 * The lines that connect Claude to Lumencarta's MCP server (R-04), shown in Settings with the
 * path where the app installed the server.
 */
export interface ClaudeConfig {
  /** For Claude Code: a command to run in a terminal. */
  readonly claudeCode: string;
  /** For Claude Desktop: the entry for `claude_desktop_config.json`. */
  readonly claudeDesktop: string;
}

export function claudeConfig(serverPath: string): ClaudeConfig {
  return {
    // A double-quoted argument: spaces and Windows backslashes stay as they are.
    // `--scope user`: in every folder; the default is the folder the command runs in only.
    claudeCode: `claude mcp add --scope user lumencarta -- node "${serverPath.replaceAll('"', '\\"')}"`,
    claudeDesktop: JSON.stringify(
      { mcpServers: { lumencarta: { command: 'node', args: [serverPath] } } },
      null,
      2,
    ),
  };
}

/** Where the app installed the MCP server, as the desktop shell reports it. */
export interface McpServerInfo {
  readonly server: string | null;
  readonly problem: string | null;
}
