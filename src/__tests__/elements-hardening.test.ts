import { afterEach, describe, expect, it, vi } from 'vitest';
import { emitKitEvent } from '../types/events';
import {
  activateMenu,
  closeActiveMenuOutside,
  deactivateMenu,
  getActiveMenu,
  type CoordinatedMenu,
} from '../scripts/ui/menu-coordinator';

describe('Web Component hardening', () => {
  afterEach(() => {
    const active = getActiveMenu();
    if (active) deactivateMenu(active);
    vi.unstubAllGlobals();
  });

  it('emitKitEvent dispatches bubbling, composed CustomEvents with exact detail', () => {
    const target = new EventTarget();
    let captured: CustomEvent<{ glyph: string }> | null = null;
    target.addEventListener('tf-glyph-select', (e) => {
      captured = e as CustomEvent<{ glyph: string }>;
    });
    emitKitEvent(target, 'tf-glyph-select', { glyph: 'A' });
    expect(captured).not.toBeNull();
    expect(captured!.bubbles).toBe(true);
    expect(captured!.composed).toBe(true);
    expect(captured!.detail).toEqual({ glyph: 'A' });
  });

  it('menu-coordinator respects composedPath for Shadow DOM outside-click dismissal', () => {
    class FakeNode {}
    vi.stubGlobal('Node', FakeNode);
    const insideNode = new FakeNode() as unknown as Node;
    const retargetedHost = new FakeNode() as unknown as Node;
    const outsideNode = new FakeNode() as unknown as Node;
    const close = vi.fn();
    const menu: CoordinatedMenu = {
      close,
      contains: (node) => node === insideNode,
      focusTrigger: vi.fn(),
    };

    activateMenu(menu);
    // Simulated Shadow DOM retargeted event: target is host (outside), but composedPath contains insideNode.
    closeActiveMenuOutside(retargetedHost, [insideNode, retargetedHost]);
    expect(close).not.toHaveBeenCalled();

    // True outside click: neither target nor composedPath contains insideNode.
    closeActiveMenuOutside(outsideNode, [outsideNode]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('element registration helpers are idempotent and support custom tag names', async () => {
    class FakeHTMLElement {}
    const defined = new Map<string, unknown>();
    const registry = {
      get: (name: string) => defined.get(name),
      define: vi.fn((name: string, ctor: unknown) => {
        if (defined.has(name)) throw new Error(`Already defined: ${name}`);
        defined.set(name, ctor);
      }),
    };
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('customElements', registry);

    const {
      defineGlyphInspectorElement,
      defineSpecimenElement,
      defineTypefaceElements,
      GlyphInspectorElement,
      TypefaceSpecimenElement,
    } = await import('../elements');

    // Importing `elements.ts` must NOT auto-register anything.
    expect(registry.define).not.toHaveBeenCalled();

    expect(defineSpecimenElement()).toBe(true);
    expect(defineSpecimenElement()).toBe(false);
    expect(defined.get('type-specimen')).toBe(TypefaceSpecimenElement);

    expect(defineGlyphInspectorElement()).toBe(true);
    expect(defineGlyphInspectorElement()).toBe(false);
    expect(defined.get('glyph-inspector')).toBe(GlyphInspectorElement);

    defineTypefaceElements({ specimenTag: 'my-specimen', glyphInspectorTag: 'my-glyphs' });
    defineTypefaceElements({ specimenTag: 'my-specimen', glyphInspectorTag: 'my-glyphs' });
    expect(defined.get('my-specimen')).toBe(TypefaceSpecimenElement);
    expect(defined.get('my-glyphs')).toBe(GlyphInspectorElement);
    expect(registry.define).toHaveBeenCalledTimes(4);
  });

  it('resolveOpentypeParse handles ESM, CJS default, and raw UMD browser global', async () => {
    const { resolveOpentypeParse } = await import('../scripts/glyph-inspector/font-loading');
    const esmParse = vi.fn();
    const cjsParse = vi.fn();
    const umdParse = vi.fn();

    expect(resolveOpentypeParse({ parse: esmParse }, {})).toBe(esmParse);
    expect(resolveOpentypeParse({ default: { parse: cjsParse } }, {})).toBe(cjsParse);
    expect(resolveOpentypeParse({}, { opentype: { parse: umdParse } })).toBe(umdParse);
    expect(() => resolveOpentypeParse({}, {})).toThrow(/optimizeDeps\.include/u);
  });
});
