import { z } from 'zod';
import type { EditorSession } from './session';

/**
 * Session operations as JSON messages. The live bridge (ADR-0004) sends these from the MCP
 * server to the app; both sides validate them with the same schema.
 */
export const SESSION_PROTOCOL_VERSION = 1;

/**
 * How WebP images are written (Q-175): a quality from 1 (smallest file) to 100 (best picture), or
 * "lossless", where every pixel stays the same and the file is many times larger.
 */
export const webpQualitySchema = z.union([z.literal('lossless'), z.number().int().min(1).max(100)]);
export type WebpQuality = z.infer<typeof webpQualitySchema>;
/** About an eighth of the size without loss or less, and hard to tell from it by eye (measured). */
export const DEFAULT_WEBP_QUALITY = 90;

export const sessionRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('getState') }),
  z.object({
    op: z.literal('createMap'),
    options: z
      .object({
        name: z.string().optional(),
        widthCells: z.number().optional(),
        heightCells: z.number().optional(),
        cellSizePx: z.number().optional(),
      })
      .default({}),
    force: z.boolean().default(false),
  }),
  z.object({
    op: z.literal('dispatch'),
    invocation: z.object({ type: z.string(), params: z.unknown() }),
  }),
  z.object({
    op: z.literal('pluginExport'),
    /** The exporter's type, `<plugin id>.<name>`. */
    type: z.string(),
    params: z.unknown(),
    path: z.string().min(1),
  }),
  z.object({ op: z.literal('undo'), steps: z.number().int().min(1).default(1) }),
  z.object({ op: z.literal('redo'), steps: z.number().int().min(1).default(1) }),
  z.object({ op: z.literal('open'), path: z.string().min(1), force: z.boolean().default(false) }),
  z.object({ op: z.literal('save'), path: z.string().min(1).optional() }),
  z.object({
    op: z.literal('export'),
    path: z.string().min(1),
    /**
     * lcscene: a Foundry V14 scene package (ADR-0020) with every floor as a level, or with the floor
     * `floorId` alone.
     */
    format: z.enum(['png', 'webp', 'dd2vtt', 'lcscene']),
    /** Foundry's grid distance for the scene's elevations (lcscene). */
    gridDistance: z.number().positive().default(5),
    /** null: the map's cell size. */
    pixelsPerGrid: z.number().min(16).max(1024).nullable().default(null),
    grid: z.boolean().default(false),
    floorId: z.string().nullable().default(null),
    /** Bake the map's light into the image (false: the image without light). */
    light: z.boolean().default(true),
    /** Ambient light `rrggbb` instead of the map's (day and night variants); null: the map's. */
    ambient: z
      .string()
      .regex(/^[0-9a-f]{6}$/)
      .nullable()
      .default(null),
    /** Draw the roofs into PNG, WebP and dd2vtt (lcscene always has them as foregrounds). */
    roofs: z.boolean().default(false),
    /** Draw the floor's tracing image under the map (not lcscene). */
    tracing: z.boolean().optional(),
    /** Draw the texts for the game master too (ADR-0029). */
    gmTexts: z.boolean().optional(),
    /** How WebP images are compressed (webp, lcscene). */
    quality: webpQualitySchema.default(DEFAULT_WEBP_QUALITY),
  }),
  z.object({
    op: z.literal('preview'),
    floorId: z.string().nullable().default(null),
    /** Part of the map in cells; null: the whole map. */
    region: z
      .object({
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
      })
      .strict()
      .nullable()
      .default(null),
    /** Longest side of the image in pixels. */
    maxSize: z.number().int().min(64).max(2048).default(1024),
    /** The floor's tracing image over the map, or it alone. */
    tracing: z.enum(['none', 'over', 'only']).optional(),
    /** Draw the texts for the game master too (ADR-0029). */
    gmTexts: z.boolean().optional(),
    light: z.boolean().default(true),
    ambient: z
      .string()
      .regex(/^[0-9a-f]{6}$/)
      .nullable()
      .default(null),
  }),
  /** The frame traces of the last gestures in the editor (ADR-0025); live mode only. */
  z.object({ op: z.literal('frameTrace'), clear: z.boolean().default(false) }),
  /**
   * Paints a scripted stroke in the editor, one point per frame through the same code as the
   * mouse, and returns its frame trace (ADR-0025, Q-124); live mode only.
   */
  z.object({
    op: z.literal('stroke'),
    tool: z.enum(['terrain', 'mood']),
    /** Points in cells. */
    points: z.array(z.object({ x: z.number(), y: z.number() }).strict()).min(2),
    /** Brush size in cells; default: the editor's. */
    size: z.number().positive().max(50).optional(),
    /** Terrain slot (1–8); default: the editor's. */
    slot: z.number().int().min(1).max(8).optional(),
  }),
  /** Replays a recording (.lcrec, ADR-0025) into the open map. */
  z.object({ op: z.literal('replay'), path: z.string().min(1), force: z.boolean().default(false) }),
]);

export type SessionRequest = z.input<typeof sessionRequestSchema>;
export type ExportSessionRequest = Extract<z.output<typeof sessionRequestSchema>, { op: 'export' }>;
export type PreviewSessionRequest = Extract<
  z.output<typeof sessionRequestSchema>,
  { op: 'preview' }
>;

export type FrameTraceSessionRequest = Extract<
  z.output<typeof sessionRequestSchema>,
  { op: 'frameTrace' }
>;
export type StrokeSessionRequest = Extract<z.output<typeof sessionRequestSchema>, { op: 'stroke' }>;

export interface SessionHostHandlers {
  /** The editor's frame traces (live mode). */
  readonly frameTrace?: (request: FrameTraceSessionRequest) => Promise<unknown>;
  /** A scripted brush stroke with its frame trace (live mode). */
  readonly stroke?: (request: StrokeSessionRequest) => Promise<unknown>;
  readonly export?: (request: ExportSessionRequest) => Promise<unknown>;
  /**
   * Renders a small image of the map (with baked light) and returns
   * `{ ok, width, height, image: { mimeType, data (base64) } }`.
   */
  readonly preview?: (request: PreviewSessionRequest) => Promise<unknown>;
  /** Writes the text of a plugin export (the host decides which files it may write). */
  readonly writeExport?: (path: string, text: string) => Promise<void>;
}

/** Executes one request on `session`. Never throws for bad input; returns a JSON-safe result. */
export async function handleSessionRequest(
  session: EditorSession,
  request: unknown,
  handlers: SessionHostHandlers = {},
): Promise<unknown> {
  const parsed = sessionRequestSchema.safeParse(request);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'invalid_request',
        message: `Invalid session request: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      },
    };
  }
  const r = parsed.data;
  switch (r.op) {
    case 'getState':
      return { ok: true, ...session.snapshot() };
    case 'createMap': {
      const { name, widthCells, heightCells, cellSizePx } = r.options;
      return session.createMap(
        {
          ...(name !== undefined && { name }),
          ...(widthCells !== undefined && { widthCells }),
          ...(heightCells !== undefined && { heightCells }),
          ...(cellSizePx !== undefined && { cellSizePx }),
        },
        r.force,
      );
    }
    case 'dispatch':
      return session.document.registry.pluginCommands.has(r.invocation.type)
        ? session.runPluginCommand(r.invocation)
        : session.dispatch(r.invocation);
    case 'pluginExport': {
      const result = await session.runPluginExport(r.type, r.params);
      if (!result.ok) return result;
      const extension = `.${result.fileExtension}`;
      if (!r.path.toLowerCase().endsWith(extension)) {
        return {
          ok: false,
          error: {
            code: 'wrong_extension',
            message: `The file must end in ${extension}: "${r.path}"`,
          },
        };
      }
      if (!handlers.writeExport) {
        return {
          ok: false,
          error: { code: 'file_error', message: 'This host cannot write export files.' },
        };
      }
      try {
        await handlers.writeExport(r.path, result.text);
      } catch (error) {
        return {
          ok: false,
          error: {
            code: 'file_error',
            message: `Cannot write "${r.path}": ${error instanceof Error ? error.message : String(error)}`,
          },
        };
      }
      return { ok: true, path: r.path, characters: result.text.length };
    }
    case 'undo':
      return session.undo(r.steps);
    case 'redo':
      return session.redo(r.steps);
    case 'open':
      return session.open(r.path, r.force);
    case 'save':
      return session.save(r.path);
    case 'export':
      if (!handlers.export) {
        return {
          ok: false,
          error: {
            code: 'needs_app',
            message:
              'Exporting renders the map image and needs the Lumencarta app: start the app (the MCP server connects to it automatically) and open the map there. Export without the app comes in phase 9.',
          },
        };
      }
      return handlers.export(r);
    case 'replay':
      return session.replay(r.path, r.force);
    case 'frameTrace':
    case 'stroke': {
      const handler = r.op === 'frameTrace' ? handlers.frameTrace : handlers.stroke;
      if (!handler)
        return {
          ok: false,
          error: {
            code: 'needs_app',
            message:
              'Frame traces measure the running editor: start the Lumencarta app (the MCP server connects to it automatically) and open the map there.',
          },
        };
      return r.op === 'frameTrace' ? handlers.frameTrace?.(r) : handlers.stroke?.(r);
    }
    case 'preview':
      if (!handlers.preview) {
        return {
          ok: false,
          error: {
            code: 'needs_app',
            message:
              'The preview renders the map image and needs the Lumencarta app: start the app (the MCP server connects to it automatically) and open the map there.',
          },
        };
      }
      return handlers.preview(r);
  }
}
