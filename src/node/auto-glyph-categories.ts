/**
 * Zero-config build-time glyph category builder (Node only).
 * Groups `cmap` codepoints into clean Unicode blocks and optionally appends GSUB feature rows
 * when callers do not author custom categories.
 */
import { existsSync } from 'node:fs';
import { makeGlyphCategory, type GlyphCategory } from '../lib/glyph-inspector-model';
import { loadFontkitFont, loadOpentypeFont } from './fontkit-font';
import { glyphGridCellsFromGsubFeatures, type FontGsub } from './gsub-enumerate';

export interface AutoGlyphCategoriesOptions {
  /** Maximum number of glyphs kept per auto-generated Unicode block (default `256`). */
  maxPerBlock?: number;
  /** Append GSUB feature output rows (`smcp`, `liga`, `dlig`, `ss01..ss20`, `cv01..cv99`, etc.). */
  includeGsub?: boolean;
  /** Optional explicit list of GSUB tags to include when `includeGsub` is true. */
  gsubTags?: readonly string[];
}

const DEFAULT_AUTO_GSUB_TAGS = [
  'smcp',
  'liga',
  'dlig',
  'hlig',
  'swsh',
  'onum',
  'lnum',
  'tnum',
  'zero',
  'frac',
  'sups',
  'subs',
  'ordn',
  'sinf',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'cv01',
  'cv02',
  'cv03',
  'cv04',
] as const;

interface BlockRule {
  name: string;
  match: (cp: number) => boolean;
}

const BLOCK_RULES: readonly BlockRule[] = [
  { name: 'Uppercase', match: (cp) => cp >= 0x41 && cp <= 0x5a },
  { name: 'Lowercase', match: (cp) => cp >= 0x61 && cp <= 0x7a },
  { name: 'Figures', match: (cp) => cp >= 0x30 && cp <= 0x39 },
  {
    name: 'Punctuation & Symbols',
    match: (cp) =>
      (cp >= 0x21 && cp <= 0x2f) ||
      (cp >= 0x3a && cp <= 0x40) ||
      (cp >= 0x5b && cp <= 0x60) ||
      (cp >= 0x7b && cp <= 0x7e) ||
      (cp >= 0xa1 && cp <= 0xbf) ||
      (cp >= 0x2000 && cp <= 0x206f) ||
      (cp >= 0x20a0 && cp <= 0x20cf) ||
      (cp >= 0x2190 && cp <= 0x22ff),
  },
  {
    name: 'Latin Extended',
    match: (cp) => (cp >= 0xc0 && cp <= 0x24f) || (cp >= 0x1e00 && cp <= 0x1eff),
  },
  { name: 'Greek', match: (cp) => cp >= 0x370 && cp <= 0x3ff },
  { name: 'Cyrillic', match: (cp) => (cp >= 0x400 && cp <= 0x4ff) || (cp >= 0x500 && cp <= 0x52f) },
  { name: 'Arabic', match: (cp) => cp >= 0x600 && cp <= 0x6ff },
  { name: 'Hebrew', match: (cp) => cp >= 0x590 && cp <= 0x5ff },
  { name: 'CJK', match: (cp) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3000 && cp <= 0x30ff) },
  { name: 'Other', match: (cp) => cp > 0x20 },
];

export function buildAutoGlyphCategories(
  diskPath: string,
  options?: AutoGlyphCategoriesOptions,
): GlyphCategory[] {
  if (!diskPath || !existsSync(diskPath)) return [];
  const maxPerBlock = options?.maxPerBlock ?? 256;
  const fk = loadFontkitFont(diskPath);
  const codepoints = [...(fk.characterSet ?? [])].sort((a, b) => a - b);

  const buckets = new Map<string, string[]>();
  for (const cp of codepoints) {
    if (cp <= 0x20 || (cp >= 0x7f && cp <= 0xa0)) continue;
    const rule = BLOCK_RULES.find((r) => r.match(cp));
    if (!rule) continue;
    const list = buckets.get(rule.name) ?? [];
    if (list.length >= maxPerBlock) continue;
    list.push(String.fromCodePoint(cp));
    buckets.set(rule.name, list);
  }

  const categories: GlyphCategory[] = [];
  for (const rule of BLOCK_RULES) {
    const chars = buckets.get(rule.name);
    if (!chars || chars.length === 0) continue;
    categories.push(
      makeGlyphCategory(
        { name: rule.name, features: '', nameCells: false },
        chars.map((ch) => ({ key: ch, label: ch })),
      ),
    );
  }

  if (options?.includeGsub !== false) {
    try {
      const ot = loadOpentypeFont<FontGsub>(diskPath);
      const tags = options?.gsubTags ?? DEFAULT_AUTO_GSUB_TAGS;
      const gsubFeatures = new Set((ot.tables?.gsub?.features ?? []).map((f) => f.tag.toLowerCase()));
      for (const tag of tags) {
        if (!gsubFeatures.has(tag.toLowerCase())) continue;
        const cells = glyphGridCellsFromGsubFeatures(ot, [tag]);
        if (cells.length === 0) continue;
        const limited = cells.slice(0, maxPerBlock);
        categories.push(
          makeGlyphCategory(
            { name: tag.toUpperCase(), features: `"${tag}" 1`, nameCells: true },
            limited.map((c) => ({ key: c.psName, label: c.gridLabel })),
          ),
        );
      }
    } catch {
      /* Ignore GSUB expansion errors in zero-config mode; Unicode blocks remain usable. */
    }
  }

  return categories;
}
