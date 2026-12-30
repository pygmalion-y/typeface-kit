/**
 * Runtime-agnostic font edge guard for Cloudflare Workers and Astro Middleware (zero `node:*` imports).
 * Unmatched paths pass straight through untouched so open-source fonts incur zero overhead.
 */
import type { EdgeGuardPolicyConfig } from '../types/protection';
import { verifyProtectedUrl } from './signing';

export interface FontEdgeGuardOptions extends Omit<EdgeGuardPolicyConfig, 'signedTokens'> {
  /** Path prefixes guarded by this middleware/Worker. Defaults to `['/protected-fonts/', '/api/typeface/outline']`. */
  protectedPathPrefixes?: readonly string[];
  /** Optional HMAC-SHA256 query-token verification. */
  signedTokens?: {
    secret: string | (() => string);
    scope?: string;
    maxClockSkewSec?: number;
  };
  /** Explicit `Cache-Control` applied to guarded responses (Cloudflare skips `public/_headers` on Worker responses). */
  cacheControl?: string;
}

export interface GuardDecision {
  allowed: true;
  applyHeaders: (response: Response) => Response;
}

export interface GuardBlockedDecision {
  allowed: false;
  response: Response;
}

const DEFAULT_PREFIXES = ['/protected-fonts/', '/api/typeface/outline'] as const;
const DEFAULT_FONT_EXTS = ['.woff2', '.woff', '.otf', '.ttf'] as const;

function matchesOriginPattern(candidate: string, pattern: string): boolean {
  if (candidate === pattern) return true;
  if (!pattern.includes('*')) return false;
  try {
    const pUrl = new URL(pattern.replace('*.', 'wildcard-sub.'));
    const cUrl = new URL(candidate);
    if (cUrl.protocol !== pUrl.protocol) return false;
    const hostPattern = new URL(pattern.replace('*.', 'placeholder.')).hostname;
    const suffix = hostPattern.replace(/^placeholder\./u, '');
    return cUrl.hostname.endsWith(`.${suffix}`) && cUrl.hostname !== suffix;
  } catch {
    return false;
  }
}

function originFromReferer(referer: string | null): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

function isOriginAllowed(origin: string, allowedOrigins: readonly string[], requestOrigin: string): boolean {
  if (origin === requestOrigin) return true;
  return allowedOrigins.some((pattern) => matchesOriginPattern(origin, pattern));
}

function mergeVaryHeader(headers: Headers, extraTokens: readonly string[]): void {
  const existing = headers.get('Vary');
  const set = new Set(
    (existing ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  for (const token of extraTokens) set.add(token);
  headers.set('Vary', [...set].join(', '));
}

function blockedResponse(status: 403, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex, noarchive',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function createFontEdgeGuard(options: FontEdgeGuardOptions = {}) {
  const prefixes = options.protectedPathPrefixes ?? DEFAULT_PREFIXES;
  const allowedOrigins = options.allowedOrigins ?? [];
  const requireSameOrigin = options.requireSameOriginFetch ?? true;
  const fontExts = options.requireFontDestForExtensions ?? DEFAULT_FONT_EXTS;
  const defaultCache = options.signedTokens ? 'private, max-age=300, no-store' : 'private, max-age=3600';
  const cacheControl = options.cacheControl ?? defaultCache;

  const isProtectedPath = (pathname: string): boolean => prefixes.some((prefix) => pathname.startsWith(prefix));

  const applyProtectedHeaders = (response: Response): Response => {
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    headers.set('X-Robots-Tag', 'noindex, noarchive');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cache-Control', cacheControl);
    mergeVaryHeader(headers, ['Origin', 'Sec-Fetch-Site']);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };

  async function evaluate(request: Request): Promise<GuardDecision | GuardBlockedDecision | null> {
    const url = new URL(request.url);
    if (!isProtectedPath(url.pathname)) return null;

    const secFetchSite = request.headers.get('Sec-Fetch-Site')?.trim().toLowerCase();
    const secFetchDest = request.headers.get('Sec-Fetch-Dest')?.trim().toLowerCase();
    const originHeader = request.headers.get('Origin')?.trim() || null;
    const refererOrigin = originFromReferer(request.headers.get('Referer'));
    const requestOrigin = url.origin;

    if (requireSameOrigin) {
      if (secFetchSite) {
        const siteAllowed =
          secFetchSite === 'same-origin' ||
          (secFetchSite === 'same-site' &&
            originHeader != null &&
            isOriginAllowed(originHeader, allowedOrigins, requestOrigin)) ||
          (secFetchSite === 'cross-site' &&
            allowedOrigins.length > 0 &&
            (originHeader ?? refererOrigin) != null &&
            isOriginAllowed((originHeader ?? refererOrigin)!, allowedOrigins, requestOrigin));
        if (!siteAllowed) {
          return { allowed: false, response: blockedResponse(403, 'Forbidden: cross-site font request blocked.') };
        }
      } else {
        const candidate = originHeader ?? refererOrigin;
        if (!candidate || !isOriginAllowed(candidate, allowedOrigins, requestOrigin)) {
          return { allowed: false, response: blockedResponse(403, 'Forbidden: missing or disallowed origin.') };
        }
      }
    }

    if (originHeader && !isOriginAllowed(originHeader, allowedOrigins, requestOrigin)) {
      return { allowed: false, response: blockedResponse(403, 'Forbidden: disallowed origin.') };
    }

    const lowerPath = url.pathname.toLowerCase();
    const isFontAsset = fontExts.some((ext) => lowerPath.endsWith(ext.toLowerCase()));
    if (isFontAsset && secFetchDest && secFetchDest !== 'font') {
      return { allowed: false, response: blockedResponse(403, 'Forbidden: direct font download blocked.') };
    }

    if (options.signedTokens) {
      const secret =
        typeof options.signedTokens.secret === 'function'
          ? options.signedTokens.secret()
          : options.signedTokens.secret;
      const verdict = await verifyProtectedUrl(url, {
        secret,
        scope: options.signedTokens.scope,
        maxClockSkewSec: options.signedTokens.maxClockSkewSec,
      });
      if (!verdict.ok) {
        return {
          allowed: false,
          response: blockedResponse(403, `Forbidden: signed token ${verdict.reason}.`),
        };
      }
    }

    return { allowed: true, applyHeaders: applyProtectedHeaders };
  }

  /**
   * Cloudflare Worker helper: returns `null` when the path is not protected so callers can bypass cleanly.
   */
  async function guardRequest(
    request: Request,
    fetchUpstream: (req: Request) => Promise<Response>,
  ): Promise<Response | null> {
    const decision = await evaluate(request);
    if (decision === null) return null;
    if (!decision.allowed) return decision.response;
    const upstream = await fetchUpstream(request);
    return decision.applyHeaders(upstream);
  }

  return { isProtectedPath, evaluate, guardRequest, applyProtectedHeaders };
}

/**
 * Adapter for Astro `src/middleware.ts` (`export const onRequest = createAstroFontMiddleware(...)`).
 */
export function createAstroFontMiddleware(options: FontEdgeGuardOptions = {}) {
  const guard = createFontEdgeGuard(options);
  return async function fontProtectionMiddleware(
    context: { request: Request },
    next: () => Promise<Response>,
  ): Promise<Response> {
    const decision = await guard.evaluate(context.request);
    if (decision === null) return next();
    if (!decision.allowed) return decision.response;
    return decision.applyHeaders(await next());
  };
}
