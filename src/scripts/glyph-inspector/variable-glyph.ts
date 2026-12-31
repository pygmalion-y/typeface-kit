/**
 * Variable-font glyph outlines via opentype.js 2.x, generalized to full multi-axis coordinates.
 *
 * Includes a spec-compliant TrueType `gvar` tuple + IUP evaluator because opentype.js 2.0.x
 * runs IUP against already-mutated points and rounds per tuple, which severely distorts
 * multi-axis TrueType variable fonts (e.g. Inter Variable at Weight 900 + Optical Size 20).
 */
import type { OtGlyph, PathCmd, VariableOtFont, VariablePathCacheEntry } from './types';

interface TtfPoint {
  x: number;
  y: number;
  onCurve: boolean;
  lastPointOfContour?: boolean;
}

interface TtfComponent {
  glyphIndex: number;
  dx: number;
  dy: number;
  xScale: number;
  yScale: number;
  scale01: number;
  scale10: number;
  matchedPoints?: readonly [number, number];
}

interface GvarHeader {
  peakTuple?: readonly number[];
  sharedTupleRecordsIndex?: number;
  intermediateStartTuple?: readonly number[];
  intermediateEndTuple?: readonly number[];
  privatePoints: readonly number[];
  deltas: readonly number[];
  deltasY: readonly number[];
}

interface GvarGlyphVariation {
  headers: readonly GvarHeader[];
  sharedPoints: readonly number[];
}

interface AvarAxisSegmentMap {
  axisValueMaps: readonly { fromCoordinate: number; toCoordinate: number }[];
}

type InternalOtGlyph = OtGlyph & {
  points?: readonly TtfPoint[];
  isComposite?: boolean;
  components?: readonly TtfComponent[];
  _advanceWidth?: number;
};

interface InternalVariableFont {
  glyphs: { get: (i: number) => InternalOtGlyph | undefined };
  tables?: {
    fvar?: { axes?: readonly { tag: string; minValue: number; maxValue: number; defaultValue: number }[] };
    avar?: { axisSegmentMaps?: readonly AvarAxisSegmentMap[] };
    gvar?: {
      sharedTuples?: readonly (readonly number[])[];
      glyphVariations?: Record<number, GvarGlyphVariation | undefined>;
    };
    hvar?: unknown;
  };
  variation?: {
    process?: {
      getVariableAdjustment?: (
        gid: number,
        tableName: string,
        parameter: string,
        coords: Record<string, number>,
      ) => number;
    };
  };
}

export function glyphIdAtAxisValue(
  steps: readonly (readonly [number, number])[] | undefined,
  baseGid: number,
  axisValue: number,
): number {
  if (!steps || steps.length === 0) return baseGid;
  let gid = steps[0]![1];
  for (const [from, g] of steps) {
    if (from <= axisValue) gid = g;
    else break;
  }
  return gid;
}

function normalizeCoords(
  font: InternalVariableFont,
  coords: Readonly<Record<string, number>>,
): number[] | null {
  const axes = font.tables?.fvar?.axes;
  if (!axes || axes.length === 0) return null;

  const padded: Record<string, number> = {};
  for (const [tag, value] of Object.entries(coords)) {
    padded[tag.length < 4 ? tag.padEnd(4, ' ') : tag] = value;
  }

  const normalized: number[] = new Array(axes.length);
  for (let i = 0; i < axes.length; i++) {
    const axis = axes[i]!;
    const raw = padded[axis.tag] ?? axis.defaultValue;
    const clamped = Math.min(axis.maxValue, Math.max(axis.minValue, raw));
    if (clamped < axis.defaultValue) {
      const span = axis.defaultValue - axis.minValue;
      normalized[i] = span === 0 ? 0 : (clamped - axis.defaultValue) / span;
    } else if (clamped > axis.defaultValue) {
      const span = axis.maxValue - axis.defaultValue;
      normalized[i] = span === 0 ? 0 : (clamped - axis.defaultValue) / span;
    } else {
      normalized[i] = 0;
    }
  }

  const segmentMaps = font.tables?.avar?.axisSegmentMaps;
  if (segmentMaps) {
    for (let i = 0; i < segmentMaps.length && i < normalized.length; i++) {
      const maps = segmentMaps[i]?.axisValueMaps;
      if (!maps || maps.length === 0) continue;
      const v = normalized[i]!;
      if (v <= maps[0]!.fromCoordinate) {
        normalized[i] = maps[0]!.toCoordinate;
        continue;
      }
      const last = maps[maps.length - 1]!;
      if (v >= last.fromCoordinate) {
        normalized[i] = last.toCoordinate;
        continue;
      }
      for (let j = 1; j < maps.length; j++) {
        const curr = maps[j]!;
        if (v <= curr.fromCoordinate) {
          const prev = maps[j - 1]!;
          const span = curr.fromCoordinate - prev.fromCoordinate;
          normalized[i] =
            span === 0
              ? curr.toCoordinate
              : prev.toCoordinate + ((v - prev.fromCoordinate) / span) * (curr.toCoordinate - prev.toCoordinate);
          break;
        }
      }
    }
  }

  return normalized;
}

function computeTupleScalar(
  header: GvarHeader,
  sharedTuples: readonly (readonly number[])[] | undefined,
  normalized: readonly number[],
): number {
  const peakTuple =
    header.peakTuple ??
    (header.sharedTupleRecordsIndex !== undefined ? sharedTuples?.[header.sharedTupleRecordsIndex] : undefined);
  if (!peakTuple) return 0;

  let scalar = 1;
  for (let a = 0; a < normalized.length; a++) {
    const peak = peakTuple[a] ?? 0;
    if (peak === 0) continue;
    const v = normalized[a]!;
    if (v === peak) continue;

    const start = header.intermediateStartTuple ? (header.intermediateStartTuple[a] ?? 0) : Math.min(0, peak);
    const end = header.intermediateEndTuple ? (header.intermediateEndTuple[a] ?? 0) : Math.max(0, peak);

    if (v <= start || v >= end) return 0;
    if (v < peak) {
      scalar *= (v - start) / (peak - start);
    } else {
      scalar *= (end - v) / (end - peak);
    }
  }
  return scalar;
}

function iupInterpolateRange(
  p1: number,
  p2: number,
  ref1: number,
  ref2: number,
  basePoints: readonly TtfPoint[],
  deltasX: Float64Array,
  deltasY: Float64Array,
): void {
  if (p1 > p2) return;

  for (let axis = 0; axis < 2; axis++) {
    const isX = axis === 0;
    const deltas = isX ? deltasX : deltasY;
    let in1 = isX ? basePoints[ref1]!.x : basePoints[ref1]!.y;
    let in2 = isX ? basePoints[ref2]!.x : basePoints[ref2]!.y;
    let d1 = deltas[ref1]!;
    let d2 = deltas[ref2]!;

    if (in1 > in2) {
      const tmpIn = in1;
      in1 = in2;
      in2 = tmpIn;
      const tmpD = d1;
      d1 = d2;
      d2 = tmpD;
    }

    if (in1 === in2) {
      const fill = d1 === d2 ? d1 : 0;
      for (let p = p1; p <= p2; p++) {
        deltas[p] = fill;
      }
      continue;
    }

    const span = in2 - in1;
    const deltaSpan = d2 - d1;
    for (let p = p1; p <= p2; p++) {
      const coord = isX ? basePoints[p]!.x : basePoints[p]!.y;
      if (coord <= in1) {
        deltas[p] = d1;
      } else if (coord >= in2) {
        deltas[p] = d2;
      } else {
        deltas[p] = d1 + ((coord - in1) / span) * deltaSpan;
      }
    }
  }
}

function iupContour(
  start: number,
  end: number,
  basePoints: readonly TtfPoint[],
  touched: Uint8Array,
  deltasX: Float64Array,
  deltasY: Float64Array,
): void {
  let first = -1;
  let prev = -1;
  for (let i = start; i <= end; i++) {
    if (!touched[i]) continue;
    if (first === -1) {
      first = i;
    } else if (i > prev + 1) {
      iupInterpolateRange(prev + 1, i - 1, prev, i, basePoints, deltasX, deltasY);
    }
    prev = i;
  }

  if (first === -1) return;

  if (first === prev) {
    const dx = deltasX[first]!;
    const dy = deltasY[first]!;
    if (dx === 0 && dy === 0) return;
    for (let i = start; i <= end; i++) {
      if (i !== first) {
        deltasX[i] = dx;
        deltasY[i] = dy;
      }
    }
    return;
  }

  if (prev < end) {
    iupInterpolateRange(prev + 1, end, prev, first, basePoints, deltasX, deltasY);
  }
  if (first > start) {
    iupInterpolateRange(start, first - 1, prev, first, basePoints, deltasX, deltasY);
  }
}

function resolveSimpleGvarPoints(
  basePoints: readonly TtfPoint[],
  variationData: GvarGlyphVariation,
  sharedTuples: readonly (readonly number[])[] | undefined,
  normalized: readonly number[],
): TtfPoint[] {
  const n = basePoints.length;
  const accDx = new Float64Array(n);
  const accDy = new Float64Array(n);

  for (let h = 0; h < variationData.headers.length; h++) {
    const header = variationData.headers[h]!;
    const scalar = computeTupleScalar(header, sharedTuples, normalized);
    if (scalar === 0) continue;

    const tuplePoints = header.privatePoints.length > 0 ? header.privatePoints : variationData.sharedPoints;
    const deltasX = header.deltas;
    const deltasY = header.deltasY;

    if (tuplePoints.length === 0) {
      for (let i = 0; i < n; i++) {
        accDx[i] = accDx[i]! + (deltasX[i] ?? 0) * scalar;
        accDy[i] = accDy[i]! + (deltasY[i] ?? 0) * scalar;
      }
      continue;
    }

    const tupleDx = new Float64Array(n);
    const tupleDy = new Float64Array(n);
    const touched = new Uint8Array(n);

    for (let i = 0; i < tuplePoints.length; i++) {
      const ptIdx = tuplePoints[i]!;
      if (ptIdx < n) {
        touched[ptIdx] = 1;
        tupleDx[ptIdx] = (deltasX[i] ?? 0) * scalar;
        tupleDy[ptIdx] = (deltasY[i] ?? 0) * scalar;
      }
    }

    let contourStart = 0;
    for (let i = 0; i < n; i++) {
      if (basePoints[i]!.lastPointOfContour || i === n - 1) {
        iupContour(contourStart, i, basePoints, touched, tupleDx, tupleDy);
        contourStart = i + 1;
      }
    }

    for (let i = 0; i < n; i++) {
      accDx[i] = accDx[i]! + tupleDx[i]!;
      accDy[i] = accDy[i]! + tupleDy[i]!;
    }
  }

  const out: TtfPoint[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const pt = basePoints[i]!;
    out[i] = {
      x: Math.round(pt.x + accDx[i]!),
      y: Math.round(pt.y + accDy[i]!),
      onCurve: pt.onCurve,
      lastPointOfContour: pt.lastPointOfContour,
    };
  }
  return out;
}

function resolveGvarPoints(
  font: InternalVariableFont,
  glyph: InternalOtGlyph,
  normalized: readonly number[],
  depth = 0,
): TtfPoint[] | null {
  if (depth > 32) return null;
  void glyph.path;
  const gvar = font.tables?.gvar;
  const basePoints = glyph.points;
  if (!gvar || !basePoints || basePoints.length === 0) return null;

  const variationData = gvar.glyphVariations?.[glyph.index];
  if (!variationData) {
    return basePoints.map((pt) => ({ ...pt }));
  }

  if (glyph.isComposite && glyph.components && glyph.components.length > 0) {
    const compCount = glyph.components.length;
    const compDx = new Float64Array(compCount);
    const compDy = new Float64Array(compCount);

    for (let h = 0; h < variationData.headers.length; h++) {
      const header = variationData.headers[h]!;
      const scalar = computeTupleScalar(header, gvar.sharedTuples, normalized);
      if (scalar === 0) continue;

      const tuplePoints = header.privatePoints.length > 0 ? header.privatePoints : variationData.sharedPoints;
      const deltasX = header.deltas;
      const deltasY = header.deltasY;

      if (tuplePoints.length === 0) {
        for (let c = 0; c < compCount; c++) {
          compDx[c] = compDx[c]! + (deltasX[c] ?? 0) * scalar;
          compDy[c] = compDy[c]! + (deltasY[c] ?? 0) * scalar;
        }
      } else {
        for (let i = 0; i < tuplePoints.length; i++) {
          const c = tuplePoints[i]!;
          if (c < compCount) {
            compDx[c] = compDx[c]! + (deltasX[i] ?? 0) * scalar;
            compDy[c] = compDy[c]! + (deltasY[i] ?? 0) * scalar;
          }
        }
      }
    }

    const combined: TtfPoint[] = [];
    for (let c = 0; c < compCount; c++) {
      const comp = glyph.components[c]!;
      if (comp.matchedPoints !== undefined) return null;
      const compGlyph = font.glyphs.get(comp.glyphIndex) as InternalOtGlyph | undefined;
      if (!compGlyph) continue;
      const compPoints = resolveGvarPoints(font, compGlyph, normalized, depth + 1);
      if (!compPoints) continue;
      const dx = comp.dx + Math.round(compDx[c]!);
      const dy = comp.dy + Math.round(compDy[c]!);
      for (let i = 0; i < compPoints.length; i++) {
        const pt = compPoints[i]!;
        combined.push({
          x: Math.round(comp.xScale * pt.x + comp.scale10 * pt.y + dx),
          y: Math.round(comp.scale01 * pt.x + comp.yScale * pt.y + dy),
          onCurve: pt.onCurve,
          lastPointOfContour: pt.lastPointOfContour,
        });
      }
    }
    return combined;
  }

  return resolveSimpleGvarPoints(basePoints, variationData, gvar.sharedTuples, normalized);
}

function pointsToPathCommands(points: readonly TtfPoint[]): PathCmd[] {
  const commands: PathCmd[] = [];
  let contourStart = 0;

  for (let idx = 0; idx < points.length; idx++) {
    if (!points[idx]!.lastPointOfContour && idx < points.length - 1) continue;
    const len = idx - contourStart + 1;
    if (len > 0) {
      let curr = points[idx]!;
      let next = points[contourStart]!;
      if (curr.onCurve) {
        commands.push({ type: 'M', x: curr.x, y: curr.y });
      } else if (next.onCurve) {
        commands.push({ type: 'M', x: next.x, y: next.y });
      } else {
        commands.push({ type: 'M', x: (curr.x + next.x) * 0.5, y: (curr.y + next.y) * 0.5 });
      }

      for (let i = 0; i < len; i++) {
        curr = next;
        next = points[contourStart + ((i + 1) % len)]!;
        if (curr.onCurve) {
          commands.push({ type: 'L', x: curr.x, y: curr.y });
        } else {
          const endX = next.onCurve ? next.x : (curr.x + next.x) * 0.5;
          const endY = next.onCurve ? next.y : (curr.y + next.y) * 0.5;
          commands.push({ type: 'Q', x1: curr.x, y1: curr.y, x: endX, y: endY });
        }
      }
      commands.push({ type: 'Z' });
    }
    contourStart = idx + 1;
  }

  return commands;
}

function commandsBbox(commands: readonly PathCmd[]): { minX: number; minY: number; maxX: number; maxY: number } | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i]!;
    if (cmd.x !== undefined) {
      if (cmd.x < minX) minX = cmd.x;
      if (cmd.x > maxX) maxX = cmd.x;
    }
    if (cmd.x1 !== undefined) {
      if (cmd.x1 < minX) minX = cmd.x1;
      if (cmd.x1 > maxX) maxX = cmd.x1;
    }
    if (cmd.x2 !== undefined) {
      if (cmd.x2 < minX) minX = cmd.x2;
      if (cmd.x2 > maxX) maxX = cmd.x2;
    }
    if (cmd.y !== undefined) {
      if (cmd.y < minY) minY = cmd.y;
      if (cmd.y > maxY) maxY = cmd.y;
    }
    if (cmd.y1 !== undefined) {
      if (cmd.y1 < minY) minY = cmd.y1;
      if (cmd.y1 > maxY) maxY = cmd.y1;
    }
    if (cmd.y2 !== undefined) {
      if (cmd.y2 < minY) minY = cmd.y2;
      if (cmd.y2 > maxY) maxY = cmd.y2;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return undefined;
  }
  return { minX, minY, maxX, maxY };
}

function resolveAdvanceWidth(
  font: InternalVariableFont,
  base: InternalOtGlyph,
  resolvedCoords: Record<string, number>,
): number {
  const getAdj = font.variation?.process?.getVariableAdjustment;
  if (font.tables?.hvar && typeof getAdj === 'function') {
    const baseAw = base._advanceWidth !== undefined ? base._advanceWidth : base.advanceWidth;
    base._advanceWidth = baseAw;
    return Math.round(baseAw + getAdj.call(font.variation!.process, base.index, 'hvar', 'advanceWidth', resolvedCoords));
  }
  return base.advanceWidth;
}

/**
 * Instantiates glyph `gid` at `coords` (multi-axis or single-axis `{ wght: 700 }`).
 * Warms up `base.path` first so opentype.js parses CFF2 charstrings before `getTransform`.
 */
export function variableGlyphOutline(
  font: VariableOtFont,
  gid: number,
  coords: Readonly<Record<string, number>> | string,
  singleValue?: number,
): VariablePathCacheEntry | null {
  const getTransform = font.variation?.getTransform;
  if (typeof getTransform !== 'function') return null;
  const base = font.glyphs.get(gid) as InternalOtGlyph | undefined;
  if (!base) return null;
  void base.path;
  const resolvedCoords: Record<string, number> =
    typeof coords === 'string' ? { [coords]: singleValue ?? 0 } : { ...coords };

  const internalFont = font as unknown as InternalVariableFont;
  if (internalFont.tables?.gvar && base.points && base.points.length > 0) {
    const normalized = normalizeCoords(internalFont, resolvedCoords);
    if (normalized) {
      const variedPoints = resolveGvarPoints(internalFont, base, normalized);
      if (variedPoints) {
        const commands = pointsToPathCommands(variedPoints);
        const bbox = commands.length > 0 ? commandsBbox(commands) : undefined;
        return {
          commands,
          advanceWidth: resolveAdvanceWidth(internalFont, base, resolvedCoords),
          ...(bbox ? { bbox } : {}),
        };
      }
    }
  }

  const instance: OtGlyph = getTransform.call(font.variation, base, resolvedCoords);
  const commands = instance.path.commands;
  const bb = commands.length > 0 ? instance.getBoundingBox?.() : undefined;
  return {
    commands,
    advanceWidth: instance.advanceWidth,
    ...(bb ? { bbox: { minX: bb.x1, minY: bb.y1 ?? 0, maxX: bb.x2, maxY: bb.y2 ?? 0 } } : {}),
  };
}
