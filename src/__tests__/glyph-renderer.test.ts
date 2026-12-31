import { describe, expect, it, vi } from 'vitest';
import { GLYPH_INSPECTOR_TUNING } from '../scripts/glyph-inspector/constants';
import {
  computeCanvasLayout,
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
});
