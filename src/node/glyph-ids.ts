/**
 * Build-time glyph-id table for variable-font glyph inspectors (Node only).
 * Supports explicit face disk paths and multi-axis `fvar` / `FeatureVariations` breakpoints.
 */
import { existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { glyphIndexFromPostScriptName, type NamedGlyphFont } from '../lib/glyph-name-index';
import type { GlyphCategory, GlyphVariableFont } from '../lib/glyph-inspector-model';
import { glyphInspectorFeatureBooleanMap } from '../lib/opentype-feature-settings';
import { loadFontkitFont, loadFontkitVariation, loadOpentypeFont, type Font } from './fontkit-font';
import { openTypeLanguageTag } from './word-width';

export interface GlyphIdTable {
  faces: string[];
  /** `gids[face][category][cell]` — glyph id at default axis coordinates (-1 = unresolved). */
  gids: number[][][];
  /** Axis-dependent cells: `"category:cell"` -> face index -> ascending `[axisFrom, gid]` breakpoints. */
  variants: Record<string, Record<string, [number, number][]>>;
}

const AXIS_SAMPLE_STEP = 25;

interface FontkitFeatureVariations {
  GSUB?: {
    featureVariations?: {
      featureVariationRecords?: Array<{
        conditionSet?: {
          conditionTable?: Array<{
            version?: number;
            axisIndex?: number;
            filterRangeMinValue?: number;
            filterRangeMaxValue?: number;
          }>;
        };
      }>;
    };
  };
  fvar?: { axis?: Array<{ axisTag?: string; defaultValue?: number }> };
  _variationProcessor?: { normalizeCoords?: (coords: number[]) => number[] };
}

export function featureVariationRegimes(font: Font, axisTag: string, min: number, max: number): number[] | null {
  const lo = Math.round(min);
  const hi = Math.round(max);
  if (hi < lo) return null;

  const fk = font as unknown as FontkitFeatureVariations;
  const records = fk.GSUB?.featureVariations?.featureVariationRecords;
  if (!records || records.length === 0) return [lo];

  const fvarAxis = fk.fvar?.axis;
  const normalizeCoords = fk._variationProcessor?.normalizeCoords;
  if (!Array.isArray(fvarAxis) || typeof normalizeCoords !== 'function') return null;

  const axisIndex = fvarAxis.findIndex((a) => a.axisTag === axisTag);
  if (axisIndex < 0) return null;

  for (const rec of records) {
    for (const cond of rec?.conditionSet?.conditionTable ?? []) {
      if (
        cond?.version !== 1 ||
        typeof cond.axisIndex !== 'number' ||
        typeof cond.filterRangeMinValue !== 'number' ||
        typeof cond.filterRangeMaxValue !== 'number'
      ) {
        return null;
      }
    }
  }

  const coords = fvarAxis.map((a) => a.defaultValue ?? 0);
  const regimes: number[] = [];
  let prevMatched = Number.NaN;

  for (let w = lo; w <= hi; w += 1) {
    coords[axisIndex] = w;
    const norm = normalizeCoords.call(fk._variationProcessor, coords);
    let matched = -1;
    for (let r = 0; r < records.length; r += 1) {
      const conds = records[r]?.conditionSet?.conditionTable ?? [];
      let allMatch = true;
      for (const cond of conds) {
        const val = norm[cond.axisIndex!]!;
        if (val < cond.filterRangeMinValue! || val > cond.filterRangeMaxValue!) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        matched = r;
        break;
      }
    }
    if (matched !== prevMatched) {
      regimes.push(w);
      prevMatched = matched;
    }
  }

  return regimes.length > 0 ? regimes : [lo];
}

export function shapeFirstGlyphId(font: Font, text: string, featureStr: string, language?: string): number {
  if (!text) return -1;
  const userFeatures = glyphInspectorFeatureBooleanMap(featureStr);
  const lang = (language || '').trim();
  const otLang =
    openTypeLanguageTag(lang) ??
    (lang.length >= 2 && lang.length <= 4 && lang === lang.toUpperCase() ? lang.padEnd(4, ' ') : undefined);
  try {
    const run = font.layout(text, userFeatures, undefined, otLang);
    if (
      run.glyphs.length > 1 &&
      [...text].length === 1 &&
      (!userFeatures || Object.keys(userFeatures).length === 0) &&
      !otLang &&
      typeof font.glyphForCodePoint === 'function'
    ) {
      const cp = text.codePointAt(0);
      const direct = cp != null ? font.glyphForCodePoint(cp) : null;
      if (direct && direct.id > 0 && (direct.path?.commands?.length ?? 0) > 0) {
        return direct.id;
      }
    }
    return run.glyphs[0]?.id ?? -1;
  } catch {
    return -1;
  }
}

export function glyphIdStepsAlongAxis(
  gidAt: (axisValue: number) => number,
  min: number,
  max: number,
  step = AXIS_SAMPLE_STEP,
): [number, number][] {
  const lo = Math.round(min);
  const hi = Math.round(max);
  const samples: number[] = [];
  for (let w = lo; w < hi; w += step) samples.push(w);
  samples.push(hi);

  const steps: [number, number][] = [[lo, gidAt(lo)]];
  for (let i = 1; i < samples.length; i += 1) {
    let left = samples[i - 1]!;
    const right = samples[i]!;
    for (;;) {
      const current = steps[steps.length - 1]![1];
      if (gidAt(right) === current) break;
      let a = left;
      let b = right;
      while (b - a > 1) {
        const mid = Math.floor((a + b) / 2);
        if (gidAt(mid) === current) a = mid;
        else b = mid;
      }
      steps.push([b, gidAt(b)]);
      left = b;
    }
  }
  return steps;
}

const tableCache = new Map<string, GlyphIdTable | null>();

function fileStamp(filePath: string): string {
  const st = statSync(filePath);
  return `${filePath}:${String(st.size)}:${String(Math.floor(st.mtimeMs))}`;
}

function cellsSignature(categories: readonly GlyphCategory[]): string {
  const h = createHash('sha1');
  for (const c of categories) {
    h.update(`${c.name}\u0001${c.features}\u0001${c.lang ?? ''}\u0002`);
    for (const cell of c.cells) h.update(`${cell.mode}${cell.key}\u0000`);
  }
  return h.digest('hex');
}

export interface FaceDiskEntry {
  /** Label/ID or served URL recorded in `table.faces`. */
  id: string;
  diskPath: string;
}

/**
 * Computes a glyph-id table from explicit local disk font entries (no host-site asset registry).
 */
export function resolveGlyphIdTableFromDisk(
  categories: readonly GlyphCategory[],
  faces: readonly FaceDiskEntry[],
  variableFont: Pick<GlyphVariableFont, 'axis' | 'min' | 'max' | 'default' | 'axes'>,
): GlyphIdTable | null {
  const usable = faces.filter((f) => Boolean(f.diskPath) && existsSync(f.diskPath));
  if (usable.length === 0) return null;

  const baseCoords: Record<string, number> = {};
  if (Array.isArray(variableFont.axes)) {
    for (const a of variableFont.axes) baseCoords[a.tag] = a.default;
  }
  baseCoords[variableFont.axis] = variableFont.default;

  const cacheKey = [
    ...usable.map((f) => fileStamp(f.diskPath)),
    `${variableFont.axis}:${String(variableFont.min)}:${String(variableFont.max)}:${String(variableFont.default)}`,
    JSON.stringify(baseCoords),
    cellsSignature(categories),
  ].join('|');
  const hit = tableCache.get(cacheKey);
  if (hit !== undefined) return hit;

  const table: GlyphIdTable = { faces: usable.map((f) => f.id), gids: [], variants: {} };

  usable.forEach((face, faceIndex) => {
    const otFont = loadOpentypeFont<NamedGlyphFont>(face.diskPath);
    const fkBase = loadFontkitFont(face.diskPath);
    const regimes = featureVariationRegimes(fkBase, variableFont.axis, variableFont.min, variableFont.max);
    const instanceAt = (w: number): Font =>
      loadFontkitVariation(face.diskPath, { ...baseCoords, [variableFont.axis]: w });
    const stepsMemo = new Map<string, [number, number][]>();
    const defaultAxis = Math.round(variableFont.default);

    const perCategory = categories.map((cat, ci) =>
      cat.cells.map((cell, i) => {
        if (cell.mode === 'name') {
          const idx = glyphIndexFromPostScriptName(otFont, cell.key);
          return idx >= 1 ? idx : -1;
        }
        const memoKey = `${cell.key}\u0000${cat.features}\u0000${cat.lang ?? ''}`;
        let steps = stepsMemo.get(memoKey);
        if (!steps) {
          if (regimes) {
            steps = [];
            for (const w of regimes) {
              const gid = shapeFirstGlyphId(instanceAt(w), cell.key, cat.features, cat.lang);
              if (steps.length === 0 || steps[steps.length - 1]![1] !== gid) {
                steps.push([w, gid]);
              }
            }
          } else {
            steps = glyphIdStepsAlongAxis(
              (w) => shapeFirstGlyphId(instanceAt(w), cell.key, cat.features, cat.lang),
              variableFont.min,
              variableFont.max,
            );
          }
          stepsMemo.set(memoKey, steps);
        }
        if (steps.length > 1) {
          const key = `${String(ci)}:${String(i)}`;
          (table.variants[key] ??= {})[String(faceIndex)] = steps;
        }
        let gid = steps[0]![1];
        for (const [from, g] of steps) if (from <= defaultAxis) gid = g;
        return gid;
      }),
    );
    table.gids.push(perCategory);
  });

  tableCache.set(cacheKey, table);
  return table;
}
