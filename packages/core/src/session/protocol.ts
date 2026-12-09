import { z } from 'zod';
import type { EditorSession } from './session';

/**
 * Session operations as JSON messages. The live bridge (ADR-0004) sends these from the MCP
 * server to the app; both sides validate them with the same schema.
 */
export const SESSION_PROTOCOL_VERSION = 1;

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
  z.object({ op: z.literal('undo'), steps: z.number().int().min(1).default(1) }),
  z.object({ op: z.literal('redo'), steps: z.number().int().min(1).default(1) }),
  z.object({ op: z.literal('open'), path: z.string().min(1), force: z.boolean().default(false) }),
  z.object({ op: z.literal('save'), path: z.string().min(1).optional() }),
]);

export type SessionRequest = z.input<typeof sessionRequestSchema>;

/** Executes one request on `session`. Never throws for bad input; returns a JSON-safe result. */
export async function handleSessionRequest(
  session: EditorSession,
  request: unknown,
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
      return session.dispatch(r.invocation);
    case 'undo':
      return session.undo(r.steps);
    case 'redo':
      return session.redo(r.steps);
    case 'open':
      return session.open(r.path, r.force);
    case 'save':
      return session.save(r.path);
  }
}
