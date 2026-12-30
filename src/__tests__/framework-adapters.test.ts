import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isShallowEqualValue } from '../lib/shallow-equal';
import {
  applyHostAttrs,
  bindGlyphInspectorEvents,
  bindSpecimenEvents,
  extractGlyphInspectorRenderProps,
  extractSpecimenRenderProps,
  mountGlyphInspector,
  mountSpecimen,
} from '../adapters/dom-adapter';
import { createReactAdapters } from '../adapters/react-factory';
import { createVueAdapters } from '../adapters/vue-factory';
import { glyphInspector as svelteGlyph, typefaceSpecimen as svelteSpecimen } from '../adapters/svelte';
import {
  createGlyphInspectorBinder,
  createSpecimenBinder,
  glyphInspector as solidGlyph,
  typefaceSpecimen as solidSpecimen,
} from '../adapters/solid';

const PKG_ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIST_DIR = path.join(PKG_ROOT, 'dist');

function createFakeElement(tagName: string) {
  const et = new EventTarget();
  const attrs = new Map<string, string>();
  const classes = new Set<string>();
  const styles = new Map<string, string>();
  const propsApplied: Array<Record<string, unknown>> = [];
  let removed = false;

  const el = Object.assign(et, {
    localName: tagName,
    tagName: tagName.toUpperCase(),
    classList: {
      add: (c: string) => classes.add(c),
      has: (c: string) => classes.has(c),
    },
    style: {
      setProperty: (k: string, v: string) => styles.set(k, v),
      getPropertyValue: (k: string) => styles.get(k) ?? '',
    },
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setProps: vi.fn((next: Record<string, unknown>) => propsApplied.push(next)),
    remove: vi.fn(() => {
      removed = true;
    }),
    _classes: classes,
    _attrs: attrs,
    _styles: styles,
    _propsApplied: propsApplied,
    get _removed() {
      return removed;
    },
  });
  return el;
}

function createFakeContainer() {
  const children: ReturnType<typeof createFakeElement>[] = [];
  const doc = {
    createElement: (tag: string) => createFakeElement(tag),
  };
  const container = {
    ownerDocument: doc,
    appendChild: (el: ReturnType<typeof createFakeElement>) => {
      children.push(el);
      return el;
    },
    _children: children,
  };
  return container;
}

function stubRegistry() {
  const defined = new Map<string, unknown>();
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('customElements', {
    get: (name: string) => defined.get(name),
    define: (name: string, ctor: unknown) => defined.set(name, ctor),
  });
  return defined;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isShallowEqualValue', () => {
  it('compares primitives, arrays, and plain objects cleanly within depth', () => {
    expect(isShallowEqualValue(1, 1)).toBe(true);
    expect(isShallowEqualValue(NaN, NaN)).toBe(true);
    expect(isShallowEqualValue({ copyCss: true, axes: false }, { copyCss: true, axes: false })).toBe(true);
    expect(isShallowEqualValue({ copyCss: true }, { copyCss: false })).toBe(false);
    expect(isShallowEqualValue(['liga', 'smcp'], ['liga', 'smcp'])).toBe(true);
    expect(isShallowEqualValue(['liga'], ['smcp'])).toBe(false);
    expect(isShallowEqualValue({ a: { b: { c: 1 } } }, { a: { b: { c: 2 } } }, 1)).toBe(false);
  });
});

describe('shared DOM adapter core', () => {
  it('strips adapter meta keys and applies host attributes/styles cleanly', () => {
    const spProps = extractSpecimenRenderProps({
      fontFamily: 'Demo',
      text: 'Hi',
      className: 'x',
      style: 'color:red',
      onChange: vi.fn(),
    });
    expect(spProps).toEqual({ fontFamily: 'Demo', text: 'Hi' });

    const giProps = extractGlyphInspectorRenderProps({
      fontFamily: 'Demo',
      searchable: true,
      tagName: 'my-gi',
      onGlyphSelect: vi.fn(),
    });
    expect(giProps).toEqual({ fontFamily: 'Demo', searchable: true });

    const el = createFakeElement('type-specimen');
    applyHostAttrs(el as unknown as HTMLElement, 'foo bar', { '--tf-accent': '#111' });
    expect(el._classes.has('foo')).toBe(true);
    expect(el._classes.has('bar')).toBe(true);
    expect(el._styles.get('--tf-accent')).toBe('#111');
  });

  it('mounts, updates, routes events, and destroys cleanly', () => {
    stubRegistry();
    const container = createFakeContainer();
    const onChange1 = vi.fn();
    const onChange2 = vi.fn();
    const onGlyphSelect = vi.fn();

    const sp = mountSpecimen(container as unknown as HTMLElement, { fontFamily: 'Demo', text: 'A', onChange: onChange1 });
    expect(container._children).toHaveLength(1);
    const spEl = container._children[0]!;
    spEl.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'A' } }));
    expect(onChange1).toHaveBeenCalledWith({ text: 'A' });

    sp.update({ text: 'B', onChange: onChange2 });
    spEl.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'B' } }));
    expect(onChange1).toHaveBeenCalledTimes(1);
    expect(onChange2).toHaveBeenCalledWith({ text: 'B' });
    expect(spEl._propsApplied.at(-1)).toEqual({ text: 'B' });

    sp.destroy();
    spEl.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'C' } }));
    expect(onChange2).toHaveBeenCalledTimes(1);
    expect(spEl.remove).toHaveBeenCalledTimes(1);

    const gi = mountGlyphInspector(container as unknown as HTMLElement, { chars: 'AB', onGlyphSelect });
    const giEl = container._children[1]!;
    giEl.dispatchEvent(new CustomEvent('tf-glyph-select', { detail: { char: 'B' } }));
    expect(onGlyphSelect).toHaveBeenCalledWith({ char: 'B' });
    gi.destroy();
    expect(giEl.remove).toHaveBeenCalledTimes(1);
  });

  it('bind*Events cleanly unsubscribes on abort', () => {
    const target = new EventTarget();
    const onCopyCss = vi.fn();
    const onFontError = vi.fn();
    const stopSp = bindSpecimenEvents(target, { onCopyCss });
    const stopGi = bindGlyphInspectorEvents(target, { onFontError });

    target.dispatchEvent(new CustomEvent('tf-copy-css', { detail: { css: 'color:red' } }));
    target.dispatchEvent(new CustomEvent('tf-font-error', { detail: { message: 'boom' } }));
    expect(onCopyCss).toHaveBeenCalledTimes(1);
    expect(onFontError).toHaveBeenCalledTimes(1);

    stopSp();
    stopGi();
    target.dispatchEvent(new CustomEvent('tf-copy-css', { detail: { css: 'x' } }));
    target.dispatchEvent(new CustomEvent('tf-font-error', { detail: { message: 'y' } }));
    expect(onCopyCss).toHaveBeenCalledTimes(1);
    expect(onFontError).toHaveBeenCalledTimes(1);
  });
});

describe('Svelte & Solid adapters', () => {
  it('Svelte actions mount, update, and tear down listeners cleanly', () => {
    stubRegistry();
    const spNode = createFakeElement('type-specimen');
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const spAction = svelteSpecimen(spNode as unknown as HTMLElement, { text: 'One', onChange: cb1 });
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'One' } }));
    expect(cb1).toHaveBeenCalledTimes(1);
    spAction.update?.({ text: 'Two', onChange: cb2 });
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'Two' } }));
    expect(cb2).toHaveBeenCalledTimes(1);
    spAction.destroy?.();
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'Three' } }));
    expect(cb2).toHaveBeenCalledTimes(1);

    const giNode = createFakeElement('glyph-inspector');
    const onSelect = vi.fn();
    const giAction = svelteGlyph(giNode as unknown as HTMLElement, { chars: 'A', onGlyphSelect: onSelect });
    giNode.dispatchEvent(new CustomEvent('tf-glyph-select', { detail: { char: 'A' } }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    giAction.destroy?.();
  });

  it('Solid directives and reactive binders attach, update, and clean up', () => {
    stubRegistry();
    const spNode = createFakeElement('type-specimen');
    const onChange = vi.fn();
    const cleanupSp = solidSpecimen(spNode as unknown as HTMLElement, () => ({ text: 'Hi', onChange }));
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'Hi' } }));
    expect(onChange).toHaveBeenCalledTimes(1);
    cleanupSp();
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'Gone' } }));
    expect(onChange).toHaveBeenCalledTimes(1);

    const giNode = createFakeElement('glyph-inspector');
    const onOutline = vi.fn();
    const cleanupGi = solidGlyph(giNode as unknown as HTMLElement, () => ({ chars: 'AB', onOutlineToggle: onOutline }));
    giNode.dispatchEvent(new CustomEvent('tf-outline-toggle', { detail: { enabled: true } }));
    expect(onOutline).toHaveBeenCalledWith({ enabled: true });
    cleanupGi();

    const cleanups: Array<() => void> = [];
    const registerCleanup = (fn: () => void) => cleanups.push(fn);
    const spBinder = createSpecimenBinder(registerCleanup);
    const giBinder = createGlyphInspectorBinder(registerCleanup);
    spBinder.attach(spNode as unknown as HTMLElement, { text: 'Bound' });
    spBinder.update({ text: 'Updated' });
    expect(spNode._propsApplied.at(-1)).toEqual({ text: 'Updated' });
    giBinder.attach(giNode as unknown as HTMLElement, { chars: 'XY' });
    giBinder.update({ chars: 'XZ' });
    expect(giNode._propsApplied.at(-1)).toEqual({ chars: 'XZ' });
    cleanups.forEach((fn) => fn());
  });
});

describe('React & Vue adapter factories', () => {
  it('createReactAdapters keeps event listeners stable while syncing latest callbacks and props', () => {
    stubRegistry();
    const spNode = createFakeElement('type-specimen');
    const refs: Array<{ current: unknown }> = [];
    const effects: Array<() => void | (() => void)> = [];
    let refIdx = 0;

    const { TypefaceSpecimen } = createReactAdapters({
      createElement: (type, props) => ({ type, props }),
      useRef: <T>(initial: T) => {
        if (!refs[refIdx]) refs[refIdx] = { current: initial };
        return refs[refIdx++] as { current: T };
      },
      useEffect: (fn) => {
        effects.push(fn);
      },
    });

    const cb1 = vi.fn();
    TypefaceSpecimen({ fontFamily: 'Demo', text: 'One', onChange: cb1 });
    refs[0]!.current = spNode;
    const stopEffect = effects[0]!();
    effects[1]!();
    expect(spNode._propsApplied.at(-1)).toEqual({ fontFamily: 'Demo', text: 'One' });

    // Re-render with a fresh callback — no need to re-run mount effect.
    refIdx = 0;
    effects.length = 0;
    const cb2 = vi.fn();
    TypefaceSpecimen({ fontFamily: 'Demo', text: 'Two', onChange: cb2 });
    effects[1]!();
    spNode.dispatchEvent(new CustomEvent('tf-change', { detail: { text: 'Two' } }));
    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).toHaveBeenCalledWith({ text: 'Two' });
    expect(spNode._propsApplied.at(-1)).toEqual({ fontFamily: 'Demo', text: 'Two' });

    if (typeof stopEffect === 'function') stopEffect();
  });

  it('createVueAdapters emits typed events, watches props, and cleans up on unmount', () => {
    stubRegistry();
    const giNode = createFakeElement('glyph-inspector');
    const emitted: Array<[string, unknown]> = [];
    let mountedCb: (() => void) | null = null;
    let unmountCb: (() => void) | null = null;
    let watchCb: (() => void) | null = null;

    const { GlyphsInspector } = createVueAdapters({
      defineComponent: (opts) => opts,
      h: (type, props) => ({ type, props }),
      ref: (initial) => ({ value: initial }),
      onMounted: (fn) => {
        mountedCb = fn;
      },
      onBeforeUnmount: (fn) => {
        unmountCb = fn;
      },
      watch: (_src, cb) => {
        watchCb = cb;
      },
    }) as {
      GlyphsInspector: {
        emits: string[];
        setup: (
          props: Record<string, unknown>,
          ctx: { emit: (e: string, p: unknown) => void },
        ) => () => { props: { ref: { value: unknown } } };
      };
    };

    expect(GlyphsInspector.emits).toEqual([
      'ready',
      'glyph-select',
      'axis-change',
      'outline-toggle',
      'font-load',
      'font-error',
    ]);

    const props: Record<string, unknown> = { fontFamily: 'Demo', chars: 'AB' };
    const render = GlyphsInspector.setup(props, { emit: (e, p) => emitted.push([e, p]) });
    render().props.ref.value = giNode;
    mountedCb!();
    giNode.dispatchEvent(new CustomEvent('tf-glyph-select', { detail: { char: 'A' } }));
    expect(emitted).toEqual([['glyph-select', { char: 'A' }]]);

    props.chars = 'ABC';
    watchCb!();
    expect(giNode._propsApplied.at(-1)).toMatchObject({ chars: 'ABC' });

    unmountCb!();
    giNode.dispatchEvent(new CustomEvent('tf-glyph-select', { detail: { char: 'B' } }));
    expect(emitted).toHaveLength(1);
  });
});

describe('compiled framework entrypoints & browser CDN bundle', () => {
  it.skipIf(!existsSync(path.join(DIST_DIR, 'cdn/typeface-kit.js')))(
    'emits react/vue/svelte/solid entrypoints and a clean code-split CDN bundle',
    async () => {
      for (const rel of [
        'react.js',
        'react.d.ts',
        'vue.js',
        'vue.d.ts',
        'svelte.js',
        'svelte.d.ts',
        'solid.js',
        'solid.d.ts',
        'cdn/typeface-kit.js',
      ]) {
        expect(existsSync(path.join(DIST_DIR, rel)), `missing dist/${rel}`).toBe(true);
      }

      const svelteMod = await import(pathToFileURL(path.join(DIST_DIR, 'svelte.js')).href);
      expect(typeof svelteMod.typefaceSpecimen).toBe('function');
      expect(typeof svelteMod.glyphInspector).toBe('function');

      const solidMod = await import(pathToFileURL(path.join(DIST_DIR, 'solid.js')).href);
      expect(typeof solidMod.createSpecimenBinder).toBe('function');
      expect(typeof solidMod.createGlyphInspectorBinder).toBe('function');

      const cdnFiles = readdirSync(path.join(DIST_DIR, 'cdn')).filter((f) => f.endsWith('.js'));
      expect(cdnFiles.length).toBeGreaterThanOrEqual(2);
      for (const file of cdnFiles) {
        const content = readFileSync(path.join(DIST_DIR, 'cdn', file), 'utf8');
        expect(content).not.toMatch(/from\s+['"](?:node:|fontkit['"])/u);
        expect(content).not.toMatch(/\bfontkit\b/u);
      }
    },
  );
});
