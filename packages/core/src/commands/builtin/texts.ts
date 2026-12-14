import { z } from 'zod';
import {
  isTextElement,
  textAlignSchema,
  textAudienceSchema,
  textBoxSchema,
  textContentSchema,
  textLayout,
  textOutlineSchema,
  textSizeSchema,
  textWidthSchema,
  type TextElement,
} from '../../elements/text';
import { colorSchema } from '../../model/color';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { DEFAULT_FONT, findFont, fontFace, MAP_FONTS } from '../../text/fonts';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';
import { unitSchema } from './rooms';
import { changeElement } from './styles';

const fontSchema = z.string().refine((id) => findFont(id) !== undefined, {
  error: `Unknown font. Possible: ${MAP_FONTS.map((f) => f.id).join(', ')}.`,
});

/**
 * One form for what different systems write: line breaks, tabs, letters with separate accents; no
 * invisible characters.
 */
const tidy = (text: string) =>
  text
    .replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, '\n')
    .replaceAll('\t', ' ')
    .replace(/\p{Cf}/gu, '')
    .normalize('NFC');
const textParam = z.string().transform(tidy).pipe(textContentSchema);

const outlineParam = textOutlineSchema.extend({
  width: textOutlineSchema.shape.width.default(0.08),
});
const boxParam = z
  .object({
    fill: textBoxSchema.shape.fill.default('f5eed9'),
    opacity: textBoxSchema.shape.opacity.default(0.9),
    border: textBoxSchema.shape.border.default('2a211a'),
    padding: textBoxSchema.shape.padding.default(0.5),
  })
  .strict();

const LOOK_TEXT =
  `font: ${MAP_FONTS.map((f) => `"${f.id}"`).join(', ')} (plain, plain, old book, engraved capitals, blackletter, handwriting). ` +
  'size: letter size in cells. width: lines break at this width in cells (null: only at line breaks, \\n). align: left, center or right. ' +
  'color, outline ({color, width as a share of the letter size}, null: none) and box behind it ({fill, opacity, border, padding}, null: none) with colours as rrggbb. ' +
  'audience: "all", or "gm" for notes only the game master sees (exports leave them out).';

/** What the user should know: letters and styles the font does not have. */
function withNotes(outcome: CommandOutcome, text: TextElement): CommandOutcome {
  if (!outcome.ok) return outcome;
  const title = findFont(text.font)?.title ?? text.font;
  const notes: string[] = [];
  const { missing } = textLayout(text);
  if (missing.length > 0)
    notes.push(`${title} does not have ${missing.join(' ')}: a box is drawn instead.`);
  const { name } = fontFace(text.font, text.bold, text.italic);
  if (text.bold === true && name !== 'bold' && name !== 'boldItalic')
    notes.push(`${title} has no bold letters.`);
  if (text.italic === true && name !== 'italic' && name !== 'boldItalic')
    notes.push(`${title} has no italic letters${text.bold === true ? ' in bold' : ''}.`);
  return notes.length > 0 ? { ...outcome, notes } : outcome;
}

export const addText = defineCommand({
  type: 'text.add',
  mcpName: 'add_text',
  title: 'Add text',
  description:
    'Writes text on the map: a place name, the number of a room, a note. x, y is the middle of the text (cells by default). It is drawn above the light, so it ' +
    `stays readable on a dark map. ${LOOK_TEXT}`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      text: textParam,
      x: z.number(),
      y: z.number(),
      unit: unitSchema,
      rotation: z.number().min(-360).max(360).default(0),
      font: fontSchema.default(DEFAULT_FONT),
      size: textSizeSchema.default(0.5),
      bold: z.boolean().default(false),
      italic: z.boolean().default(false),
      align: textAlignSchema.default('center'),
      color: colorSchema.default('2a211a'),
      opacity: z.number().min(0).max(1).default(1),
      width: textWidthSchema.nullable().default(null),
      outline: outlineParam.nullable().default({ color: 'f5eed9', width: 0.08 }),
      box: boxParam.nullable().default(null),
      audience: textAudienceSchema.default('all'),
    })
    .strict(),
  generatedIds: ['id'],
  example: { id: 'text-1', layerId: 'id-3', text: '1', x: 4, y: 3, font: 'cinzel', size: 0.8 },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const text: TextElement = {
      id: p.id,
      kind: 'text',
      text: p.text,
      x: p.x * k,
      y: p.y * k,
      rotation: p.rotation,
      font: p.font,
      size: p.size,
      align: p.align,
      color: p.color,
      audience: p.audience,
      ...(p.bold && { bold: true as const }),
      ...(p.italic && { italic: true as const }),
      ...(p.opacity < 1 && { opacity: p.opacity }),
      ...(p.width !== null && { width: p.width }),
      ...(p.outline && { outline: p.outline }),
      ...(p.box && { box: p.box }),
    };
    return withNotes(setLayerElements(state, p.layerId, [...found.layer.elements, text]), text);
  },
});

export const updateText = defineCommand({
  type: 'text.update',
  mcpName: 'update_text',
  title: 'Change text',
  description: `Changes a text (one undo step): what it says, its place (x, y: its middle; cells by default), rotation and look. Leave out what stays the same. ${LOOK_TEXT}`,
  params: z
    .object({
      id: idSchema,
      text: textParam.optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      unit: unitSchema,
      rotation: z.number().min(-360).max(360).optional(),
      font: fontSchema.optional(),
      size: textSizeSchema.optional(),
      bold: z.boolean().optional(),
      italic: z.boolean().optional(),
      align: textAlignSchema.optional(),
      color: colorSchema.optional(),
      opacity: z.number().min(0).max(1).optional(),
      width: textWidthSchema.nullable().optional(),
      outline: outlineParam.nullable().optional(),
      box: boxParam.nullable().optional(),
      audience: textAudienceSchema.optional(),
    })
    .strict(),
  example: { id: 'id-20', text: 'The old crypt', size: 1 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    let changed: TextElement | undefined;
    const outcome = changeElement(state, p.id, 'text', isTextElement, (e) => {
      const before = e as TextElement;
      const { bold, italic, opacity, width, outline, box, ...rest } = before;
      // Absent stands for the plain value: not bold, opaque, no width, outline or box.
      const isBold = p.bold ?? bold === true;
      const isItalic = p.italic ?? italic === true;
      const opaque = p.opacity ?? opacity ?? 1;
      const limit = p.width === undefined ? width : p.width;
      const line = p.outline === undefined ? outline : p.outline;
      const back = p.box === undefined ? box : p.box;
      changed = {
        ...rest,
        text: p.text ?? before.text,
        x: p.x === undefined ? before.x : p.x * k,
        y: p.y === undefined ? before.y : p.y * k,
        rotation: p.rotation ?? before.rotation,
        font: p.font ?? before.font,
        size: p.size ?? before.size,
        align: p.align ?? before.align,
        color: p.color ?? before.color,
        audience: p.audience ?? before.audience,
        ...(isBold && { bold: true as const }),
        ...(isItalic && { italic: true as const }),
        ...(opaque < 1 && { opacity: opaque }),
        ...(limit != null && { width: limit }),
        ...(line && { outline: line }),
        ...(back && { box: back }),
      };
      return changed;
    });
    return changed ? withNotes(outcome, changed) : outcome;
  },
});
