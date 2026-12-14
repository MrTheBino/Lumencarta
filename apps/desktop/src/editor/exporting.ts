import {
  DEFAULT_WEBP_QUALITY,
  isConnectionElement,
  toBase64,
  type MapState,
  type WebpQuality,
} from '@lumencarta/core';
import type { PlannedFile } from '@lumencarta/ddpack';
import { serializeDd2vtt, toDd2vtt, toFoundryScene } from '@lumencarta/export';
import { exportImageSize, renderMapImage, type TextureCache } from '@lumencarta/render';
import { invoke } from '@tauri-apps/api/core';
import type { Renderer } from 'pixi.js';

/** The formats a user exports to. */
export type ExportFormat = 'png' | 'webp' | 'dd2vtt';
/** What the sink writes: the export formats, and WebP with alpha for a scene's floors. */
export type SinkFormat = ExportFormat | 'webp-alpha';

export interface ExportRequest {
  readonly path: string;
  readonly format: ExportFormat;
  /** Pixels per grid cell in the image (e.g. 256, or 100–140 for Foundry). */
  readonly pixelsPerGrid: number;
  /** Draw the grid into the image (default off: Foundry draws its own grid). */
  readonly grid: boolean;
  /** Floor to export; null = the first floor. */
  readonly floorId: string | null;
  /** Bake the light into the image (default true; only when the map's lighting is baked). */
  readonly light?: boolean;
  /** Ambient light `rrggbb` instead of the map's (day and night variants). */
  readonly ambient?: string;
  /** Tests: smaller tiles than the GPU allows, to exercise stitching. */
  readonly maxTile?: number;
  /** Draw the roofs on top (default off: players need to see inside, Q-114). */
  readonly roofs?: boolean;
  /** Draw the texts for the game master too (default off: players would read them, ADR-0029). */
  readonly gmTexts?: boolean | undefined;
  /** Draw the floor's tracing image under the map (default off every time, Q-161). */
  readonly tracing?: boolean | undefined;
  /** WebP: how strongly the image is compressed (Q-175). */
  readonly quality?: WebpQuality | undefined;
}

export interface ExportResult {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
}

/** Where exported rows go: the Rust shell, or memory in the browser build (tests). */
export interface ExportSink {
  begin(
    path: string,
    format: SinkFormat,
    width: number,
    height: number,
    dd2vtt: string | null,
    /** WebP only; null: without loss. */
    quality: number | null,
  ): Promise<number>;
  rows(id: number, rgba: Uint8Array): Promise<void>;
  finish(id: number): Promise<number>;
  cancel(id: number): Promise<void>;
  /**
   * Writes a package (a Foundry scene, ADR-0020) from its planned files; file sources are the
   * images exported before and are removed afterwards. Returns its size in bytes.
   */
  writePackage(plan: readonly PlannedFile[], out: string): Promise<number>;
}

export const tauriExportSink: ExportSink = {
  begin: (path, format, width, height, dd2vtt, quality) =>
    invoke<number>('export_begin', { path, format, width, height, dd2vtt, quality }),
  rows: async (id, rgba) => {
    await invoke('export_rows', rgba, { headers: { 'x-export-id': String(id) } });
  },
  finish: (id) => invoke<number>('export_finish', { id }),
  cancel: (id) => invoke('export_cancel', { id }),
  writePackage: (plan, out) =>
    invoke<number>('pack_write', {
      plan: plan.map((f) => (f.type === 'bytes' ? { ...f, bytes: Array.from(f.bytes) } : f)),
      out,
      opened: null,
      removeSources: true,
    }),
};

/** Keeps the last export in memory (browser build): the test reads its pixels. */
export class MemoryExportSink implements ExportSink {
  last: {
    path: string;
    format: SinkFormat;
    width: number;
    height: number;
    rgba: Uint8Array;
    dd2vtt: string | null;
    quality: number | null;
  } | null = null;
  #open: {
    path: string;
    format: SinkFormat;
    width: number;
    height: number;
    rgba: Uint8Array;
    dd2vtt: string | null;
    quality: number | null;
    offset: number;
  } | null = null;

  begin(
    path: string,
    format: SinkFormat,
    width: number,
    height: number,
    dd2vtt: string | null,
    quality: number | null,
  ): Promise<number> {
    this.#open = {
      path,
      format,
      width,
      height,
      dd2vtt,
      quality,
      rgba: new Uint8Array(width * height * 4),
      offset: 0,
    };
    return Promise.resolve(1);
  }
  rows(_id: number, rgba: Uint8Array): Promise<void> {
    if (!this.#open) return Promise.reject(new Error('No running export.'));
    this.#open.rgba.set(rgba, this.#open.offset);
    this.#open.offset += rgba.length;
    return Promise.resolve();
  }
  /** Every finished export by path (a scene's floors). */
  readonly all = new Map<string, NonNullable<MemoryExportSink['last']>>();
  /** Written packages: their plans, with the images they took from `all`. */
  readonly packages = new Map<
    string,
    { plan: readonly PlannedFile[]; images: Map<string, NonNullable<MemoryExportSink['last']>> }
  >();

  finish(): Promise<number> {
    if (!this.#open) return Promise.reject(new Error('No running export.'));
    const { offset, ...done } = this.#open;
    this.last = done;
    this.all.set(done.path, done);
    this.#open = null;
    return Promise.resolve(offset);
  }

  writePackage(plan: readonly PlannedFile[], out: string): Promise<number> {
    const images = new Map<string, NonNullable<MemoryExportSink['last']>>();
    for (const f of plan) {
      if (f.type !== 'file') continue;
      const image = this.all.get(f.file);
      if (!image) return Promise.reject(new Error(`Cannot read "${f.file}" for ${f.path}`));
      images.set(f.path, image);
      this.all.delete(f.file); // like the app: the temporary image is gone
    }
    this.packages.set(out, { plan, images });
    return Promise.resolve(plan.length);
  }
  cancel(): Promise<void> {
    this.#open = null;
    return Promise.resolve();
  }
}

/** The quality as the writer takes it: null is without loss. */
const sinkQuality = (quality: WebpQuality = DEFAULT_WEBP_QUALITY): number | null =>
  quality === 'lossless' ? null : quality;

/** Largest export tile: the GPU's texture limit, at most 4096 (ADR-0013). */
export function maxTileSize(renderer: Renderer): number {
  if ('gl' in renderer) {
    const max = Number(renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_SIZE));
    if (Number.isFinite(max) && max > 0) return Math.min(4096, max);
  }
  return 2048;
}

/** One band of rows is at most this large in the webview. */
const MAX_BAND_BYTES = 64 * 1024 * 1024;

/** At most this often the export pauses to let the window draw its progress (UI-21). */
const PROGRESS_FRAME_MS = 100;

/**
 * Reports the export's progress and lets the window draw it (UI-21): one task later, at most
 * every PROGRESS_FRAME_MS, since each pause costs the editor a frame (many small tiles made an
 * export twice as slow). A message, not a timer: hidden windows (the render mode) throttle
 * timers, not messages.
 */
function progressReporter(onProgress: (done: number) => void): (done: number) => Promise<void> {
  let last = performance.now();
  return async (done) => {
    onProgress(done);
    const now = performance.now();
    if (now - last < PROGRESS_FRAME_MS) return;
    await new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
    last = performance.now();
  };
}

export interface PreviewOptions {
  readonly floorId: string | null;
  /** Longest side in pixels. */
  readonly maxSize: number;
  readonly light: boolean;
  readonly ambient: string | null;
  /** Part of the map in cells; null: the whole map. */
  readonly region: { x: number; y: number; width: number; height: number } | null;
  /** The floor's tracing image over the map, or it alone (ADR-0028). */
  readonly tracing?: 'none' | 'over' | 'only' | undefined;
  /** The texts for the game master too (ADR-0029). */
  readonly gmTexts?: boolean | undefined;
}

/**
 * A small image of the map as the export draws it (light included), PNG as base64: what Claude
 * sees through `bake_preview`.
 */
export async function renderPreview(
  renderer: Renderer,
  textures: TextureCache,
  map: MapState,
  options: PreviewOptions,
): Promise<{ width: number; height: number; image: { mimeType: string; data: string } }> {
  const region = options.region ?? { x: 0, y: 0, width: map.widthCells, height: map.heightCells };
  const pixelsPerGrid = options.maxSize / Math.max(region.width, region.height);
  const size = exportImageSize(
    { widthCells: region.width, heightCells: region.height },
    pixelsPerGrid,
  );
  const rgba = new Uint8ClampedArray(size.width * size.height * 4);
  await renderMapImage(
    renderer,
    textures,
    map,
    {
      floorId: options.floorId,
      pixelsPerGrid,
      grid: false,
      maxTile: maxTileSize(renderer),
      maxBandBytes: MAX_BAND_BYTES,
      light: options.light,
      ...(options.ambient !== null && { ambient: options.ambient }),
      ...(options.region !== null && { region: options.region }),
      ...(options.tracing && options.tracing !== 'none' && { tracing: options.tracing }),
      ...(options.gmTexts === true && { gmTexts: true }),
    },
    (rows) => {
      rgba.set(rows.rgba, rows.y * size.width * 4);
      return Promise.resolve();
    },
  );
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to encode the preview.');
  context.putImageData(new ImageData(rgba, size.width, size.height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const data = toBase64(new Uint8Array(await blob.arrayBuffer()));
  return { width: size.width, height: size.height, image: { mimeType: 'image/png', data } };
}

/**
 * Exports the map: renders it in tiles and streams the rows to `sink`, which writes the file.
 * For dd2vtt, walls and portals come from `toDd2vtt` with the same floor and resolution.
 */
export async function exportMap(
  renderer: Renderer,
  textures: TextureCache,
  map: MapState,
  request: ExportRequest,
  sink: ExportSink,
  onProgress: (done: number) => void = () => undefined,
): Promise<ExportResult> {
  if (!(request.pixelsPerGrid >= 16 && request.pixelsPerGrid <= 1024))
    throw new Error('Pixels per grid cell must be between 16 and 1024.');
  const size = exportImageSize(map, request.pixelsPerGrid);
  const floorId = request.floorId ?? map.floors[0]?.id ?? null;
  const dd2vtt =
    request.format === 'dd2vtt'
      ? serializeDd2vtt(
          toDd2vtt(map, {
            ...(floorId ? { floorId } : {}),
            pixelsPerGrid: request.pixelsPerGrid,
            ...(request.light !== undefined && { light: request.light }),
            ...(request.ambient !== undefined && { ambient: request.ambient }),
          }),
        )
      : null;
  const id = await sink.begin(
    request.path,
    request.format,
    size.width,
    size.height,
    dd2vtt,
    request.format === 'webp' ? sinkQuality(request.quality) : null,
  );
  try {
    await renderMapImage(
      renderer,
      textures,
      map,
      {
        floorId,
        pixelsPerGrid: request.pixelsPerGrid,
        grid: request.grid,
        maxTile: request.maxTile ?? maxTileSize(renderer),
        maxBandBytes: MAX_BAND_BYTES,
        ...(request.light !== undefined && { light: request.light }),
        ...(request.ambient !== undefined && { ambient: request.ambient }),
        ...(request.roofs === true && { roofs: 'with' as const }),
        ...(request.gmTexts === true && { gmTexts: true }),
        ...(request.tracing === true && { tracing: 'under' as const }),
        onTile: progressReporter(onProgress),
      },
      async (rows) => {
        await sink.rows(id, rows.rgba);
      },
    );
    const bytes = await sink.finish(id);
    return { path: request.path, width: size.width, height: size.height, bytes };
  } catch (error) {
    await sink.cancel(id);
    throw error;
  }
}

export interface SceneExportRequest {
  /** Ends in `.lcscene`. */
  readonly path: string;
  /** Pixels per grid cell of the floor images and the scene (100–140 suit Foundry). */
  readonly pixelsPerGrid: number;
  /** Scene units per grid cell in Foundry (default 5 ft). */
  readonly gridDistance?: number;
  /** Bake each floor's light into its image (default true). */
  readonly light?: boolean;
  /** Tests: smaller tiles than the GPU allows. */
  readonly maxTile?: number;
  /** Only this floor, as a scene with one level; null or absent: every floor as a level. */
  readonly floorId?: string | null | undefined;
  /** How strongly the floors' images are compressed (Q-175). */
  readonly quality?: WebpQuality | undefined;
  /** Draw the texts for the game master too (default off, ADR-0029). */
  readonly gmTexts?: boolean | undefined;
  /** The Lumencarta version written into scene.json. */
  readonly app?: string;
}

export interface SceneExportResult {
  readonly path: string;
  readonly levels: number;
  readonly bytes: number;
  readonly warnings: readonly string[];
}

/**
 * The map with one floor, for a scene of its own. Its stairs lead nowhere in that scene, so they are
 * left out here; the image, drawn from the whole map, still shows them.
 */
function oneFloor(map: MapState, floorId: string): MapState {
  const floor = map.floors.find((f) => f.id === floorId);
  if (!floor) throw new Error(`No floor with ID "${floorId}".`);
  const layers = floor.layers.map((l) => ({
    ...l,
    elements: l.elements.filter((e) => !isConnectionElement(e)),
  }));
  return { ...map, name: `${map.name} – ${floor.name}`, floors: [{ ...floor, layers }] };
}

/**
 * The file of each floor when every floor gets its own: the chosen name, the floor's number (so they
 * sort like the building) and its name, without characters that some systems refuse.
 */
export function floorPaths(path: string, floors: readonly { readonly name: string }[]): string[] {
  const dot = path.lastIndexOf('.');
  const digits = String(floors.length).length;
  return floors.map((f, i) => {
    const name = f.name
      .replace(/[\p{Cc}<>:"/\\|?*]/gu, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 60)
      .replace(/^[ .]+|[ .]+$/g, '');
    const number = String(i + 1).padStart(digits, '0');
    return `${path.slice(0, dot)} – ${number}${name ? ` ${name}` : ''}${path.slice(dot)}`;
  });
}

/**
 * Exports the map as a Foundry V14 scene package (`.lcscene`, ADR-0020): scene.json from
 * `toFoundryScene`, and one image per floor – the lowest opaque, the floors above transparent where
 * they have no content and in their openings – rendered and written one at a time.
 */
export async function exportFoundryScene(
  renderer: Renderer,
  textures: TextureCache,
  map: MapState,
  request: SceneExportRequest,
  sink: ExportSink,
  onProgress: (done: number) => void = () => undefined,
): Promise<SceneExportResult> {
  if (!request.path.toLowerCase().endsWith('.lcscene'))
    throw new Error(`A Foundry scene package must end in .lcscene: ${request.path}`);
  if (!(request.pixelsPerGrid >= 16 && request.pixelsPerGrid <= 1024))
    throw new Error('Pixels per grid cell must be between 16 and 1024.');
  const exported = request.floorId ? oneFloor(map, request.floorId) : map;
  const options = {
    pixelsPerGrid: request.pixelsPerGrid,
    ...(request.gridDistance !== undefined && { gridDistance: request.gridDistance }),
    ...(request.app !== undefined && { app: request.app }),
    ...(request.gmTexts === true && { gmTexts: true }),
  };
  const { images } = toFoundryScene(exported, options);
  const size = exportImageSize(map, request.pixelsPerGrid);
  const files: PlannedFile[] = [];
  const total = images.length;
  const report = progressReporter(onProgress);
  for (const [i, image] of images.entries()) {
    const tmp = `${request.path}.image-${String(i)}.webp`;
    const id = await sink.begin(
      tmp,
      image.transparent ? 'webp-alpha' : 'webp',
      size.width,
      size.height,
      null,
      sinkQuality(request.quality),
    );
    try {
      await renderMapImage(
        renderer,
        textures,
        map,
        {
          floorId: image.floorId,
          pixelsPerGrid: request.pixelsPerGrid,
          grid: false,
          maxTile: request.maxTile ?? maxTileSize(renderer),
          maxBandBytes: MAX_BAND_BYTES,
          transparentBackground: image.transparent,
          // A level's foreground holds its roofs alone (ADR-0024); the background has none.
          roofs: image.layer === 'foreground' ? 'only' : 'none',
          ...(request.gmTexts === true && { gmTexts: true }),
          ...(request.light !== undefined && { light: request.light }),
          onTile: (done) => report((i + done) / total),
        },
        async (rows) => {
          await sink.rows(id, rows.rgba);
        },
      );
      await sink.finish(id);
    } catch (error) {
      await sink.cancel(id);
      throw error;
    }
    files.push({ path: image.path, type: 'file', file: tmp });
  }
  // Only now are the sizes of all drawn images known, which the ceilings need (Q-180).
  const scene = toFoundryScene(exported, { ...options, imageSize: (ref) => textures.sizeOf(ref) });
  const plan: PlannedFile[] = [
    {
      path: 'scene.json',
      type: 'bytes',
      bytes: new TextEncoder().encode(`${JSON.stringify(scene.file, null, 1)}\n`),
    },
    ...files,
  ];
  const bytes = await sink.writePackage(plan, request.path);
  // One level per floor; a floor with roofs has two images.
  const levels = exported.floors.length;
  return { path: request.path, levels, bytes, warnings: scene.warnings };
}
