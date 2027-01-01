import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const PKG_ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIST_DIR = path.join(PKG_ROOT, 'dist');

describe('standalone Web Components & compiled dist/ artifacts', () => {
  it('declares reactive observedAttributes on both custom element classes', async () => {
    class FakeHTMLElement {}
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    try {
      const { TypefaceSpecimenElement, GlyphInspectorElement } = await import('../elements');
      expect(TypefaceSpecimenElement.observedAttributes).toEqual(
        expect.arrayContaining([
          'font-family',
          'text',
          'mode',
          'weight',
          'align',
          'columns',
          'features',
          'text-case',
          'kerning',
          'auto-opsz',
          'waterfall-sizes',
        ]),
      );
      expect(GlyphInspectorElement.observedAttributes).toEqual(
        expect.arrayContaining([
          'font-family',
          'font-url',
          'chars',
          'weight',
          'layout',
          'density',
          'searchable',
          'protection-mode',
          'outline-endpoint',
        ]),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.skipIf(!existsSync(path.join(DIST_DIR, 'index.js')))(
    'imports compiled dist/ entrypoints under native Node ESM and bundles CSS cleanly',
    async () => {
      const core = await import(pathToFileURL(path.join(DIST_DIR, 'index.js')).href);
      expect(typeof core.fromAstroFontData).toBe('function');
      expect(typeof core.emitKitEvent).toBe('function');

      const protection = await import(pathToFileURL(path.join(DIST_DIR, 'protection/index.js')).href);
      expect(typeof protection.signProtectedUrl).toBe('function');
      expect(typeof protection.createFontEdgeGuard).toBe('function');
      expect(typeof protection.createGlyphOutlineHandler).toBe('function');

      const nodeUtils = await import(pathToFileURL(path.join(DIST_DIR, 'node/index.js')).href);
      expect(typeof nodeUtils.inspectFontCapabilities).toBe('function');
      expect(typeof nodeUtils.buildAutoGlyphCategories).toBe('function');

      const elements = await import(pathToFileURL(path.join(DIST_DIR, 'elements.js')).href);
      expect(typeof elements.defineTypefaceElements).toBe('function');

      const bundleCss = readFileSync(path.join(DIST_DIR, 'styles/bundle.css'), 'utf8');
      expect(bundleCss).toContain('.tf-specimen-stack');
      expect(bundleCss).toContain('.tf-gi-root');
      expect(bundleCss).not.toContain('-webkit-backdrop-filter');
      expect(existsSync(path.join(DIST_DIR, 'index.d.ts'))).toBe(true);
      expect(existsSync(path.join(DIST_DIR, 'elements.d.ts'))).toBe(true);
      expect(existsSync(path.join(DIST_DIR, 'components/Specimen.astro'))).toBe(true);
      expect(existsSync(path.join(DIST_DIR, 'styles/headless.css'))).toBe(true);
      expect(existsSync(path.join(DIST_DIR, 'styles/themes/editorial.css'))).toBe(true);
      expect(existsSync(path.join(DIST_DIR, 'styles/themes/brutalist.css'))).toBe(true);
    },
  );
});
