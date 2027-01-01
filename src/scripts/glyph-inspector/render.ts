/**
 * Pure-DOM standalone renderer for `<glyph-inspector>` (zero `innerHTML` / template-string sinks).
 * Used ONLY when `<glyph-inspector>` is mounted empty (Vanilla JS, React, Vue, Svelte, Solid);
 * Astro SSR markup skips this completely to preserve zero-CLS pre-rendered HTML.
 */
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import {
  makeGlyphCategory,
  normalizeVariableAxes,
  type GlyphCategory,
  type GlyphCellRef,
  type GlyphInspectorDensity,
  type GlyphInspectorLayout,
  type GlyphVariableFont,
} from '../../lib/glyph-inspector-model';
import { DEFAULT_GLYPH_INSPECTOR_WEIGHT_OPTIONS } from '../../lib/specimen-presets';
import { formatGlyphMeta, unicodeTagText } from '../../lib/unicode-tag';
import { resolveWeightSet } from '../../lib/weight-set';
import type { GlyphIdTable } from '../../node/glyph-ids';
import type { KitControlClassNames } from '../../types/class-names';
import {
  formatTemplate,
  mergeGlyphInspectorLabels,
  ZH_CN_GLYPH_INSPECTOR_LABELS,
  type GlyphInspectorLabels,
} from '../../types/labels';
import type { PrebakedGlyphOutlinesPayload, ProtectionConfig } from '../../types/protection';

export interface GlyphCategorySimpleInput {
  name: string;
  chars: string | readonly string[];
  features?: string;
  lang?: string;
}

export interface GlyphInspectorRenderProps {
  fontFamily?: string;
  fontUrl?: string;
  fontSources?: Readonly<Record<string, string>>;
  categories?: readonly (GlyphCategory | GlyphCategorySimpleInput)[];
  chars?: string;
  weightOptions?: readonly { label: string; value: string }[];
  selectedWeight?: string;
  variableFont?: GlyphVariableFont | null;
  glyphIds?: GlyphIdTable | null;
  initial?: GlyphCellRef;
  canvasCursor?: string;
  searchable?: boolean;
  layout?: GlyphInspectorLayout;
  density?: GlyphInspectorDensity;
  locale?: string;
  labels?: Partial<GlyphInspectorLabels>;
  protection?: ProtectionConfig;
  prebakedData?: PrebakedGlyphOutlinesPayload;
  romanLabel?: string;
  italicLabel?: string;
  classNames?: KitControlClassNames;
  idPrefix?: string;
  primaryFaceId?: string;
}

const DEFAULT_ASCII_CATEGORIES: readonly GlyphCategorySimpleInput[] = [
  { name: 'Uppercase', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: 'Lowercase', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { name: 'Figures', chars: '0123456789' },
  { name: 'Punctuation', chars: '.,:;!?-–—()[]{}&@#%' },
];

const INSPECTOR_SLOT_NAMES = [
  'toolbar-start',
  'toolbar-end',
  'canvas-actions',
  'before-grid',
  'after-grid',
] as const;

type InspectorSlotName = (typeof INSPECTOR_SLOT_NAMES)[number];

const SVG_NS = 'http://www.w3.org/2000/svg';
let autoInspectorCounter = 0;

/** Collects and detaches user-supplied Light DOM slot children so they survive re-renders. */
function collectInspectorSlottedChildren(host: HTMLElement): Record<InspectorSlotName, Element[]> {
  const buckets: Record<InspectorSlotName, Element[]> = {
    'toolbar-start': [],
    'toolbar-end': [],
    'canvas-actions': [],
    'before-grid': [],
    'after-grid': [],
  };
  const candidates = host.querySelectorAll('[data-slot], [slot]');
  for (const el of Array.from(candidates)) {
    const name = (el.getAttribute('data-slot') ?? el.getAttribute('slot') ?? '').trim() as InspectorSlotName;
    if (!INSPECTOR_SLOT_NAMES.includes(name)) continue;
    if (el.closest('glyph-inspector') !== host) continue;
    el.remove();
    buckets[name].push(el);
  }
  return buckets;
}

function addClasses(el: Element, classes: Array<string | undefined | false | null>): void {
  for (const item of classes) {
    if (!item) continue;
    for (const token of item.split(/\s+/u)) {
      if (token) el.classList.add(token);
    }
  }
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  classes?: Array<string | undefined | false | null>,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (classes) addClasses(el, classes);
  return el;
}

function normalizeCategories(props: GlyphInspectorRenderProps): GlyphCategory[] {
  if (props.categories && props.categories.length > 0) {
    return props.categories.map((cat) => {
      if ('cells' in cat && Array.isArray(cat.cells)) return cat as GlyphCategory;
      const simple = cat as GlyphCategorySimpleInput;
      const chars = Array.isArray(simple.chars) ? [...simple.chars] : [...simple.chars];
      return makeGlyphCategory(
        { name: simple.name, features: simple.features ?? '', ...(simple.lang ? { lang: simple.lang } : {}), nameCells: false },
        chars.map((ch) => ({ key: ch, label: ch })),
      );
    });
  }
  if (props.chars && props.chars.length > 0) {
    return [
      makeGlyphCategory(
        { name: 'Glyphs', features: '', nameCells: false },
        [...props.chars].map((ch) => ({ key: ch, label: ch })),
      ),
    ];
  }
  return DEFAULT_ASCII_CATEGORIES.map((simple) =>
    makeGlyphCategory(
      { name: simple.name, features: '', nameCells: false },
      [...simple.chars].map((ch) => ({ key: ch, label: ch })),
    ),
  );
}

/** Renders full `<glyph-inspector>` Light DOM using pure DOM APIs (zero `innerHTML`). */
export function renderGlyphInspectorDom(host: HTMLElement, props: GlyphInspectorRenderProps): void {
  const doc = host.ownerDocument;
  const slotted = collectInspectorSlottedChildren(host);
  const layout: GlyphInspectorLayout = props.layout ?? 'split';
  const density: GlyphInspectorDensity = props.density ?? 'comfortable';
  const locale = props.locale ?? 'en';
  const isZh = locale.toLowerCase().startsWith('zh');
  const ariaSeparator = isZh ? '：' : ': ';
  const labels = mergeGlyphInspectorLabels(
    props.labels
      ? { ...(isZh ? ZH_CN_GLYPH_INSPECTOR_LABELS : {}), ...props.labels }
      : isZh
        ? ZH_CN_GLYPH_INSPECTOR_LABELS
        : undefined,
  );
  const classNames = props.classNames;
  const protection = props.protection ?? { enabled: false };
  const protectionMode = protection.enabled ? protection.glyphOutlines : 'direct';
  const idPrefix = props.idPrefix?.trim() || `tf-gi-${++autoInspectorCounter}`;
  const fontFamily = props.fontFamily ?? 'var(--tf-font-ui)';
  const categories = normalizeCategories(props);
  const initial: GlyphCellRef = props.initial ?? { category: 0, cell: 0 };
  const initialCategory = categories[initial.category] ?? categories[0]!;
  const initialCell = initialCategory.cells[initial.cell] ?? initialCategory.cells[0]!;

  const formatWeight = (raw: string) => (labels.formatWeight ? labels.formatWeight(raw) : raw);
  const formatAxis = (raw: string) => (labels.formatAxis ? labels.formatAxis(raw) : raw);
  const formatCategory = (raw: string) => (labels.formatCategory ? labels.formatCategory(raw) : raw);

  const rawWeightOptions = props.weightOptions?.length
    ? [...props.weightOptions]
    : [...DEFAULT_GLYPH_INSPECTOR_WEIGHT_OPTIONS];
  const weightOptions = rawWeightOptions.map((o) => ({ ...o, label: formatWeight(o.label) }));
  const selectedWeight =
    props.selectedWeight && weightOptions.some((o) => o.value === props.selectedWeight)
      ? props.selectedWeight
      : (weightOptions[0]?.value ?? '400');
  const { weight: giWeight, italic: giItalic } = parseVariableFontStyleToken(selectedWeight);
  const weightSet = resolveWeightSet(weightOptions);

  const safeVariableFont: GlyphVariableFont | null = props.variableFont
    ? protection.enabled
      ? { ...props.variableFont, url: undefined, italicUrl: undefined }
      : props.variableFont
    : null;
  const axes = safeVariableFont ? normalizeVariableAxes(safeVariableFont) : [];
  const primaryAxis = axes[0] ?? null;
  const extraAxes = axes.slice(1);
  const canvasCursor = props.canvasCursor ?? (primaryAxis ? 'ew-resize' : 'default');

  host.classList.add('tf-gi-root', 'glyph-inspector-root');
  host.dataset.glyphInspectorRoot = '';
  host.dataset.nosnippet = '';
  host.dataset.locale = locale;
  host.dataset.prefix = idPrefix;
  if (layout !== 'split') host.dataset.layout = layout;
  else delete host.dataset.layout;
  if (density !== 'comfortable') host.dataset.density = density;
  else delete host.dataset.density;
  host.dataset.protectionMode = protectionMode;
  host.dataset.primaryFaceId = props.primaryFaceId ?? safeVariableFont?.faceId ?? 'roman';

  if (protection.enabled) {
    delete host.dataset.fontUrl;
    delete host.dataset.glyphFontSources;
    if (protection.glyphOutlines === 'endpoint') {
      if (protection.endpointUrl) host.dataset.outlineEndpoint = protection.endpointUrl;
      if (protection.endpointToken) host.dataset.outlineToken = protection.endpointToken;
    } else if (protection.prebakedUrl) {
      host.dataset.glyphPrebakedUrl = protection.prebakedUrl;
    }
  } else {
    if (props.fontUrl) host.dataset.fontUrl = props.fontUrl;
    else delete host.dataset.fontUrl;
    if (props.fontSources && Object.keys(props.fontSources).length > 0) {
      host.dataset.glyphFontSources = JSON.stringify(props.fontSources);
    } else {
      delete host.dataset.glyphFontSources;
    }
    delete host.dataset.outlineEndpoint;
    delete host.dataset.outlineToken;
    delete host.dataset.glyphPrebakedUrl;
  }

  host.dataset.initialGlyphWeight = selectedWeight;
  host.dataset.initialGlyphChar = initialCell.key;
  host.dataset.initialGlyphFeatures = initialCategory.features;
  host.dataset.initialGlyphResolve = initialCell.mode;
  host.dataset.initialGlyphLang = initialCategory.lang ?? '';
  if (safeVariableFont) host.dataset.glyphVariableFont = JSON.stringify(safeVariableFont);
  else delete host.dataset.glyphVariableFont;
  if (props.glyphIds && Object.keys(props.glyphIds.variants).length > 0) {
    host.dataset.glyphVariants = JSON.stringify(props.glyphIds.variants);
  } else {
    delete host.dataset.glyphVariants;
  }
  host.dataset.labels = JSON.stringify({
    loading: labels.loading,
    loadError: labels.loadError,
    copied: labels.copied,
    variantJumpAction: labels.variantJumpAction,
    canvasAriaTemplate: labels.canvasAriaTemplate,
    metrics: labels.metrics,
  });
  host.dataset.labelLoading = labels.loading;
  host.dataset.labelLoadError = labels.loadError;
  host.dataset.labelCopied = labels.copied;
  host.dataset.labelVariantJumpAction = labels.variantJumpAction;
  host.style.setProperty('--tf-gi-weight', giWeight);
  host.style.setProperty('--tf-gi-style', giItalic ? 'italic' : 'normal');

  const frag = doc.createDocumentFragment();
  const prebakedPayload = props.prebakedData ?? (protection.enabled ? protection.prebakedData : undefined);
  if (protection.enabled && protection.glyphOutlines === 'prebaked-json' && prebakedPayload) {
    const script = createEl(doc, 'script');
    script.type = 'application/json';
    script.dataset.glyphPrebaked = '';
    script.textContent = JSON.stringify(prebakedPayload);
    frag.appendChild(script);
  }

  const row = createEl(doc, 'div', ['tf-gi-row', 'glyph-component-row', classNames?.inspectorRow]);
  row.dataset.part = 'row';
  if (layout !== 'split') row.dataset.layout = layout;
  const sidebar = createEl(doc, 'div', ['tf-gi-sidebar', 'glyph-sidebar', classNames?.inspectorSidebar]);
  sidebar.id = `${idPrefix}-glyph-sidebar`;
  sidebar.dataset.part = 'sidebar';

  const toolbar = createEl(doc, 'div', ['tf-gi-toolbar', 'inspector-toolbar', classNames?.inspectorToolbar]);
  toolbar.dataset.part = 'toolbar';
  const slotToolbarStart = createEl(doc, 'div', ['tf-gi-slot', 'tf-gi-slot--toolbar-start']);
  slotToolbarStart.dataset.part = 'slot-toolbar-start';
  slotToolbarStart.dataset.slotTarget = 'toolbar-start';
  for (const child of slotted['toolbar-start']) slotToolbarStart.appendChild(child);
  toolbar.appendChild(slotToolbarStart);

  const controls = createEl(doc, 'div', [
    'tf-gi-controls',
    'inspector-controls',
    'tf-toolbar-cluster',
    'toolbar-control-cluster',
    classNames?.inspectorControls,
  ]);
  controls.dataset.part = 'controls';
  if (weightOptions.length > 1) {
    const selectId = `${idPrefix}-gi-weight`;
    const triggerId = `${selectId}-trigger`;
    const listboxId = `${selectId}-listbox`;
    const selectedOpt = weightOptions.find((o) => o.value === selectedWeight) ?? weightOptions[0]!;
    const root = createEl(doc, 'div', ['tf-select', classNames?.dropdownRoot]);
    root.id = selectId;
    root.dataset.role = 'weight-select';
    root.dataset.selectPurpose = labels.weight;
    const trig = createEl(doc, 'button', ['tf-select-trigger', 'tf-dropdown-trigger', classNames?.dropdownTrigger]);
    trig.type = 'button';
    trig.id = triggerId;
    trig.setAttribute('aria-haspopup', 'listbox');
    trig.setAttribute('aria-expanded', 'false');
    trig.setAttribute('aria-controls', listboxId);
    trig.setAttribute('aria-label', `${labels.weight}${ariaSeparator}${selectedOpt.label}`);
    const valSpan = createEl(doc, 'span', ['tf-select-value', 'select-value']);
    valSpan.textContent = selectedOpt.label;
    const arrow = createEl(doc, 'span', ['tf-select-arrow', 'select-arrow']);
    arrow.setAttribute('aria-hidden', 'true');
    trig.append(valSpan, arrow);
    const panel = createEl(doc, 'div', ['tf-select-dropdown', 'tf-dropdown-panel', classNames?.dropdownPanel]);
    panel.id = listboxId;
    panel.setAttribute('role', 'listbox');
    panel.setAttribute('aria-labelledby', triggerId);
    panel.inert = true;

    const makeOpt = (opt: { label: string; value: string }, extraClass?: string, italic = false) => {
      const btn = createEl(doc, 'button', ['tf-select-option', 'tf-dropdown-row', classNames?.dropdownOption, extraClass]);
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', opt.value === selectedOpt.value ? 'true' : 'false');
      btn.tabIndex = -1;
      btn.dataset.value = opt.value;
      if (italic) btn.dataset.style = 'italic';
      btn.textContent = opt.label;
      return btn;
    };

    if (weightSet.hasPairedStyles) {
      const cols = createEl(doc, 'div', ['tf-dropdown-columns', classNames?.dropdownColumns]);
      const romanGroup = createEl(doc, 'div', ['tf-dropdown-group', classNames?.dropdownGroup]);
      romanGroup.setAttribute('role', 'group');
      romanGroup.setAttribute('aria-label', props.romanLabel ?? 'Roman');
      const rt = createEl(doc, 'span', ['tf-dropdown-group__title', classNames?.dropdownGroupTitle]);
      rt.setAttribute('aria-hidden', 'true');
      rt.textContent = props.romanLabel ?? 'Roman';
      romanGroup.appendChild(rt);
      for (const opt of weightSet.romanOptions) romanGroup.appendChild(makeOpt(opt));
      const italicGroup = createEl(doc, 'div', ['tf-dropdown-group', classNames?.dropdownGroup]);
      italicGroup.setAttribute('role', 'group');
      italicGroup.setAttribute('aria-label', props.italicLabel ?? 'Italic');
      const it = createEl(doc, 'span', ['tf-dropdown-group__title', classNames?.dropdownGroupTitle]);
      it.setAttribute('aria-hidden', 'true');
      it.textContent = props.italicLabel ?? 'Italic';
      italicGroup.appendChild(it);
      for (const opt of weightSet.italicOptions) {
        italicGroup.appendChild(makeOpt(opt, classNames?.dropdownOptionItalic ? `tf-dropdown-option--italic ${classNames.dropdownOptionItalic}` : 'tf-dropdown-option--italic', true));
      }
      cols.append(romanGroup, italicGroup);
      panel.appendChild(cols);
    } else {
      for (const opt of weightOptions) panel.appendChild(makeOpt(opt));
    }
    root.append(trig, panel);
    controls.appendChild(root);
  } else {
    const st = createEl(doc, 'span', ['tf-gi-weight-static', 'gi-weight-static', 'sp-weight-static', 'tf-toolbar-plain', 'toolbar-plain-control']);
    st.textContent = weightOptions[0]?.label ?? '';
    controls.appendChild(st);
  }

  const toggleWrap = createEl(doc, 'div', ['tf-toggle', classNames?.toggleRoot]);
  const outlineBtn = createEl(doc, 'button', ['tf-toggle__btn', classNames?.toggleButton]);
  outlineBtn.type = 'button';
  outlineBtn.id = `${idPrefix}-outline`;
  outlineBtn.dataset.role = 'outline-toggle';
  outlineBtn.setAttribute('aria-pressed', 'false');
  const outlineLbl = createEl(doc, 'span', ['tf-toggle__label', classNames?.toggleLabel]);
  outlineLbl.textContent = labels.outline;
  outlineBtn.appendChild(outlineLbl);
  toggleWrap.appendChild(outlineBtn);
  controls.appendChild(toggleWrap);

  if (primaryAxis) {
    const hint = createEl(doc, 'span', ['tf-gi-scrub-hint', 'glyph-scrub-hint']);
    hint.dataset.role = 'scrub-hint';
    hint.setAttribute('aria-hidden', 'true');
    hint.textContent = labels.scrubHint;
    controls.appendChild(hint);
  }
  toolbar.appendChild(controls);
  const slotToolbarEnd = createEl(doc, 'div', ['tf-gi-slot', 'tf-gi-slot--toolbar-end']);
  slotToolbarEnd.dataset.part = 'slot-toolbar-end';
  slotToolbarEnd.dataset.slotTarget = 'toolbar-end';
  for (const child of slotted['toolbar-end']) slotToolbarEnd.appendChild(child);
  toolbar.appendChild(slotToolbarEnd);
  sidebar.appendChild(toolbar);

  if (primaryAxis) {
    const axesStack = createEl(doc, 'div', ['tf-gi-axes-stack', classNames?.inspectorAxes]);
    axesStack.dataset.part = 'axes';
    const pWrap = createEl(doc, 'div', ['tf-gi-axis-scrubber', 'glyph-axis-scrubber']);
    pWrap.dataset.glyphAxisScrubber = '';
    const pLabels = createEl(doc, 'div', ['tf-gi-axis-labels', 'glyph-axis-scrubber-labels']);
    const pLbl = createEl(doc, 'label');
    pLbl.htmlFor = `${idPrefix}-axis-slider`;
    pLbl.textContent = formatAxis(primaryAxis.label);
    const vChip = createEl(doc, 'button', ['tf-gi-variant-chip', 'glyph-axis-variant-chip']);
    vChip.type = 'button';
    vChip.id = `${idPrefix}-axis-variant`;
    vChip.dataset.role = 'axis-variant';
    vChip.hidden = true;
    const pOut = createEl(doc, 'output');
    pOut.id = `${idPrefix}-axis-value`;
    pOut.dataset.role = 'axis-value';
    pOut.setAttribute('for', `${idPrefix}-axis-slider`);
    pOut.textContent = String(primaryAxis.default);
    pLabels.append(pLbl, vChip, pOut);
    const pTrack = createEl(doc, 'div', ['tf-gi-axis-track-wrap', 'glyph-axis-track-wrap']);
    const pSlider = createEl(doc, 'input');
    pSlider.id = `${idPrefix}-axis-slider`;
    pSlider.type = 'range';
    pSlider.dataset.role = 'axis-slider';
    pSlider.dataset.glyphAxisSlider = '';
    pSlider.dataset.axisTag = primaryAxis.tag;
    pSlider.min = String(primaryAxis.min);
    pSlider.max = String(primaryAxis.max);
    pSlider.step = String(primaryAxis.step ?? 1);
    pSlider.value = String(primaryAxis.default);
    pSlider.setAttribute('aria-valuetext', String(primaryAxis.default));
    pSlider.setAttribute('aria-label', formatTemplate(labels.axisAriaTemplate, { axis: formatAxis(primaryAxis.label) }));
    const bps = createEl(doc, 'div', ['tf-gi-axis-breakpoints', 'glyph-axis-breakpoints']);
    bps.id = `${idPrefix}-axis-breakpoints`;
    bps.dataset.role = 'axis-breakpoints';
    bps.setAttribute('aria-hidden', 'true');
    pTrack.append(pSlider, bps);
    pWrap.append(pLabels, pTrack);
    axesStack.appendChild(pWrap);

    for (const axis of extraAxes) {
      const sId = `${idPrefix}-axis-slider-${axis.tag}`;
      const wrap = createEl(doc, 'div', ['tf-gi-axis-scrubber', 'glyph-axis-scrubber']);
      wrap.dataset.glyphAxisScrubber = '';
      const lRow = createEl(doc, 'div', ['tf-gi-axis-labels', 'glyph-axis-scrubber-labels']);
      const lEl = createEl(doc, 'label');
      lEl.htmlFor = sId;
      lEl.textContent = formatAxis(axis.label);
      const out = createEl(doc, 'output');
      out.setAttribute('for', sId);
      out.dataset.axisOutput = axis.tag;
      out.textContent = String(axis.default);
      lRow.append(lEl, out);
      const tWrap = createEl(doc, 'div', ['tf-gi-axis-track-wrap', 'glyph-axis-track-wrap']);
      const input = createEl(doc, 'input');
      input.id = sId;
      input.type = 'range';
      input.dataset.glyphAxisSlider = '';
      input.dataset.axisTag = axis.tag;
      input.min = String(axis.min);
      input.max = String(axis.max);
      input.step = String(axis.step ?? 1);
      input.value = String(axis.default);
      input.setAttribute('aria-valuetext', String(axis.default));
      input.setAttribute('aria-label', formatTemplate(labels.axisAriaTemplate, { axis: formatAxis(axis.label) }));
      tWrap.appendChild(input);
      wrap.append(lRow, tWrap);
      axesStack.appendChild(wrap);
    }
    sidebar.appendChild(axesStack);
  }

  const canvasWrap = createEl(doc, 'div', ['tf-gi-canvas-wrapper', 'inspector-canvas-wrapper', classNames?.inspectorCanvasWrapper]);
  canvasWrap.dataset.part = 'canvas-wrapper';
  canvasWrap.style.setProperty('--tf-gi-canvas-cursor', canvasCursor);
  const header = createEl(doc, 'div', ['tf-gi-canvas-header', 'inspector-canvas-header']);
  header.dataset.part = 'canvas-header';
  const identity = createEl(doc, 'div', ['tf-gi-canvas-identity', 'inspector-canvas-identity']);
  const uBtn = createEl(doc, 'button', ['tf-gi-unicode-tag', 'unicode-tag']);
  uBtn.dataset.part = 'unicode-tag';
  uBtn.type = 'button';
  uBtn.id = `${idPrefix}-inspector-unicode`;
  uBtn.dataset.role = 'unicode-tag';
  uBtn.title = labels.copyHint;
  uBtn.textContent = unicodeTagText(initialCell.label);
  const metaText = formatGlyphMeta(
    { key: initialCell.key, features: initialCategory.features, resolve: initialCell.mode, lang: initialCategory.lang ?? '' },
    initialCell.label,
  );
  const metaEl = createEl(doc, 'span', ['tf-gi-meta-detail', 'glyph-meta-detail']);
  metaEl.dataset.part = 'meta-detail';
  metaEl.id = `${idPrefix}-inspector-meta`;
  metaEl.dataset.role = 'meta-detail';
  metaEl.hidden = !metaText;
  metaEl.textContent = metaText;
  const copyStatus = createEl(doc, 'span', ['tf-sr-only', 'sr-only']);
  copyStatus.id = `${idPrefix}-copy-status`;
  copyStatus.dataset.role = 'copy-status';
  copyStatus.setAttribute('role', 'status');
  copyStatus.setAttribute('aria-live', 'polite');
  identity.append(uBtn, metaEl, copyStatus);

  const slotCanvasActions = createEl(doc, 'div', ['tf-gi-slot', 'tf-gi-slot--canvas-actions']);
  slotCanvasActions.dataset.part = 'slot-canvas-actions';
  slotCanvasActions.dataset.slotTarget = 'canvas-actions';
  for (const child of slotted['canvas-actions']) slotCanvasActions.appendChild(child);

  const legend = createEl(doc, 'div', ['tf-gi-outline-legend', 'outline-legend']);
  legend.dataset.part = 'outline-legend';
  legend.setAttribute('aria-label', labels.legendAria);
  for (const [kind, text] of [['corner', labels.nodeCorner], ['smooth', labels.nodeSmooth], ['handle', labels.nodeHandle]] as const) {
    const item = createEl(doc, 'span', ['tf-gi-outline-legend__item', 'outline-legend__item']);
    const sw = createEl(doc, 'span', ['tf-gi-outline-legend__swatch', `tf-gi-outline-legend__swatch--${kind}`, 'outline-legend__swatch', `outline-legend__swatch--${kind}`]);
    sw.setAttribute('aria-hidden', 'true');
    const t = createEl(doc, 'span');
    t.textContent = text;
    item.append(sw, t);
    legend.appendChild(item);
  }
  header.append(identity, slotCanvasActions, legend);

  const standin = createEl(doc, 'div', ['tf-gi-standin', 'glyph-canvas-standin']);
  standin.setAttribute('aria-hidden', 'true');
  if (initialCategory.lang) standin.lang = initialCategory.lang;
  standin.style.fontFamily = fontFamily;
  standin.style.fontFeatureSettings = initialCell.fontFeatures;
  standin.textContent = initialCell.label;

  const status = createEl(doc, 'div', ['tf-gi-status', 'glyph-canvas-status']);
  status.id = `${idPrefix}-canvas-status`;
  status.dataset.role = 'canvas-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;
  const stText = createEl(doc, 'span', ['tf-gi-status__text', 'glyph-canvas-status__text']);
  const retry = createEl(doc, 'button', ['tf-gi-status__retry', 'tf-toggle__btn', 'glyph-canvas-status__retry', classNames?.toggleButton]);
  retry.type = 'button';
  retry.hidden = true;
  retry.textContent = labels.retry;
  status.append(stText, retry);

  const canvas = createEl(doc, 'canvas', ['tf-gi-canvas', 'glyph-inspector-canvas', classNames?.inspectorCanvas]);
  canvas.dataset.part = 'canvas';
  canvas.id = `${idPrefix}-glyph-canvas`;
  canvas.dataset.role = 'canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', formatTemplate(labels.canvasAriaTemplate, { glyph: initialCell.label }));
  canvas.setAttribute('aria-describedby', `${idPrefix}-canvas-desc`);
  const desc = createEl(doc, 'p', ['tf-sr-only', 'sr-only']);
  desc.id = `${idPrefix}-canvas-desc`;
  desc.dataset.role = 'canvas-desc';
  canvasWrap.append(header, standin, status, canvas, desc);
  sidebar.appendChild(canvasWrap);

  const panelShell = createEl(doc, 'div', ['tf-gi-panel-shell', 'glyph-inspector-panel-shell']);
  panelShell.dataset.part = 'panel-shell';
  const slotBeforeGrid = createEl(doc, 'div', ['tf-gi-slot', 'tf-gi-slot--before-grid']);
  slotBeforeGrid.dataset.part = 'slot-before-grid';
  slotBeforeGrid.dataset.slotTarget = 'before-grid';
  for (const child of slotted['before-grid']) slotBeforeGrid.appendChild(child);
  panelShell.appendChild(slotBeforeGrid);
  if (props.searchable) {
    const sw = createEl(doc, 'div', ['tf-gi-search-wrap']);
    const inp = createEl(doc, 'input', ['tf-gi-search', classNames?.inspectorSearch]);
    inp.dataset.part = 'search';
    inp.type = 'search';
    inp.dataset.glyphSearch = '';
    inp.placeholder = labels.searchPlaceholder;
    inp.setAttribute('aria-label', labels.searchAria);
    sw.appendChild(inp);
    panelShell.appendChild(sw);
  }
  const empty = createEl(doc, 'p', ['tf-gi-empty']);
  empty.dataset.glyphEmpty = '';
  empty.hidden = true;
  empty.textContent = labels.noMatches;
  panelShell.appendChild(empty);

  const panel = createEl(doc, 'div', ['tf-gi-panel', 'glyph-inspector-panel', classNames?.inspectorPanel]);
  panel.dataset.part = 'panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', labels.panelAria);
  panel.style.fontFamily = fontFamily;

  categories.forEach((cat, categoryIndex) => {
    const catShell = createEl(doc, 'div', ['tf-gi-category-shell', 'glyph-category-shell']);
    const title = createEl(doc, 'h3', ['tf-gi-category-title', 'glyph-category-title']);
    title.id = `${idPrefix}-cat-${categoryIndex}`;
    title.textContent = formatCategory(cat.name);
    const stage = createEl(doc, 'div', ['tf-gi-category-stage', 'glyph-category-stage']);
    const catDiv = createEl(doc, 'div', ['tf-gi-category', 'glyph-category']);
    const grid = createEl(doc, 'div', ['tf-gi-grid', 'glyph-grid', classNames?.inspectorGrid]);
    grid.dataset.part = 'grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-labelledby', title.id);
    if (cat.lang) {
      grid.lang = cat.lang;
      grid.dataset.lang = cat.lang;
    }
    grid.dataset.features = cat.features;
    grid.dataset.glyphResolve = cat.defaultMode;
    const romanGids = props.glyphIds?.gids[0]?.[categoryIndex]?.join(',');
    const italicGids = props.glyphIds?.gids[1]?.[categoryIndex]?.join(',');
    if (romanGids) grid.dataset.gids = romanGids;
    if (italicGids) grid.dataset.gidsItalic = italicGids;
    grid.style.fontFeatureSettings = cat.defaultFontFeatures;

    cat.cells.forEach((cell, cellIndex) => {
      const isActive = categoryIndex === initial.category && cellIndex === initial.cell;
      const item = createEl(doc, 'div', ['tf-gi-item', 'glyph-item', classNames?.inspectorCell]);
      item.dataset.part = 'cell';
      item.setAttribute('role', 'button');
      item.tabIndex = isActive ? 0 : -1;
      item.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      if (cell.mode === 'name') item.setAttribute('aria-label', `${cell.label} (${cell.key})`);
      else if (!/^[\p{L}\p{N}]$/u.test(cell.label)) item.setAttribute('aria-label', `${cell.label} (${unicodeTagText(cell.label)})`);
      item.dataset.char = cell.key;
      if (cell.mode !== cat.defaultMode) item.dataset.glyphResolve = cell.mode;
      if (cell.fontFeatures !== cat.defaultFontFeatures) item.style.fontFeatureSettings = cell.fontFeatures;

      if (cell.fallbackSvg) {
        item.dataset.gridFallback = '1';
        const svg = doc.createElementNS(SVG_NS, 'svg');
        addClasses(svg, ['tf-gi-item__svg', 'glyph-item__svg']);
        svg.setAttribute('viewBox', cell.fallbackSvg.viewBox);
        svg.style.height = `${cell.fallbackSvg.heightEm}em`;
        svg.setAttribute('aria-hidden', 'true');
        const p = doc.createElementNS(SVG_NS, 'path');
        p.setAttribute('fill', 'currentColor');
        p.setAttribute('d', cell.fallbackSvg.d);
        svg.appendChild(p);
        const sr = createEl(doc, 'span', ['tf-sr-only', 'sr-only']);
        sr.textContent = cell.label;
        item.append(svg, sr);
      } else {
        item.textContent = cell.label;
      }
      grid.appendChild(item);
    });

    catDiv.appendChild(grid);
    stage.appendChild(catDiv);
    catShell.append(title, stage);
    panel.appendChild(catShell);
  });

  panelShell.appendChild(panel);
  const slotAfterGrid = createEl(doc, 'div', ['tf-gi-slot', 'tf-gi-slot--after-grid']);
  slotAfterGrid.dataset.part = 'slot-after-grid';
  slotAfterGrid.dataset.slotTarget = 'after-grid';
  for (const child of slotted['after-grid']) slotAfterGrid.appendChild(child);
  panelShell.appendChild(slotAfterGrid);
  row.append(sidebar, panelShell);
  frag.appendChild(row);
  host.replaceChildren(frag);
}
