import {
  assetPixelScale,
  DEFAULT_STORY_HEIGHT_CELLS,
  isAssetElement,
  isLightElement,
  isPortalElement,
  isRoofElement,
  isRoomElement,
  isWallElement,
  lightBlockers,
  objectHeight,
  shadowLengthCells,
  type AssetElement,
  type Element,
  type Floor,
  type LightElement,
  type Lighting,
  type MapState,
  type RoofElement,
  type Sun,
} from '@lumencarta/core';
import {
  casterShadow,
  growRing,
  roofGeometry,
  maskOutline,
  ringSegments,
  visibilityPolygon,
  type Area,
  type ShadowCaster,
  type SlopedSegment,
  type Point,
  type Ring,
  type Segment,
} from '@lumencarta/geometry';
import {
  BufferImageSource,
  Container,
  Graphics,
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
import { CleanBlurFilter } from './clean-blur';
import { ShadowStore } from './shadow-store';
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

/**
 * The finished image × the light map, plus the glow of the lights (ADR-0021), clamped
 * (premultiplied colours stay ≤ alpha, so transparent openings stay transparent).
 */
const filterFragment = `
in vec2 vTextureCoord;
in vec2 vLightUv;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uLightMap;
uniform sampler2D uGlowMap;
void main() {
  vec4 c = texture(uTexture, vTextureCoord);
  vec2 uv = clamp(vLightUv, 0.0, 1.0);
  vec3 l = texture(uLightMap, uv).rgb;
  vec3 g = texture(uGlowMap, uv).rgb;
  finalColor = vec4(min(c.rgb * l + g * c.a, vec3(c.a)), c.a);
}`;

/**
 * One light's glow (ADR-0021): its colour × strength, falling off as exp(−2 (d / R)²) with the
 * distance d from the light (aUV holds the offset in units of R). Added onto the glow map.
 */
const glowFragment = `
in vec2 vUV;
out vec4 finalColor;
uniform vec3 uColor;
void main() {
  float d2 = dot(vUV, vUV);
  finalColor = vec4(uColor * exp(-2.0 * d2), 0.0);
}`;

/**
 * Moon or sun light (ADR-0023): its colour × intensity × the shadow mask (white lit, black in
 * shadow, blurred), added onto the light map.
 */
const sunFragment = `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec3 uColor;
void main() {
  finalColor = vec4(uColor * texture(uMask, vUV).r, 0.0);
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
      resources: {
        lightUniforms: uniforms,
        uLightMap: sprite.texture.source,
        uGlowMap: sprite.texture.source,
      },
    });
    this.#uniforms = uniforms;
  }

  setSource(source: TextureSource, glow: TextureSource): void {
    this.resources['uLightMap'] = source;
    this.resources['uGlowMap'] = glow;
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
  /** The map's glow it was built with, and its halo (none when it does not glow). */
  readonly glowKey: string;
  readonly glow: Mesh<MeshGeometry, Shader> | null;
}

const rgb = (hex: string, scale = 1): [number, number, number] => {
  const n = parseInt(hex, 16);
  return [
    (((n >> 16) & 255) / 255) * scale,
    (((n >> 8) & 255) / 255) * scale,
    ((n & 255) / 255) * scale,
  ];
};

/**
 * A roof's long shadow (ADR-0024): its eaves stand at the story height, its faces rise from there;
 * the ground under it is in shadow too (a roofed house is dark inside, Q-112).
 */
function roofCaster(
  roof: RoofElement,
  cell: number,
  storyPx: number,
  sun: Sun,
): ShadowCaster | null {
  const outline = growRing(roof.outline, roof.overhang * cell);
  let faces;
  try {
    faces = roofGeometry(outline, roof.form).faces;
  } catch {
    return null; // drawn as a warning by the roof view
  }
  const rise = Math.tan((roof.pitch * Math.PI) / 180);
  const per = 1 / Math.tan((sun.elevation * Math.PI) / 180);
  const rad = (sun.direction * Math.PI) / 180;
  const u = { x: Math.cos(rad), y: Math.sin(rad) };
  const len = (h: number) => (storyPx + h * rise) * per;
  const segments: SlopedSegment[] = [];
  const covered: Ring[] = [outline];
  for (const face of faces) {
    const n = face.ring.length;
    face.ring.forEach((a, i) => {
      const b = face.ring[(i + 1) % n] ?? a;
      segments.push({
        a,
        b,
        la: len(face.heights[i] ?? 0),
        lb: len(face.heights[(i + 1) % n] ?? 0),
      });
    });
    covered.push(
      face.ring.map((p, i) => ({
        x: p.x + u.x * len(face.heights[i] ?? 0),
        y: p.y + u.y * len(face.heights[i] ?? 0),
      })),
    );
  }
  return { segments, covered, length: 0 };
}

/**
 * Draws areas black into a graphics object (holes cut out), replacing what it held. Overlapping
 * areas give the same mask as their union, without computing it.
 */
function drawAreas(g: Graphics, areas: readonly Area[]): void {
  g.clear();
  for (const area of areas)
    for (const polygon of area) {
      g.poly(polygon.outer.flatMap((p) => [p.x, p.y])).fill({ color: 0x000000 });
      for (const hole of polygon.holes) g.poly(hole.flatMap((p) => [p.x, p.y])).cut();
    }
}

/** A caster's shadow area and what it was made from (same values = same area). */
interface CachedShadow {
  readonly key: readonly unknown[];
  readonly area: Area;
}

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

/** One store per texture cache: loading packs makes a new cache, and everything in it anew. */
const stores = new WeakMap<TextureCache, ShadowStore>();

function storeOf(textures: TextureCache): ShadowStore {
  const store = stores.get(textures) ?? new ShadowStore();
  stores.set(textures, store);
  return store;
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
  readonly #glows = new Container({ label: 'glows' });
  #glowTarget: RenderTexture;
  #glowKey = '';
  readonly #built = new Map<string, BuiltLight>();
  #target: RenderTexture;
  #floor: Floor | undefined;
  #lighting: Lighting | undefined;
  #cellSizePx = 0;
  #blockers: readonly Segment[] = [];
  /** The walls, rooms and portals the blockers were made from (same objects = same blockers). */
  #blockerSources: readonly Element[] = [];
  #lightKey: readonly LightElement[] = [];
  /** Outlines of images and shadows of objects, shared with the other light maps. */
  readonly #store: ShadowStore;
  /** The images whose outlines this light map waits for. */
  readonly #loading = new Set<string>();
  #last: { map: MapState; floorId: string | null } | undefined;
  /** Moon or sun light (ADR-0023): the shadow mask, its target, and the mesh that adds it. */
  readonly #sunMask = new Container({ label: 'sun-mask' });
  readonly #sunShadow = new Graphics({ label: 'sun-shadows' });
  readonly #sunBlur = new CleanBlurFilter({ strength: 0, quality: 4 });
  #sunTarget: RenderTexture;
  #sunMesh: Mesh<MeshGeometry, Shader> | undefined;
  readonly #sunUniforms = new UniformGroup({
    uColor: { value: new Float32Array(3), type: 'vec3<f32>' },
  });
  #sunShader: Shader | undefined;
  #sun: Sun | undefined;
  /** The shadow areas in the mask, one per caster (the same areas = the same mask). */
  #sunAreas: readonly Area[] = [];
  /**
   * The shadow of each roof element and of the walls (`#wallCaster`), kept
   * while the caster and the sun stay the same: a change computes the shadows that changed only.
   */
  readonly #shadows = new WeakMap<object, CachedShadow>();
  readonly #wallCaster = {};
  /** The placed outlines given to the outline view, per object. */
  readonly #blockerRings = new WeakMap<
    AssetElement,
    { rings: readonly Ring[] | null; cell: number; placed: readonly Ring[] }
  >();
  /** An outline finished loading since the blockers were made. */
  #outlinesLoaded = false;
  /** Destroyed (the view was rebuilt): callbacks of loads still in flight do nothing. */
  #destroyed = false;
  /** Outlines finished loading: the light map is updated once the textures in flight are done. */
  #outlineRefresh: Promise<void> | undefined;
  /**
   * Work done for the moon or sun light (tests and diagnosis): caster shadows computed, and how
   * often the shadow mask was drawn anew.
   */
  readonly sunStats = { shadows: 0, masks: 0 };
  /** Called when a light texture or an object outline finished loading (draw the light map again). */
  onChange: (() => void) | undefined;

  constructor(private readonly textures: TextureCache) {
    this.#store = storeOf(textures);
    this.#target = RenderTexture.create({ width: 1, height: 1, format: 'rgba16float' });
    this.#glowTarget = RenderTexture.create({ width: 1, height: 1, format: 'rgba16float' });
    this.#sunTarget = RenderTexture.create({ width: 1, height: 1 });
    this.#sunMask.addChild(this.#sunShadow);
    this.#sunMask.filters = [this.#sunBlur];
    this.sprite = new Sprite({ texture: this.#target, label: 'light-map' });
    this.sprite.renderable = false;
    this.filter = new LightFilter(this.sprite);
    this.filter.setSource(this.#target.source, this.#glowTarget.source);
  }

  /** Whether the light map changes the image: baked, and lights or a non-white ambient. */
  get active(): boolean {
    return (
      this.#lighting !== undefined &&
      this.#lighting.baked &&
      (this.#built.size > 0 || this.#lighting.ambient !== 'ffffff' || this.#sun !== undefined)
    );
  }

  /** Rebuilds the lights of the floor that changed. Returns true when the light map must be drawn again. */
  update(map: MapState, floorId: string | null): boolean {
    this.#last = { map, floorId };
    const floor = map.floors.find((f) => f.id === floorId) ?? map.floors[0];
    const glow = map.look?.glow;
    const glowKey = glow && glow.strength > 0 && glow.size > 0 ? JSON.stringify(glow) : '';
    if (
      floor === this.#floor &&
      map.lighting === this.#lighting &&
      map.cellSizePx === this.#cellSizePx &&
      glowKey === this.#glowKey
    )
      return false;
    let changed =
      map.lighting !== this.#lighting ||
      map.cellSizePx !== this.#cellSizePx ||
      glowKey !== this.#glowKey;
    this.#glowKey = glowKey;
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
    if (this.#updateSun(map, floor)) changed = true;
    const seen = new Set<string>();
    const order: Mesh<MeshGeometry, Shader>[] = [];
    const glows: Mesh<MeshGeometry, Shader>[] = [];
    for (const layer of floor?.layers ?? []) {
      if (!layer.visible) continue;
      for (const e of layer.elements) {
        if (!isLightElement(e) || !e.bake) continue;
        seen.add(e.id);
        let built = this.#built.get(e.id);
        if (
          built?.element !== e ||
          built.blockers !== this.#blockers ||
          built.glowKey !== glowKey
        ) {
          built?.mesh.destroy();
          built?.glow?.destroy();
          built = {
            element: e,
            blockers: this.#blockers,
            mesh: this.#mesh(e, map.cellSizePx),
            glowKey,
            glow: glow && glowKey !== '' ? this.#glowMesh(e, map.cellSizePx, glow) : null,
          };
          this.#built.set(e.id, built);
        }
        order.push(built.mesh);
        if (built.glow) glows.push(built.glow);
      }
    }
    for (const [id, built] of this.#built)
      if (!seen.has(id)) {
        built.mesh.destroy();
        built.glow?.destroy();
        this.#built.delete(id);
      }
    const lights = [...this.#built.values()].map((b) => b.element);
    if (!sameList(lights, this.#lightKey) || order.length !== this.#lights.children.length)
      changed = true;
    this.#lightKey = lights;
    this.#lights.removeChildren();
    if (this.#sun && this.#sunMesh) order.push(this.#sunMesh);
    if (order.length > 0) this.#lights.addChild(...order);
    this.#glows.removeChildren();
    if (glows.length > 0) this.#glows.addChild(...glows);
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
      const oldGlow = this.#glowTarget;
      this.#target = RenderTexture.create({ width, height, format: 'rgba16float' });
      this.#glowTarget = RenderTexture.create({ width, height, format: 'rgba16float' });
      this.sprite.texture = this.#target;
      this.filter.setSource(this.#target.source, this.#glowTarget.source);
      old.destroy(true);
      oldGlow.destroy(true);
    }
    this.sprite.position.set(region.x, region.y);
    this.sprite.scale.set(region.width / width, region.height / height);
    this.#lights.position.set(
      -region.x * (width / region.width),
      -region.y * (height / region.height),
    );
    this.#lights.scale.set(width / region.width, height / region.height);
    if (this.#sun && this.#sunMesh) {
      if (this.#sunTarget.width !== width || this.#sunTarget.height !== height) {
        const old = this.#sunTarget;
        this.#sunTarget = RenderTexture.create({ width, height });
        if (this.#sunShader) this.#sunShader.resources['uMask'] = this.#sunTarget.source;
        old.destroy(true);
      }
      this.#sunMask.position.copyFrom(this.#lights.position);
      this.#sunMask.scale.copyFrom(this.#lights.scale);
      this.#sunBlur.strength = this.#sun.softness * this.#cellSizePx * (width / region.width);
      this.#sunBlur.enabled = this.#sunBlur.strength > 0;
      renderer.render({
        container: this.#sunMask,
        target: this.#sunTarget,
        clear: true,
        clearColor: [1, 1, 1, 1],
      });
      // The quad over the region (map pixels) shows the mask 1:1.
      const { x, y, width: w, height: h } = region;
      this.#sunMesh.geometry.positions = new Float32Array([x, y, x + w, y, x + w, y + h, x, y + h]);
    }
    const [r, g, b] = rgb(this.#lighting?.ambient ?? 'ffffff');
    renderer.render({
      container: this.#lights,
      target: this.#target,
      clear: true,
      clearColor: [r, g, b, 1],
    });
    this.#glows.position.copyFrom(this.#lights.position);
    this.#glows.scale.copyFrom(this.#lights.scale);
    renderer.render({
      container: this.#glows,
      target: this.#glowTarget,
      clear: true,
      clearColor: [0, 0, 0, 1],
    });
  }

  destroy(): void {
    // Textures and outlines may still be loading: their callbacks do nothing from now on.
    this.#destroyed = true;
    this.onChange = undefined;
    for (const built of this.#built.values()) {
      built.mesh.destroy();
      built.glow?.destroy();
    }
    this.#built.clear();
    this.#lights.removeChildren(); // the sun mesh is destroyed with its own geometry below
    this.#sunMesh?.destroy();
    // The sun's shader binds the mask target: destroy it before the target.
    this.#sunShader?.destroy();
    this.#lights.destroy({ children: true });
    this.#glows.destroy({ children: true });
    this.#sunMask.destroy({ children: true });
    // The filter binds both targets: destroy it first.
    this.filter.destroy();
    this.sprite.destroy();
    this.#target.destroy(true);
    this.#glowTarget.destroy(true);
    this.#sunTarget.destroy(true);
  }

  /**
   * The moon or sun light of the floor (ADR-0023): the shadow area of its walls and of its objects
   * with a height, drawn black into the mask. Returns true when the light map must be drawn again.
   */
  #updateSun(map: MapState, floor: Floor | undefined): boolean {
    const raw = map.lighting.sun;
    const sun = raw?.enabled && raw.intensity > 0 ? raw : undefined;
    if (!sun) {
      const was = this.#sun !== undefined;
      this.#sun = undefined;
      this.#sunAreas = [];
      return was;
    }
    const cell = map.cellSizePx;
    const story = map.storyHeightCells ?? DEFAULT_STORY_HEIGHT_CELLS;
    const layers = (floor?.layers ?? []).filter((l) => l.visible);
    const walls = layers.flatMap((l) =>
      l.elements.filter((e) => isRoomElement(e) || isWallElement(e) || isPortalElement(e)),
    );
    const wallLength = shadowLengthCells(story, sun) * cell;
    const areas: Area[] = [
      this.#shadow(this.#wallCaster, sun.direction, [wallLength, ...walls], () => ({
        segments: floor ? lightBlockers(floor) : [],
        length: wallLength,
      })),
    ];
    this.#store.begin();
    for (const layer of layers)
      for (const e of layer.elements) {
        if (isAssetElement(e)) {
          const height = objectHeight(e);
          if (!(height > 0)) continue;
          const length = shadowLengthCells(height, sun) * cell;
          const rings = this.#outlineRings(e);
          if (!rings) {
            this.#store.incomplete();
            continue;
          }
          const direction = sun.direction;
          // Everything the shadow depends on. The image stands for its outline.
          const key = [
            textureKey({ pack: e.pack, path: e.path }),
            ...[e.x, e.y, e.scale, e.rotation, e.mirror ? 1 : 0, length, cell, direction],
          ].join('\0');
          areas.push(
            this.#store.shadow(key, () => {
              this.sunStats.shadows++;
              const own = this.#placedOutline(e, cell);
              return casterShadow({ segments: ringSegments(own), own, length }, direction);
            }),
          );
        } else if (isRoofElement(e)) {
          areas.push(
            this.#shadow(e, sun.direction, [sun.elevation, cell, story], () =>
              roofCaster(e, cell, story * cell, sun),
            ),
          );
        }
      }
    this.#store.end();
    if (sun === this.#sun && sameList(areas, this.#sunAreas)) return false;
    const colorChanged = sun.color !== this.#sun?.color || sun.intensity !== this.#sun.intensity;
    this.#sun = sun;
    if (!sameList(areas, this.#sunAreas)) {
      drawAreas(this.#sunShadow, areas);
      this.sunStats.masks++;
    }
    this.#sunAreas = areas;
    this.#sunMesh ??= this.#makeSunMesh();
    if (colorChanged) {
      this.#sunUniforms.uniforms.uColor = new Float32Array(rgb(sun.color, sun.intensity));
      this.#sunUniforms.update();
    }
    return true;
  }

  /**
   * The long shadow of one caster in light from `direction`, from the cache while `key` (which
   * holds everything else the shadow depends on) stays the same.
   */
  #shadow(
    owner: object,
    direction: number,
    key: readonly unknown[],
    caster: () => ShadowCaster | null,
  ): Area {
    const cached = this.#shadows.get(owner);
    if (cached && sameList(cached.key, [direction, ...key])) return cached.area;
    const made = caster();
    const area = made ? casterShadow(made, direction) : [];
    if (made) this.sunStats.shadows++;
    this.#shadows.set(owner, { key: [direction, ...key], area });
    return area;
  }

  #makeSunMesh(): Mesh<MeshGeometry, Shader> {
    this.#sunShader = Shader.from({
      gl: { vertex: lightVertex, fragment: sunFragment, name: 'lumencarta-sun' },
      resources: { sunUniforms: this.#sunUniforms, uMask: this.#sunTarget.source },
    });
    return new Mesh<MeshGeometry, Shader>({
      geometry: new MeshGeometry({
        positions: new Float32Array(8),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader: this.#sunShader,
      blendMode: 'add',
      label: 'sun',
    });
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
   * The glow of a light (ADR-0021): a halo of radius R = size cells in its colour, strength ×
   * intensity × its own glow, clipped like the light by its visibility polygon (it does not shine
   * through walls); it reaches 2 R, where it has faded to e^-8.
   */
  #glowMesh(
    light: LightElement,
    cellSizePx: number,
    glow: { readonly strength: number; readonly size: number },
  ): Mesh<MeshGeometry, Shader> | null {
    const k = glow.strength * light.intensity * (light.glow ?? 1);
    if (k <= 0) return null;
    const r = glow.size * cellSizePx;
    const center = { x: light.x, y: light.y };
    const reach = 2 * r;
    const outline: Point[] = light.shadows
      ? visibilityPolygon(center, reach * Math.SQRT2, this.#blockers)
      : [
          { x: center.x - reach, y: center.y - reach },
          { x: center.x + reach, y: center.y - reach },
          { x: center.x + reach, y: center.y + reach },
          { x: center.x - reach, y: center.y + reach },
        ];
    const n = outline.length;
    const positions = new Float32Array((n + 1) * 2);
    const uvs = new Float32Array((n + 1) * 2);
    const put = (i: number, p: Point) => {
      positions[i * 2] = p.x;
      positions[i * 2 + 1] = p.y;
      uvs[i * 2] = (p.x - center.x) / r;
      uvs[i * 2 + 1] = (p.y - center.y) / r;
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
      uColor: { value: new Float32Array(rgb(light.color, k)), type: 'vec3<f32>' },
    });
    const mesh = new Mesh<MeshGeometry, Shader>({
      geometry: new MeshGeometry({ positions, uvs, indices }),
      shader: Shader.from({
        gl: { vertex: lightVertex, fragment: glowFragment, name: 'lumencarta-glow' },
        resources: { glowUniforms: uniforms },
      }),
      label: `glow:${light.id}`,
    });
    mesh.blendMode = 'add';
    return mesh;
  }

  /**
   * The outline of a light-blocking object in map pixels, as closed segments: the image's opaque
   * part (alpha ≥ 50 %), placed like the object is drawn (centred, mirrored, rotated, scaled).
   */
  #assetBlockers(asset: AssetElement, cellSizePx: number): Segment[] {
    return ringSegments(this.#placedOutline(asset, cellSizePx));
  }

  /**
   * The outlines of the floor's objects that block light, map pixels (the outline view, UI-28).
   * The same objects give the same rings; images still loading are missing until `onChange`.
   */
  blockerOutlines(map: MapState, floor: Floor): readonly Ring[] {
    return floor.layers
      .filter((l) => l.visible)
      .flatMap((l) => l.elements.filter(isAssetElement))
      .filter((a) => a.blocksLight === true)
      .flatMap((a) => {
        const rings = this.#outlineRings(a);
        const old = this.#blockerRings.get(a);
        if (old?.rings === rings && old.cell === map.cellSizePx) return old.placed;
        const placed = this.#placedOutline(a, map.cellSizePx);
        this.#blockerRings.set(a, { rings, cell: map.cellSizePx, placed });
        return placed;
      });
  }

  /**
   * The opaque outline of an object's image, centred on the image (null until it is loaded; the
   * first call starts loading it). The same image gives the same rings.
   */
  #outlineRings(asset: AssetElement): readonly Ring[] | null {
    const ref = { pack: asset.pack, path: asset.path };
    const key = textureKey(ref);
    const known = this.#store.outlines.get(key);
    if (known) return known;
    if (!this.#loading.has(key)) {
      this.#loading.add(key);
      void this.textures.alphaMask(ref).then((mask) => {
        if (this.#destroyed) return;
        if (!mask) {
          console.warn(
            `Object ${asset.id}: no image to take its outline from (light blocking, long shadows).`,
          );
        }
        // Another light map may have been faster: the same image keeps the same rings.
        if (!this.#store.outlines.has(key))
          this.#store.outlines.set(key, mask ? outlineOf(mask) : []);
        this.#outlinesLoaded = true;
        this.#refreshOutlines();
      });
    }
    return null;
  }

  /**
   * Updates the light map with the outlines that finished loading, once no texture is loading any
   * more: the outlines of many new images give one update, not one each.
   */
  #refreshOutlines(): void {
    if (this.#outlineRefresh) return;
    // A mask's outline is kept in a callback that runs after the texture cache became idle; one
    // task later every such callback has run, so the last outlines are not left for a second update.
    this.#outlineRefresh = this.textures
      .whenIdle()
      .then(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
      .then(() => {
        this.#outlineRefresh = undefined;
        if (this.#destroyed) return;
        if (this.#last) {
          this.#floor = undefined; // update() runs again with the outlines
          this.update(this.#last.map, this.#last.floorId);
        }
        this.onChange?.();
      });
  }

  /** The opaque outline of an object in map pixels (empty until its image is loaded). */
  #placedOutline(asset: AssetElement, cellSizePx: number): Ring[] {
    const rings = this.#outlineRings(asset);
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
    return rings.map((ring) => ring.map(place));
  }

  async #texture(light: LightElement): Promise<Texture | null> {
    const own = await this.textures.straight(light.texture);
    if (own) return own;
    console.warn(
      `Light ${light.id}: texture ${JSON.stringify(light.texture)} is not available; using the built-in soft light.`,
    );
    return this.textures.straight(FALLBACK);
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
