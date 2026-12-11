import {
  hexRgb,
  isRoofElement,
  roofPartRef,
  type MapState,
  type RoofElement,
  type RoofPart,
  type Sun,
} from '@lumencarta/core';
import {
  growRing,
  intersectAreas,
  normalizeArea,
  roofGeometry,
  type Area,
  type Point,
  type RoofGeometry,
  type Ring,
} from '@lumencarta/geometry';
import { Container, Graphics, Matrix, Rectangle, type Texture } from 'pixi.js';
import { GradingFilter } from './grading';
import type { TextureCache } from './textures';

/**
 * Roofs of a floor (ADR-0024), drawn above the lit map: each face filled with the style's tiles
 * running downhill, strips along eaves, hips and ridges, every face lit by its own tilt towards the
 * moon or sun (or a fixed light from the upper left). The look grades them like the map (its own
 * grading filter, ADR-0021); the light map does not touch them, so a roof is not in its own shadow.
 */
export type RoofMode = 'full' | 'outline';

/** Image pixels per cell of pack images (Q-019). */
const DD_UNITS_PER_CELL = 256;
const PARTS: readonly RoofPart[] = ['tiles', 'edge', 'ridge', 'hip'];

interface Built {
  readonly key: string;
  readonly g: Graphics;
}

export class RoofView {
  readonly root = new Container({ label: 'roofs' });
  readonly #content = new Container({ label: 'roof-content' });
  readonly #grading = new GradingFilter();
  readonly #built = new Map<string, Built>();
  /** Whether the grading filter is set (kept here: `filters` may read back as null). */
  #graded = false;
  /** Called when a roof's images finished loading (draw again). */
  onChange: (() => void) | undefined;

  constructor(private readonly textures: TextureCache) {
    this.root.addChild(this.#grading.frame, this.#content);
  }

  /** Whether the floor shown has roofs. */
  get empty(): boolean {
    return this.#built.size === 0;
  }

  /**
   * `scale`: drawing units per map pixel (1 in the editor; the export's output scale, with the
   * view's root left unscaled). `rounded`: round to 1/16 of a drawing unit (the tiled export).
   */
  update(
    map: MapState,
    floorId: string | null,
    mode: RoofMode = 'full',
    scale = 1,
    rounded = false,
  ): void {
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    const roofs = (floor?.layers ?? [])
      .filter((l) => l.visible)
      .flatMap((l) => l.elements.filter(isRoofElement));
    // In drawing units (map pixels × scale), like the roofs themselves.
    const width = map.widthCells * map.cellSizePx * scale;
    const height = map.heightCells * map.cellSizePx * scale;
    this.#grading.update(map.look, width, height);
    // Only with roofs: an empty layer with a filter would still cost a full-map pass per frame.
    const grade = roofs.length > 0 && this.#grading.active;
    if (grade !== this.#graded) {
      this.#graded = grade;
      this.root.filters = grade ? [this.#grading] : [];
    }
    const area = this.root.filterArea;
    if (area?.width !== width || area.height !== height)
      this.root.filterArea = new Rectangle(0, 0, width, height);
    const light = roofLight(map);
    const seen = new Set<string>();
    const order: Graphics[] = [];
    for (const roof of roofs) {
      seen.add(roof.id);
      const key = JSON.stringify([roof, light, mode, map.cellSizePx, scale, rounded]);
      let built = this.#built.get(roof.id);
      if (built?.key !== key) {
        built?.g.destroy();
        built = {
          key,
          g: this.#draw(roof, map.cellSizePx, light, mode, placeOf(scale, rounded)),
        };
        this.#built.set(roof.id, built);
      }
      order.push(built.g);
    }
    for (const [id, built] of this.#built)
      if (!seen.has(id)) {
        built.g.destroy();
        this.#built.delete(id);
      }
    this.#content.removeChildren();
    if (order.length > 0) this.#content.addChild(...order);
  }

  destroy(): void {
    for (const built of this.#built.values()) built.g.destroy();
    this.#built.clear();
    this.root.filters = [];
    this.root.destroy({ children: true });
  }

  #draw(roof: RoofElement, cell: number, light: RoofLight, mode: RoofMode, place: Place): Graphics {
    const flat = place.flat;
    const g = new Graphics({ label: `roof:${roof.id}` });
    const outline = growRing(roof.outline, roof.overhang * cell);
    if (mode === 'outline') {
      g.poly(flat(outline)).fill({ color: 0xd08040, alpha: 0.08 });
      g.poly(flat(outline)).stroke({ color: 0xe0a050, width: cell * 0.08, alpha: 0.9 });
      return g;
    }
    let geometry: RoofGeometry;
    try {
      geometry = roofGeometry(outline, roof.form);
    } catch (error) {
      console.warn(`Roof ${roof.id}: ${error instanceof Error ? error.message : String(error)}`);
      g.poly(flat(outline)).fill({ color: 0xff00ff, alpha: 0.35 });
      return g;
    }
    // A plain roof until its images are loaded.
    for (const face of geometry.faces)
      g.poly(flat(face.ring)).fill({ color: tintOf(light, faceTilt(face.eave, roof, light)) });
    void Promise.all(
      PARTS.map((part) => this.textures.get(roofPartRef(roof.style, part), true)),
    ).then(([tiles, edge, ridge, hip]) => {
      if (g.destroyed) return;
      if (!tiles || !edge || !ridge || !hip) {
        console.warn(`Roof ${roof.id}: its style's images are not available; drawn plain.`);
        return;
      }
      g.clear();
      drawRoof(g, roof, geometry, outline, cell, light, { tiles, edge, ridge, hip }, place);
      this.onChange?.();
    });
    return g;
  }
}

/** The light a roof is lit by: ambient, and the moon or sun if on (else light from the upper left). */
interface RoofLight {
  readonly ambient: readonly [number, number, number];
  readonly sun: readonly [number, number, number] | null;
  /** Unit vector towards the light: x, y on the map (y down), z up. */
  readonly towards: readonly [number, number, number];
}

function roofLight(map: MapState): RoofLight {
  const baked = map.lighting.baked;
  // hexRgb gives 0 … 1 per channel.
  const rgb = (hex: string, k = 1): [number, number, number] => {
    const [r, g, b] = hexRgb(hex);
    return [r * k, g * k, b * k];
  };
  const sun: Sun | undefined = baked && map.lighting.sun?.enabled ? map.lighting.sun : undefined;
  // The direction is where the shadows fall; the light comes from the opposite side.
  const dir = ((sun?.direction ?? 45) * Math.PI) / 180;
  const elev = ((sun?.elevation ?? 45) * Math.PI) / 180;
  return {
    ambient: baked ? rgb(map.lighting.ambient) : [1, 1, 1],
    sun: sun ? rgb(sun.color, sun.intensity) : null,
    towards: [-Math.cos(dir) * Math.cos(elev), -Math.sin(dir) * Math.cos(elev), Math.sin(elev)],
  };
}

/**
 * How a face is lit relative to flat ground: 1 like the ground, more when it faces the light, 0
 * when it faces away; `shade` blends between flat (0) and full tilt (1).
 */
function faceTilt(eave: { a: Point; b: Point }, roof: RoofElement, light: RoofLight): number {
  const len = Math.hypot(eave.b.x - eave.a.x, eave.b.y - eave.a.y) || 1;
  // Inward normal of the eave (the face rises that way).
  const nx = -(eave.b.y - eave.a.y) / len;
  const ny = (eave.b.x - eave.a.x) / len;
  const p = (roof.pitch * Math.PI) / 180;
  const [lx, ly, lz] = light.towards;
  const facing = -nx * Math.sin(p) * lx - ny * Math.sin(p) * ly + Math.cos(p) * lz;
  const r = Math.max(0, facing) / lz;
  return Math.max(0, 1 + roof.shade * (r - 1));
}

/** The colour a face is multiplied with (tint ≤ 1 per channel). */
function tintOf(light: RoofLight, tilt: number): number {
  const c = light.ambient.map((a, i) =>
    light.sun ? a + (light.sun[i] ?? 0) * tilt : a * Math.min(1, tilt),
  );
  const byte = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v)));
  return (byte(c[0] ?? 1) << 16) | (byte(c[1] ?? 1) << 8) | byte(c[2] ?? 1);
}

/**
 * Where drawing coordinates go: map pixels × k, rounded to 1/16. The export draws in output
 * pixels (k = its scale) with whole-pixel tile offsets, so every tile rasterises a roof's edges
 * the same: x + offset is exact in 32-bit floats (a round tower's edges otherwise fell to the
 * neighbouring face in some tiles). The editor draws in map pixels (k = 1), not rounded: a
 * rounded vertex moves the texture's sampling, which changes the look slightly at small zoom.
 */
interface Place {
  readonly flat: (ring: Ring) => number[];
  readonly matrix: (a: number, b: number, c: number, d: number, tx: number, ty: number) => Matrix;
}

function placeOf(k: number, rounded: boolean): Place {
  const snap = rounded ? (v: number) => Math.round(v * k * 16) / 16 : (v: number) => v * k;
  return {
    flat: (ring) => ring.flatMap((q) => [snap(q.x), snap(q.y)]),
    matrix: (a, b, c, d, tx, ty) => new Matrix(a * k, b * k, c * k, d * k, tx * k, ty * k),
  };
}

function unit(a: Point, b: Point): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

/** Fills an area (polygons with holes) with a texture placed by `matrix` (texture px → map px). */
function fillArea(
  g: Graphics,
  area: Area,
  texture: Texture,
  matrix: Matrix,
  color: number,
  flat: Place['flat'],
): void {
  for (const polygon of area) {
    g.poly(flat(polygon.outer)).fill({ texture, textureSpace: 'global', matrix, color });
    for (const hole of polygon.holes) g.poly(flat(hole)).cut();
  }
}

function drawRoof(
  g: Graphics,
  roof: RoofElement,
  geometry: RoofGeometry,
  outline: Ring,
  cell: number,
  light: RoofLight,
  images: { tiles: Texture; edge: Texture; ridge: Texture; hip: Texture },
  place: Place,
): void {
  const flat = place.flat;
  const s = cell / DD_UNITS_PER_CELL;
  const cos = Math.cos((roof.pitch * Math.PI) / 180);
  const sv = s * cos; // image pixels across a slope, as seen from above
  const plain = tintOf(light, 1);
  const outlineArea = normalizeArea([{ outer: outline, holes: [] }]);
  // Slopes: tiles run downhill, the image's bottom towards the eave.
  for (const face of geometry.faces) {
    const d = unit(face.eave.a, face.eave.b);
    const n = { x: -d.y, y: d.x }; // inward, uphill
    const h = images.tiles.height;
    const origin = { x: face.eave.a.x + n.x * h * sv, y: face.eave.a.y + n.y * h * sv };
    const matrix = place.matrix(d.x * s, d.y * s, -n.x * sv, -n.y * sv, origin.x, origin.y);
    const tint = tintOf(light, faceTilt(face.eave, roof, light));
    g.poly(flat(face.ring)).fill({
      texture: images.tiles,
      textureSpace: 'global',
      matrix,
      color: tint,
    });
    // The eave strip lies on this face along its eave, its bottom on the eave line.
    const he = images.edge.height * sv;
    const strip = [
      face.eave.a,
      face.eave.b,
      { x: face.eave.b.x + n.x * he, y: face.eave.b.y + n.y * he },
      { x: face.eave.a.x + n.x * he, y: face.eave.a.y + n.y * he },
    ];
    const edgeArea = intersectAreas(
      normalizeArea([{ outer: face.ring, holes: [] }]),
      normalizeArea([{ outer: strip, holes: [] }]),
    );
    const edgeOrigin = { x: face.eave.a.x + n.x * he, y: face.eave.a.y + n.y * he };
    fillArea(
      g,
      edgeArea,
      images.edge,
      place.matrix(d.x * s, d.y * s, -n.x * sv, -n.y * sv, edgeOrigin.x, edgeOrigin.y),
      tint,
      flat,
    );
  }
  // Hips, then ridges on top, centred on their lines.
  const line = (texture: Texture, a: Point, b: Point) => {
    const t = unit(a, b);
    const nn = { x: -t.y, y: t.x };
    const half = (texture.height * sv) / 2;
    const quad = [
      { x: a.x - nn.x * half, y: a.y - nn.y * half },
      { x: b.x - nn.x * half, y: b.y - nn.y * half },
      { x: b.x + nn.x * half, y: b.y + nn.y * half },
      { x: a.x + nn.x * half, y: a.y + nn.y * half },
    ];
    const area = intersectAreas(outlineArea, normalizeArea([{ outer: quad, holes: [] }]));
    const origin = { x: a.x - nn.x * half, y: a.y - nn.y * half };
    fillArea(
      g,
      area,
      texture,
      place.matrix(t.x * s, t.y * s, nn.x * sv, nn.y * sv, origin.x, origin.y),
      plain,
      flat,
    );
  };
  for (const hip of geometry.hips) line(images.hip, hip.a, hip.b);
  for (const ridge of geometry.ridges) line(images.ridge, ridge.a, ridge.b);
}
