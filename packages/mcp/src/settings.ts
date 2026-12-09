import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Same locations as the desktop app (ADR-0010). */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config'), 'lumencarta');
}

export function cacheDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env['XDG_CACHE_HOME'] ?? join(homedir(), '.cache'), 'lumencarta');
}

export interface PacksDirSetting {
  readonly dir: string | null;
  /** Where the value came from, for messages. */
  readonly source: 'LUMENCARTA_PACKS_DIR' | 'settings.json' | 'none';
}

/** The pack folder: `LUMENCARTA_PACKS_DIR`, else `packsDir` in settings.json, else none. */
export async function resolvePacksDir(
  env: NodeJS.ProcessEnv = process.env,
): Promise<PacksDirSetting> {
  const override = env['LUMENCARTA_PACKS_DIR'];
  if (override) return { dir: override, source: 'LUMENCARTA_PACKS_DIR' };
  try {
    const raw = JSON.parse(await readFile(join(configDir(env), 'settings.json'), 'utf8')) as {
      packsDir?: unknown;
    };
    if (typeof raw.packsDir === 'string' && raw.packsDir.length > 0)
      return { dir: raw.packsDir, source: 'settings.json' };
  } catch {
    // no settings yet
  }
  return { dir: null, source: 'none' };
}
