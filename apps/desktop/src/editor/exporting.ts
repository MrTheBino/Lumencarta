import { toBase64, type MapState } from '@lumencarta/core';
import { serializeDd2vtt, toDd2vtt } from '@lumencarta/export';
import { exportImageSize, renderMapImage, type TextureCache } from '@lumencarta/render';
import { invoke } from '@tauri-apps/api/core';
import type { Renderer } from 'pixi.js';

export type ExportFormat = 'png' | 'webp' | 'dd2vtt';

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
    format: ExportFormat,
    width: number,
    height: number,
    dd2vtt: string | null,
  ): Promise<number>;
  rows(id: number, rgba: Uint8Array): Promise<void>;
  finish(id: number): Promise<number>;
  cancel(id: number): Promise<void>;
}

export const tauriExportSink: ExportSink = {
  begin: (path, format, width, height, dd2vtt) =>
    invoke<number>('export_begin', { path, format, width, height, dd2vtt }),
  rows: async (id, rgba) => {
    await invoke('export_rows', rgba, { headers: { 'x-export-id': String(id) } });
  },
  finish: (id) => invoke<number>('export_finish', { id }),
  cancel: (id) => invoke('export_cancel', { id }),
};

/** Keeps the last export in memory (browser build): the test reads its pixels. */
export class MemoryExportSink implements ExportSink {
  last: {
    path: string;
    format: ExportFormat;
    width: number;
    height: number;
    rgba: Uint8Array;
    dd2vtt: string | null;
  } | null = null;
  #open: {
    path: string;
    format: ExportFormat;
    width: number;
    height: number;
    rgba: Uint8Array;
    dd2vtt: string | null;
    offset: number;
  } | null = null;

  begin(
    path: string,
    format: ExportFormat,
    width: number,
    height: number,
    dd2vtt: string | null,
  ): Promise<number> {
    this.#open = {
      path,
      format,
      width,
      height,
      dd2vtt,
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
  finish(): Promise<number> {
    if (!this.#open) return Promise.reject(new Error('No running export.'));
    const { offset, ...done } = this.#open;
    this.last = done;
    this.#open = null;
    return Promise.resolve(offset);
  }
  cancel(): Promise<void> {
    this.#open = null;
    return Promise.resolve();
  }
}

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

export interface PreviewOptions {
  readonly floorId: string | null;
  /** Longest side in pixels. */
  readonly maxSize: number;
  readonly light: boolean;
  readonly ambient: string | null;
  /** Part of the map in cells; null: the whole map. */
  readonly region: { x: number; y: number; width: number; height: number } | null;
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
  const id = await sink.begin(request.path, request.format, size.width, size.height, dd2vtt);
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
      },
      async (rows) => {
        await sink.rows(id, rows.rgba);
        onProgress((rows.y + rows.height) / size.height);
      },
    );
    const bytes = await sink.finish(id);
    return { path: request.path, width: size.width, height: size.height, bytes };
  } catch (error) {
    await sink.cancel(id);
    throw error;
  }
}
