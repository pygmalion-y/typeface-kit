import type { PathCmd } from './types';

const EPS = 1e-3;
const SMOOTH_COS_THRESHOLD = 0.995;

export interface Point2D {
  x: number;
  y: number;
}

export type ContourSegment =
  | { type: 'L'; sx: number; sy: number; ex: number; ey: number }
  | { type: 'C'; sx: number; sy: number; c1x: number; c1y: number; c2x: number; c2y: number; ex: number; ey: number }
  | { type: 'Q'; sx: number; sy: number; c1x: number; c1y: number; ex: number; ey: number };

export interface ClassifiedGlyphNodes {
  cornerNodes: Point2D[];
  smoothNodes: Point2D[];
  handlePoints: Point2D[];
  handleLines: [number, number, number, number][];
}

export interface OutlineVisualScale {
  cornerHalfSize: number;
  smoothRadius: number;
  nodeStrokeWidth: number;
  handleRadius: number;
  handleStrokeWidth: number;
  handleLineWidth: number;
  outlineStrokeWidth: number;
}

export interface MetricBandGeometry {
  tickHalfHeight: number;
  descenderGap: number;
  labelGap: number;
  fontPx: number;
  maxFontPx: number;
  bottomPad: number;
  minBottomSpace: number;
  minTopSpace: number;
}

export interface MetricValueLayoutInput {
  startX: number;
  xLeft: number;
  xRight: number;
  endX: number;
  lsbText: string;
  advanceText: string;
  rsbText: string;
  lsbWidth: number;
  advanceWidthPx: number;
  rsbWidth: number;
  hasInk: boolean;
  canvasWidth: number;
  minGap: number;
  innerPad: number;
  outerPad: number;
  edgePad: number;
}

export interface MetricValuePlacement {
  text: string;
  x: number;
  align: 'center' | 'left' | 'right';
}

export type MetricValueLayoutResult =
  | { mode: 'separate'; items: MetricValuePlacement[] }
  | { mode: 'compact'; text: string; x: number };

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalizeClosedContours(commands: readonly PathCmd[]): ContourSegment[][] {
  const contours: ContourSegment[][] = [];
  let segs: ContourSegment[] = [];
  let start: Point2D | null = null;
  let cur: Point2D | null = null;

  const finish = (): void => {
    if (start && cur && segs.length > 0) {
      if (Math.hypot(cur.x - start.x, cur.y - start.y) > EPS) {
        segs.push({ type: 'L', sx: cur.x, sy: cur.y, ex: start.x, ey: start.y });
      }
      contours.push(segs);
    }
    segs = [];
    start = null;
    cur = null;
  };

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      finish();
      const pt = { x: cmd.x ?? 0, y: cmd.y ?? 0 };
      start = pt;
      cur = pt;
    } else if (cmd.type === 'Z') {
      finish();
    } else if (!cur) {
      continue;
    } else if (cmd.type === 'L') {
      const ex = cmd.x ?? 0;
      const ey = cmd.y ?? 0;
      if (Math.hypot(ex - cur.x, ey - cur.y) > EPS) {
        segs.push({ type: 'L', sx: cur.x, sy: cur.y, ex, ey });
        cur = { x: ex, y: ey };
      }
    } else if (cmd.type === 'C') {
      const ex = cmd.x ?? 0;
      const ey = cmd.y ?? 0;
      segs.push({
        type: 'C',
        sx: cur.x,
        sy: cur.y,
        c1x: cmd.x1 ?? 0,
        c1y: cmd.y1 ?? 0,
        c2x: cmd.x2 ?? 0,
        c2y: cmd.y2 ?? 0,
        ex,
        ey,
      });
      cur = { x: ex, y: ey };
    } else if (cmd.type === 'Q') {
      const ex = cmd.x ?? 0;
      const ey = cmd.y ?? 0;
      segs.push({
        type: 'Q',
        sx: cur.x,
        sy: cur.y,
        c1x: cmd.x1 ?? 0,
        c1y: cmd.y1 ?? 0,
        ex,
        ey,
      });
      cur = { x: ex, y: ey };
    }
  }
  finish();
  return contours;
}

function incomingTangent(seg: ContourSegment): [number, number] {
  if (seg.type === 'C') {
    const d1x = seg.ex - seg.c2x;
    const d1y = seg.ey - seg.c2y;
    if (Math.hypot(d1x, d1y) > EPS) return [d1x, d1y];
    const d2x = seg.ex - seg.c1x;
    const d2y = seg.ey - seg.c1y;
    if (Math.hypot(d2x, d2y) > EPS) return [d2x, d2y];
  } else if (seg.type === 'Q') {
    const d1x = seg.ex - seg.c1x;
    const d1y = seg.ey - seg.c1y;
    if (Math.hypot(d1x, d1y) > EPS) return [d1x, d1y];
  }
  return [seg.ex - seg.sx, seg.ey - seg.sy];
}

function outgoingTangent(seg: ContourSegment): [number, number] {
  if (seg.type === 'C') {
    const d1x = seg.c1x - seg.sx;
    const d1y = seg.c1y - seg.sy;
    if (Math.hypot(d1x, d1y) > EPS) return [d1x, d1y];
    const d2x = seg.c2x - seg.sx;
    const d2y = seg.c2y - seg.sy;
    if (Math.hypot(d2x, d2y) > EPS) return [d2x, d2y];
  } else if (seg.type === 'Q') {
    const d1x = seg.c1x - seg.sx;
    const d1y = seg.c1y - seg.sy;
    if (Math.hypot(d1x, d1y) > EPS) return [d1x, d1y];
  }
  return [seg.ex - seg.sx, seg.ey - seg.sy];
}

export function classifyGlyphNodes(commands: readonly PathCmd[]): ClassifiedGlyphNodes {
  const cornerNodes: Point2D[] = [];
  const smoothNodes: Point2D[] = [];
  const handlePoints: Point2D[] = [];
  const handleLines: [number, number, number, number][] = [];

  for (const segs of normalizeClosedContours(commands)) {
    const n = segs.length;
    for (let i = 0; i < n; i += 1) {
      const seg = segs[i]!;
      if (seg.type === 'C') {
        if (Math.hypot(seg.c1x - seg.sx, seg.c1y - seg.sy) > EPS) {
          handleLines.push([seg.sx, seg.sy, seg.c1x, seg.c1y]);
          handlePoints.push({ x: seg.c1x, y: seg.c1y });
        }
        if (Math.hypot(seg.c2x - seg.ex, seg.c2y - seg.ey) > EPS) {
          handleLines.push([seg.ex, seg.ey, seg.c2x, seg.c2y]);
          handlePoints.push({ x: seg.c2x, y: seg.c2y });
        }
      } else if (seg.type === 'Q') {
        handlePoints.push({ x: seg.c1x, y: seg.c1y });
        handleLines.push([seg.sx, seg.sy, seg.c1x, seg.c1y], [seg.c1x, seg.c1y, seg.ex, seg.ey]);
      }

      const inc = segs[(i + n - 1) % n]!;
      const vertex = { x: seg.sx, y: seg.sy };
      if (inc.type === 'L' && seg.type === 'L') {
        cornerNodes.push(vertex);
        continue;
      }

      const [inDx, inDy] = incomingTangent(inc);
      const [outDx, outDy] = outgoingTangent(seg);
      const inLen = Math.hypot(inDx, inDy);
      const outLen = Math.hypot(outDx, outDy);
      if (inLen > EPS && outLen > EPS && (inDx * outDx + inDy * outDy) / (inLen * outLen) >= SMOOTH_COS_THRESHOLD) {
        smoothNodes.push(vertex);
      } else {
        cornerNodes.push(vertex);
      }
    }
  }

  return { cornerNodes, smoothNodes, handlePoints, handleLines };
}

export function computeOutlineVisualScale(scale: number): OutlineVisualScale {
  const safeScale = Number.isFinite(scale) ? scale : 0;
  const t = clamp((safeScale - 0.18) / (0.52 - 0.18), 0, 1);
  return {
    cornerHalfSize: lerp(1.5, 3.1, t),
    smoothRadius: lerp(1.65, 3.3, t),
    nodeStrokeWidth: lerp(0.85, 1.22, t),
    handleRadius: lerp(1.1, 2.05, t),
    handleStrokeWidth: lerp(0.75, 1.02, t),
    handleLineWidth: lerp(0.65, 0.88, t),
    outlineStrokeWidth: lerp(0.8, 1.08, t),
  };
}

export function computeMetricBandGeometry(_height: number, compact: boolean): MetricBandGeometry {
  const tickHalfHeight = compact ? 5 : 6;
  const descenderGap = compact ? 14 : 18;
  const labelGap = compact ? 5 : 6;
  const fontPx = compact ? 12 : 14;
  const maxFontPx = compact ? 13 : 14;
  const bottomPad = compact ? 4 : 6;
  const minBottomSpace = descenderGap + tickHalfHeight + labelGap + maxFontPx + bottomPad;
  const minTopSpace = compact ? 24 : 28;
  return { tickHalfHeight, descenderGap, labelGap, fontPx, maxFontPx, bottomPad, minBottomSpace, minTopSpace };
}

export function layoutMetricValuePositions(input: MetricValueLayoutInput): MetricValueLayoutResult {
  const {
    startX,
    xLeft,
    xRight,
    endX,
    lsbText,
    advanceText,
    rsbText,
    lsbWidth,
    advanceWidthPx,
    rsbWidth,
    hasInk,
    canvasWidth,
    minGap,
    innerPad,
    outerPad,
    edgePad,
  } = input;

  if (!hasInk) {
    const rawCenter = (startX + endX) / 2;
    const minX = edgePad + advanceWidthPx / 2;
    const maxX = canvasWidth - edgePad - advanceWidthPx / 2;
    const x = maxX >= minX ? clamp(rawCenter, minX, maxX) : canvasWidth / 2;
    return { mode: 'separate', items: [{ text: advanceText, x, align: 'center' }] };
  }

  let advCenter = xRight >= xLeft ? (xLeft + xRight) / 2 : (startX + endX) / 2;
  const leftGap = Math.abs(xLeft - startX);
  const outerLeft = Math.min(startX, xLeft);
  let lsbCenter =
    leftGap >= lsbWidth + 2 * innerPad && xLeft >= startX
      ? (startX + xLeft) / 2
      : outerLeft - outerPad - lsbWidth / 2;

  const rightGap = Math.abs(endX - xRight);
  const outerRight = Math.max(xRight, endX);
  let rsbCenter =
    rightGap >= rsbWidth + 2 * innerPad && endX >= xRight
      ? (xRight + endX) / 2
      : outerRight + outerPad + rsbWidth / 2;

  const maxLsbCenter = advCenter - advanceWidthPx / 2 - minGap - lsbWidth / 2;
  if (lsbCenter > maxLsbCenter) lsbCenter = maxLsbCenter;

  const minRsbCenter = advCenter + advanceWidthPx / 2 + minGap + rsbWidth / 2;
  if (rsbCenter < minRsbCenter) rsbCenter = minRsbCenter;

  const leftOverflow = edgePad - (lsbCenter - lsbWidth / 2);
  if (leftOverflow > 0) {
    lsbCenter += leftOverflow;
    const advPush = lsbCenter + lsbWidth / 2 + minGap + advanceWidthPx / 2 - advCenter;
    if (advPush > 0) advCenter += advPush;
    const rsbPush = advCenter + advanceWidthPx / 2 + minGap + rsbWidth / 2 - rsbCenter;
    if (rsbPush > 0) rsbCenter += rsbPush;
  }

  const rightOverflow = rsbCenter + rsbWidth / 2 - (canvasWidth - edgePad);
  if (rightOverflow > 0) {
    rsbCenter -= rightOverflow;
    const advPush = advCenter - (rsbCenter - rsbWidth / 2 - minGap - advanceWidthPx / 2);
    if (advPush > 0) advCenter -= advPush;
    const lsbPush = lsbCenter - (advCenter - advanceWidthPx / 2 - minGap - lsbWidth / 2);
    if (lsbPush > 0) lsbCenter -= lsbPush;
  }

  const lsbLeft = lsbCenter - lsbWidth / 2;
  const lsbRight = lsbCenter + lsbWidth / 2;
  const advLeft = advCenter - advanceWidthPx / 2;
  const advRight = advCenter + advanceWidthPx / 2;
  const rsbLeft = rsbCenter - rsbWidth / 2;
  const rsbRight = rsbCenter + rsbWidth / 2;

  const hasOverlap = lsbRight + 3 > advLeft || advRight + 3 > rsbLeft;
  const overflows = lsbLeft < edgePad - 0.5 || rsbRight > canvasWidth - edgePad + 0.5;
  if (hasOverlap || overflows) {
    return { mode: 'compact', text: `${lsbText} · ${advanceText} · ${rsbText}`, x: canvasWidth / 2 };
  }

  return {
    mode: 'separate',
    items: [
      { text: lsbText, x: lsbCenter, align: 'center' },
      { text: advanceText, x: advCenter, align: 'center' },
      { text: rsbText, x: rsbCenter, align: 'center' },
    ],
  };
}

export const GLYPH_CANVAS_MIN_ZOOM = 1;
export const GLYPH_CANVAS_MAX_ZOOM = 8;

export interface CanvasViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export const DEFAULT_CANVAS_VIEWPORT: CanvasViewport = { zoom: 1, panX: 0, panY: 0 };

export function clampCanvasZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return GLYPH_CANVAS_MIN_ZOOM;
  return clamp(zoom, GLYPH_CANVAS_MIN_ZOOM, GLYPH_CANVAS_MAX_ZOOM);
}

export function clampCanvasViewport(
  viewport: Partial<CanvasViewport> | undefined,
  width: number,
  height: number,
): CanvasViewport {
  const zoom = clampCanvasZoom(viewport?.zoom ?? GLYPH_CANVAS_MIN_ZOOM);
  if (zoom <= 1.001) return { zoom: 1, panX: 0, panY: 0 };
  const maxPanX = Math.max(0, (Number.isFinite(width) ? width : 0) * zoom);
  const maxPanY = Math.max(0, (Number.isFinite(height) ? height : 0) * zoom);
  const rawX = Number.isFinite(viewport?.panX) ? viewport!.panX! : 0;
  const rawY = Number.isFinite(viewport?.panY) ? viewport!.panY! : 0;
  return {
    zoom,
    panX: clamp(rawX, -maxPanX, maxPanX),
    panY: clamp(rawY, -maxPanY, maxPanY),
  };
}

export function zoomViewportAroundPoint(
  current: CanvasViewport,
  nextZoom: number,
  pivotX: number,
  pivotY: number,
  width: number,
  height: number,
): CanvasViewport {
  const z2 = clampCanvasZoom(nextZoom);
  if (z2 <= 1.001) return { zoom: 1, panX: 0, panY: 0 };
  const z1 = clampCanvasZoom(current.zoom);
  const cx = width / 2;
  const cy = height / 2;
  const ratio = z2 / z1;
  const panX = (pivotX - cx) * (1 - ratio) + current.panX * ratio;
  const panY = (pivotY - cy) * (1 - ratio) + current.panY * ratio;
  return clampCanvasViewport({ zoom: z2, panX, panY }, width, height);
}

export interface ContourStartInfo {
  contourIndex: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  signedArea: number;
  winding: 'cw' | 'ccw';
}

function segmentMidpoint(seg: ContourSegment): Point2D | null {
  if (seg.type === 'C') {
    const t = 0.5;
    const mt = 1 - t;
    return {
      x: mt * mt * mt * seg.sx + 3 * mt * mt * t * seg.c1x + 3 * mt * t * t * seg.c2x + t * t * t * seg.ex,
      y: mt * mt * mt * seg.sy + 3 * mt * mt * t * seg.c1y + 3 * mt * t * t * seg.c2y + t * t * t * seg.ey,
    };
  }
  if (seg.type === 'Q') {
    return {
      x: 0.25 * seg.sx + 0.5 * seg.c1x + 0.25 * seg.ex,
      y: 0.25 * seg.sy + 0.5 * seg.c1y + 0.25 * seg.ey,
    };
  }
  return null;
}

export function extractContourStarts(commands: readonly PathCmd[]): ContourStartInfo[] {
  const contours = normalizeClosedContours(commands);
  const out: ContourStartInfo[] = [];

  contours.forEach((segs, contourIndex) => {
    const first = segs[0];
    if (!first) return;
    const [dx, dy] = outgoingTangent(first);
    const len = Math.hypot(dx, dy);
    const tx = len > EPS ? dx / len : 1;
    const ty = len > EPS ? dy / len : 0;

    let area2 = 0;
    for (const seg of segs) {
      const mid = segmentMidpoint(seg);
      if (mid) {
        area2 += seg.sx * mid.y - mid.x * seg.sy;
        area2 += mid.x * seg.ey - seg.ex * mid.y;
      } else {
        area2 += seg.sx * seg.ey - seg.ex * seg.sy;
      }
    }
    const signedArea = area2 * 0.5;
    out.push({
      contourIndex,
      x: first.sx,
      y: first.sy,
      tx,
      ty,
      signedArea,
      winding: signedArea < 0 ? 'cw' : 'ccw',
    });
  });

  return out;
}

export type GlyphNodeKind = 'corner' | 'smooth' | 'handle';

export interface HoveredGlyphNode {
  kind: GlyphNodeKind;
  x: number;
  y: number;
  distPx: number;
  index: number;
}

export function findNearestGlyphNode(
  nodes: ClassifiedGlyphNodes,
  originX: number,
  yBaseline: number,
  scale: number,
  pointerX: number,
  pointerY: number,
  maxDistPx = 12,
): HoveredGlyphNode | null {
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(pointerX) || !Number.isFinite(pointerY)) {
    return null;
  }
  let best: HoveredGlyphNode | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  const checkGroup = (points: readonly Point2D[], kind: GlyphNodeKind, biasPx: number): void => {
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      const sx = originX + pt.x * scale;
      const sy = yBaseline - pt.y * scale;
      const dist = Math.hypot(pointerX - sx, pointerY - sy);
      if (dist > maxDistPx) continue;
      const score = dist + biasPx;
      if (score < bestScore) {
        bestScore = score;
        best = {
          kind,
          x: Math.round(pt.x),
          y: Math.round(pt.y),
          distPx: dist,
          index: i,
        };
      }
    }
  };

  checkGroup(nodes.cornerNodes, 'corner', 0);
  checkGroup(nodes.smoothNodes, 'smooth', 0);
  checkGroup(nodes.handlePoints, 'handle', 1.5);
  return best;
}
