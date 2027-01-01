import { describe, expect, it } from 'vitest';
import {
  OPENTYPE_EXCLUSIVE_FEATURES,
  OPENTYPE_EXCLUSIVE_GROUPS,
  OPENTYPE_FEATURES,
} from '../data/opentype-features';
import {
  normalizeExclusiveFeatures,
  previewOpenTypeFeature,
  resolveExclusiveFeatureConflicts,
  toggleOpenTypeFeature,
  type OpenTypeFeatureState,
} from '../lib/specimen-editor';
import { DEFAULT_SPECIMEN_FEATURE_GROUPS } from '../lib/specimen-presets';

const makeState = (enabled: string[] = [], disabled: string[] = []): OpenTypeFeatureState => ({
  enabled: new Set(enabled),
  disabled: new Set(disabled),
});

describe('OpenType feature mutual exclusivity', () => {
  it('treats ordn as an independent numeric feature outside vertical-position', () => {
    expect(OPENTYPE_FEATURES.ordn.exclusiveGroup).toBeUndefined();
    expect(OPENTYPE_EXCLUSIVE_GROUPS.ordn).toBeUndefined();
    expect(OPENTYPE_EXCLUSIVE_FEATURES.ordn).toBeUndefined();
    expect(OPENTYPE_EXCLUSIVE_FEATURES.sups).toEqual(['subs', 'sinf']);
    expect(OPENTYPE_EXCLUSIVE_FEATURES.subs).toEqual(['sups', 'sinf']);
    expect(OPENTYPE_EXCLUSIVE_FEATURES.sinf).toEqual(['sups', 'subs']);

    const afterOrdn = toggleOpenTypeFeature(makeState(['sinf']), 'ordn');
    expect([...afterOrdn.enabled].sort()).toEqual(['ordn', 'sinf']);

    const figures = DEFAULT_SPECIMEN_FEATURE_GROUPS.find((g) => g.label === 'Figures');
    const scripts = DEFAULT_SPECIMEN_FEATURE_GROUPS.find((g) => g.label === 'Scripts');
    expect(figures?.options.map((o) => o.tag)).toContain('ordn');
    expect(scripts?.options.map((o) => o.tag)).not.toContain('ordn');
  });

  it('keeps figure-style and figure-width as independent exclusive pairs', () => {
    let state = toggleOpenTypeFeature(makeState(), 'lnum');
    state = toggleOpenTypeFeature(state, 'tnum');
    expect([...state.enabled].sort()).toEqual(['lnum', 'tnum']);

    state = toggleOpenTypeFeature(state, 'onum');
    expect([...state.enabled].sort()).toEqual(['onum', 'tnum']);

    // Clicking an active exclusive feature toggles it off (returns to font default)
    state = toggleOpenTypeFeature(state, 'onum');
    expect([...state.enabled].sort()).toEqual(['tnum']);
  });

  it('enforces exclusivity for fractions, glyph widths, and East Asian variants', () => {
    expect(resolveExclusiveFeatureConflicts(new Set(['frac']), 'afrc')).toEqual(['frac']);
    expect(resolveExclusiveFeatureConflicts(new Set(['fwid']), 'hwid')).toEqual(['fwid']);
    expect(resolveExclusiveFeatureConflicts(new Set(['jp90']), 'jp04')).toEqual(['jp90']);
    expect(resolveExclusiveFeatureConflicts(new Set(['smpl']), 'trad')).toEqual(['smpl']);
  });

  it('allows smcp + c2sc together while conflicting with pcap, c2pc, unic, and titl', () => {
    let state = toggleOpenTypeFeature(makeState(), 'smcp');
    state = toggleOpenTypeFeature(state, 'c2sc');
    expect([...state.enabled].sort()).toEqual(['c2sc', 'smcp']);

    // Enabling pcap turns off both smcp and c2sc
    state = toggleOpenTypeFeature(state, 'pcap');
    expect([...state.enabled]).toEqual(['pcap']);

    // pcap + c2pc combine for all-petite-caps
    state = toggleOpenTypeFeature(state, 'c2pc');
    expect([...state.enabled].sort()).toEqual(['c2pc', 'pcap']);

    // Enabling unic turns off both pcap and c2pc
    state = toggleOpenTypeFeature(state, 'unic');
    expect([...state.enabled]).toEqual(['unic']);

    // Enabling titl turns off unic
    state = toggleOpenTypeFeature(state, 'titl');
    expect([...state.enabled]).toEqual(['titl']);
  });

  it('resolves authored conflicts with last-wins semantics in normalizeExclusiveFeatures', () => {
    expect([...normalizeExclusiveFeatures(['lnum', 'tnum', 'onum'])]).toEqual(['tnum', 'onum']);
    expect([...normalizeExclusiveFeatures(['smcp', 'c2sc', 'pcap'])]).toEqual(['pcap']);
    expect([...normalizeExclusiveFeatures(['sups', 'ordn', 'subs'])]).toEqual(['ordn', 'subs']);
  });

  it('drops conflicting siblings during hover preview without mutating committed state', () => {
    const committed = makeState(['lnum', 'tnum']);
    const preview = previewOpenTypeFeature(committed, 'onum');
    expect(preview).not.toBeNull();
    expect([...preview!.enabled].sort()).toEqual(['onum', 'tnum']);
    expect([...committed.enabled].sort()).toEqual(['lnum', 'tnum']);
  });
});
