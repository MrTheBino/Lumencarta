import {
  decodeTile,
  defaultTile,
  SPLAT_PER_CELL,
  SPLAT_TILE,
  type MapState,
  type SlotNumber,
  type TerrainElement,
} from '@lumencarta/core';
import type { Texture } from 'pixi.js';
import {
  BufferImageSource,
  Mesh,
  MeshGeometry,
  Shader,
  UniformGroup,
  type TextureSource,
} from 'pixi.js';
import { recolorKey, recolorOf } from './recolor';
import { textureKey, type TextureCache } from './textures';

const vertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition + aUV * 0.0;
}`;

const SLOT_UNIFORMS = Array.from(
  { length: 8 },
  (_, k) => `uniform sampler2D uT${String(k)};\nuniform vec2 uTex${String(k)};`,
).join('\n');
const SLOT_MIX = Array.from(
  { length: 8 },
  (_, k) =>
    `  c += texture(uT${String(k)}, vPos / uTex${String(k)}).rgb * ${k < 4 ? 'a' : 'b'}.${'rgba'.charAt(k % 4)};`,
).join('\n');

/**
 * Splat shader (ADR-0014): the weights are sampled bilinearly between splat pixel centres (linear
 * filtering of a texture that covers the map exactly), as measured for DungeonDraft's
 * smooth_blending; the slot textures repeat at native size from the map origin.
 */
const fragment = `
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uSplatA;
uniform sampler2D uSplatB;
uniform vec2 uMapSize;
${SLOT_UNIFORMS}
void main() {
  vec2 s = vPos / uMapSize;
  vec4 a = texture(uSplatA, s);
  vec4 b = texture(uSplatB, s);
  vec3 c = vec3(0.0);
${SLOT_MIX}
  float total = dot(a, vec4(1.0)) + dot(b, vec4(1.0));
  finalColor = vec4(c / max(total, 0.001), 1.0);
}`;

/** Missing slot textures are drawn in a visible placeholder colour (never silently left out). */
function placeholder(): TextureSource {
  return new BufferImageSource({
    resource: new Uint8Array([217, 74, 140, 255]),
    width: 1,
    height: 1,
    alphaMode: 'no-premultiply-alpha',
  });
}

/** Draws one terrain element; changed tiles are re-uploaded as row ranges only. */
export class TerrainView {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  #shader: Shader;
  #uniforms: UniformGroup;
  #splat: [BufferImageSource, BufferImageSource] | null = null;
  #dims = '';
  #tiles: Readonly<Record<string, string>> = {};
  #slotKeys: string[] = [];
  #slotTokens: number[] = [];
  /** Gives back the recoloured textures of the slots. */
  #slotReleases: (() => void)[] = [];
  readonly #placeholder = placeholder();

  constructor(private readonly textures: TextureCache) {
    this.#uniforms = new UniformGroup({
      uMapSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      ...Object.fromEntries(
        Array.from({ length: 8 }, (_, k) => [
          `uTex${String(k)}`,
          { value: new Float32Array([256, 256]), type: 'vec2<f32>' as const },
        ]),
      ),
    });
    this.#shader = Shader.from({
      gl: { vertex, fragment, name: 'lumencarta-terrain' },
      resources: {
        terrainUniforms: this.#uniforms,
        uSplatA: this.#placeholder,
        uSplatB: this.#placeholder,
        ...Object.fromEntries(
          Array.from({ length: 8 }, (_, k) => [`uT${String(k)}`, this.#placeholder]),
        ),
      },
    });
    this.mesh = new Mesh<MeshGeometry, Shader>({
      geometry: new MeshGeometry({
        positions: new Float32Array(8),
        uvs: new Float32Array(8),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader: this.#shader,
      label: 'terrain',
    });
  }

  update(element: TerrainElement, map: MapState): void {
    const slots = element.slots.length;
    const w = map.widthCells * SPLAT_PER_CELL;
    const h = map.heightCells * SPLAT_PER_CELL;
    const dims = `${String(w)}x${String(h)}x${String(slots)}@${String(map.cellSizePx)}`;
    if (dims !== this.#dims) {
      this.#dims = dims;
      this.#rebuild(element, map, w, h);
    } else if (element.tiles !== this.#tiles) {
      this.#patch(element, w, h);
    }
    this.#tiles = element.tiles;
    this.#loadSlots(element, map.cellSizePx);
  }

  destroy(): void {
    for (const release of this.#slotReleases) release();
    this.mesh.destroy();
    // The shader holds the textures: release it before destroying them.
    this.#shader.destroy();
    this.#splat?.forEach((s) => {
      s.destroy();
    });
    this.#placeholder.destroy();
  }

  #rebuild(element: TerrainElement, map: MapState, w: number, h: number): void {
    const pw = map.widthCells * map.cellSizePx;
    const ph = map.heightCells * map.cellSizePx;
    this.mesh.geometry = new MeshGeometry({
      positions: new Float32Array([0, 0, pw, 0, pw, ph, 0, ph]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.#uniforms.uniforms['uMapSize'] = new Float32Array([pw, ph]);
    this.#uniforms.update();
    const old = this.#splat;
    const make = () =>
      new BufferImageSource({
        resource: new Uint8Array(w * h * 4),
        width: w,
        height: h,
        alphaMode: 'no-premultiply-alpha',
        scaleMode: 'linear',
        addressMode: 'clamp-to-edge',
      });
    this.#splat = [make(), make()];
    const keys = new Set<string>();
    for (let ty = 0; ty * SPLAT_TILE < h; ty++)
      for (let tx = 0; tx * SPLAT_TILE < w; tx++) keys.add(`${String(tx)},${String(ty)}`);
    this.#write(element, w, h, keys);
    this.#shader.resources['uSplatA'] = this.#splat[0];
    this.#shader.resources['uSplatB'] = this.#splat[1];
    old?.forEach((s) => {
      s.destroy(); // after the shader no longer refers to them
    });
  }

  #patch(element: TerrainElement, w: number, h: number): void {
    const changed = new Set<string>();
    for (const [key, text] of Object.entries(element.tiles))
      if (this.#tiles[key] !== text) changed.add(key);
    for (const key of Object.keys(this.#tiles)) if (!(key in element.tiles)) changed.add(key);
    if (changed.size === 0) return;
    const [minRow, maxRow] = this.#write(element, w, h, changed);
    if (!this.#splat || maxRow < minRow) return;
    for (const s of this.#splat) s.update(minRow * w, (maxRow + 1) * w);
  }

  /** Writes tiles into the splat buffers; returns the row range written. */
  #write(element: TerrainElement, w: number, h: number, keys: Set<string>): [number, number] {
    const slots = element.slots.length;
    let minRow = Infinity;
    let maxRow = -1;
    const [a, b] = this.#splat ?? [];
    if (!a || !b) return [0, -1];
    const da = a.resource as Uint8Array;
    const db = b.resource as Uint8Array;
    for (const key of keys) {
      const [tx, ty] = key.split(',').map(Number);
      if (tx === undefined || ty === undefined || tx * SPLAT_TILE >= w || ty * SPLAT_TILE >= h)
        continue;
      const text = element.tiles[key];
      const bytes =
        (text === undefined ? undefined : decodeTile(text, slots)) ?? defaultTile(slots);
      for (let y = 0; y < SPLAT_TILE; y++) {
        const gy = ty * SPLAT_TILE + y;
        if (gy >= h) break;
        for (let x = 0; x < SPLAT_TILE; x++) {
          const gx = tx * SPLAT_TILE + x;
          if (gx >= w) break;
          const src = (y * SPLAT_TILE + x) * slots;
          const dst = (gy * w + gx) * 4;
          for (let k = 0; k < 4; k++) {
            da[dst + k] = bytes[src + k] ?? 0;
            db[dst + k] = slots > 4 ? (bytes[src + 4 + k] ?? 0) : 0;
          }
        }
        minRow = Math.min(minRow, gy);
        maxRow = Math.max(maxRow, gy);
      }
    }
    if (keys.size > 0 && minRow === Infinity) return [0, -1];
    return [minRow, maxRow];
  }

  #loadSlots(element: TerrainElement, cellSizePx: number): void {
    element.slots.forEach((ref, k) => {
      const color = recolorOf(element.colors?.[String(k + 1) as SlotNumber], 'multiply');
      const key = `${textureKey(ref)}@${String(cellSizePx)}|${color ? recolorKey(color) : ''}`;
      if (this.#slotKeys[k] === key) return;
      this.#slotKeys[k] = key;
      const token = (this.#slotTokens[k] ?? 0) + 1;
      this.#slotTokens[k] = token;
      const use = this.textures.terrain(ref, color);
      const releaseOld = this.#slotReleases[k];
      this.#slotReleases[k] = use.release;
      void use.texture.then((texture: Texture | null) => {
        if (this.mesh.destroyed || this.#slotTokens[k] !== token) return;
        const s = cellSizePx / 256;
        this.#shader.resources[`uT${String(k)}`] = texture?.source ?? this.#placeholder;
        this.#uniforms.uniforms[`uTex${String(k)}`] = new Float32Array(
          texture ? [texture.width * s, texture.height * s] : [cellSizePx, cellSizePx],
        );
        this.#uniforms.update();
      });
      releaseOld?.();
    });
  }
}
