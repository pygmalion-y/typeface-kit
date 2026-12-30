/**
 * Pure SVG path & metric viewBox helpers for glyph inspector grid fallbacks (zero Node imports).
 */

export interface SvgPathCommand {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface FontkitPathCommand {
  command: string;
  args: readonly number[];
}

export interface GlyphSvgMetrics {
  ascender: number;
  descender: number;
  unitsPerEm: number;
}

export interface GlyphSvgBounds {
  advanceWidth: number;
  xMin: number | null;
  xMax: number | null;
}

export interface GlyphSvgBox {
  viewBox: string;
  heightEm: number;
}

function fmt(n: number | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10) / 10;
  return rounded === 0 ? '0' : String(rounded);
}

/** Converts opentype.js `PathCmd[]` to an SVG `d` string with Y flipped and open contours closed. */
export function opentypeCommandsToSvgD(commands: readonly SvgPathCommand[]): string {
  const parts: string[] = [];
  let subpathOpen = false;
  let subpathClosed = false;

  for (const c of commands) {
    if (c.type === 'M') {
      if (subpathOpen && !subpathClosed) parts.push('Z');
      parts.push(`M${fmt(c.x)} ${fmt(-(c.y ?? 0))}`);
      subpathOpen = true;
      subpathClosed = false;
    } else if (c.type === 'L') {
      parts.push(`L${fmt(c.x)} ${fmt(-(c.y ?? 0))}`);
    } else if (c.type === 'C') {
      parts.push(
        `C${fmt(c.x1)} ${fmt(-(c.y1 ?? 0))} ${fmt(c.x2)} ${fmt(-(c.y2 ?? 0))} ${fmt(c.x)} ${fmt(-(c.y ?? 0))}`,
      );
    } else if (c.type === 'Q') {
      parts.push(`Q${fmt(c.x1)} ${fmt(-(c.y1 ?? 0))} ${fmt(c.x)} ${fmt(-(c.y ?? 0))}`);
    } else if (c.type === 'Z') {
      parts.push('Z');
      subpathClosed = true;
    }
  }
  if (subpathOpen && !subpathClosed) parts.push('Z');
  return parts.join('');
}

/** Converts fontkit `glyph.path.commands` to an SVG `d` string with Y flipped and open contours closed. */
export function fontkitCommandsToSvgD(commands: readonly FontkitPathCommand[]): string {
  const parts: string[] = [];
  let subpathOpen = false;
  let subpathClosed = false;

  for (const c of commands) {
    const a = c.args;
    if (c.command === 'moveTo') {
      if (subpathOpen && !subpathClosed) parts.push('Z');
      parts.push(`M${fmt(a[0])} ${fmt(-(a[1] ?? 0))}`);
      subpathOpen = true;
      subpathClosed = false;
    } else if (c.command === 'lineTo') {
      parts.push(`L${fmt(a[0])} ${fmt(-(a[1] ?? 0))}`);
    } else if (c.command === 'bezierCurveTo') {
      parts.push(
        `C${fmt(a[0])} ${fmt(-(a[1] ?? 0))} ${fmt(a[2])} ${fmt(-(a[3] ?? 0))} ${fmt(a[4])} ${fmt(-(a[5] ?? 0))}`,
      );
    } else if (c.command === 'quadraticCurveTo') {
      parts.push(`Q${fmt(a[0])} ${fmt(-(a[1] ?? 0))} ${fmt(a[2])} ${fmt(-(a[3] ?? 0))}`);
    } else if (c.command === 'closePath') {
      parts.push('Z');
      subpathClosed = true;
    }
  }
  if (subpathOpen && !subpathClosed) parts.push('Z');
  return parts.join('');
}

/** Converts fontkit path commands into opentype.js-compatible `PathCmd[]` objects. */
export function fontkitCommandsToPathCmds(commands: readonly FontkitPathCommand[]): SvgPathCommand[] {
  const out: SvgPathCommand[] = [];
  for (const c of commands) {
    const a = c.args;
    if (c.command === 'moveTo') {
      out.push({ type: 'M', x: a[0] ?? 0, y: a[1] ?? 0 });
    } else if (c.command === 'lineTo') {
      out.push({ type: 'L', x: a[0] ?? 0, y: a[1] ?? 0 });
    } else if (c.command === 'bezierCurveTo') {
      out.push({
        type: 'C',
        x1: a[0] ?? 0,
        y1: a[1] ?? 0,
        x2: a[2] ?? 0,
        y2: a[3] ?? 0,
        x: a[4] ?? 0,
        y: a[5] ?? 0,
      });
    } else if (c.command === 'quadraticCurveTo') {
      out.push({ type: 'Q', x1: a[0] ?? 0, y1: a[1] ?? 0, x: a[2] ?? 0, y: a[3] ?? 0 });
    } else if (c.command === 'closePath') {
      out.push({ type: 'Z' });
    }
  }
  return out;
}

/** Computes a metric-aligned SVG `viewBox` and `height` in `em` so SVG fallback cells match text baselines. */
export function computeGlyphSvgBox(metrics: GlyphSvgMetrics, glyph: GlyphSvgBounds): GlyphSvgBox {
  const metricH = Math.max(1, metrics.ascender - metrics.descender);
  const minX = Math.min(0, glyph.xMin ?? 0);
  const maxX = Math.max(glyph.advanceWidth || 0, glyph.xMax ?? 0);
  const width = Math.max(1, maxX - minX);
  const upm = metrics.unitsPerEm || 1000;
  return {
    viewBox: `${fmt(minX)} ${fmt(-metrics.ascender)} ${fmt(width)} ${fmt(metricH)}`,
    heightEm: Number((metricH / upm).toFixed(4)),
  };
}
