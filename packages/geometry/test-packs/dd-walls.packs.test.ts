// Local only (pnpm test:packs): compares Lumencarta's wall bands with walls drawn by DungeonDraft
// in the maintainer's test map (CLAUDE.md: compare per layer – here: wall geometry).
// Needs LUMENCARTA_DD_SAMPLES (folder with beispiel_16x12.dungeondraft_map and .png, exported at
// 256 px per cell) and LUMENCARTA_PACKS_DIR (for the wall texture). Nothing is copied.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPack, readEntry } from '@lumencarta/ddpack';
import { openFileSource } from '@lumencarta/ddpack/node';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cleanPolyline, wallBand } from '../src/wall-band';

const samples = process.env['LUMENCARTA_DD_SAMPLES'] ?? '';
const packsDir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';
const mapFile = join(samples, 'beispiel_16x12.dungeondraft_map');
const ready = samples !== '' && packsDir !== '' && existsSync(mapFile);

interface DdWall {
  points: string;
  loop: boolean;
  texture: string;
}

/** Parses Godot's `PoolVector2Array( x1, y1, x2, y2, … )`. */
function parsePoints(text: string): { x: number; y: number }[] {
  const inner = /\(([^)]*)\)/.exec(text)?.[1] ?? '';
  const nums = inner
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v));
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push({ x: nums[i] ?? 0, y: nums[i + 1] ?? 0 });
  return out;
}

/** Opaque rows (first, last) of a wall texture from its pack. */
async function opaqueRows(
  texture: string,
): Promise<{ height: number; first: number; last: number }> {
  const match = /^res:\/\/packs\/([^/]+)\/(.+)$/.exec(texture);
  if (!match) throw new Error(`not a pack texture: ${texture}`);
  const [, packId, path] = match;
  const source = await openFileSource(join(packsDir, 'Skronts-Stone-Stuff.dungeondraft_pack'));
  try {
    const pack = await loadPack(source, 'Skronts-Stone-Stuff');
    expect(pack.info.id).toBe(packId);
    const entry = pack.textures.find((t) => t.path === path);
    if (!entry) throw new Error(`texture not found: ${path}`);
    const png = PNG.sync.read(Buffer.from(await readEntry(source, entry.entry, 'pack')));
    const rowOpaque = (y: number) => {
      let sum = 0;
      for (let x = 0; x < png.width; x++) sum += png.data[(y * png.width + x) * 4 + 3] ?? 0;
      return sum / png.width > 128;
    };
    const rows = Array.from({ length: png.height }, (_, y) => y).filter(rowOpaque);
    return { height: png.height, first: rows[0] ?? 0, last: rows.at(-1) ?? 0 };
  } finally {
    await source.close();
  }
}

describe.skipIf(!ready)('wall geometry against DungeonDraft (test map 16×12)', () => {
  it('our wall band edges match the drawn wall edges in the DungeonDraft export', async () => {
    const map = JSON.parse(readFileSync(mapFile, 'utf8')) as {
      world: { levels: Record<string, { walls: DdWall[] }> };
    };
    const walls = map.world.levels['0']?.walls ?? [];
    const image = PNG.sync.read(readFileSync(join(samples, 'beispiel_16x12.png')));
    const lum = (x: number, y: number) => {
      const i = (Math.round(y) * image.width + Math.round(x)) * 4;
      return ((image.data[i] ?? 0) + (image.data[i + 1] ?? 0) + (image.data[i + 2] ?? 0)) / 3;
    };
    const rows: string[] = [];
    const deviations: number[] = [];
    for (const [index, wall] of walls.entries()) {
      if (!wall.texture.startsWith('res://packs/')) continue; // built-in DungeonDraft walls: not readable
      const tex = await opaqueRows(wall.texture);
      const points = cleanPolyline(parsePoints(wall.points), wall.loop);
      const band = wallBand(points, wall.loop, { thickness: tex.height });
      expect(band.indices.length).toBeGreaterThan(0);
      // Predicted visible band: from (first − h/2) to (last + 1 − h/2) across the centre line.
      const predicted = [tex.first - tex.height / 2, tex.last + 1 - tex.height / 2];
      const segCount = wall.loop ? points.length : points.length - 1;
      for (let s = 0; s < segCount; s++) {
        const a = points[s] ?? { x: 0, y: 0 };
        const b = points[(s + 1) % points.length] ?? { x: 0, y: 0 };
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 300) continue;
        const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        const n = { x: d.y, y: -d.x };
        for (const t of [0.3, 0.45, 0.6]) {
          const c = { x: a.x + d.x * len * t, y: a.y + d.y * len * t };
          // The export shows a dotted grid every 256 units. Skip profiles that cross a grid line:
          // its dots look like wall outline (found by inspecting the first outliers).
          const reach = tex.height / 2 + 16;
          const p0 = { x: c.x - n.x * reach, y: c.y - n.y * reach };
          const p1 = { x: c.x + n.x * reach, y: c.y + n.y * reach };
          const cell = (v: number) => Math.floor((v - 6) / 256) + Math.floor((v + 6) / 256);
          if (cell(p0.x) !== cell(p1.x) || cell(p0.y) !== cell(p1.y)) continue;
          const dark: number[] = [];
          for (let o = -reach; o <= reach; o += 0.5) {
            const x = c.x + n.x * o;
            const y = c.y + n.y * o;
            if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
            if (lum(x, y) < 60) dark.push(o);
          }
          if (dark.length === 0) continue;
          const measured = [Math.min(...dark), Math.max(...dark) + 0.5];
          // The texture's top may face either side: take the better orientation.
          const flipped = [-(predicted[1] ?? 0), -(predicted[0] ?? 0)];
          const err = (p: number[]) =>
            Math.max(
              Math.abs((p[0] ?? 0) - (measured[0] ?? 0)),
              Math.abs((p[1] ?? 0) - (measured[1] ?? 0)),
            );
          const e = Math.min(err(predicted), err(flipped));
          deviations.push(e);
          rows.push(
            `wall ${index} seg ${s} @${t}: measured [${measured.map((v) => v.toFixed(1)).join(', ')}] predicted ±[${predicted.join(', ')}] → ${e.toFixed(1)} px`,
          );
        }
      }
    }
    const max = Math.max(...deviations);
    const mean = deviations.reduce((x, y) => x + y, 0) / deviations.length;
    console.log(
      `${String(deviations.length)} samples on ${String(walls.length)} walls: mean deviation ${mean.toFixed(2)} px, max ${max.toFixed(2)} px\n${rows.join('\n')}`,
    );
    expect(deviations.length).toBeGreaterThan(8);
    expect(mean).toBeLessThan(2);
  });
});
