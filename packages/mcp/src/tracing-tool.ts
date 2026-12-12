import { open } from 'node:fs/promises';
import { readImageSize } from '@lumencarta/ddpack';
import type { SessionCall, ToolSpec } from './tools';

/** Enough to find the size in a JPEG with a long description in front of the image. */
const HEADER_BYTES = 1024 * 1024;

interface Floor {
  readonly id: string;
  readonly tracing?: { readonly path: string; readonly width: number };
}

/** The size of a picture file in pixels, or why it cannot be used. */
export type PictureSize = (path: string) => Promise<{ width: number; height: number } | string>;

export const nodePictureSize: PictureSize = async (path) => {
  try {
    const file = await open(path);
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
      return (
        readImageSize(new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead)) ??
        `"${path}" is not a PNG, WebP or JPEG picture.`
      );
    } finally {
      await file.close();
    }
  } catch (error) {
    return `Cannot read "${path}": ${error instanceof Error ? error.message : String(error)}`;
  }
};

async function tracingOf(call: SessionCall, floorId: unknown): Promise<Floor['tracing']> {
  const state = (await call({ op: 'getState' })) as { map?: { floors?: readonly Floor[] } };
  return state.map?.floors?.find((f) => f.id === floorId)?.tracing;
}

/**
 * `set_tracing_image` that refuses files it cannot read before it changes the map, and answers
 * with the picture's size, which fitting it to the grid needs.
 */
export function checkingPicture(tool: ToolSpec, sizeOf: PictureSize): ToolSpec {
  return {
    ...tool,
    description: `${tool.description}\nAlso returns picture: its size in pixels, and how many pixels one cell has now.`,
    run: async (args, call) => {
      if (typeof args['path'] === 'string') {
        const size = await sizeOf(args['path']);
        if (typeof size === 'string')
          return { ok: false, error: { code: 'file_error', message: size } };
      }
      const result = await tool.run(args, call);
      const tracing = await tracingOf(call, args['floorId']);
      const size = tracing ? await sizeOf(tracing.path) : null;
      if (!tracing || !size || typeof size === 'string') return result;
      return {
        ...(result as object),
        picture: { ...size, pixelsPerCell: size.width / tracing.width },
      };
    },
  };
}
