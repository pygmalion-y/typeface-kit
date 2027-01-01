/**
 * Public isomorphic entrypoint for `@pygmalion-y/typeface-kit`.
 * Contains zero Node-only (`node:*`, `fontkit`) imports so it is safe in both SSR and browsers.
 */
export * from './types/class-names';
export * from './types/events';
export * from './types/font-source';
export * from './types/labels';
export * from './types/protection';
export * from './data/opentype-features';
export * from './lib/serialize-json';
export * from './lib/font-weight-token';
export * from './lib/weight-set';
export * from './lib/unicode-tag';
export * from './lib/glyph-grid-label';
export * from './lib/glyph-name-index';
export * from './lib/glyph-svg-path';
export * from './lib/glyph-copy';
export * from './lib/glyph-search';
export * from './lib/opentype-feature-settings';
export * from './lib/opentype-panel-nav';
export * from './lib/listbox-keys';
export * from './lib/glyph-inspector-model';
export * from './lib/specimen-presets';
export * from './lib/specimen-schema';
export * from './lib/specimen-editor';
export * from './lib/specimen-fit';
export * from './lib/specimen-config';
export { registerWoff2Decoder, clearWoff2Decoder, isWoff2Bytes, type Woff2DecoderFn } from './scripts/glyph-inspector/woff2-decoder';
