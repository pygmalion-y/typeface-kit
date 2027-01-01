/**
 * Controller for one `<type-specimen>` block. Supports static/variable weight picking,
 * multi-axis sliders, OpenType features, `locl` language pills, color swatches, sample-text presets,
 * inline numeric value editing, cross-block `sync-group`, opt-in URL state sync, and imperative control.
 */
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import {
  fontFeatureSettingsCssFromTags,
  parseOpenTypeTagsFromDataAttribute,
} from '../../lib/opentype-feature-settings';
import {
  clampOpticalSize,
  formatFontVariationSettings,
  nextSpecimenTextCase,
  resolveEditorWhiteSpace,
  resolveInitialOpenTypeState,
  resolveResponsiveSizeBounds,
  samplePingPongAxisValue,
  toggleOpenTypeFeature,
  type OpenTypeFeatureState,
} from '../../lib/specimen-editor';
import type { SpecimenSyncField, SpecimenTextCase, SpecimenUrlSyncMode } from '../../lib/specimen-schema';
import {
  emitKitEvent,
  type SpecimenChangeSource,
  type SpecimenStatePatch,
  type SpecimenStateSnapshot,
  type SpecimenSwatchValue,
} from '../../types/events';
import { syncRangeProgress } from '../ui/range-progress';
import { initKitSelect } from '../ui/select';
import { cancelFit, FIT_SCALE_VAR, scheduleFit, type FitRequest } from './fit';
import { OpenTypeController } from './opentype-controller';
import { bindPlainTextEditor } from './plain-text-editor';
import {
  broadcastSpecimenSync,
  markSpecimenStackEdited,
  registerSpecimenBlock,
  unregisterSpecimenBlock,
  type SpecimenRuntimeHost,
} from './runtime';

type Align = 'left' | 'center' | 'right';

export interface SpecimenControllerHandle {
  dispose(): void;
  getState(): SpecimenStateSnapshot;
  setState(patch: SpecimenStatePatch, source?: SpecimenChangeSource): void;
  setText(text: string, source?: SpecimenChangeSource): void;
  setAxis(tag: string, value: number, source?: SpecimenChangeSource): void;
  toggleFeature(tag: string, enabled?: boolean, source?: SpecimenChangeSource): void;
  setSwatch(swatch: SpecimenSwatchValue | number | null, source?: SpecimenChangeSource): void;
  setInstance(name: string, source?: SpecimenChangeSource): boolean;
  setTextCase(textCase: SpecimenTextCase, source?: SpecimenChangeSource): void;
  setKerning(enabled: boolean, source?: SpecimenChangeSource): void;
  setAutoOpsz(enabled: boolean, source?: SpecimenChangeSource): void;
  toggleAxisAnimation(tag: string, playing?: boolean): void;
  stopAllAnimations(): void;
  reset(source?: SpecimenChangeSource): void;
  getCss(): string;
}

interface SpecimenState {
  size: number | null;
  fontWeight: string;
  fontStyle: 'normal' | 'italic';
  lineHeight: number;
  letterSpacing: number;
  align: Align;
  columns: number;
  lang: string;
  dir: 'ltr' | 'rtl' | 'auto';
  writingMode: 'horizontal-tb' | 'vertical-rl';
  textCase: SpecimenTextCase;
  kerning: boolean;
  autoOpsz: boolean;
  inverted: boolean;
  swatch: SpecimenSwatchValue | null;
  axes: Record<string, number>;
  features: OpenTypeFeatureState;
}

interface SpecimenConfig {
  mode: string;
  fit: boolean;
  fitMin: number;
  fitMax: number;
  fitScale: number;
  sizeCeilingMax: number;
  weightSet: string;
  prefit: boolean;
  initialText: string;
  syncGroup: string | null;
  syncFields: ReadonlySet<SpecimenSyncField>;
  syncUrl: SpecimenUrlSyncMode;
  syncUrlPrefix: string;
}

const VALID_SYNC_FIELDS = new Set<SpecimenSyncField>([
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

const AXIS_ANIMATION_PERIOD_MS = 3200;

function caseBadgeFor(textCase: SpecimenTextCase): string {
  if (textCase === 'uppercase') return 'AA';
  if (textCase === 'lowercase') return 'aa';
  if (textCase === 'capitalize') return 'Ab';
  return 'Aa';
}

const role = <T extends Element = HTMLElement>(host: Element, name: string): T | null =>
  host.querySelector<T>(`[data-role="${name}"]`);

const finite = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback);

function parseSyncFields(raw: string | undefined): Set<SpecimenSyncField> {
  if (!raw?.trim()) return new Set<SpecimenSyncField>(['text']);
  const out = new Set<SpecimenSyncField>();
  for (const part of raw.split(',')) {
    const token = part.trim() as SpecimenSyncField;
    if (VALID_SYNC_FIELDS.has(token)) out.add(token);
  }
  return out.size > 0 ? out : new Set<SpecimenSyncField>(['text']);
}

function readUrlParams(mode: SpecimenUrlSyncMode): URLSearchParams | null {
  if (!mode || typeof window === 'undefined') return null;
  if (mode === 'hash') {
    const raw = window.location.hash.replace(/^#\/?\??/u, '');
    return new URLSearchParams(raw);
  }
  return new URLSearchParams(window.location.search);
}

class SpecimenBlock implements SpecimenRuntimeHost, SpecimenControllerHandle {
  readonly editor: HTMLElement;
  private readonly styleHost: HTMLElement;
  private readonly waterfallEl: HTMLElement | null;
  private readonly waterfallSamples: HTMLElement[];
  private readonly ac = new AbortController();
  private readonly config: SpecimenConfig;
  private readonly state: SpecimenState;
  private readonly hasOpszAxis: boolean;
  private readonly opszRange: { min: number; max: number } | null;
  private readonly animatingAxes = new Map<string, { min: number; max: number; step: number; startTime: number }>();
  private animRaf = 0;
  private disposed = false;
  private syncEnabled = true;

  private readonly sizeInput: HTMLInputElement | null;
  private readonly lhInput: HTMLInputElement | null;
  private readonly lsInput: HTMLInputElement | null;
  private readonly sizeVal: HTMLElement | null;
  private readonly lhVal: HTMLElement | null;
  private readonly lsVal: HTMLElement | null;
  private readonly alignButtons: Record<Align, HTMLElement | null>;
  private readonly columnButtons: Array<HTMLElement | null>;
  private readonly axisInputs: HTMLInputElement[];
  private readonly axisPlayButtons: HTMLButtonElement[];
  private readonly opszAutoBtn: HTMLButtonElement | null;
  private readonly instanceSelect: HTMLSelectElement | null;
  private readonly caseBtn: HTMLButtonElement | null;
  private readonly kerningBtn: HTMLButtonElement | null;
  private readonly swatchButtons: HTMLButtonElement[];
  private readonly presetSelect: HTMLSelectElement | null;
  private readonly syncToggleBtn: HTMLButtonElement | null;
  private readonly mobileMoreBtn: HTMLButtonElement | null;
  private readonly dirBtn: HTMLButtonElement | null;
  private readonly writingModeBtn: HTMLButtonElement | null;
  private readonly invertBtn: HTMLButtonElement | null;
  private readonly resetBtn: HTMLButtonElement | null;
  private readonly copyCssBtn: HTMLButtonElement | null;
  private readonly statusEl: HTMLElement | null;
  private readonly weightRoot: HTMLElement | null;
  private readonly weightPanel: HTMLElement | null;
  private readonly disposeWeightSelect: () => void;
  private readonly openType: OpenTypeController;

  private lastInlineSize = -1;
  private responsiveSizeMax: number;
  private copyTimer = 0;
  private urlSyncTimer = 0;

  constructor(private readonly host: HTMLElement) {
    const editor = host.querySelector<HTMLElement>('[data-editor]');
    if (!editor) {
      throw new Error('<type-specimen> is missing its [data-editor] element');
    }
    this.editor = editor;
    this.waterfallEl = role<HTMLElement>(host, 'waterfall');
    this.waterfallSamples = Array.from(host.querySelectorAll<HTMLElement>('[data-waterfall-sample]'));
    this.styleHost = this.waterfallEl ?? this.editor;
    this.sizeInput = role<HTMLInputElement>(host, 'size');
    this.lhInput = role<HTMLInputElement>(host, 'lh');
    this.lsInput = role<HTMLInputElement>(host, 'ls');
    this.sizeVal = role(host, 'size-val');
    this.lhVal = role(host, 'lh-val');
    this.lsVal = role(host, 'ls-val');
    this.alignButtons = {
      left: role(host, 'align-left'),
      center: role(host, 'align-center'),
      right: role(host, 'align-right'),
    };
    this.columnButtons = [role(host, 'col-1'), role(host, 'col-2'), role(host, 'col-3')];
    this.axisInputs = Array.from(host.querySelectorAll<HTMLInputElement>('[data-role="axis"]'));
    this.axisPlayButtons = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-role="axis-play"]'));
    this.opszAutoBtn = role<HTMLButtonElement>(host, 'opsz-auto');
    this.instanceSelect = role<HTMLSelectElement>(host, 'instance-select');
    this.caseBtn = role<HTMLButtonElement>(host, 'case-toggle');
    this.kerningBtn = role<HTMLButtonElement>(host, 'kerning-toggle');
    this.swatchButtons = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-role="swatch"]'));
    this.presetSelect = role<HTMLSelectElement>(host, 'preset-select');
    this.syncToggleBtn = role<HTMLButtonElement>(host, 'sync-toggle');
    this.mobileMoreBtn = role<HTMLButtonElement>(host, 'mobile-more');
    this.dirBtn = role<HTMLButtonElement>(host, 'dir-toggle');
    this.writingModeBtn = role<HTMLButtonElement>(host, 'writing-mode-toggle');
    this.invertBtn = role<HTMLButtonElement>(host, 'invert-toggle');
    this.resetBtn = role<HTMLButtonElement>(host, 'reset-text');
    this.copyCssBtn = role<HTMLButtonElement>(host, 'copy-css');
    this.statusEl = role<HTMLElement>(host, 'copy-status');

    const ds = editor.dataset;
    const sizeCeilingMax = finite(Number(this.sizeInput?.max), 320);
    const syncUrlAttr = host.dataset.syncUrl;
    const syncUrl: SpecimenUrlSyncMode =
      syncUrlAttr === 'hash' || syncUrlAttr === 'query' ? syncUrlAttr : false;

    this.config = {
      mode: ds.mode ?? 'phrase',
      fit: ds.fit === 'true',
      fitMin: finite(Number(ds.fitMin), 1),
      fitMax: finite(Number(ds.fitMax), 1000),
      fitScale: finite(Number(ds.fitScale), 1),
      sizeCeilingMax,
      weightSet: ds.weightSet ?? '0',
      prefit: ds.prefitEm !== undefined,
      initialText: editor.textContent ?? '',
      syncGroup: host.dataset.syncGroup?.trim() || null,
      syncFields: parseSyncFields(host.dataset.syncFields),
      syncUrl,
      syncUrlPrefix: host.dataset.syncUrlPrefix?.trim() || 'tf',
    };
    this.responsiveSizeMax = sizeCeilingMax;

    const otTemplate = this.sectionTemplate('template[data-ot-template]');
    const availableFeatureTags = new Set<string>();
    if (otTemplate) {
      for (const button of otTemplate.content.querySelectorAll<HTMLElement>('[data-feature]')) {
        const tag = button.dataset.feature?.trim().toLowerCase();
        if (tag) availableFeatureTags.add(tag);
      }
    }
    const weightTemplate = this.sectionTemplate(`template[data-weight-set="${this.config.weightSet}"]`);

    const lsAuthoredInEm = ds.lsEm === 'true';
    let letterSpacing = finite(Number(this.lsInput?.value), 0);
    if (!lsAuthoredInEm) {
      const cs = getComputedStyle(editor);
      letterSpacing = finite(parseFloat(cs.letterSpacing) / (parseFloat(cs.fontSize) || 16), 0);
    }
    const authoredEnabled = parseOpenTypeTagsFromDataAttribute(ds.otTags ?? '');
    const authoredDisabled = parseOpenTypeTagsFromDataAttribute(ds.otOffTags ?? '');
    const authoredEnabledFeatures = new Set(authoredEnabled);
    const initialFontFeatureSettings =
      this.styleHost.style.getPropertyValue('--tf-editor-font-feature-settings').trim() || 'normal';
    const initialFeatures = resolveInitialOpenTypeState({
      authoredEnabled,
      authoredDisabled,
      availableTags: availableFeatureTags,
      letterSpacingEm: letterSpacing,
    });
    const initialWeightToken = ds.weight ?? '400';
    const parsedInitial = parseVariableFontStyleToken(initialWeightToken, { fallbackNumericWeight: '400' });
    const initialFontWeight =
      this.styleHost.style.getPropertyValue('--tf-editor-font-weight').trim() || parsedInitial.weight;
    const inlineFontStyle = this.styleHost.style.getPropertyValue('--tf-editor-font-style').trim();
    const initialFontStyle: 'normal' | 'italic' =
      inlineFontStyle === 'italic' || (inlineFontStyle === '' && parsedInitial.italic) ? 'italic' : 'normal';
    const initialLang = ds.initialLang ?? editor.lang ?? '';
    const initialAlign: Align =
      ds.align === 'center' ? 'center' : ds.align === 'right' ? 'right' : 'left';
    const initialDir: 'ltr' | 'rtl' | 'auto' =
      this.styleHost.getAttribute('dir') === 'rtl'
        ? 'rtl'
        : this.styleHost.getAttribute('dir') === 'auto'
          ? 'auto'
          : 'ltr';
    const initialWritingMode: 'horizontal-tb' | 'vertical-rl' =
      ds.writingMode === 'vertical-rl' ? 'vertical-rl' : 'horizontal-tb';
    const rawCase = this.styleHost.style.getPropertyValue('--tf-editor-text-transform').trim();
    const initialTextCase: SpecimenTextCase =
      rawCase === 'uppercase' || rawCase === 'lowercase' || rawCase === 'capitalize' ? rawCase : 'none';
    const initialKerning = this.styleHost.style.getPropertyValue('--tf-editor-font-kerning').trim() !== 'none';

    const axes: Record<string, number> = {};
    const initialFvs = this.styleHost.style.getPropertyValue('--tf-editor-font-variation-settings').trim();
    if (initialFvs && initialFvs !== 'normal') {
      for (const match of initialFvs.matchAll(/["']([A-Za-z0-9]{4})["']\s+(-?(?:\d+\.?\d*|\.\d+))/gu)) {
        const tag = match[1];
        const val = Number(match[2]);
        if (tag && Number.isFinite(val)) axes[tag] = val;
      }
    }
    for (const input of this.axisInputs) {
      const tag = input.dataset.axisTag?.trim();
      const val = Number(input.value);
      if (tag && Number.isFinite(val)) axes[tag] = val;
    }

    const opszInput = this.axisInputs.find((i) => i.dataset.axisTag?.trim() === 'opsz') ?? null;
    this.hasOpszAxis = Boolean(opszInput || 'opsz' in axes);
    this.opszRange = opszInput
      ? { min: finite(Number(opszInput.min), 6), max: finite(Number(opszInput.max), 144) }
      : null;
    const initialAutoOpsz = this.hasOpszAxis && ds.autoOpsz === 'true';

    const initialLineHeight = finite(
      Number(this.lhInput?.value ?? this.styleHost.style.getPropertyValue('--tf-editor-line-height')),
      1.3,
    );

    this.state = {
      size: null,
      fontWeight: initialFontWeight,
      fontStyle: initialFontStyle,
      lineHeight: initialLineHeight,
      letterSpacing,
      align: initialAlign,
      columns: Math.max(1, Math.min(3, Number(ds.cols) || 1)),
      lang: initialLang,
      dir: initialDir,
      writingMode: initialWritingMode,
      textCase: initialTextCase,
      kerning: initialKerning,
      autoOpsz: initialAutoOpsz,
      inverted: host.getAttribute('data-inverted') === 'true',
      swatch: null,
      axes,
      features: initialFeatures,
    };

    this.weightRoot = role(host, 'weight')?.querySelector<HTMLElement>('.tf-select') ?? null;
    this.weightPanel = this.weightRoot?.querySelector<HTMLElement>('.tf-select-dropdown') ?? null;
    this.disposeWeightSelect = this.weightRoot
      ? initKitSelect(this.weightRoot, {
          initialValue: initialWeightToken,
          prepare: () => {
            if (this.weightPanel && weightTemplate) {
              this.weightPanel.replaceChildren(weightTemplate.content.cloneNode(true));
            }
          },
        })
      : () => {};

    this.openType = new OpenTypeController({
      root: role(host, 'ot-menu'),
      trigger: role(host, 'ot-trigger'),
      panel: role(host, 'ot-panel'),
      template: otTemplate,
      editor: this.styleHost,
      signal: this.ac.signal,
      initialFeatures,
      authoredEnabledFeatures,
      initialFontFeatureSettings,
      availableFeatureTags,
      initialLang,
      getLetterSpacing: () => this.state.letterSpacing,
      onFeaturesChange: (features) => {
        this.state.features = features;
        this.queueFit();
        this.emitChange('user');
      },
      onLangChange: (lang) => {
        this.state.lang = lang;
        this.renderLang();
        this.queueFit();
        this.emitChange('user');
      },
    });

    this.bind();
    if (!lsAuthoredInEm) this.renderMetrics();
    else {
      if (this.lhInput) syncRangeProgress(this.lhInput);
      if (this.lsInput) syncRangeProgress(this.lsInput);
    }
    if (this.sizeInput) syncRangeProgress(this.sizeInput);
    for (const input of this.axisInputs) syncRangeProgress(input);
    this.hydrateFromUrl();
    this.renderSize();
    this.renderAxes();
    this.syncInstanceSelect();
    if (this.hasOpszAxis && this.state.autoOpsz && this.config.mode !== 'waterfall') {
      const computedPx = parseFloat(getComputedStyle(this.editor).fontSize);
      if (Number.isFinite(computedPx)) this.syncAutoOpszDisplay(computedPx);
    }
    this.queueFit();
    registerSpecimenBlock(this.host, this);
    emitKitEvent(this.host, 'tf-ready', {
      mode: this.config.mode,
      fontWeight: this.state.fontWeight,
      fontStyle: this.state.fontStyle,
      align: this.state.align,
      columns: this.state.columns,
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAllAnimations();
    if (this.copyTimer) window.clearTimeout(this.copyTimer);
    if (this.urlSyncTimer) window.clearTimeout(this.urlSyncTimer);
    this.ac.abort();
    unregisterSpecimenBlock(this.host, this);
    cancelFit(this);
    this.disposeWeightSelect();
    this.openType.dispose();
    this.setActive(false);
  }

  getSyncGroup(): string | null {
    return this.config.syncGroup;
  }

  isSyncEnabled(): boolean {
    return this.syncEnabled;
  }

  getState(): SpecimenStateSnapshot {
    return {
      mode: this.config.mode,
      text: this.editor.textContent ?? '',
      size: this.state.size,
      fontWeight: this.state.fontWeight,
      fontStyle: this.state.fontStyle,
      lineHeight: this.state.lineHeight,
      letterSpacing: this.state.letterSpacing,
      align: this.state.align,
      columns: this.state.columns,
      lang: this.state.lang,
      dir: this.state.dir,
      writingMode: this.state.writingMode,
      textCase: this.state.textCase,
      kerning: this.state.kerning,
      autoOpsz: this.state.autoOpsz,
      inverted: this.state.inverted,
      swatch: this.state.swatch ? { ...this.state.swatch } : null,
      axes: { ...this.state.axes },
      enabledFeatures: [...this.state.features.enabled],
      disabledFeatures: [...this.state.features.disabled],
    };
  }

  setState(patch: SpecimenStatePatch, source: SpecimenChangeSource = 'api'): void {
    if (this.disposed) return;
    let needsFit = false;
    let changed = false;

    if (patch.text !== undefined && patch.text !== (this.editor.textContent ?? '')) {
      this.editor.textContent = patch.text;
      this.syncWaterfallText();
      needsFit = true;
      changed = true;
    }
    if (patch.weight !== undefined) {
      const parsed = parseVariableFontStyleToken(patch.weight, { fallbackNumericWeight: '400' });
      this.state.fontWeight = parsed.weight;
      this.state.fontStyle = parsed.italic ? 'italic' : 'normal';
      this.syncWeightAxisFromWeight(parsed.weight);
      this.renderWeight();
      needsFit = true;
      changed = true;
    } else {
      if (patch.fontWeight !== undefined && patch.fontWeight !== this.state.fontWeight) {
        this.state.fontWeight = patch.fontWeight;
        this.syncWeightAxisFromWeight(patch.fontWeight);
        this.renderWeight();
        needsFit = true;
        changed = true;
      }
      if (patch.fontStyle !== undefined && patch.fontStyle !== this.state.fontStyle) {
        this.state.fontStyle = patch.fontStyle;
        this.renderWeight();
        needsFit = true;
        changed = true;
      }
    }
    if (patch.size !== undefined && patch.size !== this.state.size) {
      this.state.size = patch.size === null ? null : finite(patch.size, this.state.size ?? 32);
      this.applyWhiteSpace();
      this.renderSize();
      if (this.state.size === null) needsFit = true;
      changed = true;
    }
    if (patch.lineHeight !== undefined && Number.isFinite(patch.lineHeight) && patch.lineHeight !== this.state.lineHeight) {
      this.state.lineHeight = patch.lineHeight;
      this.renderMetrics();
      changed = true;
    }
    if (patch.letterSpacing !== undefined && Number.isFinite(patch.letterSpacing) && patch.letterSpacing !== this.state.letterSpacing) {
      this.state.letterSpacing = patch.letterSpacing;
      this.renderMetrics();
      needsFit = true;
      changed = true;
    }
    if (patch.align !== undefined && patch.align !== this.state.align) {
      this.state.align = patch.align;
      this.renderAlign();
      changed = true;
    }
    if (patch.columns !== undefined) {
      const cols = Math.max(1, Math.min(3, Math.round(patch.columns)));
      if (cols !== this.state.columns) {
        this.state.columns = cols;
        this.renderColumns();
        this.applyWhiteSpace();
        needsFit = true;
        changed = true;
      }
    }
    if (patch.lang !== undefined && patch.lang !== this.state.lang) {
      this.state.lang = patch.lang;
      this.renderLang();
      this.openType.syncState(this.state.features, this.state.lang);
      needsFit = true;
      changed = true;
    }
    if (patch.dir !== undefined && patch.dir !== this.state.dir) {
      this.state.dir = patch.dir;
      this.styleHost.setAttribute('dir', this.state.dir);
      this.editor.setAttribute('dir', this.state.dir);
      this.dirBtn?.setAttribute('aria-pressed', String(this.state.dir === 'rtl'));
      changed = true;
    }
    if (patch.writingMode !== undefined && patch.writingMode !== this.state.writingMode) {
      this.state.writingMode = patch.writingMode;
      this.editor.dataset.writingMode = this.state.writingMode;
      this.styleHost.style.setProperty('--tf-editor-writing-mode', this.state.writingMode);
      this.writingModeBtn?.setAttribute('aria-pressed', String(this.state.writingMode === 'vertical-rl'));
      needsFit = true;
      changed = true;
    }
    if (patch.textCase !== undefined && patch.textCase !== this.state.textCase) {
      this.state.textCase = patch.textCase;
      this.renderTextCase();
      needsFit = true;
      changed = true;
    }
    if (patch.kerning !== undefined && patch.kerning !== this.state.kerning) {
      this.state.kerning = patch.kerning;
      this.renderKerning();
      needsFit = true;
      changed = true;
    }
    if (patch.autoOpsz !== undefined && this.hasOpszAxis && patch.autoOpsz !== this.state.autoOpsz) {
      this.state.autoOpsz = patch.autoOpsz;
      this.editor.dataset.autoOpsz = String(this.state.autoOpsz);
      if (this.state.autoOpsz && this.config.mode !== 'waterfall') {
        const px = this.state.size ?? parseFloat(getComputedStyle(this.editor).fontSize);
        if (Number.isFinite(px)) this.syncAutoOpszDisplay(px);
      }
      this.renderAxes();
      changed = true;
    }
    if (patch.inverted !== undefined && patch.inverted !== this.state.inverted) {
      this.state.inverted = patch.inverted;
      if (this.state.inverted) {
        this.state.swatch = null;
        this.renderSwatch();
        this.host.setAttribute('data-inverted', 'true');
      } else {
        this.host.removeAttribute('data-inverted');
      }
      this.invertBtn?.setAttribute('aria-pressed', String(this.state.inverted));
      changed = true;
    }
    if (patch.swatch !== undefined) {
      this.applySwatchValue(patch.swatch);
      changed = true;
    }
    if (patch.instance) {
      const opt = Array.from(this.instanceSelect?.options ?? []).find((o) => o.value === patch.instance);
      const rawCoords = opt?.dataset.instanceCoords;
      if (rawCoords) {
        try {
          const parsed = JSON.parse(rawCoords) as Record<string, number>;
          if (parsed && typeof parsed === 'object') {
            patch = { ...patch, axes: { ...parsed, ...(patch.axes ?? {}) } };
          }
        } catch {
          /* Ignore malformed instance coordinates. */
        }
      }
    }
    if (patch.axes) {
      for (const [tag, rawVal] of Object.entries(patch.axes)) {
        if (!Number.isFinite(rawVal)) continue;
        this.state.axes[tag] = rawVal;
        if (tag === 'wght') {
          this.state.fontWeight = String(Math.round(rawVal));
          this.renderWeight();
        }
        if (tag === 'opsz' && patch.autoOpsz !== true && this.hasOpszAxis) {
          this.state.autoOpsz = false;
          this.editor.dataset.autoOpsz = 'false';
        }
        const input = this.axisInputs.find((i) => i.dataset.axisTag === tag);
        if (input) {
          input.value = String(rawVal);
          syncRangeProgress(input);
        }
        const readout = this.host.querySelector<HTMLElement>(`[data-axis-output="${tag}"]`);
        if (readout) readout.textContent = String(Number(rawVal.toFixed(2)));
        needsFit = true;
        changed = true;
      }
      this.renderAxes();
      this.syncInstanceSelect();
    }
    if (patch.enabledFeatures !== undefined || patch.disabledFeatures !== undefined) {
      const nextFeatures: OpenTypeFeatureState = {
        enabled: new Set(
          (patch.enabledFeatures ?? [...this.state.features.enabled]).map((t) => t.trim().toLowerCase()).filter(Boolean),
        ),
        disabled: new Set(
          (patch.disabledFeatures ?? [...this.state.features.disabled]).map((t) => t.trim().toLowerCase()).filter(Boolean),
        ),
      };
      this.state.features = nextFeatures;
      this.openType.syncState(nextFeatures, this.state.lang);
      needsFit = true;
      changed = true;
    }

    if (needsFit) this.queueFit();
    if (changed) this.emitChange(source);
  }

  setText(text: string, source: SpecimenChangeSource = 'api'): void {
    this.setState({ text }, source);
  }

  setAxis(tag: string, value: number, source: SpecimenChangeSource = 'api'): void {
    if (!tag || !Number.isFinite(value)) return;
    this.setState({ axes: { [tag]: value } }, source);
  }

  toggleFeature(tag: string, enabled?: boolean, source: SpecimenChangeSource = 'api'): void {
    const clean = tag.trim().toLowerCase();
    if (!clean) return;
    const isCurrentlyOn = this.state.features.enabled.has(clean);
    if (enabled !== undefined && enabled === isCurrentlyOn) return;
    const next = toggleOpenTypeFeature(this.state.features, clean);
    this.state.features = next;
    this.openType.syncState(next, this.state.lang);
    this.queueFit();
    this.emitChange(source);
  }

  setSwatch(swatch: SpecimenSwatchValue | number | null, source: SpecimenChangeSource = 'api'): void {
    if (typeof swatch === 'number') {
      const btn = this.swatchButtons[swatch];
      if (!btn) return;
      const fg = btn.dataset.swatchFg;
      const bg = btn.dataset.swatchBg;
      if (!fg || !bg) return;
      const same = this.state.swatch?.fg === fg && this.state.swatch?.bg === bg;
      this.setState({ swatch: same ? null : { fg, bg } }, source);
      return;
    }
    this.setState({ swatch }, source);
  }

  setInstance(name: string, source: SpecimenChangeSource = 'api'): boolean {
    if (!this.instanceSelect) return false;
    const opt = Array.from(this.instanceSelect.options).find((o) => o.value === name);
    const raw = opt?.dataset.instanceCoords;
    if (!opt || !raw) return false;
    try {
      const coords = JSON.parse(raw) as Record<string, number>;
      this.stopAllAnimations();
      this.setState({ axes: coords, ...(this.hasOpszAxis && 'opsz' in coords ? { autoOpsz: false } : {}) }, source);
      this.instanceSelect.value = name;
      return true;
    } catch {
      return false;
    }
  }

  setTextCase(textCase: SpecimenTextCase, source: SpecimenChangeSource = 'api'): void {
    this.setState({ textCase }, source);
  }

  setKerning(enabled: boolean, source: SpecimenChangeSource = 'api'): void {
    this.setState({ kerning: enabled }, source);
  }

  setAutoOpsz(enabled: boolean, source: SpecimenChangeSource = 'api'): void {
    if (!this.hasOpszAxis) return;
    this.setState({ autoOpsz: enabled }, source);
  }

  toggleAxisAnimation(tag: string, playing?: boolean): void {
    const clean = tag.trim();
    if (!clean) return;
    const isPlaying = this.animatingAxes.has(clean);
    const next = playing !== undefined ? playing : !isPlaying;
    if (!next) {
      this.stopAxisAnimation(clean);
      return;
    }
    const input = this.axisInputs.find((i) => i.dataset.axisTag?.trim() === clean);
    if (!input) return;
    const min = finite(Number(input.min), 0);
    const max = finite(Number(input.max), 100);
    if (max <= min) return;
    const step = finite(Number(input.step), 1);
    const current = finite(this.state.axes[clean] ?? Number(input.value), min);
    const norm = Math.max(0, Math.min(1, (current - min) / (max - min)));
    const phaseOffset = (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * norm))) / (Math.PI * 2)) * AXIS_ANIMATION_PERIOD_MS;
    if (clean === 'opsz' && this.hasOpszAxis && this.state.autoOpsz) {
      this.state.autoOpsz = false;
      this.editor.dataset.autoOpsz = 'false';
    }
    this.animatingAxes.set(clean, { min, max, step, startTime: performance.now() - phaseOffset });
    this.syncAxisPlayButtons();
    if (!this.animRaf) this.stepAxisAnimations();
  }

  stopAllAnimations(): void {
    if (this.animRaf) {
      window.cancelAnimationFrame(this.animRaf);
      this.animRaf = 0;
    }
    if (this.animatingAxes.size > 0) {
      this.animatingAxes.clear();
      this.syncAxisPlayButtons();
    }
  }

  reset(source: SpecimenChangeSource = 'api'): void {
    this.setState({ text: this.config.initialText }, source);
  }

  getCss(): string {
    const cs = getComputedStyle(this.editor);
    const lines = [
      `font-family: ${cs.fontFamily};`,
      `font-weight: ${this.state.fontWeight};`,
      `font-style: ${this.state.fontStyle};`,
      `font-size: ${cs.fontSize};`,
      `line-height: ${this.state.lineHeight};`,
      `letter-spacing: ${this.state.letterSpacing}em;`,
    ];
    if (this.state.textCase !== 'none') lines.push(`text-transform: ${this.state.textCase};`);
    if (!this.state.kerning) lines.push('font-kerning: none;');
    if (this.hasOpszAxis) {
      lines.push(`font-optical-sizing: ${this.state.autoOpsz ? 'auto' : 'none'};`);
    }
    const ffs = fontFeatureSettingsCssFromTags(this.state.features.enabled, this.state.features.disabled);
    if (ffs !== 'normal') lines.push(`font-feature-settings: ${ffs};`);
    const effectiveAxes = this.effectiveVariationAxes();
    const fvs = formatFontVariationSettings(effectiveAxes);
    if (fvs !== 'normal') lines.push(`font-variation-settings: ${fvs};`);
    return lines.join('\n');
  }

  applySyncedState(snapshot: SpecimenStateSnapshot, fields: ReadonlySet<SpecimenSyncField>): void {
    const patch: SpecimenStatePatch = {};
    if (fields.has('text')) patch.text = snapshot.text;
    if (fields.has('weight')) {
      patch.fontWeight = snapshot.fontWeight;
      patch.fontStyle = snapshot.fontStyle;
    }
    if (fields.has('size')) patch.size = snapshot.size;
    if (fields.has('lineHeight')) patch.lineHeight = snapshot.lineHeight;
    if (fields.has('letterSpacing')) patch.letterSpacing = snapshot.letterSpacing;
    if (fields.has('align')) patch.align = snapshot.align;
    if (fields.has('textCase')) patch.textCase = snapshot.textCase;
    if (fields.has('kerning')) patch.kerning = snapshot.kerning;
    if (fields.has('axes') && Object.keys(snapshot.axes).length > 0) patch.axes = snapshot.axes;
    if (fields.has('features')) {
      patch.enabledFeatures = snapshot.enabledFeatures;
      patch.disabledFeatures = snapshot.disabledFeatures;
    }
    if (fields.has('theme')) {
      patch.inverted = snapshot.inverted;
      patch.swatch = snapshot.swatch;
    }
    this.setState(patch, 'sync');
  }

  private bind(): void {
    const { signal } = this.ac;
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | null,
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => el?.addEventListener(type, handler as EventListener, { signal });

    on(this.sizeInput, 'input', () => {
      if (!this.sizeInput) return;
      this.state.size = Number(this.sizeInput.value);
      this.applyWhiteSpace();
      this.renderSize();
      this.emitChange('user');
    });
    on(this.sizeInput, 'change', () => {
      if (!this.sizeInput) return;
      if (this.state.size !== null && this.state.size <= this.responsiveSizeMax) {
        const currentMin = finite(Number(this.sizeInput.min), 6);
        this.applySizeInputBounds(currentMin, this.responsiveSizeMax);
      }
    });
    on(this.lhInput, 'input', () => {
      if (!this.lhInput) return;
      this.state.lineHeight = Number(this.lhInput.value);
      this.renderMetrics();
      this.emitChange('user');
    });
    on(this.lsInput, 'input', () => {
      if (!this.lsInput) return;
      this.state.letterSpacing = Number(this.lsInput.value);
      this.renderMetrics();
      this.queueFit();
      this.emitChange('user');
    });

    this.bindInlineNumericEdit(this.sizeVal, this.sizeInput, (n) => {
      this.state.size = Math.round(n);
      this.applyWhiteSpace();
      this.renderSize();
      this.emitChange('user');
    });
    this.bindInlineNumericEdit(this.lhVal, this.lhInput, (n) => {
      this.state.lineHeight = n;
      this.renderMetrics();
      this.emitChange('user');
    });
    this.bindInlineNumericEdit(this.lsVal, this.lsInput, (n) => {
      this.state.letterSpacing = n;
      this.renderMetrics();
      this.queueFit();
      this.emitChange('user');
    });

    on(this.alignButtons.left, 'click', () => this.setAlign('left'));
    on(this.alignButtons.center, 'click', () => this.setAlign('center'));
    on(this.alignButtons.right, 'click', () => this.setAlign('right'));
    this.columnButtons.forEach((button, i) => on(button, 'click', () => this.setColumns(i + 1)));

    for (const input of this.axisInputs) {
      on(input, 'input', () => {
        const tag = input.dataset.axisTag?.trim();
        const val = Number(input.value);
        if (!tag || !Number.isFinite(val)) return;
        this.stopAxisAnimation(tag);
        this.state.axes[tag] = val;
        syncRangeProgress(input);
        if (tag === 'wght') {
          this.state.fontWeight = String(Math.round(val));
          this.renderWeight();
        }
        if (tag === 'opsz' && this.hasOpszAxis && this.state.autoOpsz) {
          this.state.autoOpsz = false;
          this.editor.dataset.autoOpsz = 'false';
        }
        const readout = this.host.querySelector<HTMLElement>(`[data-axis-output="${tag}"]`);
        if (readout) readout.textContent = String(Number(val.toFixed(2)));
        this.renderAxes();
        this.syncInstanceSelect();
        this.queueFit();
        this.emitChange('user');
      });
    }

    for (const btn of this.axisPlayButtons) {
      on(btn, 'click', () => {
        const tag = btn.dataset.axisTag?.trim();
        if (tag) this.toggleAxisAnimation(tag);
      });
    }

    on(this.opszAutoBtn, 'click', () => {
      this.setAutoOpsz(!this.state.autoOpsz, 'user');
    });

    on(this.instanceSelect, 'change', () => {
      if (!this.instanceSelect?.value) return;
      this.setInstance(this.instanceSelect.value, 'user');
    });

    on(this.caseBtn, 'click', () => {
      this.setTextCase(nextSpecimenTextCase(this.state.textCase), 'user');
    });

    on(this.kerningBtn, 'click', () => {
      this.setKerning(!this.state.kerning, 'user');
    });

    this.swatchButtons.forEach((btn, idx) => {
      on(btn, 'click', () => this.setSwatch(idx, 'user'));
    });

    on(this.presetSelect, 'change', () => {
      if (!this.presetSelect) return;
      const opt = this.presetSelect.selectedOptions[0];
      if (!opt || !opt.value) return;
      const nextText = opt.dataset.presetText;
      const nextLang = opt.dataset.presetLang;
      const nextDir = opt.dataset.presetDir as 'ltr' | 'rtl' | 'auto' | undefined;
      const patch: SpecimenStatePatch = {};
      if (nextText !== undefined) patch.text = nextText;
      if (nextLang !== undefined) patch.lang = nextLang;
      if (nextDir) patch.dir = nextDir;
      this.setState(patch, 'user');
    });

    on(this.syncToggleBtn, 'click', () => {
      this.syncEnabled = !this.syncEnabled;
      this.syncToggleBtn?.setAttribute('aria-pressed', String(this.syncEnabled));
    });

    on(this.mobileMoreBtn, 'click', () => {
      const next = this.host.getAttribute('data-mobile-drawer-open') !== 'true';
      if (next) this.host.setAttribute('data-mobile-drawer-open', 'true');
      else this.host.removeAttribute('data-mobile-drawer-open');
      this.mobileMoreBtn?.setAttribute('aria-expanded', String(next));
    });

    on(this.dirBtn, 'click', () => {
      this.state.dir = this.state.dir === 'rtl' ? 'ltr' : 'rtl';
      this.styleHost.setAttribute('dir', this.state.dir);
      this.editor.setAttribute('dir', this.state.dir);
      this.dirBtn?.setAttribute('aria-pressed', String(this.state.dir === 'rtl'));
      this.emitChange('user');
    });

    on(this.writingModeBtn, 'click', () => {
      this.state.writingMode =
        this.state.writingMode === 'vertical-rl' ? 'horizontal-tb' : 'vertical-rl';
      this.editor.dataset.writingMode = this.state.writingMode;
      this.styleHost.style.setProperty('--tf-editor-writing-mode', this.state.writingMode);
      this.writingModeBtn?.setAttribute('aria-pressed', String(this.state.writingMode === 'vertical-rl'));
      this.queueFit();
      this.emitChange('user');
    });

    on(this.invertBtn, 'click', () => {
      this.setState({ inverted: !this.state.inverted }, 'user');
    });

    on(this.resetBtn, 'click', () => {
      this.reset('user');
    });

    on(this.copyCssBtn, 'click', () => {
      const snippet = this.getCss();
      const copiedLabel = this.host.dataset.labelCssCopied || 'CSS copied';
      void navigator.clipboard?.writeText(snippet).then(
        () => {
          if (this.statusEl) this.statusEl.textContent = copiedLabel;
          emitKitEvent(this.host, 'tf-copy-css', { css: snippet });
          if (this.copyTimer) window.clearTimeout(this.copyTimer);
          this.copyTimer = window.setTimeout(() => {
            if (this.statusEl) this.statusEl.textContent = '';
          }, 1500);
        },
        () => {
          /* Ignore clipboard permission errors cleanly. */
        },
      );
    });

    this.weightRoot?.addEventListener(
      'select-change',
      (event) => {
        const value = (event as CustomEvent<{ value?: string }>).detail?.value;
        if (!value) return;
        const { weight, italic } = parseVariableFontStyleToken(value, { fallbackNumericWeight: '400' });
        this.state.fontWeight = weight;
        this.state.fontStyle = italic ? 'italic' : 'normal';
        this.syncWeightAxisFromWeight(weight);
        this.renderWeight();
        this.queueFit();
        this.emitChange('user');
      },
      { signal },
    );

    bindPlainTextEditor(this.editor, { singleLine: this.config.mode === 'word', signal });
    on(this.editor, 'input', () => {
      this.syncWaterfallText();
      markSpecimenStackEdited(this.host);
      if (this.config.fit) this.queueFit();
      this.emitChange('user');
    });
  }

  private bindInlineNumericEdit(
    readout: HTMLElement | null,
    range: HTMLInputElement | null,
    commit: (val: number) => void,
  ): void {
    if (!readout || !range || readout.dataset.editable !== 'true') return;
    readout.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (readout.querySelector('input')) return;
        const prevText = readout.textContent ?? '';
        const input = readout.ownerDocument.createElement('input');
        input.type = 'number';
        input.className = 'tf-sp-val-input';
        input.value = range.value;
        input.min = range.min;
        input.max = range.max;
        input.step = range.step;
        input.setAttribute('aria-label', this.host.dataset.labelEditValue || range.getAttribute('aria-label') || 'Edit value');

        let done = false;
        const finish = (apply: boolean) => {
          if (done) return;
          done = true;
          const parsed = Number(input.value);
          input.remove();
          if (apply && Number.isFinite(parsed)) {
            const min = finite(Number(range.min), parsed);
            const max = finite(Number(range.max), parsed);
            commit(Math.max(min, Math.min(max, parsed)));
          } else {
            readout.textContent = prevText;
          }
        };

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        });
        input.addEventListener('blur', () => finish(true));
        readout.textContent = '';
        readout.appendChild(input);
        input.focus();
        input.select();
      },
      { signal: this.ac.signal },
    );
  }

  private syncWeightAxisFromWeight(weight: string): void {
    if (!('wght' in this.state.axes)) return;
    const numeric = Number(weight);
    if (!Number.isFinite(numeric)) return;
    this.state.axes.wght = numeric;
    const wInput = this.axisInputs.find((i) => i.dataset.axisTag === 'wght');
    if (wInput) {
      wInput.value = String(numeric);
      syncRangeProgress(wInput);
    }
    const readout = this.host.querySelector<HTMLElement>('[data-axis-output="wght"]');
    if (readout) readout.textContent = String(numeric);
    this.renderAxes();
  }

  private applySwatchValue(swatch: SpecimenSwatchValue | null): void {
    this.state.swatch = swatch ? { ...swatch } : null;
    if (swatch) {
      this.state.inverted = false;
      this.host.removeAttribute('data-inverted');
      this.invertBtn?.setAttribute('aria-pressed', 'false');
    }
    this.renderSwatch();
  }

  private renderSwatch(): void {
    const sw = this.state.swatch;
    if (sw) {
      this.host.setAttribute('data-swatch-active', 'true');
      this.host.style.setProperty('--tf-swatch-fg', sw.fg);
      this.host.style.setProperty('--tf-swatch-bg', sw.bg);
    } else {
      this.host.removeAttribute('data-swatch-active');
      this.host.style.removeProperty('--tf-swatch-fg');
      this.host.style.removeProperty('--tf-swatch-bg');
    }
    for (const btn of this.swatchButtons) {
      const pressed = Boolean(sw && btn.dataset.swatchFg === sw.fg && btn.dataset.swatchBg === sw.bg);
      btn.setAttribute('aria-pressed', String(pressed));
    }
  }

  private hydrateFromUrl(): void {
    const params = readUrlParams(this.config.syncUrl);
    if (!params) return;
    const p = `${this.config.syncUrlPrefix}-`;
    const patch: SpecimenStatePatch = {};
    let hasAny = false;

    const text = params.get(`${p}text`);
    if (text !== null) {
      patch.text = text;
      hasAny = true;
    }
    const w = params.get(`${p}w`);
    if (w) {
      patch.weight = w;
      hasAny = true;
    }
    const sz = params.get(`${p}sz`);
    if (sz !== null && Number.isFinite(Number(sz))) {
      patch.size = Number(sz);
      hasAny = true;
    }
    const lh = params.get(`${p}lh`);
    if (lh !== null && Number.isFinite(Number(lh))) {
      patch.lineHeight = Number(lh);
      hasAny = true;
    }
    const ls = params.get(`${p}ls`);
    if (ls !== null && Number.isFinite(Number(ls))) {
      patch.letterSpacing = Number(ls);
      hasAny = true;
    }
    const axesRaw = params.get(`${p}axes`);
    if (axesRaw) {
      const axes: Record<string, number> = {};
      for (const pair of axesRaw.split(',')) {
        const [tag, valStr] = pair.split(':');
        const val = Number(valStr);
        if (tag && /^[A-Za-z0-9]{4}$/u.test(tag) && Number.isFinite(val)) axes[tag] = val;
      }
      if (Object.keys(axes).length > 0) {
        patch.axes = axes;
        hasAny = true;
      }
    }
    const otRaw = params.get(`${p}ot`);
    if (otRaw !== null) {
      patch.enabledFeatures = otRaw.split(',').map((t) => t.trim()).filter(Boolean);
      hasAny = true;
    }

    if (hasAny) this.setState(patch, 'api');
  }

  private scheduleUrlSync(): void {
    if (!this.config.syncUrl || typeof window === 'undefined' || typeof history === 'undefined') return;
    if (this.urlSyncTimer) window.clearTimeout(this.urlSyncTimer);
    this.urlSyncTimer = window.setTimeout(() => {
      this.urlSyncTimer = 0;
      if (this.disposed || !this.config.syncUrl) return;
      const params = readUrlParams(this.config.syncUrl) ?? new URLSearchParams();
      const p = `${this.config.syncUrlPrefix}-`;
      const text = this.editor.textContent ?? '';
      if (text !== this.config.initialText) params.set(`${p}text`, text);
      else params.delete(`${p}text`);
      const weightToken = this.state.fontStyle === 'italic' ? `${this.state.fontWeight}-italic` : this.state.fontWeight;
      params.set(`${p}w`, weightToken);
      if (this.state.size !== null) params.set(`${p}sz`, String(this.state.size));
      else params.delete(`${p}sz`);
      params.set(`${p}lh`, String(Number(this.state.lineHeight.toFixed(2))));
      params.set(`${p}ls`, String(Number(this.state.letterSpacing.toFixed(3))));
      const axesEntries = Object.entries(this.state.axes);
      if (axesEntries.length > 0) {
        params.set(`${p}axes`, axesEntries.map(([k, v]) => `${k}:${Number(v.toFixed(2))}`).join(','));
      } else {
        params.delete(`${p}axes`);
      }
      if (this.state.features.enabled.size > 0) {
        params.set(`${p}ot`, [...this.state.features.enabled].join(','));
      } else {
        params.delete(`${p}ot`);
      }
      const serialized = params.toString();
      const nextUrl =
        this.config.syncUrl === 'hash'
          ? `${window.location.pathname}${window.location.search}${serialized ? `#${serialized}` : ''}`
          : `${window.location.pathname}${serialized ? `?${serialized}` : ''}${window.location.hash}`;
      history.replaceState(history.state, '', nextUrl);
    }, 250);
  }

  handleResize(inline: number): void {
    if (this.disposed) return;
    if (this.lastInlineSize < 0) {
      this.lastInlineSize = inline;
      this.syncSizeBounds(inline);
      return;
    }
    if (Math.abs(inline - this.lastInlineSize) < 0.5) return;
    this.lastInlineSize = inline;
    this.syncSizeBounds(inline);
    this.queueFit();
  }

  setActive(active: boolean): void {
    if (active) {
      markSpecimenStackEdited(this.host);
      if (this.host.getAttribute('data-specimen-active') !== 'true') {
        this.host.setAttribute('data-specimen-active', 'true');
      }
    } else if (this.host.hasAttribute('data-specimen-active')) {
      this.host.removeAttribute('data-specimen-active');
    }
  }

  private setAlign(align: Align): void {
    this.state.align = align;
    this.renderAlign();
    this.emitChange('user');
  }

  private setColumns(columns: number): void {
    this.state.columns = columns;
    this.renderColumns();
    this.applyWhiteSpace();
    this.queueFit();
    this.emitChange('user');
  }

  private emitChange(source: SpecimenChangeSource): void {
    const snapshot = this.getState();
    emitKitEvent(this.host, 'tf-change', { ...snapshot, source });
    if (source !== 'sync' && this.config.syncGroup && this.syncEnabled) {
      broadcastSpecimenSync(this, this.config.syncGroup, snapshot, this.config.syncFields);
    }
    if (source === 'user') this.scheduleUrlSync();
  }

  private renderWeight(): void {
    this.styleHost.style.setProperty('--tf-editor-font-weight', this.state.fontWeight);
    this.styleHost.style.setProperty('--tf-editor-font-style', this.state.fontStyle);
  }

  private effectiveVariationAxes(): Record<string, number> {
    if (!this.hasOpszAxis || !this.state.autoOpsz) return this.state.axes;
    const copy: Record<string, number> = {};
    for (const [tag, val] of Object.entries(this.state.axes)) {
      if (tag !== 'opsz') copy[tag] = val;
    }
    return copy;
  }

  private renderAxes(): void {
    const effective = this.effectiveVariationAxes();
    this.styleHost.style.setProperty('--tf-editor-font-variation-settings', formatFontVariationSettings(effective));
    if (this.hasOpszAxis) {
      this.styleHost.style.setProperty('--tf-editor-font-optical-sizing', this.state.autoOpsz ? 'auto' : 'none');
      this.opszAutoBtn?.setAttribute('aria-pressed', String(this.state.autoOpsz));
    }
  }

  private renderTextCase(): void {
    if (this.state.textCase === 'none') this.styleHost.style.removeProperty('--tf-editor-text-transform');
    else this.styleHost.style.setProperty('--tf-editor-text-transform', this.state.textCase);
    if (this.caseBtn) {
      this.caseBtn.textContent = caseBadgeFor(this.state.textCase);
      this.caseBtn.setAttribute('aria-pressed', String(this.state.textCase !== 'none'));
    }
  }

  private renderKerning(): void {
    if (this.state.kerning) this.styleHost.style.removeProperty('--tf-editor-font-kerning');
    else this.styleHost.style.setProperty('--tf-editor-font-kerning', 'none');
    this.kerningBtn?.setAttribute('aria-pressed', String(this.state.kerning));
  }

  private syncWaterfallText(): void {
    if (this.waterfallSamples.length === 0) return;
    const text = this.editor.textContent ?? '';
    for (const sample of this.waterfallSamples) {
      if (sample.textContent !== text) sample.textContent = text;
    }
  }

  private syncAutoOpszDisplay(px: number): void {
    if (!this.hasOpszAxis || !this.state.autoOpsz || !this.opszRange) return;
    const clamped = clampOpticalSize(px, this.opszRange.min, this.opszRange.max);
    this.state.axes.opsz = clamped;
    const input = this.axisInputs.find((i) => i.dataset.axisTag === 'opsz');
    if (input) {
      input.value = String(clamped);
      syncRangeProgress(input);
    }
    const readout = this.host.querySelector<HTMLElement>('[data-axis-output="opsz"]');
    if (readout) readout.textContent = String(clamped);
  }

  private syncInstanceSelect(): void {
    if (!this.instanceSelect) return;
    let matched = '';
    for (const opt of Array.from(this.instanceSelect.options)) {
      const raw = opt.dataset.instanceCoords;
      if (!opt.value || !raw) continue;
      try {
        const coords = JSON.parse(raw) as Record<string, number>;
        const entries = Object.entries(coords);
        if (entries.length === 0) continue;
        const ok = entries.every(([tag, val]) => {
          const cur = this.state.axes[tag];
          return cur !== undefined && Math.abs(cur - val) <= 0.01;
        });
        if (ok) {
          matched = opt.value;
          break;
        }
      } catch {
        /* Ignore malformed option coordinates. */
      }
    }
    this.instanceSelect.value = matched;
  }

  private stopAxisAnimation(tag: string): void {
    if (!this.animatingAxes.delete(tag)) return;
    this.syncAxisPlayButtons();
    if (this.animatingAxes.size === 0 && this.animRaf) {
      window.cancelAnimationFrame(this.animRaf);
      this.animRaf = 0;
    }
  }

  private syncAxisPlayButtons(): void {
    const playLabel = this.host.dataset.labelAxisPlay || 'Animate axis';
    const pauseLabel = this.host.dataset.labelAxisPause || 'Pause axis animation';
    for (const btn of this.axisPlayButtons) {
      const tag = btn.dataset.axisTag?.trim() ?? '';
      const active = this.animatingAxes.has(tag);
      btn.setAttribute('aria-pressed', String(active));
      const label = active ? pauseLabel : playLabel;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  private stepAxisAnimations = (): void => {
    this.animRaf = 0;
    if (this.disposed || this.animatingAxes.size === 0) return;
    const now = performance.now();
    for (const [tag, cfg] of this.animatingAxes) {
      const next = samplePingPongAxisValue(cfg.min, cfg.max, now - cfg.startTime, AXIS_ANIMATION_PERIOD_MS, cfg.step);
      this.state.axes[tag] = next;
      if (tag === 'wght') {
        this.state.fontWeight = String(Math.round(next));
        this.renderWeight();
      }
      const input = this.axisInputs.find((i) => i.dataset.axisTag === tag);
      if (input) {
        input.value = String(next);
        syncRangeProgress(input);
      }
      const readout = this.host.querySelector<HTMLElement>(`[data-axis-output="${tag}"]`);
      if (readout) readout.textContent = String(next);
    }
    this.renderAxes();
    this.syncInstanceSelect();
    this.emitChange('api');
    this.animRaf = window.requestAnimationFrame(this.stepAxisAnimations);
  };

  private renderMetrics(): void {
    const { lineHeight, letterSpacing } = this.state;
    const style = this.styleHost.style;
    style.setProperty('--tf-editor-line-height', String(lineHeight));
    style.setProperty('--tf-editor-letter-spacing', `${letterSpacing}em`);
    if (this.lhInput) this.setRange(this.lhInput, lineHeight, lineHeight.toFixed(2), this.lhVal);
    if (this.lsInput) this.setRange(this.lsInput, letterSpacing, `${letterSpacing.toFixed(3)}em`, this.lsVal);
  }

  private renderAlign(): void {
    this.styleHost.style.setProperty('--tf-editor-text-align', this.state.align);
    for (const [align, button] of Object.entries(this.alignButtons)) {
      button?.setAttribute('aria-pressed', String(align === this.state.align));
    }
  }

  private renderColumns(): void {
    this.editor.dataset.cols = String(this.state.columns);
    this.columnButtons.forEach((button, i) => button?.setAttribute('aria-pressed', String(i + 1 === this.state.columns)));
  }

  private renderLang(): void {
    if (this.state.lang) {
      this.styleHost.lang = this.state.lang;
      this.editor.lang = this.state.lang;
    } else {
      this.styleHost.removeAttribute('lang');
      this.editor.removeAttribute('lang');
    }
  }

  private renderSize(): void {
    const { size } = this.state;
    const nextMode = size === null ? 'fluid' : 'manual';
    if (this.host.dataset.sizeMode !== nextMode) this.host.dataset.sizeMode = nextMode;
    if (size === null) return;
    const px = `${size}px`;
    this.styleHost.style.setProperty('--tf-editor-font-size', px);
    this.styleHost.style.setProperty('--tf-editor-font-size-mobile', px);
    if (this.editor.style.getPropertyValue(FIT_SCALE_VAR) !== '1') {
      this.editor.style.setProperty(FIT_SCALE_VAR, '1');
    }
    this.syncPrefit();
    if (this.sizeInput) this.setRange(this.sizeInput, size, px, this.sizeVal);
    if (this.config.mode !== 'waterfall') this.syncAutoOpszDisplay(size);
  }

  private applySizeInputBounds(min: number, max: number): void {
    if (!this.sizeInput) return;
    const nextMin = String(min);
    const nextMax = String(max);
    if (this.sizeInput.min !== nextMin) this.sizeInput.min = nextMin;
    if (this.sizeInput.max !== nextMax) this.sizeInput.max = nextMax;
    syncRangeProgress(this.sizeInput);
  }

  private syncSizeBounds(inlineWidth: number): void {
    const { min, max } = resolveResponsiveSizeBounds(this.config.mode, inlineWidth, this.config.sizeCeilingMax);
    this.responsiveSizeMax = max;
    if (this.state.size !== null) {
      const clamped = Math.max(min, Math.min(max, this.state.size));
      this.applySizeInputBounds(min, max);
      if (clamped !== this.state.size) {
        this.state.size = clamped;
        this.renderSize();
      }
      return;
    }
    if (!this.sizeInput) return;
    const currentPx = Number(this.sizeInput.value);
    const effectiveMax = Number.isFinite(currentPx)
      ? Math.max(max, Math.min(this.config.sizeCeilingMax, Math.round(currentPx)))
      : max;
    this.applySizeInputBounds(min, effectiveMax);
  }

  private setRange(input: HTMLInputElement, value: number, label: string, readout: HTMLElement | null): void {
    const next = String(value);
    if (input.value !== next && Number(input.value) !== value) input.value = next;
    syncRangeProgress(input);
    if (readout && !readout.querySelector('input') && readout.textContent !== label) {
      readout.textContent = label;
    }
    if (input.getAttribute('aria-valuetext') !== label) input.setAttribute('aria-valuetext', label);
  }

  private applyWhiteSpace(): void {
    const { whiteSpace, overflowWrap } = resolveEditorWhiteSpace(
      this.config.mode,
      this.state.columns,
      this.config.fit,
      this.state.size === null,
    );
    if (this.editor.style.whiteSpace !== whiteSpace) this.editor.style.whiteSpace = whiteSpace;
    const currentWrap = this.editor.style.getPropertyValue('overflow-wrap');
    if (overflowWrap) {
      if (currentWrap !== overflowWrap) this.editor.style.setProperty('overflow-wrap', overflowWrap);
    } else if (currentWrap) {
      this.editor.style.removeProperty('overflow-wrap');
    }
  }

  private sectionTemplate(selector: string): HTMLTemplateElement | null {
    return (
      this.host.querySelector<HTMLTemplateElement>(selector) ??
      this.host.closest('.tf-specimen-stack')?.querySelector<HTMLTemplateElement>(selector) ??
      null
    );
  }

  queueFit(): void {
    if (!this.disposed) scheduleFit(this);
  }

  private canFit(): boolean {
    return (
      this.config.fit &&
      this.state.size === null &&
      this.state.columns === 1 &&
      this.state.writingMode !== 'vertical-rl' &&
      /\S/u.test(this.editor.textContent ?? '')
    );
  }

  private syncPrefit(): void {
    if (!this.config.prefit) return;
    const next = this.canFit() ? 'true' : 'false';
    if (this.editor.dataset.prefit !== next) this.editor.dataset.prefit = next;
  }

  wantsFontSizeReadout(): boolean {
    return !this.disposed && this.state.size === null;
  }

  beginFit(): FitRequest | null {
    this.applyWhiteSpace();
    this.syncPrefit();
    if (!this.canFit()) {
      if (this.editor.style.getPropertyValue(FIT_SCALE_VAR) !== '1') {
        this.editor.style.setProperty(FIT_SCALE_VAR, '1');
      }
      return null;
    }
    return { minPx: this.config.fitMin, maxPx: this.config.fitMax, yamlScale: this.config.fitScale };
  }

  endFit(computedFontSizePx: number): void {
    if (this.disposed || this.state.size !== null) return;
    const px = Math.round(computedFontSizePx);
    if (!Number.isFinite(px)) return;
    const effectiveMax = Math.max(this.responsiveSizeMax, Math.min(this.config.sizeCeilingMax, px));
    const currentMin = finite(Number(this.sizeInput?.min), 6);
    this.applySizeInputBounds(currentMin, effectiveMax);
    if (this.sizeInput) this.setRange(this.sizeInput, px, `${px}px`, this.sizeVal);
    if (this.config.mode !== 'waterfall') this.syncAutoOpszDisplay(px);
  }
}

export function bindSpecimen(host: HTMLElement): SpecimenControllerHandle {
  return new SpecimenBlock(host);
}
