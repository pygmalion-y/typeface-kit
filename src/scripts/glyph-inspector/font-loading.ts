/**
 * Direct-mode font loader (`opentype.js` + optional pluggable WOFF2 decoder).
 * Dynamically imported ONLY when protection mode is `'direct'` so protected sites never download `opentype.js`.
 */
import * as opentype from 'opentype.js';
import { BoundedCache } from './bounded-cache';
import type { OtFont, VariableFontConfig } from './types';
import { decodeFontBytesIfWoff2, type Woff2DecoderFn } from './woff2-decoder';

type ParseFn = typeof opentype.parse;

/**
 * Resolves `opentype.parse` across ESM namespaces, CJS default interop, and raw
 * UMD browser builds (e.g. Vite dev serving `opentype.js/dist/opentype.js`).
 */
export function resolveOpentypeParse(mod: unknown = opentype, globalObj: unknown = globalThis): ParseFn {
  const m = mod as { parse?: unknown; default?: { parse?: unknown } } | null | undefined;
  const g = globalObj as { opentype?: { parse?: unknown } } | null | undefined;
  const fn = m?.parse ?? m?.default?.parse ?? g?.opentype?.parse;
  if (typeof fn !== 'function') {
    throw new Error(
      'Unable to resolve opentype.parse(). In Vite/Astro dev, add "opentype.js" to vite.optimizeDeps.include.',
    );
  }
  return fn as ParseFn;
}

const parsedFontCache = new BoundedCache<string, OtFont>(8);
const inFlightLoads = new Map<string, Promise<OtFont>>();

export function parseFontSourcesMap(json: string | undefined): Record<string, string> | null {
  if (!json || !json.trim()) return null;
  try {
    const o = JSON.parse(json) as unknown;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    return o as Record<string, string>;
  } catch {
    return null;
  }
}

export function parseVariableFontConfig(json: string | undefined): VariableFontConfig | null {
  if (!json || !json.trim()) return null;
  try {
    const raw = JSON.parse(json) as Partial<VariableFontConfig>;
    if (
      !raw ||
      typeof raw !== 'object' ||
      typeof raw.axis !== 'string' ||
      typeof raw.min !== 'number' ||
      typeof raw.max !== 'number' ||
      typeof raw.default !== 'number' ||
      typeof raw.step !== 'number'
    ) {
      return null;
    }
    return {
      ...(typeof raw.url === 'string' ? { url: raw.url } : {}),
      ...(typeof raw.italicUrl === 'string' ? { italicUrl: raw.italicUrl } : {}),
      ...(typeof raw.faceId === 'string' ? { faceId: raw.faceId } : {}),
      ...(typeof raw.italicFaceId === 'string' ? { italicFaceId: raw.italicFaceId } : {}),
      axis: raw.axis,
      min: raw.min,
      max: raw.max,
      default: raw.default,
      step: raw.step,
      dragStep: typeof raw.dragStep === 'number' && raw.dragStep > 0 ? raw.dragStep : 1,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : raw.axis.toUpperCase(),
      ...(Array.isArray(raw.axes) ? { axes: raw.axes } : {}),
    };
  } catch {
    return null;
  }
}

export function resolveGlyphCanvasUrl(
  weightToken: string,
  fallbackUrl: string,
  map: Record<string, string> | null,
): string {
  if (map && map[weightToken]) return map[weightToken]!;
  return fallbackUrl;
}

export function getCachedOpentypeFont(url: string): OtFont | undefined {
  return parsedFontCache.get(url);
}

export function clearOpentypeFontCache(): void {
  parsedFontCache.clear();
}

export async function loadOpentypeFontAsync(
  url: string,
  options?: { decodeWoff2?: Woff2DecoderFn },
): Promise<OtFont> {
  const cached = parsedFontCache.get(url);
  if (cached) return cached;
  const existing = inFlightLoads.get(url);
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
    const raw = await res.arrayBuffer();
    const sfnt = await decodeFontBytesIfWoff2(raw, options?.decodeWoff2);
    const parseFn = resolveOpentypeParse();
    const font = parseFn(sfnt) as OtFont;
    parsedFontCache.set(url, font);
    return font;
  })();
  inFlightLoads.set(url, promise);
  try {
    return await promise;
  } finally {
    inFlightLoads.delete(url);
  }
}
