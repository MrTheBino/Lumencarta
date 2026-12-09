// Fails if purchased packs or oversized files are tracked by git. Part of `pnpm lint`.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { findViolations } from './repo-file-rules.mjs';

const tracked = execFileSync('git', [
  'ls-files',
  '-z',
  '--cached',
  '--others',
  '--exclude-standard',
])
  .toString('utf8')
  .split('\0')
  .filter((p) => p.length > 0 && existsSync(p));

const problems = findViolations(tracked.map((path) => ({ path, size: statSync(path).size })));
if (problems.length > 0) {
  console.error(['Repository file check failed:', ...problems.map((p) => `  - ${p}`)].join('\n'));
  process.exit(1);
}
