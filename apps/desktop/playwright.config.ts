import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Screenshot tests run the Vite-served frontend in headless Chromium with software WebGL
 * (SwiftShader), so the output does not depend on the GPU. One reference set for all systems
 * (decision Q-001). References in e2e/__reference__/ change only with maintainer approval.
 */
export default defineConfig({
  testDir: 'e2e',
  snapshotPathTemplate: '{testDir}/__reference__/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  // Six browsers at a time: the default (half the cores) overloads the machine with software
  // rendering and single tests time out; six take as long in total (Q-107). The CI runner has
  // 4 cores and is at times much slower: two browsers there (Q-129, Q-131).
  workers: process.env['CI'] ? 2 : 6,
  // A missing reference fails instead of being written: references need the maintainer's approval.
  // Candidates are made on purpose with --update-snapshots=missing (or =all) and moved out.
  updateSnapshots: 'none',
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  expect: {
    // Waiting for two equal screenshots can take longer than 5 s under full parallel load with
    // software rendering (Q-050). Only the wait is longer; the pixel tolerances below are unchanged.
    timeout: 15_000,
    toHaveScreenshot: {
      // Fixed tolerance: per-pixel colour threshold and at most 0.1 % differing pixels.
      threshold: 0.02,
      maxDiffPixelRatio: 0.001,
      animations: 'disabled',
      stylePath: './e2e/screenshot.css',
    },
  },
  use: { baseURL: 'http://localhost:1420' },
  projects: [
    {
      name: 'chromium-swiftshader',
      use: {
        ...devices['Desktop Chrome'],
        // 1280 × 720 plus the menu bar (26 px, UI-23): the editor area below it keeps the size the
        // references were made with.
        viewport: { width: 1280, height: 746 },
        deviceScaleFactor: 1,
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
          // Fixed font setup, the same on every machine (Q-129): see e2e/fonts.conf.
          env: {
            ...process.env,
            FONTCONFIG_FILE: fileURLToPath(new URL('e2e/fonts.conf', import.meta.url)),
          },
        },
      },
    },
  ],
  webServer: {
    command: 'pnpm vite:dev',
    url: 'http://localhost:1420',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
