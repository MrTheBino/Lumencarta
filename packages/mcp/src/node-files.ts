import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import type { FileAccess } from '@lumencarta/core';

/** File access for the headless MCP server. Writes are atomic (temporary file, then rename). */
export const nodeFiles: FileAccess = {
  read: (path) => readFile(path, 'utf8'),
  async write(path, text) {
    const tmp = `${path}.tmp`;
    await writeFile(tmp, text, 'utf8');
    try {
      await rename(tmp, path);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  },
};
