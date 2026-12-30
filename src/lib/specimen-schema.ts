/**
 * Zod schemas for typeface specimen sections. Shared by Astro Content Collections and kit consumers.
 */
import { z } from 'astro/zod';

export const typefaceWeightOptionSchema = z.object({
  label: z.string(),
  value: z.string(),
});

export const typefaceOpenTypeFeatureOptionSchema = z.object({
  label: z.string().min(1),
  labelZh: z.string().min(1).optional(),
  tag: z.string().regex(/^[A-Za-z0-9]{4}$/u),
  previewSample: z.string().min(1).optional(),
});

export const typefaceOpenTypeFeatureGroupSchema = z.object({
  label: z.string().min(1),
  labelZh: z.string().min(1).optional(),
  options: z.array(typefaceOpenTypeFeatureOptionSchema).min(1),
});

export const specimenToolbarOptionsSchema = z.object({
  /** Show sliders for detected/declared variable axes (beyond the static weight dropdown). */
  axes: z.boolean().optional(),
  /** Show the Align Right button alongside Left/Center. */
  rightAlign: z.boolean().optional(),
  /** Show the LTR/RTL direction toggle. */
  direction: z.boolean().optional(),
  /** Show the horizontal/vertical writing-mode toggle. */
  writingMode: z.boolean().optional(),
  /** Show a per-block foreground/background contrast invert toggle. */
  invert: z.boolean().optional(),
  /** Show a Reset Text button restoring the initial sample text. */
  reset: z.boolean().optional(),
  /** Show a Copy CSS snippet button. */
  copyCss: z.boolean().optional(),
});

export type SpecimenToolbarOptions = z.infer<typeof specimenToolbarOptionsSchema>;

const specimenBlockStyleFields = {
  weightOptions: z.array(typefaceWeightOptionSchema).optional(),
  /** BCP-47 language tag used for browser shaping (important for `locl`). */
  lang: z.string().optional(),
  /** Initial text direction. */
  dir: z.enum(['ltr', 'rtl', 'auto']).optional(),
  /** Initial CSS writing-mode. */
  writingMode: z.enum(['horizontal-tb', 'vertical-rl']).optional(),
  /** Initial variation axis coordinates (e.g. `{ wght: 500, wdth: 85 }`). */
  axes: z.record(z.string(), z.number()).optional(),
  fontSize: z.string().optional(),
  mobileFontSize: z.string().optional(),
  lineHeight: z.number().optional(),
  letterSpacing: z.string().optional(),
  columns: z.number().int().min(1).max(3).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  /** Initial weight token (`600` or `600-italic`). */
  fontWeight: z.string().optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  /** Raw CSS string, e.g. `"smcp" 1, "lnum" 1`. */
  fontFeatureSettings: z.string().optional(),
  /** Preferred list form, e.g. `opentypeFeatures: [smcp, lnum]`. */
  opentypeFeatures: z.array(z.string().regex(/^[A-Za-z0-9]{4}$/u)).optional(),
  /** Word mode only: set false to skip fluid x scale line fit. */
  fitToLine: z.boolean().optional(),
  fitMin: z.number().optional(),
  fitMax: z.number().optional(),
  fitScale: z.number().optional(),
  inkPadding: z.string().optional(),
  /** Hide this specimen block below the mobile breakpoint (767px). */
  hideOnMobile: z.boolean().optional(),
};

const specimenModeDefaultsSchema = z.object(specimenBlockStyleFields);

export const specimenPlaygroundSchema = z.object({
  mode: z.enum(['word', 'phrase', 'paragraph']).optional(),
  text: z.string(),
  ...specimenBlockStyleFields,
});

export const specimenSectionSchema = z.object({
  type: z.literal('specimen'),
  label: z.string().optional(),
  labelZh: z.string().optional(),
  showHr: z.boolean().default(true),
  contentFullWidth: z.boolean().optional(),
  omitLabelColumn: z.boolean().optional(),
  fontFamily: z.string().optional(),
  textTrim: z.boolean().optional(),
  placeholder: z.string(),
  weightOptions: z.array(typefaceWeightOptionSchema).optional(),
  opentypeFeatureGroups: z.array(typefaceOpenTypeFeatureGroupSchema).optional(),
  toolbar: specimenToolbarOptionsSchema.optional(),
  modeDefaults: z
    .object({
      word: specimenModeDefaultsSchema.optional(),
      phrase: specimenModeDefaultsSchema.optional(),
      paragraph: specimenModeDefaultsSchema.optional(),
    })
    .optional(),
  playgrounds: z.array(specimenPlaygroundSchema).optional(),
});
