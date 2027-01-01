/**
 * Dual-mode `<type-specimen>` custom element class (side-effect-free).
 * - If pre-rendered SSR children exist (`[data-editor]`), enhances in place via lazy stack-level `IntersectionObserver`.
 * - If mounted empty (Vanilla JS, React, Vue, Svelte, Solid), self-renders via pure DOM APIs and reacts to
 *   attribute & property updates, patching live controller state non-destructively whenever possible.
 */
import type { SpecimenFeatureGroup, SpecimenWeightOption } from '../../lib/specimen-presets';
import type {
  SpecimenChromeMode,
  SpecimenDensity,
  SpecimenSyncField,
  SpecimenTextCase,
  SpecimenToolbarOptions,
  SpecimenUrlSyncMode,
} from '../../lib/specimen-schema';
import type { SpecimenLoclLanguage } from '../../node/font-capabilities';
import type { KitControlClassNames } from '../../types/class-names';
import type {
  SpecimenChangeSource,
  SpecimenStatePatch,
  SpecimenStateSnapshot,
  SpecimenSwatchValue,
} from '../../types/events';
import type { FontNamedInstance, VariableAxisConfig } from '../../types/font-source';
import { isShallowEqualValue } from '../../lib/shallow-equal';
import type { SpecimenLabels } from '../../types/labels';
import type { SpecimenControllerHandle } from './controller';
import { renderSpecimenDom, type SpecimenRenderProps } from './render';

const NEAR_VIEWPORT_MARGIN = '320px 0px';
const STACK_SELECTOR = '.tf-specimen-stack';
const LIGHT_SLOT_NAMES = new Set(['toolbar-start', 'toolbar-end', 'after-editor']);

function getRecognizedSlotName(node: Node): string | null {
  if (!node || typeof node !== 'object' || !('getAttribute' in node)) return null;
  const el = node as Element;
  if (typeof el.getAttribute !== 'function') return null;
  const name = (el.getAttribute('data-slot') ?? el.getAttribute('slot') ?? '').trim();
  return LIGHT_SLOT_NAMES.has(name) ? name : null;
}

const PATCHABLE_PROP_KEYS = new Set<keyof SpecimenRenderProps>([
  'text',
  'weight',
  'align',
  'columns',
  'lang',
  'dir',
  'writingMode',
  'textCase',
  'kerning',
  'autoOpsz',
  'lineHeight',
  'chrome',
  'density',
]);

interface StackGroup {
  elements: Set<TypefaceSpecimenElement>;
  observer: IntersectionObserver | null;
  triggered: boolean;
}

const groups = new WeakMap<Element, StackGroup>();

function observeOnce(target: Element, onVisible: () => void): IntersectionObserver {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      onVisible();
    },
    { rootMargin: NEAR_VIEWPORT_MARGIN },
  );
  observer.observe(target);
  return observer;
}

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class TypefaceSpecimenElement extends BaseElement {
  static observedAttributes = [
    'font-family',
    'text',
    'mode',
    'chrome',
    'density',
    'sync-group',
    'sync-fields',
    'sync-url',
    'sync-url-prefix',
    'weight',
    'align',
    'columns',
    'lang',
    'dir',
    'writing-mode',
    'text-case',
    'kerning',
    'auto-opsz',
    'waterfall-sizes',
    'font-size',
    'line-height',
    'letter-spacing',
    'fit',
    'features',
    'locale',
  ] as const;

  #selfObserver: IntersectionObserver | null = null;
  #controller: SpecimenControllerHandle | null = null;
  #root: Element | null = null;
  #generation = 0;
  #selfRendered = false;
  #rerenderQueued = false;
  #props: SpecimenRenderProps = {};

  get fontFamily(): string | undefined {
    return this.#props.fontFamily ?? this.getAttribute('font-family') ?? undefined;
  }
  set fontFamily(v: string | undefined) {
    this.#props.fontFamily = v;
    if (this.#controller && v) {
      this.style.setProperty('--tf-specimen-font-family', v);
      return;
    }
    this.#scheduleRerender();
  }

  get text(): string | undefined {
    return this.#controller ? this.#controller.getState().text : (this.#props.text ?? this.getAttribute('text') ?? undefined);
  }
  set text(v: string | undefined) {
    this.#props.text = v;
    if (this.#controller && v !== undefined) {
      this.#controller.setText(v, 'api');
      return;
    }
    this.#scheduleRerender();
  }

  get mode(): SpecimenRenderProps['mode'] {
    return this.#props.mode ?? ((this.getAttribute('mode') as SpecimenRenderProps['mode']) || undefined);
  }
  set mode(v: SpecimenRenderProps['mode']) {
    this.#props.mode = v;
    this.#scheduleRerender();
  }

  get chrome(): SpecimenChromeMode | undefined {
    return this.#props.chrome ?? ((this.getAttribute('chrome') as SpecimenChromeMode) || undefined);
  }
  set chrome(v: SpecimenChromeMode | undefined) {
    this.#props.chrome = v;
    if (this.#controller || this.isConnected) {
      this.dataset.chrome = v ?? 'visible';
      return;
    }
    this.#scheduleRerender();
  }

  get density(): SpecimenDensity | undefined {
    return this.#props.density ?? ((this.getAttribute('density') as SpecimenDensity) || undefined);
  }
  set density(v: SpecimenDensity | undefined) {
    this.#props.density = v;
    if (this.#controller || this.isConnected) {
      if (v && v !== 'comfortable') this.dataset.density = v;
      else delete this.dataset.density;
      return;
    }
    this.#scheduleRerender();
  }

  get syncGroup(): string | undefined {
    return this.#props.syncGroup ?? this.getAttribute('sync-group') ?? undefined;
  }
  set syncGroup(v: string | undefined) {
    this.#props.syncGroup = v;
    this.#scheduleRerender();
  }

  get syncFields(): readonly SpecimenSyncField[] | undefined {
    return this.#props.syncFields;
  }
  set syncFields(v: readonly SpecimenSyncField[] | undefined) {
    this.#props.syncFields = v;
    this.#scheduleRerender();
  }

  get syncUrl(): SpecimenUrlSyncMode | undefined {
    return this.#props.syncUrl;
  }
  set syncUrl(v: SpecimenUrlSyncMode | undefined) {
    this.#props.syncUrl = v;
    this.#scheduleRerender();
  }

  get weightOptions(): readonly SpecimenWeightOption[] | undefined {
    return this.#props.weightOptions;
  }
  set weightOptions(v: readonly SpecimenWeightOption[] | undefined) {
    this.#props.weightOptions = v;
    this.#scheduleRerender();
  }

  get featureGroups(): readonly SpecimenFeatureGroup[] | undefined {
    return this.#props.featureGroups;
  }
  set featureGroups(v: readonly SpecimenFeatureGroup[] | undefined) {
    this.#props.featureGroups = v;
    this.#scheduleRerender();
  }

  get loclLanguages(): readonly SpecimenLoclLanguage[] | undefined {
    return this.#props.loclLanguages;
  }
  set loclLanguages(v: readonly SpecimenLoclLanguage[] | undefined) {
    this.#props.loclLanguages = v;
    this.#scheduleRerender();
  }

  get axes(): readonly VariableAxisConfig[] | undefined {
    return this.#props.axes;
  }
  set axes(v: readonly VariableAxisConfig[] | undefined) {
    this.#props.axes = v;
    this.#scheduleRerender();
  }

  get namedInstances(): readonly FontNamedInstance[] | undefined {
    return this.#props.namedInstances;
  }
  set namedInstances(v: readonly FontNamedInstance[] | undefined) {
    this.#props.namedInstances = v;
    this.#scheduleRerender();
  }

  get waterfallSizes(): readonly number[] | undefined {
    return this.#props.waterfallSizes;
  }
  set waterfallSizes(v: readonly number[] | undefined) {
    this.#props.waterfallSizes = v;
    this.#scheduleRerender();
  }

  get textCase(): SpecimenTextCase | undefined {
    return this.#controller ? this.#controller.getState().textCase : this.#props.textCase;
  }
  set textCase(v: SpecimenTextCase | undefined) {
    this.#props.textCase = v;
    if (this.#controller && v) {
      this.#controller.setTextCase(v, 'api');
      return;
    }
    this.#scheduleRerender();
  }

  get kerning(): boolean | undefined {
    return this.#controller ? this.#controller.getState().kerning : this.#props.kerning;
  }
  set kerning(v: boolean | undefined) {
    this.#props.kerning = v;
    if (this.#controller && v !== undefined) {
      this.#controller.setKerning(v, 'api');
      return;
    }
    this.#scheduleRerender();
  }

  get autoOpsz(): boolean | undefined {
    return this.#controller ? this.#controller.getState().autoOpsz : this.#props.autoOpsz;
  }
  set autoOpsz(v: boolean | undefined) {
    this.#props.autoOpsz = v;
    if (this.#controller && v !== undefined) {
      this.#controller.setAutoOpsz(v, 'api');
      return;
    }
    this.#scheduleRerender();
  }

  get toolbar(): SpecimenToolbarOptions | undefined {
    return this.#props.toolbar;
  }
  set toolbar(v: SpecimenToolbarOptions | undefined) {
    this.#props.toolbar = v;
    this.#scheduleRerender();
  }

  get labels(): Partial<SpecimenLabels> | undefined {
    return this.#props.labels;
  }
  set labels(v: Partial<SpecimenLabels> | undefined) {
    this.#props.labels = v;
    this.#scheduleRerender();
  }

  get classNames(): KitControlClassNames | undefined {
    return this.#props.classNames;
  }
  set classNames(v: KitControlClassNames | undefined) {
    this.#props.classNames = v;
    this.#scheduleRerender();
  }

  /** Returns the current live specimen state snapshot (or `null` before boot). */
  getState(): SpecimenStateSnapshot | null {
    return this.#controller ? this.#controller.getState() : null;
  }

  /** Imperatively patches specimen state without tearing down the DOM. */
  setState(patch: SpecimenStatePatch): void {
    this.#controller?.setState(patch, 'api');
  }

  /** Imperatively updates the editable specimen text. */
  setText(text: string): void {
    this.#props.text = text;
    this.#controller?.setText(text, 'api');
  }

  /** Imperatively sets a variable font axis coordinate. */
  setAxis(tag: string, value: number): void {
    this.#controller?.setAxis(tag, value, 'api');
  }

  /** Imperatively toggles (or explicitly sets) an OpenType feature tag. */
  toggleFeature(tag: string, enabled?: boolean): void {
    this.#controller?.toggleFeature(tag, enabled, 'api');
  }

  /** Imperatively applies or clears a foreground/background color swatch. */
  setSwatch(swatch: SpecimenSwatchValue | number | null): void {
    this.#controller?.setSwatch(swatch, 'api');
  }

  /** Selects a `fvar`/`STAT` named instance by name. */
  setInstance(name: string, source: SpecimenChangeSource = 'api'): boolean {
    return this.#controller ? this.#controller.setInstance(name, source) : false;
  }

  /** Sets the CSS `text-transform` casing mode. */
  setTextCase(textCase: SpecimenTextCase, source: SpecimenChangeSource = 'api'): void {
    this.#props.textCase = textCase;
    this.#controller?.setTextCase(textCase, source);
  }

  /** Enables or disables optical kerning (`font-kerning`). */
  setKerning(enabled: boolean, source: SpecimenChangeSource = 'api'): void {
    this.#props.kerning = enabled;
    this.#controller?.setKerning(enabled, source);
  }

  /** Toggles automatic optical size (`font-optical-sizing: auto`) tracking. */
  setAutoOpsz(enabled: boolean, source: SpecimenChangeSource = 'api'): void {
    this.#props.autoOpsz = enabled;
    this.#controller?.setAutoOpsz(enabled, source);
  }

  /** Toggles (or explicitly sets) ping-pong animation on a variable font axis. */
  toggleAxisAnimation(tag: string, playing?: boolean): void {
    this.#controller?.toggleAxisAnimation(tag, playing);
  }

  /** Stops all running variable-axis animations. */
  stopAllAnimations(): void {
    this.#controller?.stopAllAnimations();
  }

  /** Resets the editable specimen text to its initial sample copy. */
  reset(): void {
    this.#controller?.reset('api');
  }

  /** Returns the current CSS declarations reflecting live specimen styling. */
  getCss(): string {
    return this.#controller ? this.#controller.getCss() : '';
  }

  /** Atomically updates multiple props with shallow diffing, patching live state in place when possible. */
  setProps(next: Partial<SpecimenRenderProps>): void {
    const changedKeys: Array<keyof SpecimenRenderProps> = [];
    const target = this.#props as Record<string, unknown>;
    for (const key of Object.keys(next) as Array<keyof SpecimenRenderProps>) {
      const value = next[key];
      if (!isShallowEqualValue(target[key], value)) {
        target[key] = value;
        changedKeys.push(key);
      }
    }
    if (changedKeys.length === 0) return;

    if (this.#controller && changedKeys.every((k) => PATCHABLE_PROP_KEYS.has(k))) {
      const patch: SpecimenStatePatch = {};
      for (const key of changedKeys) {
        if (key === 'chrome') {
          this.dataset.chrome = next.chrome ?? 'visible';
        } else if (key === 'density') {
          if (next.density && next.density !== 'comfortable') this.dataset.density = next.density;
          else delete this.dataset.density;
        } else if (key === 'text' && next.text !== undefined) {
          patch.text = next.text;
        } else if (key === 'weight' && next.weight !== undefined) {
          patch.weight = next.weight;
        } else if (key === 'align' && next.align !== undefined) {
          patch.align = next.align;
        } else if (key === 'columns' && next.columns !== undefined) {
          patch.columns = next.columns;
        } else if (key === 'lang' && next.lang !== undefined) {
          patch.lang = next.lang;
        } else if (key === 'dir' && next.dir !== undefined) {
          patch.dir = next.dir;
        } else if (key === 'writingMode' && next.writingMode !== undefined) {
          patch.writingMode = next.writingMode;
        } else if (key === 'textCase' && next.textCase !== undefined) {
          patch.textCase = next.textCase;
        } else if (key === 'kerning' && next.kerning !== undefined) {
          patch.kerning = next.kerning;
        } else if (key === 'autoOpsz' && next.autoOpsz !== undefined) {
          patch.autoOpsz = next.autoOpsz;
        } else if (key === 'lineHeight' && next.lineHeight !== undefined) {
          patch.lineHeight = next.lineHeight;
        }
      }
      if (Object.keys(patch).length > 0) this.#controller.setState(patch, 'api');
      return;
    }

    this.#scheduleRerender();
  }

  /** Returns a shallow snapshot of the element's current JS prop configuration. */
  getProps(): Readonly<SpecimenRenderProps> {
    return { ...this.#props };
  }

  override appendChild<T extends Node>(node: T): T {
    if (this.#selfRendered && typeof this.querySelector === 'function') {
      const slotName = getRecognizedSlotName(node);
      if (slotName) {
        const target = this.querySelector(`[data-slot-target="${slotName}"]`);
        if (target) return target.appendChild(node);
      }
    }
    return typeof super.appendChild === 'function' ? super.appendChild(node) : node;
  }

  override insertBefore<T extends Node>(node: T, child: Node | null): T {
    if (this.#selfRendered && typeof this.querySelector === 'function') {
      const slotName = getRecognizedSlotName(node);
      if (slotName) {
        const target = this.querySelector(`[data-slot-target="${slotName}"]`);
        if (target) {
          const ref = child && child.parentNode === target ? child : null;
          return target.insertBefore(node, ref);
        }
      }
    }
    if (
      child &&
      child.parentNode &&
      child.parentNode !== this &&
      typeof this.contains === 'function' &&
      this.contains(child)
    ) {
      return child.parentNode.insertBefore(node, child);
    }
    const safeRef = child && child.parentNode === this ? child : null;
    return typeof super.insertBefore === 'function' ? super.insertBefore(node, safeRef) : node;
  }

  override removeChild<T extends Node>(child: T): T {
    if (
      child &&
      child.parentNode &&
      child.parentNode !== this &&
      typeof this.contains === 'function' &&
      this.contains(child)
    ) {
      return child.parentNode.removeChild(child);
    }
    return typeof super.removeChild === 'function' ? super.removeChild(child) : child;
  }

  connectedCallback(): void {
    const generation = ++this.#generation;
    const hasSsrEditor = Boolean(this.querySelector('[data-editor]'));
    if (!this.#selfRendered && !hasSsrEditor) {
      this.#selfRendered = true;
      renderSpecimenDom(this, this.#collectProps());
    } else if (this.#selfRendered && !hasSsrEditor) {
      renderSpecimenDom(this, this.#collectProps());
    }

    if (this.#selfRendered) {
      void this.#boot(generation);
      return;
    }

    const root = this.closest(STACK_SELECTOR) ?? this;
    this.#root = root;
    let group = groups.get(root);
    if (!group) {
      group = { elements: new Set(), observer: null, triggered: false };
      groups.set(root, group);
    }
    group.elements.add(this);
    if (group.triggered || typeof IntersectionObserver === 'undefined') {
      this.#start(generation);
    } else if (!group.observer) {
      const created = group;
      created.observer = observeOnce(root, () => {
        created.triggered = true;
        for (const element of [...created.elements]) element.#start(element.#generation);
      });
    }
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.isConnected) return;
    if (name === 'chrome') {
      this.dataset.chrome = newValue ?? 'visible';
      return;
    }
    if (name === 'density') {
      if (newValue && newValue !== 'comfortable') this.dataset.density = newValue;
      else delete this.dataset.density;
      return;
    }
    if (!this.#selfRendered) return;
    if (this.#controller && name === 'text' && newValue !== null) {
      this.#controller.setText(newValue, 'api');
      return;
    }
    if (this.#controller && name === 'text-case') {
      const next: SpecimenTextCase =
        newValue === 'uppercase' || newValue === 'lowercase' || newValue === 'capitalize' ? newValue : 'none';
      this.#controller.setTextCase(next, 'api');
      return;
    }
    if (this.#controller && name === 'kerning') {
      this.#controller.setKerning(newValue !== 'false', 'api');
      return;
    }
    if (this.#controller && name === 'auto-opsz') {
      this.#controller.setAutoOpsz(newValue !== 'false', 'api');
      return;
    }
    this.#scheduleRerender();
  }

  disconnectedCallback(): void {
    this.#generation += 1;
    this.#stopSelfObserving();
    this.#controller?.dispose();
    this.#controller = null;
    const root = this.#root;
    const group = root && groups.get(root);
    if (group) {
      group.elements.delete(this);
      if (group.elements.size === 0) {
        group.observer?.disconnect();
        groups.delete(root);
      }
    }
    this.#root = null;
  }

  #collectProps(): SpecimenRenderProps {
    const attr = (name: string) => this.getAttribute(name) ?? undefined;
    const lh = attr('line-height');
    const cols = attr('columns');
    const fitAttr = this.getAttribute('fit');
    const featuresAttr = attr('features');
    const alignAttr = attr('align');
    const dirAttr = attr('dir');
    const wmAttr = attr('writing-mode');
    const caseAttr = attr('text-case');
    const kerningAttr = this.getAttribute('kerning');
    const autoOpszAttr = this.getAttribute('auto-opsz');
    const wfSizesAttr = attr('waterfall-sizes');
    const modeAttr = attr('mode');
    const chromeAttr = attr('chrome');
    const densityAttr = attr('density');
    const syncFieldsAttr = attr('sync-fields');
    const syncUrlAttr = attr('sync-url');
    return {
      ...this.#props,
      fontFamily: this.#props.fontFamily ?? attr('font-family'),
      text: this.#props.text ?? attr('text'),
      mode:
        this.#props.mode ??
        (modeAttr === 'word' || modeAttr === 'phrase' || modeAttr === 'paragraph' || modeAttr === 'waterfall'
          ? modeAttr
          : undefined),
      chrome:
        this.#props.chrome ??
        (chromeAttr === 'visible' || chromeAttr === 'shy' || chromeAttr === 'floating' || chromeAttr === 'none'
          ? chromeAttr
          : undefined),
      density:
        this.#props.density ??
        (densityAttr === 'comfortable' || densityAttr === 'compact' ? densityAttr : undefined),
      syncGroup: this.#props.syncGroup ?? attr('sync-group'),
      syncFields:
        this.#props.syncFields ??
        (syncFieldsAttr
          ? (syncFieldsAttr.split(',').map((s) => s.trim()).filter(Boolean) as SpecimenSyncField[])
          : undefined),
      syncUrl:
        this.#props.syncUrl ??
        (syncUrlAttr === 'hash' || syncUrlAttr === 'query' ? syncUrlAttr : undefined),
      syncUrlPrefix: this.#props.syncUrlPrefix ?? attr('sync-url-prefix'),
      weight: this.#props.weight ?? attr('weight'),
      align:
        this.#props.align ??
        (alignAttr === 'left' || alignAttr === 'center' || alignAttr === 'right' ? alignAttr : undefined),
      columns: this.#props.columns ?? (cols !== undefined && Number.isFinite(Number(cols)) ? Number(cols) : undefined),
      lang: this.#props.lang ?? attr('lang'),
      dir:
        this.#props.dir ??
        (dirAttr === 'ltr' || dirAttr === 'rtl' || dirAttr === 'auto' ? dirAttr : undefined),
      writingMode:
        this.#props.writingMode ??
        (wmAttr === 'horizontal-tb' || wmAttr === 'vertical-rl' ? wmAttr : undefined),
      textCase:
        this.#props.textCase ??
        (caseAttr === 'none' || caseAttr === 'uppercase' || caseAttr === 'lowercase' || caseAttr === 'capitalize'
          ? caseAttr
          : undefined),
      kerning: this.#props.kerning ?? (kerningAttr !== null ? kerningAttr !== 'false' : undefined),
      autoOpsz: this.#props.autoOpsz ?? (autoOpszAttr !== null ? autoOpszAttr !== 'false' : undefined),
      waterfallSizes:
        this.#props.waterfallSizes ??
        (wfSizesAttr
          ? wfSizesAttr
              .split(',')
              .map((s) => Number(s.trim()))
              .filter((n) => Number.isFinite(n) && n > 0)
          : undefined),
      fontSize: this.#props.fontSize ?? attr('font-size'),
      lineHeight: this.#props.lineHeight ?? (lh !== undefined && Number.isFinite(Number(lh)) ? Number(lh) : undefined),
      letterSpacing: this.#props.letterSpacing ?? attr('letter-spacing'),
      fit:
        this.#props.fit ??
        (fitAttr !== null ? fitAttr !== 'false' : undefined),
      features:
        this.#props.features ??
        (featuresAttr ? featuresAttr.split(',').map((s) => s.trim()).filter(Boolean) : undefined),
      locale: this.#props.locale ?? attr('locale'),
    };
  }

  #scheduleRerender(): void {
    if (!this.#selfRendered || !this.isConnected || this.#rerenderQueued) return;
    this.#rerenderQueued = true;
    queueMicrotask(() => {
      this.#rerenderQueued = false;
      if (!this.#selfRendered || !this.isConnected) return;
      const generation = ++this.#generation;
      this.#controller?.dispose();
      this.#controller = null;
      renderSpecimenDom(this, this.#collectProps());
      void this.#boot(generation);
    });
  }

  #start(generation: number): void {
    if (generation !== this.#generation || !this.isConnected || this.#controller || this.#selfObserver) return;
    if (typeof IntersectionObserver === 'undefined' || this.getClientRects().length > 0) {
      void this.#boot(generation);
      return;
    }
    this.#selfObserver = observeOnce(this, () => {
      this.#selfObserver = null;
      void this.#boot(generation);
    });
  }

  #stopSelfObserving(): void {
    this.#selfObserver?.disconnect();
    this.#selfObserver = null;
  }

  async #boot(generation: number): Promise<void> {
    try {
      const { bindSpecimen } = await import('./controller');
      if (generation !== this.#generation || !this.isConnected) return;
      this.#controller = bindSpecimen(this);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('[type-specimen] failed to start', error);
    }
  }
}

/** Registers `TypefaceSpecimenElement` under `tagName` if not already registered. */
export function defineSpecimenElement(tagName = 'type-specimen'): boolean {
  if (typeof customElements === 'undefined' || customElements.get(tagName)) return false;
  customElements.define(tagName, TypefaceSpecimenElement);
  return true;
}
