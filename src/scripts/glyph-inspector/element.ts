/**
 * Auto-registering `<glyph-inspector>` entrypoint (used by Astro components and drop-in script tags).
 */
import { defineGlyphInspectorElement } from './element-class';

export { GlyphInspectorElement, defineGlyphInspectorElement } from './element-class';

defineGlyphInspectorElement();
