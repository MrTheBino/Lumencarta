// Bundles the lumencarta-pack command into one file that runs with plain Node.
import { build } from 'esbuild';

await build({
  entryPoints: ['cli/lumencarta-pack.ts'],
  outfile: 'dist/lumencarta-pack.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'warning',
});
