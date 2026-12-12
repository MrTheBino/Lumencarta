import type { Look } from './look';
import type { Sun } from './sun';
import type { TracingImage } from './tracing';
/** Stable identifier of a map, floor, layer or element. Never reused within a map. */
export type Id = string;

/** A battle map. Immutable: every change produces a new object (ADR-0008). */
export interface MapState {
  readonly id: Id;
  readonly name: string;
  /** Width in grid cells. */
  readonly widthCells: number;
  /** Height in grid cells. */
  readonly heightCells: number;
  /** Pixels per grid cell at full resolution. */
  readonly cellSizePx: number;
  /** Floors from bottom to top. Always at least one. */
  readonly floors: readonly Floor[];
  /** Object and wall shadows of the whole map (ADR-0015). */
  readonly shadows: ShadowStyle;
  /** Ambient light, baking and Foundry export of lights (ADR-0016). */
  readonly lighting: Lighting;
  /**
   * IDs of the packs this map uses (UI-3); absent: every pack in the pack folder (maps before
   * format 13). The editor offers and draws only these packs.
   */
  readonly packs?: readonly string[] | undefined;
  /**
   * Height of every floor in grid cells (phase 12, Q-081): floor i spans i × height to
   * (i + 1) × height in Foundry. Absent: 4 (maps before format 14).
   */
  readonly storyHeightCells?: number | undefined;
  /** Colour grading, vignette and glow (ADR-0021); absent: none. */
  readonly look?: Look | undefined;
}

/** Light settings of the whole map. */
export interface Lighting {
  /** Ambient light `rrggbb` the light map starts from; white leaves the image unchanged. */
  readonly ambient: string;
  /** Whether the light map is multiplied onto the map image (editor and export). */
  readonly baked: boolean;
  /** How lights go to Foundry: weak vision light (default, avoids double lighting) or full light. */
  readonly foundry: 'vision' | 'full';
  /** Moon or sun light from one direction with long shadows (ADR-0023); absent: none. */
  readonly sun?: Sun | undefined;
}

/** Drop shadow of objects: Lumencarta's own design (dungeondraft-shadows.md). */
export interface ObjectShadowStyle {
  readonly enabled: boolean;
  /** Direction the shadow falls, degrees clockwise from +x (45 = towards the lower right). */
  readonly direction: number;
  /** Offset in cells. */
  readonly distance: number;
  /** Blur radius in cells. */
  readonly softness: number;
  /** Opacity 0–1. */
  readonly strength: number;
  /** `rrggbb`. */
  readonly color: string;
}

/** Soft dark gradient along walls (inside rooms, both sides of free walls). */
export interface WallShadowStyle {
  readonly enabled: boolean;
  /** Width of the gradient in cells. */
  readonly width: number;
  readonly strength: number;
  readonly color: string;
}

export interface ShadowStyle {
  readonly objects: ObjectShadowStyle;
  readonly walls: WallShadowStyle;
}

/** One storey of a building. The floor UI follows in phase 11; the model has floors from the start. */
export interface Floor {
  readonly id: Id;
  readonly name: string;
  /** Layers from bottom to top. Always at least one. */
  readonly layers: readonly Layer[];
  /** A picture to draw this floor after (ADR-0028); absent: none. */
  readonly tracing?: TracingImage | undefined;
}

export interface Layer {
  readonly id: Id;
  readonly name: string;
  readonly visible: boolean;
  /**
   * Locked against changes by hand in the editor (tools and selection skip it); commands from MCP
   * and plugins still change it (Q-070, UI-2). Present only when locked, so undo is exact.
   */
  readonly locked?: true | undefined;
  /** Elements in draw order. */
  readonly elements: readonly Element[];
}

/**
 * Something placed on a layer. Concrete kinds (assets, rooms, …) register in the extension
 * registry and arrive with the phases that need them (Q-012). Extra fields are kind-specific.
 */
export interface Element {
  readonly id: Id;
  readonly kind: string;
  readonly [field: string]: unknown;
}

/** Limits for map properties. Checked by commands, the file loader and `checkInvariants`. */
export const LIMITS = {
  nameMaxLength: 200,
  minCells: 1,
  maxCells: 500,
  minCellSizePx: 16,
  maxCellSizePx: 1024,
} as const;
