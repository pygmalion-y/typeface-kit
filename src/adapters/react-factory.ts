/**
 * Framework-version-agnostic React 18 & 19 adapter factory.
 * Keeps `src/` free of bare `'react'` imports while `dist/react.js` binds React automatically.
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

export interface ReactRefLike<T> {
  current: T;
}

export interface ReactRuntimeLike {
  createElement: (type: string, props?: Record<string, unknown> | null) => unknown;
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => void;
  useRef: <T>(initial: T) => ReactRefLike<T>;
}

export type { GlyphInspectorAdapterProps, SpecimenAdapterProps };

export function createReactAdapters(runtime: ReactRuntimeLike) {
  function TypefaceSpecimen(props: SpecimenAdapterProps) {
    const ref = runtime.useRef<TypefaceSpecimenElement | null>(null);
    const handlersRef = runtime.useRef<SpecimenEventHandlers>({});
    handlersRef.current = {
      onReady: props.onReady,
      onChange: props.onChange,
      onCopyCss: props.onCopyCss,
    };
    const tagName = props.tagName ?? 'type-specimen';

    runtime.useEffect(() => {
      defineSpecimenElement(tagName);
      const el = ref.current;
      if (!el) return;
      return bindSpecimenEvents(el, {
        onReady: (d) => handlersRef.current.onReady?.(d),
        onChange: (d) => handlersRef.current.onChange?.(d),
        onCopyCss: (d) => handlersRef.current.onCopyCss?.(d),
      });
    }, [tagName]);

    runtime.useEffect(() => {
      const el = ref.current;
      if (!el) return;
      applySpecimenProps(el, props);
    });

    return runtime.createElement(tagName, {
      ref,
      className: props.className,
      style: props.style,
    });
  }

  function GlyphsInspector(props: GlyphInspectorAdapterProps) {
    const ref = runtime.useRef<GlyphInspectorElement | null>(null);
    const handlersRef = runtime.useRef<GlyphInspectorEventHandlers>({});
    handlersRef.current = {
      onReady: props.onReady,
      onGlyphSelect: props.onGlyphSelect,
      onAxisChange: props.onAxisChange,
      onOutlineToggle: props.onOutlineToggle,
      onFontLoad: props.onFontLoad,
      onFontError: props.onFontError,
    };
    const tagName = props.tagName ?? 'glyph-inspector';

    runtime.useEffect(() => {
      defineGlyphInspectorElement(tagName);
      const el = ref.current;
      if (!el) return;
      return bindGlyphInspectorEvents(el, {
        onReady: (d) => handlersRef.current.onReady?.(d),
        onGlyphSelect: (d) => handlersRef.current.onGlyphSelect?.(d),
        onAxisChange: (d) => handlersRef.current.onAxisChange?.(d),
        onOutlineToggle: (d) => handlersRef.current.onOutlineToggle?.(d),
        onFontLoad: (d) => handlersRef.current.onFontLoad?.(d),
        onFontError: (d) => handlersRef.current.onFontError?.(d),
      });
    }, [tagName]);

    runtime.useEffect(() => {
      const el = ref.current;
      if (!el) return;
      applyGlyphInspectorProps(el, props);
    });

    return runtime.createElement(tagName, {
      ref,
      className: props.className,
      style: props.style,
    });
  }

  return { TypefaceSpecimen, GlyphsInspector };
}
