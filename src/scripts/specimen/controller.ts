/**
 * Controller for one `<type-specimen>` block. Supports static/variable weight picking,
 * multi-axis sliders, OpenType features, `locl` language pills, and opt-in RTL/vertical/invert/reset/copy-CSS controls.
 */
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import {
  fontFeatureSettingsCssFromTags,
  parseOpenTypeTagsFromDataAttribute,
} from '../../lib/opentype-feature-settings';
import {
  formatFontVariationSettings,
  resolveEditorWhiteSpace,
  resolveInitialOpenTypeState,
  resolveResponsiveSizeBounds,
  type OpenTypeFeatureState,
} from '../../lib/specimen-editor';
import { emitKitEvent } from '../../types/events';
import { syncRangeProgress } from '../ui/range-progress';
import { initKitSelect } from '../ui/select';
import { cancelFit, FIT_SCALE_VAR, scheduleFit, type FitRequest } from './fit';
import { OpenTypeController } from './opentype-controller';
import { bindPlainTextEditor } from './plain-text-editor';
import {
  markSpecimenStackEdited,
  registerSpecimenBlock,
  unregisterSpecimenBlock,
  type SpecimenRuntimeHost,
} from './runtime';

type Align = 'left' | 'center' | 'right';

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
  inverted: boolean;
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
}

const role = <T extends Element = HTMLElement>(host: Element, name: string): T | null =>
  host.querySelector<T>(`[data-role="${name}"]`);

const finite = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback);

class SpecimenBlock implements SpecimenRuntimeHost {
  readonly editor: HTMLElement;
  private readonly ac = new AbortController();
  private readonly config: SpecimenConfig;
  private readonly state: SpecimenState;
  private disposed = false;

  private readonly sizeInput: HTMLInputElement;
  private readonly lhInput: HTMLInputElement;
  private readonly lsInput: HTMLInputElement;
  private readonly sizeVal: HTMLElement | null;
  private readonly lhVal: HTMLElement | null;
  private readonly lsVal: HTMLElement | null;
  private readonly alignButtons: Record<Align, HTMLElement | null>;
  private readonly columnButtons: Array<HTMLElement | null>;
  private readonly axisInputs: HTMLInputElement[];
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

  constructor(private readonly host: HTMLElement) {
    const editor = host.querySelector<HTMLElement>('[data-editor]');
    const sizeInput = role<HTMLInputElement>(host, 'size');
    const lhInput = role<HTMLInputElement>(host, 'lh');
    const lsInput = role<HTMLInputElement>(host, 'ls');
    if (!editor || !sizeInput || !lhInput || !lsInput) {
      throw new Error('<type-specimen> is missing its editor or sliders');
    }
    this.editor = editor;
    this.sizeInput = sizeInput;
    this.lhInput = lhInput;
    this.lsInput = lsInput;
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
    this.dirBtn = role<HTMLButtonElement>(host, 'dir-toggle');
    this.writingModeBtn = role<HTMLButtonElement>(host, 'writing-mode-toggle');
    this.invertBtn = role<HTMLButtonElement>(host, 'invert-toggle');
    this.resetBtn = role<HTMLButtonElement>(host, 'reset-text');
    this.copyCssBtn = role<HTMLButtonElement>(host, 'copy-css');
    this.statusEl = role<HTMLElement>(host, 'copy-status');

    const ds = editor.dataset;
    const sizeCeilingMax = finite(Number(sizeInput.max), 320);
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
    let letterSpacing = Number(lsInput.value);
    if (!lsAuthoredInEm) {
      const cs = getComputedStyle(editor);
      letterSpacing = finite(parseFloat(cs.letterSpacing) / (parseFloat(cs.fontSize) || 16), 0);
    }
    const authoredEnabled = parseOpenTypeTagsFromDataAttribute(ds.otTags ?? '');
    const authoredDisabled = parseOpenTypeTagsFromDataAttribute(ds.otOffTags ?? '');
    const authoredEnabledFeatures = new Set(authoredEnabled);
    const initialFontFeatureSettings =
      editor.style.getPropertyValue('--tf-editor-font-feature-settings').trim() || 'normal';
    const initialFeatures = resolveInitialOpenTypeState({
      authoredEnabled,
      authoredDisabled,
      availableTags: availableFeatureTags,
      letterSpacingEm: letterSpacing,
    });
    const initialWeightToken = ds.weight ?? '400';
    const parsedInitial = parseVariableFontStyleToken(initialWeightToken, { fallbackNumericWeight: '400' });
    const initialFontWeight =
      editor.style.getPropertyValue('--tf-editor-font-weight').trim() || parsedInitial.weight;
    const inlineFontStyle = editor.style.getPropertyValue('--tf-editor-font-style').trim();
    const initialFontStyle: 'normal' | 'italic' =
      inlineFontStyle === 'italic' || (inlineFontStyle === '' && parsedInitial.italic) ? 'italic' : 'normal';
    const initialLang = ds.initialLang ?? editor.lang ?? '';
    const initialAlign: Align =
      ds.align === 'center' ? 'center' : ds.align === 'right' ? 'right' : 'left';
    const initialDir: 'ltr' | 'rtl' | 'auto' =
      editor.getAttribute('dir') === 'rtl' ? 'rtl' : editor.getAttribute('dir') === 'auto' ? 'auto' : 'ltr';
    const initialWritingMode: 'horizontal-tb' | 'vertical-rl' =
      ds.writingMode === 'vertical-rl' ? 'vertical-rl' : 'horizontal-tb';

    const axes: Record<string, number> = {};
    for (const input of this.axisInputs) {
      const tag = input.dataset.axisTag?.trim();
      const val = Number(input.value);
      if (tag && Number.isFinite(val)) axes[tag] = val;
    }

    this.state = {
      size: null,
      fontWeight: initialFontWeight,
      fontStyle: initialFontStyle,
      lineHeight: finite(Number(lhInput.value), 1.3),
      letterSpacing,
      align: initialAlign,
      columns: Math.max(1, Math.min(3, Number(ds.cols) || 1)),
      lang: initialLang,
      dir: initialDir,
      writingMode: initialWritingMode,
      inverted: host.getAttribute('data-inverted') === 'true',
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
      editor,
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
        this.emitChange();
      },
      onLangChange: (lang) => {
        this.state.lang = lang;
        this.renderLang();
        this.queueFit();
        this.emitChange();
      },
    });

    this.bind();
    if (!lsAuthoredInEm) this.renderMetrics();
    else {
      syncRangeProgress(this.lhInput);
      syncRangeProgress(this.lsInput);
    }
    syncRangeProgress(this.sizeInput);
    for (const input of this.axisInputs) syncRangeProgress(input);
    this.renderSize();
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
    if (this.copyTimer) window.clearTimeout(this.copyTimer);
    this.ac.abort();
    unregisterSpecimenBlock(this.host, this);
    cancelFit(this);
    this.disposeWeightSelect();
    this.openType.dispose();
    this.setActive(false);
  }

  private bind(): void {
    const { signal } = this.ac;
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | null,
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => el?.addEventListener(type, handler as EventListener, { signal });

    on(this.sizeInput, 'input', () => {
      this.state.size = Number(this.sizeInput.value);
      this.applyWhiteSpace();
      this.renderSize();
      this.emitChange();
    });
    on(this.sizeInput, 'change', () => {
      if (this.state.size !== null && this.state.size <= this.responsiveSizeMax) {
        const currentMin = finite(Number(this.sizeInput.min), 6);
        this.applySizeInputBounds(currentMin, this.responsiveSizeMax);
      }
    });
    on(this.lhInput, 'input', () => {
      this.state.lineHeight = Number(this.lhInput.value);
      this.renderMetrics();
      this.emitChange();
    });
    on(this.lsInput, 'input', () => {
      this.state.letterSpacing = Number(this.lsInput.value);
      this.renderMetrics();
      this.queueFit();
      this.emitChange();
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
        this.state.axes[tag] = val;
        syncRangeProgress(input);
        if (tag === 'wght') this.state.fontWeight = String(Math.round(val));
        const readout = this.host.querySelector<HTMLElement>(`[data-axis-output="${tag}"]`);
        if (readout) readout.textContent = String(Number(val.toFixed(2)));
        this.renderAxes();
        this.queueFit();
        this.emitChange();
      });
    }

    on(this.dirBtn, 'click', () => {
      this.state.dir = this.state.dir === 'rtl' ? 'ltr' : 'rtl';
      this.editor.setAttribute('dir', this.state.dir);
      this.dirBtn?.setAttribute('aria-pressed', String(this.state.dir === 'rtl'));
      this.emitChange();
    });

    on(this.writingModeBtn, 'click', () => {
      this.state.writingMode =
        this.state.writingMode === 'vertical-rl' ? 'horizontal-tb' : 'vertical-rl';
      this.editor.dataset.writingMode = this.state.writingMode;
      this.editor.style.setProperty('--tf-editor-writing-mode', this.state.writingMode);
      this.writingModeBtn?.setAttribute('aria-pressed', String(this.state.writingMode === 'vertical-rl'));
      this.queueFit();
      this.emitChange();
    });

    on(this.invertBtn, 'click', () => {
      this.state.inverted = !this.state.inverted;
      if (this.state.inverted) this.host.setAttribute('data-inverted', 'true');
      else this.host.removeAttribute('data-inverted');
      this.invertBtn?.setAttribute('aria-pressed', String(this.state.inverted));
      this.emitChange();
    });

    on(this.resetBtn, 'click', () => {
      this.editor.textContent = this.config.initialText;
      this.queueFit();
      this.emitChange();
    });

    on(this.copyCssBtn, 'click', () => {
      const cs = getComputedStyle(this.editor);
      const lines = [
        `font-family: ${cs.fontFamily};`,
        `font-weight: ${this.state.fontWeight};`,
        `font-style: ${this.state.fontStyle};`,
        `font-size: ${cs.fontSize};`,
        `line-height: ${this.state.lineHeight};`,
        `letter-spacing: ${this.state.letterSpacing}em;`,
      ];
      const ffs = fontFeatureSettingsCssFromTags(this.state.features.enabled, this.state.features.disabled);
      if (ffs !== 'normal') lines.push(`font-feature-settings: ${ffs};`);
      const fvs = formatFontVariationSettings(this.state.axes);
      if (fvs !== 'normal') lines.push(`font-variation-settings: ${fvs};`);
      const snippet = lines.join('\n');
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
        if ('wght' in this.state.axes) {
          this.state.axes.wght = Number(weight) || this.state.axes.wght;
          const wInput = this.axisInputs.find((i) => i.dataset.axisTag === 'wght');
          if (wInput) {
            wInput.value = String(this.state.axes.wght);
            syncRangeProgress(wInput);
          }
          const readout = this.host.querySelector<HTMLElement>('[data-axis-output="wght"]');
          if (readout) readout.textContent = String(this.state.axes.wght);
          this.renderAxes();
        }
        this.renderWeight();
        this.queueFit();
        this.emitChange();
      },
      { signal },
    );

    bindPlainTextEditor(this.editor, { singleLine: this.config.mode === 'word', signal });
    on(this.editor, 'input', () => {
      markSpecimenStackEdited(this.host);
      if (this.config.fit) this.queueFit();
      this.emitChange();
    });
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
    this.emitChange();
  }

  private setColumns(columns: number): void {
    this.state.columns = columns;
    this.renderColumns();
    this.applyWhiteSpace();
    this.queueFit();
    this.emitChange();
  }

  private emitChange(): void {
    emitKitEvent(this.host, 'tf-change', {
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
      inverted: this.state.inverted,
      axes: { ...this.state.axes },
      enabledFeatures: [...this.state.features.enabled],
      disabledFeatures: [...this.state.features.disabled],
    });
  }

  private renderWeight(): void {
    this.editor.style.setProperty('--tf-editor-font-weight', this.state.fontWeight);
    this.editor.style.setProperty('--tf-editor-font-style', this.state.fontStyle);
  }

  private renderAxes(): void {
    this.editor.style.setProperty('--tf-editor-font-variation-settings', formatFontVariationSettings(this.state.axes));
  }

  private renderMetrics(): void {
    const { lineHeight, letterSpacing } = this.state;
    const style = this.editor.style;
    style.setProperty('--tf-editor-line-height', String(lineHeight));
    style.setProperty('--tf-editor-letter-spacing', `${letterSpacing}em`);
    this.setRange(this.lhInput, lineHeight, lineHeight.toFixed(2), this.lhVal);
    this.setRange(this.lsInput, letterSpacing, `${letterSpacing.toFixed(3)}em`, this.lsVal);
  }

  private renderAlign(): void {
    this.editor.style.setProperty('--tf-editor-text-align', this.state.align);
    for (const [align, button] of Object.entries(this.alignButtons)) {
      button?.setAttribute('aria-pressed', String(align === this.state.align));
    }
  }

  private renderColumns(): void {
    this.editor.dataset.cols = String(this.state.columns);
    this.columnButtons.forEach((button, i) => button?.setAttribute('aria-pressed', String(i + 1 === this.state.columns)));
  }

  private renderLang(): void {
    if (this.state.lang) this.editor.lang = this.state.lang;
    else this.editor.removeAttribute('lang');
  }

  private renderSize(): void {
    const { size } = this.state;
    const nextMode = size === null ? 'fluid' : 'manual';
    if (this.host.dataset.sizeMode !== nextMode) this.host.dataset.sizeMode = nextMode;
    if (size === null) return;
    const px = `${size}px`;
    this.editor.style.setProperty('--tf-editor-font-size', px);
    this.editor.style.setProperty('--tf-editor-font-size-mobile', px);
    if (this.editor.style.getPropertyValue(FIT_SCALE_VAR) !== '1') {
      this.editor.style.setProperty(FIT_SCALE_VAR, '1');
    }
    this.syncPrefit();
    this.setRange(this.sizeInput, size, px, this.sizeVal);
  }

  private applySizeInputBounds(min: number, max: number): void {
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
    if (readout && readout.textContent !== label) readout.textContent = label;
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
    const currentMin = finite(Number(this.sizeInput.min), 6);
    this.applySizeInputBounds(currentMin, effectiveMax);
    this.setRange(this.sizeInput, px, `${px}px`, this.sizeVal);
  }
}

export function bindSpecimen(host: HTMLElement): () => void {
  const block = new SpecimenBlock(host);
  return () => block.dispose();
}
