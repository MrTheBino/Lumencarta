import {
  createBuiltinRegistry,
  EditorSession,
  handleSessionRequest,
  randomIdGenerator,
  type FileAccess,
  type IdGenerator,
} from '@lumencarta/core';
import type { SessionCall } from './tools';

/** A session that lives inside the MCP server process (no app running). */
export function createHeadlessCall(
  files: FileAccess,
  ids: IdGenerator = randomIdGenerator,
): { call: SessionCall; session: EditorSession } {
  const session = new EditorSession({ registry: createBuiltinRegistry(), ids, files });
  return { session, call: (request) => handleSessionRequest(session, request) };
}
