import { z } from 'zod';
import { DRAFT_KINDS, PackSession } from './pack-session';
import type { ToolSpec } from './tools';

const kind = z
  .enum(DRAFT_KINDS)
  .describe(
    'objects, walls, tilesets (floors), patterns (floor patterns), terrain, paths, portals (doors and windows), lights',
  );
const text = z.string();
const color = z
  .string()
  .regex(/^[0-9a-f]{6}$/)
  .nullable()
  .default(null);

/**
 * Tools to make and edit Lumencarta packs (`.lcpack`, phase 14, ADR-0022) – e.g. to sort an
 * artist's folder of images into a pack. They work on a pack draft held by the MCP server, not on
 * the map, in live and headless mode alike. DungeonDraft packs cannot be opened or copied.
 */
export function packTools(
  resolvePath: (path: string) => string,
  session = new PackSession(),
): ToolSpec[] {
  const files = (list: unknown): string[] =>
    Array.isArray(list) ? list.map((f) => resolvePath(String(f))) : [];
  return [
    {
      name: 'create_pack',
      title: 'Create pack',
      description:
        'Starts a new Lumencarta pack (.lcpack) to share or sell: name, author and licence (what others may do with it, e.g. "CC BY 4.0", "All rights reserved"). ' +
        'id is suggested from author and name (lowercase with dashes) when left out; it must never change once shared, as maps find assets by it. ' +
        'Refuses if the open pack has unsaved changes, unless force is true. Not for DungeonDraft packs.\n\n' +
        'Example: {"name":"Dark Forest","author":"Mira","license":"CC BY 4.0"}',
      inputSchema: z.object({
        name: text,
        author: text,
        license: text,
        id: text.optional(),
        version: text.optional(),
        description: text.optional(),
        homepage: text.optional().describe("The artist's page or shop"),
        force: z.boolean().optional(),
      }),
      run: ({ force, ...meta }) =>
        Promise.resolve(session.create(meta as Record<string, string>, force === true)),
    },
    {
      name: 'open_pack',
      title: 'Open pack',
      description:
        'Opens an existing Lumencarta pack (.lcpack) to change it and save a new version. DungeonDraft packs are refused (read-only). ' +
        'Refuses if the open pack has unsaved changes, unless force is true. Returns the pack info, counts per kind and problems.\n\n' +
        'Example: {"path":"packs/mira-dark-forest.lcpack"}',
      inputSchema: z.object({ path: text.min(1), force: z.boolean().optional() }),
      run: ({ path, force }) => session.open(resolvePath(String(path)), force === true),
    },
    {
      name: 'get_pack',
      title: 'Get pack',
      description:
        'Shows the open pack: name, ID, version, author, licence, cover, file, unsaved changes, asset counts per kind, tags, sets, walls, floors and problems.\n\nExample: {}',
      inputSchema: z.object({}),
      run: () => Promise.resolve({ ok: true, ...session.summary() }),
    },
    {
      name: 'set_pack_info',
      title: 'Set pack info',
      description:
        'Changes the open pack\'s info: name, author, license, version (or bump: "patch", "minor", "major"), description, homepage, cover (an image file; null removes it). ' +
        'The id can change only before the pack was opened from a file. Leave out what stays the same.\n\n' +
        'Example: {"bump":"minor","cover":"art/cover.png"}',
      inputSchema: z.object({
        name: text.optional(),
        author: text.optional(),
        license: text.optional(),
        id: text.optional(),
        version: text.optional(),
        bump: z.enum(['patch', 'minor', 'major']).optional(),
        description: text.optional(),
        homepage: text.optional(),
        cover: text.nullable().optional(),
      }),
      run: ({ cover, ...rest }) =>
        Promise.resolve(
          session.setInfo({
            ...(rest as Record<string, never>),
            ...(cover === null && { cover: null }),
            ...(typeof cover === 'string' && { cover: resolvePath(cover) }),
          }),
        ),
    },
    {
      name: 'add_pack_assets',
      title: 'Add images to pack',
      description:
        'Adds image files (PNG, WebP, JPEG) to the open pack as one kind: files (paths) and/or every image below a folder. ' +
        'A footprint in the file name like "_2x1" sets the size in cells, as in DungeonDraft packs. Returns the paths the images got in the pack.\n\n' +
        'Example: {"kind":"objects","folder":"art/furniture"}',
      inputSchema: z.object({
        kind,
        files: z.array(text).optional(),
        folder: text.optional(),
      }),
      run: (args) =>
        session.add(
          args['kind'] as (typeof DRAFT_KINDS)[number],
          files(args['files']),
          typeof args['folder'] === 'string' ? resolvePath(args['folder']) : null,
        ),
    },
    {
      name: 'add_pack_roof',
      title: 'Add roof style to pack',
      description:
        'Adds a roof style to the open pack: a folder textures/roofs/<name>/ with four images as in DungeonDraft – tiles (the roof surface), edge, ridge and hip. ' +
        'Of the given files and the images directly in folder, those named tiles, edge, ridge or hip (any image type) are taken; others are reported as ignored. ' +
        'name defaults to the folder name. check_pack reports parts that are still missing.\n\n' +
        'Example: {"folder":"art/roofs/red_tiles"}',
      inputSchema: z.object({
        name: text.optional(),
        files: z.array(text).optional(),
        folder: text.optional(),
      }),
      run: (args) =>
        session.addRoof(
          typeof args['name'] === 'string' ? args['name'] : null,
          files(args['files']),
          typeof args['folder'] === 'string' ? resolvePath(args['folder']) : null,
        ),
    },
    {
      name: 'remove_pack_assets',
      title: 'Remove images from pack',
      description:
        'Removes assets (their paths in the pack, e.g. "textures/objects/crate_1x1.png") with their tags and definitions. Maps that use them will show placeholders.\n\n' +
        'Example: {"paths":["textures/objects/crate_1x1.png"]}',
      inputSchema: z.object({ paths: z.array(text).min(1) }),
      run: ({ paths }) => Promise.resolve(session.remove(paths as string[])),
    },
    {
      name: 'tag_pack_assets',
      title: 'Tag pack images',
      description:
        'Gives assets of the open pack a tag (as DungeonDraft tags: users search and filter by them), or removes it with remove: true.\n\n' +
        'Example: {"paths":["textures/objects/crate_1x1.png"],"tag":"Containers"}',
      inputSchema: z.object({
        paths: z.array(text).min(1),
        tag: text.min(1),
        remove: z.boolean().optional(),
      }),
      run: ({ paths, tag, remove }) =>
        Promise.resolve(session.tag(paths as string[], String(tag), remove === true)),
    },
    {
      name: 'set_pack_set',
      title: 'Set a tag set',
      description:
        'Sets which tags belong to a set (groups of tags, e.g. set "Tavern" with tags "Furniture", "Food"); an empty list removes the set.\n\n' +
        'Example: {"set":"Tavern","tags":["Furniture","Food"]}',
      inputSchema: z.object({ set: text.min(1), tags: z.array(text) }),
      run: ({ set, tags }) => Promise.resolve(session.set(String(set), tags as string[])),
    },
    {
      name: 'define_pack_wall',
      title: 'Use an image as a wall',
      description:
        'Makes an image of the open pack a wall style (a wall definition, as in DungeonDraft packs). Its end cap is the image with "_end" before the extension, if the pack has it. color: "rrggbb" or null.\n\n' +
        'Example: {"path":"textures/walls/granite.png"}',
      inputSchema: z.object({ path: text.min(1), color }),
      run: ({ path, color: c }) =>
        Promise.resolve(
          session.define('wall', String(path), undefined, (c as string | null) ?? null),
        ),
    },
    {
      name: 'define_pack_floor',
      title: 'Use an image as a floor',
      description:
        'Makes an image of the open pack a floor style (a tileset definition) with a name shown to users. color: "rrggbb" or null.\n\n' +
        'Example: {"path":"textures/tilesets/moss.png","name":"Moss floor"}',
      inputSchema: z.object({ path: text.min(1), name: text.optional(), color }),
      run: ({ path, name, color: c }) =>
        Promise.resolve(
          session.define(
            'floor',
            String(path),
            name as string | undefined,
            (c as string | null) ?? null,
          ),
        ),
    },
    {
      name: 'check_pack',
      title: 'Check pack',
      description:
        'Checks the open pack before saving: errors (block saving: missing name, author, licence, a bad ID, duplicate or non-image files, definitions without their image) and warnings ' +
        '(a wall without end cap, large images, no cover); for an opened pack also what the new version changes (added, removed, renamed, retagged).\n\nExample: {}',
      inputSchema: z.object({}),
      run: () => Promise.resolve(session.check()),
    },
    {
      name: 'save_pack',
      title: 'Save pack',
      description:
        'Saves the open pack as a .lcpack file (to path, or the file it was opened from). Refused while check_pack finds errors. ' +
        'A new version of an opened pack that removes or renames assets, or keeps its version number, is refused with code "needs_confirmation" ' +
        'and the list of changes: raise the version (set_pack_info bump) and/or save again with confirm: true.\n\n' +
        'Example: {"path":"packs/mira-dark-forest.lcpack"}',
      inputSchema: z.object({ path: text.optional(), confirm: z.boolean().optional() }),
      run: ({ path, confirm }) =>
        session.save(typeof path === 'string' ? resolvePath(path) : null, confirm === true),
    },
  ];
}
