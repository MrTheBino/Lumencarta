import { z } from 'zod';

/** Limits of a tracing image's place and size, in cells. */
export const TRACING_LIMITS = { width: { min: 0.1, max: 5000 }, offset: 5000 } as const;

/** The image files a tracing image can be. */
export const TRACING_EXTENSIONS = ['png', 'webp', 'jpg', 'jpeg'] as const;

const offset = z.number().min(-TRACING_LIMITS.offset).max(TRACING_LIMITS.offset);

export const tracingFields = {
  path: z
    .string()
    .min(1)
    .max(4096)
    .refine(
      (p) => TRACING_EXTENSIONS.some((e) => p.toLowerCase().endsWith(`.${e}`)),
      'A tracing image is a PNG, WebP or JPEG file.',
    )
    .refine(
      (p) => !isNetworkPath(p),
      'A tracing image must lie on this computer or a mounted drive, not on a \\\\server path.',
    ),
  x: offset,
  y: offset,
  width: z.number().min(TRACING_LIMITS.width.min).max(TRACING_LIMITS.width.max),
  opacity: z.number().min(0).max(1),
  visible: z.boolean(),
  place: z.enum(['under', 'over']),
};

/**
 * A picture to draw a floor after (ADR-0028). It belongs to the floor but not to the map image: it
 * is drawn beside the light and the look, and exported only when asked for.
 */
export const tracingSchema = z.object(tracingFields).strict();

/**
 * - `path`: the image file; absolute while the map is open, relative to the map file inside it when
 *   the picture lies beside or below it (Q-160).
 * - `x`, `y`, `width`: place of the upper left corner and width, in cells; the height follows from
 *   the picture.
 * - `place`: `under` the map's content or `over` the whole map.
 */
export type TracingImage = z.infer<typeof tracingSchema>;

/**
 * The picture scaled so that its points under `a` and `b` (cells) lie `cells` cells apart; the
 * point under `a` stays where it is. Null when the points are the same or the size goes beyond the
 * limits.
 */
export function fitTracing(
  tracing: TracingImage,
  a: { x: number; y: number },
  b: { x: number; y: number },
  cells: number,
): TracingImage | null {
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(distance > 0) || !(cells > 0)) return null;
  const k = cells / distance;
  const next = {
    ...tracing,
    x: a.x - (a.x - tracing.x) * k,
    y: a.y - (a.y - tracing.y) * k,
    width: tracing.width * k,
  };
  return tracingSchema.safeParse(next).success ? next : null;
}

/** The picture moved so that its point under `p` (cells) lies on the nearest grid corner. */
export function alignTracing(tracing: TracingImage, p: { x: number; y: number }): TracingImage {
  return {
    ...tracing,
    x: tracing.x + Math.round(p.x) - p.x,
    y: tracing.y + Math.round(p.y) - p.y,
  };
}

/** `\\server\share\…`: opening such a file would make Windows sign in to a foreign computer. */
export function isNetworkPath(path: string): boolean {
  return /^[\\/]{2}/.test(path);
}
