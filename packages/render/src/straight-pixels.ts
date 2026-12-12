/**
 * The colours of an image exactly as stored, also where it is see-through (terrain textures,
 * docs/behavior/dungeondraft-terrain.md). A 2D canvas multiplies colours by alpha, and WebKitGTK's
 * `createImageBitmap` does so whatever it is told: nearly transparent pixels come back nearly
 * black. An image element uploaded to WebGL keeps them, in WebKitGTK and in Chromium (ADR-0027).
 */
export interface StraightImage {
  readonly width: number;
  readonly height: number;
  /** RGBA, row by row, not multiplied by alpha. */
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
}

const text = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

/**
 * A lossy WebP without its alpha: WebKitGTK drops the colours of completely transparent pixels of
 * a WebP otherwise. The colours are stored apart from the alpha, so they stay as they are. Every
 * other file comes back unchanged.
 */
export function withoutWebpAlpha(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 30 || text(bytes, 0) !== 'RIFF' || text(bytes, 8) !== 'WEBP') return bytes;
  if (text(bytes, 12) !== 'VP8X') return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12; at + 8 <= bytes.length;) {
    const length = view.getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    if (text(bytes, at) === 'VP8 ' && end <= bytes.length) {
      const image = bytes.subarray(at, end);
      const out = new Uint8Array(12 + image.length);
      out.set(bytes.subarray(0, 12));
      new DataView(out.buffer).setUint32(4, 4 + image.length, true);
      out.set(image, 12);
      return out;
    }
    at = end;
  }
  return bytes;
}

let context: WebGL2RenderingContext | null = null;

/**
 * Decodes an image file to its stored colours; without `alpha`, the alpha may come back as 255.
 * Throws when the file cannot be decoded.
 */
export async function straightPixels(bytes: Uint8Array, alpha: boolean): Promise<StraightImage> {
  const file = alpha ? bytes : withoutWebpAlpha(bytes);
  const url = URL.createObjectURL(new Blob([file.slice()]));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!context || context.isContextLost())
      context = document.createElement('canvas').getContext('webgl2');
    const gl = context;
    if (!gl) throw new Error('WebGL is not available.');
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const texture = gl.createTexture();
    const frame = gl.createFramebuffer();
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error(`An image of ${String(width)} × ${String(height)} px cannot be read.`);
      const rgba = new Uint8ClampedArray(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return { width, height, rgba };
    } finally {
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
