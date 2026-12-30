import { GLYPH_INSPECTOR_TUNING, METRIC_GUIDE_DASH } from './constants';
import {
  classifyGlyphNodes,
  computeOutlineVisualScale,
  layoutMetricValuePositions,
  type ClassifiedGlyphNodes,
} from './outline-geometry';
import type { MetricLabelEntry, MetricLine, OtGlyph, PathCmd } from './types';

function metricLabelDomKey(metricName: string): string {
  return metricName.toLowerCase().replace(/\s+/gu, '-');
}

function snapHairline(v: number, dpr: number): number {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return (Math.round(v * safeDpr) + 0.5) / safeDpr;
}

export function updateMetricLabels(
  wrapper: HTMLElement,
  metrics: MetricLine[],
  cache: Map<string, MetricLabelEntry>,
  displayLabels?: Readonly<Record<string, string>>,
) {
  metrics.forEach((m) => {
    const key = metricLabelDomKey(m.name);
    let labels = cache.get(key);
    if (!labels) {
      const labelName = document.createElement('div');
      labelName.className = 'metric-label metric-name';
      labelName.dataset.metric = key;
      labelName.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(labelName);

      const labelValue = document.createElement('div');
      labelValue.className = 'metric-label metric-value';
      labelValue.dataset.metric = key;
      labelValue.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(labelValue);
      labels = { name: labelName, value: labelValue, nameText: '', valueText: '', top: '' };
      cache.set(key, labels);
    }
    const displayName = displayLabels?.[m.name] ?? m.name;
    const valueText = String(Math.round(m.val));
    const topPx = `${m.y}px`;
    if (labels.nameText !== displayName) {
      labels.name.textContent = displayName;
      labels.nameText = displayName;
    }
    if (labels.valueText !== valueText) {
      labels.value.textContent = valueText;
      labels.valueText = valueText;
    }
    if (labels.top !== topPx) {
      labels.name.style.top = topPx;
      labels.value.style.top = topPx;
      labels.top = topPx;
    }
  });
}

export function ensureMetricLabelCache(cache: Map<string, MetricLabelEntry>, metrics: MetricLine[]): void {
  const present = new Set(metrics.map((m) => metricLabelDomKey(m.name)));
  for (const [key, labels] of cache) {
    if (present.has(key)) continue;
    labels.name.remove();
    labels.value.remove();
    cache.delete(key);
  }
}

export function clearMetricLabels(cache: Map<string, MetricLabelEntry>): void {
  for (const labels of cache.values()) {
    labels.name.remove();
    labels.value.remove();
  }
  cache.clear();
}

export function strokeVerticalMetricGuides(
  ctx: CanvasRenderingContext2D,
  metrics: MetricLine[],
  width: number,
  bodyColor: string,
  dpr = 1,
): void {
  if (!Number.isFinite(width) || width < 1) return;
  ctx.lineWidth = 1;
  ctx.strokeStyle = bodyColor;

  let hasDashed = false;
  ctx.beginPath();
  for (const m of metrics) {
    if (!Number.isFinite(m.y) || m.name === 'Baseline') continue;
    hasDashed = true;
    const y = snapHairline(m.y, dpr);
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  if (hasDashed) {
    ctx.globalAlpha = 0.4;
    ctx.setLineDash(METRIC_GUIDE_DASH as number[]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  let hasBaseline = false;
  ctx.beginPath();
  for (const m of metrics) {
    if (!Number.isFinite(m.y) || m.name !== 'Baseline') continue;
    hasBaseline = true;
    const y = snapHairline(m.y, dpr);
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  if (hasBaseline) {
    ctx.setLineDash([]);
    ctx.stroke();
  }
}

export interface OutlineMetricsLayout {
  yBand: number;
  yText: number;
  tickHalfHeight: number;
  fontPx: number;
  labelGap: number;
  startX: number;
  xLeft: number;
  xRight: number;
  endX: number;
  lsb: number;
  advanceWidth: number;
  rsb: number;
  hasInk: boolean;
}

export interface OutlineMetricsOptions {
  bodyColor: string;
  serifFamily: string;
  skipBand: boolean;
  showNumbers: boolean;
  cssWidth: number;
  cssHeight: number;
  compact: boolean;
  dpr?: number;
}

export function paintOutlineAdvanceMetrics(
  ctx: CanvasRenderingContext2D,
  layout: OutlineMetricsLayout,
  opts: OutlineMetricsOptions,
): void {
  const dpr = opts.dpr ?? 1;
  if (!opts.skipBand) {
    drawMetricBandMarkers(
      ctx,
      opts.bodyColor,
      layout.yBand,
      layout.tickHalfHeight,
      layout.startX,
      layout.xLeft,
      layout.xRight,
      layout.endX,
      layout.hasInk,
      dpr,
    );
  }
  if (opts.showNumbers) {
    drawMetricValuesInCanvas(ctx, layout, opts);
  }
}

export function drawMetricBandMarkers(
  ctx: CanvasRenderingContext2D,
  bodyColor: string,
  yBand: number,
  tickHalfHeight: number,
  xStart: number,
  xLeft: number,
  xRight: number,
  xEnd: number,
  hasInk: boolean,
  dpr = 1,
): void {
  const y = snapHairline(yBand, dpr);
  const s = snapHairline(xStart, dpr);
  const e = snapHairline(xEnd, dpr);
  const l = snapHairline(xLeft, dpr);
  const r = snapHairline(xRight, dpr);

  ctx.setLineDash([]);
  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 1;

  const connStart = hasInk ? Math.min(s, l) : Math.min(s, e);
  const connEnd = hasInk ? Math.max(r, e) : Math.max(s, e);
  ctx.globalAlpha = GLYPH_INSPECTOR_TUNING.metricBandConnectorAlpha;
  ctx.beginPath();
  ctx.moveTo(connStart, y);
  ctx.lineTo(connEnd, y);
  ctx.stroke();

  ctx.globalAlpha = GLYPH_INSPECTOR_TUNING.metricBandAlpha;
  ctx.beginPath();
  ctx.moveTo(s, y - tickHalfHeight);
  ctx.lineTo(s, y + tickHalfHeight);
  if (hasInk) {
    ctx.moveTo(l, y - tickHalfHeight);
    ctx.lineTo(l, y + tickHalfHeight);
    ctx.moveTo(r, y - tickHalfHeight);
    ctx.lineTo(r, y + tickHalfHeight);
  }
  ctx.moveTo(e, y - tickHalfHeight);
  ctx.lineTo(e, y + tickHalfHeight);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function measureLabelWidth(ctx: CanvasRenderingContext2D, text: string, fontPx: number): number {
  const measured = ctx.measureText?.(text)?.width;
  if (typeof measured === 'number' && Number.isFinite(measured)) return measured;
  return text.length * fontPx * 0.56;
}

export function drawMetricValuesInCanvas(
  ctx: CanvasRenderingContext2D,
  layout: OutlineMetricsLayout,
  opts: OutlineMetricsOptions,
): void {
  if (opts.cssHeight < 32 || !Number.isFinite(layout.yBand) || !Number.isFinite(layout.yText)) return;

  let fontPx = layout.fontPx;
  if (opts.compact) {
    const fromLayout = Math.round(opts.cssWidth * GLYPH_INSPECTOR_TUNING.metricValueMobileWidthFactor);
    fontPx = Math.min(
      GLYPH_INSPECTOR_TUNING.metricValueFontPxMobileMax,
      Math.max(GLYPH_INSPECTOR_TUNING.metricValueFontPxMobileMin, fromLayout),
    );
  }

  ctx.setLineDash([]);
  ctx.fillStyle = opts.bodyColor;
  ctx.globalAlpha = GLYPH_INSPECTOR_TUNING.metricValueAlpha;
  ctx.textBaseline = 'middle';
  ctx.font = `${fontPx}px ${opts.serifFamily}`;

  const lsbText = String(layout.lsb);
  const advanceText = String(layout.advanceWidth);
  const rsbText = String(layout.rsb);
  const placed = layoutMetricValuePositions({
    startX: layout.startX,
    xLeft: layout.xLeft,
    xRight: layout.xRight,
    endX: layout.endX,
    lsbText,
    advanceText,
    rsbText,
    lsbWidth: measureLabelWidth(ctx, lsbText, fontPx),
    advanceWidthPx: measureLabelWidth(ctx, advanceText, fontPx),
    rsbWidth: measureLabelWidth(ctx, rsbText, fontPx),
    hasInk: layout.hasInk,
    canvasWidth: opts.cssWidth,
    minGap: GLYPH_INSPECTOR_TUNING.metricValueMinGap,
    innerPad: GLYPH_INSPECTOR_TUNING.metricValueInnerPad,
    outerPad: GLYPH_INSPECTOR_TUNING.metricValueOuterPad,
    edgePad: GLYPH_INSPECTOR_TUNING.metricValueEdgePad,
  });

  if (placed.mode === 'compact') {
    ctx.textAlign = 'center';
    ctx.fillText(placed.text, placed.x, layout.yText);
  } else {
    for (const item of placed.items) {
      ctx.textAlign = item.align;
      ctx.fillText(item.text, item.x, layout.yText);
    }
  }
  ctx.globalAlpha = 1;
}

function drawCircleBatch(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; y: number }[],
  originX: number,
  originY: number,
  scale: number,
  radius: number,
  fillColor: string,
  strokeColor: string,
  lineWidth: number,
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  for (const pt of points) {
    const cx = originX + pt.x * scale;
    const cy = originY - pt.y * scale;
    ctx.moveTo(cx + radius, cy);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  }
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawSquareBatch(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; y: number }[],
  originX: number,
  originY: number,
  scale: number,
  halfSize: number,
  fillColor: string,
  strokeColor: string,
  lineWidth: number,
): void {
  if (points.length === 0) return;
  const side = halfSize * 2;
  ctx.beginPath();
  for (const pt of points) {
    const cx = originX + pt.x * scale;
    const cy = originY - pt.y * scale;
    ctx.rect(cx - halfSize, cy - halfSize, side, side);
  }
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function drawGlyphPoints(
  ctx: CanvasRenderingContext2D,
  commands: readonly PathCmd[],
  x: number,
  y: number,
  scale: number,
  bgColor: string,
  cornerNodeColor: string,
  smoothNodeColor: string,
  handleColor: string,
  showControlPoints = true,
  classifiedNodes?: ClassifiedGlyphNodes,
): void {
  const classified = classifiedNodes ?? classifyGlyphNodes(commands);
  const vis = computeOutlineVisualScale(scale);

  ctx.setLineDash([]);
  if (showControlPoints && classified.handleLines.length > 0) {
    ctx.strokeStyle = handleColor;
    ctx.lineWidth = vis.handleLineWidth;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of classified.handleLines) {
      ctx.moveTo(x + x1 * scale, y - y1 * scale);
      ctx.lineTo(x + x2 * scale, y - y2 * scale);
    }
    ctx.stroke();
  }
  if (showControlPoints) {
    drawCircleBatch(ctx, classified.handlePoints, x, y, scale, vis.handleRadius, bgColor, handleColor, vis.handleStrokeWidth);
  }
  drawSquareBatch(ctx, classified.cornerNodes, x, y, scale, vis.cornerHalfSize, bgColor, cornerNodeColor, vis.nodeStrokeWidth);
  drawCircleBatch(ctx, classified.smoothNodes, x, y, scale, vis.smoothRadius, bgColor, smoothNodeColor, vis.nodeStrokeWidth);
}

export function glyphBounds(glyph: OtGlyph): { xMin: number; xMax: number; yMin: number; yMax: number } | null {
  const box = typeof glyph.getBoundingBox === 'function' ? glyph.getBoundingBox() : null;
  if (box && Number.isFinite(box.x1) && Number.isFinite(box.x2) && Number.isFinite(box.y1) && Number.isFinite(box.y2)) {
    return { xMin: box.x1, xMax: box.x2, yMin: box.y1!, yMax: box.y2! };
  }
  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;
  let yMin = Number.POSITIVE_INFINITY;
  let yMax = Number.NEGATIVE_INFINITY;
  for (const cmd of glyph.path.commands) {
    if (typeof cmd.x === 'number') {
      if (cmd.x < xMin) xMin = cmd.x;
      if (cmd.x > xMax) xMax = cmd.x;
    }
    if (typeof cmd.x1 === 'number') {
      if (cmd.x1 < xMin) xMin = cmd.x1;
      if (cmd.x1 > xMax) xMax = cmd.x1;
    }
    if (typeof cmd.x2 === 'number') {
      if (cmd.x2 < xMin) xMin = cmd.x2;
      if (cmd.x2 > xMax) xMax = cmd.x2;
    }
    if (typeof cmd.y === 'number') {
      if (cmd.y < yMin) yMin = cmd.y;
      if (cmd.y > yMax) yMax = cmd.y;
    }
    if (typeof cmd.y1 === 'number') {
      if (cmd.y1 < yMin) yMin = cmd.y1;
      if (cmd.y1 > yMax) yMax = cmd.y1;
    }
    if (typeof cmd.y2 === 'number') {
      if (cmd.y2 < yMin) yMin = cmd.y2;
      if (cmd.y2 > yMax) yMax = cmd.y2;
    }
  }
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || !Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    return null;
  }
  return { xMin, xMax, yMin, yMax };
}

export function drawPathCommands(
  ctx: CanvasRenderingContext2D,
  commands: PathCmd[],
  x: number,
  y: number,
  scale: number,
  fill: string | null,
  stroke: string | null,
  strokeWidth = 1,
): void {
  ctx.setLineDash([]);
  ctx.beginPath();
  let subpathOpen = false;
  let subpathClosed = false;
  for (const c of commands) {
    if (c.type === 'M') {
      if (subpathOpen && !subpathClosed) ctx.closePath();
      ctx.moveTo(x + (c.x ?? 0) * scale, y - (c.y ?? 0) * scale);
      subpathOpen = true;
      subpathClosed = false;
    } else if (c.type === 'L') {
      ctx.lineTo(x + (c.x ?? 0) * scale, y - (c.y ?? 0) * scale);
    } else if (c.type === 'C') {
      ctx.bezierCurveTo(
        x + (c.x1 ?? 0) * scale,
        y - (c.y1 ?? 0) * scale,
        x + (c.x2 ?? 0) * scale,
        y - (c.y2 ?? 0) * scale,
        x + (c.x ?? 0) * scale,
        y - (c.y ?? 0) * scale,
      );
    } else if (c.type === 'Q') {
      ctx.quadraticCurveTo(x + (c.x1 ?? 0) * scale, y - (c.y1 ?? 0) * scale, x + (c.x ?? 0) * scale, y - (c.y ?? 0) * scale);
    } else if (c.type === 'Z') {
      ctx.closePath();
      subpathClosed = true;
    }
  }
  if (subpathOpen && !subpathClosed) ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
  }
}
