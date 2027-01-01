import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { serializeJsonForScript } from '../lib/serialize-json';
import { makeGlyphCategory } from '../lib/glyph-inspector-model';
import { bakePrebakedGlyphOutlines } from '../node/prebaked-outlines';
import { buildAstroCspConfig } from '../protection/csp';
import { createFontEdgeGuard } from '../protection/edge-guard';
import { createGlyphOutlineHandler } from '../protection/outline-handler';
import { signProtectedUrl, verifyProtectedUrl } from '../protection/signing';
import {
  clearWoff2Decoder,
  decodeFontBytesIfWoff2,
  isWoff2Bytes,
  registerWoff2Decoder,
} from '../scripts/glyph-inspector/woff2-decoder';

import * as opentype from 'opentype.js';
import { createSyntheticVariableTtf } from './fixtures/synthetic-variable-font';
import { variableGlyphOutline } from '../scripts/glyph-inspector/variable-glyph';
import type { VariableOtFont } from '../scripts/glyph-inspector/types';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', '..', 'fixtures', 'fonts');
const HIBANA_OTF = path.join(FIXTURES_DIR, 'Hibana-Regular.otf');
const SYNTHETIC_VF_BYTES = createSyntheticVariableTtf();

afterEach(() => {
  clearWoff2Decoder();
});

describe('HMAC-SHA256 URL signing', () => {
  it('verifies valid signed URLs and rejects expired, tampered, or wrong-path URLs', async () => {
    const secret = 'test-signing-secret-0123456789';
    const nowMs = 1_700_000_000_000;
    const signed = await signProtectedUrl('/api/typeface/outline?face=roman&gid=5&axes=wght:700', {
      secret,
      ttlSeconds: 60,
      nowMs,
      scope: 'specimen',
    });

    const ok = await verifyProtectedUrl(signed, { secret, nowMs: nowMs + 30_000, scope: 'specimen' });
    expect(ok.ok).toBe(true);

    const expired = await verifyProtectedUrl(signed, { secret, nowMs: nowMs + 120_000, scope: 'specimen' });
    expect(expired).toEqual({ ok: false, reason: 'expired' });

    const wrongScope = await verifyProtectedUrl(signed, { secret, nowMs: nowMs + 10_000, scope: 'other' });
    expect(wrongScope).toEqual({ ok: false, reason: 'invalid' });

    const tamperedQuery = new URL(signed, 'https://example.com');
    tamperedQuery.searchParams.set('gid', '6');
    expect(await verifyProtectedUrl(tamperedQuery, { secret, nowMs, scope: 'specimen' })).toEqual({
      ok: false,
      reason: 'invalid',
    });

    const wrongPath = new URL(signed, 'https://example.com');
    wrongPath.pathname = '/api/typeface/other';
    expect(await verifyProtectedUrl(wrongPath, { secret, nowMs, scope: 'specimen' })).toEqual({
      ok: false,
      reason: 'invalid',
    });

    expect(await verifyProtectedUrl('/api/typeface/outline?face=roman&gid=5', { secret, nowMs })).toEqual({
      ok: false,
      reason: 'missing',
    });
  });
});

describe('createFontEdgeGuard', () => {
  it('passes unmatched paths through and enforces fetch metadata, dest, signed tokens, and headers', async () => {
    const secret = 'edge-secret';
    const guard = createFontEdgeGuard({
      protectedPathPrefixes: ['/protected-fonts/', '/api/typeface/outline'],
      allowedOrigins: ['https://example.com'],
      requireSameOriginFetch: true,
      requireFontDestForExtensions: ['.woff2', '.otf', '.ttf'],
      signedTokens: { secret },
      cacheControl: 'private, max-age=600',
    });

    // Unprotected path passes through untouched (returns null).
    expect(await guard.evaluate(new Request('https://example.com/about'))).toBeNull();

    // Cross-site request blocked.
    const crossSite = await guard.evaluate(
      new Request('https://example.com/protected-fonts/demo.woff2', {
        headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'font' },
      }),
    );
    expect(crossSite?.allowed).toBe(false);
    if (crossSite && !crossSite.allowed) expect(crossSite.response.status).toBe(403);

    // Direct navigation blocked when requireFontDestination is set.
    const signedFont = await signProtectedUrl('https://example.com/protected-fonts/demo.woff2', { secret });
    const navReq = await guard.evaluate(
      new Request(signedFont, {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'document' },
      }),
    );
    expect(navReq?.allowed).toBe(false);

    // Missing token blocked even on same-origin font fetch.
    const noToken = await guard.evaluate(
      new Request('https://example.com/protected-fonts/demo.woff2', {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'font' },
      }),
    );
    expect(noToken?.allowed).toBe(false);

    // Valid signed same-origin font fetch allowed with hardened headers.
    const okDecision = await guard.evaluate(
      new Request(signedFont, {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'font' },
      }),
    );
    expect(okDecision?.allowed).toBe(true);
    if (okDecision && okDecision.allowed) {
      const res = okDecision.applyHeaders(new Response('ok'));
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, noarchive');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Cache-Control')).toBe('private, max-age=600');
      expect(res.headers.get('Vary')).toMatch(/Origin/u);
      expect(res.headers.get('Vary')).toMatch(/Sec-Fetch-Site/u);
    }
  });
});

describe('createGlyphOutlineHandler', () => {
  const bytesByFace = new Map<string, Uint8Array>([
    ['synthetic-vf', SYNTHETIC_VF_BYTES],
    ['hibana', readFileSync(HIBANA_OTF)],
  ]);
  const handler = createGlyphOutlineHandler({
    allowedFaces: ['synthetic-vf', 'hibana'],
    loadFontBytes: async (faceId) => bytesByFace.get(faceId) ?? null,
    precision: 1,
  });

  it('serves static and variable single-glyph outlines with distinct variation coordinates', async () => {
    const staticRes = await handler(new Request('https://example.com/api/typeface/outline?face=hibana&gid=5'));
    expect(staticRes.status).toBe(200);
    const staticBody = (await staticRes.json()) as {
      metrics: { unitsPerEm: number };
      glyph: { commands: unknown[]; advanceWidth: number };
    };
    expect(staticBody.metrics.unitsPerEm).toBeGreaterThan(0);
    expect(staticBody.glyph.commands.length).toBeGreaterThan(0);
    expect(staticBody.glyph.advanceWidth).toBeGreaterThan(0);

    const lightRes = await handler(
      new Request('https://example.com/api/typeface/outline?face=synthetic-vf&gid=1&axes=wght:200'),
    );
    const boldRes = await handler(
      new Request('https://example.com/api/typeface/outline?face=synthetic-vf&gid=1&axes=wght:900'),
    );
    expect(lightRes.status).toBe(200);
    expect(boldRes.status).toBe(200);
    const lightBody = (await lightRes.json()) as { glyph: { commands: unknown[] } };
    const boldBody = (await boldRes.json()) as { glyph: { commands: unknown[] } };
    expect(lightBody.glyph.commands.length).toBeGreaterThan(0);
    expect(JSON.stringify(boldBody.glyph.commands)).not.toBe(JSON.stringify(lightBody.glyph.commands));
  });

  it('matches variableGlyphOutline (gvar + IUP evaluator) instead of raw opentype variation transform', async () => {
    const parseFn =
      (opentype as { parse?: typeof opentype.parse; default?: { parse?: typeof opentype.parse } }).parse ??
      (opentype as { default?: { parse?: typeof opentype.parse } }).default?.parse;
    expect(typeof parseFn).toBe('function');
    const buf = SYNTHETIC_VF_BYTES.buffer.slice(
      SYNTHETIC_VF_BYTES.byteOffset,
      SYNTHETIC_VF_BYTES.byteOffset + SYNTHETIC_VF_BYTES.byteLength,
    ) as ArrayBuffer;
    const font = parseFn!(buf) as unknown as VariableOtFont;
    const round1 = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 10) / 10);

    for (const wght of [200, 400, 700, 900]) {
      const expected = variableGlyphOutline(font, 1, { wght });
      expect(expected).not.toBeNull();
      const res = await handler(
        new Request(`https://example.com/api/typeface/outline?face=synthetic-vf&gid=1&axes=wght:${wght}`),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        glyph: {
          commands: Array<Record<string, number | string>>;
          advanceWidth: number;
          bbox?: { minX: number; minY: number; maxX: number; maxY: number };
        };
      };
      const expectedCmds = expected!.commands.map((cmd) => {
        const out: Record<string, number | string> = { type: cmd.type };
        for (const k of ['x', 'y', 'x1', 'y1', 'x2', 'y2'] as const) {
          if (cmd[k] !== undefined) out[k] = round1(cmd[k])!;
        }
        return out;
      });
      expect(body.glyph.commands).toEqual(expectedCmds);
      expect(body.glyph.advanceWidth).toBe(round1(expected!.advanceWidth));
      if (expected!.bbox) {
        expect(body.glyph.bbox).toEqual({
          minX: round1(expected!.bbox.minX),
          minY: round1(expected!.bbox.minY),
          maxX: round1(expected!.bbox.maxX),
          maxY: round1(expected!.bbox.maxY),
        });
      }
    }

    const src = readFileSync(path.resolve(import.meta.dirname, '..', 'protection', 'outline-handler.ts'), 'utf8');
    expect(src).toContain('variableGlyphOutline');
    expect(src).not.toContain('variation.getTransform');
  });

  it('rejects unknown faces and invalid/out-of-range glyph IDs', async () => {
    const unknown = await handler(new Request('https://example.com/api/typeface/outline?face=nope&gid=5'));
    expect(unknown.status).toBe(404);

    const badGid = await handler(new Request('https://example.com/api/typeface/outline?face=hibana&gid=0'));
    expect(badGid.status).toBe(400);

    const oob = await handler(new Request('https://example.com/api/typeface/outline?face=hibana&gid=999999'));
    expect(oob.status).toBe(400);
  });
});

describe('prebaking, script serialization, WOFF2 decoder hook, and CSP helper', () => {
  it('bakes static glyph outlines without shipping font binaries', () => {
    const categories = [
      makeGlyphCategory({ name: 'Basic', features: '', nameCells: false }, [
        { key: 'A', label: 'A' },
        { key: 'g', label: 'g' },
      ]),
    ];
    const baked = bakePrebakedGlyphOutlines({
      categories,
      faces: { roman: HIBANA_OTF },
    });
    expect(baked.version).toBe(1);
    expect(baked.metrics.roman?.unitsPerEm).toBeGreaterThan(0);
    expect(baked.glyphs['roman::A']?.c.length).toBeGreaterThan(0);
    expect(baked.glyphs['roman::g']?.c.length).toBeGreaterThan(0);
  });

  it('escapes dangerous script-breakout characters in serializeJsonForScript', () => {
    const raw = serializeJsonForScript({ s: '</script><tag>&\u2028\u2029' });
    expect(raw).not.toContain('</script>');
    expect(raw).not.toContain('<');
    expect(raw).not.toContain('>');
    expect(raw).not.toContain('&');
    expect(raw).not.toContain('\u2028');
    expect(raw).not.toContain('\u2029');
    expect(JSON.parse(raw)).toEqual({ s: '</script><tag>&\u2028\u2029' });
  });

  it('detects WOFF2 bytes and delegates to the registered decoder hook', async () => {
    const woff2Magic = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01]).buffer;
    const sfntBytes = new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0x00, 0x01]).buffer;
    expect(isWoff2Bytes(woff2Magic)).toBe(true);
    expect(isWoff2Bytes(sfntBytes)).toBe(false);

    // Without a decoder registered, WOFF2 throws an actionable error.
    await expect(decodeFontBytesIfWoff2(woff2Magic)).rejects.toThrow(/registerWoff2Decoder/u);

    // Registering a pluggable decoder returns the decoded SFNT buffer.
    registerWoff2Decoder(() => new Uint8Array([0x4f, 0x54, 0x54, 0x4f]));
    const decoded = await decodeFontBytesIfWoff2(woff2Magic);
    expect(new Uint8Array(decoded)).toEqual(new Uint8Array([0x4f, 0x54, 0x54, 0x4f]));
  });

  it('builds Astro 7.1+ CSP config allowing inline style attributes while keeping directives explicit', () => {
    const csp = buildAstroCspConfig({
      connectOrigins: ['https://api.example.com'],
      fontOrigins: ['https://fonts.example.com'],
    });
    expect(csp.styleDirective.resources).toContainEqual({ resource: "'unsafe-inline'", kind: 'attribute' });
    expect(csp.directives).toContain("connect-src 'self' https://api.example.com");
    expect(csp.directives).toContain("font-src 'self' https://fonts.example.com");
  });
});
