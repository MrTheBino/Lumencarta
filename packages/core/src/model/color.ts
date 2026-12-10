import { z } from 'zod';

/** A colour as six lowercase hex digits (`rrggbb`). */
export const colorSchema = z
  .string()
  .regex(/^[0-9a-f]{6}$/, 'Colours are six lowercase hex digits, e.g. "3aa19a"');
