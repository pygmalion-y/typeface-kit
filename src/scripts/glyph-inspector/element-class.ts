/**
 * Dual-mode `<glyph-inspector>` custom element class (side-effect-free).
 * - If pre-rendered SSR children exist (`[data-role="canvas"]` / `canvas.tf-gi-canvas`), enhances in place
 *   via lazy `IntersectionObserver`.
 * - If mounted empty (Vanilla JS, React, Vue, Svelte, Solid), self-renders via pure DOM APIs and reacts to
 *   attribute & property updates.
 */
import type { GlyphCopyFormat } from '../../lib/glyph-copy';
import type {
  GlyphCategory,
  GlyphCellRef,
  GlyphInspectorDensity,
  GlyphInspectorLayout,
  GlyphVariableFont,
} from '../../lib/glyph-inspector-model';
import type { GlyphIdTable } from '../../node/glyph-ids';
import type { KitControlClassNames } from '../../types/class-names';
import type { GlyphInspectorSelectOptions, GlyphInspectorStateSnapshot } from '../../types/events';
import type { FontNamedInstance } from '../../types/font-source';
import { isShallowEqualValue } from '../../lib/shallow-equal';
import type { GlyphInspectorLabels } from '../../types/labels';
import type { PrebakedGlyphOutlinesPayload, ProtectionConfig } from '../../types/protection';
import type { GlyphInspectorControllerHandle } from './bind';
import {
  renderGlyphInspectorDom,
  type GlyphCategorySimpleInput,
  type GlyphInspectorRenderProps,
} from './render';

const LAZY_ROOT_MARGIN = '420px 0px';

const INSPECTOR_SLOT_NAMES = new Set([
  'toolbar-start',
  'toolbar-end',
  'canvas-actions',
  'before-grid',
  'after-grid',
]);

function getRecognizedInspectorSlotName(node: Node): string | null {
  if (!node || typeof node !== 'object' || !('getAttribute' in node)) return null;
  const el = node as Element;
  if (typeof el.getAttribute !== 'function') return null;
  const name = (el.getAttribute('data-slot') ?? el.getAttribute('slot') ?? '').trim();
  return INSPECTOR_SLOT_NAMES.has(name) ? name : null;
}

const PATCHABLE_PROP_KEYS = new Set<keyof GlyphInspectorRenderProps>([
  'layout',
  'density',
  'fontFamily',
  'selectedWeight',
]);

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class GlyphInspectorElement extends BaseElement {
  static observedAttributes = [
    'font-family',
    'font-url',
    'chars',
    'weight',
    'layout',
    'density',
    'searchable',
    'category-tabs',
    'locale',
    'protection-mode',
    'outline-endpoint',
    'outline-token',
    'prebaked-url',
    'canvas-cursor',
  ] as const;

  private observer: IntersectionObserver | null = null;
  private controller: GlyphInspectorControllerHandle | null = null;
  private generation = 0;
  private selfRendered = false;
  private rerenderQueued = false;
  private props: GlyphInspectorRenderProps = {};

  get fontFamily(): string | undefined {
    return this.props.fontFamily ?? this.getAttribute('font-family') ?? undefined;
  }
  set fontFamily(v: string | undefined) {
    this.props.fontFamily = v;
    if (this.controller && v) {
      const panel = this.querySelector<HTMLElement>('.tf-gi-panel');
      if (panel) panel.style.fontFamily = v;
      const standin = this.querySelector<HTMLElement>('.tf-gi-standin');
      if (standin) standin.style.fontFamily = v;
      return;
    }
    this.scheduleRerender();
  }

  get layout(): GlyphInspectorLayout | undefined {
    return this.props.layout ?? ((this.getAttribute('layout') as GlyphInspectorLayout) || undefined);
  }
  set layout(v: GlyphInspectorLayout | undefined) {
    this.props.layout = v;
    if (this.controller || this.isConnected) {
      this.applyLayoutDataset(v);
      return;
    }
    this.scheduleRerender();
  }

  get density(): GlyphInspectorDensity | undefined {
    return this.props.density ?? ((this.getAttribute('density') as GlyphInspectorDensity) || undefined);
  }
  set density(v: GlyphInspectorDensity | undefined) {
    this.props.density = v;
    if (this.controller || this.isConnected) {
      this.applyDensityDataset(v);
      return;
    }
    this.scheduleRerender();
  }

  get selectedWeight(): string | undefined {
    return this.controller?.getState().weightToken ?? this.props.selectedWeight ?? this.getAttribute('weight') ?? undefined;
  }
  set selectedWeight(v: string | undefined) {
    this.props.selectedWeight = v;
    if (this.controller && v) {
      this.controller.setWeight(v);
      return;
    }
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

  get namedInstances(): readonly FontNamedInstance[] | undefined {
    return this.props.namedInstances;
  }
  set namedInstances(v: readonly FontNamedInstance[] | undefined) {
    this.props.namedInstances = v;
    this.scheduleRerender();
  }

  get categoryTabs(): boolean {
    return this.props.categoryTabs ?? (this.hasAttribute('category-tabs') && this.getAttribute('category-tabs') !== 'false');
  }
  set categoryTabs(v: boolean) {
    this.props.categoryTabs = v;
    this.scheduleRerender();
  }

  get showBbox(): boolean {
    return this.controller?.getState().showBbox ?? Boolean(this.props.showBbox);
  }
  set showBbox(v: boolean) {
    this.props.showBbox = v;
    if (this.controller) {
      this.controller.setOverlays({ bbox: v });
      return;
    }
    this.scheduleRerender();
  }

  get showDirection(): boolean {
    return this.controller?.getState().showDirection ?? Boolean(this.props.showDirection);
  }
  set showDirection(v: boolean) {
    this.props.showDirection = v;
    if (this.controller) {
      this.controller.setOverlays({ direction: v });
      return;
    }
    this.scheduleRerender();
  }

  get classNames(): KitControlClassNames | undefined {
    return this.props.classNames;
  }
  set classNames(v: KitControlClassNames | undefined) {
    this.props.classNames = v;
    this.scheduleRerender();
  }

  /** Returns the current live glyph inspector state snapshot (or `null` before boot). */
  getState(): GlyphInspectorStateSnapshot | null {
    return this.controller ? this.controller.getState() : null;
  }

  /** Selects a glyph cell by character or PostScript glyph key. */
  selectGlyph(charOrKey: string, options?: GlyphInspectorSelectOptions): boolean {
    return this.controller ? this.controller.selectGlyph(charOrKey, options) : false;
  }

  /** Updates the selected weight/style token non-destructively. */
  setWeight(token: string): void {
    this.props.selectedWeight = token;
    this.controller?.setWeight(token);
  }

  /** Sets a single variation axis coordinate. */
  setAxis(tag: string, value: number): void {
    this.controller?.setAxis(tag, value);
  }

  /** Sets multiple variation axis coordinates at once. */
  setAxes(coords: Readonly<Record<string, number>>): void {
    this.controller?.setAxes(coords);
  }

  /** Toggles (or explicitly sets) the Bézier outline & node inspection mode. */
  toggleOutlines(enabled?: boolean): void {
    this.controller?.toggleOutlines(enabled);
  }

  /** Applies a search query against the glyph grid. */
  setSearch(query: string): void {
    this.controller?.setSearch(query);
  }

  /** Zooms the glyph preview canvas around its center (clamped to `1..8`). */
  setZoom(zoom: number): void {
    this.controller?.setZoom(zoom);
  }

  /** Resets canvas zoom and pan back to `100%` centered. */
  resetView(): void {
    this.controller?.resetView();
  }

  /** Toggles outline inspection overlays (`bbox` and/or `direction`). */
  setOverlays(patch: { bbox?: boolean; direction?: boolean }): void {
    if (patch.bbox !== undefined) this.props.showBbox = patch.bbox;
    if (patch.direction !== undefined) this.props.showDirection = patch.direction;
    this.controller?.setOverlays(patch);
  }

  /** Selects a variable font named instance by name. */
  setInstance(name: string): boolean {
    return this.controller ? this.controller.setInstance(name) : false;
  }

  /** Filters the glyph grid to a single category name (or `null` for all). */
  setCategory(name: string | null): void {
    this.controller?.setCategory(name);
  }

  /** Copies the active glyph in the requested format (SVG formats return `null` when protected). */
  copyGlyph(format: GlyphCopyFormat = 'char'): Promise<string | null> {
    return this.controller ? this.controller.copyGlyph(format) : Promise.resolve(null);
  }

  /** Returns the active glyph's standalone `<svg>` markup (strictly `null` when protected). */
  getGlyphSvg(): string | null {
    return this.controller ? this.controller.getGlyphSvg() : null;
  }

  /** Atomically updates multiple props with shallow diffing, patching live state in place when possible. */
  setProps(next: Partial<GlyphInspectorRenderProps>): void {
    const changedKeys: Array<keyof GlyphInspectorRenderProps> = [];
    const target = this.props as Record<string, unknown>;
    for (const key of Object.keys(next) as Array<keyof GlyphInspectorRenderProps>) {
      const value = next[key];
      if (!isShallowEqualValue(target[key], value)) {
        target[key] = value;
        changedKeys.push(key);
      }
    }
    if (changedKeys.length === 0) return;

    if (this.controller && changedKeys.every((k) => PATCHABLE_PROP_KEYS.has(k))) {
      for (const key of changedKeys) {
        if (key === 'layout') {
          this.applyLayoutDataset(next.layout);
        } else if (key === 'density') {
          this.applyDensityDataset(next.density);
        } else if (key === 'fontFamily' && next.fontFamily) {
          const panel = this.querySelector<HTMLElement>('.tf-gi-panel');
          if (panel) panel.style.fontFamily = next.fontFamily;
          const standin = this.querySelector<HTMLElement>('.tf-gi-standin');
          if (standin) standin.style.fontFamily = next.fontFamily;
        } else if (key === 'selectedWeight' && next.selectedWeight) {
          this.controller.setWeight(next.selectedWeight);
        }
      }
      return;
    }

    this.scheduleRerender();
  }

  /** Returns a shallow snapshot of the element's current JS prop configuration. */
  getProps(): Readonly<GlyphInspectorRenderProps> {
    return { ...this.props };
  }

  override appendChild<T extends Node>(node: T): T {
    if (this.selfRendered && typeof this.querySelector === 'function') {
      const slotName = getRecognizedInspectorSlotName(node);
      if (slotName) {
        const target = this.querySelector(`[data-slot-target="${slotName}"]`);
        if (target) return target.appendChild(node);
      }
    }
    return typeof super.appendChild === 'function' ? super.appendChild(node) : node;
  }

  override insertBefore<T extends Node>(node: T, child: Node | null): T {
    if (this.selfRendered && typeof this.querySelector === 'function') {
      const slotName = getRecognizedInspectorSlotName(node);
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

    if (this.controller || this.observer) return;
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

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.isConnected) return;
    if (name === 'layout') {
      const next =
        newValue === 'split-reverse' || newValue === 'stacked' ? newValue : 'split';
      this.applyLayoutDataset(next);
      return;
    }
    if (name === 'density') {
      this.applyDensityDataset(newValue === 'compact' ? 'compact' : 'comfortable');
      return;
    }
    if (!this.selfRendered) return;
    if (this.controller && name === 'weight' && newValue) {
      this.controller.setWeight(newValue);
      return;
    }
    this.scheduleRerender();
  }

  disconnectedCallback(): void {
    this.generation += 1;
    this.stopObserving();
    this.controller?.dispose();
    this.controller = null;
  }

  private applyLayoutDataset(layout: GlyphInspectorLayout | undefined): void {
    const resolved = layout && layout !== 'split' ? layout : undefined;
    if (resolved) this.dataset.layout = resolved;
    else delete this.dataset.layout;
    const row = typeof this.querySelector === 'function' ? this.querySelector<HTMLElement>('.tf-gi-row') : null;
    if (row) {
      if (resolved) row.dataset.layout = resolved;
      else delete row.dataset.layout;
    }
  }

  private applyDensityDataset(density: GlyphInspectorDensity | undefined): void {
    if (density && density !== 'comfortable') this.dataset.density = density;
    else delete this.dataset.density;
  }

  private collectProps(): GlyphInspectorRenderProps {
    const attr = (name: string) => this.getAttribute(name) ?? undefined;
    const modeAttr = attr('protection-mode');
    const layoutAttr = attr('layout');
    const densityAttr = attr('density');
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
      layout:
        this.props.layout ??
        (layoutAttr === 'split' || layoutAttr === 'split-reverse' || layoutAttr === 'stacked'
          ? layoutAttr
          : undefined),
      density:
        this.props.density ??
        (densityAttr === 'comfortable' || densityAttr === 'compact' ? densityAttr : undefined),
      searchable: this.props.searchable ?? (this.hasAttribute('searchable') && this.getAttribute('searchable') !== 'false'),
      categoryTabs:
        this.props.categoryTabs ?? (this.hasAttribute('category-tabs') && this.getAttribute('category-tabs') !== 'false'),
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
      this.controller?.dispose();
      this.controller = null;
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
      this.controller = bindGlyphInspector(this);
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
