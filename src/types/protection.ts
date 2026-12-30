/**
 * Opt-in font-protection configuration and wire payload types shared between build-time bakers,
 * Cloudflare Workers / Astro SSR endpoints, and the browser Glyph Inspector transport layer.
 */

export interface OutlinePathCmd {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface OutlineBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface FontMetricsPayload {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
}

/** Compact prebaked entry emitted at build time for static `prebaked-json` protection mode. */
export interface PrebakedGlyphEntry {
  /** Path commands (`M`, `L`, `Q`, `C`, `Z`). */
  c: OutlinePathCmd[];
  /** Advance width in font units. */
  aw: number;
  /** Optional `[minX, minY, maxX, maxY]` bounding box in font units. */
  bb?: [number, number, number, number];
}

export interface PrebakedGlyphOutlinesPayload {
  version: 1;
  metrics: Record<string, FontMetricsPayload>;
  /** Keyed by `${faceId}::${cellKey}` (or `${faceId}::gid:${gid}`). */
  glyphs: Record<string, PrebakedGlyphEntry>;
}

export interface OutlineEndpointResponse {
  metrics: FontMetricsPayload;
  glyph: {
    commands: OutlinePathCmd[];
    advanceWidth: number;
    bbox?: OutlineBBox;
  };
}

export interface EdgeGuardPolicyConfig {
  /** Path prefixes guarded by middleware / Worker (other routes pass through untouched). */
  protectedPathPrefixes?: readonly string[];
  /** Exact allowed origins (e.g. `https://example.com`) or subdomain wildcards (`https://*.example.com`). */
  allowedOrigins?: readonly string[];
  /** Reject requests when `Sec-Fetch-Site` is present and not `same-origin`. Defaults to `true`. */
  requireSameOriginFetch?: boolean;
  /** File extensions requiring `Sec-Fetch-Dest: font` when header is present. */
  requireFontDestForExtensions?: readonly string[];
  /** Optional HMAC-SHA256 query-token verification config. */
  signedTokens?: {
    ttlSeconds?: number;
    secretEnvKey?: string;
    scope?: string;
    maxClockSkewSec?: number;
  };
}

export type ProtectionMode = 'direct' | 'prebaked-json' | 'endpoint';

export type ProtectionConfig =
  | { enabled: false }
  | {
      enabled: true;
      glyphOutlines: 'prebaked-json' | 'endpoint';
      /** Required when `glyphOutlines` is `'endpoint'`. */
      endpointUrl?: string;
      /** Optional signed token or query parameter appended to endpoint requests. */
      endpointToken?: string;
      /** Optional remote URL for lazy prebaked JSON chunk (otherwise embedded in markup). */
      prebakedUrl?: string;
      /** Precomputed outline payload for static `prebaked-json` mode. */
      prebakedData?: PrebakedGlyphOutlinesPayload;
      /** Optional edge-guard policy metadata for Workers / middleware consumers. */
      edgeGuard?: EdgeGuardPolicyConfig;
    };

export const PROTECTION_DISABLED: ProtectionConfig = { enabled: false };
