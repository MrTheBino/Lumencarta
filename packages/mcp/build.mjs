// Bundles the MCP server into one file that runs with plain Node (no TypeScript toolchain).
import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  banner: {
    // Some bundled CommonJS dependencies call require(); provide it in the ESM bundle.
    js: "#!/usr/bin/env node\nimport { createRequire as __lcRequire } from 'node:module'; const require = __lcRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
console.log('Built packages/mcp/dist/server.js');
