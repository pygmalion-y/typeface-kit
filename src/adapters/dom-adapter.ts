/**
 * Framework-agnostic imperative adapter core shared by Vanilla JS, CDN, React, Vue, Svelte, and Solid.
 * Zero external framework imports.
 */
import {
  defineGlyphInspectorElement,
  GlyphInspectorElement,
} from '../scripts/glyph-inspector/element-class';
import type { GlyphInspectorRenderProps } from '../scripts/glyph-inspector/render';
import {
  defineSpecimenElement,
  TypefaceSpecimenElement,
} from '../scripts/specimen/element-class';
import type { SpecimenRenderProps } from '../scripts/specimen/render';
import type {
  GlyphAxisChangeDetail,
  GlyphCopyDetail,
  GlyphFontErrorDetail,
  GlyphFontLoadDetail,
  GlyphInspectorReadyDetail,
  GlyphOutlineToggleDetail,
  GlyphSelectDetail,
  SpecimenChangeDetail,
  SpecimenCopyCssDetail,
  SpecimenReadyDetail,
} from '../types/events';

export interface SpecimenEventHandlers {
  onReady?: (detail: SpecimenReadyDetail) => void;
  onChange?: (detail: SpecimenChangeDetail) => void;
  onCopyCss?: (detail: SpecimenCopyCssDetail) => void;
}

export interface GlyphInspectorEventHandlers {
  onReady?: (detail: GlyphInspectorReadyDetail) => void;
  onGlyphSelect?: (detail: GlyphSelectDetail) => void;
  onAxisChange?: (detail: GlyphAxisChangeDetail) => void;
  onOutlineToggle?: (detail: GlyphOutlineToggleDetail) => void;
  onGlyphCopy?: (detail: GlyphCopyDetail) => void;
  onFontLoad?: (detail: GlyphFontLoadDetail) => void;
  onFontError?: (detail: GlyphFontErrorDetail) => void;
}

export interface AdapterHostAttrs {
  className?: string;
  style?: string | Readonly<Record<string, string>>;
  tagName?: string;
}

export type SpecimenAdapterProps = SpecimenRenderProps & SpecimenEventHandlers & AdapterHostAttrs;
export type GlyphInspectorAdapterProps = GlyphInspectorRenderProps & GlyphInspectorEventHandlers & AdapterHostAttrs;

export interface MountedElementHandle<TElement extends HTMLElement, TProps> {
  element: TElement;
  update: (next: TProps) => void;
  destroy: () => void;
}

const SPECIMEN_META_KEYS = new Set([
  'onReady',
  'onChange',
  'onCopyCss',
  'className',
  'style',
  'tagName',
  'children',
  'ref',
  'elementRef',
]);
const GLYPH_META_KEYS = new Set([
  'onReady',
  'onGlyphSelect',
  'onAxisChange',
  'onOutlineToggle',
  'onGlyphCopy',
  'onFontLoad',
  'onFontError',
  'className',
  'style',
  'tagName',
  'children',
  'ref',
  'elementRef',
]);

export function extractSpecimenRenderProps(props: SpecimenAdapterProps): SpecimenRenderProps {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!SPECIMEN_META_KEYS.has(key) && value !== undefined) out[key] = value;
  }
  return out as SpecimenRenderProps;
}

export function extractGlyphInspectorRenderProps(props: GlyphInspectorAdapterProps): GlyphInspectorRenderProps {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!GLYPH_META_KEYS.has(key) && value !== undefined) out[key] = value;
  }
  return out as GlyphInspectorRenderProps;
}

export function applyHostAttrs(
  el: HTMLElement,
  className?: string,
  style?: string | Readonly<Record<string, string>>,
): void {
  if (className !== undefined) {
    const tokens = className.split(/\s+/u).filter(Boolean);
    for (const token of tokens) el.classList.add(token);
  }
  if (style === undefined) return;
  if (typeof style === 'string') {
    el.setAttribute('style', style);
  } else {
    for (const [key, value] of Object.entries(style)) {
      if (key.startsWith('--')) el.style.setProperty(key, value);
      else (el.style as unknown as Record<string, string>)[key] = value;
    }
  }
}

export function applySpecimenProps(el: TypefaceSpecimenElement, props: SpecimenAdapterProps): void {
  applyHostAttrs(el, props.className, props.style);
  if (typeof el.setProps === 'function') {
    el.setProps(extractSpecimenRenderProps(props));
  }
}

export function applyGlyphInspectorProps(el: GlyphInspectorElement, props: GlyphInspectorAdapterProps): void {
  applyHostAttrs(el, props.className, props.style);
  if (typeof el.setProps === 'function') {
    el.setProps(extractGlyphInspectorRenderProps(props));
  }
}

export function bindSpecimenEvents(el: EventTarget, handlers: SpecimenEventHandlers): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const listen = <T>(type: string, fn?: (detail: T) => void) => {
    if (!fn) return;
    el.addEventListener(type, (event) => fn((event as CustomEvent<T>).detail), { signal });
  };
  listen('tf-ready', handlers.onReady);
  listen('tf-change', handlers.onChange);
  listen('tf-copy-css', handlers.onCopyCss);
  return () => ac.abort();
}

export function bindGlyphInspectorEvents(el: EventTarget, handlers: GlyphInspectorEventHandlers): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const listen = <T>(type: string, fn?: (detail: T) => void) => {
    if (!fn) return;
    el.addEventListener(type, (event) => fn((event as CustomEvent<T>).detail), { signal });
  };
  listen('tf-ready', handlers.onReady);
  listen('tf-glyph-select', handlers.onGlyphSelect);
  listen('tf-axis-change', handlers.onAxisChange);
  listen('tf-outline-toggle', handlers.onOutlineToggle);
  listen('tf-glyph-copy', handlers.onGlyphCopy);
  listen('tf-font-load', handlers.onFontLoad);
  listen('tf-font-error', handlers.onFontError);
  return () => ac.abort();
}

export function mountSpecimen(
  container: HTMLElement,
  props: SpecimenAdapterProps = {},
): MountedElementHandle<TypefaceSpecimenElement, SpecimenAdapterProps> {
  const tagName = props.tagName ?? 'type-specimen';
  defineSpecimenElement(tagName);
  const el = container.ownerDocument.createElement(tagName) as TypefaceSpecimenElement;
  let currentHandlers: SpecimenEventHandlers = {
    onReady: props.onReady,
    onChange: props.onChange,
    onCopyCss: props.onCopyCss,
  };
  const stopEvents = bindSpecimenEvents(el, {
    onReady: (d) => currentHandlers.onReady?.(d),
    onChange: (d) => currentHandlers.onChange?.(d),
    onCopyCss: (d) => currentHandlers.onCopyCss?.(d),
  });
  applySpecimenProps(el, props);
  container.appendChild(el);
  return {
    element: el,
    update(next: SpecimenAdapterProps) {
      currentHandlers = {
        onReady: next.onReady,
        onChange: next.onChange,
        onCopyCss: next.onCopyCss,
      };
      applySpecimenProps(el, next);
    },
    destroy() {
      stopEvents();
      el.remove();
    },
  };
}

export function mountGlyphInspector(
  container: HTMLElement,
  props: GlyphInspectorAdapterProps = {},
): MountedElementHandle<GlyphInspectorElement, GlyphInspectorAdapterProps> {
  const tagName = props.tagName ?? 'glyph-inspector';
  defineGlyphInspectorElement(tagName);
  const el = container.ownerDocument.createElement(tagName) as GlyphInspectorElement;
  let currentHandlers: GlyphInspectorEventHandlers = {
    onReady: props.onReady,
    onGlyphSelect: props.onGlyphSelect,
    onAxisChange: props.onAxisChange,
    onOutlineToggle: props.onOutlineToggle,
    onGlyphCopy: props.onGlyphCopy,
    onFontLoad: props.onFontLoad,
    onFontError: props.onFontError,
  };
  const stopEvents = bindGlyphInspectorEvents(el, {
    onReady: (d) => currentHandlers.onReady?.(d),
    onGlyphSelect: (d) => currentHandlers.onGlyphSelect?.(d),
    onAxisChange: (d) => currentHandlers.onAxisChange?.(d),
    onOutlineToggle: (d) => currentHandlers.onOutlineToggle?.(d),
    onGlyphCopy: (d) => currentHandlers.onGlyphCopy?.(d),
    onFontLoad: (d) => currentHandlers.onFontLoad?.(d),
    onFontError: (d) => currentHandlers.onFontError?.(d),
  });
  applyGlyphInspectorProps(el, props);
  container.appendChild(el);
  return {
    element: el,
    update(next: GlyphInspectorAdapterProps) {
      currentHandlers = {
        onReady: next.onReady,
        onGlyphSelect: next.onGlyphSelect,
        onAxisChange: next.onAxisChange,
        onOutlineToggle: next.onOutlineToggle,
        onGlyphCopy: next.onGlyphCopy,
        onFontLoad: next.onFontLoad,
        onFontError: next.onFontError,
      };
      applyGlyphInspectorProps(el, next);
    },
    destroy() {
      stopEvents();
      el.remove();
    },
  };
}
