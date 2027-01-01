/**
 * Runtime-agnostic single-glyph outline endpoint handler (zero `node:*` imports).
 * Usable in both Astro SSR API routes (`export const prerender = false`) and Cloudflare Workers.
 * Serves ONLY one requested `(face, gid, axes)` glyph outline + metrics so full font binaries
 * never reach the browser.
 */
import * as opentype from 'opentype.js';
import { BoundedCache } from '../scripts/glyph-inspector/bounded-cache';
import type { VariableOtFont } from '../scripts/glyph-inspector/types';
import { variableGlyphOutline } from '../scripts/glyph-inspector/variable-glyph';
import type { FontMetricsPayload, OutlineEndpointResponse, OutlinePathCmd } from '../types/protection';
import { createFontEdgeGuard, type FontEdgeGuardOptions } from './edge-guard';

interface OtPathLike {
  commands: OutlinePathCmd[];
}

interface OtGlyphLike {
  advanceWidth?: number;
  path?: OtPathLike;
  getBoundingBox?: () => { x1: number; y1?: number; x2: number; y2?: number };
}

interface OtAxisLike {
  tag: string;
  minValue: number;
  maxValue: number;
  defaultValue: number;
}

interface OtFontLike {
  numGlyphs: number;
  unitsPerEm?: number;
  ascender?: number;
  descender?: number;
  tables?: {
    os2?: { sCapHeight?: number; sxHeight?: number; sTypoAscender?: number; sTypoDescender?: number };
    fvar?: { axes?: OtAxisLike[] };
  };
  glyphs: {
    get: (gid: number) => OtGlyphLike | undefined;
  };
}

export interface GlyphOutlineHandlerOptions {
  /** Loads raw `.otf` / `.ttf` bytes for a declared `faceId` (e.g. from R2, KV, or disk). */
  loadFontBytes: (faceId: string) => Promise<ArrayBuffer | Uint8Array | null>;
  /** Optional allowlist of valid face IDs; prevents probing arbitrary storage keys. */
  allowedFaces?: readonly string[];
  /** Optional edge guard policy (same-origin, signed HMAC tokens, etc.). */
  edgeGuard?: FontEdgeGuardOptions;
  /** Optional custom rate limiter returning `false` when the request should be throttled (HTTP 429). */
  rateLimit?: (request: Request) => Promise<boolean> | boolean;
  /** Optional cache size for parsed fonts (default `4`). */
  maxCachedFonts?: number;
  /** Coordinate quantization decimal places (default `1`). */
  precision?: number;
  /** Response `Cache-Control` header (default `'private, max-age=3600'`). */
  cacheControl?: string;
}

function round(n: number | undefined, factor: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.round(n * factor) / factor;
}

function parseAxesParam(raw: string | null): Record<string, number> {
  const coords: Record<string, number> = {};
  if (!raw) return coords;
  for (const part of raw.split(',')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const tag = part.slice(0, idx).trim();
    const val = Number(part.slice(idx + 1).trim());
    if (/^[A-Za-z0-9]{4}$/u.test(tag) && Number.isFinite(val)) {
      coords[tag] = val;
    }
  }
  return coords;
}

function clampCoordsToFvar(font: OtFontLike, requested: Record<string, number>): Record<string, number> {
  const axes = font.tables?.fvar?.axes;
  if (!Array.isArray(axes) || axes.length === 0) return {};
  const out: Record<string, number> = {};
  for (const axis of axes) {
    const raw = requested[axis.tag];
    if (raw === undefined) continue;
    out[axis.tag] = Math.min(axis.maxValue, Math.max(axis.minValue, raw));
  }
  return out;
}

function extractMetrics(font: OtFontLike): FontMetricsPayload {
  const unitsPerEm = font.unitsPerEm || 1000;
  const os2 = font.tables?.os2;
  return {
    unitsPerEm,
    ascender: os2?.sTypoAscender ?? font.ascender ?? Math.round(unitsPerEm * 0.8),
    descender: os2?.sTypoDescender ?? font.descender ?? -Math.round(unitsPerEm * 0.2),
    capHeight: os2?.sCapHeight ?? Math.round(unitsPerEm * 0.7),
    xHeight: os2?.sxHeight ?? Math.round(unitsPerEm * 0.5),
  };
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex, noarchive',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function createGlyphOutlineHandler(options: GlyphOutlineHandlerOptions) {
  const fontCache = new BoundedCache<string, OtFontLike>(options.maxCachedFonts ?? 4);
  const allowedSet = options.allowedFaces ? new Set(options.allowedFaces) : null;
  const factor = Math.pow(10, Math.max(0, Math.min(4, options.precision ?? 1)));
  const cacheControl = options.cacheControl ?? 'private, max-age=3600';
  const guard = options.edgeGuard
    ? createFontEdgeGuard({
        ...options.edgeGuard,
        protectedPathPrefixes: options.edgeGuard.protectedPathPrefixes ?? ['/'],
        requireSameOriginFetch: options.edgeGuard.requireSameOriginFetch ?? true,
        cacheControl,
      })
    : null;

  async function getFont(faceId: string): Promise<OtFontLike | null> {
    const cached = fontCache.get(faceId);
    if (cached) return cached;
    const raw = await options.loadFontBytes(faceId);
    if (!raw) return null;
    const buffer =
      raw instanceof Uint8Array
        ? (raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer)
        : raw;
    const parseFn =
      (opentype as { parse?: typeof opentype.parse; default?: { parse?: typeof opentype.parse } }).parse ??
      (opentype as { default?: { parse?: typeof opentype.parse } }).default?.parse;
    if (typeof parseFn !== 'function') {
      throw new Error('opentype.js parse() export is unavailable in this runtime.');
    }
    const parsed = parseFn(buffer) as unknown as OtFontLike;
    fontCache.set(faceId, parsed);
    return parsed;
  }

  return async function handleOutlineRequest(request: Request): Promise<Response> {
    if (request.method !== 'GET') return jsonError(405, 'Method not allowed');

    if (guard) {
      const decision = await guard.evaluate(request);
      if (decision && !decision.allowed) return decision.response;
    }

    if (options.rateLimit) {
      const allowed = await options.rateLimit(request);
      if (!allowed) return jsonError(429, 'Too many requests');
    }

    const url = new URL(request.url);
    const faceId = url.searchParams.get('face')?.trim() ?? '';
    const rawGid = url.searchParams.get('gid')?.trim() ?? '';

    if (!faceId || !/^[A-Za-z0-9._-]+$/u.test(faceId)) {
      return jsonError(400, 'Invalid face parameter');
    }
    if (allowedSet && !allowedSet.has(faceId)) {
      return jsonError(404, 'Unknown face');
    }
    if (!/^\d+$/u.test(rawGid)) {
      return jsonError(400, 'Invalid gid parameter');
    }
    const gid = Number.parseInt(rawGid, 10);
    if (!Number.isFinite(gid) || gid < 1) {
      return jsonError(400, 'gid must be a positive integer');
    }

    const font = await getFont(faceId);
    if (!font) return jsonError(404, 'Face not found');
    if (gid >= font.numGlyphs) return jsonError(400, 'gid out of range');

    const base = font.glyphs.get(gid);
    if (!base) return jsonError(404, 'Glyph not found');

    // Warm up CFF2 charstring parsing so variation evaluation does not return empty outlines.
    void base.path;

    const requestedAxes = parseAxesParam(url.searchParams.get('axes'));
    const clampedCoords = clampCoordsToFvar(font, requestedAxes);
    const hasCoords = Object.keys(clampedCoords).length > 0;
    const varied = hasCoords
      ? variableGlyphOutline(font as unknown as VariableOtFont, gid, clampedCoords)
      : null;

    const rawCmds = varied ? varied.commands : (base.path?.commands ?? []);
    const commands: OutlinePathCmd[] = rawCmds.map((cmd) => {
      const out: OutlinePathCmd = { type: cmd.type };
      if (cmd.x !== undefined) out.x = round(cmd.x, factor);
      if (cmd.y !== undefined) out.y = round(cmd.y, factor);
      if (cmd.x1 !== undefined) out.x1 = round(cmd.x1, factor);
      if (cmd.y1 !== undefined) out.y1 = round(cmd.y1, factor);
      if (cmd.x2 !== undefined) out.x2 = round(cmd.x2, factor);
      if (cmd.y2 !== undefined) out.y2 = round(cmd.y2, factor);
      return out;
    });

    const rawBbox =
      commands.length > 0
        ? varied
          ? varied.bbox
          : (() => {
              const bb = base.getBoundingBox?.();
              return bb
                ? { minX: bb.x1, minY: bb.y1 ?? 0, maxX: bb.x2, maxY: bb.y2 ?? 0 }
                : undefined;
            })()
        : undefined;
    const payload: OutlineEndpointResponse = {
      metrics: extractMetrics(font),
      glyph: {
        commands,
        advanceWidth: round(varied ? varied.advanceWidth : (base.advanceWidth ?? 0), factor),
        ...(rawBbox
          ? {
              bbox: {
                minX: round(rawBbox.minX, factor),
                minY: round(rawBbox.minY, factor),
                maxX: round(rawBbox.maxX, factor),
                maxY: round(rawBbox.maxY, factor),
              },
            }
          : {}),
      },
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheControl,
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Robots-Tag': 'noindex, noarchive',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Origin, Sec-Fetch-Site',
      },
    });
  };
}
