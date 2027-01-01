/**
 * Resolved (build-time) data model for the glyph inspector grid, generalized for multi-axis
 * variable fonts while keeping single-axis fields populated for backward compatibility.
 */
import type { VariableAxisConfig } from '../types/font-source';

export type GlyphResolveMode = 'char' | 'name';

export type GlyphInspectorLayout = 'split' | 'split-reverse' | 'stacked';

export type GlyphInspectorDensity = 'comfortable' | 'compact';

export interface GlyphCellFallbackSvg {
  d: string;
  viewBox: string;
  heightEm: number;
}

export interface GlyphCell {
  /** What the inspector resolves: text to shape (`char`) or a PostScript glyph name (`name`). */
  key: string;
  /** Visible text in the grid cell and Unicode tag header. */
  label: string;
  mode: GlyphResolveMode;
  fontFeatures: string;
  fallbackSvg?: GlyphCellFallbackSvg;
}

export interface GlyphCategory {
  name: string;
  features: string;
  lang?: string;
  defaultMode: GlyphResolveMode;
  defaultFontFeatures: string;
  cells: GlyphCell[];
}

export interface GlyphCellRef {
  category: number;
  cell: number;
}

export interface GlyphVariableFont {
  /** Face URL for direct mode (omitted when protection hides raw binaries). */
  url?: string;
  italicUrl?: string;
  /** Face IDs matching `TypefaceFontFace.id` for protected outline transports. */
  faceId?: string;
  italicFaceId?: string;
  /** Primary axis (for canvas horizontal drag & backward compatibility). */
  axis: string;
  min: number;
  max: number;
  default: number;
  step: number;
  dragStep: number;
  label: string;
  /** Optional full list of variation axes (1..N) for multi-axis variable fonts. */
  axes?: readonly VariableAxisConfig[];
}

/** Returns a normalized, non-empty list of variation axes from a `GlyphVariableFont` descriptor. */
export function normalizeVariableAxes(vf: GlyphVariableFont): VariableAxisConfig[] {
  if (Array.isArray(vf.axes) && vf.axes.length > 0) {
    return vf.axes.map((a) => ({
      tag: a.tag,
      label: a.label || a.tag.toUpperCase(),
      min: a.min,
      max: a.max,
      default: Math.min(a.max, Math.max(a.min, a.default)),
      step: a.step && a.step > 0 ? a.step : 1,
      dragStep: a.dragStep && a.dragStep > 0 ? a.dragStep : 1,
    }));
  }
  return [
    {
      tag: vf.axis,
      label: vf.label || vf.axis.toUpperCase(),
      min: vf.min,
      max: vf.max,
      default: Math.min(vf.max, Math.max(vf.min, vf.default)),
      step: vf.step > 0 ? vf.step : 1,
      dragStep: vf.dragStep > 0 ? vf.dragStep : 1,
    },
  ];
}

export function makeGlyphCell(
  key: string,
  label: string,
  category: { features: string; nameCells: boolean },
  cellFeatures?: string,
): GlyphCell {
  const mode: GlyphResolveMode = category.nameCells || label !== key ? 'name' : 'char';
  const effectiveFeatures = cellFeatures?.trim() || category.features.trim();
  const fontFeatures = mode === 'name' && label === key ? 'normal' : effectiveFeatures || 'normal';
  return { key, label, mode, fontFeatures };
}

export function makeGlyphCategory(
  row: { name: string; features: string; lang?: string; nameCells: boolean },
  cells: { key: string; label: string; features?: string }[],
): GlyphCategory {
  return {
    name: row.name,
    features: row.features,
    ...(row.lang ? { lang: row.lang } : {}),
    defaultMode: row.nameCells ? 'name' : 'char',
    defaultFontFeatures: row.features.trim() || 'normal',
    cells: cells.map((c) => makeGlyphCell(c.key, c.label, row, c.features)),
  };
}
