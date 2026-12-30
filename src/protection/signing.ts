/**
 * Web Crypto HMAC-SHA256 URL signing and verification (zero `node:*` imports).
 * Works identically in Cloudflare Workers, Node 22+, Deno, and Bun.
 */

const DEFAULT_TTL_SECONDS = 300;
const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return base64UrlEncode(new Uint8Array(sig));
}

function canonicalQueryWithoutSig(url: URL): string {
  const pairs: Array<[string, string]> = [];
  for (const [k, v] of url.searchParams.entries()) {
    if (k === 'sig' || k === 'exp') continue;
    pairs.push([k, v]);
  }
  pairs.sort(([ak, av], [bk, bv]) => ak.localeCompare(bk) || av.localeCompare(bv));
  return pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

function signingPayload(url: URL, expSec: number, scope?: string): string {
  const query = canonicalQueryWithoutSig(url);
  return `${scope ?? ''}\n${url.pathname}\n${query}\n${String(expSec)}`;
}

export interface SignProtectedUrlOptions {
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
  scope?: string;
}

export interface VerifyProtectedUrlOptions {
  secret: string;
  nowMs?: number;
  maxClockSkewSec?: number;
  scope?: string;
}

export type VerifyTokenResult =
  | { ok: true; expiresAtSec: number }
  | { ok: false; reason: 'missing' | 'expired' | 'invalid' };

/**
 * Signs a relative or absolute URL with short-lived `exp` and `sig` query parameters bound to
 * the exact pathname, canonical query parameters, and optional scope.
 */
export async function signProtectedUrl(urlInput: string, options: SignProtectedUrlOptions): Promise<string> {
  if (!options.secret) throw new Error('signProtectedUrl: secret is required');
  const isRelative = urlInput.startsWith('/');
  const url = isRelative ? new URL(urlInput, 'https://placeholder.local') : new URL(urlInput);
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const ttl = Math.max(1, Math.floor(options.ttlSeconds ?? DEFAULT_TTL_SECONDS));
  const expSec = nowSec + ttl;
  url.searchParams.set('exp', String(expSec));
  url.searchParams.delete('sig');
  const sig = await hmacSha256Base64Url(options.secret, signingPayload(url, expSec, options.scope));
  url.searchParams.set('sig', sig);
  return isRelative ? `${url.pathname}${url.search}${url.hash}` : url.href;
}

/** Verifies `exp` and HMAC-SHA256 `sig` on an incoming request URL using constant-time comparison. */
export async function verifyProtectedUrl(
  requestUrl: URL | string,
  options: VerifyProtectedUrlOptions,
): Promise<VerifyTokenResult> {
  if (!options.secret) return { ok: false, reason: 'invalid' };
  const url =
    typeof requestUrl === 'string'
      ? requestUrl.startsWith('/')
        ? new URL(requestUrl, 'https://placeholder.local')
        : new URL(requestUrl)
      : requestUrl;

  const rawExp = url.searchParams.get('exp');
  const providedSig = url.searchParams.get('sig');
  if (!rawExp || !providedSig) return { ok: false, reason: 'missing' };
  if (!/^\d+$/u.test(rawExp)) return { ok: false, reason: 'invalid' };

  const expSec = Number.parseInt(rawExp, 10);
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const skew = Math.max(0, Math.floor(options.maxClockSkewSec ?? 0));
  if (!Number.isFinite(expSec) || expSec + skew < nowSec) {
    return { ok: false, reason: 'expired' };
  }

  const expectedSig = await hmacSha256Base64Url(options.secret, signingPayload(url, expSec, options.scope));
  if (!timingSafeEqualStr(providedSig, expectedSig)) {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true, expiresAtSec: expSec };
}
