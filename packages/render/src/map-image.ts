import { isRoofElement, type Floor, type MapState } from '@lumencarta/core';
import { growRing } from '@lumencarta/geometry';
import { Container, Graphics, Rectangle, RenderTexture, type Renderer } from 'pixi.js';
import { FloorContent, openingsGraphics } from './floor-content';
import { drawnShadows } from './sun-shadows';
import { GradingFilter } from './grading';
import { LightMap } from './light-map';
import { createGridLayer, DEFAULT_GRID_STYLE } from './grid-layer';
import { blitTile, exportImageSize, planImageBands, type ImageSize } from './image-plan';
import { MAP_BACKGROUND } from './map-view';
import { RoofView } from './roof-view';
import { TextView } from './text-view';
import type { TextureCache } from './textures';
import { TracingView } from './tracing-view';

export interface MapImageOptions {
  /** Floor to draw; null = the first floor. */
  readonly floorId: string | null;
  readonly pixelsPerGrid: number;
  /** Draw the grid into the image. */
  readonly grid: boolean;
  /** Largest tile edge; at most the GPU's maximum texture size. */
  readonly maxTile: number;
  /** Upper bound of one band in bytes (RGBA). */
  readonly maxBandBytes: number;
  /** Bake the map's light into the image (when the map's lighting is baked); default true. */
  readonly light?: boolean;
  /** Ambient light `rrggbb` instead of the map's (day and night variants). */
  readonly ambient?: string;
  /**
   * Leave the floor's openings transparent (phase 12: the scene package, where the level below
   * shows there). Otherwise they show the background colour, as PNG and dd2vtt have no alpha.
   */
  readonly transparentOpenings?: boolean;
  /**
   * No background at all: transparent wherever the floor has no content and in its openings, with
   * straight (not premultiplied) colours – the floors above the lowest in a Foundry scene
   * (ADR-0020).
   */
  readonly transparentBackground?: boolean;
  /**
   * Roofs (ADR-0024): left out (default: players need to see inside, Q-114), drawn on top
   * ("with"), or drawn alone on a transparent image ("only": a Foundry level's foreground).
   */
  readonly roofs?: 'none' | 'with' | 'only';
  /**
   * Draw the texts for the game master too (ADR-0029). Default: only the texts for all, so no
   * secret gets into the players' image.
   */
  readonly gmTexts?: boolean;
  /**
   * The floor's tracing image (ADR-0028): `under` the map or `over` it, both with its own opacity,
   * or `only` the picture in full. Default: not drawn. Fails when the floor has none or its file
   * is missing. Not for images with a transparent background.
   */
  readonly tracing?: 'under' | 'over' | 'only';
  /** Only this part of the map, in cells (previews of a region). Default: the whole map. */
  readonly region?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /**
   * Called after each tile with the share of tiles done (0–1), and awaited: the export panel's
   * progress, and a pause in which the window can draw it (UI-21).
   */
  readonly onTile?: (done: number) => Promise<void>;
}

/** Whole rows of the image, RGBA, top to bottom. */
export interface MapImageRows {
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/**
 * Renders the map without camera, overlay or selection, tile by tile, and hands the image to
 * `onRows` as bands of whole rows (ADR-0013). Uses the editor's texture cache, so textures are
 * decoded once. Missing textures are drawn as the same visible placeholders as in the editor.
 */
export async function renderMapImage(
  renderer: Renderer,
  textures: TextureCache,
  map: MapState,
  options: MapImageOptions,
  onRows: (rows: MapImageRows) => Promise<void>,
): Promise<ImageSize> {
  const region = options.region ?? { x: 0, y: 0, width: map.widthCells, height: map.heightCells };
  const size = exportImageSize(
    { widthCells: region.width, heightCells: region.height },
    options.pixelsPerGrid,
  );
  const scale = options.pixelsPerGrid / map.cellSizePx;
  // Image pixel (0, 0) is the region's corner.
  const ox = Math.round(region.x * options.pixelsPerGrid);
  const oy = Math.round(region.y * options.pixelsPerGrid);
  const scene = new Container({ label: 'export' });
  const world = new Container({ label: 'export-world' });
  scene.addChild(world);
  world.scale.set(scale);
  const background = new Container({ label: 'export-background' });
  background.addChild(
    new Graphics()
      .rect(0, 0, map.widthCells * map.cellSizePx, map.heightCells * map.cellSizePx)
      .fill({ color: MAP_BACKGROUND }),
  );
  // Beside the light and the look: a container of its own, moved along with the world.
  const beside = new Container({ label: 'export-tracing' });
  beside.scale.set(scale);
  const tracing = options.tracing ? new TracingView(textures) : null;
  const floor = map.floors.find((f) => f.id === options.floorId) ?? map.floors[0];
  if (tracing) {
    beside.addChild(tracing.root);
    if (options.tracing === 'over') {
      world.addChild(background);
    } else {
      beside.addChildAt(background, 0);
      scene.addChildAt(beside, 0);
      if (options.tracing === 'only') world.visible = false;
    }
  } else if (options.transparentBackground !== true) world.addChild(background);
  const content = new FloorContent(textures);
  world.addChild(content.root);
  const roofMode = options.roofs ?? 'none';
  const roofs = roofMode === 'none' ? null : new RoofView(textures);
  // Roofs draw in output pixels themselves (see RoofView), so their root stays unscaled.
  if (roofs) scene.addChild(roofs.root);
  // Texts lie above everything of the map, not on the tracing image alone. An image of the roofs has
  // what of them lies over a roof (Q-189): the rest is in the image of the floor.
  const texts = options.tracing === 'only' ? null : new TextView(textures);
  if (texts) scene.addChild(texts.root);
  const overRoofs =
    texts && roofMode === 'only' ? roofCover(floor, map.cellSizePx, options.pixelsPerGrid) : null;
  if (texts && overRoofs) {
    scene.addChild(overRoofs);
    texts.root.mask = overRoofs;
  }
  const gmTexts = options.gmTexts === true;
  if (options.tracing === 'over') scene.addChild(beside);
  if (roofMode === 'only') world.visible = false;
  const light = new LightMap(textures);
  if (options.grid) {
    world.addChild(
      createGridLayer(
        { widthCells: map.widthCells, heightCells: map.heightCells, cellSize: map.cellSizePx },
        { ...DEFAULT_GRID_STYLE, width: 1 / scale }, // one output pixel
      ),
    );
  }
  try {
    content.update(map, options.floorId);
    content.setZoom(scale);
    // The floor's own image is transparent in its openings (phase 12): the level below shows there.
    const transparent =
      options.transparentOpenings === true ||
      options.transparentBackground === true ||
      roofMode === 'only';
    if (transparent && content.openings.length > 0) {
      const holes = openingsGraphics(content.openings);
      background.addChild(holes);
      background.setMask({ mask: holes, inverse: true });
    }
    light.update(
      options.ambient === undefined
        ? map
        : { ...map, lighting: { ...map.lighting, ambient: options.ambient } },
      options.floorId,
    );
    roofs?.update(map, options.floorId, 'full', scale, true);
    texts?.load(map, options.floorId, gmTexts);
    if (tracing) {
      if (!floor?.tracing)
        throw new Error('This floor has no tracing image. Set one with set_tracing_image.');
      tracing.update(
        floor.tracing,
        map.cellSizePx,
        options.tracing === 'only' ? 1 : floor.tracing.opacity,
      );
    }
    await settle(textures);
    if (tracing && !tracing.ready)
      throw new Error(`The tracing image cannot be read: ${floor?.tracing?.path ?? ''}`);
    // The light acts on the finished image, grid included (dungeondraft-lights.md); then the
    // look grades it (ADR-0021).
    const lit = (options.light ?? true) && light.active;
    const grading = new GradingFilter();
    grading.update(map.look, map.widthCells * map.cellSizePx, map.heightCells * map.cellSizePx);
    world.addChild(grading.frame);
    if (lit) world.addChild(light.sprite);
    const filters = [...(lit ? [light.filter] : []), ...(grading.active ? [grading] : [])];
    if (filters.length > 0) {
      world.filterArea = new Rectangle(
        0,
        0,
        map.widthCells * map.cellSizePx,
        map.heightCells * map.cellSizePx,
      );
      world.filters = filters;
    }
    // Tiles are rendered with a margin, so blurred shadows reach across tile edges without seams:
    // drop shadows (farther while the moon or sun is on) and the blurred edges of long shadows
    // (their area is computed for the whole map, ADR-0023).
    const o = map.shadows.objects;
    const sun = map.lighting.sun?.enabled ? map.lighting.sun : undefined;
    const factor = drawnShadows(map).sun?.factor ?? 1;
    const pad = Math.ceil(
      ((o.enabled ? 3 * o.softness + o.distance * factor : 0) + (sun ? 3 * sun.softness : 0)) *
        map.cellSizePx *
        scale +
        8,
    );
    // extract.pixels reads a whole texture, so each tile size gets its own target (at most four:
    // inner, right edge, bottom edge, corner).
    const targets = new Map<string, RenderTexture>();
    const targetFor = (width: number, height: number): RenderTexture => {
      const key = `${String(width)}x${String(height)}`;
      let t = targets.get(key);
      if (!t) {
        t = RenderTexture.create({ width, height, resolution: 1 });
        targets.set(key, t);
      }
      return t;
    };
    try {
      const inner = Math.max(64, options.maxTile - 2 * pad); // tile plus margin fits the GPU
      const bands = [...planImageBands(size, inner, options.maxBandBytes)];
      const tiles = bands.reduce((sum, b) => sum + b.tiles.length, 0);
      let tilesDone = 0;
      for (const band of bands) {
        const rgba = new Uint8Array(size.width * band.height * 4);
        for (const tile of band.tiles) {
          const target = targetFor(tile.width + 2 * pad, tile.height + 2 * pad);
          world.position.set(pad - tile.x - ox, pad - tile.y - oy);
          roofs?.root.position.copyFrom(world.position);
          beside.position.copyFrom(world.position);
          texts?.root.position.copyFrom(world.position);
          overRoofs?.position.copyFrom(world.position);
          texts?.update(map, options.floorId, {
            gm: gmTexts,
            unit: scale,
            resolution: scale,
            visible: {
              x0: (tile.x + ox) / scale,
              y0: (tile.y + oy) / scale,
              x1: (tile.x + ox + tile.width) / scale,
              y1: (tile.y + oy + tile.height) / scale,
            },
          });
          if (lit)
            light.render(
              renderer,
              {
                x: (tile.x + ox - pad) / scale,
                y: (tile.y + oy - pad) / scale,
                width: (tile.width + 2 * pad) / scale,
                height: (tile.height + 2 * pad) / scale,
              },
              scale,
            );
          renderer.render({
            container: scene,
            target,
            clear: true,
            clearColor: [0, 0, 0, transparent ? 0 : 1],
          });
          const { pixels, width } = renderer.extract.pixels(target);
          if (width !== tile.width + 2 * pad)
            throw new Error(
              `Tile read back with width ${String(width)}, expected ${String(tile.width + 2 * pad)}.`,
            );
          const cropped = cropPixels(pixels, width, pad, tile.width, tile.height);
          // The GPU gives premultiplied colours; image files with alpha need straight ones.
          if (transparent) unpremultiply(cropped);
          blitTile(rgba, size.width, tile, band.y, cropped);
          tilesDone++;
          if (options.onTile) await options.onTile(tilesDone / tiles);
        }
        await onRows({ y: band.y, width: size.width, height: band.height, rgba });
      }
    } finally {
      for (const t of targets.values()) t.destroy(true);
    }
  } finally {
    world.filters = [];
    background.mask = null;
    light.destroy();
    roofs?.destroy();
    if (texts) texts.root.mask = null;
    texts?.destroy();
    tracing?.destroy();
    content.destroy();
    scene.destroy({ children: true });
  }
  return size;
}

/** The outlines of a floor's roofs with their eaves, in output pixels. */
function roofCover(floor: Floor | undefined, cell: number, pixelsPerGrid: number): Graphics {
  const g = new Graphics({ label: 'roof-cover' });
  for (const layer of floor?.layers ?? [])
    if (layer.visible)
      for (const e of layer.elements)
        if (isRoofElement(e)) {
          const k = pixelsPerGrid / cell;
          g.poly(growRing(e.outline, e.overhang * cell).flatMap((p) => [p.x * k, p.y * k])).fill({
            color: 0xffffff,
          });
        }
  return g;
}

/** Waits until every texture is decoded and drawn (draw callbacks run after the decode settles). */
async function settle(textures: TextureCache): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await textures.whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Divides colours by their alpha in place (premultiplied → straight). */
export function unpremultiply(rgba: Uint8Array): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] ?? 0;
    if (a === 0 || a === 255) continue;
    for (let k = 0; k < 3; k++)
      rgba[i + k] = Math.min(255, Math.round(((rgba[i + k] ?? 0) * 255) / a));
  }
}

/** The inner `w` × `h` pixels of an RGBA image of row width `stride`, starting at (`pad`, `pad`). */
function cropPixels(
  pixels: Uint8Array | Uint8ClampedArray,
  stride: number,
  pad: number,
  w: number,
  h: number,
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const src = ((row + pad) * stride + pad) * 4;
    out.set(pixels.subarray(src, src + w * 4), row * w * 4);
  }
  return out;
}
