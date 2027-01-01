import { describe, expect, it, vi } from 'vitest';
import { resolveSpecimen } from '../lib/specimen-config';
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
        queueFit: vi.fn(),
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
});
