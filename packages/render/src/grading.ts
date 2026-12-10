import { hexRgb, type Look } from '@lumencarta/core';
import {
  Filter,
  GlProgram,
  Matrix,
  Sprite,
  Texture,
  UniformGroup,
  type FilterSystem,
  type RenderSurface,
} from 'pixi.js';

const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vMapUv;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform mat3 uMapMatrix;
void main() {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vMapUv = (uMapMatrix * vec3(vTextureCoord, 1.0)).xy;
}`;

/**
 * The same steps as `gradeColor` in core (ADR-0021): exposure, contrast, saturation, split
 * toning, vignette, clamp – on straight (not premultiplied) colour.
 */
const fragment = `
in vec2 vTextureCoord;
in vec2 vMapUv;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uPivot;
uniform vec3 uShadowTint;
uniform float uShadowStrength;
uniform vec3 uHighlightTint;
uniform float uHighlightStrength;
uniform vec3 uVignette;
uniform float uAspect;
float ss(float a, float b, float x) {
  if (b <= a) return x < a ? 0.0 : 1.0;
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 tone(vec3 c, vec3 tint, float k) { return c * (1.0 - k + k * tint); }
void main() {
  vec4 src = texture(uTexture, vTextureCoord);
  if (src.a <= 0.0) { finalColor = src; return; }
  vec3 c = src.rgb / src.a;
  c *= exp2(uExposure);
  c = (c - 0.5) * uContrast + 0.5;
  float l = luma(c);
  float s = 1.0 + (uSaturation - 1.0) * (1.0 - ss(uPivot, 1.0, clamp(l, 0.0, 1.0)));
  c = l + (c - l) * s;
  float lum = clamp(luma(c), 0.0, 1.0);
  float ws = 1.0 - ss(0.0, uPivot, lum);
  float wh = ss(uPivot, 1.0, lum);
  if (uShadowStrength > 0.0 && ws > 0.0) c = tone(c, uShadowTint, uShadowStrength * ws);
  if (uHighlightStrength > 0.0 && wh > 0.0) c = tone(c, uHighlightTint, uHighlightStrength * wh);
  if (uVignette.x > 0.0) {
    vec2 d2 = vec2((vMapUv.x - 0.5) * uAspect, vMapUv.y - 0.5);
    float d = length(d2) / (0.5 * length(vec2(uAspect, 1.0)));
    c *= 1.0 - uVignette.x * ss(uVignette.y, uVignette.y + uVignette.z, d);
  }
  c = clamp(c, 0.0, 1.0);
  finalColor = vec4(c * src.a, src.a);
}`;

/** A tone colour divided by its luma (the hue at equal brightness), as `gradeColor` uses it. */
function tint(hex: string): [number, number, number] {
  const c = hexRgb(hex);
  const y = Math.max(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], 1e-3);
  return [c[0] / y, c[1] / y, c[2] / y];
}

/**
 * Colour grading and vignette of the finished image (ADR-0021). `frame` is a hidden sprite over the
 * whole map (in map pixels): it tells the shader where each pixel is on the map, so the vignette
 * belongs to the map, not to a tile or the screen.
 */
export class GradingFilter extends Filter {
  readonly frame = new Sprite({ texture: Texture.WHITE, label: 'grading-frame' });
  readonly #uniforms: UniformGroup;
  #active = false;

  constructor() {
    const uniforms = new UniformGroup({
      uMapMatrix: { value: new Matrix(), type: 'mat3x3<f32>' },
      uExposure: { value: 0, type: 'f32' },
      uContrast: { value: 1, type: 'f32' },
      uSaturation: { value: 1, type: 'f32' },
      uPivot: { value: 0.5, type: 'f32' },
      uShadowTint: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
      uShadowStrength: { value: 0, type: 'f32' },
      uHighlightTint: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
      uHighlightStrength: { value: 0, type: 'f32' },
      uVignette: { value: new Float32Array([0, 0.5, 0.5]), type: 'vec3<f32>' },
      uAspect: { value: 1, type: 'f32' },
    });
    super({
      glProgram: GlProgram.from({ vertex, fragment, name: 'lumencarta-grading' }),
      resources: { gradingUniforms: uniforms },
    });
    this.#uniforms = uniforms;
    this.frame.renderable = false;
  }

  /** True when the map has a look (otherwise the filter is left out). */
  get active(): boolean {
    return this.#active;
  }

  /** Sets the look and the map's size in map pixels. */
  update(look: Look | undefined, width: number, height: number): void {
    this.#active = look !== undefined;
    this.frame.position.set(0, 0);
    this.frame.width = width;
    this.frame.height = height;
    if (!look) return;
    const u = this.#uniforms.uniforms as Record<string, unknown>;
    u['uExposure'] = look.exposure;
    u['uContrast'] = look.contrast;
    u['uSaturation'] = look.saturation;
    u['uPivot'] = Math.min(0.95, Math.max(0.05, 0.5 + look.balance * 0.4));
    u['uShadowTint'] = new Float32Array(tint(look.shadows.color));
    u['uShadowStrength'] = look.shadows.strength;
    u['uHighlightTint'] = new Float32Array(tint(look.highlights.color));
    u['uHighlightStrength'] = look.highlights.strength;
    u['uVignette'] = new Float32Array([
      look.vignette.strength,
      look.vignette.size,
      look.vignette.softness,
    ]);
    u['uAspect'] = width / Math.max(1, height);
    this.#uniforms.update();
  }

  override apply(
    filterManager: FilterSystem,
    input: Texture,
    output: RenderSurface,
    clearMode: boolean,
  ): void {
    filterManager.calculateSpriteMatrix(
      this.#uniforms.uniforms['uMapMatrix'] as Matrix,
      this.frame,
    );
    filterManager.applyFilter(this, input, output, clearMode);
  }
}
