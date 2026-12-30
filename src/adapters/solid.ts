/**
 * Idiomatic SolidJS directives & reactive binders for `<type-specimen>` and `<glyph-inspector>`.
 * Zero runtime dependency on `solid-js`.
 *
 * Example:
 * ```tsx
 * import '@pygmalion-y/typeface-kit/styles/all.css';
 * import { createSpecimenBinder, createGlyphInspectorBinder } from '@pygmalion-y/typeface-kit/solid';
 * import { createEffect, onCleanup } from 'solid-js';
 *
 * const sp = createSpecimenBinder(onCleanup);
 * <type-specimen ref={(el) => sp.bind(el, () => ({ fontFamily: 'MyFont', text: text() }))} />
 * ```
 */
import { defineGlyphInspectorElement, GlyphInspectorElement } from '../scripts/glyph-inspector/element-class';
import { defineSpecimenElement, TypefaceSpecimenElement } from '../scripts/specimen/element-class';
import {
  applyGlyphInspectorProps,
  applySpecimenProps,
  bindGlyphInspectorEvents,
  bindSpecimenEvents,
  type GlyphInspectorAdapterProps,
  type GlyphInspectorEventHandlers,
  type SpecimenAdapterProps,
  type SpecimenEventHandlers,
} from './dom-adapter';

export type { GlyphInspectorAdapterProps, SpecimenAdapterProps };

/** Solid directive (`use:typefaceSpecimen={props()}`): binds once and returns a cleanup function. */
export function typefaceSpecimen(
  node: HTMLElement,
  accessor: () => SpecimenAdapterProps | undefined,
): () => void {
  const initial = accessor() ?? {};
  defineSpecimenElement(node.localName || initial.tagName || 'type-specimen');
  let handlers: SpecimenEventHandlers = {
    onReady: initial.onReady,
    onChange: initial.onChange,
    onCopyCss: initial.onCopyCss,
  };
  const stopEvents = bindSpecimenEvents(node, {
    onReady: (d) => handlers.onReady?.(d),
    onChange: (d) => handlers.onChange?.(d),
    onCopyCss: (d) => handlers.onCopyCss?.(d),
  });
  applySpecimenProps(node as TypefaceSpecimenElement, initial);
  return () => stopEvents();
}

/** Solid directive (`use:glyphInspector={props()}`): binds once and returns a cleanup function. */
export function glyphInspector(
  node: HTMLElement,
  accessor: () => GlyphInspectorAdapterProps | undefined,
): () => void {
  const initial = accessor() ?? {};
  defineGlyphInspectorElement(node.localName || initial.tagName || 'glyph-inspector');
  let handlers: GlyphInspectorEventHandlers = {
    onReady: initial.onReady,
    onGlyphSelect: initial.onGlyphSelect,
    onAxisChange: initial.onAxisChange,
    onOutlineToggle: initial.onOutlineToggle,
    onFontLoad: initial.onFontLoad,
    onFontError: initial.onFontError,
  };
  const stopEvents = bindGlyphInspectorEvents(node, {
    onReady: (d) => handlers.onReady?.(d),
    onGlyphSelect: (d) => handlers.onGlyphSelect?.(d),
    onAxisChange: (d) => handlers.onAxisChange?.(d),
    onOutlineToggle: (d) => handlers.onOutlineToggle?.(d),
    onFontLoad: (d) => handlers.onFontLoad?.(d),
    onFontError: (d) => handlers.onFontError?.(d),
  });
  applyGlyphInspectorProps(node as GlyphInspectorElement, initial);
  return () => stopEvents();
}

/** Reactive binder pair for Solid `ref` + `createEffect` + `onCleanup`. */
export function createSpecimenBinder(onCleanup?: (fn: () => void) => void) {
  let node: TypefaceSpecimenElement | null = null;
  let stopEvents: (() => void) | null = null;
  let handlers: SpecimenEventHandlers = {};

  const dispose = () => {
    stopEvents?.();
    stopEvents = null;
    node = null;
  };
  onCleanup?.(dispose);

  return {
    attach(el: HTMLElement, props: SpecimenAdapterProps = {}) {
      dispose();
      defineSpecimenElement(el.localName || props.tagName || 'type-specimen');
      node = el as TypefaceSpecimenElement;
      handlers = { onReady: props.onReady, onChange: props.onChange, onCopyCss: props.onCopyCss };
      stopEvents = bindSpecimenEvents(node, {
        onReady: (d) => handlers.onReady?.(d),
        onChange: (d) => handlers.onChange?.(d),
        onCopyCss: (d) => handlers.onCopyCss?.(d),
      });
      applySpecimenProps(node, props);
    },
    update(next: SpecimenAdapterProps) {
      if (!node) return;
      handlers = { onReady: next.onReady, onChange: next.onChange, onCopyCss: next.onCopyCss };
      applySpecimenProps(node, next);
    },
    dispose,
  };
}

/** Reactive binder pair for Solid `ref` + `createEffect` + `onCleanup`. */
export function createGlyphInspectorBinder(onCleanup?: (fn: () => void) => void) {
  let node: GlyphInspectorElement | null = null;
  let stopEvents: (() => void) | null = null;
  let handlers: GlyphInspectorEventHandlers = {};

  const dispose = () => {
    stopEvents?.();
    stopEvents = null;
    node = null;
  };
  onCleanup?.(dispose);

  return {
    attach(el: HTMLElement, props: GlyphInspectorAdapterProps = {}) {
      dispose();
      defineGlyphInspectorElement(el.localName || props.tagName || 'glyph-inspector');
      node = el as GlyphInspectorElement;
      handlers = {
        onReady: props.onReady,
        onGlyphSelect: props.onGlyphSelect,
        onAxisChange: props.onAxisChange,
        onOutlineToggle: props.onOutlineToggle,
        onFontLoad: props.onFontLoad,
        onFontError: props.onFontError,
      };
      stopEvents = bindGlyphInspectorEvents(node, {
        onReady: (d) => handlers.onReady?.(d),
        onGlyphSelect: (d) => handlers.onGlyphSelect?.(d),
        onAxisChange: (d) => handlers.onAxisChange?.(d),
        onOutlineToggle: (d) => handlers.onOutlineToggle?.(d),
        onFontLoad: (d) => handlers.onFontLoad?.(d),
        onFontError: (d) => handlers.onFontError?.(d),
      });
      applyGlyphInspectorProps(node, props);
    },
    update(next: GlyphInspectorAdapterProps) {
      if (!node) return;
      handlers = {
        onReady: next.onReady,
        onGlyphSelect: next.onGlyphSelect,
        onAxisChange: next.onAxisChange,
        onOutlineToggle: next.onOutlineToggle,
        onFontLoad: next.onFontLoad,
        onFontError: next.onFontError,
      };
      applyGlyphInspectorProps(node, next);
    },
    dispose,
  };
}
