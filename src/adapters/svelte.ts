/**
 * Idiomatic Svelte 4 & 5 Actions for `<type-specimen>` and `<glyph-inspector>`.
 * Zero runtime dependency on `svelte`.
 *
 * Example:
 * ```svelte
 * <script>
 *   import '@pygmalion-y/typeface-kit/styles/all.css';
 *   import { typefaceSpecimen, glyphInspector } from '@pygmalion-y/typeface-kit/svelte';
 * </script>
 * <type-specimen use:typefaceSpecimen={{ fontFamily: 'MyFont', text: 'Hello', onChange }}></type-specimen>
 * <glyph-inspector use:glyphInspector={{ fontFamily: 'MyFont', fontUrl: '/font.otf', searchable: true }}></glyph-inspector>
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

export interface SvelteActionReturn<TParams> {
  update?: (params: TParams) => void;
  destroy?: () => void;
}

export type { GlyphInspectorAdapterProps, SpecimenAdapterProps };

export function typefaceSpecimen(
  node: HTMLElement,
  props: SpecimenAdapterProps = {},
): SvelteActionReturn<SpecimenAdapterProps> {
  defineSpecimenElement(node.localName || props.tagName || 'type-specimen');
  let handlers: SpecimenEventHandlers = {
    onReady: props.onReady,
    onChange: props.onChange,
    onCopyCss: props.onCopyCss,
  };
  const stopEvents = bindSpecimenEvents(node, {
    onReady: (d) => handlers.onReady?.(d),
    onChange: (d) => handlers.onChange?.(d),
    onCopyCss: (d) => handlers.onCopyCss?.(d),
  });
  applySpecimenProps(node as TypefaceSpecimenElement, props);
  return {
    update(next: SpecimenAdapterProps) {
      handlers = {
        onReady: next.onReady,
        onChange: next.onChange,
        onCopyCss: next.onCopyCss,
      };
      applySpecimenProps(node as TypefaceSpecimenElement, next);
    },
    destroy() {
      stopEvents();
    },
  };
}

export function glyphInspector(
  node: HTMLElement,
  props: GlyphInspectorAdapterProps = {},
): SvelteActionReturn<GlyphInspectorAdapterProps> {
  defineGlyphInspectorElement(node.localName || props.tagName || 'glyph-inspector');
  let handlers: GlyphInspectorEventHandlers = {
    onReady: props.onReady,
    onGlyphSelect: props.onGlyphSelect,
    onAxisChange: props.onAxisChange,
    onOutlineToggle: props.onOutlineToggle,
    onFontLoad: props.onFontLoad,
    onFontError: props.onFontError,
  };
  const stopEvents = bindGlyphInspectorEvents(node, {
    onReady: (d) => handlers.onReady?.(d),
    onGlyphSelect: (d) => handlers.onGlyphSelect?.(d),
    onAxisChange: (d) => handlers.onAxisChange?.(d),
    onOutlineToggle: (d) => handlers.onOutlineToggle?.(d),
    onFontLoad: (d) => handlers.onFontLoad?.(d),
    onFontError: (d) => handlers.onFontError?.(d),
  });
  applyGlyphInspectorProps(node as GlyphInspectorElement, props);
  return {
    update(next: GlyphInspectorAdapterProps) {
      handlers = {
        onReady: next.onReady,
        onGlyphSelect: next.onGlyphSelect,
        onAxisChange: next.onAxisChange,
        onOutlineToggle: next.onOutlineToggle,
        onFontLoad: next.onFontLoad,
        onFontError: next.onFontError,
      };
      applyGlyphInspectorProps(node as GlyphInspectorElement, next);
    },
    destroy() {
      stopEvents();
    },
  };
}
