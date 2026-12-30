/**
 * Shared OpenType `font-feature-settings` helpers for specimen SSR and client runtimes.
 */

const TAG_RE = /^[a-z0-9]{4}$/i;
const ENABLED_IN_CSS_RE = /["']?([a-z0-9]{4})["']?\s*(?:1|on)\b/gi;
const DISABLED_IN_CSS_RE = /["']?([a-z0-9]{4})["']?\s*(?:0|off)\b/gi;

export function normalizeOpenTypeFeatureTag(value: string): string | null {
  const tag = value.trim().toLowerCase();
  return TAG_RE.test(tag) ? tag : null;
}

/** Build CSS `font-feature-settings` from `opentypeFeatures` list or a raw CSS string. */
export function buildFontFeatureSettingsFromPlaygroundInput(item: {
  opentypeFeatures?: string[];
  fontFeatureSettings?: string;
}): string {
  const fromList = Array.isArray(item.opentypeFeatures)
    ? item.opentypeFeatures
        .map((feature) => normalizeOpenTypeFeatureTag(feature))
        .filter((feature): feature is string => Boolean(feature))
    : [];
  if (fromList.length > 0) {
    return fromList.map((feature) => `"${feature}" 1`).join(', ');
  }
  const raw = item.fontFeatureSettings?.trim();
  return raw || 'normal';
}

/** Tags turned on (`1` / `on`) in a `font-feature-settings` string. */
export function parseEnabledOpenTypeTagsFromCss(fontFeatureSettings: string): Set<string> {
  const s = (fontFeatureSettings || '').trim();
  const tags = new Set<string>();
  if (!s || s === 'normal' || s === 'none') return tags;
  let m: RegExpExecArray | null;
  const re = new RegExp(ENABLED_IN_CSS_RE.source, ENABLED_IN_CSS_RE.flags);
  while ((m = re.exec(s)) !== null) {
    tags.add(m[1]!.toLowerCase());
  }
  return tags;
}

/** Tags turned off (`0` / `off`) in a `font-feature-settings` string. */
export function parseDisabledOpenTypeTagsFromCss(fontFeatureSettings: string): Set<string> {
  const s = (fontFeatureSettings || '').trim();
  const tags = new Set<string>();
  if (!s || s === 'normal' || s === 'none') return tags;
  let m: RegExpExecArray | null;
  const re = new RegExp(DISABLED_IN_CSS_RE.source, DISABLED_IN_CSS_RE.flags);
  while ((m = re.exec(s)) !== null) {
    tags.add(m[1]!.toLowerCase());
  }
  return tags;
}

/** Parse comma-separated tags from `data-ot-tags`. */
export function parseOpenTypeTagsFromDataAttribute(dataOt: string): string[] {
  return dataOt
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t) => TAG_RE.test(t));
}

export function fontFeatureSettingsCssFromTags(
  enabled: ReadonlySet<string>,
  disabled: ReadonlySet<string>,
): string {
  const parts: string[] = [];
  for (const feature of enabled) parts.push(`"${feature}" 1`);
  for (const feature of disabled) {
    if (!enabled.has(feature)) parts.push(`"${feature}" 0`);
  }
  return parts.length > 0 ? parts.join(', ') : 'normal';
}

export function fontFeatureSettingsCssFromEnabledTags(tags: ReadonlySet<string>): string {
  return fontFeatureSettingsCssFromTags(tags, new Set());
}

/** Parse `font-feature-settings` into a boolean map for opentype.js shaping. */
export function glyphInspectorFeatureBooleanMap(css: string): Record<string, boolean> | undefined {
  const tags = parseEnabledOpenTypeTagsFromCss(css);
  if (tags.size === 0) return undefined;
  const out: Record<string, boolean> = {};
  for (const t of tags) out[t] = true;
  return out;
}

/** Numeric map for APIs expecting `1` / `0`. */
export function glyphInspectorFeatureNumericMap(css: string): Record<string, number> {
  const m = glyphInspectorFeatureBooleanMap(css);
  if (!m) return {};
  return Object.fromEntries(Object.keys(m).map((k) => [k, 1]));
}
