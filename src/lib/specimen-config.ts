/**
 * Build-time resolution of a specimen section into fully resolved block models.
 * Pure and DOM-free; decoupled from any host repository presets or content collections.
 */
import type { FontNamedInstance, VariableAxisConfig } from '../types/font-source';
import {
  DEFAULT_SPECIMEN_FEATURE_GROUPS,
  DEFAULT_SPECIMEN_WEIGHT_OPTIONS,
  DEFAULT_WATERFALL_SIZES,
  SPECIMEN_LINE_HEIGHT_BOUNDS,
  SPECIMEN_SIZE_BOUNDS,
  type SpecimenFeatureGroup,
  type SpecimenWeightOption,
} from './specimen-presets';
import type {
  SpecimenChromeMode,
  SpecimenDensity,
  SpecimenSyncField,
  SpecimenTextCase,
  SpecimenToolbarOptions,
  SpecimenToolbarOrderItem,
  SpecimenUrlSyncMode,
} from './specimen-schema';
import { parseVariableFontStyleToken } from './font-weight-token';
import {
  buildFontFeatureSettingsFromPlaygroundInput,
  fontFeatureSettingsCssFromEnabledTags,
  parseDisabledOpenTypeTagsFromCss,
  parseEnabledOpenTypeTagsFromCss,
} from './opentype-feature-settings';
import {
  normalizeExclusiveFeatures,
  resolveEditorWhiteSpace,
  resolveInitialOpenTypeState,
  summarizeOpenTypeState,
  type EditorWhiteSpaceDecision,
} from './specimen-editor';
import { resolveWeightSet, type ResolvedWeightSet, type WeightOption } from './weight-set';

export { resolveWeightSet, type ResolvedWeightSet, type WeightOption };

export type SpecimenMode = 'word' | 'phrase' | 'paragraph' | 'waterfall';

export type SpecimenToolbarChromeOrderKey = Exclude<SpecimenToolbarOrderItem, 'metrics'>;

export interface ResolvedSpecimenToolbarOrder {
  custom: boolean;
  chromeFirst: boolean;
  chrome: Record<SpecimenToolbarChromeOrderKey, number>;
}

const DEFAULT_TOOLBAR_CHROME_ORDER: readonly SpecimenToolbarChromeOrderKey[] = [
  'instances',
  'presets',
  'swatches',
  'layout',
  'openType',
];

/** Resolves flex ordering for `<type-specimen>` toolbar groups from an optional `toolbar.order` array. */
export function resolveSpecimenToolbarOrder(
  order?: readonly SpecimenToolbarOrderItem[],
): ResolvedSpecimenToolbarOrder {
  const defaultChrome: Record<SpecimenToolbarChromeOrderKey, number> = {
    instances: 0,
    presets: 1,
    swatches: 2,
    layout: 3,
    openType: 4,
  };
  if (!order || order.length === 0) {
    return { custom: false, chromeFirst: false, chrome: defaultChrome };
  }

  const metricsIdx = order.indexOf('metrics');
  const firstChromeIdx = order.findIndex((item) => item !== 'metrics');
  const chromeFirst = firstChromeIdx !== -1 && (metricsIdx === -1 || firstChromeIdx < metricsIdx);

  const orderedChrome: SpecimenToolbarChromeOrderKey[] = [];
  for (const item of order) {
    if (item === 'metrics') continue;
    if (!orderedChrome.includes(item)) orderedChrome.push(item);
  }
  for (const fallback of DEFAULT_TOOLBAR_CHROME_ORDER) {
    if (!orderedChrome.includes(fallback)) orderedChrome.push(fallback);
  }

  const chrome: Record<SpecimenToolbarChromeOrderKey, number> = { ...defaultChrome };
  orderedChrome.forEach((key, idx) => {
    chrome[key] = idx;
  });

  return { custom: true, chromeFirst, chrome };
}

export interface SpecimenPlaygroundInput {
  mode?: SpecimenMode;
  text: string;
  weightOptions?: SpecimenWeightOption[];
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  writingMode?: 'horizontal-tb' | 'vertical-rl';
  textCase?: SpecimenTextCase;
  kerning?: boolean;
  autoOpsz?: boolean;
  waterfallSizes?: readonly number[];
  axes?: Record<string, number>;
  fontSize?: string;
  mobileFontSize?: string;
  lineHeight?: number;
  letterSpacing?: string;
  columns?: number;
  align?: 'left' | 'center' | 'right';
  fontWeight?: string;
  fontStyle?: 'normal' | 'italic';
  fontFeatureSettings?: string;
  opentypeFeatures?: string[];
  fitToLine?: boolean;
  fitMin?: number;
  fitMax?: number;
  fitScale?: number;
  inkPadding?: string;
  hideOnMobile?: boolean;
  chrome?: SpecimenChromeMode;
  density?: SpecimenDensity;
}

export interface SpecimenInput {
  placeholder: string;
  playgrounds?: SpecimenPlaygroundInput[];
  weightOptions?: SpecimenWeightOption[];
  opentypeFeatureGroups?: SpecimenFeatureGroup[];
  textTrim?: boolean;
  chrome?: SpecimenChromeMode;
  density?: SpecimenDensity;
  syncGroup?: string;
  syncFields?: SpecimenSyncField[];
  syncUrl?: SpecimenUrlSyncMode;
  syncUrlPrefix?: string;
  toolbar?: SpecimenToolbarOptions;
  modeDefaults?: {
    word?: Partial<SpecimenPlaygroundInput>;
    phrase?: Partial<SpecimenPlaygroundInput>;
    paragraph?: Partial<SpecimenPlaygroundInput>;
    waterfall?: Partial<SpecimenPlaygroundInput>;
  };
}

export interface ResolveSpecimenOptions {
  defaultFeatureGroups?: readonly SpecimenFeatureGroup[];
  defaultWeightOptions?: readonly SpecimenWeightOption[];
  availableAxes?: readonly VariableAxisConfig[];
  namedInstances?: readonly FontNamedInstance[];
}

export interface ResolvedSpecimenBlock {
  index: number;
  mode: SpecimenMode;
  text: string;
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  writingMode?: 'horizontal-tb' | 'vertical-rl';
  textCase: SpecimenTextCase;
  kerning: boolean;
  autoOpsz: boolean;
  waterfallSizes: number[];
  axisValues: Record<string, number>;
  fontSize: string;
  mobileFontSize: string;
  lineHeight: number;
  lineHeightMin: number;
  lineHeightMax: number;
  letterSpacing: string;
  letterSpacingEm: number | null;
  columns: number;
  align: 'left' | 'center' | 'right';
  weightValue: string;
  weightLabel: string;
  fontWeight: string;
  fontStyle: 'normal' | 'italic';
  weightSet: number;
  featureTags: string[];
  disabledFeatureTags: string[];
  initialOpenType: { activeCount: number; hasCustomFeatures: boolean };
  fontFeatureSettings: string;
  fit: { enabled: boolean; min: number; max: number; scale: number };
  sizeMin: number;
  sizeMax: number;
  inkPadding?: string;
  hideOnMobile: boolean;
  chrome?: SpecimenChromeMode;
  density?: SpecimenDensity;
  whiteSpace: EditorWhiteSpaceDecision;
}

export interface ResolvedSpecimen {
  blocks: ResolvedSpecimenBlock[];
  weightSets: ResolvedWeightSet[];
  featureGroups: SpecimenFeatureGroup[];
  axes: VariableAxisConfig[];
  namedInstances: FontNamedInstance[];
}

const EM_RE = /^(-?(?:\d+\.?\d*|\.\d+))em$/u;

export function parseEmValue(value: string): number | null {
  const m = EM_RE.exec(value.trim());
  return m ? Number(m[1]) : null;
}

export function inferSpecimenMode(item: Pick<SpecimenPlaygroundInput, 'mode' | 'text' | 'columns'>): SpecimenMode {
  if (item.mode) return item.mode;
  if (item.columns && item.columns > 1) return 'paragraph';
  if (/\n/u.test(item.text)) return 'paragraph';
  return /\s/u.test(item.text) ? 'phrase' : 'word';
}

function nonEmpty<T>(list: readonly T[] | undefined): list is readonly T[] {
  return Array.isArray(list) && list.length > 0;
}

export function resolveSpecimen(input: SpecimenInput, options?: ResolveSpecimenOptions): ResolvedSpecimen {
  const fallbackWeights = nonEmpty(options?.defaultWeightOptions)
    ? options.defaultWeightOptions
    : DEFAULT_SPECIMEN_WEIGHT_OPTIONS;
  const sectionWeights = nonEmpty(input.weightOptions) ? [...input.weightOptions] : [...fallbackWeights];
  const fallbackGroups = nonEmpty(options?.defaultFeatureGroups)
    ? options.defaultFeatureGroups
    : DEFAULT_SPECIMEN_FEATURE_GROUPS;
  const featureGroups = nonEmpty(input.opentypeFeatureGroups)
    ? input.opentypeFeatureGroups.map((g) => ({
        label: g.label,
        ...(g.labelZh ? { labelZh: g.labelZh } : {}),
        options: g.options.map((opt) => ({
          label: opt.label,
          ...(opt.labelZh ? { labelZh: opt.labelZh } : {}),
          tag: opt.tag,
          ...(opt.previewSample ? { previewSample: opt.previewSample } : {}),
        })),
      }))
    : fallbackGroups.map((g) => ({
        label: g.label,
        ...(g.labelZh ? { labelZh: g.labelZh } : {}),
        options: g.options.map((opt) => ({ ...opt })),
      }));
  const availableFeatureTags = new Set(
    featureGroups.flatMap((g) => g.options.map((opt) => opt.tag.trim().toLowerCase())),
  );
  const axes: VariableAxisConfig[] = nonEmpty(options?.availableAxes)
    ? options.availableAxes.map((a) => ({
        tag: a.tag,
        label: a.label || a.tag.toUpperCase(),
        min: a.min,
        max: a.max,
        default: Math.min(a.max, Math.max(a.min, a.default)),
        step: a.step && a.step > 0 ? a.step : 1,
        dragStep: a.dragStep && a.dragStep > 0 ? a.dragStep : 1,
      }))
    : [];
  const namedInstances: FontNamedInstance[] = nonEmpty(options?.namedInstances)
    ? options.namedInstances.map((inst) => ({
        name: inst.name,
        coordinates: { ...inst.coordinates },
      }))
    : [];
  const hasOpszAxis = axes.some((a) => a.tag === 'opsz');

  const weightSets: ResolvedWeightSet[] = [];
  const weightSetIndexByKey = new Map<string, number>();
  const weightSetIndex = (rawOptions: SpecimenWeightOption[]): number => {
    const key = JSON.stringify(rawOptions);
    const existing = weightSetIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const index = weightSets.length;
    weightSets.push(resolveWeightSet(rawOptions));
    weightSetIndexByKey.set(key, index);
    return index;
  };

  const playgrounds: SpecimenPlaygroundInput[] = nonEmpty(input.playgrounds)
    ? [...input.playgrounds]
    : [{ text: input.placeholder }];

  const blocks = playgrounds.map((rawItem, index): ResolvedSpecimenBlock => {
    const mode = inferSpecimenMode(rawItem);
    const modeDefault = input.modeDefaults?.[mode];
    const item: SpecimenPlaygroundInput = modeDefault ? { ...modeDefault, ...rawItem } : rawItem;
    const isWord = mode === 'word';
    const bounds = SPECIMEN_SIZE_BOUNDS[mode];
    const rawWeightOptions = nonEmpty(item.weightOptions) ? [...item.weightOptions] : sectionWeights;
    const wsIdx = weightSetIndex(rawWeightOptions);
    const rawWeightValue = String(item.fontWeight ?? rawWeightOptions[0]?.value ?? '400');
    const { weight, italic } = parseVariableFontStyleToken(rawWeightValue, { fallbackNumericWeight: '400' });
    const fontStyle: 'normal' | 'italic' = item.fontStyle ?? (italic ? 'italic' : 'normal');
    const weightValue =
      fontStyle === 'italic' &&
      !rawWeightValue.endsWith('-italic') &&
      rawWeightOptions.some((opt) => opt.value === `${weight}-italic`)
        ? `${weight}-italic`
        : rawWeightValue;
    const weightLabel = rawWeightOptions.find((opt) => opt.value === weightValue)?.label ?? weightValue;

    const authoredFeatures = buildFontFeatureSettingsFromPlaygroundInput(item);
    const featureTags = [...normalizeExclusiveFeatures(parseEnabledOpenTypeTagsFromCss(authoredFeatures))];
    const enabledSet = new Set(featureTags);
    const disabledTags = [...parseDisabledOpenTypeTagsFromCss(authoredFeatures)].filter((tag) => !enabledSet.has(tag));
    const fontFeatureParts = [
      ...(featureTags.length > 0 ? [fontFeatureSettingsCssFromEnabledTags(enabledSet)] : []),
      ...disabledTags.map((tag) => `"${tag}" 0`),
    ];
    const fontFeatureSettings = fontFeatureParts.length > 0 ? fontFeatureParts.join(', ') : authoredFeatures;

    const columns = item.columns ?? 1;
    const fitEnabled = isWord && item.fitToLine !== false;
    const fitMax = item.fitMax ?? 1000;
    const lineHeight = item.lineHeight ?? (isWord ? 0.95 : 1.3);
    const letterSpacing = item.letterSpacing ?? (isWord ? '-0.02em' : '-0.01em');
    const letterSpacingEm = parseEmValue(letterSpacing);
    const initialOtState = resolveInitialOpenTypeState({
      authoredEnabled: featureTags,
      authoredDisabled: disabledTags,
      availableTags: availableFeatureTags,
      letterSpacingEm,
    });
    const initialOpenType = summarizeOpenTypeState(initialOtState, {
      authoredEnabled: enabledSet,
      letterSpacingEm,
    });

    const axisValues: Record<string, number> = {};
    for (const axis of axes) {
      const explicit = item.axes?.[axis.tag];
      const fallback = axis.tag === 'wght' ? Number(weight) || axis.default : axis.default;
      axisValues[axis.tag] = Math.min(axis.max, Math.max(axis.min, Number.isFinite(explicit) ? explicit! : fallback));
    }
    if (item.axes) {
      for (const [tag, val] of Object.entries(item.axes)) {
        if (!(tag in axisValues) && Number.isFinite(val)) axisValues[tag] = val;
      }
    }

    const waterfallSizes =
      Array.isArray(item.waterfallSizes) && item.waterfallSizes.length >= 2
        ? item.waterfallSizes.filter((n) => Number.isFinite(n) && n > 0)
        : [...DEFAULT_WATERFALL_SIZES];
    const resolvedWaterfallSizes = waterfallSizes.length >= 2 ? waterfallSizes : [...DEFAULT_WATERFALL_SIZES];
    const textCase: SpecimenTextCase = item.textCase ?? 'none';
    const kerning = item.kerning !== false;
    const autoOpsz =
      typeof item.autoOpsz === 'boolean'
        ? item.autoOpsz
        : hasOpszAxis && item.axes?.opsz === undefined;

    return {
      index,
      mode,
      text: item.text,
      lang: item.lang,
      dir: item.dir,
      writingMode: item.writingMode,
      textCase,
      kerning,
      autoOpsz,
      waterfallSizes: resolvedWaterfallSizes,
      axisValues,
      fontSize:
        item.fontSize ?? (isWord ? 'clamp(2rem, calc(100vw * 60 / 1680), 24rem)' : 'clamp(1.2rem, 2.8vw, 3.5vw)'),
      mobileFontSize:
        item.mobileFontSize ??
        (isWord ? 'clamp(1.65rem, calc(100vw * 44 / 430), 3.4rem)' : mode === 'paragraph' ? '5.5vw' : '8vw'),
      lineHeight,
      lineHeightMin: Math.min(SPECIMEN_LINE_HEIGHT_BOUNDS.min, lineHeight),
      lineHeightMax: Math.max(SPECIMEN_LINE_HEIGHT_BOUNDS.max, lineHeight),
      letterSpacing,
      letterSpacingEm,
      columns,
      align: item.align ?? 'left',
      weightValue,
      weightLabel,
      fontWeight: weight,
      fontStyle,
      weightSet: wsIdx,
      featureTags,
      disabledFeatureTags: disabledTags,
      initialOpenType,
      fontFeatureSettings,
      fit: {
        enabled: fitEnabled,
        min: item.fitMin ?? (isWord ? 1 : 12),
        max: fitMax,
        scale: item.fitScale ?? 1,
      },
      sizeMin: bounds.min,
      sizeMax: fitEnabled ? Math.max(bounds.max, fitMax) : bounds.max,
      inkPadding: item.inkPadding,
      hideOnMobile: item.hideOnMobile ?? false,
      chrome: item.chrome ?? input.chrome,
      density: item.density ?? input.density,
      whiteSpace: resolveEditorWhiteSpace(mode, columns, fitEnabled, true),
    };
  });

  return { blocks, weightSets, featureGroups, axes, namedInstances };
}
