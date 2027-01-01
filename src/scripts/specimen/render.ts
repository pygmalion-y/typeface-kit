/**
 * Pure-DOM standalone renderer for `<type-specimen>` (zero `innerHTML` / template-string sinks).
 * Used ONLY when `<type-specimen>` is mounted empty (Vanilla JS, React, Vue, Svelte, Solid);
 * Astro SSR markup skips this completely to preserve zero-CLS pre-rendered HTML.
 */
import { KIT_ICONS, type KitIconName, type KitIconShape } from '../../components/ui/kit-icons';
import { getOpenTypeFeatureMeta } from '../../data/opentype-features';
import { formatFontVariationSettings } from '../../lib/specimen-editor';
import { resolveSpecimenToolbarOrder } from '../../lib/specimen-config';
import {
  DEFAULT_SPECIMEN_FEATURE_GROUPS,
  DEFAULT_SPECIMEN_WEIGHT_OPTIONS,
  DEFAULT_WATERFALL_SIZES,
  SPECIMEN_LINE_HEIGHT_BOUNDS,
  SPECIMEN_SIZE_BOUNDS,
  type SpecimenFeatureGroup,
  type SpecimenWeightOption,
} from '../../lib/specimen-presets';
import type {
  SpecimenChromeMode,
  SpecimenDensity,
  SpecimenSyncField,
  SpecimenTextCase,
  SpecimenToolbarOptions,
  SpecimenUrlSyncMode,
} from '../../lib/specimen-schema';
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import { fontFeatureSettingsCssFromTags } from '../../lib/opentype-feature-settings';
import { resolveWeightSet } from '../../lib/weight-set';
import type { SpecimenLoclLanguage } from '../../node/font-capabilities';
import type { KitControlClassNames } from '../../types/class-names';
import type { FontNamedInstance, VariableAxisConfig } from '../../types/font-source';
import {
  formatTemplate,
  mergeSpecimenLabels,
  ZH_CN_SPECIMEN_LABELS,
  type SpecimenLabels,
} from '../../types/labels';

export interface SpecimenRenderProps {
  fontFamily?: string;
  text?: string;
  mode?: 'word' | 'phrase' | 'paragraph' | 'waterfall';
  chrome?: SpecimenChromeMode;
  density?: SpecimenDensity;
  syncGroup?: string;
  syncFields?: readonly SpecimenSyncField[];
  syncUrl?: SpecimenUrlSyncMode;
  syncUrlPrefix?: string;
  fontSize?: string;
  mobileFontSize?: string;
  lineHeight?: number;
  letterSpacing?: string;
  columns?: number;
  align?: 'left' | 'center' | 'right';
  weight?: string;
  fontStyle?: 'normal' | 'italic';
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  writingMode?: 'horizontal-tb' | 'vertical-rl';
  textCase?: SpecimenTextCase;
  kerning?: boolean;
  autoOpsz?: boolean;
  waterfallSizes?: readonly number[];
  fit?: boolean;
  fitMin?: number;
  fitMax?: number;
  fitScale?: number;
  features?: readonly string[];
  disabledFeatures?: readonly string[];
  weightOptions?: readonly SpecimenWeightOption[];
  featureGroups?: readonly SpecimenFeatureGroup[];
  loclLanguages?: readonly SpecimenLoclLanguage[];
  axes?: readonly VariableAxisConfig[];
  namedInstances?: readonly FontNamedInstance[];
  axisValues?: Readonly<Record<string, number>>;
  toolbar?: SpecimenToolbarOptions;
  labels?: Partial<SpecimenLabels>;
  locale?: string;
  classNames?: KitControlClassNames;
  idPrefix?: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const SLOT_NAMES = ['toolbar-start', 'toolbar-end', 'after-editor'] as const;
type SlotName = (typeof SLOT_NAMES)[number];
let autoSpecimenCounter = 0;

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

function createSvgIcon(doc: Document, name: KitIconName, size = 18, extraClass?: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  addClasses(svg, ['tf-icon', extraClass]);
  const shapes: readonly KitIconShape[] = KIT_ICONS[name];
  for (const shape of shapes) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.d);
    if (shape.fillRule) path.setAttribute('fill-rule', shape.fillRule);
    svg.appendChild(path);
  }
  return svg;
}

function parseLetterSpacingEm(raw: string): number | null {
  const match = /^(-?\d*\.?\d+)em$/iu.exec(raw.trim());
  if (!match) return raw.trim() === '0' ? 0 : null;
  const val = Number(match[1]);
  return Number.isFinite(val) ? val : null;
}

/** Collects and detaches user-supplied Light DOM slot children so they survive re-renders. */
function collectSlottedChildren(host: HTMLElement): Record<SlotName, Element[]> {
  const buckets: Record<SlotName, Element[]> = {
    'toolbar-start': [],
    'toolbar-end': [],
    'after-editor': [],
  };
  const candidates = host.querySelectorAll('[data-slot], [slot]');
  for (const el of Array.from(candidates)) {
    const name = (el.getAttribute('data-slot') ?? el.getAttribute('slot') ?? '').trim() as SlotName;
    if (!SLOT_NAMES.includes(name)) continue;
    // Ignore nested elements inside another `<type-specimen>`.
    if (el.closest('type-specimen') !== host) continue;
    el.remove();
    buckets[name].push(el);
  }
  return buckets;
}

function buildWeightTemplate(
  doc: Document,
  weightSet: ReturnType<typeof resolveWeightSet>,
  labels: SpecimenLabels,
  classNames?: KitControlClassNames,
): HTMLTemplateElement | null {
  if (weightSet.options.length <= 1) return null;
  const tpl = createEl(doc, 'template');
  tpl.dataset.weightSet = '0';

  const makeOption = (opt: { label: string; value: string }, extraClasses?: Array<string | undefined>, italic = false) => {
    const btn = createEl(doc, 'button', ['tf-select-option', 'tf-dropdown-row', classNames?.dropdownOption, ...(extraClasses ?? [])]);
    btn.type = 'button';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', 'false');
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
    romanGroup.setAttribute('aria-label', labels.styleRoman);
    const romanTitle = createEl(doc, 'span', ['tf-dropdown-group__title', classNames?.dropdownGroupTitle]);
    romanTitle.setAttribute('aria-hidden', 'true');
    romanTitle.textContent = labels.styleRoman;
    romanGroup.appendChild(romanTitle);
    for (const opt of weightSet.romanOptions) romanGroup.appendChild(makeOption(opt));

    const italicGroup = createEl(doc, 'div', ['tf-dropdown-group', classNames?.dropdownGroup]);
    italicGroup.setAttribute('role', 'group');
    italicGroup.setAttribute('aria-label', labels.styleItalic);
    const italicTitle = createEl(doc, 'span', ['tf-dropdown-group__title', classNames?.dropdownGroupTitle]);
    italicTitle.setAttribute('aria-hidden', 'true');
    italicTitle.textContent = labels.styleItalic;
    italicGroup.appendChild(italicTitle);
    for (const opt of weightSet.italicOptions) {
      italicGroup.appendChild(
        makeOption(opt, ['tf-dropdown-option--italic', classNames?.dropdownOptionItalic], true),
      );
    }

    cols.append(romanGroup, italicGroup);
    tpl.content.appendChild(cols);
  } else {
    for (const opt of weightSet.options) tpl.content.appendChild(makeOption(opt));
  }
  return tpl;
}

function buildOpenTypeTemplate(
  doc: Document,
  featureGroups: readonly SpecimenFeatureGroup[],
  loclLanguages: readonly SpecimenLoclLanguage[],
  labels: SpecimenLabels,
  isZh: boolean,
  classNames?: KitControlClassNames,
): HTMLTemplateElement {
  const tpl = createEl(doc, 'template');
  tpl.dataset.otTemplate = '';

  const header = createEl(doc, 'div', ['tf-opentype-panel__header', 'opentype-panel__header']);
  const heading = createEl(doc, 'span', ['tf-opentype-panel__heading', 'opentype-panel__heading']);
  heading.textContent = labels.openTypeAria;
  const actions = createEl(doc, 'div', ['tf-opentype-panel__actions', 'opentype-panel__actions']);
  const resetBtn = createEl(doc, 'button', ['tf-opentype-panel__action', 'opentype-panel__action']);
  resetBtn.type = 'button';
  resetBtn.dataset.otAction = 'reset';
  resetBtn.disabled = true;
  resetBtn.textContent = labels.openTypeReset;
  const clearBtn = createEl(doc, 'button', ['tf-opentype-panel__action', 'opentype-panel__action']);
  clearBtn.type = 'button';
  clearBtn.dataset.otAction = 'clear';
  clearBtn.textContent = labels.openTypeClear;
  actions.append(resetBtn, clearBtn);
  header.append(heading, actions);
  tpl.content.appendChild(header);

  if (loclLanguages.length > 0) {
    const langBar = createEl(doc, 'div', ['tf-opentype-lang-bar', 'opentype-lang-bar']);
    langBar.setAttribute('role', 'group');
    langBar.setAttribute('aria-label', labels.languageLabel);
    const barLabel = createEl(doc, 'span', ['tf-opentype-lang-bar__label', 'opentype-lang-bar__label']);
    barLabel.textContent = labels.languageLabel;
    const chips = createEl(doc, 'div', ['tf-opentype-lang-bar__chips', 'opentype-lang-bar__chips']);

    const autoBtn = createEl(doc, 'button', ['tf-opentype-lang-chip', 'opentype-lang-chip']);
    autoBtn.type = 'button';
    autoBtn.dataset.otLang = '';
    autoBtn.setAttribute('aria-pressed', 'true');
    autoBtn.textContent = labels.languageAuto;
    chips.appendChild(autoBtn);

    for (const entry of loclLanguages) {
      const chip = createEl(doc, 'button', ['tf-opentype-lang-chip', 'opentype-lang-chip']);
      const name = isZh ? entry.labelZh : entry.labelEn;
      chip.type = 'button';
      chip.dataset.otLang = entry.lang;
      chip.title = name;
      chip.setAttribute('aria-label', name);
      chip.setAttribute('aria-pressed', 'false');
      chip.textContent = entry.code;
      chips.appendChild(chip);
    }
    langBar.append(barLabel, chips);
    tpl.content.appendChild(langBar);
  }

  const groupsWrap = createEl(doc, 'div', ['tf-opentype-groups', 'opentype-groups']);
  for (const group of featureGroups) {
    const groupEl = createEl(doc, 'div', ['tf-opentype-group', 'opentype-group']);
    const title = createEl(doc, 'p', ['tf-opentype-group-title', 'opentype-group-title']);
    title.textContent = isZh && group.labelZh ? group.labelZh : group.label;
    const list = createEl(doc, 'ul', ['tf-opentype-group-list', 'opentype-group-list']);
    for (const feature of group.options) {
      const tag = feature.tag.trim().toLowerCase();
      const meta = getOpenTypeFeatureMeta(tag);
      const li = createEl(doc, 'li');
      const btn = createEl(doc, 'button', [
        'tf-select-option',
        'tf-dropdown-row',
        'tf-opentype-option',
        'opentype-option',
        classNames?.dropdownOption,
      ]);
      btn.type = 'button';
      btn.dataset.feature = tag;
      if (meta?.exclusiveGroup) btn.dataset.exclusiveGroup = meta.exclusiveGroup;
      if (meta?.defaultOn) btn.dataset.defaultOn = 'true';
      btn.setAttribute('aria-pressed', 'false');

      const code = createEl(doc, 'code', ['tf-opentype-option__tag', 'opentype-option__tag']);
      code.textContent = tag;
      const lbl = createEl(doc, 'span', ['tf-opentype-option__label', 'opentype-option__label']);
      lbl.textContent = isZh && (feature.labelZh ?? meta?.labelZh) ? (feature.labelZh ?? meta?.labelZh)! : feature.label;
      btn.append(code, lbl);

      const preview = feature.previewSample ?? meta?.previewSample;
      if (preview) {
        const pv = createEl(doc, 'span', ['tf-opentype-option__preview', 'opentype-option__preview']);
        pv.setAttribute('aria-hidden', 'true');
        pv.style.fontFeatureSettings = `"${tag}" 1`;
        pv.textContent = preview;
        btn.appendChild(pv);
      }

      li.appendChild(btn);
      list.appendChild(li);
    }
    groupEl.append(title, list);
    groupsWrap.appendChild(groupEl);
  }
  tpl.content.appendChild(groupsWrap);
  return tpl;
}

/** Renders full `<type-specimen>` Light DOM using pure DOM APIs (zero `innerHTML`). */
export function renderSpecimenDom(host: HTMLElement, props: SpecimenRenderProps): void {
  const doc = host.ownerDocument;
  const slotted = collectSlottedChildren(host);
  const locale = props.locale ?? 'en';
  const isZh = locale.toLowerCase().startsWith('zh');
  const labels = mergeSpecimenLabels(props.labels ? { ...(isZh ? ZH_CN_SPECIMEN_LABELS : {}), ...props.labels } : isZh ? ZH_CN_SPECIMEN_LABELS : undefined);
  const mode = props.mode ?? 'phrase';
  const chrome = props.chrome ?? 'visible';
  const density = props.density ?? 'comfortable';
  const bounds = SPECIMEN_SIZE_BOUNDS[mode];
  const text = props.text ?? 'Sphinx of black quartz, judge my vow.';
  const isWord = mode === 'word';
  const isWaterfall = mode === 'waterfall';
  const waterfallSizes =
    props.waterfallSizes && props.waterfallSizes.length >= 2
      ? props.waterfallSizes.filter((n) => Number.isFinite(n) && n > 0)
      : [...DEFAULT_WATERFALL_SIZES];
  const resolvedWaterfallSizes = waterfallSizes.length >= 2 ? waterfallSizes : [...DEFAULT_WATERFALL_SIZES];
  const textCase: SpecimenTextCase = props.textCase ?? 'none';
  const kerning = props.kerning !== false;
  const fontSize = props.fontSize ?? (isWord ? 'clamp(2rem, calc(100vw * 60 / 1680), 24rem)' : 'clamp(1.2rem, 2.8vw, 3.5vw)');
  const mobileFontSize = props.mobileFontSize ?? (isWord ? 'clamp(1.65rem, calc(100vw * 44 / 430), 3.4rem)' : mode === 'paragraph' ? '5.5vw' : '8vw');
  const lineHeight = Number.isFinite(props.lineHeight) ? Number(props.lineHeight) : isWord ? 1.05 : mode === 'paragraph' ? 1.45 : 1.2;
  const letterSpacing = props.letterSpacing ?? (isWord ? '-0.02em' : '0em');
  const lsEm = parseLetterSpacingEm(letterSpacing);
  const align = props.align ?? 'left';
  const columns = isWord || isWaterfall ? 1 : Math.max(1, Math.min(3, Math.round(props.columns ?? 1)));
  const dir = props.dir ?? 'ltr';
  const writingMode = props.writingMode ?? 'horizontal-tb';
  const fit = !isWaterfall && (props.fit ?? isWord);
  const fitMin = props.fitMin ?? bounds.min;
  const fitMax = props.fitMax ?? bounds.max;
  const fitScale = props.fitScale ?? 1;
  const toolbar = props.toolbar ?? {};
  const resolvedOrder = resolveSpecimenToolbarOrder(toolbar.order);
  const classNames = props.classNames;

  const showWeight = toolbar.weight !== false;
  const showSize = !isWaterfall && toolbar.size !== false;
  const showLineHeight = toolbar.lineHeight !== false;
  const showLetterSpacing = toolbar.letterSpacing !== false;
  const showAlign = toolbar.align !== false;
  const showColumns = !isWord && !isWaterfall && toolbar.columns !== false;
  const showOpenType = toolbar.openType !== false;
  const swatches = toolbar.swatches ?? [];
  const presets = toolbar.presets ?? [];
  const namedInstances = props.namedInstances ?? [];
  const showSyncToggle = Boolean(toolbar.syncToggle && props.syncGroup);
  const showMobileDrawer = Boolean(toolbar.mobileDrawer);

  const weightOptions = props.weightOptions?.length ? props.weightOptions : DEFAULT_SPECIMEN_WEIGHT_OPTIONS;
  const weightSet = resolveWeightSet([...weightOptions]);
  const weightValue =
    props.weight && weightSet.options.some((o) => o.value === props.weight)
      ? props.weight
      : weightSet.options[0]!.value;
  const selectedWeightOpt = weightSet.options.find((o) => o.value === weightValue) ?? weightSet.options[0]!;
  const parsedWeight = parseVariableFontStyleToken(weightValue, { fallbackNumericWeight: '400' });
  const fontStyle = props.fontStyle ?? (parsedWeight.italic ? 'italic' : 'normal');

  const enabledTags = (props.features ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const disabledTags = (props.disabledFeatures ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const featureCss = fontFeatureSettingsCssFromTags(new Set(enabledTags), new Set(disabledTags));
  const hasCustomFeatures = enabledTags.length > 0 || disabledTags.length > 0;
  const axes = props.axes ?? [];
  const showAxes = Boolean(toolbar.axes && axes.length > 0);
  const showInstances =
    namedInstances.length > 0 && toolbar.instances !== false && (toolbar.instances === true || showAxes);
  const hasOpszAxis = axes.some((a) => a.tag === 'opsz');
  const autoOpsz =
    typeof props.autoOpsz === 'boolean'
      ? props.autoOpsz
      : hasOpszAxis && props.axisValues?.opsz === undefined;
  const axisValues: Record<string, number> = {};
  for (const axis of axes) {
    axisValues[axis.tag] = props.axisValues?.[axis.tag] ?? axis.default;
  }

  const idBase = props.idPrefix?.trim() || `tf-sp-${++autoSpecimenCounter}`;
  const otPanelId = `${idBase}-ot`;
  const weightTriggerId = `${idBase}-weight-trigger`;
  const weightListboxId = `${idBase}-weight-listbox`;

  host.classList.add('tf-specimen-block', 'typeface-specimen-block');
  if (!host.parentElement?.closest('.tf-specimen-stack')) {
    host.classList.add('tf-specimen-stack', 'typeface-specimen-stack');
  }
  if (props.fontFamily) host.style.setProperty('--tf-specimen-font-family', props.fontFamily);
  host.dataset.modeHost = mode;
  host.dataset.chrome = chrome;
  if (density !== 'comfortable') host.dataset.density = density;
  else delete host.dataset.density;
  if (props.syncGroup) host.dataset.syncGroup = props.syncGroup;
  else delete host.dataset.syncGroup;
  if (props.syncFields?.length) host.dataset.syncFields = props.syncFields.join(',');
  else delete host.dataset.syncFields;
  if (props.syncUrl) host.dataset.syncUrl = props.syncUrl;
  else delete host.dataset.syncUrl;
  if (props.syncUrl && props.syncUrlPrefix) host.dataset.syncUrlPrefix = props.syncUrlPrefix;
  else delete host.dataset.syncUrlPrefix;
  host.dataset.weightPrefix = labels.weightPrefix;
  host.dataset.labelCssCopied = labels.cssCopied;
  host.dataset.labelEditValue = labels.editValueAria;
  host.dataset.labelAxisPlay = labels.axisPlay;
  host.dataset.labelAxisPause = labels.axisPause;
  host.dataset.locale = locale;

  const frag = doc.createDocumentFragment();
  const toolbarEl = createEl(doc, 'div', [
    'tf-toolbar-basic',
    'toolbar-basic',
    'tf-toolbar-cluster',
    'toolbar-control-cluster',
    classNames?.specimenToolbar,
  ]);
  toolbarEl.dataset.part = 'toolbar';
  if (resolvedOrder.chromeFirst) toolbarEl.dataset.toolbarOrder = 'chrome-first';
  toolbarEl.setAttribute('role', 'group');
  toolbarEl.setAttribute('aria-label', labels.controlsAria);

  const slotStart = createEl(doc, 'div', ['tf-toolbar-slot', 'tf-toolbar-slot--start']);
  slotStart.dataset.part = 'slot-toolbar-start';
  slotStart.dataset.slotTarget = 'toolbar-start';
  for (const child of slotted['toolbar-start']) slotStart.appendChild(child);
  toolbarEl.appendChild(slotStart);

  const metrics = createEl(doc, 'div', ['tf-toolbar-metrics', 'toolbar-basic-metrics', classNames?.specimenMetrics]);
  metrics.dataset.part = 'toolbar-metrics';
  if (showWeight) {
    const weightGroup = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--weight', 'toolbar-group', 'toolbar-group--weight']);
    if (weightSet.options.length > 1) {
      const wrap = createEl(doc, 'div', ['tf-sp-weight-wrap', 'sp-weight-wrap']);
      wrap.dataset.role = 'weight';
      const root = createEl(doc, 'div', ['tf-select', classNames?.dropdownRoot]);
      root.id = `${idBase}-weight`;
      root.dataset.selectPurpose = labels.weightPrefix;
      root.dataset.selectLazy = '1';
      const trig = createEl(doc, 'button', ['tf-select-trigger', 'tf-dropdown-trigger', classNames?.dropdownTrigger]);
      trig.type = 'button';
      trig.id = weightTriggerId;
      trig.setAttribute('aria-haspopup', 'listbox');
      trig.setAttribute('aria-expanded', 'false');
      trig.setAttribute('aria-controls', weightListboxId);
      trig.setAttribute('aria-label', formatTemplate(labels.weightAriaTemplate, { prefix: labels.weightPrefix, value: selectedWeightOpt.label }));
      const valSpan = createEl(doc, 'span', ['tf-select-value', 'select-value']);
      valSpan.textContent = selectedWeightOpt.label;
      const arrow = createEl(doc, 'span', ['tf-select-arrow', 'select-arrow']);
      arrow.setAttribute('aria-hidden', 'true');
      trig.append(valSpan, arrow);
      const panel = createEl(doc, 'div', ['tf-select-dropdown', 'tf-dropdown-panel', classNames?.dropdownPanel]);
      panel.id = weightListboxId;
      panel.setAttribute('role', 'listbox');
      panel.setAttribute('aria-labelledby', weightTriggerId);
      panel.inert = true;
      root.append(trig, panel);
      wrap.appendChild(root);
      weightGroup.appendChild(wrap);
    } else {
      const st = createEl(doc, 'span', ['tf-sp-weight-static', 'sp-weight-static', 'tf-toolbar-plain', 'toolbar-plain-control']);
      st.textContent = selectedWeightOpt.label;
      weightGroup.appendChild(st);
    }
    metrics.appendChild(weightGroup);
  }

  const makeSlider = (
    groupExtra: string[],
    icon: KitIconName,
    roleName: string,
    ariaLabel: string,
    min: number,
    max: number,
    step: number,
    value: number,
    readout: string,
  ) => {
    const g = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--slider', 'toolbar-group', 'toolbar-group--slider', ...groupExtra]);
    const lbl = createEl(doc, 'label', ['tf-sp-slider', 'slider', 'sp-slider', classNames?.specimenSlider]);
    lbl.dataset.part = 'slider';
    const spVal = createEl(doc, 'span', ['tf-sp-val', 'sp-val']);
    spVal.dataset.role = `${roleName}-val`;
    spVal.dataset.editable = 'true';
    spVal.textContent = readout;
    const input = createEl(doc, 'input');
    input.type = 'range';
    input.dataset.role = roleName;
    input.setAttribute('aria-label', ariaLabel);
    if (readout) input.setAttribute('aria-valuetext', readout);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    lbl.append(createSvgIcon(doc, icon, 18, 'icon'), spVal, input);
    g.appendChild(lbl);
    return g;
  };

  if (showSize) {
    metrics.appendChild(
      makeSlider(['tf-toolbar-group--slider-size', 'toolbar-group--slider-size'], 'type-size', 'size', labels.fontSize, bounds.min, bounds.max, 1, bounds.min, ''),
    );
  }
  if (showLineHeight) {
    metrics.appendChild(
      makeSlider(['tf-toolbar-group--slider-lh', 'toolbar-group--slider-lh'], 'line-height', 'lh', labels.lineHeight, SPECIMEN_LINE_HEIGHT_BOUNDS.min, SPECIMEN_LINE_HEIGHT_BOUNDS.max, SPECIMEN_LINE_HEIGHT_BOUNDS.step, lineHeight, lineHeight.toFixed(2)),
    );
  }
  if (showLetterSpacing) {
    metrics.appendChild(
      makeSlider(['tf-toolbar-group--slider-ls', 'toolbar-group--slider-ls', 'toolbar-group--last-slider'], 'letter-spacing', 'ls', labels.letterSpacing, -0.35, 0.2, 0.005, lsEm ?? 0, lsEm === null ? '' : `${lsEm.toFixed(3)}em`),
    );
  }
  toolbarEl.appendChild(metrics);

  const chromeWrap = createEl(doc, 'div', ['tf-toolbar-chrome', 'toolbar-basic-chrome', classNames?.specimenChrome]);
  chromeWrap.dataset.part = 'toolbar-chrome';

  if (showInstances) {
    const instGroup = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--instances']);
    if (resolvedOrder.custom) instGroup.style.order = String(resolvedOrder.chrome.instances);
    const select = createEl(doc, 'select', ['tf-instance-select', classNames?.specimenInstances]);
    select.dataset.part = 'instances';
    select.dataset.role = 'instance-select';
    select.setAttribute('aria-label', labels.instancesLabel);
    const placeholderOpt = createEl(doc, 'option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = labels.instancesLabel;
    select.appendChild(placeholderOpt);
    for (const inst of namedInstances) {
      const opt = createEl(doc, 'option');
      opt.value = inst.name;
      opt.textContent = inst.name;
      opt.dataset.instanceCoords = JSON.stringify(inst.coordinates);
      select.appendChild(opt);
    }
    instGroup.appendChild(select);
    chromeWrap.appendChild(instGroup);
  }

  if (presets.length > 0) {
    const presetGroup = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--presets']);
    if (resolvedOrder.custom) presetGroup.style.order = String(resolvedOrder.chrome.presets);
    const select = createEl(doc, 'select', ['tf-preset-select', classNames?.specimenPresets]);
    select.dataset.part = 'presets';
    select.dataset.role = 'preset-select';
    select.setAttribute('aria-label', labels.presetsLabel);
    const placeholderOpt = createEl(doc, 'option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = labels.presetsLabel;
    select.appendChild(placeholderOpt);
    presets.forEach((preset, idx) => {
      const opt = createEl(doc, 'option');
      opt.value = String(idx);
      opt.textContent = preset.label;
      opt.dataset.presetText = preset.text;
      if (preset.lang) opt.dataset.presetLang = preset.lang;
      if (preset.dir) opt.dataset.presetDir = preset.dir;
      select.appendChild(opt);
    });
    presetGroup.appendChild(select);
    chromeWrap.appendChild(presetGroup);
  }

  if (swatches.length > 0) {
    const swatchGroupWrap = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--swatches']);
    if (resolvedOrder.custom) swatchGroupWrap.style.order = String(resolvedOrder.chrome.swatches);
    const swatchGroup = createEl(doc, 'div', ['tf-swatch-group', classNames?.specimenSwatches]);
    swatchGroup.dataset.part = 'swatches';
    swatchGroup.setAttribute('role', 'group');
    swatchGroup.setAttribute('aria-label', labels.swatchesLabel);
    swatches.forEach((swatch, idx) => {
      const btn = createEl(doc, 'button', ['tf-swatch-btn']);
      btn.type = 'button';
      btn.dataset.role = 'swatch';
      btn.dataset.swatchIndex = String(idx);
      btn.dataset.swatchFg = swatch.fg;
      btn.dataset.swatchBg = swatch.bg;
      btn.title = swatch.label;
      btn.setAttribute('aria-label', swatch.label);
      btn.setAttribute('aria-pressed', 'false');
      btn.style.background = `linear-gradient(135deg, ${swatch.bg} 50%, ${swatch.fg} 50%)`;
      swatchGroup.appendChild(btn);
    });
    swatchGroupWrap.appendChild(swatchGroup);
    chromeWrap.appendChild(swatchGroupWrap);
  }

  const makeIconBtn = (cls: string, roleName: string, label: string, icon?: KitIconName, pressed?: boolean, textContent?: string) => {
    const b = createEl(doc, 'button', [cls, cls.replace(/^tf-/u, ''), classNames?.specimenButton]);
    b.type = 'button';
    b.dataset.part = 'button';
    b.dataset.role = roleName;
    b.title = label;
    b.setAttribute('aria-label', label);
    if (pressed !== undefined) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (icon) b.appendChild(createSvgIcon(doc, icon));
    else if (textContent) b.textContent = textContent;
    return b;
  };

  const hasExtras = Boolean(
    toolbar.direction ||
      toolbar.writingMode ||
      toolbar.textCase ||
      toolbar.kerning ||
      toolbar.invert ||
      toolbar.reset ||
      toolbar.copyCss ||
      showSyncToggle,
  );
  if (showAlign || showColumns || hasExtras) {
    const layout = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--buttons', 'tf-toolbar-group--layout', 'toolbar-group', 'toolbar-group--buttons', 'toolbar-group--layout']);
    if (resolvedOrder.custom) layout.style.order = String(resolvedOrder.chrome.layout);
    layout.setAttribute('role', 'group');
    layout.setAttribute('aria-label', labels.layout);

    if (showAlign) {
      const alignGroup = createEl(doc, 'div', ['tf-btn-group', 'tf-btn-group--align', classNames?.specimenButtonGroup]);
      alignGroup.dataset.part = 'button-group';
      alignGroup.setAttribute('role', 'group');
      alignGroup.setAttribute('aria-label', labels.alignmentLabel);
      alignGroup.append(
        makeIconBtn('tf-btn-align', 'align-left', labels.alignLeft, 'align-left', align === 'left'),
        makeIconBtn('tf-btn-align', 'align-center', labels.alignCenter, 'align-center', align === 'center'),
      );
      if (toolbar.rightAlign) {
        alignGroup.appendChild(makeIconBtn('tf-btn-align', 'align-right', labels.alignRight, 'align-right', align === 'right'));
      }
      layout.appendChild(alignGroup);
    }

    if (showColumns) {
      const colsGroup = createEl(doc, 'div', ['tf-btn-group', 'tf-btn-group--cols', classNames?.specimenButtonGroup]);
      colsGroup.dataset.part = 'button-group';
      colsGroup.setAttribute('role', 'group');
      colsGroup.setAttribute('aria-label', labels.columnsLabel);
      colsGroup.append(
        makeIconBtn('tf-btn-icon', 'col-1', labels.col1, 'columns-1', columns === 1),
        makeIconBtn('tf-btn-icon', 'col-2', labels.col2, 'columns-2', columns === 2),
        makeIconBtn('tf-btn-icon', 'col-3', labels.col3, 'columns-3', columns === 3),
      );
      layout.appendChild(colsGroup);
    }

    if (hasExtras) {
      const extras = createEl(doc, 'div', ['tf-btn-group', 'tf-btn-group--extras', classNames?.specimenButtonGroup]);
      extras.dataset.part = 'button-group';
      extras.setAttribute('role', 'group');
      if (showSyncToggle) extras.appendChild(makeIconBtn('tf-btn-icon', 'sync-toggle', labels.syncAllLabel, 'link', true));
      if (toolbar.direction) extras.appendChild(makeIconBtn('tf-btn-icon', 'dir-toggle', labels.directionToggle, undefined, dir === 'rtl', dir === 'rtl' ? labels.directionRtl : labels.directionLtr));
      if (toolbar.writingMode) extras.appendChild(makeIconBtn('tf-btn-icon', 'writing-mode-toggle', labels.writingModeToggle, undefined, writingMode === 'vertical-rl', '↕'));
      if (toolbar.textCase) {
        const badge = textCase === 'uppercase' ? 'AA' : textCase === 'lowercase' ? 'aa' : textCase === 'capitalize' ? 'Ab' : 'Aa';
        extras.appendChild(makeIconBtn('tf-btn-icon', 'case-toggle', labels.textCaseToggle, undefined, textCase !== 'none', badge));
      }
      if (toolbar.kerning) extras.appendChild(makeIconBtn('tf-btn-icon', 'kerning-toggle', labels.kerningToggle, undefined, kerning, 'AV'));
      if (toolbar.invert) extras.appendChild(makeIconBtn('tf-btn-icon', 'invert-toggle', labels.invertToggle, 'contrast', false));
      if (toolbar.reset) extras.appendChild(makeIconBtn('tf-btn-icon', 'reset-text', labels.resetText, 'reset'));
      if (toolbar.copyCss) extras.appendChild(makeIconBtn('tf-btn-icon', 'copy-css', labels.copyCss, 'copy'));
      layout.appendChild(extras);
    }
    chromeWrap.appendChild(layout);
  }

  if (showOpenType) {
    const otGroup = createEl(doc, 'div', ['tf-toolbar-group', 'tf-toolbar-group--opentype', 'toolbar-group', 'toolbar-group--opentype']);
    if (resolvedOrder.custom) otGroup.style.order = String(resolvedOrder.chrome.openType);
    const otMenu = createEl(doc, 'div', ['tf-select', 'tf-opentype-menu', 'opentype-menu', classNames?.dropdownRoot]);
    otMenu.dataset.role = 'ot-menu';
    otMenu.dataset.ssSkip = '1';
    const otTrig = createEl(doc, 'button', [
      'tf-select-trigger',
      'tf-dropdown-trigger',
      'tf-opentype-trigger',
      'opentype-trigger',
      classNames?.dropdownTrigger,
      hasCustomFeatures && 'tf-opentype-trigger--features-on',
      hasCustomFeatures && 'opentype-trigger--features-on',
    ]);
    otTrig.type = 'button';
    otTrig.dataset.role = 'ot-trigger';
    otTrig.setAttribute('aria-expanded', 'false');
    otTrig.setAttribute('aria-controls', otPanelId);
    otTrig.setAttribute('aria-label', labels.openTypeAria);
    const otVal = createEl(doc, 'span', ['tf-select-value', 'select-value']);
    const otFull = createEl(doc, 'span', ['tf-opentype-trigger__label-full', 'opentype-trigger__label-full']);
    otFull.textContent = labels.openTypeTrigger;
    const otShort = createEl(doc, 'span', ['tf-opentype-trigger__label-short', 'opentype-trigger__label-short']);
    otShort.setAttribute('aria-hidden', 'true');
    otShort.textContent = labels.openTypeCompact;
    otVal.append(otFull, otShort);
    const otArrow = createEl(doc, 'span', ['tf-select-arrow', 'select-arrow']);
    otArrow.setAttribute('aria-hidden', 'true');
    otTrig.append(otVal, otArrow);
    const otPanel = createEl(doc, 'div', ['tf-select-dropdown', 'tf-dropdown-panel', 'tf-opentype-panel', 'opentype-panel', classNames?.dropdownPanel]);
    otPanel.id = otPanelId;
    otPanel.dataset.role = 'ot-panel';
    otPanel.setAttribute('role', 'group');
    otPanel.setAttribute('aria-label', labels.openTypeAria);
    otPanel.inert = true;
    otMenu.append(otTrig, otPanel);
    otGroup.appendChild(otMenu);
    chromeWrap.appendChild(otGroup);
  }

  if (showMobileDrawer) {
    const moreBtn = createEl(doc, 'button', ['tf-btn-icon', 'tf-btn-mobile-more', classNames?.specimenButton]);
    moreBtn.type = 'button';
    moreBtn.dataset.part = 'button';
    moreBtn.dataset.role = 'mobile-more';
    if (resolvedOrder.custom) moreBtn.style.order = '98';
    moreBtn.title = labels.mobileMoreLabel;
    moreBtn.setAttribute('aria-label', labels.mobileMoreLabel);
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.appendChild(createSvgIcon(doc, 'sliders'));
    chromeWrap.appendChild(moreBtn);
  }

  const slotEnd = createEl(doc, 'div', ['tf-toolbar-slot', 'tf-toolbar-slot--end']);
  slotEnd.dataset.part = 'slot-toolbar-end';
  slotEnd.dataset.slotTarget = 'toolbar-end';
  if (resolvedOrder.custom) slotEnd.style.order = '99';
  for (const child of slotted['toolbar-end']) slotEnd.appendChild(child);
  chromeWrap.appendChild(slotEnd);

  toolbarEl.appendChild(chromeWrap);
  frag.appendChild(toolbarEl);

  if (showAxes) {
    const axesBar = createEl(doc, 'div', ['tf-toolbar-axes', classNames?.specimenAxes]);
    axesBar.dataset.part = 'toolbar-axes';
    axesBar.setAttribute('role', 'group');
    axesBar.setAttribute('aria-label', labels.axesLabel);
    for (const axis of axes) {
      const axisId = `${idBase}-axis-${axis.tag}`;
      const val = axisValues[axis.tag] ?? axis.default;
      const lbl = createEl(doc, 'label', ['tf-axis-control']);
      lbl.htmlFor = axisId;
      const head = createEl(doc, 'span', ['tf-axis-control__head']);
      const nameSpan = createEl(doc, 'span');
      nameSpan.textContent = `${axis.label} (${axis.tag})`;
      const meta = createEl(doc, 'span', ['tf-axis-control__meta']);
      if (axis.tag === 'opsz') {
        const autoBtn = createEl(doc, 'button', ['tf-axis-auto-btn']);
        autoBtn.type = 'button';
        autoBtn.dataset.role = 'opsz-auto';
        autoBtn.setAttribute('aria-pressed', autoOpsz ? 'true' : 'false');
        autoBtn.textContent = labels.opszAuto;
        meta.appendChild(autoBtn);
      }
      if (toolbar.animateAxes) {
        const playBtn = createEl(doc, 'button', ['tf-axis-play-btn']);
        playBtn.type = 'button';
        playBtn.dataset.role = 'axis-play';
        playBtn.dataset.axisTag = axis.tag;
        playBtn.setAttribute('aria-pressed', 'false');
        playBtn.setAttribute('aria-label', labels.axisPlay);
        playBtn.title = labels.axisPlay;
        const playSvg = createSvgIcon(doc, 'play', 11);
        playSvg.dataset.icon = 'play';
        const pauseSvg = createSvgIcon(doc, 'pause', 11);
        pauseSvg.dataset.icon = 'pause';
        playBtn.append(playSvg, pauseSvg);
        meta.appendChild(playBtn);
      }
      const output = createEl(doc, 'output');
      output.setAttribute('for', axisId);
      output.dataset.axisOutput = axis.tag;
      output.textContent = String(val);
      meta.appendChild(output);
      head.append(nameSpan, meta);
      const input = createEl(doc, 'input');
      input.id = axisId;
      input.type = 'range';
      input.dataset.role = 'axis';
      input.dataset.axisTag = axis.tag;
      input.min = String(axis.min);
      input.max = String(axis.max);
      input.step = String(axis.step ?? 1);
      input.value = String(val);
      lbl.append(head, input);
      axesBar.appendChild(lbl);
    }
    frag.appendChild(axesBar);
  }

  const copyStatus = createEl(doc, 'span', ['tf-sr-only']);
  copyStatus.dataset.role = 'copy-status';
  copyStatus.setAttribute('role', 'status');
  copyStatus.setAttribute('aria-live', 'polite');
  frag.appendChild(copyStatus);

  const editor = createEl(doc, 'div', [
    'tf-specimen-editor',
    'specimen-editor',
    'tf-specimen-editor--static',
    'specimen-editor--static',
    classNames?.specimenEditor,
  ]);
  editor.dataset.part = 'editor';
  editor.contentEditable = 'true';
  editor.spellcheck = false;
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('dir', dir);
  editor.setAttribute('aria-multiline', isWord ? 'false' : 'true');
  editor.setAttribute('aria-label', formatTemplate(labels.editorAriaTemplate, { position: 1, total: 1 }));
  editor.dataset.editor = '';
  editor.dataset.mode = mode;
  editor.dataset.cols = String(columns);
  editor.dataset.align = align;
  editor.dataset.writingMode = writingMode;
  editor.dataset.autoOpsz = autoOpsz ? 'true' : 'false';
  editor.dataset.fit = fit ? 'true' : 'false';
  editor.dataset.fitMin = String(fitMin);
  editor.dataset.fitMax = String(fitMax);
  editor.dataset.fitScale = String(fitScale);
  editor.dataset.weight = weightValue;
  editor.dataset.weightSet = '0';
  editor.dataset.initialLang = props.lang ?? '';
  editor.dataset.otTags = enabledTags.join(',');
  if (disabledTags.length > 0) editor.dataset.otOffTags = disabledTags.join(',');
  editor.dataset.lsEm = lsEm === null ? 'false' : 'true';
  if (props.lang) editor.lang = props.lang;
  editor.textContent = text;

  const styleTarget = isWaterfall ? createEl(doc, 'div', ['tf-waterfall', classNames?.specimenWaterfall]) : editor;
  styleTarget.style.setProperty('--tf-editor-font-size', fontSize);
  styleTarget.style.setProperty('--tf-editor-font-size-mobile', mobileFontSize);
  styleTarget.style.setProperty('--tf-editor-fit-scale', '1');
  styleTarget.style.setProperty('--tf-editor-line-height', String(lineHeight));
  styleTarget.style.setProperty('--tf-editor-letter-spacing', letterSpacing);
  styleTarget.style.setProperty('--tf-editor-text-align', align);
  styleTarget.style.setProperty('--tf-editor-font-weight', parsedWeight.weight);
  styleTarget.style.setProperty('--tf-editor-font-style', fontStyle);
  styleTarget.style.setProperty('--tf-editor-font-feature-settings', featureCss);
  const effectiveAxes = Object.fromEntries(
    Object.entries(axisValues).filter(([tag]) => {
      if (tag === 'wght' && !showAxes) return false;
      if (tag === 'opsz' && autoOpsz) return false;
      return true;
    }),
  );
  if (Object.keys(effectiveAxes).length > 0) {
    styleTarget.style.setProperty('--tf-editor-font-variation-settings', formatFontVariationSettings(effectiveAxes));
  }
  if (hasOpszAxis) {
    styleTarget.style.setProperty('--tf-editor-font-optical-sizing', autoOpsz ? 'auto' : 'none');
  }
  if (textCase !== 'none') styleTarget.style.setProperty('--tf-editor-text-transform', textCase);
  if (!kerning) styleTarget.style.setProperty('--tf-editor-font-kerning', 'none');
  if (writingMode !== 'horizontal-tb') styleTarget.style.setProperty('--tf-editor-writing-mode', writingMode);

  if (isWaterfall) {
    styleTarget.dataset.part = 'waterfall';
    styleTarget.dataset.role = 'waterfall';
    styleTarget.setAttribute('dir', dir);
    if (props.lang) styleTarget.lang = props.lang;
    resolvedWaterfallSizes.forEach((sizePx, rowIdx) => {
      const row = createEl(doc, 'div', [
        'tf-waterfall-row',
        rowIdx === 0 && 'tf-waterfall-row--primary',
        classNames?.specimenWaterfallRow,
      ]);
      row.dataset.part = 'waterfall-row';
      row.style.setProperty('--tf-waterfall-size', `${sizePx}px`);
      const lbl = createEl(doc, 'span', ['tf-waterfall-label']);
      lbl.dataset.part = 'waterfall-label';
      lbl.setAttribute('aria-hidden', 'true');
      lbl.textContent = `${sizePx}px`;
      if (rowIdx === 0) {
        row.append(lbl, editor);
      } else {
        const sample = createEl(doc, 'div', ['tf-waterfall-sample']);
        sample.dataset.part = 'waterfall-sample';
        sample.dataset.waterfallSample = '';
        sample.setAttribute('aria-hidden', 'true');
        sample.textContent = text;
        row.append(lbl, sample);
      }
      styleTarget.appendChild(row);
    });
    frag.appendChild(styleTarget);
  } else {
    frag.appendChild(editor);
  }

  const slotAfter = createEl(doc, 'div', ['tf-after-editor-slot']);
  slotAfter.dataset.part = 'slot-after-editor';
  slotAfter.dataset.slotTarget = 'after-editor';
  for (const child of slotted['after-editor']) slotAfter.appendChild(child);
  frag.appendChild(slotAfter);

  frag.appendChild(
    buildOpenTypeTemplate(doc, props.featureGroups ?? DEFAULT_SPECIMEN_FEATURE_GROUPS, props.loclLanguages ?? [], labels, isZh, classNames),
  );
  const weightTpl = buildWeightTemplate(doc, weightSet, labels, classNames);
  if (weightTpl) frag.appendChild(weightTpl);

  host.replaceChildren(frag);
}
