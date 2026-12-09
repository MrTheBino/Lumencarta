// Runs tests against real DungeonDraft packs. Local only, never in public CI.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';

const dir = process.env.LUMENCARTA_PACKS_DIR;
if (!dir) {
  console.log(
    'test:packs skipped: LUMENCARTA_PACKS_DIR is not set.\n' +
      'Set it to the folder that holds your .dungeondraft_pack files, for example:\n' +
      '  LUMENCARTA_PACKS_DIR=~/dungeondraft/packs pnpm test:packs',
  );
  process.exit(0);
}
if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`test:packs failed: LUMENCARTA_PACKS_DIR is not a folder: ${dir}`);
  process.exit(1);
}
if (process.env.CI) {
  console.error('test:packs must not run in CI: purchased packs never go into CI.');
  process.exit(1);
}
const result = spawnSync('pnpm', ['exec', 'vitest', 'run', '--config', 'vitest.packs.config.ts'], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
