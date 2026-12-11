import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LUMENCARTA_VERSION } from '../src/version';

// R-01: one version, set by `pnpm version:set`; the root package.json is the source.
const root = join(import.meta.dirname, '../../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const jsonVersion = (file: string) => (JSON.parse(read(file)) as { version?: string }).version;

describe("Lumencarta's version (R-01)", () => {
  it('is the same everywhere it is written', () => {
    const version = jsonVersion('package.json');
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect({
      core: LUMENCARTA_VERSION,
      desktop: jsonVersion('apps/desktop/package.json'),
      tauri: jsonVersion('apps/desktop/src-tauri/tauri.conf.json'),
      windowTitle: /"title": "Lumencarta ([^"]*)"/.exec(
        read('apps/desktop/src-tauri/tauri.conf.json'),
      )?.[1],
      cargo: /^version = "([^"]*)"/m.exec(read('apps/desktop/src-tauri/Cargo.toml'))?.[1],
      cargoLock: /name = "lumencarta-desktop"\nversion = "([^"]*)"/.exec(
        read('apps/desktop/src-tauri/Cargo.lock'),
      )?.[1],
      foundryModule: jsonVersion('foundry/lumencarta-importer/module.json'),
      foundryPackage: jsonVersion('foundry/lumencarta-importer/package.json'),
      // Foundry downloads the module from this version's release (R-03).
      foundryDownload: /releases\/download\/v([^/]+)\//.exec(
        read('foundry/lumencarta-importer/module.json'),
      )?.[1],
    }).toEqual({
      core: version,
      desktop: version,
      tauri: version,
      windowTitle: version,
      cargo: version,
      cargoLock: version,
      foundryModule: version,
      foundryPackage: version,
      foundryDownload: version,
    });
  });
});
