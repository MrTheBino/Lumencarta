import {
  assetColor,
  isAssetElement,
  isLightElement,
  isPathElement,
  isPatternElement,
  isPortalElement,
  isRoofElement,
  isRoomElement,
  isTextElement,
  isWallElement,
  isWaterElement,
  type Element,
} from '@lumencarta/core';

/**
 * What makes elements look alike for "Select similar" (phase 17, Q-156): the texture and colours,
 * not the place, size or turn. Null for kinds that cannot be selected.
 */
function look(e: Element): unknown[] | null {
  if (isAssetElement(e)) return [e.pack, e.path, assetColor(e)];
  if (isPortalElement(e)) return [e.texture, e.portal, e.color];
  if (isWallElement(e)) return [e.wall, e.color];
  if (isPathElement(e) || isPatternElement(e)) return [e.texture, e.color];
  if (isRoomElement(e)) return [e.wall, e.wallColor, e.floor, e.floorColor];
  if (isLightElement(e)) return [e.texture, e.color, e.intensity, e.range];
  if (isRoofElement(e)) return [e.style, e.form];
  if (isTextElement(e)) return [e.font, e.size, e.bold, e.italic, e.color, e.box, e.audience];
  if (isWaterElement(e)) return [e.deep, e.shallow];
  return null;
}

const key = (e: Element): string | null => {
  const values = look(e);
  return values && JSON.stringify([e.kind, ...values]);
};

/** The elements of `all` that look like one of `models` (the models themselves included). */
export function similarElements(all: readonly Element[], models: readonly Element[]): Element[] {
  const wanted = new Set(models.map(key).filter((k) => k !== null));
  return all.filter((e) => wanted.has(key(e) ?? ''));
}
