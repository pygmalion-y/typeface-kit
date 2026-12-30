/**
 * Dual-mode `<type-specimen>` custom element class (side-effect-free).
 * - If pre-rendered SSR children exist (`[data-editor]`), enhances in place via lazy stack-level `IntersectionObserver`.
 * - If mounted empty (Vanilla JS, React, Vue, Svelte, Solid), self-renders via pure DOM APIs and reacts to
 *   attribute & property updates.
 */
import type { SpecimenFeatureGroup, SpecimenWeightOption } from '../../lib/specimen-presets';
import type { SpecimenToolbarOptions } from '../../lib/specimen-schema';
import type { SpecimenLoclLanguage } from '../../node/font-capabilities';
import type { KitControlClassNames } from '../../types/class-names';
import type { VariableAxisConfig } from '../../types/font-source';
import { isShallowEqualValue } from '../../lib/shallow-equal';
import type { SpecimenLabels } from '../../types/labels';
import { renderSpecimenDom, type SpecimenRenderProps } from './render';

const NEAR_VIEWPORT_MARGIN = '320px 0px';
const STACK_SELECTOR = '.tf-specimen-stack';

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
    'weight',
    'align',
    'columns',
    'lang',
    'dir',
    'writing-mode',
    'font-size',
    'line-height',
    'letter-spacing',
    'fit',
    'features',
    'locale',
  ] as const;

  #selfObserver: IntersectionObserver | null = null;
  #dispose: (() => void) | null = null;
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
    this.#scheduleRerender();
  }

  get text(): string | undefined {
    return this.#props.text ?? this.getAttribute('text') ?? undefined;
  }
  set text(v: string | undefined) {
    this.#props.text = v;
    this.#scheduleRerender();
  }

  get mode(): SpecimenRenderProps['mode'] {
    return this.#props.mode ?? ((this.getAttribute('mode') as SpecimenRenderProps['mode']) || undefined);
  }
  set mode(v: SpecimenRenderProps['mode']) {
    this.#props.mode = v;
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

  /** Atomically updates multiple props with shallow diffing to avoid unnecessary DOM resets. */
  setProps(next: Partial<SpecimenRenderProps>): void {
    let changed = false;
    const target = this.#props as Record<string, unknown>;
    for (const key of Object.keys(next) as Array<keyof SpecimenRenderProps>) {
      const value = next[key];
      if (!isShallowEqualValue(target[key], value)) {
        target[key] = value;
        changed = true;
      }
    }
    if (changed) this.#scheduleRerender();
  }

  /** Returns a shallow snapshot of the element's current JS prop configuration. */
  getProps(): Readonly<SpecimenRenderProps> {
    return { ...this.#props };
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

  attributeChangedCallback(_name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.#selfRendered || !this.isConnected) return;
    this.#scheduleRerender();
  }

  disconnectedCallback(): void {
    this.#generation += 1;
    this.#stopSelfObserving();
    this.#dispose?.();
    this.#dispose = null;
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
    const modeAttr = attr('mode');
    return {
      ...this.#props,
      fontFamily: this.#props.fontFamily ?? attr('font-family'),
      text: this.#props.text ?? attr('text'),
      mode:
        this.#props.mode ??
        (modeAttr === 'word' || modeAttr === 'phrase' || modeAttr === 'paragraph' ? modeAttr : undefined),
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
      this.#dispose?.();
      this.#dispose = null;
      renderSpecimenDom(this, this.#collectProps());
      void this.#boot(generation);
    });
  }

  #start(generation: number): void {
    if (generation !== this.#generation || !this.isConnected || this.#dispose || this.#selfObserver) return;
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
      this.#dispose = bindSpecimen(this);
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
