/**
 * Text for the glyph inspector's Unicode tag readout: `U+0061` for a single code point,
 * otherwise the label itself (ligature / alternate grid labels), truncated with an ellipsis.
 */
export const UNICODE_TAG_MAX_LENGTH = 24;

export function unicodeTagText(label: string, maxLength = UNICODE_TAG_MAX_LENGTH): string {
  const codePoints = [...label];
  if (codePoints.length === 1) {
    const cp = label.codePointAt(0) ?? 0;
    return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  if (label.length <= maxLength) return label;
  return `${label.slice(0, maxLength - 3)}…`;
}

/**
 * Concise secondary metadata for the glyph inspector header: shows only non-default identity
 * (active OpenType feature tags, `lang`, or PostScript name when distinct from the displayed label).
 */
export function formatGlyphMeta(
  info: { key: string; features: string; resolve: 'char' | 'name'; lang?: string },
  label: string,
): string {
  const parts: string[] = [];
  if (info.resolve === 'name' && info.key && info.key !== label) {
    parts.push(info.key);
  }
  const rawFeatures = info.features.trim();
  if (rawFeatures && rawFeatures !== 'normal') {
    const tags: string[] = [];
    const seen = new Set<string>();
    for (const match of rawFeatures.matchAll(/["']([A-Za-z0-9]{4})["']\s*(\d+|on)?/gu)) {
      const val = match[2];
      if (val === '0') continue;
      const tag = match[1]!.toLowerCase();
      if (seen.has(tag)) continue;
      seen.add(tag);
      tags.push(tag);
    }
    if (tags.length > 0) parts.push(tags.join(', '));
  }
  const lang = info.lang?.trim();
  if (lang) parts.push(lang);
  return parts.join(' · ');
}
