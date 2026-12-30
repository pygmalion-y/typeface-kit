/**
 * Dual-mode `<glyph-inspector>` custom element class (side-effect-free).
 * - If pre-rendered SSR children exist (`[data-role="canvas"]` / `canvas.tf-gi-canvas`), enhances in place
 *   via lazy `IntersectionObserver`.
 * - If mounted empty (Vanilla JS, React, Vue, Svelte, Solid), self-renders via pure DOM APIs and reacts to
 *   attribute & property updates.
 */
import type { GlyphCategory, GlyphCellRef, GlyphVariableFont } from '../../lib/glyph-inspector-model';
import type { GlyphIdTable } from '../../node/glyph-ids';
import type { KitControlClassNames } from '../../types/class-names';
import { isShallowEqualValue } from '../../lib/shallow-equal';
import type { GlyphInspectorLabels } from '../../types/labels';
import type { PrebakedGlyphOutlinesPayload, ProtectionConfig } from '../../types/protection';
import {
  renderGlyphInspectorDom,
  type GlyphCategorySimpleInput,
  type GlyphInspectorRenderProps,
} from './render';

const LAZY_ROOT_MARGIN = '420px 0px';

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class GlyphInspectorElement extends BaseElement {
  static observedAttributes = [
    'font-family',
    'font-url',
    'chars',
    'weight',
    'searchable',
    'locale',
    'protection-mode',
    'outline-endpoint',
    'outline-token',
    'prebaked-url',
    'canvas-cursor',
  ] as const;

  private observer: IntersectionObserver | null = null;
  private stop: (() => void) | null = null;
  private generation = 0;
  private selfRendered = false;
  private rerenderQueued = false;
  private props: GlyphInspectorRenderProps = {};

  get fontFamily(): string | undefined {
    return this.props.fontFamily ?? this.getAttribute('font-family') ?? undefined;
  }
  set fontFamily(v: string | undefined) {
    this.props.fontFamily = v;
    this.scheduleRerender();
  }

  get fontUrl(): string | undefined {
    return this.props.fontUrl ?? this.getAttribute('font-url') ?? undefined;
  }
  set fontUrl(v: string | undefined) {
    this.props.fontUrl = v;
    this.scheduleRerender();
  }

  get fontSources(): Readonly<Record<string, string>> | undefined {
    return this.props.fontSources;
  }
  set fontSources(v: Readonly<Record<string, string>> | undefined) {
    this.props.fontSources = v;
    this.scheduleRerender();
  }

  get categories(): readonly (GlyphCategory | GlyphCategorySimpleInput)[] | undefined {
    return this.props.categories;
  }
  set categories(v: readonly (GlyphCategory | GlyphCategorySimpleInput)[] | undefined) {
    this.props.categories = v;
    this.scheduleRerender();
  }

  get weightOptions(): readonly { label: string; value: string }[] | undefined {
    return this.props.weightOptions;
  }
  set weightOptions(v: readonly { label: string; value: string }[] | undefined) {
    this.props.weightOptions = v;
    this.scheduleRerender();
  }

  get variableFont(): GlyphVariableFont | null | undefined {
    return this.props.variableFont;
  }
  set variableFont(v: GlyphVariableFont | null | undefined) {
    this.props.variableFont = v;
    this.scheduleRerender();
  }

  get glyphIds(): GlyphIdTable | null | undefined {
    return this.props.glyphIds;
  }
  set glyphIds(v: GlyphIdTable | null | undefined) {
    this.props.glyphIds = v;
    this.scheduleRerender();
  }

  get initial(): GlyphCellRef | undefined {
    return this.props.initial;
  }
  set initial(v: GlyphCellRef | undefined) {
    this.props.initial = v;
    this.scheduleRerender();
  }

  get protection(): ProtectionConfig | undefined {
    return this.props.protection;
  }
  set protection(v: ProtectionConfig | undefined) {
    this.props.protection = v;
    this.scheduleRerender();
  }

  get prebakedData(): PrebakedGlyphOutlinesPayload | undefined {
    return this.props.prebakedData;
  }
  set prebakedData(v: PrebakedGlyphOutlinesPayload | undefined) {
    this.props.prebakedData = v;
    this.scheduleRerender();
  }

  get labels(): Partial<GlyphInspectorLabels> | undefined {
    return this.props.labels;
  }
  set labels(v: Partial<GlyphInspectorLabels> | undefined) {
    this.props.labels = v;
    this.scheduleRerender();
  }

  get searchable(): boolean {
    return this.props.searchable ?? this.hasAttribute('searchable');
  }
  set searchable(v: boolean) {
    this.props.searchable = v;
    this.scheduleRerender();
  }

  get classNames(): KitControlClassNames | undefined {
    return this.props.classNames;
  }
  set classNames(v: KitControlClassNames | undefined) {
    this.props.classNames = v;
    this.scheduleRerender();
  }

  /** Atomically updates multiple props with shallow diffing to avoid unnecessary DOM resets. */
  setProps(next: Partial<GlyphInspectorRenderProps>): void {
    let changed = false;
    const target = this.props as Record<string, unknown>;
    for (const key of Object.keys(next) as Array<keyof GlyphInspectorRenderProps>) {
      const value = next[key];
      if (!isShallowEqualValue(target[key], value)) {
        target[key] = value;
        changed = true;
      }
    }
    if (changed) this.scheduleRerender();
  }

  /** Returns a shallow snapshot of the element's current JS prop configuration. */
  getProps(): Readonly<GlyphInspectorRenderProps> {
    return { ...this.props };
  }

  connectedCallback(): void {
    const hasSsrCanvas = Boolean(this.querySelector('[data-role="canvas"], canvas.tf-gi-canvas'));
    if (!this.selfRendered && !hasSsrCanvas) {
      this.selfRendered = true;
      renderGlyphInspectorDom(this, this.collectProps());
    } else if (this.selfRendered && !hasSsrCanvas) {
      renderGlyphInspectorDom(this, this.collectProps());
    }

    if (this.selfRendered) {
      void this.start();
      return;
    }

    if (this.stop || this.observer) return;
    if (typeof IntersectionObserver === 'undefined') {
      void this.start();
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        this.stopObserving();
        void this.start();
      },
      { rootMargin: LAZY_ROOT_MARGIN, threshold: 0 },
    );
    this.observer.observe(this);
  }

  attributeChangedCallback(_name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.selfRendered || !this.isConnected) return;
    this.scheduleRerender();
  }

  disconnectedCallback(): void {
    this.generation += 1;
    this.stopObserving();
    this.stop?.();
    this.stop = null;
  }

  private collectProps(): GlyphInspectorRenderProps {
    const attr = (name: string) => this.getAttribute(name) ?? undefined;
    const modeAttr = attr('protection-mode');
    const derivedProtection: ProtectionConfig | undefined =
      this.props.protection ??
      (modeAttr === 'prebaked-json' || modeAttr === 'endpoint'
        ? {
            enabled: true,
            glyphOutlines: modeAttr,
            endpointUrl: attr('outline-endpoint'),
            endpointToken: attr('outline-token'),
            prebakedUrl: attr('prebaked-url'),
          }
        : undefined);
    return {
      ...this.props,
      fontFamily: this.props.fontFamily ?? attr('font-family'),
      fontUrl: this.props.fontUrl ?? attr('font-url'),
      chars: this.props.chars ?? attr('chars'),
      selectedWeight: this.props.selectedWeight ?? attr('weight'),
      searchable: this.props.searchable ?? (this.hasAttribute('searchable') && this.getAttribute('searchable') !== 'false'),
      locale: this.props.locale ?? attr('locale'),
      canvasCursor: this.props.canvasCursor ?? attr('canvas-cursor'),
      protection: derivedProtection,
    };
  }

  private scheduleRerender(): void {
    if (!this.selfRendered || !this.isConnected || this.rerenderQueued) return;
    this.rerenderQueued = true;
    queueMicrotask(() => {
      this.rerenderQueued = false;
      if (!this.selfRendered || !this.isConnected) return;
      this.generation += 1;
      this.stop?.();
      this.stop = null;
      renderGlyphInspectorDom(this, this.collectProps());
      void this.start();
    });
  }

  private stopObserving(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  private async start(): Promise<void> {
    const generation = (this.generation += 1);
    try {
      const { bindGlyphInspector } = await import('./bind');
      if (generation !== this.generation || !this.isConnected) return;
      this.stop = bindGlyphInspector(this);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('[glyph-inspector] failed to start', error);
    }
  }
}

/** Registers `GlyphInspectorElement` under `tagName` if not already registered. */
export function defineGlyphInspectorElement(tagName = 'glyph-inspector'): boolean {
  if (typeof customElements === 'undefined' || customElements.get(tagName)) return false;
  customElements.define(tagName, GlyphInspectorElement);
  return true;
}
