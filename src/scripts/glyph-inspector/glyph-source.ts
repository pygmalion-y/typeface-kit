/**
 * Pluggable `GlyphOutlineTransport` architecture:
 * - `DirectFontTransport` (protection OFF): dynamically imports `./font-loading` + `opentype.js` (zero overhead when protected).
 * - `PrebakedJsonTransport` (protection ON, static): reads embedded or fetched prebaked JSON outlines (zero font binary, zero `opentype.js`).
 * - `EndpointOutlineTransport` (protection ON, SSR/Worker): fetches one `(face, gid, axes)` outline per request (zero font binary, zero `opentype.js`).
 */
import type { OutlineEndpointResponse, PrebakedGlyphOutlinesPayload } from '../../types/protection';
import { BoundedCache } from './bounded-cache';
import { glyphBounds } from './canvas-draw';
import { GLYPH_INSPECTOR_TUNING } from './constants';
import { resolveGlyphForCanvas } from './glyph-resolve';
import { classifyGlyphNodes, type ClassifiedGlyphNodes } from './outline-geometry';
import { readFontMetrics, type FontMetrics } from './renderer';
import type { GlyphSelection } from './selection';
import type {
  OtFont,
  OtGlyph,
  PathCmd,
  StaticGlyphBoundsCacheEntry,
  VariableFontConfig,
  VariableOtFont,
  VariablePathCacheEntry,
} from './types';
import { glyphIdAtAxisValue, variableGlyphOutline } from './variable-glyph';

export interface GlyphDrawable {
  commands: PathCmd[];
  advanceWidth: number;
  xMin: number | null;
  xMax: number | null;
  yMin: number | null;
  yMax: number | null;
  nodes?: ClassifiedGlyphNodes;
}

export interface GlyphOutlineRequest {
  faceKey: string;
  faceIndex: 0 | 1;
  selection: GlyphSelection;
  axisCoords: Readonly<Record<string, number>> | null;
  needNodes?: boolean;
}

export interface GlyphOutlineTransport {
  readonly mode: 'direct' | 'prebaked-json' | 'endpoint';
  ensureFace(faceKey: string): Promise<FontMetrics>;
  getCachedMetrics(faceKey: string): FontMetrics | null;
  /** Synchronous cache-hit lookup (avoids flicker on slider scrubs and repeat clicks). */
  resolveSync(req: GlyphOutlineRequest): GlyphDrawable | null;
  /** Async lookup (fetches outline from endpoint if not yet cached). */
  resolveAsync(req: GlyphOutlineRequest): Promise<GlyphDrawable | null>;
  /** Optional raw font reference (only available in `direct` mode). */
  getFont?(faceKey: string): OtFont | null;
  clear(): void;
}

export function selectedGlyphIdAt(selection: GlyphSelection, face: 0 | 1, axisValue: number): number {
  const ids = selection.ids;
  if (!ids) return -1;
  const base = ids.gids[face];
  return base < 1 ? -1 : glyphIdAtAxisValue(ids.variants?.[face], base, axisValue);
}

function serializeCoords(coords: Readonly<Record<string, number>> | null): string {
  if (!coords) return '';
  return Object.entries(coords)
    .filter(([, v]) => Number.isFinite(v))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${Math.round(v * 100) / 100}`)
    .join(',');
}

/** Direct mode transport (lazy-loads `opentype.js` via dynamic import only when instantiated). */
export function createDirectFontTransport(variable: VariableFontConfig | null): GlyphOutlineTransport {
  const fonts = new Map<string, OtFont>();
  const metricsMap = new Map<string, FontMetrics>();
  const resolvedGlyphs = new BoundedCache<string, OtGlyph>(1024);
  const staticBounds = new BoundedCache<string, StaticGlyphBoundsCacheEntry>(
    GLYPH_INSPECTOR_TUNING.staticGlyphBoundsCacheMax,
  );
  const variablePaths = new BoundedCache<string, VariablePathCacheEntry>(
    GLYPH_INSPECTOR_TUNING.variablePathCacheMax,
  );

  function resolveGlyph(font: OtFont, req: GlyphOutlineRequest): OtGlyph {
    const s = req.selection;
    const coordKey = serializeCoords(req.axisCoords);
    const key = [req.faceKey, s.char, s.features, s.resolve, s.lang, coordKey].join('||');
    const hit = resolvedGlyphs.get(key);
    if (hit) return hit;
    return resolvedGlyphs.set(key, resolveGlyphForCanvas(font, s.char, s.features, s.resolve, s.lang));
  }

  function resolveFromFont(font: OtFont, req: GlyphOutlineRequest): GlyphDrawable {
    const variableFont = font as VariableOtFont;
    const primaryCoord =
      variable && req.axisCoords ? (req.axisCoords[variable.axis] ?? variable.default) : (variable?.default ?? null);

    if (variable && req.axisCoords && typeof variableFont.variation?.getTransform === 'function') {
      const value = Math.round(primaryCoord ?? variable.default);
      let gid = selectedGlyphIdAt(req.selection, req.faceIndex, value);
      if (gid < 1) gid = resolveGlyph(font, req).index;
      const coordKey = serializeCoords(req.axisCoords);
      const key = `${req.faceKey}::${coordKey}::gid:${gid}`;
      let path = variablePaths.get(key);
      if (!path) {
        const built = variableGlyphOutline(variableFont, gid, req.axisCoords);
        if (built) path = variablePaths.set(key, built);
      }
      if (path) {
        if (req.needNodes && !path.nodes) path.nodes = classifyGlyphNodes(path.commands);
        return {
          commands: path.commands,
          advanceWidth: path.advanceWidth,
          xMin: path.bbox?.minX ?? null,
          xMax: path.bbox?.maxX ?? null,
          yMin: path.bbox?.minY ?? null,
          yMax: path.bbox?.maxY ?? null,
          ...(req.needNodes ? { nodes: path.nodes } : {}),
        };
      }
    }

    if (variable && req.axisCoords) {
      try {
        variableFont.variation?.set?.({ ...req.axisCoords });
      } catch {
        /* Ignore unsupported variation setter. */
      }
    }

    const glyph = resolveGlyph(font, req);
    const boundsKey = `${req.faceKey}::gid:${glyph.index}`;
    let entry = staticBounds.get(boundsKey);
    if (!entry) entry = staticBounds.set(boundsKey, { bounds: glyphBounds(glyph) });
    if (req.needNodes && !entry.nodes) entry.nodes = classifyGlyphNodes(glyph.path.commands);
    return {
      commands: glyph.path.commands,
      advanceWidth: glyph.advanceWidth,
      xMin: entry.bounds?.xMin ?? null,
      xMax: entry.bounds?.xMax ?? null,
      yMin: entry.bounds?.yMin ?? null,
      yMax: entry.bounds?.yMax ?? null,
      ...(req.needNodes ? { nodes: entry.nodes } : {}),
    };
  }

  return {
    mode: 'direct',
    async ensureFace(faceKey: string): Promise<FontMetrics> {
      const cached = metricsMap.get(faceKey);
      if (cached) return cached;
      const { loadOpentypeFontAsync } = await import('./font-loading');
      const loaded = await loadOpentypeFontAsync(faceKey);
      fonts.set(faceKey, loaded);
      const metrics = readFontMetrics(loaded);
      metricsMap.set(faceKey, metrics);
      return metrics;
    },
    getCachedMetrics(faceKey: string): FontMetrics | null {
      return metricsMap.get(faceKey) ?? null;
    },
    getFont(faceKey: string): OtFont | null {
      return fonts.get(faceKey) ?? null;
    },
    resolveSync(req: GlyphOutlineRequest): GlyphDrawable | null {
      const font = fonts.get(req.faceKey);
      return font ? resolveFromFont(font, req) : null;
    },
    async resolveAsync(req: GlyphOutlineRequest): Promise<GlyphDrawable | null> {
      if (!fonts.has(req.faceKey)) await this.ensureFace(req.faceKey);
      return this.resolveSync(req);
    },
    clear(): void {
      fonts.clear();
      metricsMap.clear();
      resolvedGlyphs.clear();
      staticBounds.clear();
      variablePaths.clear();
    },
  };
}

/** Static protected mode: reads prebaked JSON outlines with zero font binaries or `opentype.js`. */
export function createPrebakedJsonTransport(options: {
  inlinePayload?: PrebakedGlyphOutlinesPayload | null;
  remoteUrl?: string;
}): GlyphOutlineTransport {
  let payload: PrebakedGlyphOutlinesPayload | null = options.inlinePayload ?? null;
  let loadPromise: Promise<PrebakedGlyphOutlinesPayload> | null = null;
  const nodeCache = new BoundedCache<string, ClassifiedGlyphNodes>(512);

  async function ensurePayload(): Promise<PrebakedGlyphOutlinesPayload> {
    if (payload) return payload;
    if (!options.remoteUrl) throw new Error('Prebaked glyph outline payload is missing');
    if (!loadPromise) {
      loadPromise = fetch(options.remoteUrl).then(async (res) => {
        if (!res.ok) throw new Error(`Failed to fetch prebaked outlines (${res.status})`);
        const data = (await res.json()) as PrebakedGlyphOutlinesPayload;
        payload = data;
        return data;
      });
    }
    return loadPromise;
  }

  function lookup(req: GlyphOutlineRequest): GlyphDrawable | null {
    if (!payload) return null;
    const key = `${req.faceKey}::${req.selection.char}`;
    const entry = payload.glyphs[key] ?? payload.glyphs[`default::${req.selection.char}`];
    if (!entry) return null;
    let nodes: ClassifiedGlyphNodes | undefined;
    if (req.needNodes) {
      nodes = nodeCache.get(key) ?? nodeCache.set(key, classifyGlyphNodes(entry.c));
    }
    return {
      commands: entry.c,
      advanceWidth: entry.aw,
      xMin: entry.bb?.[0] ?? null,
      yMin: entry.bb?.[1] ?? null,
      xMax: entry.bb?.[2] ?? null,
      yMax: entry.bb?.[3] ?? null,
      ...(nodes ? { nodes } : {}),
    };
  }

  return {
    mode: 'prebaked-json',
    async ensureFace(faceKey: string): Promise<FontMetrics> {
      const data = await ensurePayload();
      const first = Object.values(data.metrics)[0];
      const m = data.metrics[faceKey] ?? first;
      if (!m) throw new Error(`No prebaked metrics for face "${faceKey}"`);
      return m;
    },
    getCachedMetrics(faceKey: string): FontMetrics | null {
      if (!payload) return null;
      return payload.metrics[faceKey] ?? Object.values(payload.metrics)[0] ?? null;
    },
    resolveSync: lookup,
    async resolveAsync(req: GlyphOutlineRequest): Promise<GlyphDrawable | null> {
      await ensurePayload();
      return lookup(req);
    },
    clear(): void {
      nodeCache.clear();
    },
  };
}

/** Dynamic protected mode: fetches one `(face, gid, axes)` outline per request from a Worker/SSR endpoint. */
export function createEndpointOutlineTransport(options: {
  endpointUrl: string;
  token?: string;
  variable?: VariableFontConfig | null;
}): GlyphOutlineTransport {
  const metricsMap = new Map<string, FontMetrics>();
  const outlineCache = new BoundedCache<string, GlyphDrawable & { nodes?: ClassifiedGlyphNodes }>(
    GLYPH_INSPECTOR_TUNING.variablePathCacheMax,
  );
  let activeAbort: AbortController | null = null;

  function buildKey(req: GlyphOutlineRequest): string {
    const primaryCoord =
      options.variable && req.axisCoords
        ? Math.round(req.axisCoords[options.variable.axis] ?? options.variable.default)
        : 0;
    const gid = selectedGlyphIdAt(req.selection, req.faceIndex, primaryCoord);
    return `${req.faceKey}::${gid}::${serializeCoords(req.axisCoords)}`;
  }

  function buildUrl(req: GlyphOutlineRequest): string | null {
    const primaryCoord =
      options.variable && req.axisCoords
        ? Math.round(req.axisCoords[options.variable.axis] ?? options.variable.default)
        : 0;
    const gid = selectedGlyphIdAt(req.selection, req.faceIndex, primaryCoord);
    if (gid < 1) return null;
    const url = new URL(options.endpointUrl, typeof window !== 'undefined' ? window.location.href : 'https://local.invalid');
    url.searchParams.set('face', req.faceKey);
    url.searchParams.set('gid', String(gid));
    const axes = serializeCoords(req.axisCoords);
    if (axes) url.searchParams.set('axes', axes);
    if (options.token) url.searchParams.set('token', options.token);
    return url.toString();
  }

  return {
    mode: 'endpoint',
    async ensureFace(_faceKey: string): Promise<FontMetrics> {
      const existing = metricsMap.get(_faceKey);
      if (existing) return existing;
      // Metrics arrive alongside the first glyph outline response; return defaults until resolved.
      return {
        ascender: 800,
        descender: -200,
        capHeight: 700,
        xHeight: 500,
        unitsPerEm: 1000,
      };
    },
    getCachedMetrics(faceKey: string): FontMetrics | null {
      return metricsMap.get(faceKey) ?? null;
    },
    resolveSync(req: GlyphOutlineRequest): GlyphDrawable | null {
      const cached = outlineCache.get(buildKey(req));
      if (!cached) return null;
      if (req.needNodes && !cached.nodes) cached.nodes = classifyGlyphNodes(cached.commands);
      return cached;
    },
    async resolveAsync(req: GlyphOutlineRequest): Promise<GlyphDrawable | null> {
      const key = buildKey(req);
      const cached = outlineCache.get(key);
      if (cached) {
        if (req.needNodes && !cached.nodes) cached.nodes = classifyGlyphNodes(cached.commands);
        return cached;
      }
      const url = buildUrl(req);
      if (!url) return null;

      activeAbort?.abort();
      const ac = new AbortController();
      activeAbort = ac;

      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw new Error(`Outline endpoint error (${res.status})`);
      const data = (await res.json()) as OutlineEndpointResponse;
      metricsMap.set(req.faceKey, data.metrics);
      const drawable: GlyphDrawable = {
        commands: data.glyph.commands,
        advanceWidth: data.glyph.advanceWidth,
        xMin: data.glyph.bbox?.minX ?? null,
        yMin: data.glyph.bbox?.minY ?? null,
        xMax: data.glyph.bbox?.maxX ?? null,
        yMax: data.glyph.bbox?.maxY ?? null,
        ...(req.needNodes ? { nodes: classifyGlyphNodes(data.glyph.commands) } : {}),
      };
      outlineCache.set(key, drawable);
      return drawable;
    },
    clear(): void {
      activeAbort?.abort();
      activeAbort = null;
      metricsMap.clear();
      outlineCache.clear();
    },
  };
}
