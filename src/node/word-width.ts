/**
 * Build-time width measurement of a word in em for SSR specimen pre-fitting (Node only).
 */
import { loadFontkitVariation } from './fontkit-font';

export interface WordWidthRequest {
  /** Font file (`.ttf`, `.otf`, `.woff`, or `.woff2`). */
  file: string;
  text: string;
  /** CSS font-weight; clamped to `wght` axis when no explicit `variation.wght` is supplied. */
  weight: number;
  /** Optional multi-axis variation coordinates (overrides `weight` if `wght` is included). */
  variation?: Readonly<Record<string, number>>;
  /** Enabled OpenType feature tags (`liga`, `smcp`, etc.). */
  features: readonly string[];
  /** CSS letter-spacing in em. */
  letterSpacingEm: number;
  /** BCP-47 language tag for `locl` shaping. */
  lang?: string;
}

const OT_LANGUAGE_TAGS: Readonly<Record<string, string>> = {
  az: 'AZE ',
  bg: 'BGR ',
  ca: 'CAT ',
  cs: 'CSY ',
  da: 'DAN ',
  de: 'DEU ',
  el: 'ELL ',
  es: 'ESP ',
  et: 'ETI ',
  fi: 'FIN ',
  fr: 'FRA ',
  hr: 'HRV ',
  hu: 'HUN ',
  it: 'ITA ',
  kk: 'KAZ ',
  lt: 'LTH ',
  lv: 'LVI ',
  mh: 'MAH ',
  mk: 'MKD ',
  mo: 'MOL ',
  nl: 'NLD ',
  no: 'NOR ',
  pl: 'PLK ',
  pt: 'PTG ',
  ro: 'ROM ',
  ru: 'RUS ',
  sk: 'SKY ',
  sl: 'SLV ',
  sr: 'SRB ',
  sv: 'SVE ',
  tr: 'TRK ',
  tt: 'TAT ',
  uk: 'UKR ',
  vi: 'VIT ',
};

/** Maps a BCP-47 primary subtag (`ca`, `ca-ES`) to its 4-character OpenType language-system tag. */
export function openTypeLanguageTag(lang: string | undefined): string | undefined {
  const primary = lang?.trim().toLowerCase().split('-')[0];
  return primary ? OT_LANGUAGE_TAGS[primary] : undefined;
}

/** Measures the advance width of `text` in em units including kerning, features, variation coords, and tracking. */
export function measureWordWidthEm(request: WordWidthRequest): number | null {
  if (!request.text) return null;
  let face;
  try {
    const coords: Record<string, number> = { wght: request.weight, ...(request.variation ?? {}) };
    face = loadFontkitVariation(request.file, coords);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(`[typeface-kit] pre-fit disabled, cannot read ${request.file}:`, (error as Error).message);
    return null;
  }
  try {
    const features: Record<string, boolean> = {};
    for (const tag of request.features) features[tag] = true;
    if (request.letterSpacingEm !== 0) {
      if (!('liga' in features)) features.liga = false;
      if (!('clig' in features)) features.clig = false;
    }
    const run = face.layout(request.text, features, undefined, openTypeLanguageTag(request.lang));
    if (run.glyphs.some((glyph) => glyph.id === 0)) return null;
    const advance = run.advanceWidth / face.unitsPerEm;
    const em = advance + [...request.text].length * request.letterSpacingEm;
    return Number.isFinite(em) && em > 0 ? Math.round(em * 1e5) / 1e5 : null;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[typeface-kit] pre-fit disabled for a block:', (error as Error).message);
    return null;
  }
}

/** Emits a CSS `clamp()` `font-size` formula sizing `emWidth` to fill the container (`100cqi`). */
export function prefitFontSizeCss(emWidth: number, fit: { min: number; max: number; scale: number }): string {
  const k = Math.min(fit.scale, 1);
  return `clamp(${fit.min}px, calc((100cqi - 2 * var(--tf-editor-ink-padding, 0px) - 0.25px) * ${k} / ${emWidth}), ${fit.max}px)`;
}
