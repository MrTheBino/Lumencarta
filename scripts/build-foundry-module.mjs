// Builds the Foundry module zip (ADR-0020): foundry/lumencarta-importer/dist/lumencarta-importer.zip
// with module.json, the scripts and the README in a folder `lumencarta-importer/`, so unzipping it
// into Foundry's `Data/modules/` installs the module. Only the files Foundry needs: no tests, no
// package.json. Files are stored (no compression) with a fixed date, so the same sources give
// the same zip.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { crc32 } from '../foundry/lumencarta-importer/scripts/zip.mjs';

const root = join(import.meta.dirname, '../foundry/lumencarta-importer');
const id = JSON.parse(readFileSync(join(root, 'module.json'), 'utf8')).id;
const sources = [
  'module.json',
  'README.md',
  ...readdirSync(join(root, 'scripts'))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => `scripts/${f}`),
];

const encoder = new TextEncoder();
const DOS_DATE = 0x0021; // 1980-01-01
const parts = [];
const central = [];
let offset = 0;
for (const source of sources) {
  const name = encoder.encode(`${id}/${relative(root, join(root, source))}`);
  const data = new Uint8Array(readFileSync(join(root, source)));
  const crc = crc32(data);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(4, 20, true);
  local.setUint16(6, 0x0800, true); // UTF-8 names
  local.setUint16(12, DOS_DATE, true);
  local.setUint32(14, crc, true);
  local.setUint32(18, data.length, true);
  local.setUint32(22, data.length, true);
  local.setUint16(26, name.length, true);
  const entry = new DataView(new ArrayBuffer(46));
  entry.setUint32(0, 0x02014b50, true);
  entry.setUint16(4, 20, true);
  entry.setUint16(6, 20, true);
  entry.setUint16(8, 0x0800, true);
  entry.setUint16(14, DOS_DATE, true);
  entry.setUint32(16, crc, true);
  entry.setUint32(20, data.length, true);
  entry.setUint32(24, data.length, true);
  entry.setUint16(28, name.length, true);
  entry.setUint32(42, offset, true);
  parts.push(new Uint8Array(local.buffer), name, data);
  central.push(new Uint8Array(entry.buffer), name);
  offset += 30 + name.length + data.length;
}
const cdSize = central.reduce((n, p) => n + p.length, 0);
const end = new DataView(new ArrayBuffer(22));
end.setUint32(0, 0x06054b50, true);
end.setUint16(8, sources.length, true);
end.setUint16(10, sources.length, true);
end.setUint32(12, cdSize, true);
end.setUint32(16, offset, true);

const out = join(root, 'dist', `${id}.zip`);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(out, Buffer.concat([...parts, ...central, new Uint8Array(end.buffer)]));
console.log(`${relative(process.cwd(), out)}: ${sources.join(', ')}`);
