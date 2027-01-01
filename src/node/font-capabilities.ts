/**
 * Standalone build-time font capability extractor (Node only).
 * Reads OpenType feature groups, `locl` language tags, `fvar` variation axes (all axes, not just `wght`),
 * and named instances straight from font binaries via `fontkit`.
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { OPENTYPE_FEATURES } from '../data/opentype-features';
import type { SpecimenFeatureGroup, SpecimenFeatureOption } from '../lib/specimen-presets';
import type { VariableAxisConfig } from '../types/font-source';
import { loadFontkitFont } from './fontkit-font';
import { readFontFeatureUiNames } from './opentype-feature-names';

export interface SpecimenLoclLanguage {
  lang: string;
  code: string;
  labelEn: string;
  labelZh: string;
}

export interface FontNamedInstance {
  name: string;
  coordinates: Record<string, number>;
}

export interface InspectedFontCapabilities {
  featureGroups: SpecimenFeatureGroup[] | null;
  loclLanguages: SpecimenLoclLanguage[];
  variationAxes: VariableAxisConfig[];
  namedInstances: FontNamedInstance[];
  isVariable: boolean;
}

const GROUP_ORDER = ['Case', 'Ligatures', 'Figures', 'Stylistic Sets', 'Alternates', 'Scripts'] as const;
type GroupName = (typeof GROUP_ORDER)[number];

const GROUP_TAGS: Readonly<Record<Exclude<GroupName, 'Stylistic Sets' | 'Alternates'>, readonly string[]>> = {
  Case: ['smcp', 'c2sc', 'pcap', 'c2pc', 'unic', 'titl', 'case'],
  Ligatures: ['liga', 'dlig', 'hlig', 'calt'],
  Figures: ['lnum', 'onum', 'pnum', 'tnum', 'zero', 'frac', 'afrc', 'ordn'],
  Scripts: ['sups', 'subs', 'sinf'],
};

const ALTERNATES_ORDER = [
  'cv01',
  'cv02',
  'cv03',
  'cv04',
  'swsh',
  'fwid',
  'pwid',
  'hwid',
  'twid',
  'qwid',
  'jp78',
  'jp83',
  'jp90',
  'jp04',
  'smpl',
  'trad',
  'hojo',
  'nlck',
] as const;

const LOCL_TAG_MAP: Readonly<Record<string, SpecimenLoclLanguage>> = {
  PLK: { lang: 'pl', code: 'PL', labelEn: 'Polish', labelZh: '波兰语' },
  ROM: { lang: 'ro', code: 'RO', labelEn: 'Romanian', labelZh: '罗马尼亚语' },
  MOL: { lang: 'ro', code: 'RO', labelEn: 'Romanian', labelZh: '罗马尼亚语' },
  CAT: { lang: 'ca', code: 'CA', labelEn: 'Catalan', labelZh: '加泰罗尼亚语' },
  NLD: { lang: 'nl', code: 'NL', labelEn: 'Dutch', labelZh: '荷兰语' },
  TRK: { lang: 'tr', code: 'TR', labelEn: 'Turkish / Turkic', labelZh: '土耳其语/突厥语' },
  AZE: { lang: 'tr', code: 'TR', labelEn: 'Turkish / Turkic', labelZh: '土耳其语/突厥语' },
  CRT: { lang: 'tr', code: 'TR', labelEn: 'Turkish / Turkic', labelZh: '土耳其语/突厥语' },
  KAZ: { lang: 'tr', code: 'TR', labelEn: 'Turkish / Turkic', labelZh: '土耳其语/突厥语' },
  TAT: { lang: 'tr', code: 'TR', labelEn: 'Turkish / Turkic', labelZh: '土耳其语/突厥语' },
  MAH: { lang: 'mh', code: 'MH', labelEn: 'Marshallese', labelZh: '马绍尔语' },
  BGR: { lang: 'bg', code: 'BG', labelEn: 'Bulgarian', labelZh: '保加利亚语' },
  SRB: { lang: 'sr', code: 'SR', labelEn: 'Serbian', labelZh: '塞尔维亚语' },
};

const LOCL_DISPLAY_ORDER = ['pl', 'ro', 'ca', 'nl', 'tr', 'mh', 'bg', 'sr'] as const;

interface RawFeatureEntry {
  tag: string;
  feature?: { lookupListIndexes?: number[] };
}

interface RawScriptEntry {
  tag: string;
  script?: {
    langSysRecords?: Array<{
      tag: string;
      langSys?: { featureIndexes?: number[] };
    }>;
  };
}

interface RawFontCapabilitiesView {
  GSUB?: { featureList?: RawFeatureEntry[]; scriptList?: RawScriptEntry[] };
  GPOS?: { featureList?: RawFeatureEntry[] };
  variationAxes?: Record<string, { name?: string; min: number; default: number; max: number }>;
  namedVariations?: Record<string, Record<string, number>>;
}

function classifyFeatureGroup(tag: string): GroupName {
  if (GROUP_TAGS.Case.includes(tag)) return 'Case';
  if (GROUP_TAGS.Ligatures.includes(tag)) return 'Ligatures';
  if (GROUP_TAGS.Figures.includes(tag)) return 'Figures';
  if (GROUP_TAGS.Scripts.includes(tag)) return 'Scripts';
  if (/^ss\d{2}$/u.test(tag)) return 'Stylistic Sets';
  return 'Alternates';
}

function orderRank(group: GroupName, tag: string): number {
  if (group === 'Stylistic Sets') return Number.parseInt(tag.slice(2), 10) || 999;
  if (group === 'Alternates') {
    const idx = ALTERNATES_ORDER.indexOf(tag as (typeof ALTERNATES_ORDER)[number]);
    return idx === -1 ? 100 : idx;
  }
  const idx = GROUP_TAGS[group].indexOf(tag);
  return idx === -1 ? 100 : idx;
}

function defaultAxisStep(tag: string, min: number, max: number): number {
  const span = max - min;
  if (tag === 'wght' || tag === 'wdth') return 1;
  if (span <= 2) return 0.01;
  if (span <= 20) return 0.1;
  return 1;
}

const capabilityCache = new Map<string, InspectedFontCapabilities>();

/**
 * Inspects one or more compiled font files on disk to derive OpenType feature groups,
 * verified `locl` language tags, all `fvar` variation axes, and named instances.
 */
export function inspectFontCapabilities(diskPaths: readonly string[]): InspectedFontCapabilities {
  const validPaths = diskPaths.filter((p) => Boolean(p)).map((p) => path.resolve(p)).filter((p) => existsSync(p));
  if (validPaths.length === 0) {
    return {
      featureGroups: null,
      loclLanguages: [],
      variationAxes: [],
      namedInstances: [],
      isVariable: false,
    };
  }

  const stamp = validPaths
    .map((p) => {
      try {
        const st = statSync(p);
        return `${p}:${st.size}:${Math.floor(st.mtimeMs)}`;
      } catch {
        return `${p}:missing`;
      }
    })
    .join('|');
  const cached = capabilityCache.get(stamp);
  if (cached) return cached;

  const featureTags = new Set<string>();
  const loclTags = new Set<string>();
  const uiNames: Record<string, string> = {};
  const axesMap = new Map<string, VariableAxisConfig>();
  const namedInstances: FontNamedInstance[] = [];

  validPaths.forEach((diskPath, idx) => {
    const font = loadFontkitFont(diskPath) as unknown as RawFontCapabilitiesView;
    const names = readFontFeatureUiNames(diskPath);
    for (const [tag, label] of Object.entries(names)) {
      if (!uiNames[tag]) uiNames[tag] = label;
    }

    const gsubList = font.GSUB?.featureList ?? [];
    for (const entry of gsubList) {
      const tag = entry.tag?.trim();
      if (tag) featureTags.add(tag);
    }
    for (const entry of font.GPOS?.featureList ?? []) {
      const tag = entry.tag?.trim();
      if (tag) featureTags.add(tag);
    }

    for (const script of font.GSUB?.scriptList ?? []) {
      for (const rec of script.script?.langSysRecords ?? []) {
        const otTag = rec.tag?.trim();
        const indexes = rec.langSys?.featureIndexes;
        if (!otTag || !Array.isArray(indexes)) continue;
        const hasLocl = indexes.some((fi) => {
          const entry = gsubList[fi];
          if (entry?.tag?.trim() !== 'locl') return false;
          const lookups = entry.feature?.lookupListIndexes;
          return Array.isArray(lookups) ? lookups.length > 0 : true;
        });
        if (hasLocl) loclTags.add(otTag.toUpperCase());
      }
    }

    if (font.variationAxes) {
      for (const [tag, raw] of Object.entries(font.variationAxes)) {
        if (axesMap.has(tag)) continue;
        if (!raw || typeof raw.min !== 'number' || typeof raw.max !== 'number') continue;
        const step = defaultAxisStep(tag, raw.min, raw.max);
        axesMap.set(tag, {
          tag,
          label: raw.name?.trim() || tag.toUpperCase(),
          min: raw.min,
          max: raw.max,
          default: typeof raw.default === 'number' ? raw.default : raw.min,
          step,
          dragStep: step,
        });
      }
    }

    if (idx === 0 && font.namedVariations) {
      for (const [name, coords] of Object.entries(font.namedVariations)) {
        if (!coords || typeof coords !== 'object') continue;
        namedInstances.push({ name, coordinates: { ...coords } });
      }
    }
  });

  const buckets = new Map<GroupName, SpecimenFeatureOption[]>();
  const seen = new Set<string>();
  for (const rawTag of featureTags) {
    const tag = rawTag.toLowerCase();
    const meta = OPENTYPE_FEATURES[tag];
    if (meta?.internal || tag === 'locl' || seen.has(tag)) continue;
    seen.add(tag);
    const group = classifyFeatureGroup(tag);
    const option: SpecimenFeatureOption = {
      tag,
      label: uiNames[tag] ?? meta?.label ?? rawTag,
      ...(meta?.labelZh ? { labelZh: meta.labelZh } : {}),
      ...(meta?.previewSample ? { previewSample: meta.previewSample } : {}),
    };
    const list = buckets.get(group) ?? [];
    list.push(option);
    buckets.set(group, list);
  }

  const featureGroups: SpecimenFeatureGroup[] = [];
  for (const name of GROUP_ORDER) {
    const options = buckets.get(name);
    if (!options || options.length === 0) continue;
    options.sort((a, b) => orderRank(name, a.tag) - orderRank(name, b.tag) || a.tag.localeCompare(b.tag));
    featureGroups.push({ label: name, options });
  }

  const byLang = new Map<string, SpecimenLoclLanguage>();
  for (const otTag of loclTags) {
    const entry = LOCL_TAG_MAP[otTag];
    if (entry && !byLang.has(entry.lang)) byLang.set(entry.lang, entry);
  }
  const loclLanguages = [...byLang.values()].sort((a, b) => {
    const ai = LOCL_DISPLAY_ORDER.indexOf(a.lang as (typeof LOCL_DISPLAY_ORDER)[number]);
    const bi = LOCL_DISPLAY_ORDER.indexOf(b.lang as (typeof LOCL_DISPLAY_ORDER)[number]);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const variationAxes = [...axesMap.values()];
  const result: InspectedFontCapabilities = {
    featureGroups: featureGroups.length > 0 ? featureGroups : null,
    loclLanguages,
    variationAxes,
    namedInstances,
    isVariable: variationAxes.length > 0,
  };
  capabilityCache.set(stamp, result);
  return result;
}
