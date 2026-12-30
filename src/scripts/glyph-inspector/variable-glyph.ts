/**
 * Variable-font glyph outlines via opentype.js 2.x, generalized to full multi-axis coordinates.
 */
import type { OtGlyph, VariableOtFont, VariablePathCacheEntry } from './types';

export function glyphIdAtAxisValue(
  steps: readonly (readonly [number, number])[] | undefined,
  baseGid: number,
  axisValue: number,
): number {
  if (!steps || steps.length === 0) return baseGid;
  let gid = steps[0]![1];
  for (const [from, g] of steps) {
    if (from <= axisValue) gid = g;
    else break;
  }
  return gid;
}

/**
 * Instantiates glyph `gid` at `coords` (multi-axis or single-axis `{ wght: 700 }`).
 * Warms up `base.path` first so opentype.js parses CFF2 charstrings before `getTransform`.
 */
export function variableGlyphOutline(
  font: VariableOtFont,
  gid: number,
  coords: Readonly<Record<string, number>> | string,
  singleValue?: number,
): VariablePathCacheEntry | null {
  const getTransform = font.variation?.getTransform;
  if (typeof getTransform !== 'function') return null;
  const base = font.glyphs.get(gid);
  if (!base) return null;
  void base.path;
  const resolvedCoords: Record<string, number> =
    typeof coords === 'string' ? { [coords]: singleValue ?? 0 } : { ...coords };
  const instance: OtGlyph = getTransform.call(font.variation, base, resolvedCoords);
  const commands = instance.path.commands;
  const bb = commands.length > 0 ? instance.getBoundingBox?.() : undefined;
  return {
    commands,
    advanceWidth: instance.advanceWidth,
    ...(bb ? { bbox: { minX: bb.x1, minY: bb.y1 ?? 0, maxX: bb.x2, maxY: bb.y2 ?? 0 } } : {}),
  };
}
