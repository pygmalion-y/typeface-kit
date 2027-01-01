import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  isGlyphInspectorCompactWidth,
  isGlyphInspectorStackedLayout,
} from '../scripts/glyph-inspector/constants';
import { resolveSpecimen, resolveSpecimenToolbarOrder } from '../lib/specimen-config';
import {
  specimenChromeModeSchema,
  specimenDensitySchema,
  specimenSectionSchema,
  specimenToolbarOptionsSchema,
} from '../lib/specimen-schema';
import { DEFAULT_SPECIMEN_LABELS, ZH_CN_SPECIMEN_LABELS } from '../types/labels';
import {
  broadcastSpecimenSync,
  registerSpecimenBlock,
  unregisterSpecimenBlock,
  type SpecimenRuntimeHost,
} from '../scripts/specimen/runtime';
import type { SpecimenStateSnapshot } from '../types/events';

function makeSnapshot(text: string): SpecimenStateSnapshot {
  return {
    mode: 'phrase',
    text,
    size: 48,
    fontWeight: '400',
    fontStyle: 'normal',
    lineHeight: 1.2,
    letterSpacing: 0,
    align: 'left',
    columns: 1,
    lang: '',
    dir: 'ltr',
    writingMode: 'horizontal-tb',
    inverted: false,
    swatch: null,
    axes: {},
    enabledFeatures: [],
    disabledFeatures: [],
  };
}

describe('v0.2 customization schema, resolution, labels, and sync runtime', () => {
  it('validates chrome, density, granular toolbar flags, swatches, presets, and sync options', () => {
    expect(specimenChromeModeSchema.parse('visible')).toBe('visible');
    expect(specimenChromeModeSchema.parse('shy')).toBe('shy');
    expect(specimenChromeModeSchema.parse('floating')).toBe('floating');
    expect(specimenChromeModeSchema.parse('none')).toBe('none');
    expect(specimenDensitySchema.parse('compact')).toBe('compact');

    const toolbar = specimenToolbarOptionsSchema.parse({
      weight: true,
      size: true,
      lineHeight: false,
      letterSpacing: true,
      align: false,
      columns: false,
      openType: true,
      swatches: [{ label: 'Cream', fg: '#1c1917', bg: '#f5f5f4' }],
      presets: [{ label: 'Editorial', text: 'The quick brown fox', lang: 'en', dir: 'ltr' }],
      syncToggle: true,
      mobileDrawer: true,
    });
    expect(toolbar.lineHeight).toBe(false);
    expect(toolbar.swatches).toHaveLength(1);
    expect(toolbar.presets).toHaveLength(1);
    expect(toolbar.mobileDrawer).toBe(true);

    const section = specimenSectionSchema.parse({
      type: 'specimen',
      placeholder: 'Hello',
      chrome: 'shy',
      density: 'compact',
      syncGroup: 'family-a',
      syncFields: ['text', 'weight', 'axes'],
      syncUrl: 'hash',
      syncUrlPrefix: 'demo',
    });
    expect(section.chrome).toBe('shy');
    expect(section.syncGroup).toBe('family-a');
    expect(section.syncUrl).toBe('hash');
  });

  it('propagates section and per-playground chrome & density in resolveSpecimen', () => {
    const resolved = resolveSpecimen({
      placeholder: 'Default',
      chrome: 'shy',
      density: 'compact',
      playgrounds: [
        { text: 'Block 1' },
        { text: 'Block 2', chrome: 'floating', density: 'comfortable' },
      ],
    });
    expect(resolved.blocks[0]?.chrome).toBe('shy');
    expect(resolved.blocks[0]?.density).toBe('compact');
    expect(resolved.blocks[1]?.chrome).toBe('floating');
    expect(resolved.blocks[1]?.density).toBe('comfortable');
  });

  it('ships complete EN and ZH_CN labels for v0.2 controls', () => {
    for (const key of [
      'presetsLabel',
      'swatchesLabel',
      'swatchReset',
      'syncAllLabel',
      'mobileMoreLabel',
      'editValueAria',
    ] as const) {
      expect(DEFAULT_SPECIMEN_LABELS[key].length).toBeGreaterThan(0);
      expect(ZH_CN_SPECIMEN_LABELS[key].length).toBeGreaterThan(0);
    }
  });

  it('broadcastSpecimenSync propagates only to enabled peers in the same group without loops', () => {
    const makeFakeHost = (group: string | null, enabled = true) => {
      const host = {} as Element;
      const editor = {} as HTMLElement;
      const applied: SpecimenStateSnapshot[] = [];
      const block: SpecimenRuntimeHost = {
        editor,
        setActive: vi.fn(),
        handleResize: vi.fn(),
        wantsFontSizeReadout: () => false,
        beginFit: () => null,
        endFit: vi.fn(),
        getSyncGroup: () => group,
        isSyncEnabled: () => enabled,
        applySyncedState: (snap, fields) => {
          applied.push(snap);
          // Attempt re-entrant broadcast; runtime must suppress loops.
          broadcastSpecimenSync(block, group ?? '', snap, fields);
        },
      };
      return { host, block, applied };
    };

    const fakeDoc = {
      addEventListener: vi.fn(),
      fonts: { addEventListener: vi.fn(), ready: Promise.resolve() },
    };
    const fakeRO = vi.fn(function () {
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
    });
    vi.stubGlobal('document', fakeDoc);
    vi.stubGlobal('ResizeObserver', fakeRO);

    const a = makeFakeHost('grp-1', true);
    const b = makeFakeHost('grp-1', true);
    const c = makeFakeHost('grp-1', false);
    const d = makeFakeHost('grp-2', true);

    registerSpecimenBlock(a.host, a.block);
    registerSpecimenBlock(b.host, b.block);
    registerSpecimenBlock(c.host, c.block);
    registerSpecimenBlock(d.host, d.block);

    try {
      const snap = makeSnapshot('Synced text');
      broadcastSpecimenSync(a.block, 'grp-1', snap, new Set(['text']));
      expect(a.applied).toHaveLength(0);
      expect(b.applied).toHaveLength(1);
      expect(b.applied[0]?.text).toBe('Synced text');
      expect(c.applied).toHaveLength(0);
      expect(d.applied).toHaveLength(0);
    } finally {
      unregisterSpecimenBlock(a.host, a.block);
      unregisterSpecimenBlock(b.host, b.block);
      unregisterSpecimenBlock(c.host, c.block);
      unregisterSpecimenBlock(d.host, d.block);
      vi.unstubAllGlobals();
    }
  });

  it('computes glyph inspector compact and stacked modes from container width with MQ fallback', () => {
    // Narrow desktop card (500px container on wide desktop viewport)
    expect(isGlyphInspectorCompactWidth(500, false)).toBe(true);
    expect(isGlyphInspectorStackedLayout(500, false)).toBe(true);

    // Wide desktop container
    expect(isGlyphInspectorCompactWidth(1200, false)).toBe(false);
    expect(isGlyphInspectorStackedLayout(1200, false)).toBe(false);

    // Tablet portrait (780px container, stacked MQ true)
    expect(isGlyphInspectorCompactWidth(780, false)).toBe(false);
    expect(isGlyphInspectorStackedLayout(780, true)).toBe(true);

    // Mobile viewport (360px)
    expect(isGlyphInspectorCompactWidth(360, true)).toBe(true);
    expect(isGlyphInspectorStackedLayout(360, true)).toBe(true);

    // Zero / detached width falls back to viewport MQ (e.g., SSR / JSDOM)
    expect(isGlyphInspectorCompactWidth(0, true)).toBe(true);
    expect(isGlyphInspectorCompactWidth(0, false)).toBe(false);
    expect(isGlyphInspectorStackedLayout(0, true)).toBe(true);
    expect(isGlyphInspectorStackedLayout(0, false)).toBe(false);
  });

  it('preserves Astro slot forwarding and container-query layout tokens', () => {
    const srcDir = path.resolve(import.meta.dirname, '..');
    const specimenAstro = readFileSync(path.join(srcDir, 'components', 'Specimen.astro'), 'utf8');
    expect(specimenAstro).toContain("renderOptionalSlot('toolbar-start')");
    expect(specimenAstro).toContain("renderOptionalSlot('toolbar-end')");
    expect(specimenAstro).toContain("renderOptionalSlot('after-editor')");
    expect(specimenAstro).toContain('toolbar-start-${block.index}');
    expect(specimenAstro).toContain('toolbar-end-${block.index}');
    expect(specimenAstro).toContain('after-editor-${block.index}');

    const blockAstro = readFileSync(path.join(srcDir, 'components', 'SpecimenBlock.astro'), 'utf8');
    expect(blockAstro).toContain("Astro.slots.has('toolbar-start')");
    expect(blockAstro).toContain("Astro.slots.has('toolbar-end')");
    expect(blockAstro).toContain("Astro.slots.has('after-editor')");

    const giCss = readFileSync(path.join(srcDir, 'styles', 'glyph-inspector.css'), 'utf8');
    expect(giCss).toContain('container-type: inline-size');
    expect(giCss).toContain('container-name: tf-gi');
    expect(giCss).toContain('--tf-gi-layout-columns');
    expect(giCss).toContain('--tf-gi-grid-cols');
    expect(giCss).toContain('--tf-gi-canvas-height');
    expect(giCss).not.toMatch(/@container\s+tf-gi[^{]*\{\s*\.tf-gi-root\b/u);
  });

  it('validates toolbar.order and resolves chromeFirst and per-group flex order', () => {
    const parsed = specimenToolbarOptionsSchema.parse({
      order: ['openType', 'layout', 'metrics', 'swatches'],
    });
    expect(parsed.order).toEqual(['openType', 'layout', 'metrics', 'swatches']);

    const defaultOrder = resolveSpecimenToolbarOrder();
    expect(defaultOrder.custom).toBe(false);
    expect(defaultOrder.chromeFirst).toBe(false);
    expect(defaultOrder.chrome).toEqual({ presets: 0, swatches: 1, layout: 2, openType: 3 });

    const custom = resolveSpecimenToolbarOrder(['openType', 'layout', 'metrics', 'swatches']);
    expect(custom.custom).toBe(true);
    expect(custom.chromeFirst).toBe(true);
    expect(custom.chrome).toEqual({ openType: 0, layout: 1, swatches: 2, presets: 3 });

    const metricsFirst = resolveSpecimenToolbarOrder(['metrics', 'openType', 'presets']);
    expect(metricsFirst.chromeFirst).toBe(false);
    expect(metricsFirst.chrome).toEqual({ openType: 0, presets: 1, swatches: 2, layout: 3 });
  });

  it('ships layered theme presets, colorless headless.css, and data-part hooks across SSR templates', () => {
    const srcDir = path.resolve(import.meta.dirname, '..');
    const headless = readFileSync(path.join(srcDir, 'styles', 'headless.css'), 'utf8');
    const editorial = readFileSync(path.join(srcDir, 'styles', 'themes', 'editorial.css'), 'utf8');
    const brutalist = readFileSync(path.join(srcDir, 'styles', 'themes', 'brutalist.css'), 'utf8');

    expect(headless).toContain('@layer typeface-kit.components');
    expect(headless).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    expect(headless).not.toMatch(/\brgba?\s*\(/iu);
    expect(editorial).toContain('@layer typeface-kit.base');
    expect(editorial).toContain('.tf-theme-editorial');
    expect(brutalist).toContain('@layer typeface-kit.base');
    expect(brutalist).toContain('.tf-theme-brutalist');

    const giAstro = readFileSync(path.join(srcDir, 'components', 'GlyphsInspector.astro'), 'utf8');
    for (const part of [
      'data-part="row"',
      'data-part="sidebar"',
      'data-part="toolbar"',
      'data-part="canvas-wrapper"',
      'data-part="canvas"',
      'data-part="panel"',
      'data-part="grid"',
      'data-part="cell"',
      'data-slot-target="toolbar-start"',
      'data-slot-target="toolbar-end"',
      'data-slot-target="canvas-actions"',
      'data-slot-target="before-grid"',
      'data-slot-target="after-grid"',
    ]) {
      expect(giAstro).toContain(part);
    }

    const blockAstro = readFileSync(path.join(srcDir, 'components', 'SpecimenBlock.astro'), 'utf8');
    for (const part of [
      'data-part="toolbar"',
      'data-part="toolbar-metrics"',
      'data-part="toolbar-chrome"',
      'data-part="editor"',
      'data-toolbar-order=',
    ]) {
      expect(blockAstro).toContain(part);
    }
  });
});
