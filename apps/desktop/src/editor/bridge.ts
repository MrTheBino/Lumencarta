import { handleSessionRequest } from '@lumencarta/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { EditorController } from './controller';

/** Must match `REQUEST_EVENT` in src-tauri/src/bridge.rs. */
const REQUEST_EVENT = 'lumencarta://bridge-request';

interface BridgeRequest {
  readonly bridgeId: number;
  readonly request: unknown;
}

/**
 * Answers live MCP requests (ADR-0004) by running them on the editor's own session, so Claude's
 * changes appear immediately and share the editor's undo history. Returns a function to stop.
 */
export async function startBridge(controller: EditorController): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  return listen<BridgeRequest>(REQUEST_EVENT, (event) => {
    const { bridgeId, request } = event.payload;
    void (async () => {
      let result: unknown;
      try {
        result = await handleSessionRequest(controller.session, request, {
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
        });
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
