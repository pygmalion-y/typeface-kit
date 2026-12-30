import { glyphIndexFromPostScriptName } from '../../lib/glyph-name-index';
import {
  glyphInspectorFeatureBooleanMap,
  glyphInspectorFeatureNumericMap,
} from '../../lib/opentype-feature-settings';
import type { OtFont, OtGlyph } from './types';

export { glyphIndexFromPostScriptName };

export function glyphStringOptions(
  featuresStr: string,
  language?: string,
): Record<string, unknown> | undefined {
  const featureFlags = glyphInspectorFeatureBooleanMap(featuresStr);
  if (!featureFlags || Object.keys(featureFlags).length === 0) return undefined;
  const lang = (language || '').trim();
  return {
    features: featureFlags,
    ...(lang ? { language: lang } : {}),
  };
}

export function isLikelyPostScriptGlyphName(s: string): boolean {
  return s.includes('_') || s.includes('.') || /^uni[0-9A-F]+$/iu.test(s) || s.length > 4;
}

export function glyphFromPostScriptName(font: OtFont, psName: string): OtGlyph | null {
  const idx = glyphIndexFromPostScriptName(font, psName);
  if (idx < 1) return null;
  return font.glyphs.get(idx) ?? null;
}

export function getSubstitutedGlyphs(
  font: OtFont,
  text: string,
  features: Record<string, number>,
  baseGlyphs?: OtGlyph[],
): OtGlyph[] {
  const glyphs = baseGlyphs ?? font.stringToGlyphs(text);
  try {
    if (typeof (font as unknown as { substituteFeatures?: unknown }).substituteFeatures === 'function') {
      return (
        font as unknown as { substituteFeatures: (g: OtGlyph[], f: Record<string, number>) => OtGlyph[] }
      ).substituteFeatures(glyphs, features);
    }
  } catch {
    /* ignore */
  }
  return glyphs;
}

export function applyOpenTypeSubstitution(
  font: OtFont,
  cell: string,
  glyphs: OtGlyph[],
  featureStr: string,
): OtGlyph[] {
  if (!featureStr) return glyphs;
  const featureObj = glyphInspectorFeatureNumericMap(featureStr);
  if (typeof font.substitute === 'function') {
    try {
      return font.substitute(glyphs, featureStr) as OtGlyph[];
    } catch {
      return getSubstitutedGlyphs(font, cell, featureObj, glyphs);
    }
  }
  return getSubstitutedGlyphs(font, cell, featureObj, glyphs);
}

export function resolveGlyphForCanvas(
  font: OtFont,
  cell: string,
  featureStr: string,
  mode: 'name' | 'char',
  language?: string,
): OtGlyph {
  const glyphTable = font.glyphs;

  if (mode === 'name') {
    const byName = glyphFromPostScriptName(font, cell);
    if (byName) return byName;
    const notdef = glyphTable.get(0);
    return notdef ?? font.charToGlyph(' ');
  }

  const opts = glyphStringOptions(featureStr, language);
  const single = [...cell].length === 1;

  if (single) {
    const glyphs = font.stringToGlyphs(cell, opts as never);
    const finalGlyphs = applyOpenTypeSubstitution(font, cell, glyphs, featureStr);
    if (
      (!featureStr || featureStr === 'normal') &&
      !language &&
      finalGlyphs.length > 1 &&
      glyphs.length === 1 &&
      glyphs[0]!.path.commands.length > 0
    ) {
      return glyphs[0]!;
    }
    return finalGlyphs[0] ?? glyphs[0]!;
  }

  if (isLikelyPostScriptGlyphName(cell)) {
    const byName = glyphFromPostScriptName(font, cell);
    if (byName) return byName;
  }

  const glyphs = font.stringToGlyphs(cell, opts as never);
  const finalGlyphs = applyOpenTypeSubstitution(font, cell, glyphs, featureStr);
  return finalGlyphs[0] ?? glyphs[0]!;
}
