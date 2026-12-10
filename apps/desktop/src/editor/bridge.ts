import {
  createBuiltinRegistry,
  CURRENT_FORMAT,
  FILE_FORMAT,
  handleSessionRequest,
  parseMap,
  type SessionHostHandlers,
} from '@lumencarta/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { EditorController } from './controller';

/** Must match `REQUEST_EVENT` in src-tauri/src/bridge.rs. */
const REQUEST_EVENT = 'lumencarta://bridge-request';

interface BridgeRequest {
  readonly bridgeId: number;
  readonly request: unknown;
}

/** The operations only the app can run (they need its renderer or its file access). */
export function appHandlers(controller: EditorController): SessionHostHandlers {
  return {
    writeExport: (path, text) => invoke<undefined>('write_text_file', { path, contents: text }),
    importDungeondraft: async (r) => {
      if (controller.session.document.history.isDirty && !r.force)
        return {
          ok: false,
          error: {
            code: 'unsaved_changes',
            message:
              'The open map has unsaved changes. Save it first, or repeat with force: true to discard them.',
          },
        };
      let text: string;
      try {
        text = await invoke<string>('read_import_file', { path: r.path });
      } catch (error) {
        return { ok: false, error: { code: 'file_error', message: String(error) } };
      }
      const name = (r.path.split(/[\\/]/).at(-1) ?? 'Imported map').replace(
        /\.dungeondraft_map$/,
        '',
      );
      const result = controller.importDungeondraftResult(text, name);
      return result.ok
        ? { ok: true, ...controller.session.snapshot(), warnings: result.warnings }
        : { ok: false, error: { code: 'invalid_map', message: result.message } };
    },
    preview: (r) => controller.previewImage(r),
    export: async (r) => {
      const { ambient, ...rest } = r;
      const done = await controller.exportMap({
        ...rest,
        pixelsPerGrid: r.pixelsPerGrid ?? controller.session.document.state.cellSizePx,
        ...(ambient !== null && { ambient }),
      });
      return done
        ? { ok: true, ...done }
        : {
            ok: false,
            error: {
              code: 'export_failed',
              message: controller.lastError() ?? 'The export failed; see the editor.',
            },
          };
    },
  };
}

/** Answers bridge requests with `answer`; failures become an `app_error` result. */
function serveBridge(answer: (request: unknown) => Promise<unknown>): Promise<() => void> {
  return listen<BridgeRequest>(REQUEST_EVENT, (event) => {
    const { bridgeId, request } = event.payload;
    void (async () => {
      let result: unknown;
      try {
        result = await answer(request);
      } catch (error) {
        result = {
          ok: false,
          error: {
            code: 'app_error',
            message: `The editor failed to run the request: ${error instanceof Error ? error.message : String(error)}`,
          },
        };
      }
      await invoke('bridge_response', { bridgeId, result });
    })();
  });
}

/**
 * Answers live MCP requests (ADR-0004) by running them on the editor's own session, so Claude's
 * changes appear immediately and share the editor's undo history. Returns a function to stop.
 */
export async function startBridge(controller: EditorController): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const handlers = appHandlers(controller);
  return serveBridge((request) => handleSessionRequest(controller.session, request, handlers));
}

const registry = createBuiltinRegistry();

/**
 * The hidden render mode (ADR-0017): the MCP server without a running editor sends
 * `{op: "render", map, request}`, where `request` is a `preview` or `export` session request.
 * The map is validated like a map file, taken over (this app has no user and no history worth
 * keeping) and rendered with the editor's own code, so images equal the editor's.
 */
export async function answerRenderRequest(
  controller: EditorController,
  raw: unknown,
): Promise<unknown> {
  const message = raw as { op?: unknown; map?: unknown; request?: { op?: unknown } } | null;
  if (message?.op !== 'render' || !message.request)
    return {
      ok: false,
      error: {
        code: 'invalid_request',
        message: 'The render mode answers only {op: "render", map, request}.',
      },
    };
  if (message.request.op !== 'preview' && message.request.op !== 'export')
    return {
      ok: false,
      error: { code: 'invalid_request', message: 'Only preview and export can be rendered.' },
    };
  const parsed = parseMap(
    JSON.stringify({
      format: FILE_FORMAT,
      version: CURRENT_FORMAT.currentVersion,
      map: message.map,
    }),
    CURRENT_FORMAT,
    registry,
  );
  if (!parsed.ok)
    return { ok: false, error: { code: 'invalid_map', message: parsed.error.message } };
  const adopted = controller.session.adoptMap(parsed.map, true);
  if (!adopted.ok) return adopted;
  const { preview, export: exportImage } = appHandlers(controller);
  return handleSessionRequest(controller.session, message.request, {
    ...(preview && { preview }),
    ...(exportImage && { export: exportImage }),
  });
}

/**
 * Serves render requests (hidden render mode) instead of the live editor bridge. Tells the shell
 * to open the bridge only after the listener is in place and `ready` (the packs) has settled.
 */
export async function startRenderService(
  controller: EditorController,
  ready: Promise<void>,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const stop = await serveBridge((request) => answerRenderRequest(controller, request));
  await ready;
  await invoke('render_service_ready');
  return stop;
}
