/**
 * Pure, host-independent defaults for specimen sections.
 */
import { getOpenTypeFeatureMeta, type TypefaceWeightOption } from '../data/opentype-features';

export type SpecimenWeightOption = TypefaceWeightOption;

export interface SpecimenFeatureOption {
  label: string;
  labelZh?: string;
  /** Four-character OpenType feature tag. */
  tag: string;
  previewSample?: string;
}

export interface SpecimenFeatureGroup {
  label: string;
  labelZh?: string;
  options: SpecimenFeatureOption[];
}

export const DEFAULT_SPECIMEN_WEIGHT_OPTIONS: readonly SpecimenWeightOption[] = [{ label: 'Regular', value: '400' }];

export const DEFAULT_GLYPH_INSPECTOR_WEIGHT_OPTIONS: readonly SpecimenWeightOption[] = [
  { label: 'Thin 100', value: '100' },
  { label: 'ExtraLight 200', value: '200' },
  { label: 'Light 300', value: '300' },
  { label: 'Regular 400', value: '400' },
  { label: 'Medium 500', value: '500' },
  { label: 'SemiBold 600', value: '600' },
  { label: 'Bold 700', value: '700' },
  { label: 'ExtraBold 800', value: '800' },
  { label: 'Black 900', value: '900' },
];

const featureOption = (tag: string): SpecimenFeatureOption => {
  const meta = getOpenTypeFeatureMeta(tag);
  return {
    label: meta?.label ?? tag,
    labelZh: meta?.labelZh,
    tag,
    previewSample: meta?.previewSample,
  };
};

export const DEFAULT_SPECIMEN_FEATURE_GROUPS: readonly SpecimenFeatureGroup[] = [
  { label: 'Case', options: [featureOption('smcp'), featureOption('c2sc'), featureOption('case')] },
  {
    label: 'Ligatures',
    options: [featureOption('liga'), featureOption('dlig'), featureOption('hlig'), featureOption('calt')],
  },
  {
    label: 'Figures',
    options: [
      featureOption('lnum'),
      featureOption('onum'),
      featureOption('pnum'),
      featureOption('tnum'),
      featureOption('zero'),
      featureOption('frac'),
      featureOption('ordn'),
    ],
  },
  {
    label: 'Stylistic Sets',
    options: [featureOption('ss01'), featureOption('ss02'), featureOption('ss03'), featureOption('ss04')],
  },
  {
    label: 'Scripts',
    options: [featureOption('sups'), featureOption('subs'), featureOption('sinf')],
  },
];

export const DEFAULT_WATERFALL_SIZES: readonly number[] = [72, 56, 42, 32, 24, 18, 14, 12];

export const SPECIMEN_SIZE_BOUNDS = {
  word: { min: 12, max: 800, floorMax: 160, widthRatio: 0.5 },
  phrase: { min: 8, max: 320, floorMax: 80, widthRatio: 0.22 },
  paragraph: { min: 6, max: 80, floorMax: 36, widthRatio: 0.06 },
  waterfall: { min: 8, max: 160, floorMax: 72, widthRatio: 0.12 },
} as const;

export const SPECIMEN_LINE_HEIGHT_BOUNDS = {
  min: 0.75,
  max: 2.2,
  step: 0.05,
} as const;
