import {
  createBuiltinRegistry,
  EditorSession,
  handleSessionRequest,
  randomIdGenerator,
  type ExtensionRegistry,
  type FileAccess,
  type IdGenerator,
} from '@lumencarta/core';
import { DungeondraftImportError, importDungeondraftMap } from '@lumencarta/export';
import type { RenderService } from './render-service';
import type { SessionCall } from './tools';

/**
 * A session that lives inside the MCP server process (no app running). With a render service,
 * previews and exports render the session's map in the hidden app (ADR-0017).
 */
export function createHeadlessCall(
  files: FileAccess,
  ids: IdGenerator = randomIdGenerator,
  render?: RenderService,
  registry: ExtensionRegistry = createBuiltinRegistry(),
): { call: SessionCall; session: EditorSession } {
  const session = new EditorSession({ registry, ids, files });
  return {
    session,
    call: (request) =>
      handleSessionRequest(session, request, {
        ...(render && {
          preview: (r) => render.render(session.document.state, r),
          export: (r) => render.render(session.document.state, r),
        }),
        writeExport: (path, text) => files.write(path, text),
        importDungeondraft: async (r) => {
          const guard = session.document.history.isDirty && !r.force;
          if (guard)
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
            text = await files.read(r.path);
          } catch (error) {
            return {
              ok: false,
              error: {
                code: 'file_error',
                message: `Cannot read "${r.path}": ${error instanceof Error ? error.message : String(error)}`,
              },
            };
          }
          return importInto(session, text, nameOf(r.path), ids);
        },
      }),
  };
}

/** The map name from a file path: the file name without `.dungeondraft_map`. */
export function nameOf(path: string): string {
  return (path.split(/[\\/]/).at(-1) ?? 'Imported map').replace(/\.dungeondraft_map$/, '');
}

/** Imports DungeonDraft map text into the session; the result lists the import warnings. */
export function importInto(
  session: EditorSession,
  text: string,
  name: string,
  ids: IdGenerator,
): unknown {
  try {
    const { map, warnings } = importDungeondraftMap(text, { name, ids });
    const adopted = session.adoptMap(map, true);
    return adopted.ok ? { ...adopted, warnings } : adopted;
  } catch (error) {
    return {
      ok: false,
      error: {
        code: error instanceof DungeondraftImportError ? 'invalid_map' : 'import_failed',
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
