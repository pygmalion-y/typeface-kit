import { GLYPH_INSPECTOR_TUNING, METRIC_GUIDE_DASH } from './constants';
import {
  classifyGlyphNodes,
  computeOutlineVisualScale,
  layoutMetricValuePositions,
  type ClassifiedGlyphNodes,
  type ContourStartInfo,
  type HoveredGlyphNode,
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
  clipHeight?: number,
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
    const hidden = clipHeight != null && clipHeight > 0 ? m.y < 18 || m.y > clipHeight - 8 : false;
    if (labels.name.hidden !== hidden) labels.name.hidden = hidden;
    if (labels.value.hidden !== hidden) labels.value.hidden = hidden;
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

export function drawGlyphBoundingBox(
  ctx: CanvasRenderingContext2D,
  originX: number,
  yBaseline: number,
  scale: number,
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number },
  color: string,
  serifFamily: string,
  dpr = 1,
): void {
  const x1 = snapHairline(originX + bounds.xMin * scale, dpr);
  const x2 = snapHairline(originX + bounds.xMax * scale, dpr);
  const y1 = snapHairline(yBaseline - bounds.yMax * scale, dpr);
  const y2 = snapHairline(yBaseline - bounds.yMin * scale, dpr);
  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.42;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.rect(x1, y1, w, h);
  ctx.stroke();

  const label = `${Math.round(bounds.xMax - bounds.xMin)} × ${Math.round(bounds.yMax - bounds.yMin)}`;
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.65;
  ctx.font = `11px ${serifFamily}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(label, x2, Math.max(14, y1 - 4));
  ctx.restore();
}

export function drawContourDirections(
  ctx: CanvasRenderingContext2D,
  starts: readonly ContourStartInfo[],
  originX: number,
  yBaseline: number,
  scale: number,
  color: string,
  bgColor: string,
): void {
  if (starts.length === 0) return;
  ctx.save();
  ctx.setLineDash([]);
  for (const s of starts) {
    const sx = originX + s.x * scale;
    const sy = yBaseline - s.y * scale;
    const dx = s.tx;
    const dy = -s.ty;
    const nx = -dy;
    const ny = dx;

    // Start node outer ring
    ctx.beginPath();
    ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Directional chevron positioned slightly along outgoing tangent
    const tipDist = 13;
    const baseDist = 7;
    const halfW = 3.6;
    const tipX = sx + dx * tipDist;
    const tipY = sy + dy * tipDist;
    const b1X = sx + dx * baseDist + nx * halfW;
    const b1Y = sy + dy * baseDist + ny * halfW;
    const b2X = sx + dx * baseDist - nx * halfW;
    const b2Y = sy + dy * baseDist - ny * halfW;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(b1X, b1Y);
    ctx.lineTo(b2X, b2Y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = bgColor;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHoveredNodeHighlight(
  ctx: CanvasRenderingContext2D,
  node: HoveredGlyphNode,
  originX: number,
  yBaseline: number,
  scale: number,
  colors: { corner: string; smooth: string; handle: string; bg: string },
): void {
  const cx = originX + node.x * scale;
  const cy = yBaseline - node.y * scale;
  const strokeColor =
    node.kind === 'corner' ? colors.corner : node.kind === 'smooth' ? colors.smooth : colors.handle;

  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 10, cy);
  ctx.lineTo(cx - 7.5, cy);
  ctx.moveTo(cx + 7.5, cy);
  ctx.lineTo(cx + 10, cy);
  ctx.moveTo(cx, cy - 10);
  ctx.lineTo(cx, cy - 7.5);
  ctx.moveTo(cx, cy + 7.5);
  ctx.lineTo(cx, cy + 10);
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}
