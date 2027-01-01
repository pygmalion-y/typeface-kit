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

export const specimenChromeModeSchema = z.enum(['visible', 'shy', 'floating', 'none']);
export type SpecimenChromeMode = z.infer<typeof specimenChromeModeSchema>;

export const specimenDensitySchema = z.enum(['comfortable', 'compact']);
export type SpecimenDensity = z.infer<typeof specimenDensitySchema>;

export const specimenTextCaseSchema = z.enum(['none', 'uppercase', 'lowercase', 'capitalize']);
export type SpecimenTextCase = z.infer<typeof specimenTextCaseSchema>;

export const specimenSyncFieldSchema = z.enum([
  'text',
  'weight',
  'size',
  'lineHeight',
  'letterSpacing',
  'axes',
  'features',
  'align',
  'textCase',
  'kerning',
  'theme',
]);
export type SpecimenSyncField = z.infer<typeof specimenSyncFieldSchema>;

export const specimenUrlSyncSchema = z.union([z.literal(false), z.enum(['hash', 'query'])]);
export type SpecimenUrlSyncMode = z.infer<typeof specimenUrlSyncSchema>;

export const specimenColorSwatchSchema = z.object({
  label: z.string().min(1),
  fg: z.string().min(1),
  bg: z.string().min(1),
});
export type SpecimenColorSwatch = z.infer<typeof specimenColorSwatchSchema>;

export const specimenTextPresetSchema = z.object({
  label: z.string().min(1),
  text: z.string(),
  lang: z.string().optional(),
  dir: z.enum(['ltr', 'rtl', 'auto']).optional(),
});
export type SpecimenTextPreset = z.infer<typeof specimenTextPresetSchema>;

export const specimenToolbarOrderItemSchema = z.enum([
  'metrics',
  'instances',
  'presets',
  'swatches',
  'layout',
  'openType',
]);
export type SpecimenToolbarOrderItem = z.infer<typeof specimenToolbarOrderItemSchema>;

export const specimenToolbarOptionsSchema = z.object({
  /** Show the weight/style selector (default `true`). */
  weight: z.boolean().optional(),
  /** Show the font-size slider (default `true`). */
  size: z.boolean().optional(),
  /** Show the line-height slider (default `true`). */
  lineHeight: z.boolean().optional(),
  /** Show the letter-spacing slider (default `true`). */
  letterSpacing: z.boolean().optional(),
  /** Show alignment buttons (default `true`). */
  align: z.boolean().optional(),
  /** Show column count buttons on phrase/paragraph modes (default `true`). */
  columns: z.boolean().optional(),
  /** Show the OpenType features dropdown (default `true`). */
  openType: z.boolean().optional(),
  /** Show sliders for detected/declared variable axes (beyond the static weight dropdown). */
  axes: z.boolean().optional(),
  /** Show Play/Pause ping-pong animation toggles on variable axis sliders. */
  animateAxes: z.boolean().optional(),
  /** Show `fvar`/`STAT` named instance selector when instances are available. */
  instances: z.boolean().optional(),
  /** Show a text-casing cycle toggle (`none` / `uppercase` / `capitalize` / `lowercase`). */
  textCase: z.boolean().optional(),
  /** Show an optical kerning (`font-kerning`) toggle. */
  kerning: z.boolean().optional(),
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
  /** Optional curated foreground/background color swatch chips. */
  swatches: z.array(specimenColorSwatchSchema).optional(),
  /** Optional sample-text preset selector. */
  presets: z.array(specimenTextPresetSchema).optional(),
  /** Show an "Affect all blocks" sync toggle when `syncGroup` is configured. */
  syncToggle: z.boolean().optional(),
  /** Show a compact "More" toggle on `< 768px` viewports exposing hidden sliders & layout actions. */
  mobileDrawer: z.boolean().optional(),
  /** Optional display order for toolbar groups (`'metrics' | 'presets' | 'swatches' | 'layout' | 'openType'`). */
  order: z.array(specimenToolbarOrderItemSchema).optional(),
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
  /** Initial CSS text-transform casing. */
  textCase: specimenTextCaseSchema.optional(),
  /** Enable/disable optical kerning (`font-kerning`, default `true`). */
  kerning: z.boolean().optional(),
  /** Tie `opsz` optical size automatically to live rendered pixel size (`font-optical-sizing: auto`). */
  autoOpsz: z.boolean().optional(),
  /** Custom pixel sizes for `mode: 'waterfall'` rows. */
  waterfallSizes: z.array(z.number().positive()).min(2).max(24).optional(),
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
  /** Override chrome visibility mode for this block (`visible` | `shy` | `floating` | `none`). */
  chrome: specimenChromeModeSchema.optional(),
  /** Override control density for this block (`comfortable` | `compact`). */
  density: specimenDensitySchema.optional(),
};

const specimenModeDefaultsSchema = z.object(specimenBlockStyleFields);

export const specimenPlaygroundSchema = z.object({
  mode: z.enum(['word', 'phrase', 'paragraph', 'waterfall']).optional(),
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
  chrome: specimenChromeModeSchema.optional(),
  density: specimenDensitySchema.optional(),
  syncGroup: z.string().min(1).optional(),
  syncFields: z.array(specimenSyncFieldSchema).optional(),
  syncUrl: specimenUrlSyncSchema.optional(),
  syncUrlPrefix: z.string().min(1).optional(),
  placeholder: z.string(),
  weightOptions: z.array(typefaceWeightOptionSchema).optional(),
  opentypeFeatureGroups: z.array(typefaceOpenTypeFeatureGroupSchema).optional(),
  toolbar: specimenToolbarOptionsSchema.optional(),
  modeDefaults: z
    .object({
      word: specimenModeDefaultsSchema.optional(),
      phrase: specimenModeDefaultsSchema.optional(),
      paragraph: specimenModeDefaultsSchema.optional(),
      waterfall: specimenModeDefaultsSchema.optional(),
    })
    .optional(),
  playgrounds: z.array(specimenPlaygroundSchema).optional(),
});
