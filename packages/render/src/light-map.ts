import {
  assetPixelScale,
  isAssetElement,
  isLightElement,
  isPortalElement,
  isRoomElement,
  isWallElement,
  lightBlockers,
  type AssetElement,
  type Element,
  type Floor,
  type LightElement,
  type Lighting,
  type MapState,
} from '@lumencarta/core';
import {
  maskOutline,
  visibilityPolygon,
  type Point,
  type Ring,
  type Segment,
} from '@lumencarta/geometry';
import {
  BufferImageSource,
  Container,
  Filter,
  GlProgram,
  Matrix,
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  Sprite,
  UniformGroup,
  type FilterSystem,
  type Renderer,
  type RenderSurface,
  type Texture,
  type TextureSource,
} from 'pixi.js';
import { textureKey, type AlphaMask, type TextureCache } from './textures';

/** The built-in texture a light falls back to when its own texture cannot be loaded. */
const FALLBACK = { builtin: 'light-soft' } as const;

const lightVertex = `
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
 * One light's contribution (dungeondraft-lights.md): intensity × colour × the texture's red × alpha;
 * nothing outside the texture square. Added onto the light map.
 */
const lightFragment = `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uLight;
uniform vec3 uColor;
void main() {
  if (vUV.x < 0.0 || vUV.y < 0.0 || vUV.x > 1.0 || vUV.y > 1.0) {
    finalColor = vec4(0.0);
    return;
  }
  vec4 t = texture(uLight, vUV);
  finalColor = vec4(uColor * t.r * t.a, 0.0);
}`;

const filterVertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vLightUv;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform mat3 uLightMatrix;
void main() {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vLightUv = (uLightMatrix * vec3(vTextureCoord, 1.0)).xy;
}`;

/** The finished image × the light map, clamped (premultiplied colours stay ≤ alpha). */
const filterFragment = `
in vec2 vTextureCoord;
in vec2 vLightUv;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uLightMap;
void main() {
  vec4 c = texture(uTexture, vTextureCoord);
  vec3 l = texture(uLightMap, clamp(vLightUv, 0.0, 1.0)).rgb;
  finalColor = vec4(min(c.rgb * l, vec3(c.a)), c.a);
}`;

/** Multiplies what it filters with the light map shown by `sprite` (placed in map pixels). */
class LightFilter extends Filter {
  readonly #uniforms: UniformGroup;
  constructor(private readonly sprite: Sprite) {
    const uniforms = new UniformGroup({
      uLightMatrix: { value: new Matrix(), type: 'mat3x3<f32>' },
    });
    super({
      glProgram: GlProgram.from({
        vertex: filterVertex,
        fragment: filterFragment,
        name: 'lumencarta-light',
      }),
      resources: { lightUniforms: uniforms, uLightMap: sprite.texture.source },
    });
    this.#uniforms = uniforms;
  }

  setSource(source: TextureSource): void {
    this.resources['uLightMap'] = source;
  }

  override apply(
    filterManager: FilterSystem,
    input: Texture,
    output: RenderSurface,
    clearMode: boolean,
  ): void {
    filterManager.calculateSpriteMatrix(
      this.#uniforms.uniforms['uLightMatrix'] as Matrix,
      this.sprite,
    );
    filterManager.applyFilter(this, input, output, clearMode);
  }
}

interface BuiltLight {
  readonly element: LightElement;
  readonly blockers: readonly Segment[];
  readonly mesh: Mesh<MeshGeometry, Shader>;
}

const rgb = (hex: string, scale = 1): [number, number, number] => {
  const n = parseInt(hex, 16);
  return [
    (((n >> 16) & 255) / 255) * scale,
    (((n >> 8) & 255) / 255) * scale,
    ((n & 255) / 255) * scale,
  ];
};

/** Outline rings of a mask in image pixels, centred on the image (simplified by 1 mask pixel). */
function outlineOf(mask: AlphaMask): Ring[] {
  const sx = mask.imageWidth / mask.width;
  const sy = mask.imageHeight / mask.height;
  return maskOutline(mask.alpha, mask.width, mask.height, 128, 1).map((ring) =>
    ring.map((p) => ({ x: p.x * sx - mask.imageWidth / 2, y: p.y * sy - mask.imageHeight / 2 })),
  );
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** A rectangle in map pixels. */
export interface MapRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The baked light map of one floor (ADR-0016): ambient + Σ intensity × colour × light texture,
 * each light cut by its visibility polygon when it casts shadows; rendered into a half-float
 * texture (values above 1 brighten) and multiplied onto the finished image by `filter`.
 */
export class LightMap {
  /** Hidden sprite that places the light map in map pixels; add it beside the filtered content. */
  readonly sprite: Sprite;
  readonly filter: LightFilter;
  readonly #lights = new Container({ label: 'lights' });
  readonly #built = new Map<string, BuiltLight>();
  #target: RenderTexture;
  #floor: Floor | undefined;
  #lighting: Lighting | undefined;
  #cellSizePx = 0;
  #blockers: readonly Segment[] = [];
  /** The walls, rooms and portals the blockers were made from (same objects = same blockers). */
  #blockerSources: readonly Element[] = [];
  #lightKey: readonly LightElement[] = [];
  /** Outlines of light-blocking objects, by image (pack and path); null = not available. */
  readonly #outlines = new Map<string, readonly Ring[] | null>();
  #last: { map: MapState; floorId: string | null } | undefined;
  /** An outline finished loading since the blockers were made. */
  #outlinesLoaded = false;
  /** Called when a light texture or an object outline finished loading (draw the light map again). */
  onChange: (() => void) | undefined;

  constructor(private readonly textures: TextureCache) {
    this.#target = RenderTexture.create({ width: 1, height: 1, format: 'rgba16float' });
    this.sprite = new Sprite({ texture: this.#target, label: 'light-map' });
    this.sprite.renderable = false;
    this.filter = new LightFilter(this.sprite);
  }

  /** Whether the light map changes the image: baked, and lights or a non-white ambient. */
  get active(): boolean {
    return (
      this.#lighting !== undefined &&
      this.#lighting.baked &&
      (this.#built.size > 0 || this.#lighting.ambient !== 'ffffff')
    );
  }

  /** Rebuilds the lights of the floor that changed. Returns true when the light map must be drawn again. */
  update(map: MapState, floorId: string | null): boolean {
    this.#last = { map, floorId };
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    if (
      floor === this.#floor &&
      map.lighting === this.#lighting &&
      map.cellSizePx === this.#cellSizePx
    )
      return false;
    let changed = map.lighting !== this.#lighting || map.cellSizePx !== this.#cellSizePx;
    this.#lighting = map.lighting;
    this.#cellSizePx = map.cellSizePx;
    this.#floor = floor;
    // Painting terrain or moving objects changes the floor but not what blocks light.
    const sources = (floor?.layers ?? [])
      .filter((l) => l.visible)
      .flatMap((l) =>
        l.elements.filter(
          (e) =>
            isRoomElement(e) ||
            isWallElement(e) ||
            isPortalElement(e) ||
            (isAssetElement(e) && e.blocksLight === true),
        ),
      );
    if (!sameList(sources, this.#blockerSources) || this.#outlinesLoaded) {
      this.#outlinesLoaded = false;
      this.#blockerSources = sources;
      this.#blockers = [
        ...(floor ? lightBlockers(floor) : []),
        ...sources.filter(isAssetElement).flatMap((a) => this.#assetBlockers(a, map.cellSizePx)),
      ];
      changed = true;
    }
    const seen = new Set<string>();
    const order: Mesh<MeshGeometry, Shader>[] = [];
    for (const layer of floor?.layers ?? []) {
      if (!layer.visible) continue;
      for (const e of layer.elements) {
        if (!isLightElement(e) || !e.bake) continue;
        seen.add(e.id);
        let built = this.#built.get(e.id);
        if (built?.element !== e || built.blockers !== this.#blockers) {
          built?.mesh.destroy();
          built = { element: e, blockers: this.#blockers, mesh: this.#mesh(e, map.cellSizePx) };
          this.#built.set(e.id, built);
        }
        order.push(built.mesh);
      }
    }
    for (const [id, built] of this.#built)
      if (!seen.has(id)) {
        built.mesh.destroy();
        this.#built.delete(id);
      }
    const lights = [...this.#built.values()].map((b) => b.element);
    if (!sameList(lights, this.#lightKey) || order.length !== this.#lights.children.length)
      changed = true;
    this.#lightKey = lights;
    this.#lights.removeChildren();
    if (order.length > 0) this.#lights.addChild(...order);
    return changed;
  }

  /**
   * Draws the light map of `region` (map pixels) at `scale` output pixels per map pixel and places
   * the sprite over that region.
   */
  render(renderer: Renderer, region: MapRegion, scale: number): void {
    const width = Math.max(1, Math.round(region.width * scale));
    const height = Math.max(1, Math.round(region.height * scale));
    if (this.#target.width !== width || this.#target.height !== height) {
      const old = this.#target;
      this.#target = RenderTexture.create({ width, height, format: 'rgba16float' });
      this.sprite.texture = this.#target;
      this.filter.setSource(this.#target.source);
      old.destroy(true);
    }
    this.sprite.position.set(region.x, region.y);
    this.sprite.scale.set(region.width / width, region.height / height);
    this.#lights.position.set(
      -region.x * (width / region.width),
      -region.y * (height / region.height),
    );
    this.#lights.scale.set(width / region.width, height / region.height);
    const [r, g, b] = rgb(this.#lighting?.ambient ?? 'ffffff');
    renderer.render({
      container: this.#lights,
      target: this.#target,
      clear: true,
      clearColor: [r, g, b, 1],
    });
  }

  destroy(): void {
    for (const built of this.#built.values()) built.mesh.destroy();
    this.#built.clear();
    this.#lights.destroy({ children: true });
    this.filter.destroy();
    this.sprite.destroy();
    this.#target.destroy(true);
  }

  #mesh(light: LightElement, cellSizePx: number): Mesh<MeshGeometry, Shader> {
    const radius = light.range * cellSizePx;
    const center = { x: light.x, y: light.y };
    // The texture square reaches √2 × range in its corners.
    const reach = radius * Math.SQRT2;
    const outline: Point[] = light.shadows
      ? visibilityPolygon(center, reach, this.#blockers)
      : [
          { x: center.x - reach, y: center.y - reach },
          { x: center.x + reach, y: center.y - reach },
          { x: center.x + reach, y: center.y + reach },
          { x: center.x - reach, y: center.y + reach },
        ];
    const n = outline.length;
    const positions = new Float32Array((n + 1) * 2);
    const uvs = new Float32Array((n + 1) * 2);
    const theta = (light.rotation * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const put = (i: number, p: Point) => {
      positions[i * 2] = p.x;
      positions[i * 2 + 1] = p.y;
      const dx = p.x - center.x;
      const dy = p.y - center.y;
      // Rotating the texture clockwise by θ: a point at offset d shows the texture at R(−θ)·d.
      uvs[i * 2] = (cos * dx + sin * dy) / (2 * radius) + 0.5;
      uvs[i * 2 + 1] = (-sin * dx + cos * dy) / (2 * radius) + 0.5;
    };
    put(0, center);
    outline.forEach((p, i) => {
      put(i + 1, p);
    });
    const indices = new Uint32Array(n * 3);
    for (let i = 0; i < n; i++) {
      indices[i * 3] = 0;
      indices[i * 3 + 1] = i + 1;
      indices[i * 3 + 2] = ((i + 1) % n) + 1;
    }
    const uniforms = new UniformGroup({
      uColor: { value: new Float32Array(rgb(light.color, light.intensity)), type: 'vec3<f32>' },
    });
    const shader = Shader.from({
      gl: { vertex: lightVertex, fragment: lightFragment, name: 'lumencarta-light-source' },
      resources: { lightSourceUniforms: uniforms, uLight: this.#blank() },
    });
    const mesh = new Mesh<MeshGeometry, Shader>({
      geometry: new MeshGeometry({ positions, uvs, indices }),
      shader,
      label: `light:${light.id}`,
    });
    mesh.blendMode = 'add';
    void this.#texture(light).then((texture) => {
      if (mesh.destroyed || !texture) return;
      shader.resources['uLight'] = texture.source;
      this.onChange?.();
    });
    return mesh;
  }

  /**
   * The outline of a light-blocking object in map pixels, as closed segments: the image's opaque
   * part (alpha ≥ 50 %), placed like the object is drawn (centred, mirrored, rotated, scaled).
   */
  #assetBlockers(asset: AssetElement, cellSizePx: number): Segment[] {
    const ref = { pack: asset.pack, path: asset.path };
    const key = textureKey(ref);
    if (!this.#outlines.has(key)) {
      this.#outlines.set(key, null);
      void this.textures.alphaMask(ref).then((mask) => {
        if (!mask) {
          console.warn(`Object ${asset.id}: no image to take its light-blocking outline from.`);
          return;
        }
        this.#outlines.set(key, outlineOf(mask));
        this.#outlinesLoaded = true;
        if (this.#last) {
          this.#floor = undefined; // update() runs again with the outline
          this.update(this.#last.map, this.#last.floorId);
        }
        this.onChange?.();
      });
    }
    const rings = this.#outlines.get(key);
    if (!rings) return [];
    const f = assetPixelScale(cellSizePx, asset.scale);
    const theta = (asset.rotation * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const place = (p: Point): Point => {
      const x = (asset.mirror ? -p.x : p.x) * f;
      const y = p.y * f;
      return { x: asset.x + cos * x - sin * y, y: asset.y + sin * x + cos * y };
    };
    return rings.flatMap((ring) =>
      ring.map((p, i) => ({ a: place(p), b: place(ring[(i + 1) % ring.length] ?? p) })),
    );
  }

  async #texture(light: LightElement): Promise<Texture | null> {
    const own = await this.textures.get(light.texture, false, true);
    if (own) return own;
    console.warn(
      `Light ${light.id}: texture ${JSON.stringify(light.texture)} is not available; using the built-in soft light.`,
    );
    return this.textures.get(FALLBACK, false, true);
  }

  #blankSource: TextureSource | undefined;
  /** Black until the light texture is loaded (the light adds nothing meanwhile). */
  #blank(): TextureSource {
    this.#blankSource ??= new BufferImageSource({
      resource: new Uint8Array([0, 0, 0, 0]),
      width: 1,
      height: 1,
      alphaMode: 'no-premultiply-alpha',
    });
    return this.#blankSource;
  }
}
