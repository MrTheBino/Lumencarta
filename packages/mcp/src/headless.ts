import {
  createBuiltinRegistry,
  EditorSession,
  handleSessionRequest,
  randomIdGenerator,
  type ExtensionRegistry,
  type FileAccess,
  type IdGenerator,
} from '@lumencarta/core';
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
      }),
  };
}
