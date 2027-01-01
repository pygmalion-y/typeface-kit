import {
  drawContourDirections,
  drawGlyphBoundingBox,
  drawGlyphPoints,
  drawHoveredNodeHighlight,
  drawPathCommands,
  paintOutlineAdvanceMetrics,
  strokeVerticalMetricGuides,
} from './canvas-draw';
import { GLYPH_INSPECTOR_TUNING } from './constants';
import type { GlyphDrawable } from './glyph-source';
import {
  clampCanvasViewport,
  computeMetricBandGeometry,
  computeOutlineVisualScale,
  extractContourStarts,
  type CanvasViewport,
  type HoveredGlyphNode,
} from './outline-geometry';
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
  showBbox?: boolean;
  showDirection?: boolean;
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
  viewport?: Partial<CanvasViewport>;
  hoveredNode?: HoveredGlyphNode | null;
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
  baseScale: number;
  zoom: number;
  panX: number;
  panY: number;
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
  viewport?: Partial<CanvasViewport>;
}

export function computeCanvasLayout(
  m: FontMetrics,
  width: number,
  height: number,
  options?: CanvasLayoutOptions,
): CanvasLayout {
  const compact = options?.compact ?? false;
  const band = computeMetricBandGeometry(height, compact);
  const topBound = Math.max(m.ascender, m.boundsTop ?? m.ascender);
  const bottomBound = Math.min(m.descender, m.boundsBottom ?? m.descender);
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
  let baseScale = verticalScale;
  if (width > 0) {
    const upm = Number.isFinite(m.unitsPerEm) && m.unitsPerEm > 0 ? m.unitsPerEm : 1000;
    const refWidthUnits = Math.max(1, upm * GLYPH_INSPECTOR_TUNING.horizontalReferenceEmRatio);
    const availW = Math.max(1, width - 2 * padX);
    baseScale = Math.min(verticalScale, availW / refWidthUnits);
  }
  const vp = clampCanvasViewport(options?.viewport, width, height);
  const scale = baseScale * vp.zoom;
  const bandCenterY = (topPad + (height - bottomMargin)) / 2;
  const fontCenterY = (topBound + bottomBound) / 2;
  const baseMapY = (y: number) => bandCenterY - (y - fontCenterY) * baseScale;
  const mapY = (y: number) =>
    vp.zoom > 1.001 ? height / 2 + vp.panY + (baseMapY(y) - height / 2) * vp.zoom : baseMapY(y);
  const yBottomBound = baseMapY(bottomBound);
  const yDescender = mapY(m.descender);
  const yBaseline = mapY(0);
  const yMetricsBand = Math.min(
    yBottomBound + band.descenderGap,
    height - band.bottomPad - band.maxFontPx - band.labelGap - band.tickHalfHeight,
  );
  const yMetricText = yMetricsBand + band.tickHalfHeight + band.labelGap + band.maxFontPx * 0.5;
  return {
    scale,
    baseScale,
    zoom: vp.zoom,
    panX: vp.panX,
    panY: vp.panY,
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

export function computeGlyphOriginX(
  glyph: GlyphDrawable,
  width: number,
  layout: Pick<CanvasLayout, 'baseScale' | 'zoom' | 'panX'>,
  compact: boolean,
): number {
  const padX = compact
    ? GLYPH_INSPECTOR_TUNING.horizontalFitPaddingCompact
    : GLYPH_INSPECTOR_TUNING.horizontalFitPaddingDesktop;
  const minX = Math.min(0, glyph.xMin ?? 0);
  const maxX = Math.max(glyph.advanceWidth, glyph.xMax ?? glyph.advanceWidth);
  let baseX = (width - glyph.advanceWidth * layout.baseScale) / 2;
  if (baseX + minX * layout.baseScale < padX || baseX + maxX * layout.baseScale > width - padX) {
    baseX = (width - (minX + maxX) * layout.baseScale) / 2;
  }
  if (layout.zoom <= 1.001) return baseX;
  return width / 2 + layout.panX + (baseX - width / 2) * layout.zoom;
}

export function renderGlyphCanvas(ctx: CanvasRenderingContext2D, input: RenderInput): MetricLine[] {
  const { width, height, theme } = input;
  const safeDpr = input.dpr && Number.isFinite(input.dpr) && input.dpr > 0 ? input.dpr : 1;
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const metrics = input.font ?? DEFAULT_FONT_METRICS;
  const layout = computeCanvasLayout(metrics, width, height, {
    compact: input.flags.compact,
    viewport: input.viewport,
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

function applyHorizontalOverflowFade(
  ctx: CanvasRenderingContext2D,
  width: number,
  fadeHeight: number,
  overflowLeft: boolean,
  overflowRight: boolean,
  compact: boolean,
): void {
  if ((!overflowLeft && !overflowRight) || width <= 0 || fadeHeight <= 0) return;
  if (typeof ctx.createLinearGradient !== 'function') return;
  const rawFade = compact
    ? GLYPH_INSPECTOR_TUNING.overflowEdgeFadeCompact
    : GLYPH_INSPECTOR_TUNING.overflowEdgeFadeDesktop;
  const fadeW = Math.min(rawFade, width * 0.25);
  if (fadeW <= 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1;
  if (overflowLeft) {
    const leftGrad = ctx.createLinearGradient(0, 0, fadeW, 0);
    leftGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    leftGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, fadeW, fadeHeight);
  }
  if (overflowRight) {
    const rightStart = width - fadeW;
    const rightGrad = ctx.createLinearGradient(rightStart, 0, width, 0);
    rightGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rightGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(rightStart, 0, fadeW, fadeHeight);
  }
  ctx.restore();
}

function drawGlyph(ctx: CanvasRenderingContext2D, input: RenderInput, layout: CanvasLayout, dpr: number): void {
  const { width, height, theme, flags } = input;
  const glyph = input.glyph!;
  const { scale, yBaseline } = layout;
  const minX = Math.min(0, glyph.xMin ?? 0);
  const maxX = Math.max(glyph.advanceWidth, glyph.xMax ?? glyph.advanceWidth);
  const x = computeGlyphOriginX(glyph, width, layout, flags.compact);
  const isZoomed = layout.zoom > 1.001;

  const hasInk = glyph.xMin != null && glyph.xMax != null;

  if (!flags.showOutlines) {
    drawPathCommands(ctx, glyph.commands, x, yBaseline, scale, theme.bodyColor, null);
    if (hasInk && !isZoomed) {
      const inkLeft = x + glyph.xMin! * scale;
      const inkRight = x + glyph.xMax! * scale;
      applyHorizontalOverflowFade(ctx, width, height, inkLeft < 0, inkRight > width, flags.compact);
    }
    return;
  }
  const lsb = Math.round(glyph.xMin ?? 0);
  const rsb = Math.round(glyph.advanceWidth - (glyph.xMax ?? glyph.advanceWidth));
  const advanceWidth = Math.round(glyph.advanceWidth);

  const showNumbers = !isZoomed && (flags.compact || (!flags.draggingAxis && !flags.skipDragGuides));
  if (!isZoomed) {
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
  }
  if (flags.showBbox && hasInk && glyph.yMin != null && glyph.yMax != null) {
    drawGlyphBoundingBox(
      ctx,
      x,
      yBaseline,
      scale,
      { xMin: glyph.xMin!, xMax: glyph.xMax!, yMin: glyph.yMin, yMax: glyph.yMax },
      theme.handleColor,
      theme.serifFamily,
      dpr,
    );
  }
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
    if (flags.showDirection) {
      drawContourDirections(
        ctx,
        extractContourStarts(glyph.commands),
        x,
        yBaseline,
        scale,
        theme.cornerNodeColor,
        theme.bgColor,
      );
    }
    if (input.hoveredNode) {
      drawHoveredNodeHighlight(ctx, input.hoveredNode, x, yBaseline, scale, {
        corner: theme.cornerNodeColor,
        smooth: theme.smoothNodeColor,
        handle: theme.handleColor,
        bg: theme.bgColor,
      });
    }
  }
  if (!isZoomed) {
    const fadeHeight = Math.min(height, Math.max(0, layout.yMetricsBand + layout.metricTickHalfHeight + 1));
    applyHorizontalOverflowFade(
      ctx,
      width,
      fadeHeight,
      x + minX * scale < 0,
      x + maxX * scale > width,
      flags.compact,
    );
  }
}
