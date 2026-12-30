/**
 * Build-time reader for OpenType GSUB feature UI names (`ss01`-`ss20`, `cv01`-`cv99`).
 * Node only.
 */
import { OPENTYPE_FEATURE_LABELS } from '../data/opentype-features';
import { loadFontkitFont } from './fontkit-font';

const STYLISTIC_OR_VARIANT_RE = /^(?:ss|cv)\d{2}$/u;

interface FeatureParamLike {
  nameID?: number;
  featUiLabelNameId?: number;
}

interface FeatureListEntryLike {
  tag?: string;
  feature?: {
    featureParams?: FeatureParamLike | null;
  } | null;
}

export function resolveNameRecordText(record: unknown): string | null {
  if (typeof record === 'string') {
    const trimmed = record.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (!record || typeof record !== 'object') return null;
  const langMap = record as Record<string, unknown>;
  if (typeof langMap.en === 'string' && langMap.en.trim().length > 0) {
    return langMap.en.trim();
  }
  for (const val of Object.values(langMap)) {
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return null;
}

/** Reads human-readable UI names embedded in GSUB feature parameters (`name.records.fontFeatures`). */
export function readFontFeatureUiNames(filePath: string): Readonly<Record<string, string>> {
  try {
    const font = loadFontkitFont(filePath) as unknown as {
      GSUB?: { featureList?: FeatureListEntryLike[] };
      name?: { records?: { fontFeatures?: Record<string, unknown> } };
    };
    const featureList = font.GSUB?.featureList;
    const fontFeatures = font.name?.records?.fontFeatures;
    if (!Array.isArray(featureList) || !fontFeatures) return {};

    const names: Record<string, string> = {};
    for (const entry of featureList) {
      const tag = entry?.tag?.trim().toLowerCase();
      if (!tag || names[tag]) continue;
      const params = entry.feature?.featureParams;
      if (!params) continue;
      const nameId = params.nameID ?? params.featUiLabelNameId;
      if (typeof nameId !== 'number' || !Number.isFinite(nameId)) continue;
      const resolved = resolveNameRecordText(fontFeatures[String(nameId)]);
      if (resolved) names[tag] = resolved;
    }
    return names;
  } catch {
    return {};
  }
}

/** Replaces generic `Stylistic Set N` / `Character Variant N` / bare-tag labels with embedded UI names. */
export function resolveFeatureOptionLabel(
  option: { tag: string; label: string },
  fontUiNames?: Readonly<Record<string, string>>,
): string {
  const tag = option.tag.trim().toLowerCase();
  const uiName = fontUiNames?.[tag]?.trim();
  if (!uiName) return option.label;
  const trimmedLabel = option.label.trim();
  const isGeneric =
    trimmedLabel.toLowerCase() === tag ||
    (STYLISTIC_OR_VARIANT_RE.test(tag) && trimmedLabel === OPENTYPE_FEATURE_LABELS[tag]);
  return isGeneric ? uiName : option.label;
}
