import {
  cutHostLine,
  isLightElement,
  isPortalElement,
  isRoomElement,
  isWallElement,
  type Floor,
  type MapState,
  type PortalElement,
} from '@lumencarta/core';
import { ringsOf, type Point } from '@lumencarta/geometry';
import { toBase64 } from './base64';

/** A point in grid cells, as dd2vtt stores it. */
export interface Dd2vttPoint {
  readonly x: number;
  readonly y: number;
}

export interface Dd2vttPortal {
  readonly position: Dd2vttPoint;
  readonly bounds: readonly [Dd2vttPoint, Dd2vttPoint];
  readonly rotation: number;
  readonly closed: boolean;
  readonly freestanding: boolean;
}

/** A light as DungeonDraft writes it (docs/behavior/dungeondraft-lights.md). */
export interface Dd2vttLight {
  /** Centre, cells. */
  readonly position: Dd2vttPoint;
  /** Radius, cells. */
  readonly range: number;
  readonly intensity: number;
  /** `aarrggbb`. */
  readonly color: string;
  readonly shadows: boolean;
}

/** Universal VTT file, format 0.3, as DungeonDraft writes it (docs/behavior/dungeondraft-dd2vtt.md). */
export interface Dd2vttFile {
  readonly format: 0.3;
  readonly resolution: {
    readonly map_origin: Dd2vttPoint;
    readonly map_size: Dd2vttPoint;
    readonly pixels_per_grid: number;
  };
  readonly line_of_sight: readonly (readonly Dd2vttPoint[])[];
  readonly objects_line_of_sight: readonly (readonly Dd2vttPoint[])[];
  readonly portals: readonly Dd2vttPortal[];
  readonly environment: { readonly baked_lighting: boolean; readonly ambient_light: string };
  readonly lights: readonly Dd2vttLight[];
  readonly image: string;
}

export interface Dd2vttOptions {
  /** Floor to export (dd2vtt has no levels). Default: the bottom floor. */
  readonly floorId?: string;
  /** Pixels per grid cell of `image`. Default: the map's cell size. */
  readonly pixelsPerGrid?: number;
  /** The rendered map image (PNG bytes) at `pixelsPerGrid`. Omitted: an empty image string. */
  readonly png?: Uint8Array;
  /** Whether the image has the light baked in (false: exported without light). Default true. */
  readonly light?: boolean;
  /** Ambient light `rrggbb` the image was made with, instead of the map's. */
  readonly ambient?: string;
}

/**
 * Foundry's Universal Battlemap Importer turns a light's intensity into its colour strength
 * (`alpha = 0.05 × intensity`, docs/behavior/foundry-lights.md). Weak vision light writes
 * DungeonDraft's values; full light writes ten times the intensity (Q-060).
 */
const FULL_LIGHT_FACTOR = 10;

/** DungeonDraft writes six decimals; so do we, which also removes float noise. */
function round(v: number): number {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r; // no -0 in the JSON
}

/**
 * Builds the dd2vtt content of one floor. Walls and portals come from the visible layers only, so
 * they match the image. Walls are cut at every door and window; secret doors stay walls (Q-026).
 * Closed walls without cuts repeat their first point, as DungeonDraft writes them.
 */
export function toDd2vtt(map: MapState, options: Dd2vttOptions = {}): Dd2vttFile {
  const floor = findExportFloor(map, options.floorId);
  const cell = map.cellSizePx;
  const toCell = (p: Point): Dd2vttPoint => ({ x: round(p.x / cell), y: round(p.y / cell) });
  const lineOfSight: Dd2vttPoint[][] = [];
  const portals: Dd2vttPortal[] = [];
  const lights: Dd2vttLight[] = [];
  const intensity = map.lighting.foundry === 'full' ? FULL_LIGHT_FACTOR : 1;

  for (const layer of floor.layers) {
    if (!layer.visible) continue;
    const byHost = new Map<string, PortalElement[]>();
    for (const e of layer.elements) {
      if (isPortalElement(e))
        byHost.set(e.host.element, [...(byHost.get(e.host.element) ?? []), e]);
    }
    const lines: { points: readonly Point[]; closed: boolean; portals: PortalElement[] }[] = [];
    for (const e of layer.elements) {
      if (isLightElement(e) && e.export)
        lights.push({
          position: toCell(e),
          range: round(e.range),
          intensity: round(e.intensity * intensity),
          color: `ff${e.color}`,
          shadows: e.shadows,
        });
      const own = byHost.get(e.id) ?? [];
      if (isRoomElement(e)) {
        ringsOf(e.polygons).forEach((points, ring) =>
          lines.push({ points, closed: true, portals: own.filter((p) => p.host.ring === ring) }),
        );
      } else if (isWallElement(e)) {
        lines.push({ points: e.points, closed: e.closed, portals: own });
      }
    }
    for (const line of lines) {
      const { pieces, chords } = cutHostLine(line, line.portals);
      for (const piece of pieces) {
        const pts = piece.points.map(toCell);
        const first = pts[0];
        if (piece.closed && first) pts.push(first);
        lineOfSight.push(pts);
      }
      for (const { portal, a, b } of chords) {
        portals.push({
          position: toCell({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
          bounds: [toCell(a), toCell(b)],
          rotation: round(Math.atan2(b.y - a.y, b.x - a.x)),
          closed: portal.state !== 'open',
          freestanding: false,
        });
      }
    }
  }

  return {
    format: 0.3,
    resolution: {
      map_origin: { x: 0, y: 0 },
      map_size: { x: map.widthCells, y: map.heightCells },
      pixels_per_grid: options.pixelsPerGrid ?? cell,
    },
    line_of_sight: lineOfSight,
    objects_line_of_sight: [],
    portals,
    environment: {
      baked_lighting: map.lighting.baked && options.light !== false,
      ambient_light: `ff${options.ambient ?? map.lighting.ambient}`,
    },
    lights,
    image: options.png ? toBase64(options.png) : '',
  };
}

function findExportFloor(map: MapState, floorId: string | undefined): Floor {
  // A map always has at least one floor (checkInvariants).
  const floor = map.floors.find((f) => f.id === (floorId ?? map.floors[0]?.id));
  if (!floor) {
    throw new Error(
      `Floor "${floorId ?? ''}" does not exist in this map. Use one of: ${map.floors.map((f) => f.id).join(', ')}.`,
    );
  }
  return floor;
}

/** The dd2vtt file text: JSON with keys in DungeonDraft's order. */
export function serializeDd2vtt(file: Dd2vttFile): string {
  return JSON.stringify(file);
}
