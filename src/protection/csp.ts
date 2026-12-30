/**
 * Astro 7.1+ Content Security Policy compatibility helper (zero `node:*` imports).
 * Documents and returns the scoped directives required by Specimen and Glyph Inspector inline
 * `style="..."` custom-property attributes while keeping `<style>` and `<script>` tags hash-locked.
 */

export const TYPEFACE_KIT_CSP_DIRECTIVES = [
  "font-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
] as const;

export interface BuildAstroCspOptions {
  /** Additional origins allowed for `connect-src` (e.g. an external outline API origin). */
  connectOrigins?: readonly string[];
  /** Additional origins allowed for `font-src` (e.g. a font CDN). */
  fontOrigins?: readonly string[];
  /** Extra CSP directives to append. */
  extraDirectives?: readonly string[];
  algorithm?: 'SHA-256' | 'SHA-384' | 'SHA-512';
}

export function buildAstroCspConfig(options: BuildAstroCspOptions = {}) {
  const fontSources = ["'self'", ...(options.fontOrigins ?? [])].join(' ');
  const connectSources = ["'self'", ...(options.connectOrigins ?? [])].join(' ');

  return {
    algorithm: options.algorithm ?? 'SHA-256',
    directives: [
      `font-src ${fontSources}`,
      `connect-src ${connectSources}`,
      "img-src 'self' data:",
      ...(options.extraDirectives ?? []),
    ],
    styleDirective: {
      resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' as const }],
    },
  };
}
