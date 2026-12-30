import {
  drawGlyphPoints,
  drawPathCommands,
  paintOutlineAdvanceMetrics,
  strokeVerticalMetricGuides,
} from './canvas-draw';
import { GLYPH_INSPECTOR_TUNING } from './constants';
import type { GlyphDrawable } from './glyph-source';
import { computeMetricBandGeometry, computeOutlineVisualScale } from './outline-geometry';
import type { MetricLine, OtFont } from './types';

export interface CanvasTheme {
  bgColor: string;
  bodyColor: string;
  cornerNodeColor: string;
  smoothNodeColor: string;
  handleColor: string;
  serifFamily: string;
}

export interface RenderFlags {
  showOutlines: boolean;
  draggingAxis: boolean;
  skipDragGuides: boolean;
  compact: boolean;
}

export interface FontMetrics {
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  unitsPerEm: number;
  boundsTop?: number;
  boundsBottom?: number;
}

export interface RenderInput {
  width: number;
  height: number;
  dpr?: number;
  font: FontMetrics | null;
  glyph: GlyphDrawable | null;
  theme: CanvasTheme;
  flags: RenderFlags;
}

export const DEFAULT_FONT_METRICS: FontMetrics = {
  ascender: 870,
  descender: -278,
  capHeight: 752,
  xHeight: 504,
  unitsPerEm: 1000,
};

export function readFontMetrics(font: OtFont): FontMetrics {
  const os2 = font.tables.os2;
  const head = font.tables.head;
  const ascender = os2?.sTypoAscender ?? font.ascender;
  const descender = os2?.sTypoDescender ?? font.descender;
  const winAsc = typeof os2?.usWinAscent === 'number' && Number.isFinite(os2.usWinAscent) ? os2.usWinAscent : ascender;
  const winDesc =
    typeof os2?.usWinDescent === 'number' && Number.isFinite(os2.usWinDescent) ? -os2.usWinDescent : descender;
  const headMax = typeof head?.yMax === 'number' && Number.isFinite(head.yMax) ? head.yMax : ascender;
  const headMin = typeof head?.yMin === 'number' && Number.isFinite(head.yMin) ? head.yMin : descender;
  return {
    ascender,
    descender,
    capHeight: os2?.sCapHeight != null ? os2.sCapHeight : ascender * 0.7,
    xHeight: os2?.sxHeight != null ? os2.sxHeight : ascender * 0.5,
    unitsPerEm: font.unitsPerEm,
    boundsTop: Math.max(ascender, winAsc, headMax),
    boundsBottom: Math.min(descender, winDesc, headMin),
  };
}

export interface CanvasLayout {
  scale: number;
  yBaseline: number;
  yMetricsBand: number;
  yMetricText: number;
  metricTickHalfHeight: number;
  metricFontPx: number;
  metricLabelGap: number;
  lines: MetricLine[];
}

export interface CanvasLayoutOptions {
  compact?: boolean;
  horizontalSpan?: { minX: number; maxX: number } | null;
  verticalSpan?: { minY: number; maxY: number } | null;
}

export function computeCanvasLayout(
  m: FontMetrics,
  width: number,
  height: number,
  options?: CanvasLayoutOptions,
): CanvasLayout {
  const compact = options?.compact ?? false;
  const band = computeMetricBandGeometry(height, compact);
  const topBound =
    compact && options?.verticalSpan
      ? Math.max(m.ascender, options.verticalSpan.maxY)
      : Math.max(m.ascender, m.boundsTop ?? m.ascender);
  const bottomBound =
    compact && options?.verticalSpan
      ? Math.min(m.descender, options.verticalSpan.minY)
      : Math.min(m.descender, m.boundsBottom ?? m.descender);
  const padRatio = compact
    ? GLYPH_INSPECTOR_TUNING.verticalPaddingRatioCompact
    : GLYPH_INSPECTOR_TUNING.verticalPaddingRatio;
  const defaultPad = height * (padRatio / 2);
  const topPad = defaultPad >= band.minTopSpace ? defaultPad : Math.min(band.minTopSpace, height * 0.16);
  const bottomMargin = defaultPad >= band.minBottomSpace ? defaultPad : Math.min(band.minBottomSpace, height * 0.36);
  const fontHeight = Math.max(1, topBound - bottomBound);
  const verticalScale = Math.max(1e-4, (height - topPad - bottomMargin) / fontHeight);
  const padX = compact
    ? GLYPH_INSPECTOR_TUNING.horizontalFitPaddingCompact
    : GLYPH_INSPECTOR_TUNING.horizontalFitPaddingDesktop;
  let scale = verticalScale;
  if (options?.horizontalSpan && width > 0) {
    const spanUnits = Math.max(1, options.horizontalSpan.maxX - options.horizontalSpan.minX);
    const availW = Math.max(1, width - 2 * padX);
    scale = Math.min(verticalScale, availW / spanUnits);
  }
  const bandCenterY = (topPad + (height - bottomMargin)) / 2;
  const fontCenterY = (topBound + bottomBound) / 2;
  const mapY = (y: number) => bandCenterY - (y - fontCenterY) * scale;
  const yBottomBound = mapY(bottomBound);
  const yDescender = mapY(m.descender);
  const yBaseline = mapY(0);
  const yMetricsBand = Math.min(
    yBottomBound + band.descenderGap,
    height - band.bottomPad - band.maxFontPx - band.labelGap - band.tickHalfHeight,
  );
  const yMetricText = yMetricsBand + band.tickHalfHeight + band.labelGap + band.maxFontPx * 0.5;
  return {
    scale,
    yBaseline,
    yMetricsBand,
    yMetricText,
    metricTickHalfHeight: band.tickHalfHeight,
    metricFontPx: band.fontPx,
    metricLabelGap: band.labelGap,
    lines: [
      { name: 'Ascender', val: m.ascender, y: mapY(m.ascender) },
      { name: 'Cap height', val: m.capHeight, y: mapY(m.capHeight) },
      { name: 'X-height', val: m.xHeight, y: mapY(m.xHeight) },
      { name: 'Baseline', val: 0, y: yBaseline },
      { name: 'Descender', val: m.descender, y: yDescender },
    ],
  };
}

export function renderGlyphCanvas(ctx: CanvasRenderingContext2D, input: RenderInput): MetricLine[] {
  const { width, height, theme } = input;
  const safeDpr = input.dpr && Number.isFinite(input.dpr) && input.dpr > 0 ? input.dpr : 1;
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const metrics = input.font ?? DEFAULT_FONT_METRICS;
  const horizontalSpan =
    input.font && input.glyph
      ? {
          minX: Math.min(0, input.glyph.xMin ?? 0),
          maxX: Math.max(input.glyph.advanceWidth, input.glyph.xMax ?? input.glyph.advanceWidth),
        }
      : null;
  const verticalSpan =
    input.font && input.glyph && input.glyph.yMin != null && input.glyph.yMax != null
      ? { minY: input.glyph.yMin, maxY: input.glyph.yMax }
      : null;
  const layout = computeCanvasLayout(metrics, width, height, {
    compact: input.flags.compact,
    horizontalSpan,
    verticalSpan,
  });

  try {
    if (input.font && input.glyph) {
      drawGlyph(ctx, input, layout, safeDpr);
    }
  } finally {
    strokeVerticalMetricGuides(ctx, layout.lines, width, theme.bodyColor, safeDpr);
  }
  return layout.lines;
}

function drawGlyph(ctx: CanvasRenderingContext2D, input: RenderInput, layout: CanvasLayout, dpr: number): void {
  const { width, height, theme, flags } = input;
  const glyph = input.glyph!;
  const { scale, yBaseline } = layout;
  const padX = flags.compact
    ? GLYPH_INSPECTOR_TUNING.horizontalFitPaddingCompact
    : GLYPH_INSPECTOR_TUNING.horizontalFitPaddingDesktop;
  const minX = Math.min(0, glyph.xMin ?? 0);
  const maxX = Math.max(glyph.advanceWidth, glyph.xMax ?? glyph.advanceWidth);
  let x = (width - glyph.advanceWidth * scale) / 2;
  if (x + minX * scale < padX || x + maxX * scale > width - padX) {
    x = (width - (minX + maxX) * scale) / 2;
  }

  if (!flags.showOutlines) {
    drawPathCommands(ctx, glyph.commands, x, yBaseline, scale, theme.bodyColor, null);
    return;
  }

  const hasInk = glyph.xMin != null && glyph.xMax != null;
  const lsb = Math.round(glyph.xMin ?? 0);
  const rsb = Math.round(glyph.advanceWidth - (glyph.xMax ?? glyph.advanceWidth));
  const advanceWidth = Math.round(glyph.advanceWidth);

  const showNumbers = flags.compact || (!flags.draggingAxis && !flags.skipDragGuides);
  paintOutlineAdvanceMetrics(
    ctx,
    {
      yBand: layout.yMetricsBand,
      yText: layout.yMetricText,
      tickHalfHeight: layout.metricTickHalfHeight,
      fontPx: layout.metricFontPx,
      labelGap: layout.metricLabelGap,
      startX: x,
      xLeft: x + (glyph.xMin ?? 0) * scale,
      xRight: x + (glyph.xMax ?? glyph.advanceWidth) * scale,
      endX: x + glyph.advanceWidth * scale,
      lsb,
      advanceWidth,
      rsb,
      hasInk,
    },
    {
      bodyColor: theme.bodyColor,
      serifFamily: theme.serifFamily,
      skipBand: flags.skipDragGuides,
      showNumbers,
      cssWidth: width,
      cssHeight: height,
      compact: flags.compact,
      dpr,
    },
  );
  const visualScale = computeOutlineVisualScale(scale);
  drawPathCommands(ctx, glyph.commands, x, yBaseline, scale, null, theme.bodyColor, visualScale.outlineStrokeWidth);
  if (!flags.draggingAxis) {
    drawGlyphPoints(
      ctx,
      glyph.commands,
      x,
      yBaseline,
      scale,
      theme.bgColor,
      theme.cornerNodeColor,
      theme.smoothNodeColor,
      theme.handleColor,
      true,
      glyph.nodes,
    );
  }
}
