/**
 * Installing plugins (P11-05, Q-078): reading a `.lcplugin` file (a stored zip like a Lumencarta
 * pack, ADR-0018) or a folder, and what the user is asked before it is installed.
 */
import { checkLocalHeader, memorySource, readZipIndex } from '@lumencarta/ddpack';
import { parseManifest, type PluginManifest } from '@lumencarta/plugin-api/host';

/** One file of a plugin: a plain name and its text. */
export interface PluginFile {
  readonly name: string;
  readonly text: string;
}

const decoder = new TextDecoder('utf-8', { fatal: true });

/** The files of a `.lcplugin` (all at the top of the archive, stored, text). */
export async function readLcplugin(bytes: Uint8Array, fileName: string): Promise<PluginFile[]> {
  const source = memorySource(bytes);
  const entries = await readZipIndex(source, fileName);
  const files: PluginFile[] = [];
  for (const entry of entries) {
    if (entry.path.endsWith('/')) continue; // a folder entry
    if (entry.path.includes('/'))
      throw new Error(
        `${fileName}: plugin files must be at the top of the archive, not in "${entry.path}". Build it with pnpm build:plugins --pack.`,
      );
    await checkLocalHeader(source, entry, fileName);
    try {
      files.push({
        name: entry.path,
        text: decoder.decode(await source.read(entry.offset, entry.size)),
      });
    } catch {
      throw new Error(`${fileName}: "${entry.path}" is not a text file.`);
    }
  }
  return files;
}

export interface InstallPreview {
  readonly manifest: PluginManifest;
  /** The installed version this replaces, or null for a new plugin. */
  readonly replaces: string | null;
  /** Permissions it asks for that were not granted before. */
  readonly newPermissions: readonly string[];
}

const PERMISSION_TEXT: Record<string, string> = {
  'files.read': 'read files',
  'files.write': 'write files',
};

/**
 * Checks the files of a plugin before installing: a valid plugin.json for this API and its script.
 * `installed`: versions of the installed plugins by id; `granted`: their granted permissions.
 */
export function previewInstall(
  files: readonly PluginFile[],
  installed: ReadonlyMap<string, string>,
  granted: (id: string) => readonly string[],
): { ok: true; preview: InstallPreview } | { ok: false; message: string } {
  const manifestFile = files.find((f) => f.name === 'plugin.json');
  if (!manifestFile) return { ok: false, message: 'This is not a plugin: it has no plugin.json.' };
  const parsed = parseManifest(manifestFile.text);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const manifest = parsed.manifest;
  if (!files.some((f) => f.name === manifest.main))
    return { ok: false, message: `The plugin's script "${manifest.main}" is missing.` };
  const before = granted(manifest.id);
  return {
    ok: true,
    preview: {
      manifest,
      replaces: installed.get(manifest.id) ?? null,
      newPermissions: manifest.permissions.filter((p) => !before.includes(p)),
    },
  };
}

/** The question shown before installing; with permissions, installing grants them. */
export function installQuestion(p: InstallPreview): string {
  const m = p.manifest;
  const what =
    p.replaces === null
      ? `Install the plugin "${m.name}" ${m.version}${m.author ? ` by ${m.author}` : ''}?`
      : `Update the plugin "${m.name}" from ${p.replaces} to ${m.version}?`;
  const asks =
    p.newPermissions.length > 0
      ? `\n\nIt asks to ${p.newPermissions.map((x) => PERMISSION_TEXT[x] ?? x).join(' and ')}. Installing allows this; you can take it back under Plugins.`
      : '\n\nIt asks for no permissions: it cannot read or write files.';
  return `${what}${m.description ? `\n\n${m.description}` : ''}${asks}`;
}
