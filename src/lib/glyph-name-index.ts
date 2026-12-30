/**
 * PostScript glyph name -> glyph index for an opentype.js font. Shared by build-time glyph-id
 * tables and browser fallback resolution so both always agree on what a name means.
 */

export interface NamedGlyphFont {
  numGlyphs: number;
  glyphs: { get: (index: number) => { name?: string } | null | undefined };
  nameToGlyphIndex?: (name: string) => number;
}

const glyphNameIndexCache = new WeakMap<object, Map<string, number> | null>();

function glyphNameIndexMap(font: NamedGlyphFont): Map<string, number> | null {
  const cached = glyphNameIndexCache.get(font);
  if (cached !== undefined) return cached;
  const f = font as unknown as {
    cffEncoding?: { charset?: unknown };
    glyphNames?: { names?: unknown };
  };
  const names = Array.isArray(f.cffEncoding?.charset)
    ? (f.cffEncoding?.charset as unknown[])
    : Array.isArray(f.glyphNames?.names)
      ? (f.glyphNames?.names as unknown[])
      : null;
  let map: Map<string, number> | null = null;
  if (names && names.length > 1) {
    map = new Map();
    for (let i = 1; i < names.length; i += 1) {
      const n = names[i];
      if (typeof n === 'string' && !map.has(n)) map.set(n, i);
    }
  }
  glyphNameIndexCache.set(font, map);
  return map;
}

/**
 * Resolves a PostScript glyph name to its glyph index via CFF charset / `post` name lists first,
 * falling back to `nameToGlyphIndex` and then scanning glyphs.
 */
export function glyphIndexFromPostScriptName(font: NamedGlyphFont, psName: string): number {
  const byName = glyphNameIndexMap(font);
  if (byName) return byName.get(psName) ?? -1;
  const fn = font.nameToGlyphIndex;
  if (typeof fn === 'function') {
    const quick = fn.call(font, psName) as number;
    if (typeof quick === 'number' && quick > 0) return quick;
  }
  const max = font.numGlyphs;
  if (typeof max !== 'number' || max < 2) return -1;
  for (let i = 1; i < max; i += 1) {
    const g = font.glyphs.get(i);
    if (g?.name === psName) return i;
  }
  return -1;
}
