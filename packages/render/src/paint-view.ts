import {
  decodeTile,
  hexRgb,
  PAINT_PER_CELL,
  SPLAT_TILE,
  type MapState,
  type PaintElement,
} from '@lumencarta/core';
import { BufferImageSource, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';

const vertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

/**
 * The paint's colour with its painted strength as alpha (premultiplied). The blend mode of the
 * mesh does the rest (ADR-0021): darken multiplies (image × (1 − a + colour · a)), tint lays the
 * colour over, lighten screens it.
 */
const fragment = `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  float a = texture(uMask, vUV).r * uOpacity;
  finalColor = vec4(uColor * a, a);
}`;

const BLEND = { darken: 'multiply', tint: 'normal', lighten: 'screen' } as const;

/**
 * Draws one mood paint element: its strength raster (8 × 8 per cell) as a one-channel texture over
 * the map, filtered linearly between raster pixel centres like the terrain splat.
 */
export class PaintView {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  readonly #shader: Shader;
  readonly #uniforms: UniformGroup;
  #mask: BufferImageSource | null = null;
  #dims = '';
  #tiles: Readonly<Record<string, string>> = {};

  constructor() {
    this.#uniforms = new UniformGroup({
      uColor: { value: new Float32Array([0, 0, 0]), type: 'vec3<f32>' },
      uOpacity: { value: 1, type: 'f32' },
    });
    this.#shader = Shader.from({
      gl: { vertex, fragment, name: 'lumencarta-paint' },
      resources: { paintUniforms: this.#uniforms, uMask: this.#blank() },
    });
    this.mesh = new Mesh<MeshGeometry, Shader>({
      geometry: new MeshGeometry({
        positions: new Float32Array(8),
        uvs: new Float32Array(8),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader: this.#shader,
      label: 'paint',
    });
  }

  update(element: PaintElement, map: MapState): void {
    const w = map.widthCells * PAINT_PER_CELL;
    const h = map.heightCells * PAINT_PER_CELL;
    const dims = `${String(w)}x${String(h)}@${String(map.cellSizePx)}`;
    if (dims !== this.#dims) {
      this.#dims = dims;
      const pw = map.widthCells * map.cellSizePx;
      const ph = map.heightCells * map.cellSizePx;
      this.mesh.geometry = new MeshGeometry({
        positions: new Float32Array([0, 0, pw, 0, pw, ph, 0, ph]),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      const old = this.#mask;
      this.#mask = new BufferImageSource({
        resource: new Uint8Array(w * h),
        width: w,
        height: h,
        format: 'r8unorm',
        alphaMode: 'no-premultiply-alpha',
        scaleMode: 'linear',
        addressMode: 'clamp-to-edge',
      });
      this.#tiles = {};
      this.#write(element.tiles, w, h, new Set(Object.keys(element.tiles)));
      this.#mask.update();
      this.#shader.resources['uMask'] = this.#mask;
      old?.destroy();
    } else if (element.tiles !== this.#tiles) {
      const changed = new Set<string>();
      for (const [key, text] of Object.entries(element.tiles))
        if (this.#tiles[key] !== text) changed.add(key);
      for (const key of Object.keys(this.#tiles)) if (!(key in element.tiles)) changed.add(key);
      this.#write(element.tiles, w, h, changed);
      this.#mask?.update();
    }
    this.#tiles = element.tiles;
    this.#uniforms.uniforms['uColor'] = new Float32Array(hexRgb(element.color));
    this.#uniforms.uniforms['uOpacity'] = element.opacity;
    this.#uniforms.update();
    this.mesh.blendMode = BLEND[element.mode];
  }

  destroy(): void {
    this.mesh.destroy();
    this.#shader.destroy();
    this.#mask?.destroy();
  }

  /** Writes the paint strength (the second weight) of the given tiles into the mask. */
  #write(tiles: Readonly<Record<string, string>>, w: number, h: number, keys: Set<string>): void {
    const data = this.#mask?.resource as Uint8Array | undefined;
    if (!data) return;
    for (const key of keys) {
      const [tx, ty] = key.split(',').map(Number);
      if (tx === undefined || ty === undefined) continue;
      const text = tiles[key];
      const bytes = text === undefined ? undefined : decodeTile(text, 2);
      for (let y = 0; y < SPLAT_TILE; y++) {
        const gy = ty * SPLAT_TILE + y;
        if (gy >= h) break;
        for (let x = 0; x < SPLAT_TILE; x++) {
          const gx = tx * SPLAT_TILE + x;
          if (gx >= w) break;
          data[gy * w + gx] = bytes ? (bytes[(y * SPLAT_TILE + x) * 2 + 1] ?? 0) : 0;
        }
      }
    }
  }

  #blankSource: BufferImageSource | undefined;
  #blank(): BufferImageSource {
    this.#blankSource ??= new BufferImageSource({
      resource: new Uint8Array([0]),
      width: 1,
      height: 1,
      format: 'r8unorm',
      alphaMode: 'no-premultiply-alpha',
    });
    return this.#blankSource;
  }
}
