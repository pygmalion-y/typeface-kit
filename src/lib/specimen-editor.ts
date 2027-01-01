/**
 * Pure logic behind the specimen editor controller: OpenType feature mutual-exclusivity,
 * responsive font-size slider bounds, variation settings CSS, and white-space decisions.
 */
import { OPENTYPE_DEFAULT_ON_TAGS, OPENTYPE_EXCLUSIVE_FEATURES } from '../data/opentype-features';
import { SPECIMEN_SIZE_BOUNDS } from './specimen-presets';
import type { SpecimenTextCase } from './specimen-schema';

export { OPENTYPE_EXCLUSIVE_FEATURES };

export interface OpenTypeFeatureState {
  enabled: Set<string>;
  disabled: Set<string>;
}

export function resolveExclusiveFeatureConflicts(
  activeFeatures: ReadonlySet<string>,
  feature: string,
  exclusiveMap: Readonly<Record<string, readonly string[]>> = OPENTYPE_EXCLUSIVE_FEATURES,
): string[] {
  const exclusive = exclusiveMap[feature] ?? [];
  return exclusive.filter((conflict) => activeFeatures.has(conflict));
}

export function normalizeExclusiveFeatures(
  tags: Iterable<string>,
  exclusiveMap: Readonly<Record<string, readonly string[]>> = OPENTYPE_EXCLUSIVE_FEATURES,
): Set<string> {
  const out = new Set<string>();
  for (const tag of tags) {
    for (const conflict of resolveExclusiveFeatureConflicts(out, tag, exclusiveMap)) {
      out.delete(conflict);
    }
    out.add(tag);
  }
  return out;
}

export function cloneOpenTypeState(state: OpenTypeFeatureState): OpenTypeFeatureState {
  return {
    enabled: new Set(state.enabled),
    disabled: new Set(state.disabled),
  };
}

export function resolveInitialOpenTypeState(input: {
  authoredEnabled: Iterable<string>;
  authoredDisabled?: Iterable<string>;
  availableTags: ReadonlySet<string>;
  letterSpacingEm: number | null;
  defaultOnTags?: ReadonlySet<string>;
  exclusiveMap?: Readonly<Record<string, readonly string[]>>;
}): OpenTypeFeatureState {
  const defaultOnTags = input.defaultOnTags ?? OPENTYPE_DEFAULT_ON_TAGS;
  const exclusiveMap = input.exclusiveMap ?? OPENTYPE_EXCLUSIVE_FEATURES;
  const enabled = normalizeExclusiveFeatures(
    [...input.authoredEnabled].map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    exclusiveMap,
  );
  const disabled = new Set<string>();
  for (const raw of input.authoredDisabled ?? []) {
    const tag = raw.trim().toLowerCase();
    if (tag && !enabled.has(tag)) disabled.add(tag);
  }
  for (const tag of defaultOnTags) {
    if (!input.availableTags.has(tag) || disabled.has(tag) || enabled.has(tag)) continue;
    if (tag === 'liga' && input.letterSpacingEm !== 0) continue;
    enabled.add(tag);
  }
  return { enabled, disabled };
}

export function toggleOpenTypeFeature(
  state: OpenTypeFeatureState,
  tag: string,
  options?: {
    defaultOnTags?: ReadonlySet<string>;
    exclusiveMap?: Readonly<Record<string, readonly string[]>>;
  },
): OpenTypeFeatureState {
  const normalized = tag.trim().toLowerCase();
  const defaultOnTags = options?.defaultOnTags ?? OPENTYPE_DEFAULT_ON_TAGS;
  const exclusiveMap = options?.exclusiveMap ?? OPENTYPE_EXCLUSIVE_FEATURES;
  const next = cloneOpenTypeState(state);
  if (next.enabled.has(normalized)) {
    next.enabled.delete(normalized);
    if (defaultOnTags.has(normalized)) next.disabled.add(normalized);
    return next;
  }
  for (const conflict of resolveExclusiveFeatureConflicts(next.enabled, normalized, exclusiveMap)) {
    next.enabled.delete(conflict);
    if (defaultOnTags.has(conflict)) next.disabled.add(conflict);
  }
  next.disabled.delete(normalized);
  next.enabled.add(normalized);
  return next;
}

export function clearAllOpenTypeFeatures(
  availableTags: ReadonlySet<string>,
  defaultOnTags: ReadonlySet<string> = OPENTYPE_DEFAULT_ON_TAGS,
): OpenTypeFeatureState {
  const disabled = new Set<string>();
  for (const tag of defaultOnTags) {
    if (availableTags.has(tag)) disabled.add(tag);
  }
  return { enabled: new Set(), disabled };
}

export function previewOpenTypeFeature(
  committed: OpenTypeFeatureState,
  hoveredTag: string,
  options?: {
    defaultOnTags?: ReadonlySet<string>;
    exclusiveMap?: Readonly<Record<string, readonly string[]>>;
  },
): OpenTypeFeatureState | null {
  const normalized = hoveredTag.trim().toLowerCase();
  if (!normalized || committed.enabled.has(normalized)) return null;
  return toggleOpenTypeFeature(committed, normalized, options);
}

export function openTypeStatesEqual(a: OpenTypeFeatureState, b: OpenTypeFeatureState): boolean {
  if (a.enabled.size !== b.enabled.size || a.disabled.size !== b.disabled.size) return false;
  for (const tag of a.enabled) if (!b.enabled.has(tag)) return false;
  for (const tag of a.disabled) if (!b.disabled.has(tag)) return false;
  return true;
}

export function summarizeOpenTypeState(
  state: OpenTypeFeatureState,
  input: {
    authoredEnabled: ReadonlySet<string>;
    letterSpacingEm: number | null;
    defaultOnTags?: ReadonlySet<string>;
  },
): { activeCount: number; hasCustomFeatures: boolean } {
  const defaultOnTags = input.defaultOnTags ?? OPENTYPE_DEFAULT_ON_TAGS;
  const activeCount = state.enabled.size;
  const hasCustomFeatures =
    state.disabled.size > 0 ||
    [...state.enabled].some(
      (tag) =>
        !defaultOnTags.has(tag) || input.authoredEnabled.has(tag) || (tag === 'liga' && input.letterSpacingEm !== 0),
    );
  return { activeCount, hasCustomFeatures };
}

export function formatFontVariationSettings(coords: Readonly<Record<string, number>>): string {
  const entries = Object.entries(coords).filter(([, val]) => Number.isFinite(val));
  if (entries.length === 0) return 'normal';
  return entries.map(([tag, val]) => `"${tag}" ${Number(val.toFixed(2))}`).join(', ');
}

export function clampOpticalSize(px: number, min: number, max: number): number {
  if (!Number.isFinite(px)) return min;
  return Math.min(max, Math.max(min, Number(px.toFixed(1))));
}

const TEXT_CASE_CYCLE: readonly SpecimenTextCase[] = ['none', 'uppercase', 'capitalize', 'lowercase'];

export function nextSpecimenTextCase(current: SpecimenTextCase): SpecimenTextCase {
  const idx = TEXT_CASE_CYCLE.indexOf(current);
  return TEXT_CASE_CYCLE[(idx + 1) % TEXT_CASE_CYCLE.length]!;
}

/** Smooth cosine ping-pong sample between `min` and `max` for variable-axis animation. */
export function samplePingPongAxisValue(
  min: number,
  max: number,
  elapsedMs: number,
  periodMs = 3200,
  step = 1,
): number {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return min;
  const safePeriod = periodMs > 0 ? periodMs : 3200;
  const phase = ((elapsedMs % safePeriod) + safePeriod) % safePeriod;
  const t = 0.5 - 0.5 * Math.cos((phase / safePeriod) * Math.PI * 2);
  const raw = min + t * (max - min);
  const quantized = step > 0 ? Math.round(raw / step) * step : raw;
  const clamped = Math.min(max, Math.max(min, quantized));
  return Number(clamped.toFixed(2));
}

export interface SpecimenSizeBounds {
  min: number;
  max: number;
}

export function resolveResponsiveSizeBounds(
  mode: string,
  inlineWidthPx: number,
  ceilingMax?: number,
): SpecimenSizeBounds {
  const spec =
    mode === 'word' || mode === 'phrase' || mode === 'paragraph' || mode === 'waterfall'
      ? SPECIMEN_SIZE_BOUNDS[mode]
      : SPECIMEN_SIZE_BOUNDS.phrase;
  const ceiling =
    ceilingMax !== undefined && Number.isFinite(ceilingMax) && ceilingMax > 0
      ? Math.max(spec.min, Math.round(ceilingMax))
      : spec.max;
  if (!Number.isFinite(inlineWidthPx) || inlineWidthPx <= 0) {
    return { min: spec.min, max: ceiling };
  }
  const scaled = Math.round(inlineWidthPx * spec.widthRatio);
  const floor = Math.min(spec.floorMax, ceiling);
  const max = Math.max(spec.min, Math.min(ceiling, Math.max(floor, scaled)));
  return { min: spec.min, max };
}

export type EditorWhiteSpaceDecision = { whiteSpace: string; overflowWrap: string | null };

export function resolveEditorWhiteSpace(
  mode: string,
  cols: number,
  lineFit: boolean,
  authorFluid: boolean,
): EditorWhiteSpaceDecision {
  if (cols > 1) return { whiteSpace: 'normal', overflowWrap: null };
  if (mode === 'word') {
    if (lineFit && authorFluid) return { whiteSpace: 'nowrap', overflowWrap: null };
    return { whiteSpace: 'normal', overflowWrap: 'anywhere' };
  }
  if (mode === 'waterfall') return { whiteSpace: 'pre-wrap', overflowWrap: null };
  return { whiteSpace: 'pre-wrap', overflowWrap: null };
}
