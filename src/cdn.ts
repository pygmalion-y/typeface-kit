/**
 * Drop-in browser CDN entrypoint: auto-registers `<type-specimen>` and `<glyph-inspector>`
 * and exposes imperative mount helpers + optional WOFF2 decoder registration.
 */
import { defineTypefaceElements } from './elements';

defineTypefaceElements();

export {
  defineGlyphInspectorElement,
  defineSpecimenElement,
  defineTypefaceElements,
  mountGlyphInspector,
  mountSpecimen,
  type GlyphInspectorAdapterProps,
  type SpecimenAdapterProps,
} from './elements';
export {
  clearWoff2Decoder,
  isWoff2Bytes,
  registerWoff2Decoder,
  type Woff2DecoderFn,
} from './scripts/glyph-inspector/woff2-decoder';
export {
  DEFAULT_GLYPH_INSPECTOR_LABELS,
  DEFAULT_SPECIMEN_LABELS,
  ZH_CN_GLYPH_INSPECTOR_LABELS,
  ZH_CN_SPECIMEN_LABELS,
} from './types/labels';
