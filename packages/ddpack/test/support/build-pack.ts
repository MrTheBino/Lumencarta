/**
 * Builds Godot PCK (format 1) files in memory: the self-made mini packs for tests.
 * Checked against a hand-written byte fixture (pck-reader.test.ts) so that builder and reader
 * cannot share a mistake. Never used with purchased content.
 */
export interface PackFile {
  /** Path inside the pack without `res://`, e.g. `packs/mini0001/pack.json`. */
  readonly path: string;
  readonly data: Uint8Array | string;
}

const encoder = new TextEncoder();

export function buildPck(
  files: readonly PackFile[],
  godot: readonly [number, number, number] = [3, 4, 2],
): Uint8Array {
  const encoded = files.map((f) => {
    const path = encoder.encode(`res://${f.path}`);
    const padded = new Uint8Array(Math.ceil(path.length / 4) * 4);
    padded.set(path);
    return { path: padded, data: typeof f.data === 'string' ? encoder.encode(f.data) : f.data };
  });
  const headerSize = 4 + 16 + 64 + 4;
  const tableSize = encoded.reduce((sum, e) => sum + 4 + e.path.length + 8 + 8 + 16, 0);
  const dataSize = encoded.reduce((sum, e) => sum + e.data.length, 0);
  const out = new Uint8Array(headerSize + tableSize + dataSize);
  const view = new DataView(out.buffer);
  let p = 0;
  const u32 = (v: number) => {
    view.setUint32(p, v, true);
    p += 4;
  };
  const u64 = (v: number) => {
    view.setBigUint64(p, BigInt(v), true);
    p += 8;
  };
  u32(0x43504447); // GDPC
  u32(1);
  u32(godot[0]);
  u32(godot[1]);
  u32(godot[2]);
  p += 64; // reserved
  u32(encoded.length);
  let dataOffset = headerSize + tableSize;
  for (const e of encoded) {
    u32(e.path.length);
    out.set(e.path, p);
    p += e.path.length;
    u64(dataOffset);
    u64(e.data.length);
    p += 16; // MD5 left zero
    dataOffset += e.data.length;
  }
  for (const e of encoded) {
    out.set(e.data, p);
    p += e.data.length;
  }
  return out;
}
