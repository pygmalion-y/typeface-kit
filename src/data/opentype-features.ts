export interface TypefaceWeightOption {
  label: string;
  /** Menu token: `400`, `400-italic`, etc. */
  value: string;
}

export type OpenTypeExclusiveGroup =
  | 'figure-style'
  | 'figure-width'
  | 'fraction-style'
  | 'vertical-position'
  | 'glyph-width'
  | 'east-asian-variant';
export type OpenTypeFeatureCategory = 'alternates' | 'case-ligatures' | 'figures' | 'internal';

export interface OpenTypeFeatureMeta {
  tag: string;
  label: string;
  labelZh: string;
  category: OpenTypeFeatureCategory;
  /** Browser default-on feature (must emit `"tag" 0` when disabled). */
  defaultOn?: boolean;
  /** Low-level shaping/positioning feature hidden from the default typographic OpenType list. */
  internal?: boolean;
  /** Features sharing a group turn each other off when enabled. */
  exclusiveGroup?: OpenTypeExclusiveGroup;
  /** Short glyph sample rendered in the specimen font with this feature active. */
  previewSample?: string;
}

/** Canonical filter pill order for typographic OpenType feature categories. */
export const OPENTYPE_TYPOGRAPHIC_CATEGORIES = ['alternates', 'figures', 'case-ligatures'] as const;

/** Editorial showcase order spanning alternates, figures, case, and ligatures. */
export const OPENTYPE_SHOWCASE_ORDER: readonly string[] = [
  'liga',
  'smcp',
  'swsh',
  'ss01',
  'ss02',
  'cv01',
  'onum',
  'zero',
  'frac',
  'afrc',
  'ordn',
  'locl',
  'dlig',
  'calt',
  'lnum',
  'cv02',
  'ss03',
  'ss04',
  'case',
  'c2sc',
  'pcap',
  'c2pc',
  'unic',
  'titl',
  'hlig',
  'pnum',
  'tnum',
  'sups',
  'subs',
  'sinf',
  'fwid',
  'hwid',
  'pwid',
];

/**
 * Canonical OpenType feature metadata shared between specimen presets, schema metadata,
 * localization, and editor state logic.
 */
export const OPENTYPE_FEATURES: Readonly<Record<string, OpenTypeFeatureMeta>> = {
  locl: { tag: 'locl', label: 'Localized Forms', labelZh: '本地化字形', category: 'alternates', previewSample: 'Ş' },
  case: {
    tag: 'case',
    label: 'Case Sensitive Forms',
    labelZh: '大写敏感标点',
    category: 'case-ligatures',
    previewSample: '(H)',
  },
  smcp: { tag: 'smcp', label: 'Small Caps', labelZh: '小型大写字母', category: 'case-ligatures', previewSample: 'Aa' },
  c2sc: {
    tag: 'c2sc',
    label: 'Capitals to Small Caps',
    labelZh: '大写转小型大写',
    category: 'case-ligatures',
    previewSample: 'AB',
  },
  pcap: {
    tag: 'pcap',
    label: 'Petite Caps',
    labelZh: '微型大写字母',
    category: 'case-ligatures',
    previewSample: 'Aa',
  },
  c2pc: {
    tag: 'c2pc',
    label: 'Capitals to Petite Caps',
    labelZh: '大写转微型大写',
    category: 'case-ligatures',
    previewSample: 'AB',
  },
  unic: {
    tag: 'unic',
    label: 'Unicase',
    labelZh: '单大小写',
    category: 'case-ligatures',
    previewSample: 'Aa',
  },
  titl: {
    tag: 'titl',
    label: 'Titling',
    labelZh: '标题体字形',
    category: 'case-ligatures',
    previewSample: 'AB',
  },
  liga: {
    tag: 'liga',
    label: 'Standard Ligatures',
    labelZh: '标准连字',
    category: 'case-ligatures',
    defaultOn: true,
    previewSample: 'fi',
  },
  dlig: {
    tag: 'dlig',
    label: 'Discretionary Ligatures',
    labelZh: '装饰性连字',
    category: 'case-ligatures',
    previewSample: 'st',
  },
  hlig: {
    tag: 'hlig',
    label: 'Historical Ligatures',
    labelZh: '历史连字',
    category: 'case-ligatures',
    previewSample: 'ſt',
  },
  calt: {
    tag: 'calt',
    label: 'Contextual Alternates',
    labelZh: '上下文替换',
    category: 'alternates',
    defaultOn: true,
    previewSample: '0:0',
  },
  swsh: { tag: 'swsh', label: 'Swash', labelZh: '花饰字形', category: 'alternates', previewSample: 'A' },
  lnum: {
    tag: 'lnum',
    label: 'Lining Figures',
    labelZh: '等高数字',
    category: 'figures',
    exclusiveGroup: 'figure-style',
    previewSample: '123',
  },
  onum: {
    tag: 'onum',
    label: 'Oldstyle Figures',
    labelZh: '旧式数字',
    category: 'figures',
    exclusiveGroup: 'figure-style',
    previewSample: '123',
  },
  pnum: {
    tag: 'pnum',
    label: 'Proportional Figures',
    labelZh: '比例数字',
    category: 'figures',
    exclusiveGroup: 'figure-width',
    previewSample: '111',
  },
  tnum: {
    tag: 'tnum',
    label: 'Tabular Figures',
    labelZh: '等宽数字',
    category: 'figures',
    exclusiveGroup: 'figure-width',
    previewSample: '111',
  },
  zero: { tag: 'zero', label: 'Slashed Zero', labelZh: '斜杠零', category: 'figures', previewSample: '0' },
  frac: {
    tag: 'frac',
    label: 'Fractions',
    labelZh: '分数',
    category: 'figures',
    exclusiveGroup: 'fraction-style',
    previewSample: '1/2',
  },
  afrc: {
    tag: 'afrc',
    label: 'Alternative Fractions',
    labelZh: '堆叠分数',
    category: 'figures',
    exclusiveGroup: 'fraction-style',
    previewSample: '1/2',
  },
  ordn: {
    tag: 'ordn',
    label: 'Ordinals',
    labelZh: '序数上标',
    category: 'figures',
    previewSample: '1a',
  },
  sups: {
    tag: 'sups',
    label: 'Superscript',
    labelZh: '上标',
    category: 'figures',
    exclusiveGroup: 'vertical-position',
    previewSample: '12',
  },
  subs: {
    tag: 'subs',
    label: 'Subscript',
    labelZh: '下标',
    category: 'figures',
    exclusiveGroup: 'vertical-position',
    previewSample: '12',
  },
  sinf: {
    tag: 'sinf',
    label: 'Scientific Inferiors',
    labelZh: '科学下标',
    category: 'figures',
    exclusiveGroup: 'vertical-position',
    previewSample: '12',
  },
  fwid: {
    tag: 'fwid',
    label: 'Full Widths',
    labelZh: '全角字形',
    category: 'alternates',
    exclusiveGroup: 'glyph-width',
    previewSample: '(A)',
  },
  pwid: {
    tag: 'pwid',
    label: 'Proportional Widths',
    labelZh: '比例字宽',
    category: 'alternates',
    exclusiveGroup: 'glyph-width',
    previewSample: '(A)',
  },
  hwid: {
    tag: 'hwid',
    label: 'Half Widths',
    labelZh: '半角字形',
    category: 'alternates',
    exclusiveGroup: 'glyph-width',
    previewSample: '(A)',
  },
  twid: {
    tag: 'twid',
    label: 'Third Widths',
    labelZh: '三分之一角字形',
    category: 'alternates',
    exclusiveGroup: 'glyph-width',
  },
  qwid: {
    tag: 'qwid',
    label: 'Quarter Widths',
    labelZh: '四分之一角字形',
    category: 'alternates',
    exclusiveGroup: 'glyph-width',
  },
  jp78: {
    tag: 'jp78',
    label: 'JIS78 Forms',
    labelZh: 'JIS78 字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  jp83: {
    tag: 'jp83',
    label: 'JIS83 Forms',
    labelZh: 'JIS83 字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  jp90: {
    tag: 'jp90',
    label: 'JIS90 Forms',
    labelZh: 'JIS90 字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  jp04: {
    tag: 'jp04',
    label: 'JIS2004 Forms',
    labelZh: 'JIS2004 字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  smpl: {
    tag: 'smpl',
    label: 'Simplified Forms',
    labelZh: '简体字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  trad: {
    tag: 'trad',
    label: 'Traditional Forms',
    labelZh: '繁体字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  hojo: {
    tag: 'hojo',
    label: 'Hojo Kanji Forms',
    labelZh: '补助汉字字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  nlck: {
    tag: 'nlck',
    label: 'NLC Kanji Forms',
    labelZh: 'NLC 汉字字形',
    category: 'alternates',
    exclusiveGroup: 'east-asian-variant',
  },
  ss01: { tag: 'ss01', label: 'Stylistic Set 1', labelZh: '风格集 1', category: 'alternates', previewSample: 'a' },
  ss02: { tag: 'ss02', label: 'Stylistic Set 2', labelZh: '风格集 2', category: 'alternates', previewSample: 'eg' },
  ss03: { tag: 'ss03', label: 'Stylistic Set 3', labelZh: '风格集 3', category: 'alternates', previewSample: 'Q' },
  ss04: { tag: 'ss04', label: 'Stylistic Set 4', labelZh: '风格集 4', category: 'alternates', previewSample: 'g' },
  cv01: { tag: 'cv01', label: 'Character Variant 1', labelZh: '字符变体 1', category: 'alternates', previewSample: 'gQ' },
  cv02: { tag: 'cv02', label: 'Character Variant 2', labelZh: '字符变体 2', category: 'alternates', previewSample: 'gy' },
  cv03: { tag: 'cv03', label: 'Character Variant 3', labelZh: '字符变体 3', category: 'alternates' },
  cv04: { tag: 'cv04', label: 'Character Variant 4', labelZh: '字符变体 4', category: 'alternates' },
  aalt: { tag: 'aalt', label: 'Access All Alternates', labelZh: '全部替换字形', category: 'internal', internal: true },
  ccmp: {
    tag: 'ccmp',
    label: 'Glyph Composition / Decomposition',
    labelZh: '字形组合与分解',
    category: 'internal',
    internal: true,
  },
  dnom: { tag: 'dnom', label: 'Denominators', labelZh: '分母数字', category: 'internal', internal: true },
  numr: { tag: 'numr', label: 'Numerators', labelZh: '分子数字', category: 'internal', internal: true },
  rlig: { tag: 'rlig', label: 'Required Ligatures', labelZh: '必需连字', category: 'internal', internal: true },
  kern: { tag: 'kern', label: 'Kerning', labelZh: '字偶距调整', category: 'internal', internal: true },
  mark: { tag: 'mark', label: 'Mark Positioning', labelZh: '附加符号定位', category: 'internal', internal: true },
  mkmk: { tag: 'mkmk', label: 'Mark-to-Mark Positioning', labelZh: '附加符号间定位', category: 'internal', internal: true },
};

/** Canonical OpenType feature-tag → English human label mapping. */
export const OPENTYPE_FEATURE_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(OPENTYPE_FEATURES).map((meta) => [meta.tag, meta.label]),
);

/** Canonical OpenType feature-tag → Chinese human label mapping. */
export const OPENTYPE_FEATURE_LABELS_ZH: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(OPENTYPE_FEATURES).map((meta) => [meta.tag, meta.labelZh]),
);

/** OpenType feature tags enabled by default in browsers (must emit `"tag" 0` when explicitly disabled). */
export const OPENTYPE_DEFAULT_ON_TAGS: ReadonlySet<string> = new Set(
  Object.values(OPENTYPE_FEATURES)
    .filter((meta) => meta.defaultOn)
    .map((meta) => meta.tag),
);

/** Mapping of mutually-exclusive feature tags to their group identifier. */
export const OPENTYPE_EXCLUSIVE_GROUPS: Readonly<Record<string, OpenTypeExclusiveGroup>> = Object.fromEntries(
  Object.values(OPENTYPE_FEATURES)
    .filter((meta): meta is OpenTypeFeatureMeta & { exclusiveGroup: OpenTypeExclusiveGroup } =>
      Boolean(meta.exclusiveGroup),
    )
    .map((meta) => [meta.tag, meta.exclusiveGroup]),
);

/**
 * Pairwise / group-vs-group conflicts that cannot be represented as a single flat `exclusiveGroup`
 * (for example, `smcp` + `c2sc` combine for `all-small-caps`, while conflicting with `pcap`/`c2pc`,
 * `unic`, and `titl` per CSS Fonts Level 4 `font-variant-caps`).
 */
const OPENTYPE_PAIRWISE_EXCLUSIONS: Readonly<Record<string, readonly string[]>> = {
  smcp: ['pcap', 'c2pc', 'unic', 'titl'],
  c2sc: ['pcap', 'c2pc', 'unic', 'titl'],
  pcap: ['smcp', 'c2sc', 'unic', 'titl'],
  c2pc: ['smcp', 'c2sc', 'unic', 'titl'],
  unic: ['smcp', 'c2sc', 'pcap', 'c2pc', 'titl'],
  titl: ['smcp', 'c2sc', 'pcap', 'c2pc', 'unic'],
};

/** Mutually-exclusive OpenType feature map: enabling a tag disables every conflicting tag. */
export const OPENTYPE_EXCLUSIVE_FEATURES: Readonly<Record<string, readonly string[]>> = (() => {
  const byGroup = new Map<OpenTypeExclusiveGroup, string[]>();
  for (const meta of Object.values(OPENTYPE_FEATURES)) {
    if (!meta.exclusiveGroup) continue;
    const list = byGroup.get(meta.exclusiveGroup) ?? [];
    list.push(meta.tag);
    byGroup.set(meta.exclusiveGroup, list);
  }
  const merged = new Map<string, Set<string>>();
  const addConflict = (a: string, b: string) => {
    if (a === b) return;
    let set = merged.get(a);
    if (!set) {
      set = new Set();
      merged.set(a, set);
    }
    set.add(b);
  };
  for (const tags of byGroup.values()) {
    for (const tag of tags) {
      for (const other of tags) addConflict(tag, other);
    }
  }
  for (const [tag, conflicts] of Object.entries(OPENTYPE_PAIRWISE_EXCLUSIONS)) {
    for (const other of conflicts) {
      addConflict(tag, other);
      addConflict(other, tag);
    }
  }
  const out: Record<string, readonly string[]> = {};
  for (const [tag, conflicts] of merged) {
    out[tag] = [...conflicts];
  }
  return out;
})();

/** Canonical OpenType group heading → Chinese label mapping. */
export const OPENTYPE_GROUP_LABELS_ZH: Readonly<Record<string, string>> = {
  Case: '大小写',
  Ligatures: '连字',
  Figures: '数字',
  Alternates: '替换字形',
  Swashes: '花饰',
  'Character Variants': '字符变体',
  'Stylistic Sets': '风格集',
  Scripts: '上下标',
};

export function getOpenTypeFeatureMeta(tag: string): OpenTypeFeatureMeta | undefined {
  return OPENTYPE_FEATURES[tag.trim().toLowerCase()];
}
