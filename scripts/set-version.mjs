// Sets Lumencarta's version everywhere it is written (R-01): `pnpm version:set 0.16.0`.
// The root package.json is the source; the test packages/core/test/version.test.ts checks that
// every place agrees. Internal packages (0.0.0, private), the plugin API and the example plugins
// keep their own versions.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: pnpm version:set <major.minor.patch>, e.g. 0.16.0');
  process.exit(1);
}

const replace = (file, pattern, value) => {
  const path = join(root, file);
  const text = readFileSync(path, 'utf8');
  if (!pattern.test(text)) throw new Error(`No version found in ${file}`);
  writeFileSync(path, text.replace(pattern, value));
};

// The top-level "version" of a JSON file, replaced in the text so its formatting stays.
const json = (file) => replace(file, /^(\s{2}"version": )"[^"]*"/m, `$1"${version}"`);

json('package.json');
json('apps/desktop/package.json');
json('apps/desktop/src-tauri/tauri.conf.json');
json('foundry/lumencarta-importer/package.json');
json('foundry/lumencarta-importer/module.json');
// The window's first title, before the map's name is shown (UI-27).
replace('apps/desktop/src-tauri/tauri.conf.json', /("title": "Lumencarta )[^"]*"/, `$1${version}"`);
// Foundry installs the module from the release of this version (R-03).
replace(
  'foundry/lumencarta-importer/module.json',
  /releases\/download\/v[^/]*\//,
  `releases/download/v${version}/`,
);
replace('apps/desktop/src-tauri/Cargo.toml', /^version = "[^"]*"/m, `version = "${version}"`);
replace(
  'apps/desktop/src-tauri/Cargo.lock',
  /(name = "lumencarta-desktop"\nversion = )"[^"]*"/,
  `$1"${version}"`,
);
replace(
  'packages/core/src/version.ts',
  /LUMENCARTA_VERSION = '[^']*'/,
  `LUMENCARTA_VERSION = '${version}'`,
);
console.log(`Lumencarta ${version}: run pnpm check, then commit.`);
