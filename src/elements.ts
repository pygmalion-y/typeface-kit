/**
 * Side-effect-free custom element & imperative mount entrypoint for `@pygmalion-y/typeface-kit`.
 * Import and call `defineTypefaceElements()` or `mountSpecimen()` / `mountGlyphInspector()`
 * in Vanilla JS, React, Vue, Svelte, or Solid apps.
 */
import { defineGlyphInspectorElement, GlyphInspectorElement } from './scripts/glyph-inspector/element-class';
import { defineSpecimenElement, TypefaceSpecimenElement } from './scripts/specimen/element-class';

export {
  GlyphInspectorElement,
  TypefaceSpecimenElement,
  defineGlyphInspectorElement,
  defineSpecimenElement,
};
export {
  applyGlyphInspectorProps,
  applyHostAttrs,
  applySpecimenProps,
  bindGlyphInspectorEvents,
  bindSpecimenEvents,
  extractGlyphInspectorRenderProps,
  extractSpecimenRenderProps,
  mountGlyphInspector,
  mountSpecimen,
  type AdapterHostAttrs,
  type GlyphInspectorAdapterProps,
  type GlyphInspectorEventHandlers,
  type MountedElementHandle,
  type SpecimenAdapterProps,
  type SpecimenEventHandlers,
} from './adapters/dom-adapter';
export type { GlyphCategorySimpleInput, GlyphInspectorRenderProps } from './scripts/glyph-inspector/render';
export type { SpecimenRenderProps } from './scripts/specimen/render';

export interface DefineTypefaceElementsOptions {
  specimenTag?: string;
  glyphInspectorTag?: string;
}

/** Registers both custom elements idempotently (supports custom tag names). */
export function defineTypefaceElements(options?: DefineTypefaceElementsOptions): void {
  defineSpecimenElement(options?.specimenTag);
  defineGlyphInspectorElement(options?.glyphInspectorTag);
}

declare global {
  interface HTMLElementTagNameMap {
    'type-specimen': TypefaceSpecimenElement;
    'glyph-inspector': GlyphInspectorElement;
  }
}
