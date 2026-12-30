/**
 * Collect output glyph IDs declared under a GSUB feature (lookup types 1-4, plus extension 7) and trace
 * unencoded outputs/components backward through GSUB to recover their Unicode input text and minimal
 * semantic feature tags. Node only (safe for pure JS usage with opentype.js fonts too).
 */
import { join } from 'node:path';
import { gridLabelForGlyphCell } from '../lib/glyph-grid-label';

type GsubFeatureRecord = {
  tag: string;
  feature?: { lookupListIndexes?: number[] };
};

type GsubTable = {
  features?: GsubFeatureRecord[];
  lookups: LookupTable[];
};

type LookupTable = {
  lookupType: number;
  subtables: Subtable[];
};

type Subtable =
  | SingleSubstSubtable
  | MultipleSubstSubtable
  | AlternateSubstSubtable
  | LigatureSubstSubtable
  | ContextSubstSubtable
  | ExtensionSubtable
  | Record<string, unknown>;

type SubstLookupRecord = {
  sequenceIndex?: number;
  lookupListIndex?: number;
};

type ContextRule = {
  lookupRecords?: SubstLookupRecord[];
};

type ContextSubstSubtable = {
  substFormat?: 1 | 2 | 3;
  lookupRecords?: SubstLookupRecord[];
  substLookupRecords?: SubstLookupRecord[];
  ruleSets?: (ContextRule[] | null | undefined)[];
  classSets?: (ContextRule[] | null | undefined)[];
  subRuleSets?: (ContextRule[] | null | undefined)[];
  subClassSets?: (ContextRule[] | null | undefined)[];
};

type SingleSubstSubtable = {
  substFormat: 1 | 2;
  coverage: CoverageTable;
  deltaGlyphId?: number;
  substitute?: number[];
};

type MultipleSubstSubtable = {
  substFormat: 1;
  coverage: CoverageTable;
  sequences: number[][];
};

type AlternateSubstSubtable = {
  substFormat: 1;
  coverage: CoverageTable;
  alternateSets: number[][];
};

type LigatureEntry = { ligGlyph: number; components: number[] };

type LigatureSubstSubtable = {
  substFormat: 1;
  coverage: CoverageTable;
  ligatureSets: LigatureEntry[][];
};

type ExtensionSubtable = {
  substFormat: 1;
  lookupType: number;
  extension: Subtable;
};

type CoverageTable =
  | { format: 1; glyphs: number[] }
  | { format: 2; ranges: { start: number; end: number }[] };

type FeatureTable = { lookupListIndexes: number[] };

type SubstitutionLayout = {
  getDefaultScriptName: () => string | undefined;
  getFeatureTable: (
    script: string,
    language: string,
    feature: string,
    create: boolean,
  ) => FeatureTable | undefined;
  expandCoverage: (c: CoverageTable) => number[];
};

export type FontGsub = {
  numGlyphs?: number;
  tables: { gsub?: GsubTable };
  substitution: SubstitutionLayout & {
    getLigatures?: (feature: string, script: string, language: string) => { sub: number[]; by: number }[] | undefined;
    getDefaultScriptName?: () => string | undefined;
  };
  glyphs: { get: (i: number) => { name?: string; unicode?: number; unicodes?: number[] } | undefined };
  glyphIndexToName?: (i: number) => string;
  nameToGlyphIndex?: (name: string) => number;
  charToGlyphIndex?: (char: string) => number;
};

export interface GsubGridCell {
  psName: string;
  gridLabel: string;
  requiredFeatures?: string[];
}

interface ReverseEdge {
  inputs: number[];
  featureTags: string[];
  lookupIndex: number;
  kind: 'single' | 'alt' | 'lig';
}

interface ReverseGsubIndex {
  nameToUnicode: Map<string, string>;
  gidToUnicode: Map<number, string>;
  lookupFeatureTags: Map<number, Set<string>>;
  reverseEdges: Map<number, ReverseEdge[]>;
}

const reverseGsubCache = new WeakMap<object, ReverseGsubIndex>();

function collectNestedLookupIndexes(st: Subtable): number[] {
  const ctx = st as ContextSubstSubtable;
  const out: number[] = [];
  const pushRecords = (recs: SubstLookupRecord[] | undefined) => {
    if (!Array.isArray(recs)) return;
    for (const r of recs) {
      if (typeof r?.lookupListIndex === 'number' && r.lookupListIndex >= 0) {
        out.push(r.lookupListIndex);
      }
    }
  };
  pushRecords(ctx.lookupRecords);
  pushRecords(ctx.substLookupRecords);
  for (const sets of [ctx.ruleSets, ctx.classSets, ctx.subRuleSets, ctx.subClassSets]) {
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!Array.isArray(set)) continue;
      for (const rule of set) pushRecords(rule?.lookupRecords);
    }
  }
  return out;
}

function inferredNumGlyphs(font: FontGsub): number {
  if (typeof font.numGlyphs === 'number' && font.numGlyphs > 0) return font.numGlyphs;
  const f = font as unknown as { cffEncoding?: { charset?: unknown[] }; glyphNames?: { names?: unknown[] } };
  if (Array.isArray(f.cffEncoding?.charset)) return f.cffEncoding.charset.length;
  if (Array.isArray(f.glyphNames?.names)) return f.glyphNames.names.length;
  return 0;
}

function getReverseGsubIndex(font: FontGsub): ReverseGsubIndex {
  const cached = reverseGsubCache.get(font);
  if (cached) return cached;

  const nameToUnicode = new Map<string, string>();
  const gidToUnicode = new Map<number, string>();
  const totalGlyphs = inferredNumGlyphs(font);
  for (let gid = 1; gid < totalGlyphs; gid += 1) {
    const g = font.glyphs.get(gid);
    if (!g) continue;
    const text = stringFromGlyphId(font, gid);
    if (text) {
      gidToUnicode.set(gid, text);
      if (g.name && !nameToUnicode.has(g.name)) nameToUnicode.set(g.name, text);
    }
  }

  const lookupFeatureTags = new Map<number, Set<string>>();
  const addLookupTag = (lookupIndex: number, tag: string): boolean => {
    let set = lookupFeatureTags.get(lookupIndex);
    if (!set) {
      set = new Set();
      lookupFeatureTags.set(lookupIndex, set);
    }
    if (set.has(tag)) return false;
    set.add(tag);
    return true;
  };

  const gsub = font.tables.gsub;
  if (gsub?.features?.length) {
    for (const rec of gsub.features) {
      const tag = rec?.tag;
      const indexes = rec?.feature?.lookupListIndexes;
      if (!tag || !Array.isArray(indexes)) continue;
      for (const li of indexes) {
        if (typeof li === 'number' && li >= 0) addLookupTag(li, tag);
      }
    }
  }

  if (gsub?.lookups?.length) {
    const nestedByLookup = new Map<number, number[]>();
    gsub.lookups.forEach((lookup, li) => {
      if (!lookup?.subtables?.length) return;
      const children = new Set<number>();
      for (const rawSt of lookup.subtables) {
        const { lookupType, subtable } = unwrapSubtable(lookup, rawSt);
        if (lookupType === 5 || lookupType === 6) {
          for (const child of collectNestedLookupIndexes(subtable)) children.add(child);
        }
      }
      if (children.size > 0) nestedByLookup.set(li, [...children]);
    });

    let changed = true;
    let passes = 0;
    while (changed && passes < 8) {
      changed = false;
      passes += 1;
      for (const [parentIdx, children] of nestedByLookup) {
        const parentTags = lookupFeatureTags.get(parentIdx);
        if (!parentTags?.size) continue;
        for (const childIdx of children) {
          for (const tag of parentTags) {
            if (addLookupTag(childIdx, tag)) changed = true;
          }
        }
      }
    }
  }

  const reverseEdges = new Map<number, ReverseEdge[]>();
  const addEdge = (target: number, edge: ReverseEdge) => {
    if (target <= 0 || edge.inputs.some((g) => g <= 0)) return;
    let list = reverseEdges.get(target);
    if (!list) {
      list = [];
      reverseEdges.set(target, list);
    }
    list.push(edge);
  };

  if (gsub?.lookups?.length && font.substitution) {
    const layout = font.substitution;
    gsub.lookups.forEach((lookup, lookupIndex) => {
      if (!lookup?.subtables?.length) return;
      const featureTags = [...(lookupFeatureTags.get(lookupIndex) ?? [])];
      for (const rawSt of lookup.subtables) {
        const { lookupType, subtable } = unwrapSubtable(lookup, rawSt);
        if (lookupType === 1) {
          const s = subtable as SingleSubstSubtable;
          const cov = expandCoverage(layout, s.coverage);
          if (s.substFormat === 1 && s.deltaGlyphId != null) {
            for (const g of cov) {
              addEdge(g + s.deltaGlyphId, { inputs: [g], featureTags, lookupIndex, kind: 'single' });
            }
          } else if (s.substFormat === 2 && s.substitute) {
            for (let j = 0; j < cov.length; j += 1) {
              const to = s.substitute[j];
              if (typeof to === 'number') {
                addEdge(to, { inputs: [cov[j]!], featureTags, lookupIndex, kind: 'single' });
              }
            }
          }
        } else if (lookupType === 3) {
          const s = subtable as AlternateSubstSubtable;
          const cov = expandCoverage(layout, s.coverage);
          for (let j = 0; j < cov.length; j += 1) {
            const set = s.alternateSets[j];
            if (!set) continue;
            for (const to of set) {
              addEdge(to, { inputs: [cov[j]!], featureTags, lookupIndex, kind: 'alt' });
            }
          }
        } else if (lookupType === 4) {
          const s = subtable as LigatureSubstSubtable;
          const cov = expandCoverage(layout, s.coverage);
          for (let j = 0; j < cov.length; j += 1) {
            const ligSet = s.ligatureSets[j];
            if (!ligSet) continue;
            for (const lig of ligSet) {
              if (lig?.ligGlyph != null && Array.isArray(lig.components)) {
                addEdge(lig.ligGlyph, {
                  inputs: [cov[j]!, ...lig.components],
                  featureTags,
                  lookupIndex,
                  kind: 'lig',
                });
              }
            }
          }
        }
      }
    });
  }

  const index: ReverseGsubIndex = { nameToUnicode, gidToUnicode, lookupFeatureTags, reverseEdges };
  reverseGsubCache.set(font, index);
  return index;
}

const MAX_REVERSE_GSUB_DEPTH = 6;
const EDGE_KIND_RANK: Readonly<Record<ReverseEdge['kind'], number>> = { single: 0, alt: 1, lig: 2 };

function semanticTagsOf(edge: ReverseEdge): string[] {
  return edge.featureTags.filter((t) => t.toLowerCase() !== 'aalt');
}

function rankReverseEdges(
  edges: readonly ReverseEdge[],
  preferredTags: ReadonlySet<string> | undefined,
  depth: number,
): ReverseEdge[] {
  const prefLower = preferredTags ? new Set([...preferredTags].map((t) => t.toLowerCase())) : null;
  return [...edges].sort((a, b) => {
    const aSem = semanticTagsOf(a);
    const bSem = semanticTagsOf(b);
    const aHasSem = aSem.length > 0 ? 0 : 1;
    const bHasSem = bSem.length > 0 ? 0 : 1;
    if (aHasSem !== bHasSem) return aHasSem - bHasSem;

    if (prefLower && prefLower.size > 0) {
      const aPref = aSem.some((t) => prefLower.has(t.toLowerCase())) ? 0 : 1;
      const bPref = bSem.some((t) => prefLower.has(t.toLowerCase())) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
    }

    if (depth > 0) {
      const kindDiff = EDGE_KIND_RANK[a.kind] - EDGE_KIND_RANK[b.kind];
      if (kindDiff !== 0) return kindDiff;
    } else if (a.kind !== b.kind) {
      const rootRank = { lig: 0, single: 1, alt: 2 } as const;
      return rootRank[a.kind] - rootRank[b.kind];
    }

    return a.lookupIndex - b.lookupIndex;
  });
}

function mergeOrderedTags(preferred: ReadonlySet<string> | undefined, found: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (t: string) => {
    const norm = t.trim().toLowerCase();
    if (!norm || norm === 'aalt' || seen.has(norm)) return;
    seen.add(norm);
    out.push(norm);
  };
  if (preferred) {
    for (const p of preferred) {
      if (found.some((f) => f.toLowerCase() === p.toLowerCase())) push(p);
    }
  }
  for (const f of found) push(f);
  return out;
}

export function resolveGlyphInputFromGsub(
  font: FontGsub,
  gid: number,
  preferredTags?: ReadonlySet<string>,
): { text: string; features: string[] } | null {
  const index = getReverseGsubIndex(font);

  const trace = (
    currentGid: number,
    depth: number,
    visited: Set<number>,
  ): { text: string; features: string[] } | null => {
    if (depth > 0) {
      const uni = index.gidToUnicode.get(currentGid) ?? stringFromGlyphId(font, currentGid);
      if (uni) return { text: uni, features: [] };
    }
    if (depth >= MAX_REVERSE_GSUB_DEPTH || visited.has(currentGid)) return null;
    const rawEdges = index.reverseEdges.get(currentGid);
    if (!rawEdges?.length) return null;

    visited.add(currentGid);
    const ranked = rankReverseEdges(rawEdges, preferredTags, depth);
    try {
      for (const edge of ranked) {
        const edgeTags = semanticTagsOf(edge);
        const parts: string[] = [];
        const collected: string[] = [...edgeTags];
        let ok = true;
        for (const inp of edge.inputs) {
          const sub = trace(inp, depth + 1, visited);
          if (!sub?.text) {
            ok = false;
            break;
          }
          parts.push(sub.text);
          collected.push(...sub.features);
        }
        if (ok && parts.length > 0) {
          return {
            text: parts.join(''),
            features: mergeOrderedTags(preferredTags, collected),
          };
        }
      }
      return null;
    } finally {
      visited.delete(currentGid);
    }
  };

  return trace(gid, 0, new Set());
}

function expandCoverage(layout: SubstitutionLayout, c: CoverageTable): number[] {
  return layout.expandCoverage(c);
}

function unwrapSubtable(lookup: LookupTable, st: Subtable): { lookupType: number; subtable: Subtable } {
  if (lookup.lookupType === 7) {
    const ext = st as ExtensionSubtable;
    if (ext.extension && typeof ext.lookupType === 'number') {
      return { lookupType: ext.lookupType, subtable: ext.extension };
    }
  }
  return { lookupType: lookup.lookupType, subtable: st };
}

function addSingleOutputs(layout: SubstitutionLayout, st: Subtable, into: Set<number>): void {
  const s = st as SingleSubstSubtable;
  const glyphs = expandCoverage(layout, s.coverage);
  if (s.substFormat === 1 && s.deltaGlyphId != null) {
    for (const g of glyphs) into.add(g + s.deltaGlyphId);
  } else if (s.substFormat === 2 && s.substitute) {
    for (const by of s.substitute) into.add(by);
  }
}

function addMultipleOutputs(layout: SubstitutionLayout, st: Subtable, into: Set<number>): void {
  const s = st as MultipleSubstSubtable;
  const glyphs = expandCoverage(layout, s.coverage);
  for (let j = 0; j < glyphs.length; j += 1) {
    const seq = s.sequences[j];
    if (!seq) continue;
    for (const gid of seq) into.add(gid);
  }
}

function addAlternateOutputs(layout: SubstitutionLayout, st: Subtable, into: Set<number>): void {
  const s = st as AlternateSubstSubtable;
  const glyphs = expandCoverage(layout, s.coverage);
  for (let j = 0; j < glyphs.length; j += 1) {
    const set = s.alternateSets[j];
    if (!set) continue;
    for (const gid of set) into.add(gid);
  }
}

function addLigatureOutputs(layout: SubstitutionLayout, st: Subtable, into: Set<number>): void {
  const s = st as LigatureSubstSubtable;
  const glyphs = expandCoverage(layout, s.coverage);
  for (let j = 0; j < glyphs.length; j += 1) {
    const ligSet = s.ligatureSets[j];
    if (!ligSet) continue;
    for (const lig of ligSet) {
      if (lig?.ligGlyph != null) into.add(lig.ligGlyph);
    }
  }
}

export function applySingleSubstForFeature(
  font: FontGsub,
  glyphId: number,
  featureTag: string,
  script?: string,
  language = 'dflt',
): number {
  const gsub = font.tables.gsub;
  if (!gsub?.lookups?.length || !font.substitution) return glyphId;

  const layout = font.substitution;
  const scr = script ?? layout.getDefaultScriptName() ?? 'DFLT';
  const feat = layout.getFeatureTable(scr, language, featureTag, false);
  if (!feat?.lookupListIndexes?.length) return glyphId;

  let g = glyphId;
  for (const lookupIndex of feat.lookupListIndexes) {
    const lookup = gsub.lookups[lookupIndex];
    if (!lookup?.subtables?.length) continue;
    for (const rawSt of lookup.subtables) {
      const { lookupType, subtable } = unwrapSubtable(lookup, rawSt);
      if (lookupType !== 1) continue;
      const s = subtable as SingleSubstSubtable;
      const covGlyphs = expandCoverage(layout, s.coverage);
      const pos = covGlyphs.indexOf(g);
      if (pos < 0) continue;
      if (s.substFormat === 1 && s.deltaGlyphId != null) {
        g = g + s.deltaGlyphId;
      } else if (s.substFormat === 2 && s.substitute) {
        const to = s.substitute[pos];
        if (typeof to === 'number' && to > 0) g = to;
      }
      break;
    }
  }
  return g;
}

export function collectOutputGlyphIndicesForFeature(
  font: FontGsub,
  featureTag: string,
  script?: string,
  language = 'dflt',
): number[] {
  const gsub = font.tables.gsub;
  if (!gsub?.lookups?.length || !font.substitution) return [];

  const layout = font.substitution;
  const scr = script ?? layout.getDefaultScriptName() ?? 'DFLT';
  const feat = layout.getFeatureTable(scr, language, featureTag, false);
  if (!feat?.lookupListIndexes?.length) return [];

  const ids = new Set<number>();
  for (const lookupIndex of feat.lookupListIndexes) {
    const lookup = gsub.lookups[lookupIndex];
    if (!lookup?.subtables?.length) continue;
    for (const rawSt of lookup.subtables) {
      const { lookupType, subtable } = unwrapSubtable(lookup, rawSt);
      switch (lookupType) {
        case 1:
          addSingleOutputs(layout, subtable, ids);
          break;
        case 2:
          addMultipleOutputs(layout, subtable, ids);
          break;
        case 3:
          addAlternateOutputs(layout, subtable, ids);
          break;
        case 4:
          addLigatureOutputs(layout, subtable, ids);
          break;
        default:
          break;
      }
    }
  }

  return [...ids].filter((id) => id > 0).sort((a, b) => a - b);
}

function uniqueScriptList(script: string | undefined, font: FontGsub): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string | undefined) => {
    if (!s || seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  push(script);
  push(font.substitution.getDefaultScriptName?.());
  push('DFLT');
  push('latn');
  return out;
}

export function stringFromGlyphId(font: FontGsub, gid: number): string {
  const g = font.glyphs.get(gid);
  if (!g) return '';
  if (typeof g.unicode === 'number' && g.unicode > 0) {
    return String.fromCodePoint(g.unicode);
  }
  if (g.unicodes?.length) {
    return g.unicodes.map((cp) => String.fromCodePoint(cp)).join('');
  }
  return '';
}

const STYLISTIC_GRID_SUFFIX_RE = /^(.+)\.(cv\d{2}|ss\d{2}|swsh|salt|rand)$/iu;
const LONGS_DISPLAY = '\u017F';

export function gridLabelFromUnderscoreBasename(base: string, font?: FontGsub): string | null {
  if (!base.includes('_')) return null;
  const tokens = base.split('_').filter(Boolean);
  if (tokens.length < 2) return null;
  const nameToUnicode = font ? getReverseGsubIndex(font).nameToUnicode : null;
  const parts: string[] = [];
  for (const t of tokens) {
    if (t === 'longs') parts.push(LONGS_DISPLAY);
    else if (t.length === 1) parts.push(t);
    else if (nameToUnicode?.has(t)) parts.push(nameToUnicode.get(t)!);
    else {
      const decoded = gridLabelForGlyphCell(t);
      if (decoded !== t) parts.push(decoded);
      else return null;
    }
  }
  return parts.join('');
}

export function gridDisplayLabelFromStylisticGlyphName(psName: string): string | null {
  const m = STYLISTIC_GRID_SUFFIX_RE.exec(psName);
  if (!m?.[1]) return null;
  const base = m[1];
  if (base.includes('_')) return gridLabelFromUnderscoreBasename(base);
  if (base.includes('.') || base.length !== 1) return null;
  return gridLabelForGlyphCell(base);
}

export function glyphGridCellsFromGsubFeatures(
  font: FontGsub,
  featureTags: readonly string[],
  script?: string,
  language = 'dflt',
): GsubGridCell[] {
  const scrList = uniqueScriptList(script, font);
  const preferredTagSet = new Set(featureTags.map((t) => t.toLowerCase()));
  const ligOutToSub = new Map<number, number[]>();

  const getLig = font.substitution.getLigatures;
  if (typeof getLig === 'function') {
    for (const tag of featureTags) {
      for (const scr of scrList) {
        const list = getLig.call(font.substitution, tag, scr, language);
        if (!list?.length) continue;
        for (const entry of list) {
          if (!entry || !Array.isArray(entry.sub) || entry.sub.length < 2) continue;
          const by = entry.by;
          if (typeof by !== 'number' || by < 1) continue;
          if (!ligOutToSub.has(by)) {
            ligOutToSub.set(by, [...entry.sub]);
          }
        }
      }
    }
  }

  const allIds = new Set<number>();
  for (const tag of featureTags) {
    for (const id of collectOutputGlyphIndicesForFeature(font, tag, script, language)) {
      allIds.add(id);
    }
  }

  const seenPs = new Set<string>();
  const rows: GsubGridCell[] = [];

  for (const gid of [...allIds].sort((a, b) => a - b)) {
    const g = font.glyphs.get(gid);
    const psName = g?.name;
    if (!psName) continue;
    const lower = psName.toLowerCase();
    if (lower === '.notdef' || lower === '.null') continue;
    if (seenPs.has(psName)) continue;
    seenPs.add(psName);

    const reversed = resolveGlyphInputFromGsub(font, gid, preferredTagSet);
    const sub = ligOutToSub.get(gid);
    let gridLabel = reversed?.text ?? '';
    const requiredFeatures = reversed?.features.length ? reversed.features : undefined;

    if (!gridLabel && sub?.length) {
      const parts = sub.map((id) => stringFromGlyphId(font, id));
      gridLabel = parts.join('');
      if (parts.some((p) => p === '')) {
        const styled = STYLISTIC_GRID_SUFFIX_RE.exec(psName);
        const base = styled?.[1] ?? null;
        if (base?.includes('_')) {
          const fromNamed = gridLabelFromUnderscoreBasename(base, font);
          if (fromNamed) gridLabel = fromNamed;
        }
      }
    }
    if (!gridLabel) {
      gridLabel = stringFromGlyphId(font, gid);
    }
    if (!gridLabel || gridLabel === psName) {
      const styled = gridDisplayLabelFromStylisticGlyphName(psName);
      if (styled) gridLabel = styled;
    }
    if (!gridLabel) {
      const styled = STYLISTIC_GRID_SUFFIX_RE.exec(psName);
      const base = styled?.[1] ?? null;
      if (base?.includes('_')) {
        const fromNamed = gridLabelFromUnderscoreBasename(base, font);
        if (fromNamed) gridLabel = fromNamed;
      }
    }
    if (!gridLabel) gridLabel = psName;
    rows.push(requiredFeatures ? { psName, gridLabel, requiredFeatures } : { psName, gridLabel });
  }

  rows.sort((a, b) => a.psName.localeCompare(b.psName));
  return rows;
}

export function glyphGridCellsFromSeededGsubChain(
  font: FontGsub,
  featureTagsOrdered: readonly string[],
  seed: string,
  script?: string,
  language = 'dflt',
): { psName: string; gridLabel: string }[] {
  const charToGlyph = font.charToGlyphIndex;
  if (typeof charToGlyph !== 'function') return [];

  const rows: { psName: string; gridLabel: string }[] = [];
  for (const gridLabel of Array.from(seed)) {
    if (gridLabel === '\n' || gridLabel === '\r') continue;
    let gid = charToGlyph.call(font, gridLabel);
    if (typeof gid !== 'number' || gid < 1) continue;

    for (const tag of featureTagsOrdered) {
      gid = applySingleSubstForFeature(font, gid, tag, script, language);
    }

    const g = font.glyphs.get(gid);
    const psName = g?.name;
    if (!psName) continue;
    const lower = psName.toLowerCase();
    if (lower === '.notdef' || lower === '.null') continue;
    rows.push({ psName, gridLabel });
  }

  return rows;
}

export function glyphNamesForGsubFeatures(
  font: FontGsub,
  featureTags: readonly string[],
  script?: string,
  language?: string,
): string[] {
  return glyphGridCellsFromGsubFeatures(font, featureTags, script, language).map((c) => c.psName);
}

export function resolvePublicFontFilePath(fontUrl: string, cwd = process.cwd()): string | null {
  if (!fontUrl.startsWith('/')) return null;
  return join(cwd, 'public', fontUrl.replace(/^\/+/, ''));
}
