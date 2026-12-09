import type { Renderer } from 'pixi.js';

/** Describes the active renderer, including the GPU string when the browser exposes it. */
export function describeRenderer(renderer: Renderer): string {
  const parts = [`type=${renderer.name}`];
  if ('gl' in renderer) {
    const gl = renderer.gl;
    parts.push(`version=${String(gl.getParameter(gl.VERSION))}`);
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    if (debug) {
      parts.push(`vendor=${String(gl.getParameter(debug.UNMASKED_VENDOR_WEBGL))}`);
      parts.push(`gpu=${String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))}`);
    }
    parts.push(`maxTextureSize=${String(gl.getParameter(gl.MAX_TEXTURE_SIZE))}`);
  }
  parts.push(`userAgent=${navigator.userAgent}`);
  return parts.join(' ');
}
