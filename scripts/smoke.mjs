// Builds the desktop app (release, no installers) and launches it in smoke mode:
// the app must render its first frame, close its window the way File → Quit does, and exit
// with code 0 within the timeout.
// Linux-first: this is the local equivalent of the CI launch check.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: 'inherit', ...opts });

const build = run('pnpm', ['--filter', '@lumencarta/desktop', 'tauri', 'build', '--no-bundle']);
if (build.status !== 0) process.exit(build.status ?? 1);

const exe =
  process.platform === 'win32'
    ? 'apps/desktop/src-tauri/target/release/lumencarta-desktop.exe'
    : 'apps/desktop/src-tauri/target/release/lumencarta-desktop';
if (!existsSync(exe)) {
  console.error(`smoke: built app not found at ${exe}`);
  process.exit(1);
}

const result = run(exe, [], {
  env: { ...process.env, LUMENCARTA_SMOKE: '1' },
  timeout: 60_000,
});
if (result.error) {
  console.error(
    `smoke: the app did not render its first frame and close its window within 60 s (${result.error.message})`,
  );
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`smoke: the app exited with code ${result.status}`);
  process.exit(1);
}
console.log('smoke: ok – the app started, rendered its first frame and closed its window');
