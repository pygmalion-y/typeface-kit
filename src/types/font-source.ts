/**
 * Explicit font descriptor contracts shared across Specimen, Glyph Inspector, Node build tools,
 * and Astro Fonts API adapters (`fromAstroFontData`).
 */

export type FontFileFormat = 'woff2' | 'otf' | 'ttf';

export interface VariableAxisConfig {
  /** Four-character OpenType variation axis tag (e.g. `wght`, `wdth`, `opsz`, `slnt`). */
  tag: string;
  /** Human-readable axis name (e.g. `Weight`). */
  label: string;
  min: number;
  max: number;
  default: number;
  step?: number;
  dragStep?: number;
}

export interface FontNamedInstance {
  name: string;
  coordinates: Record<string, number>;
}

export interface TypefaceFontFace {
  /** Unique identifier within a family (e.g. `roman`, `italic`, `700-condensed`). */
  id: string;
  label?: string;
  style?: 'normal' | 'italic';
  /** Single numeric weight (`400`) or variable range (`[100, 900]`). */
  weight?: number | readonly [number, number];
  /** Node-readable disk path for build-time metrics, pre-fit, GSUB expansion, or prebaking outlines. */
  diskPath?: string;
  /** Browser-fetchable URL (omitted automatically when protection mode hides raw binaries). */
  servedUrl?: string;
  format?: FontFileFormat;
}

export interface TypefaceFontSource {
  /** CSS `font-family` stack applied to specimen editors and glyph grids. */
  fontFamily: string;
  faces: readonly TypefaceFontFace[];
  /** Optional explicit variable axes; build-time helpers auto-infer from `fvar` when omitted. */
  axes?: readonly VariableAxisConfig[];
  /** Optional `fvar` / `STAT` named instances; build-time helpers auto-infer when omitted. */
  namedInstances?: readonly FontNamedInstance[];
}

export interface AstroFontDataSrc {
  url: string;
  format?: string;
  tech?: string;
}

export interface AstroFontDataEntry {
  weight?: string | number;
  style?: string;
  src: readonly AstroFontDataSrc[];
}

export interface FromAstroFontDataOptions {
  /** CSS `font-family` value or custom property reference (e.g. `var(--font-display)`). */
  fontFamily: string;
  /** Optional mapping from URL or style (`normal`/`italic`) to Node-readable disk paths. */
  diskPathByStyle?: Partial<Record<'normal' | 'italic', string>>;
  diskPathByUrl?: Readonly<Record<string, string>>;
  axes?: readonly VariableAxisConfig[];
}

function inferFormatFromUrl(url: string, explicit?: string): FontFileFormat | undefined {
  const hint = (explicit ?? '').toLowerCase();
  if (hint === 'woff2' || hint === 'otf' || hint === 'ttf') return hint;
  if (hint === 'opentype') return 'otf';
  if (hint === 'truetype') return 'ttf';
  const clean = url.split('?')[0]?.split('#')[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.woff2')) return 'woff2';
  if (clean.endsWith('.otf')) return 'otf';
  if (clean.endsWith('.ttf')) return 'ttf';
  return undefined;
}

function parseWeightDescriptor(raw: string | number | undefined): number | readonly [number, number] | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return undefined;
  const parts = raw.trim().split(/\s+/u).map(Number);
  if (parts.length === 1 && Number.isFinite(parts[0])) return parts[0];
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return [parts[0]!, parts[1]!] as const;
  }
  return undefined;
}

/**
 * Adapts Astro 6/7 `fontData[cssVariable]` entries from `astro:assets` into a `TypefaceFontSource`
 * so users registering local fonts in `astro.config.mjs` do not have to duplicate metadata.
 */
export function fromAstroFontData(
  entries: readonly AstroFontDataEntry[],
  options: FromAstroFontDataOptions,
): TypefaceFontSource {
  const faces: TypefaceFontFace[] = [];
  entries.forEach((entry, idx) => {
    const primarySrc = entry.src.find((s) => inferFormatFromUrl(s.url, s.format) === 'woff2') ?? entry.src[0];
    if (!primarySrc) return;
    const style: 'normal' | 'italic' = entry.style === 'italic' ? 'italic' : 'normal';
    const weight = parseWeightDescriptor(entry.weight);
    const id = style === 'italic' ? (idx === 0 ? 'italic' : `italic-${idx}`) : idx === 0 ? 'roman' : `roman-${idx}`;
    const diskPath = options.diskPathByUrl?.[primarySrc.url] ?? options.diskPathByStyle?.[style];
    faces.push({
      id,
      label: style === 'italic' ? 'Italic' : 'Regular',
      style,
      ...(weight !== undefined ? { weight } : {}),
      servedUrl: primarySrc.url,
      format: inferFormatFromUrl(primarySrc.url, primarySrc.format),
      ...(diskPath ? { diskPath } : {}),
    });
  });

  return {
    fontFamily: options.fontFamily,
    faces,
    ...(options.axes ? { axes: options.axes } : {}),
  };
}

/** Normalizes a partial `TypefaceFontSource` or bare `fontFamily` string into a full descriptor. */
export function normalizeFontSource(
  source: TypefaceFontSource | undefined,
  fallbackFontFamily: string,
  fallbackServedUrl?: string,
): TypefaceFontSource {
  if (source) return source;
  const faces: TypefaceFontFace[] = fallbackServedUrl
    ? [{ id: 'default', style: 'normal', servedUrl: fallbackServedUrl, format: inferFormatFromUrl(fallbackServedUrl) }]
    : [];
  return { fontFamily: fallbackFontFamily, faces };
}

/** Picks the primary disk path for Node-side font introspection. */
export function primaryDiskPath(source: TypefaceFontSource | undefined): string | undefined {
  if (!source) return undefined;
  const normal = source.faces.find((f) => f.style !== 'italic' && f.diskPath);
  return normal?.diskPath ?? source.faces.find((f) => f.diskPath)?.diskPath;
}
