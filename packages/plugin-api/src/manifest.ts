import { z } from 'zod';
import { API_VERSION } from './define';
import { PERMISSIONS } from './protocol';

/** `plugin.json`: who the plugin is, which API it needs and what it may ask for. */
export const pluginManifestSchema = z
  .object({
    id: z
      .string()
      .regex(
        /^[a-z][a-z0-9-]{1,39}$/,
        'id: 2–40 lower case letters, digits and dashes, starting with a letter (e.g. "random-traps").',
      ),
    name: z.string().min(1).max(80),
    version: z.string().regex(/^\d+\.\d+\.\d+([-+].*)?$/, 'version: semver, e.g. "1.0.0".'),
    /** Major version of the plugin API the plugin was written for. */
    apiVersion: z.number().int().min(1),
    description: z.string().max(500).default(''),
    author: z.string().max(200).default(''),
    license: z.string().max(100).default(''),
    /** The plugin's script, relative to plugin.json (a single bundled file). */
    main: z
      .string()
      .regex(
        /^[A-Za-z0-9._-]+\.js$/,
        'main: the file name of the bundled script, e.g. "plugin.js".',
      ),
    permissions: z.array(z.enum(PERMISSIONS)).default([]),
  })
  .strict();

export type PluginManifest = z.output<typeof pluginManifestSchema>;

export type ManifestResult =
  | { readonly ok: true; readonly manifest: PluginManifest }
  | { readonly ok: false; readonly message: string };

/** Reads and checks plugin.json; the message says what to fix. */
export function parseManifest(text: string): ManifestResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      message: `plugin.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const parsed = pluginManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: `plugin.json: ${parsed.error.issues.map((i) => (i.path.length > 0 && !i.message.startsWith(String(i.path[0])) ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ')}`,
    };
  }
  if (parsed.data.apiVersion !== API_VERSION) {
    return {
      ok: false,
      message: `Plugin "${parsed.data.id}" needs plugin API ${String(parsed.data.apiVersion)}; this Lumencarta offers API ${String(API_VERSION)}.`,
    };
  }
  return { ok: true, manifest: parsed.data };
}

/** `random-traps` + `scatter` → type `random-traps.scatter`, MCP tool `random_traps_scatter`. */
export function pluginNames(pluginId: string, name: string): { type: string; mcpName: string } {
  return { type: `${pluginId}.${name}`, mcpName: `${pluginId}_${name}`.replaceAll('-', '_') };
}
