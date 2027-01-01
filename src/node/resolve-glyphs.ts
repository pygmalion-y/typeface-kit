/**
 * Pure descriptor-driven glyph inspector resolver (Node only).
 * Expands GSUB categories, auto-derives Unicode blocks and `fvar` axes when omitted,
 * attaches shaping-parity SVG fallbacks, and optionally prebakes protected outlines.
 */
import { existsSync } from 'node:fs';
import { gridLabelForGlyphCell } from '../lib/glyph-grid-label';
import {
  makeGlyphCategory,
  type GlyphCategory,
  type GlyphCellRef,
  type GlyphVariableFont,
} from '../lib/glyph-inspector-model';
import { buildFontFeatureSettingsFromPlaygroundInput } from '../lib/opentype-feature-settings';
import { DEFAULT_GLYPH_INSPECTOR_WEIGHT_OPTIONS } from '../lib/specimen-presets';
import type { FontNamedInstance, TypefaceFontSource, VariableAxisConfig } from '../types/font-source';
import type { PrebakedGlyphOutlinesPayload, ProtectionConfig } from '../types/protection';
import { buildAutoGlyphCategories, type AutoGlyphCategoriesOptions } from './auto-glyph-categories';
import { inspectFontCapabilities } from './font-capabilities';
import { loadOpentypeFont } from './fontkit-font';
import { resolveGlyphIdTableFromDisk, type FaceDiskEntry, type GlyphIdTable } from './glyph-ids';
import { attachUnshapeableGridFallbacks } from './glyph-parity';
import {
  glyphGridCellsFromGsubFeatures,
  glyphGridCellsFromSeededGsubChain,
  gridLabelFromUnderscoreBasename,
  type FontGsub,
} from './gsub-enumerate';
import { bakePrebakedGlyphOutlines } from './prebaked-outlines';

export interface GlyphCategoryInput {
  name: string;
  chars?: string | string[];
  features?: string;
  lang?: string;
  gsubFeatures?: string[];
  glyphSeed?: string;
  charsAsGsubSeed?: boolean;
  opentypeFeatures?: string[];
  gsubScript?: string;
  gsubLang?: string;
  gsubIncludeGlyphNames?: string[];
  gsubExcludeGlyphNames?: string[];
  gsubIncludeSuffixes?: string[];
  gsubExcludeSuffixes?: string[];
}

export interface ExpandedGlyphRow {
  name: string;
  features: string;
  lang?: string;
  nameCells: boolean;
  cells: { key: string; label: string; features?: string }[];
}

export interface ResolveGlyphInspectorInput {
  fontSource: TypefaceFontSource;
  categories?: GlyphCategoryInput[];
  autoCategories?: AutoGlyphCategoriesOptions;
  weightOptions?: { label: string; value: string }[];
  defaultWeight?: string;
  defaultGlyph?: { category: string; char: string };
  variableFont?: Partial<GlyphVariableFont> | null;
  namedInstances?: readonly FontNamedInstance[];
  canvasCursor?: string;
  protection?: ProtectionConfig;
}

export interface ResolvedGlyphInspectorModel {
  fontFamily: string;
  fontUrl?: string;
  categories: GlyphCategory[];
  weightOptions: { label: string; value: string }[];
  selectedWeight: string;
  fontSources: Record<string, string>;
  variableFont: GlyphVariableFont | null;
  namedInstances: FontNamedInstance[];
  canvasCursor: string;
  glyphIds: GlyphIdTable | null;
  initial: GlyphCellRef;
  prebakedData?: PrebakedGlyphOutlinesPayload;
}

function dedupePreserveOrder(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

const STYLISTIC_SUFFIX_RE = /^(.+)\.(cv\d{2}|ss\d{2}|swsh|salt|rand)$/iu;

function gridLabelForGlyphNameCell(cell: string): string {
  const styled = STYLISTIC_SUFFIX_RE.exec(cell);
  const base = styled?.[1] ?? '';
  if (base.includes('_')) {
    const fromNamed = gridLabelFromUnderscoreBasename(base);
    if (fromNamed) return fromNamed;
    const tokens = base.split('_').filter(Boolean);
    if (tokens.length >= 2 && tokens.every((t) => t.length === 1)) return tokens.join('');
  }
  return gridLabelForGlyphCell(cell);
}

function normalizeCharsField(chars: string | string[] | undefined): string[] {
  if (chars == null) return [];
  return Array.isArray(chars) ? [...chars] : [...chars];
}

const FIGURE_SEED_GSUB_TAGS = new Set(['tnum', 'lnum', 'onum', 'pnum']);

function inferGlyphSeedForFigureRows(row: GlyphCategoryInput): string | undefined {
  const tags = row.gsubFeatures;
  if (!tags?.length || row.charsAsGsubSeed || normalizeCharsField(row.chars).length > 0) return undefined;
  return tags.every((t) => FIGURE_SEED_GSUB_TAGS.has(t.toLowerCase())) ? '0123456789' : undefined;
}

function effectiveGsubSeedForExpansion(row: GlyphCategoryInput): string | undefined {
  const explicit = row.glyphSeed?.trim();
  if (explicit) return explicit;
  if (row.charsAsGsubSeed) {
    const parts = normalizeCharsField(row.chars);
    return parts.length > 0 ? parts.join('') : undefined;
  }
  return inferGlyphSeedForFigureRows(row);
}

function resolvedFontFeatureSettings(row: GlyphCategoryInput): string {
  if (row.opentypeFeatures?.length) {
    return buildFontFeatureSettingsFromPlaygroundInput({ opentypeFeatures: row.opentypeFeatures });
  }
  const raw = row.features?.trim();
  if (raw) return raw;
  if (row.gsubFeatures?.length) {
    return buildFontFeatureSettingsFromPlaygroundInput({ opentypeFeatures: [...row.gsubFeatures] });
  }
  return 'normal';
}

function filterGsubCellsByName(
  cells: { psName: string; gridLabel: string; requiredFeatures?: string[] }[],
  row: GlyphCategoryInput,
): { psName: string; gridLabel: string; requiredFeatures?: string[] }[] {
  const includeList = row.gsubIncludeGlyphNames?.length ? [...row.gsubIncludeGlyphNames] : null;
  const includeSuffixes = row.gsubIncludeSuffixes?.length ? [...row.gsubIncludeSuffixes] : null;
  const exclude = row.gsubExcludeGlyphNames?.length ? new Set(row.gsubExcludeGlyphNames) : null;
  const excludeSuffixes = row.gsubExcludeSuffixes?.length ? [...row.gsubExcludeSuffixes] : null;
  if (!includeList && !includeSuffixes && !exclude && !excludeSuffixes) return cells;

  const isExcluded = (psName: string): boolean =>
    Boolean(exclude?.has(psName) || excludeSuffixes?.some((s) => psName.endsWith(s)));

  if (includeList) {
    const byName = new Map(cells.map((cell) => [cell.psName, cell]));
    const out: { psName: string; gridLabel: string; requiredFeatures?: string[] }[] = [];
    for (const psName of includeList) {
      if (isExcluded(psName)) continue;
      out.push(byName.get(psName) ?? { psName, gridLabel: gridLabelForGlyphNameCell(psName) });
    }
    return out;
  }

  return cells.filter((cell) => {
    if (isExcluded(cell.psName)) return false;
    if (includeSuffixes && !includeSuffixes.some((s) => cell.psName.endsWith(s))) return false;
    return true;
  });
}

function mergeUniqueFeatureTags(baseTags: readonly string[], extraTags?: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...baseTags, ...(extraTags ?? [])]) {
    const t = raw.trim().toLowerCase();
    if (!t || t === 'aalt' || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function plainRow(row: GlyphCategoryInput, keys: string[], features: string): ExpandedGlyphRow {
  return {
    name: row.name,
    features,
    ...(row.lang ? { lang: row.lang } : {}),
    nameCells: false,
    cells: keys.map((key) => ({ key, label: gridLabelForGlyphCell(key) })),
  };
}

export function expandGlyphCategoryWithGsub(row: GlyphCategoryInput, fontFilePath: string | null): ExpandedGlyphRow {
  const manual = normalizeCharsField(row.chars);
  const tags = row.gsubFeatures;

  if (!tags?.length) {
    if (!row.chars) throw new Error(`glyph category "${row.name}": set chars and/or gsubFeatures`);
    return plainRow(row, manual, row.features ?? '');
  }

  const features = resolvedFontFeatureSettings(row);
  const rowWithFeatures: GlyphCategoryInput = { ...row, features };

  if (!fontFilePath || !existsSync(fontFilePath)) {
    if (rowWithFeatures.charsAsGsubSeed || !manual.length) {
      throw new Error(`glyph category "${row.name}": gsubFeatures require a readable local font file.`);
    }
    // eslint-disable-next-line no-console
    console.warn(`[typeface-kit] Skipping GSUB for "${row.name}": font not found — using manual chars only.`);
    return plainRow(row, manual, features);
  }

  const font = loadOpentypeFont<FontGsub>(fontFilePath);
  const seed = effectiveGsubSeedForExpansion(rowWithFeatures)?.trim();
  const lang = rowWithFeatures.gsubLang ?? 'dflt';
  const gsubCells =
    seed && seed.length > 0
      ? glyphGridCellsFromSeededGsubChain(font, tags, seed, rowWithFeatures.gsubScript, lang)
      : glyphGridCellsFromGsubFeatures(font, tags, rowWithFeatures.gsubScript, lang);
  const filteredGsubCells = filterGsubCellsByName(gsubCells, rowWithFeatures);
  if (!filteredGsubCells.length) {
    throw new Error(`glyph category "${row.name}": GSUB produced no glyph names for [${tags.join(', ')}]`);
  }

  const base = { name: row.name, features, ...(row.lang ? { lang: row.lang } : {}) };
  if (rowWithFeatures.charsAsGsubSeed) {
    return {
      ...base,
      nameCells: true,
      cells: filteredGsubCells.map((c) => ({ key: c.psName, label: c.gridLabel })),
    };
  }

  const manualSet = new Set(manual);
  const hasExplicitFeatures = Boolean(row.opentypeFeatures?.length || row.features?.trim());
  const inferredByPs = new Map<string, string>();
  if (!hasExplicitFeatures) {
    for (const c of filteredGsubCells) {
      const mergedTags = mergeUniqueFeatureTags(tags, c.requiredFeatures);
      if (mergedTags.length > 0) {
        inferredByPs.set(c.psName, buildFontFeatureSettingsFromPlaygroundInput({ opentypeFeatures: mergedTags }));
      }
    }
  }
  const distinctInferred = new Set(inferredByPs.values());
  const promoteSharedInferred = !hasExplicitFeatures && manual.length === 0 && distinctInferred.size === 1;
  const effectiveRowFeatures = promoteSharedInferred ? [...distinctInferred][0]! : features;

  const merged = dedupePreserveOrder([...manual, ...filteredGsubCells.map((c) => c.psName)]);
  const nameToLabel = new Map(filteredGsubCells.map((c) => [c.psName, c.gridLabel]));
  return {
    name: row.name,
    features: effectiveRowFeatures,
    ...(row.lang ? { lang: row.lang } : {}),
    nameCells: manual.length === 0,
    cells: merged.map((key) => {
      const cellFeatures = !promoteSharedInferred && !manualSet.has(key) ? inferredByPs.get(key) : undefined;
      return {
        key,
        label: manualSet.has(key) ? gridLabelForGlyphNameCell(key) : (nameToLabel.get(key) ?? gridLabelForGlyphCell(key)),
        ...(cellFeatures && cellFeatures !== effectiveRowFeatures ? { features: cellFeatures } : {}),
      };
    }),
  };
}

export function pickInitialGlyph(
  categories: readonly GlyphCategory[],
  defaultGlyph?: { category: string; char: string },
): GlyphCellRef {
  if (defaultGlyph) {
    const category = categories.findIndex((c) => c.name === defaultGlyph.category);
    const cell = category >= 0 ? categories[category]!.cells.findIndex((c) => c.key === defaultGlyph.char) : -1;
    if (category >= 0 && cell >= 0) return { category, cell };
    throw new Error(
      `glyphs: defaultGlyph { category: "${defaultGlyph.category}", char: "${defaultGlyph.char}" } does not match a cell in the resolved glyph grid`,
    );
  }
  const lower = categories.findIndex((c) => c.name === 'Lowercase');
  if (lower >= 0) {
    const cell = categories[lower]!.cells.findIndex((c) => c.key === 'a');
    if (cell >= 0) return { category: lower, cell };
  }
  const first = categories.findIndex((c) => c.cells.length > 0);
  if (first < 0) throw new Error('resolveGlyphInspector: the glyph grid has no cells.');
  return { category: first, cell: 0 };
}

export function resolveGlyphInspector(input: ResolveGlyphInspectorInput): ResolvedGlyphInspectorModel {
  const { fontSource, protection } = input;
  const hideBinaries = Boolean(protection?.enabled);
  const normalFace = fontSource.faces.find((f) => f.style !== 'italic') ?? fontSource.faces[0];
  const italicFace = fontSource.faces.find((f) => f.style === 'italic');
  const primaryDisk = normalFace?.diskPath ?? fontSource.faces.find((f) => f.diskPath)?.diskPath ?? null;

  const caps = primaryDisk ? inspectFontCapabilities([primaryDisk]) : null;
  const inferredAxes: readonly VariableAxisConfig[] =
    fontSource.axes && fontSource.axes.length > 0 ? fontSource.axes : (caps?.variationAxes ?? []);

  let variableFont: GlyphVariableFont | null = null;
  if (input.variableFont !== null && (input.variableFont || inferredAxes.length > 0)) {
    const primaryAxis = inferredAxes[0];
    const vf = input.variableFont ?? {};
    const axis = vf.axis ?? primaryAxis?.tag ?? 'wght';
    const min = vf.min ?? primaryAxis?.min ?? 100;
    const max = vf.max ?? primaryAxis?.max ?? 900;
    const def = Math.min(max, Math.max(min, vf.default ?? primaryAxis?.default ?? min));
    const step = vf.step ?? primaryAxis?.step ?? 1;
    const dragStep = vf.dragStep ?? primaryAxis?.dragStep ?? 1;
    const label = vf.label ?? primaryAxis?.label ?? axis.toUpperCase();
    const axes = vf.axes && vf.axes.length > 0 ? vf.axes : inferredAxes.length > 0 ? inferredAxes : undefined;
    variableFont = {
      ...(hideBinaries ? {} : { url: vf.url ?? normalFace?.servedUrl, italicUrl: vf.italicUrl ?? italicFace?.servedUrl }),
      faceId: vf.faceId ?? normalFace?.id ?? 'roman',
      ...(italicFace || vf.italicFaceId ? { italicFaceId: vf.italicFaceId ?? italicFace?.id } : {}),
      axis,
      min,
      max,
      default: def,
      step,
      dragStep,
      label,
      ...(axes ? { axes } : {}),
    };
  }

  const categories: GlyphCategory[] = input.categories?.length
    ? input.categories.map((row) => {
        const expanded = expandGlyphCategoryWithGsub(row, primaryDisk);
        return makeGlyphCategory(expanded, expanded.cells);
      })
    : primaryDisk
      ? buildAutoGlyphCategories(primaryDisk, input.autoCategories)
      : [];

  if (primaryDisk) {
    attachUnshapeableGridFallbacks(categories, primaryDisk, variableFont);
  }

  const initial = pickInitialGlyph(categories, input.defaultGlyph);
  const weightOptions =
    input.weightOptions && input.weightOptions.length > 0
      ? input.weightOptions
      : fontSource.faces.length > 1 && !variableFont
        ? fontSource.faces.map((f) => ({
            value: f.id,
            label: f.label ?? f.id,
          }))
        : [...DEFAULT_GLYPH_INSPECTOR_WEIGHT_OPTIONS];
  const selectedWeight =
    input.defaultWeight && weightOptions.some((o) => o.value === input.defaultWeight)
      ? input.defaultWeight
      : (weightOptions[0]?.value ?? '400');

  const faceDiskEntries: FaceDiskEntry[] = [];
  if (normalFace?.diskPath) {
    faceDiskEntries.push({
      id: hideBinaries ? normalFace.id : (normalFace.servedUrl ?? normalFace.id),
      diskPath: normalFace.diskPath,
    });
  }
  if (italicFace?.diskPath) {
    faceDiskEntries.push({
      id: hideBinaries ? italicFace.id : (italicFace.servedUrl ?? italicFace.id),
      diskPath: italicFace.diskPath,
    });
  }
  const glyphIds =
    variableFont && faceDiskEntries.length > 0
      ? resolveGlyphIdTableFromDisk(categories, faceDiskEntries, variableFont)
      : null;

  const fontSources: Record<string, string> = {};
  if (!hideBinaries) {
    for (const face of fontSource.faces) {
      if (face.servedUrl) fontSources[face.id] = face.servedUrl;
    }
  }

  let prebakedData: PrebakedGlyphOutlinesPayload | undefined;
  if (protection?.enabled && protection.glyphOutlines === 'prebaked-json') {
    if (protection.prebakedData) {
      prebakedData = protection.prebakedData;
    } else if (!protection.prebakedUrl) {
      const faceMap: Record<string, string> = {};
      for (const face of fontSource.faces) {
        if (face.diskPath) faceMap[face.id] = face.diskPath;
      }
      prebakedData = bakePrebakedGlyphOutlines({
        categories,
        faces: faceMap,
        ...(variableFont ? { variation: { [variableFont.axis]: variableFont.default } } : {}),
      });
    }
  }

  const namedInstances: FontNamedInstance[] = input.namedInstances?.length
    ? [...input.namedInstances]
    : fontSource.namedInstances?.length
      ? [...fontSource.namedInstances]
      : caps?.namedInstances?.length
        ? [...caps.namedInstances]
        : [];

  return {
    fontFamily: fontSource.fontFamily,
    ...(hideBinaries ? {} : { fontUrl: variableFont?.url ?? normalFace?.servedUrl }),
    categories,
    weightOptions,
    selectedWeight,
    fontSources,
    variableFont,
    namedInstances,
    canvasCursor: input.canvasCursor?.trim() || (variableFont ? 'ew-resize' : 'default'),
    glyphIds,
    initial,
    ...(prebakedData ? { prebakedData } : {}),
  };
}
