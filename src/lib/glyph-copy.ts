/**
 * Protection-aware glyph copy and SVG export formatters (zero DOM, runtime-agnostic).
 * SVG path and markup exports are strictly suppressed whenever `protectionMode !== 'direct'`.
 */
import { computeGlyphSvgBox, opentypeCommandsToSvgD, type SvgPathCommand } from './glyph-svg-path';

export type GlyphCopyFormat = 'char' | 'unicode' | 'html' | 'css' | 'svg-path' | 'svg';

export interface GlyphCopyDrawable {
  commands: readonly SvgPathCommand[];
  advanceWidth: number;
  xMin: number | null;
  xMax: number | null;
  yMin: number | null;
  yMax: number | null;
}

export interface GlyphCopyMetrics {
  ascender: number;
  descender: number;
  unitsPerEm: number;
}

export interface GlyphCopyContext {
  label: string;
  key: string;
  protectionMode: string;
  drawable?: GlyphCopyDrawable | null;
  metrics?: GlyphCopyMetrics | null;
}

/** Returns `true` only when raw font outlines are served directly without protection. */
export function isSvgExportAllowed(protectionMode: string | undefined): boolean {
  return !protectionMode || protectionMode === 'direct';
}

function codePointHex(ch: string): string {
  return (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
}

/** Formats a glyph for clipboard copy or export, returning `null` if disallowed or unavailable. */
export function formatGlyphCopyValue(format: GlyphCopyFormat, ctx: GlyphCopyContext): string | null {
  const text = ctx.label || ctx.key;
  if (!text) return null;

  switch (format) {
    case 'char':
      return text;
    case 'unicode':
      return [...text].map((ch) => `U+${codePointHex(ch)}`).join(' ');
    case 'html':
      return [...text].map((ch) => `&#x${codePointHex(ch)};`).join('');
    case 'css':
      return [...text].map((ch) => `\\${codePointHex(ch)}`).join('');
    case 'svg-path': {
      if (!isSvgExportAllowed(ctx.protectionMode)) return null;
      if (!ctx.drawable?.commands?.length) return null;
      const d = opentypeCommandsToSvgD(ctx.drawable.commands);
      return d || null;
    }
    case 'svg': {
      if (!isSvgExportAllowed(ctx.protectionMode)) return null;
      if (!ctx.drawable?.commands?.length || !ctx.metrics) return null;
      const d = opentypeCommandsToSvgD(ctx.drawable.commands);
      if (!d) return null;
      const box = computeGlyphSvgBox(ctx.metrics, ctx.drawable);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.viewBox}"><path fill="currentColor" d="${d}"/></svg>`;
    }
  }
}
