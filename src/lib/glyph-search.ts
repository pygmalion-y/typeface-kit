/**
 * Multi-token glyph search matcher covering character, label, Unicode code point,
 * category name, OpenType feature tags, and `locl` language tags.
 */

export interface GlyphSearchCandidate {
  char: string;
  text: string;
  unicode: string;
  category?: string;
  features?: string;
  lang?: string;
}

/** Returns `true` when every whitespace-separated query token matches at least one candidate field. */
export function matchesGlyphSearch(candidate: GlyphSearchCandidate, rawQuery: string): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/u).filter(Boolean);
  if (tokens.length === 0) return true;

  const unicodeLower = candidate.unicode.toLowerCase();
  const haystack = [
    candidate.char.toLowerCase(),
    candidate.text.toLowerCase(),
    unicodeLower,
    unicodeLower.replace(/^u\+/u, ''),
    (candidate.category ?? '').toLowerCase(),
    (candidate.features ?? '').toLowerCase(),
    (candidate.lang ?? '').toLowerCase(),
  ];

  return tokens.every((token) => haystack.some((field) => field.includes(token)));
}
