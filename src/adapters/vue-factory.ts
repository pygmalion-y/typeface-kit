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
  h: (type: string, props?: Record<string, unknown> | null, children?: unknown) => unknown;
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
  'chrome',
  'density',
  'syncGroup',
  'syncFields',
  'syncUrl',
  'syncUrlPrefix',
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
  'textCase',
  'kerning',
  'autoOpsz',
  'waterfallSizes',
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
  'namedInstances',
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
  'namedInstances',
  'glyphIds',
  'initial',
  'canvasCursor',
  'searchable',
  'categoryTabs',
  'showBbox',
  'showDirection',
  'layout',
  'density',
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
    setup(
      props: SpecimenAdapterProps,
      ctx: {
        emit: (event: string, payload: unknown) => void;
        slots?: { default?: () => unknown };
        expose?: (exposed: Record<string, unknown>) => void;
      },
    ) {
      const elRef = runtime.ref<TypefaceSpecimenElement | null>(null);
      let stopEvents: (() => void) | null = null;
      const sync = () => {
        if (elRef.value) applySpecimenProps(elRef.value, props);
      };

      ctx.expose?.({
        element: elRef,
        getState: () => elRef.value?.getState() ?? null,
        setState: (patch: Parameters<TypefaceSpecimenElement['setState']>[0]) => elRef.value?.setState(patch),
        setText: (text: string) => elRef.value?.setText(text),
        setAxis: (tag: string, value: number) => elRef.value?.setAxis(tag, value),
        toggleFeature: (tag: string, enabled?: boolean) => elRef.value?.toggleFeature(tag, enabled),
        setSwatch: (swatch: Parameters<TypefaceSpecimenElement['setSwatch']>[0]) => elRef.value?.setSwatch(swatch),
        setInstance: (name: string) => elRef.value?.setInstance(name) ?? false,
        setTextCase: (textCase: Parameters<TypefaceSpecimenElement['setTextCase']>[0]) =>
          elRef.value?.setTextCase(textCase),
        setKerning: (enabled: boolean) => elRef.value?.setKerning(enabled),
        setAutoOpsz: (enabled: boolean) => elRef.value?.setAutoOpsz(enabled),
        toggleAxisAnimation: (tag: string, playing?: boolean) => elRef.value?.toggleAxisAnimation(tag, playing),
        stopAllAnimations: () => elRef.value?.stopAllAnimations(),
        reset: () => elRef.value?.reset(),
        getCss: () => elRef.value?.getCss() ?? '',
      });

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

      return () => {
        const attrs = {
          ref: elRef,
          class: props.className,
          style: props.style,
        };
        return ctx.slots?.default
          ? runtime.h(props.tagName ?? 'type-specimen', attrs, ctx.slots.default())
          : runtime.h(props.tagName ?? 'type-specimen', attrs);
      };
    },
  });

  const GlyphsInspector = runtime.defineComponent({
    name: 'GlyphsInspector',
    props: [...GLYPH_PROP_KEYS],
    emits: ['ready', 'glyph-select', 'axis-change', 'outline-toggle', 'glyph-copy', 'font-load', 'font-error'],
    setup(
      props: GlyphInspectorAdapterProps,
      ctx: {
        emit: (event: string, payload: unknown) => void;
        slots?: { default?: () => unknown };
        expose?: (exposed: Record<string, unknown>) => void;
      },
    ) {
      const elRef = runtime.ref<GlyphInspectorElement | null>(null);
      let stopEvents: (() => void) | null = null;
      const sync = () => {
        if (elRef.value) applyGlyphInspectorProps(elRef.value, props);
      };

      ctx.expose?.({
        element: elRef,
        getState: () => elRef.value?.getState() ?? null,
        selectGlyph: (charOrKey: string, options?: Parameters<GlyphInspectorElement['selectGlyph']>[1]) =>
          elRef.value?.selectGlyph(charOrKey, options) ?? false,
        setWeight: (token: string) => elRef.value?.setWeight(token),
        setAxis: (tag: string, value: number) => elRef.value?.setAxis(tag, value),
        setAxes: (coords: Readonly<Record<string, number>>) => elRef.value?.setAxes(coords),
        toggleOutlines: (enabled?: boolean) => elRef.value?.toggleOutlines(enabled),
        setSearch: (query: string) => elRef.value?.setSearch(query),
        setZoom: (zoom: number) => elRef.value?.setZoom(zoom),
        resetView: () => elRef.value?.resetView(),
        setOverlays: (patch: Parameters<GlyphInspectorElement['setOverlays']>[0]) => elRef.value?.setOverlays(patch),
        setInstance: (name: string) => elRef.value?.setInstance(name) ?? false,
        setCategory: (name: string | null) => elRef.value?.setCategory(name),
        copyGlyph: (format?: Parameters<GlyphInspectorElement['copyGlyph']>[0]) =>
          elRef.value?.copyGlyph(format) ?? Promise.resolve(null),
        getGlyphSvg: () => elRef.value?.getGlyphSvg() ?? null,
      });

      runtime.onMounted(() => {
        const tagName = props.tagName ?? 'glyph-inspector';
        defineGlyphInspectorElement(tagName);
        if (!elRef.value) return;
        stopEvents = bindGlyphInspectorEvents(elRef.value, {
          onReady: (detail) => ctx.emit('ready', detail),
          onGlyphSelect: (detail) => ctx.emit('glyph-select', detail),
          onAxisChange: (detail) => ctx.emit('axis-change', detail),
          onOutlineToggle: (detail) => ctx.emit('outline-toggle', detail),
          onGlyphCopy: (detail) => ctx.emit('glyph-copy', detail),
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

      return () => {
        const attrs = {
          ref: elRef,
          class: props.className,
          style: props.style,
        };
        return ctx.slots?.default
          ? runtime.h(props.tagName ?? 'glyph-inspector', attrs, ctx.slots.default())
          : runtime.h(props.tagName ?? 'glyph-inspector', attrs);
      };
    },
  });

  return { TypefaceSpecimen, GlyphsInspector };
}
