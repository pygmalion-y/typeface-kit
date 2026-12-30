/**
 * Build-time and test-time OpenType glyph parity checks (Node only, host-agnostic).
 */
import { existsSync } from 'node:fs';
import type { GlyphCategory, GlyphCell, GlyphCellFallbackSvg, GlyphVariableFont } from '../lib/glyph-inspector-model';
import { glyphIndexFromPostScriptName, type NamedGlyphFont } from '../lib/glyph-name-index';
import { computeGlyphSvgBox, fontkitCommandsToSvgD } from '../lib/glyph-svg-path';
import { glyphInspectorFeatureBooleanMap } from '../lib/opentype-feature-settings';
import { loadFontkitFont, loadFontkitVariation, loadOpentypeFont, type Font } from './fontkit-font';
import { shapeFirstGlyphId } from './glyph-ids';
import { openTypeLanguageTag } from './word-width';

export interface GridShapingCheck {
  ok: boolean;
  gridGids: number[];
  gridNames: string[];
  reason?: string;
}

export interface GsubLookupOrderIssue {
  ligatureLookupIndex: number;
  ligatureFeatureTags: string[];
  ligatureGlyphName: string;
  componentGlyphName: string;
  componentProducerLookupIndex: number;
  componentProducerTags: string[];
}

interface FontkitOs2Font {
  'OS/2'?: { typoAscender?: number; typoDescender?: number };
  ascent: number;
  descent: number;
  unitsPerEm: number;
}

export interface OtGsubFont extends NamedGlyphFont {
  tables: {
    gsub?: {
      features?: { tag: string; feature?: { lookupListIndexes?: number[] } }[];
      lookups?: {
        lookupType: number;
        subtables: Record<string, unknown>[];
      }[];
    };
  };
  substitution?: {
    expandCoverage: (cov: unknown) => number[];
  };
  glyphs: {
    get: (index: number) => { name?: string; unicode?: number; unicodes?: number[] } | null | undefined;
  };
}

function resolveOtLang(language?: string): string | undefined {
  const lang = (language ?? '').trim();
  if (!lang) return undefined;
  return (
    openTypeLanguageTag(lang) ??
    (lang.length >= 2 && lang.length <= 4 && lang === lang.toUpperCase() ? lang.padEnd(4, ' ') : undefined)
  );
}

export function isGridShapingFaithful(
  fkFont: Font,
  cell: Pick<GlyphCell, 'label' | 'mode' | 'fontFeatures'>,
  lang: string | undefined,
  expectedGid: number,
): GridShapingCheck {
  if (expectedGid <= 0) {
    return { ok: false, gridGids: [], gridNames: [], reason: 'unresolved expected glyph id' };
  }
  const userFeatures = glyphInspectorFeatureBooleanMap(cell.fontFeatures);
  const otLang = resolveOtLang(lang);
  let run;
  try {
    run = fkFont.layout(cell.label, userFeatures, undefined, otLang);
  } catch (err) {
    return {
      ok: false,
      gridGids: [],
      gridNames: [],
      reason: err instanceof Error ? err.message : 'layout threw',
    };
  }
  const gridGids = run.glyphs.map((g) => g.id);
  const gridNames = run.glyphs.map((g) => g.name ?? String(g.id));
  if (gridGids.length === 1 && gridGids[0] === expectedGid) {
    return { ok: true, gridGids, gridNames };
  }

  if (
    cell.mode === 'char' &&
    [...cell.label].length === 1 &&
    cell.fontFeatures === 'normal' &&
    !otLang &&
    gridGids.length > 1
  ) {
    try {
      const noCcmp = fkFont.layout(cell.label, { ccmp: false });
      const noCcmpGids = noCcmp.glyphs.map((g) => g.id);
      if (noCcmpGids.length === 1 && noCcmpGids[0] === expectedGid) {
        return { ok: true, gridGids, gridNames };
      }
    } catch {
      /* fall through to mismatch */
    }
  }

  return {
    ok: false,
    gridGids,
    gridNames,
    reason:
      gridGids.length === 0
        ? 'grid shaped zero glyphs'
        : `grid shaped [${gridNames.join(', ')}] instead of gid ${String(expectedGid)}`,
  };
}

export function buildFallbackSvgForGlyph(fkFont: Font, gid: number): GlyphCellFallbackSvg | null {
  if (gid <= 0) return null;
  let glyph;
  try {
    glyph = fkFont.getGlyph(gid);
  } catch {
    return null;
  }
  const cmds = glyph?.path?.commands;
  if (!cmds?.length) return null;
  const d = fontkitCommandsToSvgD(cmds);
  if (!d) return null;

  const meta = fkFont as unknown as FontkitOs2Font;
  const os2 = meta['OS/2'];
  const ascender = os2?.typoAscender ?? meta.ascent;
  const descender = os2?.typoDescender ?? meta.descent;
  const bbox = glyph.bbox;
  const box = computeGlyphSvgBox(
    { ascender, descender, unitsPerEm: meta.unitsPerEm },
    {
      advanceWidth: glyph.advanceWidth ?? 0,
      xMin: bbox && Number.isFinite(bbox.minX) ? bbox.minX : null,
      xMax: bbox && Number.isFinite(bbox.maxX) ? bbox.maxX : null,
    },
  );
  return { d, viewBox: box.viewBox, heightEm: box.heightEm };
}

export function attachUnshapeableGridFallbacks(
  categories: GlyphCategory[],
  diskFontPath: string | null,
  variableFont?: Pick<GlyphVariableFont, 'axis' | 'default'> | null,
): void {
  if (!diskFontPath || !existsSync(diskFontPath)) return;
  const fkFont = variableFont
    ? loadFontkitVariation(diskFontPath, { [variableFont.axis]: variableFont.default })
    : loadFontkitFont(diskFontPath);
  const otFont = loadOpentypeFont<NamedGlyphFont>(diskFontPath);

  for (const cat of categories) {
    for (const cell of cat.cells) {
      const expectedGid =
        cell.mode === 'name'
          ? glyphIndexFromPostScriptName(otFont, cell.key)
          : shapeFirstGlyphId(fkFont, cell.key, cat.features, cat.lang);
      if (expectedGid <= 0) continue;
      const check = isGridShapingFaithful(fkFont, cell, cat.lang, expectedGid);
      if (!check.ok) {
        const svg = buildFallbackSvgForGlyph(fkFont, expectedGid);
        if (svg) cell.fallbackSvg = svg;
      } else if (cell.fallbackSvg) {
        delete cell.fallbackSvg;
      }
    }
  }
}

function unwrapRawSubtable(
  lookupType: number,
  rawSt: Record<string, unknown>,
): { lookupType: number; subtable: Record<string, unknown> } {
  if (lookupType === 7 && rawSt.extension && typeof rawSt.lookupType === 'number') {
    return { lookupType: rawSt.lookupType, subtable: rawSt.extension as Record<string, unknown> };
  }
  return { lookupType, subtable: rawSt };
}

function hasUnicode(g: { unicode?: number; unicodes?: number[] } | null | undefined): boolean {
  if (!g) return false;
  return (typeof g.unicode === 'number' && g.unicode > 0) || Boolean(g.unicodes?.length);
}

export function auditGsubLookupOrder(otFont: OtGsubFont): GsubLookupOrderIssue[] {
  const gsub = otFont.tables?.gsub;
  const expandCoverage = otFont.substitution?.expandCoverage;
  if (!gsub?.lookups?.length || typeof expandCoverage !== 'function') return [];

  const lookupTags = new Map<number, Set<string>>();
  for (const f of gsub.features ?? []) {
    for (const li of f.feature?.lookupListIndexes ?? []) {
      let set = lookupTags.get(li);
      if (!set) {
        set = new Set();
        lookupTags.set(li, set);
      }
      set.add(f.tag);
    }
  }

  const semanticTags = (li: number): string[] =>
    [...(lookupTags.get(li) ?? [])].filter((t) => t.toLowerCase() !== 'aalt');

  const earliestProducer = new Map<number, { lookupIndex: number; tags: string[] }>();
  const recordProducer = (gid: number, lookupIndex: number, tags: string[]) => {
    if (gid <= 0 || tags.length === 0) return;
    const prev = earliestProducer.get(gid);
    if (!prev || lookupIndex < prev.lookupIndex) {
      earliestProducer.set(gid, { lookupIndex, tags });
    }
  };

  gsub.lookups.forEach((lookup, li) => {
    const tags = semanticTags(li);
    if (tags.length === 0) return;
    for (const rawSt of lookup.subtables ?? []) {
      const { lookupType, subtable } = unwrapRawSubtable(lookup.lookupType, rawSt);
      if (lookupType === 1) {
        const cov = expandCoverage.call(otFont.substitution, subtable.coverage);
        if (subtable.substFormat === 1 && typeof subtable.deltaGlyphId === 'number') {
          for (const g of cov) recordProducer(g + subtable.deltaGlyphId, li, tags);
        } else if (subtable.substFormat === 2 && Array.isArray(subtable.substitute)) {
          for (const to of subtable.substitute) {
            if (typeof to === 'number') recordProducer(to, li, tags);
          }
        }
      } else if (lookupType === 2 && Array.isArray(subtable.sequences)) {
        for (const seq of subtable.sequences as number[][]) {
          if (Array.isArray(seq)) for (const to of seq) recordProducer(to, li, tags);
        }
      } else if (lookupType === 3 && Array.isArray(subtable.alternateSets)) {
        for (const set of subtable.alternateSets as number[][]) {
          if (Array.isArray(set)) for (const to of set) recordProducer(to, li, tags);
        }
      } else if (lookupType === 4 && Array.isArray(subtable.ligatureSets)) {
        for (const set of subtable.ligatureSets as { ligGlyph?: number }[][]) {
          if (Array.isArray(set)) {
            for (const lig of set) {
              if (typeof lig?.ligGlyph === 'number') recordProducer(lig.ligGlyph, li, tags);
            }
          }
        }
      }
    }
  });

  const issues: GsubLookupOrderIssue[] = [];
  const seenIssues = new Set<string>();
  gsub.lookups.forEach((lookup, li) => {
    const ligTags = semanticTags(li);
    if (ligTags.length === 0) return;
    for (const rawSt of lookup.subtables ?? []) {
      const { lookupType, subtable } = unwrapRawSubtable(lookup.lookupType, rawSt);
      if (lookupType !== 4 || !Array.isArray(subtable.ligatureSets)) continue;
      const cov = expandCoverage.call(otFont.substitution, subtable.coverage);
      const ligSets = subtable.ligatureSets as { ligGlyph: number; components: number[] }[][];
      ligSets.forEach((set, j) => {
        if (!Array.isArray(set)) return;
        for (const lig of set) {
          if (!lig || typeof lig.ligGlyph !== 'number' || !Array.isArray(lig.components)) continue;
          const compIds = [cov[j]!, ...lig.components];
          for (const cid of compIds) {
            const compGlyph = otFont.glyphs.get(cid);
            if (!compGlyph || hasUnicode(compGlyph)) continue;
            const producer = earliestProducer.get(cid);
            if (producer && producer.lookupIndex > li) {
              const ligatureGlyphName = otFont.glyphs.get(lig.ligGlyph)?.name ?? String(lig.ligGlyph);
              const componentGlyphName = compGlyph.name ?? String(cid);
              const issueKey = `${String(li)}::${ligatureGlyphName}::${componentGlyphName}`;
              if (seenIssues.has(issueKey)) continue;
              seenIssues.add(issueKey);
              issues.push({
                ligatureLookupIndex: li,
                ligatureFeatureTags: ligTags,
                ligatureGlyphName,
                componentGlyphName,
                componentProducerLookupIndex: producer.lookupIndex,
                componentProducerTags: producer.tags,
              });
            }
          }
        }
      });
    }
  });

  return issues;
}
