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

export type ReactRefProp<T> = ReactRefLike<T | null> | ((el: T | null) => void) | null;

export interface ReactRuntimeLike {
  createElement: (type: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown;
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => void;
  useRef: <T>(initial: T) => ReactRefLike<T>;
  forwardRef?: <T, P>(render: (props: P, ref: unknown) => unknown) => unknown;
}

export type ReactSpecimenAdapterProps = SpecimenAdapterProps & {
  children?: unknown;
  ref?: ReactRefProp<TypefaceSpecimenElement>;
  elementRef?: ReactRefProp<TypefaceSpecimenElement>;
};

export type ReactGlyphInspectorAdapterProps = GlyphInspectorAdapterProps & {
  children?: unknown;
  ref?: ReactRefProp<GlyphInspectorElement>;
  elementRef?: ReactRefProp<GlyphInspectorElement>;
};

export type { GlyphInspectorAdapterProps, SpecimenAdapterProps };

function assignRef<T>(target: unknown, value: T | null): void {
  if (!target) return;
  if (typeof target === 'function') {
    (target as (el: T | null) => void)(value);
  } else if (typeof target === 'object' && 'current' in target) {
    (target as ReactRefLike<T | null>).current = value;
  }
}

export function createReactAdapters(runtime: ReactRuntimeLike) {
  function renderTypefaceSpecimen(props: ReactSpecimenAdapterProps, forwardedRef?: unknown) {
    const ref = runtime.useRef<TypefaceSpecimenElement | null>(null);
    const handlersRef = runtime.useRef<SpecimenEventHandlers>({});
    handlersRef.current = {
      onReady: props.onReady,
      onChange: props.onChange,
      onCopyCss: props.onCopyCss,
    };
    const tagName = props.tagName ?? 'type-specimen';
    const outerRef = forwardedRef ?? props.ref ?? props.elementRef;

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

    const elProps = {
      ref: outerRef
        ? (node: TypefaceSpecimenElement | null) => {
            ref.current = node;
            assignRef(outerRef, node);
          }
        : ref,
      className: props.className,
      style: props.style,
    };
    return props.children !== undefined
      ? runtime.createElement(tagName, elProps, props.children)
      : runtime.createElement(tagName, elProps);
  }

  function renderGlyphsInspector(props: ReactGlyphInspectorAdapterProps, forwardedRef?: unknown) {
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
    const outerRef = forwardedRef ?? props.ref ?? props.elementRef;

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

    const elProps = {
      ref: outerRef
        ? (node: GlyphInspectorElement | null) => {
            ref.current = node;
            assignRef(outerRef, node);
          }
        : ref,
      className: props.className,
      style: props.style,
    };
    return props.children !== undefined
      ? runtime.createElement(tagName, elProps, props.children)
      : runtime.createElement(tagName, elProps);
  }

  const wrap = typeof runtime.forwardRef === 'function' ? runtime.forwardRef : undefined;
  const TypefaceSpecimen = (
    wrap ? wrap(renderTypefaceSpecimen) : renderTypefaceSpecimen
  ) as (props: ReactSpecimenAdapterProps) => unknown;
  const GlyphsInspector = (
    wrap ? wrap(renderGlyphsInspector) : renderGlyphsInspector
  ) as (props: ReactGlyphInspectorAdapterProps) => unknown;

  return { TypefaceSpecimen, GlyphsInspector };
}
