import { z } from 'zod';
import {
  ASSET_SCALE_LIMITS,
  assetShadowSchema,
  opacitySchema,
  isAssetElement,
  storedAssetColor,
  type AssetElement,
} from '../../elements/asset';
import { colorAdjustSchema, gradientSchema, tintModeSchema } from '../../elements/surface-color';
import { colorSchema, idSchema, objectShadowSchema, wallShadowSchema } from '../../model/schema';
import { OBJECT_HEIGHT_LIMITS } from '../../model/sun';
import type { Element, ShadowStyle } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';
import { layerPatch, patchLayers } from './patch';

const changeSchema = z
  .object({
    id: idSchema,
    x: z.number().optional(),
    y: z.number().optional(),
    /** Added to x and y (for moving several assets together). */
    dx: z.number().optional(),
    dy: z.number().optional(),
    rotation: z.number().optional(),
    scale: z.number().min(ASSET_SCALE_LIMITS.min).max(ASSET_SCALE_LIMITS.max).optional(),
    mirror: z.boolean().optional(),
    tint: colorSchema.nullable().optional(),
    tintMode: tintModeSchema.optional(),
    gradient: gradientSchema.nullable().optional(),
    adjust: colorAdjustSchema.nullable().optional(),
    shadow: assetShadowSchema.optional(),
    blocksLight: z.boolean().optional(),
    opacity: opacitySchema.optional(),
    height: z
      .number()
      .min(OBJECT_HEIGHT_LIMITS.min)
      .max(OBJECT_HEIGHT_LIMITS.max)
      .nullable()
      .optional(),
  })
  .strict();

export const updateAssets = defineCommand({
  type: 'asset.update',
  mcpName: 'update_assets',
  title: 'Change objects',
  description:
    'Changes one or several placed assets in one undo step: position (x, y in map pixels, or dx, dy to move by), rotation (degrees clockwise), ' +
    'scale, mirror, tint ("rrggbb" or null), tintMode, adjust and gradient (as in place_asset; null: none; a tint takes the place of a gradient and the other way round; on many objects three or four fixed colours per image, not a random one each, or the map becomes slow to draw), shadow ("default", "none" or own values), blocksLight (casts light shadows by its outline), ' +
    'height (cells, for the long shadows of moon or sun light; null: the default for its kind, e.g. trees 4, tables 0.75, rugs 0), ' +
    'opacity (0–1, 1 = opaque; the drop shadow fades with it). Leave out what stays the same. ' +
    'layerId moves them to another layer (on top); order "front" / "back" moves them within their layer.',
  params: z
    .object({
      assets: z.array(changeSchema).min(1),
      layerId: idSchema.optional(),
      order: z.enum(['front', 'back', 'forward', 'backward']).optional(),
    })
    .strict(),
  example: { assets: [{ id: 'id-7', rotation: 45, tint: 'c08040' }] },
  apply(state, p) {
    const byId = new Map(p.assets.map((a) => [a.id, a]));
    if (byId.size !== p.assets.length)
      return fail('invalid_params', 'Each asset may appear only once.');
    if (p.assets.some((a) => a.tint && a.gradient))
      return fail('invalid_params', 'Give either a tint or a gradient, not both.');
    // Find every asset first: all or nothing.
    const where = new Map<string, { floor: number; layer: number }>();
    state.floors.forEach((f, fi) => {
      f.layers.forEach((l, li) => {
        l.elements.forEach((e) => {
          if (byId.has(e.id)) {
            if (isAssetElement(e)) where.set(e.id, { floor: fi, layer: li });
          }
        });
      });
    });
    for (const a of p.assets) {
      if (!where.has(a.id))
        return fail('not_found', `No asset with ID "${a.id}". Use get_map_state to list elements.`);
    }
    const target = p.layerId;
    if (target !== undefined && !state.floors.some((f) => f.layers.some((l) => l.id === target)))
      return fail('not_found', `No layer with ID "${target}". Use get_map_state to list layers.`);
    const changed = (e: AssetElement): AssetElement => {
      const c = byId.get(e.id);
      if (!c) return e;
      const plain: AssetElement = { ...e };
      delete (plain as { blocksLight?: true }).blocksLight;
      delete (plain as { height?: number }).height;
      delete (plain as { opacity?: number }).opacity;
      delete (plain as { tintMode?: unknown }).tintMode;
      delete (plain as { adjust?: unknown }).adjust;
      delete (plain as { gradient?: unknown }).gradient;
      // The newly given one of tint and gradient replaces the other.
      const tint = c.tint === undefined ? (c.gradient ? null : e.tint) : c.tint;
      const blocks = c.blocksLight ?? e.blocksLight === true;
      const height = c.height === undefined ? e.height : (c.height ?? undefined);
      const opacity = c.opacity ?? e.opacity ?? 1;
      return {
        ...plain,
        ...(blocks && { blocksLight: true as const }),
        ...(height !== undefined && { height }),
        ...(opacity < 1 && { opacity }),
        x: (c.x ?? e.x) + (c.dx ?? 0),
        y: (c.y ?? e.y) + (c.dy ?? 0),
        rotation: c.rotation ?? e.rotation,
        scale: c.scale ?? e.scale,
        mirror: c.mirror ?? e.mirror,
        tint,
        ...storedAssetColor(
          tint,
          c.tintMode ?? e.tintMode,
          c.adjust === undefined ? e.adjust : c.adjust,
          c.gradient === undefined ? e.gradient : c.gradient,
        ),
        shadow: c.shadow ?? e.shadow,
      };
    };
    // New element lists per layer; then one multi-layer patch (exact undo).
    const lists = new Map<string, Element[]>();
    const moved: AssetElement[] = [];
    for (const floor of state.floors) {
      for (const layer of floor.layers) {
        if (!layer.elements.some((e) => byId.has(e.id))) continue;
        const mine = layer.elements
          .filter((e): e is AssetElement => byId.has(e.id) && isAssetElement(e))
          .map(changed);
        const others = layer.elements.filter((e) => !byId.has(e.id));
        let elements: Element[];
        if (target !== undefined && target !== layer.id) {
          moved.push(...mine);
          elements = others;
        } else if (p.order === 'front') elements = [...others, ...mine];
        else if (p.order === 'back') elements = [...mine, ...others];
        else {
          elements = layer.elements.map((e) =>
            isAssetElement(e) && byId.has(e.id) ? changed(e) : e,
          );
          if (p.order === 'forward' || p.order === 'backward') {
            const step = p.order === 'forward' ? 1 : -1;
            const indices = elements.map((e, i) => (byId.has(e.id) ? i : -1)).filter((i) => i >= 0);
            for (const i of step > 0 ? indices.reverse() : indices) {
              const a = elements[i];
              const b = elements[i + step];
              if (!a || !b || byId.has(b.id)) continue;
              elements[i] = b;
              elements[i + step] = a;
            }
          }
        }
        lists.set(layer.id, elements);
      }
    }
    if (target !== undefined && moved.length > 0) {
      const layer = state.floors.flatMap((f) => f.layers).find((l) => l.id === target);
      lists.set(target, [...(lists.get(target) ?? layer?.elements ?? []), ...moved]);
    }
    const layers = new Map(state.floors.flatMap((f) => f.layers).map((l) => [l.id, l]));
    // Removals first (moving out), then the layers that receive or reorder.
    const patches = [...lists]
      .map(([id, list]) => layerPatch(layers.get(id)?.elements ?? [], id, list))
      .sort((a, b) => b.remove.length - a.remove.length);
    const outcome = patchLayers(state, patches);
    if (outcome.ok && JSON.stringify(outcome.state) === JSON.stringify(state))
      return fail('no_change', 'Nothing changed: the assets already look like this.');
    return outcome;
  },
});

export const setShadowStyle = defineCommand({
  type: 'map.setShadowStyle',
  mcpName: 'set_shadow_style',
  title: 'Change shadows',
  description:
    'Changes the shadows of the whole map (one undo step). objects: enabled, direction (degrees clockwise from the +x axis; 45 = shadow towards the lower right), ' +
    'distance and softness (cells), strength (0–1), color ("rrggbb"). walls: enabled, width (cells), strength, color. Leave out what stays the same. ' +
    'Single assets can override the object shadow with update_assets (shadow).',
  params: z
    .object({
      objects: objectShadowSchema.partial().optional(),
      walls: wallShadowSchema.partial().optional(),
    })
    .strict(),
  example: { objects: { direction: 60, strength: 0.6 }, walls: { width: 0.35 } },
  apply(state, p) {
    // Only the given values replace the current ones (undefined means "leave as is").
    const merge = <T extends object>(current: T, change: object | undefined): T => ({
      ...current,
      ...Object.fromEntries(Object.entries(change ?? {}).filter(([, v]) => v !== undefined)),
    });
    const shadows: ShadowStyle = {
      objects: merge(state.shadows.objects, p.objects),
      walls: merge(state.shadows.walls, p.walls),
    };
    if (JSON.stringify(shadows) === JSON.stringify(state.shadows))
      return fail('no_change', 'Nothing changed: the shadows already look like this.');
    return succeed({ ...state, shadows }, { type: 'map.setShadowStyle', params: state.shadows });
  },
});
