/**
 * Single-font `fontkit` & `opentype.js` loaders with shared build-time caches (Node only).
 */
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { create, type Font, type FontCollection } from 'fontkit';

export type { Font, Glyph, PathCommand } from 'fontkit';

function isFontCollection(parsed: Font | FontCollection): parsed is FontCollection {
  return 'fonts' in parsed;
}

/** Parses a single font buffer with `fontkit`, rejecting font collections (`.ttc` / `.dfont`). */
export function createFont(bytes: Uint8Array): Font {
  const parsed = create(bytes);
  if (isFontCollection(parsed)) {
    throw new Error('Expected a single font file, not a font collection');
  }
  return parsed;
}

const fontkitFontCache = new Map<string, Font>();
const fontkitVariationCache = new Map<string, Font>();
const opentypeFontCache = new Map<string, unknown>();

let opentypeParse: ((buffer: Buffer) => unknown) | null = null;
function getOpentypeParse(): (buffer: Buffer) => unknown {
  if (!opentypeParse) {
    const req = createRequire(import.meta.url);
    opentypeParse = (req('opentype.js') as { parse: (buffer: Buffer) => unknown }).parse;
  }
  return opentypeParse;
}

function resolveAbsAndStamp(filePath: string): { abs: string; stamp: string } {
  const abs = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath);
  const st = statSync(abs);
  return { abs, stamp: `${abs}:${String(st.size)}:${String(Math.floor(st.mtimeMs))}` };
}

/** Loads and caches a single `fontkit` font keyed by resolved path + file size + mtime. */
export function loadFontkitFont(filePath: string): Font {
  const { abs, stamp } = resolveAbsAndStamp(filePath);
  const hit = fontkitFontCache.get(stamp);
  if (hit) return hit;
  const font = createFont(readFileSync(abs));
  fontkitFontCache.set(stamp, font);
  return font;
}

/** Loads and caches a `fontkit` font face with optional clamped OpenType variation coordinates. */
export function loadFontkitVariation(filePath: string, variation?: Readonly<Record<string, number>>): Font {
  const { abs, stamp } = resolveAbsAndStamp(filePath);
  const base = loadFontkitFont(abs);
  if (!variation || !base.variationAxes || typeof base.getVariation !== 'function') return base;

  const clamped: Record<string, number> = {};
  const entries: Array<[string, number]> = [];
  for (const [tag, raw] of Object.entries(variation)) {
    const axis = base.variationAxes[tag];
    if (!axis || !Number.isFinite(raw)) continue;
    const val = Math.min(axis.max, Math.max(axis.min, raw));
    clamped[tag] = val;
    entries.push([tag, val]);
  }
  if (entries.length === 0) return base;

  entries.sort(([a], [b]) => a.localeCompare(b));
  const key = `${stamp}|${JSON.stringify(entries)}`;
  const hit = fontkitVariationCache.get(key);
  if (hit) return hit;

  const instance = base.getVariation(clamped);
  fontkitVariationCache.set(key, instance);
  return instance;
}

/** Loads and caches a parsed `opentype.js` font keyed by resolved path + file size + mtime. */
export function loadOpentypeFont<T = unknown>(filePath: string): T {
  const { abs, stamp } = resolveAbsAndStamp(filePath);
  const hit = opentypeFontCache.get(stamp);
  if (hit !== undefined) return hit as T;
  const font = getOpentypeParse()(readFileSync(abs));
  opentypeFontCache.set(stamp, font);
  return font as T;
}
