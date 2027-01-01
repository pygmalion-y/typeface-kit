import { describe, expect, it, vi } from 'vitest';
import { GLYPH_INSPECTOR_TUNING } from '../scripts/glyph-inspector/constants';
import {
  classifyGlyphNodes,
  extractContourStarts,
  findNearestGlyphNode,
  zoomViewportAroundPoint,
} from '../scripts/glyph-inspector/outline-geometry';
import {
  computeCanvasLayout,
  computeGlyphOriginX,
  DEFAULT_FONT_METRICS,
  renderGlyphCanvas,
  type CanvasTheme,
  type FontMetrics,
} from '../scripts/glyph-inspector/renderer';
import type { GlyphDrawable } from '../scripts/glyph-inspector/glyph-source';

const TEST_THEME: CanvasTheme = {
  bgColor: '#ffffff',
  bodyColor: '#18181b',
  cornerNodeColor: '#2563eb',
  smoothNodeColor: '#16a34a',
  handleColor: '#6b7280',
  serifFamily: 'serif',
};

function makeMockCtx() {
  const ops: string[] = [];
  const gradientCalls: Array<[number, number, number, number]> = [];
  const fillRects: Array<{ composite: string; x: number; y: number; w: number; h: number }> = [];
  const stack: Array<{ globalCompositeOperation: string; globalAlpha: number }> = [];
  const ctx = {
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: '',
    fillStyle: '' as unknown,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(() => {
      stack.push({
        globalCompositeOperation: ctx.globalCompositeOperation,
        globalAlpha: ctx.globalAlpha,
      });
    }),
    restore: vi.fn(() => {
      const prev = stack.pop();
      if (prev) {
        ctx.globalCompositeOperation = prev.globalCompositeOperation;
        ctx.globalAlpha = prev.globalAlpha;
      }
    }),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(() => {
      ops.push(`fill:${ctx.globalCompositeOperation}`);
    }),
    stroke: vi.fn(() => {
      ops.push(`stroke:${ctx.globalCompositeOperation}`);
    }),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 7 })),
    createLinearGradient: vi.fn((x0: number, y0: number, x1: number, y1: number) => {
      gradientCalls.push([x0, y0, x1, y1]);
      return { addColorStop: vi.fn() };
    }),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fillRects.push({ composite: ctx.globalCompositeOperation, x, y, w, h });
      ops.push(`fillRect:${ctx.globalCompositeOperation}`);
    }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, gradientCalls, fillRects };
}

function makeRectGlyph(advanceWidth: number, xMin = 20, xMax = advanceWidth - 20): GlyphDrawable {
  return {
    advanceWidth,
    xMin,
    xMax,
    yMin: 0,
    yMax: 750,
    commands: [
      { type: 'M', x: xMin, y: 0 },
      { type: 'L', x: xMax, y: 0 },
      { type: 'L', x: xMax, y: 750 },
      { type: 'L', x: xMin, y: 750 },
      { type: 'Z' },
    ],
  };
}

describe('glyph-inspector renderer layout & overflow fade', () => {
  it('caps scale by constant unitsPerEm reference width on portrait canvases', () => {
    const metrics: FontMetrics = { ...DEFAULT_FONT_METRICS, boundsTop: 900, boundsBottom: -300 };
    const width = 380;
    const height = 630;
    const layout = computeCanvasLayout(metrics, width, height, { compact: false });
    const expectedHorizontal =
      (width - 2 * GLYPH_INSPECTOR_TUNING.horizontalFitPaddingDesktop) /
      (metrics.unitsPerEm * GLYPH_INSPECTOR_TUNING.horizontalReferenceEmRatio);
    expect(layout.scale).toBeCloseTo(expectedHorizontal, 6);
  });

  it('keeps metric line y positions identical when glyph width and height change during weight drag', () => {
    const metrics: FontMetrics = { ...DEFAULT_FONT_METRICS, boundsTop: 900, boundsBottom: -300 };
    const lightGlyph = makeRectGlyph(600);
    const heavyWideGlyph: GlyphDrawable = {
      ...makeRectGlyph(1900, -100, 2000),
      yMin: -420,
      yMax: 1050,
    };

    for (const compact of [false, true]) {
      const m1 = makeMockCtx();
      const lines1 = renderGlyphCanvas(m1.ctx, {
        width: 380,
        height: compact ? 250 : 600,
        font: metrics,
        glyph: lightGlyph,
        theme: TEST_THEME,
        flags: { showOutlines: true, draggingAxis: true, skipDragGuides: false, compact },
      });

      const m2 = makeMockCtx();
      const lines2 = renderGlyphCanvas(m2.ctx, {
        width: 380,
        height: compact ? 250 : 600,
        font: metrics,
        glyph: heavyWideGlyph,
        theme: TEST_THEME,
        flags: { showOutlines: true, draggingAxis: true, skipDragGuides: false, compact },
      });

      expect(lines2).toEqual(lines1);
    }
  });

  it('does not apply edge fade when glyph fits inside canvas width', () => {
    const { ctx, gradientCalls, fillRects } = makeMockCtx();
    renderGlyphCanvas(ctx, {
      width: 400,
      height: 500,
      font: DEFAULT_FONT_METRICS,
      glyph: makeRectGlyph(700),
      theme: TEST_THEME,
      flags: { showOutlines: false, draggingAxis: false, skipDragGuides: false, compact: false },
    });
    expect(gradientCalls).toHaveLength(0);
    expect(fillRects).toHaveLength(0);
  });

  it('applies destination-out edge fade only on overflowing edges before stroking metric guides', () => {
    const { ctx, ops, gradientCalls, fillRects } = makeMockCtx();
    renderGlyphCanvas(ctx, {
      width: 400,
      height: 500,
      font: DEFAULT_FONT_METRICS,
      glyph: makeRectGlyph(2400, 0, 2400),
      theme: TEST_THEME,
      flags: { showOutlines: false, draggingAxis: false, skipDragGuides: false, compact: false },
    });
    expect(gradientCalls).toHaveLength(2);
    expect(fillRects).toHaveLength(2);
    expect(fillRects.every((r) => r.composite === 'destination-out')).toBe(true);
    // Metric guide strokes happen after fade and use source-over
    const lastFadeIdx = ops.lastIndexOf('fillRect:destination-out');
    const lastStrokeIdx = ops.lastIndexOf('stroke:source-over');
    expect(lastFadeIdx).toBeGreaterThan(-1);
    expect(lastStrokeIdx).toBeGreaterThan(lastFadeIdx);
  });

  it('zooms around pivot point and resets cleanly back to 100%', () => {
    const zoomed = zoomViewportAroundPoint({ zoom: 1, panX: 0, panY: 0 }, 2, 100, 150, 400, 500);
    expect(zoomed.zoom).toBe(2);
    // Point at (100, 150) relative to center (200, 250) stays pinned on screen.
    expect(200 + zoomed.panX + (100 - 200) * 2).toBeCloseTo(100, 5);
    expect(250 + zoomed.panY + (150 - 250) * 2).toBeCloseTo(150, 5);

    const reset = zoomViewportAroundPoint(zoomed, 1, 200, 250, 400, 500);
    expect(reset).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });

  it('computes zoomed glyph origin, skips overflow fade while zoomed, and draws overlays', () => {
    const metrics: FontMetrics = { ...DEFAULT_FONT_METRICS, boundsTop: 900, boundsBottom: -300 };
    const glyph = makeRectGlyph(600);
    const layout = computeCanvasLayout(metrics, 400, 500, { viewport: { zoom: 2, panX: 40, panY: -20 } });
    expect(layout.zoom).toBe(2);
    expect(layout.scale).toBeCloseTo(layout.baseScale * 2, 6);
    const originX = computeGlyphOriginX(glyph, 400, layout, false);
    expect(Number.isFinite(originX)).toBe(true);

    const { ctx, gradientCalls, fillRects } = makeMockCtx();
    const nodes = classifyGlyphNodes(glyph.commands);
    const hovered = findNearestGlyphNode(nodes, originX, layout.yBaseline, layout.scale, originX + 20 * layout.scale, layout.yBaseline);
    expect(hovered).toMatchObject({ kind: 'corner', x: 20, y: 0 });

    renderGlyphCanvas(ctx, {
      width: 400,
      height: 500,
      font: metrics,
      glyph: { ...glyph, nodes },
      theme: TEST_THEME,
      flags: { showOutlines: true, showBbox: true, showDirection: true, draggingAxis: false, skipDragGuides: false, compact: false },
      viewport: { zoom: 2, panX: 40, panY: -20 },
      hoveredNode: hovered,
    });
    expect(gradientCalls).toHaveLength(0);
    expect(fillRects).toHaveLength(0);
  });

  it('extracts contour start tangent and winding sign and rejects distant node hits', () => {
    const ccw = extractContourStarts(makeRectGlyph(600, 20, 580).commands);
    expect(ccw).toHaveLength(1);
    expect(ccw[0]).toMatchObject({ contourIndex: 0, x: 20, y: 0, tx: 1, ty: 0, winding: 'ccw' });

    const cw = extractContourStarts([
      { type: 'M', x: 20, y: 0 },
      { type: 'L', x: 20, y: 750 },
      { type: 'L', x: 580, y: 750 },
      { type: 'L', x: 580, y: 0 },
      { type: 'Z' },
    ]);
    expect(cw[0]?.winding).toBe('cw');

    const nodes = classifyGlyphNodes(makeRectGlyph(600, 20, 580).commands);
    expect(findNearestGlyphNode(nodes, 100, 300, 0.5, 500, 500, 12)).toBeNull();
  });
});
