/**
 * Framework-version-agnostic Vue 3 adapter factory.
 * Keeps `src/` free of bare `'vue'` imports while `dist/vue.js` binds Vue 3 automatically.
 */
import { defineGlyphInspectorElement, GlyphInspectorElement } from '../scripts/glyph-inspector/element-class';
import { defineSpecimenElement, TypefaceSpecimenElement } from '../scripts/specimen/element-class';
import {
  applyGlyphInspectorProps,
  applySpecimenProps,
  bindGlyphInspectorEvents,
  bindSpecimenEvents,
  type GlyphInspectorAdapterProps,
  type SpecimenAdapterProps,
} from './dom-adapter';

export interface VueRefLike<T> {
  value: T;
}

export interface VueRuntimeLike {
  defineComponent: (options: Record<string, unknown>) => unknown;
  h: (type: string, props?: Record<string, unknown> | null) => unknown;
  ref: <T>(initial: T) => VueRefLike<T>;
  onMounted: (fn: () => void) => void;
  onBeforeUnmount: (fn: () => void) => void;
  watch: (source: () => unknown, cb: () => void, options?: { deep?: boolean; immediate?: boolean }) => void;
}

export type { GlyphInspectorAdapterProps, SpecimenAdapterProps };

const SPECIMEN_PROP_KEYS = [
  'fontFamily',
  'text',
  'mode',
  'fontSize',
  'mobileFontSize',
  'lineHeight',
  'letterSpacing',
  'columns',
  'align',
  'weight',
  'fontStyle',
  'lang',
  'dir',
  'writingMode',
  'fit',
  'fitMin',
  'fitMax',
  'fitScale',
  'features',
  'disabledFeatures',
  'weightOptions',
  'featureGroups',
  'loclLanguages',
  'axes',
  'axisValues',
  'toolbar',
  'labels',
  'locale',
  'classNames',
  'idPrefix',
  'className',
  'style',
  'tagName',
] as const;

const GLYPH_PROP_KEYS = [
  'fontFamily',
  'fontUrl',
  'fontSources',
  'categories',
  'chars',
  'weightOptions',
  'selectedWeight',
  'variableFont',
  'glyphIds',
  'initial',
  'canvasCursor',
  'searchable',
  'locale',
  'labels',
  'protection',
  'prebakedData',
  'romanLabel',
  'italicLabel',
  'classNames',
  'idPrefix',
  'primaryFaceId',
  'className',
  'style',
  'tagName',
] as const;

export function createVueAdapters(runtime: VueRuntimeLike) {
  const TypefaceSpecimen = runtime.defineComponent({
    name: 'TypefaceSpecimen',
    props: [...SPECIMEN_PROP_KEYS],
    emits: ['ready', 'change', 'copy-css'],
    setup(props: SpecimenAdapterProps, ctx: { emit: (event: string, payload: unknown) => void }) {
      const elRef = runtime.ref<TypefaceSpecimenElement | null>(null);
      let stopEvents: (() => void) | null = null;
      const sync = () => {
        if (elRef.value) applySpecimenProps(elRef.value, props);
      };

      runtime.onMounted(() => {
        const tagName = props.tagName ?? 'type-specimen';
        defineSpecimenElement(tagName);
        if (!elRef.value) return;
        stopEvents = bindSpecimenEvents(elRef.value, {
          onReady: (detail) => ctx.emit('ready', detail),
          onChange: (detail) => ctx.emit('change', detail),
          onCopyCss: (detail) => ctx.emit('copy-css', detail),
        });
        sync();
      });

      runtime.watch(
        () => SPECIMEN_PROP_KEYS.map((k) => (props as Record<string, unknown>)[k]),
        sync,
        { deep: true },
      );

      runtime.onBeforeUnmount(() => {
        stopEvents?.();
        stopEvents = null;
      });

      return () =>
        runtime.h(props.tagName ?? 'type-specimen', {
          ref: elRef,
          class: props.className,
          style: props.style,
        });
    },
  });

  const GlyphsInspector = runtime.defineComponent({
    name: 'GlyphsInspector',
    props: [...GLYPH_PROP_KEYS],
    emits: ['ready', 'glyph-select', 'axis-change', 'outline-toggle', 'font-load', 'font-error'],
    setup(props: GlyphInspectorAdapterProps, ctx: { emit: (event: string, payload: unknown) => void }) {
      const elRef = runtime.ref<GlyphInspectorElement | null>(null);
      let stopEvents: (() => void) | null = null;
      const sync = () => {
        if (elRef.value) applyGlyphInspectorProps(elRef.value, props);
      };

      runtime.onMounted(() => {
        const tagName = props.tagName ?? 'glyph-inspector';
        defineGlyphInspectorElement(tagName);
        if (!elRef.value) return;
        stopEvents = bindGlyphInspectorEvents(elRef.value, {
          onReady: (detail) => ctx.emit('ready', detail),
          onGlyphSelect: (detail) => ctx.emit('glyph-select', detail),
          onAxisChange: (detail) => ctx.emit('axis-change', detail),
          onOutlineToggle: (detail) => ctx.emit('outline-toggle', detail),
          onFontLoad: (detail) => ctx.emit('font-load', detail),
          onFontError: (detail) => ctx.emit('font-error', detail),
        });
        sync();
      });

      runtime.watch(
        () => GLYPH_PROP_KEYS.map((k) => (props as Record<string, unknown>)[k]),
        sync,
        { deep: true },
      );

      runtime.onBeforeUnmount(() => {
        stopEvents?.();
        stopEvents = null;
      });

      return () =>
        runtime.h(props.tagName ?? 'glyph-inspector', {
          ref: elRef,
          class: props.className,
          style: props.style,
        });
    },
  });

  return { TypefaceSpecimen, GlyphsInspector };
}
