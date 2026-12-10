// Package boundaries from CLAUDE.md ("Repository layout"). Never bypass them.
// test/boundaries.test.ts proves every rule fails on a deliberate violation.

/** Packages that must run in Node without a window: no PixiJS, no DOM, no render, no app. */
const HEADLESS = '(^|/)packages/(core|geometry|ddpack|export|mcp|plugin-api)/';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'headless-no-pixi',
      comment: 'Only packages/render and apps/desktop may import PixiJS (CLAUDE.md).',
      severity: 'error',
      from: { path: HEADLESS },
      // Matches both the resolved path in node_modules and the bare module name.
      to: { path: '(^|/)(pixi\\.js|@pixi)(/|$)' },
    },
    {
      name: 'headless-no-render',
      comment: 'Headless packages must not depend on rendering (CLAUDE.md rule 1 and 3).',
      severity: 'error',
      from: { path: HEADLESS },
      to: { path: '(^|/)packages/render/' },
    },
    {
      name: 'no-import-from-apps',
      comment: 'Nothing outside apps/ may import from an app.',
      severity: 'error',
      from: { pathNot: '(^|/)apps/' },
      to: { path: '(^|/)apps/' },
    },
    {
      name: 'plugins-only-plugin-api',
      comment: 'Plugins talk to Lumencarta only through packages/plugin-api (CLAUDE.md).',
      severity: 'error',
      from: { path: '(^|/)plugins/' },
      to: { path: '(^|/)packages/(?!plugin-api/)' },
    },
    {
      name: 'no-dungeondraft-map-import',
      comment:
        'The app and the MCP server must not import DungeonDraft maps (Q-074); the reader is a measuring tool for tests and scripts only.',
      severity: 'error',
      from: { path: '(^|/)(apps/[^/]+/src|packages/[^/]+/src)/' },
      to: { path: '(^|/)packages/export/src/import/dungeondraft-map' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|dist|coverage|src-tauri|test/boundaries/fixtures)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.mjs', '.svelte'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
