/**
 * Pluggable UI & accessibility label dictionaries for Specimen and Glyph Inspector.
 * English defaults ship built-in alongside an optional `ZH_CN_*` preset; callers can
 * override any individual key via the `labels` prop.
 */

export interface SpecimenLabels {
  heading: string;
  controlsAria: string;
  weightPrefix: string;
  fontSize: string;
  lineHeight: string;
  letterSpacing: string;
  layout: string;
  alignmentLabel: string;
  columnsLabel: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  col1: string;
  col2: string;
  col3: string;
  openTypeAria: string;
  openTypeTrigger: string;
  openTypeCompact: string;
  openTypeReset: string;
  openTypeClear: string;
  styleRoman: string;
  styleItalic: string;
  editHint: string;
  languageLabel: string;
  languageAuto: string;
  axesLabel: string;
  directionToggle: string;
  directionLtr: string;
  directionRtl: string;
  writingModeToggle: string;
  invertToggle: string;
  resetText: string;
  copyCss: string;
  cssCopied: string;
  presetsLabel: string;
  swatchesLabel: string;
  swatchReset: string;
  syncAllLabel: string;
  mobileMoreLabel: string;
  editValueAria: string;
  /** Template supporting `{position}` and `{total}`. */
  editorAriaTemplate: string;
  /** Template supporting `{prefix}` and `{value}`. */
  weightAriaTemplate: string;
}

export interface GlyphInspectorLabels {
  heading: string;
  weight: string;
  outline: string;
  scrubHint: string;
  copyHint: string;
  legendAria: string;
  nodeCorner: string;
  nodeSmooth: string;
  nodeHandle: string;
  loading: string;
  loadError: string;
  retry: string;
  copied: string;
  panelAria: string;
  searchPlaceholder: string;
  searchAria: string;
  noMatches: string;
  /** Template supporting `{weight}`. */
  variantJumpAction: string;
  /** Template supporting `{axis}`. */
  axisAriaTemplate: string;
  /** Template supporting `{glyph}`. */
  canvasAriaTemplate: string;
  /** Labels for the five horizontal metric guide lines drawn inside the inspector canvas. */
  metrics: {
    ascender: string;
    capHeight: string;
    xHeight: string;
    baseline: string;
    descender: string;
  };
  /** Optional translators for weight, axis, category, and OpenType group/feature names. */
  formatWeight?: (label: string) => string;
  formatAxis?: (label: string) => string;
  formatCategory?: (name: string) => string;
  formatOpenTypeGroup?: (label: string, explicitZh?: string) => string;
  formatOpenTypeFeature?: (tag: string, fallbackLabel: string, explicitZh?: string) => string;
}

export const DEFAULT_SPECIMEN_LABELS: SpecimenLabels = {
  heading: 'Specimens',
  controlsAria: 'Specimen controls',
  weightPrefix: 'Weight',
  fontSize: 'Font size',
  lineHeight: 'Line height',
  letterSpacing: 'Letter spacing',
  layout: 'Layout',
  alignmentLabel: 'Alignment',
  columnsLabel: 'Columns',
  alignLeft: 'Align left',
  alignCenter: 'Align center',
  alignRight: 'Align right',
  col1: 'One column',
  col2: '2 columns',
  col3: '3 columns',
  openTypeAria: 'OpenType features',
  openTypeTrigger: 'OpenType',
  openTypeCompact: 'OT',
  openTypeReset: 'Reset',
  openTypeClear: 'Clear',
  styleRoman: 'Roman',
  styleItalic: 'Italic',
  editHint: 'Click text to edit',
  languageLabel: 'Language',
  languageAuto: 'Auto',
  axesLabel: 'Axes',
  directionToggle: 'Toggle text direction',
  directionLtr: 'LTR',
  directionRtl: 'RTL',
  writingModeToggle: 'Toggle vertical text',
  invertToggle: 'Invert contrast',
  resetText: 'Reset text',
  copyCss: 'Copy CSS',
  cssCopied: 'CSS copied',
  presetsLabel: 'Sample text',
  swatchesLabel: 'Color palette',
  swatchReset: 'Default colors',
  syncAllLabel: 'Sync all blocks',
  mobileMoreLabel: 'More controls',
  editValueAria: 'Edit value',
  editorAriaTemplate: 'Editable specimen {position} of {total}',
  weightAriaTemplate: '{prefix}: {value}',
};

export const ZH_CN_SPECIMEN_LABELS: SpecimenLabels = {
  heading: '样张',
  controlsAria: '样张控制',
  weightPrefix: '字重',
  fontSize: '字号',
  lineHeight: '行高',
  letterSpacing: '字距',
  layout: '排版',
  alignmentLabel: '对齐方式',
  columnsLabel: '分栏',
  alignLeft: '左对齐',
  alignCenter: '居中对齐',
  alignRight: '右对齐',
  col1: '单栏',
  col2: '双栏',
  col3: '三栏',
  openTypeAria: 'OpenType 特性',
  openTypeTrigger: 'OpenType',
  openTypeCompact: 'OT',
  openTypeReset: '重置',
  openTypeClear: '清空',
  styleRoman: '正体',
  styleItalic: '斜体',
  editHint: '点击文字编辑',
  languageLabel: '语言',
  languageAuto: '自动',
  axesLabel: '可变轴',
  directionToggle: '切换文字方向',
  directionLtr: '从左到右',
  directionRtl: '从右到左',
  writingModeToggle: '切换竖排',
  invertToggle: '反色对比',
  resetText: '重置文本',
  copyCss: '复制 CSS',
  cssCopied: '已复制 CSS',
  presetsLabel: '示例文本',
  swatchesLabel: '配色预设',
  swatchReset: '默认配色',
  syncAllLabel: '同步所有样张',
  mobileMoreLabel: '更多控制',
  editValueAria: '编辑数值',
  editorAriaTemplate: '可编辑样张（第 {position} / {total} 段）',
  weightAriaTemplate: '{prefix}：{value}',
};

export const DEFAULT_GLYPH_INSPECTOR_LABELS: GlyphInspectorLabels = {
  heading: 'Glyphs',
  weight: 'Weight',
  outline: 'Outline',
  scrubHint: 'Drag canvas ↔',
  copyHint: 'Click to copy',
  legendAria: 'Outline node legend',
  nodeCorner: 'Corner',
  nodeSmooth: 'Smooth',
  nodeHandle: 'Handle',
  loading: 'Loading outlines…',
  loadError: 'Could not load font outlines.',
  retry: 'Retry',
  copied: 'Copied',
  panelAria: 'Glyph palette',
  searchPlaceholder: 'Filter glyph or U+…',
  searchAria: 'Filter glyphs',
  noMatches: 'No matching glyphs',
  variantJumpAction: 'Toggle alternate form at weight {weight}',
  axisAriaTemplate: 'Variable axis {axis}',
  canvasAriaTemplate: 'Glyph outline and metrics preview: {glyph}',
  metrics: {
    ascender: 'Ascender',
    capHeight: 'Cap height',
    xHeight: 'X-height',
    baseline: 'Baseline',
    descender: 'Descender',
  },
};

export const ZH_CN_GLYPH_INSPECTOR_LABELS: GlyphInspectorLabels = {
  heading: '字形检视',
  weight: '字重',
  outline: '轮廓',
  scrubHint: '拖动预览区 ↔',
  copyHint: '点击复制',
  legendAria: '轮廓节点图例',
  nodeCorner: '角点',
  nodeSmooth: '平滑点',
  nodeHandle: '控制柄',
  loading: '正在加载字形轮廓…',
  loadError: '无法加载字体轮廓文件。',
  retry: '重试',
  copied: '已复制',
  panelAria: '字形面板',
  searchPlaceholder: '筛选字形或 U+…',
  searchAria: '筛选字形',
  noMatches: '没有匹配的字形',
  variantJumpAction: '在字重 {weight} 切换替换形态',
  axisAriaTemplate: '可变轴：{axis}',
  canvasAriaTemplate: '字形轮廓与度量预览：{glyph}',
  metrics: {
    ascender: '升部线',
    capHeight: '大写字高',
    xHeight: 'x 字高',
    baseline: '基线',
    descender: '降部线',
  },
};

export function mergeSpecimenLabels(overrides?: Partial<SpecimenLabels>): SpecimenLabels {
  if (!overrides) return DEFAULT_SPECIMEN_LABELS;
  return { ...DEFAULT_SPECIMEN_LABELS, ...overrides };
}

export function mergeGlyphInspectorLabels(overrides?: Partial<GlyphInspectorLabels>): GlyphInspectorLabels {
  if (!overrides) return DEFAULT_GLYPH_INSPECTOR_LABELS;
  return {
    ...DEFAULT_GLYPH_INSPECTOR_LABELS,
    ...overrides,
    metrics: {
      ...DEFAULT_GLYPH_INSPECTOR_LABELS.metrics,
      ...overrides.metrics,
    },
  };
}

export function formatTemplate(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/gu, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : '',
  );
}
