// Generates Lumencarta's built-in default wall, floor, portal, terrain, path, light and roof textures (Q-021). Self-made, procedural,
// released under CC0 with the project. Deterministic: rerunning produces identical files.
// Run: node scripts/make-builtin-textures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../apps/desktop/public/builtin/', import.meta.url);
mkdirSync(OUT, { recursive: true });

/** Small deterministic random generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function png(width, height, pixel) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw.set(
        [r, g, b, a].map((v) => Math.max(0, Math.min(255, Math.round(v)))),
        y * (1 + width * 4) + 1 + x * 4,
      );
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Value noise for texture variation. */
function noise(seed, scale) {
  const r = rng(seed);
  const grid = Array.from({ length: 64 * 64 }, () => r());
  const at = (x, y) => grid[((y & 63) << 6) | (x & 63)];
  return (x, y) => {
    const fx = x / scale;
    const fy = y / scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

// --- walls: horizontal strips like DungeonDraft walls (length repeats, height = thickness) ---
// Transparent top/bottom margin, dark outline, blocks with mortar joints.
function wall({ height, base, mortar, outline, blockLength, seed }) {
  const n = noise(seed, 6);
  const margin = 2;
  const rows = 2;
  const rowHeight = (height - 2 * margin) / rows;
  return (x, y) => {
    if (y < margin || y >= height - margin) return [0, 0, 0, 0];
    if (y < margin + 3 || y >= height - margin - 3) return [...outline, 255];
    const row = Math.floor((y - margin) / rowHeight);
    const offset = row % 2 === 0 ? 0 : blockLength / 2;
    const inJoint =
      (x + offset) % blockLength < 3 || Math.abs(((y - margin) % rowHeight) - rowHeight) < 2;
    if (inJoint) return [...mortar, 255];
    const v = 0.85 + 0.3 * n(x, y);
    return [base[0] * v, base[1] * v, base[2] * v, 255];
  };
}

function end({ width, height, outline, base }) {
  const margin = 2;
  return (x, y) => {
    if (y < margin || y >= height - margin) return [0, 0, 0, 0];
    if (y < margin + 3 || y >= height - margin - 3 || x >= width - 3) return [...outline, 255];
    return [...base, 255];
  };
}

// --- floors: square tiles, repeated 1:1 in world units (a 512 px tile covers 2×2 cells) ---
function flagstone(size, seed) {
  const n = noise(seed, 10);
  const stones = 4;
  const s = size / stones;
  const jitter = rng(seed + 1);
  const shade = Array.from({ length: stones * stones }, () => 0.85 + 0.25 * jitter());
  return (x, y) => {
    const cx = Math.floor(x / s);
    const cy = Math.floor(y / s);
    const lx = x - cx * s;
    const ly = y - cy * s;
    if (lx < 3 || ly < 3) return [58, 54, 50, 255];
    const v = shade[cy * stones + cx] * (0.85 + 0.25 * n(x, y));
    return [132 * v, 126 * v, 116 * v, 255];
  };
}

function planks(size, seed) {
  const n = noise(seed, 14);
  const plank = size / 8;
  return (x, y) => {
    const row = Math.floor(y / plank);
    const seam = (x + (row % 2) * (size / 2)) % (size / 2) < 2;
    if (y % plank < 2 || seam) return [60, 40, 24, 255];
    const grain = 0.8 + 0.35 * n(x * 0.3, y * 3);
    return [150 * grain, 104 * grain, 64 * grain, 255];
  };
}

// --- portals: seen from above, spanning the wall gap; posts at both ends -----------------------
function portal({ width, height, leaf, leafColor, outline, seed, leaves = 1, glass = false }) {
  const n = noise(seed, 8);
  const post = 14;
  const mid = height / 2;
  return (x, y) => {
    const inPost = x < post || x >= width - post;
    if (inPost) {
      if (Math.abs(y - mid) > height / 2 - 6) return [0, 0, 0, 0];
      const edge = x < 3 || x >= width - 3 || Math.abs(y - mid) > height / 2 - 9;
      return edge ? [...outline, 255] : [96, 92, 86, 255];
    }
    if (Math.abs(y - mid) > leaf / 2) return [0, 0, 0, 0];
    const edge = Math.abs(y - mid) > leaf / 2 - 3;
    const seam = leaves === 2 && Math.abs(x - width / 2) < 2;
    if (edge || seam) return [...outline, 255];
    if (glass) return [150 + 40 * n(x, y), 196 + 30 * n(x, y), 210 + 30 * n(x, y), 235];
    const grain = 0.85 + 0.3 * n(x * 0.25, y * 2);
    return [leafColor[0] * grain, leafColor[1] * grain, leafColor[2] * grain, 255];
  };
}

// --- terrain: seamless 512 px squares, repeated 1:1 from the map origin (ADR-0014) ---------------
// Value noise wraps every 64 × scale px; scales 8, 4, 2, 1 divide 512, so every octave tiles.
function fbm(seed) {
  const octaves = [8, 4, 2, 1].map((scale, i) => [noise(seed + i * 17, scale), 0.5 ** i]);
  const total = octaves.reduce((sum, [, w]) => sum + w, 0);
  return (x, y) => octaves.reduce((sum, [n, w]) => sum + n(x, y) * w, 0) / total;
}

function terrain({ base, dark, seed, speckle = 0 }) {
  const n = fbm(seed);
  const s = rng(seed + 99);
  const specks = new Set(
    Array.from({ length: speckle }, () => `${Math.floor(s() * 512)},${Math.floor(s() * 512)}`),
  );
  return (x, y) => {
    const v = n(x, y);
    const mix = [0, 1, 2].map((k) => dark[k] + (base[k] - dark[k]) * v);
    if (specks.has(`${x},${y}`) || specks.has(`${x - 1},${y}`)) return [...dark, 255];
    return [...mix, 255];
  };
}

// --- paths: horizontal strips repeated along the curve; height = width across the path ---------
function trail({ height, band, base, edge, seed, stones = false }) {
  const n = noise(seed, 4);
  const mid = height / 2;
  return (x, y) => {
    const d = Math.abs(y - mid);
    const wobble = (n(x, 0) - 0.5) * 8;
    if (d > band / 2 + wobble) return [0, 0, 0, 0];
    if (stones) {
      const cell = 32;
      const cx = (x % cell) - cell / 2;
      const cy = ((y + (Math.floor(x / cell) % 2) * 16) % cell) - cell / 2;
      if (Math.hypot(cx, cy) > cell / 2 - 3) return [...edge, 255];
    }
    const v = 0.8 + 0.35 * n(x, y);
    const fade = d > band / 2 + wobble - 4 ? 0.75 : 1;
    return [base[0] * v * fade, base[1] * v * fade, base[2] * v * fade, 255];
  };
}

const files = {
  'wall-stone.png': [
    512,
    48,
    wall({
      width: 512,
      height: 48,
      base: [150, 146, 138],
      mortar: [92, 88, 82],
      outline: [28, 26, 24],
      blockLength: 64,
      seed: 1,
    }),
  ],
  'wall-stone_end.png': [
    12,
    48,
    end({ width: 12, height: 48, outline: [28, 26, 24], base: [150, 146, 138] }),
  ],
  'wall-wood.png': [
    512,
    32,
    wall({
      width: 512,
      height: 32,
      base: [128, 86, 50],
      mortar: [70, 46, 26],
      outline: [30, 20, 12],
      blockLength: 128,
      seed: 2,
    }),
  ],
  'wall-wood_end.png': [
    10,
    32,
    end({ width: 10, height: 32, outline: [30, 20, 12], base: [128, 86, 50] }),
  ],
  'floor-flagstone.png': [512, 512, flagstone(512, 3)],
  'floor-wood.png': [512, 512, planks(512, 4)],
  'door-wood.png': [
    256,
    64,
    portal({
      width: 256,
      height: 64,
      leaf: 22,
      leafColor: [140, 92, 52],
      outline: [30, 20, 12],
      seed: 5,
    }),
  ],
  'door-double.png': [
    512,
    64,
    portal({
      width: 512,
      height: 64,
      leaf: 22,
      leafColor: [140, 92, 52],
      outline: [30, 20, 12],
      seed: 6,
      leaves: 2,
    }),
  ],
  'window-glass.png': [
    256,
    48,
    portal({
      width: 256,
      height: 48,
      leaf: 12,
      leafColor: [0, 0, 0],
      outline: [28, 26, 24],
      seed: 7,
      glass: true,
    }),
  ],
};

Object.assign(files, {
  'terrain-dirt.png': [512, 512, terrain({ base: [132, 104, 74], dark: [84, 64, 44], seed: 11 })],
  'terrain-grass.png': [
    512,
    512,
    terrain({ base: [104, 132, 64], dark: [58, 84, 38], seed: 12, speckle: 900 }),
  ],
  'terrain-sand.png': [
    512,
    512,
    terrain({ base: [214, 190, 140], dark: [176, 150, 104], seed: 13 }),
  ],
  'terrain-rock.png': [
    512,
    512,
    terrain({ base: [140, 138, 132], dark: [78, 76, 72], seed: 14, speckle: 600 }),
  ],
  'path-trail.png': [
    512,
    96,
    trail({ width: 512, height: 96, band: 72, base: [120, 92, 62], edge: [70, 52, 34], seed: 15 }),
  ],
  'path-cobble.png': [
    512,
    96,
    trail({
      width: 512,
      height: 96,
      band: 80,
      base: [150, 146, 136],
      edge: [60, 58, 54],
      seed: 16,
      stones: true,
    }),
  ],
});

// Light textures (ADR-0016): grey, opaque, like the pack light textures. `light-soft` is
// DungeonDraft's `soft` light as measured (docs/behavior/dungeondraft-lights.md): the value falls
// linearly from 1 at the centre to 0 at the edge of the inscribed circle.
function softLight(size) {
  return (x, y) => {
    const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
    const v = 255 * Math.max(0, 1 - r);
    return [v, v, v, 255];
  };
}
files['light-soft.png'] = [512, 512, softLight(512)];
// A rough cave floor (style preset "cave", phase 9): packed earth with darker stone.
files['floor-cave.png'] = [
  512,
  512,
  terrain({ base: [112, 100, 86], dark: [62, 56, 50], seed: 21, speckle: 700 }),
];

// Roof styles (ADR-0024): Lumencarta's own layout of four images per style. `tiles` repeats over a
// slope with its bottom towards the eave; `edge` runs along the eave (its bottom at the eave),
// `ridge` and `hip` are centred on their lines. All seamless along x (and y for tiles), 256 px per
// cell like pack images.
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Rows of overlapping tiles or slates: each row's lower part darker where the next row overlaps. */
function roofTiles({ rowHeight, tileWidth, base, dark, seed, round = false }) {
  const n = noise(seed, 4);
  const r = rng(seed + 1);
  const shades = Array.from({ length: 512 }, () => 0.85 + 0.3 * r());
  return (x, y) => {
    const row = Math.floor(y / rowHeight);
    const offset = row % 2 === 0 ? 0 : tileWidth / 2;
    const col = Math.floor((x + offset) / tileWidth);
    const u = ((x + offset) % tileWidth) / tileWidth; // 0 … 1 across a tile
    const v = (y % rowHeight) / rowHeight; // 0 at the top of a row, 1 at its bottom edge
    const shade = shades[(row * 37 + col * 11) % shades.length];
    // Round tiles bulge: lighter in the middle; flat slates are even.
    const bulge = round ? 0.75 + 0.35 * Math.sin(Math.PI * u) : 1;
    // The lower edge of each row is the visible end of the tile, with a dark shadow line below it.
    const edgeShadow = v > 0.88 ? 0.45 : v > 0.8 ? 0.8 : 1;
    const gap = u < 0.03 || u > 0.97 ? 0.6 : 1;
    const t = clamp01(0.35 * n(x, y));
    const [cr, cg, cb] = mix(base, dark, t);
    const k = shade * bulge * edgeShadow * gap;
    return [cr * k, cg * k, cb * k, 255];
  };
}

/** Straw: many fine vertical strokes in layers, each layer's lower end darker. */
function thatch({ base, dark, seed }) {
  const n = noise(seed, 4);
  const r = rng(seed + 2);
  const strands = Array.from({ length: 512 }, () => r());
  return (x, y) => {
    const layer = 64;
    const v = (y % layer) / layer;
    const strand = strands[(x + Math.floor(y / layer) * 131) % 512];
    const streak = 0.8 + 0.35 * strand;
    const end = v > 0.85 ? 0.55 : 1;
    const t = clamp01(0.5 * n(x, y) + 0.3 * strand);
    const [cr, cg, cb] = mix(base, dark, t);
    const k = streak * end;
    return [cr * k, cg * k, cb * k, 255];
  };
}

/** A strip along a line: opaque in the band (from `from` to `to`, 0 … 1 of the height), with a darker border. */
function roofStrip({ height, from, to, base, dark, seed, segment = 0 }) {
  const n = noise(seed, 4);
  return (x, y) => {
    const v = (y + 0.5) / height;
    if (v < from || v > to) return [0, 0, 0, 0];
    const w = (v - from) / (to - from);
    const border = w < 0.12 || w > 0.88 ? 0.55 : 1;
    // Ridge and hip caps are laid in pieces along the line.
    const joint = segment > 0 && x % segment < 3 ? 0.6 : 1;
    const t = clamp01(0.4 * n(x, y));
    const [cr, cg, cb] = mix(base, dark, t);
    const k = border * joint * (0.85 + 0.25 * Math.sin(Math.PI * w));
    // Soft alpha at the band's edges.
    const a = 255 * clamp01(Math.min(v - from, to - v) * height * 0.5);
    return [cr * k, cg * k, cb * k, a];
  };
}

const ROOFS = {
  'roof-red-tiles': {
    tiles: roofTiles({
      rowHeight: 32,
      tileWidth: 32,
      base: [170, 72, 48],
      dark: [110, 44, 30],
      seed: 31,
      round: true,
    }),
    strip: { base: [140, 58, 40], dark: [90, 36, 26], seed: 32 },
  },
  'roof-slate': {
    tiles: roofTiles({
      rowHeight: 24,
      tileWidth: 40,
      base: [92, 100, 112],
      dark: [58, 62, 72],
      seed: 33,
    }),
    strip: { base: [78, 84, 94], dark: [48, 52, 60], seed: 34 },
  },
  'roof-thatch': {
    tiles: thatch({ base: [196, 160, 96], dark: [140, 108, 60], seed: 35 }),
    strip: { base: [168, 132, 78], dark: [116, 88, 50], seed: 36 },
  },
};
for (const [id, style] of Object.entries(ROOFS)) {
  files[`${id}-tiles.png`] = [512, 512, style.tiles];
  // The eave: a band along the bottom (the eave line), fading above.
  files[`${id}-edge.png`] = [512, 48, roofStrip({ height: 48, from: 0.45, to: 1, ...style.strip })];
  files[`${id}-ridge.png`] = [
    512,
    64,
    roofStrip({ height: 64, from: 0.2, to: 0.8, segment: 64, ...style.strip }),
  ];
  files[`${id}-hip.png`] = [
    512,
    40,
    roofStrip({ height: 40, from: 0.2, to: 0.8, segment: 48, ...style.strip }),
  ];
}

// Posts at wall corners (UI-12): square, seen from above, with a dark rim and a little shading
// towards the lower right; transparent outside a slightly rounded square.
function post({ base, dark, seed, grain }) {
  const n = noise(seed, 4);
  return (x, y) => {
    const u = (x + 0.5) / 128;
    const v = (y + 0.5) / 128;
    const edge = Math.min(u, v, 1 - u, 1 - v); // 0 at the border, 0.5 in the middle
    const corner = Math.hypot(Math.max(0, 0.12 - u, u - 0.88), Math.max(0, 0.12 - v, v - 0.88));
    if (edge < 0.04 || corner > 0.08) return [0, 0, 0, 0];
    const rim = edge < 0.1 ? 0.55 : 1;
    const light = 1.1 - 0.25 * (u + v); // lit from the upper left
    const texture = grain
      ? 0.85 + 0.25 * Math.sin((x + 6 * n(x, y)) * 0.35) // wood rings and grain
      : 0.8 + 0.35 * n(x * 2, y * 2); // stone speckle
    const t = clamp01(0.4 * n(x, y));
    const [cr, cg, cb] = mix(base, dark, t);
    const k = rim * light * texture;
    return [cr * k, cg * k, cb * k, 255];
  };
}
files['post-wood.png'] = [
  128,
  128,
  post({ base: [128, 88, 52], dark: [78, 52, 30], seed: 41, grain: true }),
];
files['post-stone.png'] = [
  128,
  128,
  post({ base: [150, 146, 138], dark: [96, 92, 86], seed: 42, grain: false }),
];

for (const [name, [w, h, pixel]] of Object.entries(files)) {
  writeFileSync(new URL(name, OUT), png(w, h, pixel));
  console.log(`wrote apps/desktop/public/builtin/${name} (${w}×${h})`);
}
