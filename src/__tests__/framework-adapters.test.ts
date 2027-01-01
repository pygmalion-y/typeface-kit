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
import { createReactAdapters, type ReactRuntimeLike } from '../adapters/react-factory';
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
      children: 'slot-node',
      ref: { current: null },
      elementRef: { current: null },
    } as Parameters<typeof extractSpecimenRenderProps>[0]);
    expect(spProps).toEqual({ fontFamily: 'Demo', text: 'Hi' });

    const giProps = extractGlyphInspectorRenderProps({
      fontFamily: 'Demo',
      searchable: true,
      tagName: 'my-gi',
      onGlyphSelect: vi.fn(),
      children: 'slot-node',
      ref: { current: null },
      elementRef: { current: null },
    } as Parameters<typeof extractGlyphInspectorRenderProps>[0]);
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
      'glyph-copy',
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

  it('React adapters forward children, object/callback elementRefs, and use forwardRef when available', () => {
    stubRegistry();
    const spNode = createFakeElement('type-specimen');
    const createdCalls: Array<{ type: string; props: Record<string, unknown> | null; children: unknown[] }> = [];
    const forwardRef = vi.fn((fn: (props: Record<string, unknown>, ref: unknown) => unknown) => fn);
    const { TypefaceSpecimen } = createReactAdapters({
      createElement: (type, props, ...children) => {
        createdCalls.push({ type, props: props ?? null, children });
        return { type, props, children };
      },
      forwardRef: forwardRef as unknown as ReactRuntimeLike['forwardRef'],
      useRef: <T>(initial: T) => ({ current: initial }),
      useEffect: () => {},
    });

    expect(forwardRef).toHaveBeenCalledTimes(2);
    const objRef = { current: null as unknown };
    const childSlot = { type: 'a', props: { 'data-slot': 'toolbar-end' } };
    TypefaceSpecimen({ fontFamily: 'Demo', elementRef: objRef as { current: null }, children: childSlot });
    const call = createdCalls.at(-1)!;
    expect(call.children).toEqual([childSlot]);
    expect(typeof call.props?.ref).toBe('function');
    (call.props!.ref as (n: unknown) => void)(spNode);
    expect(objRef.current).toBe(spNode);

    const cbRef = vi.fn();
    TypefaceSpecimen({ fontFamily: 'Demo', ref: cbRef });
    (createdCalls.at(-1)!.props!.ref as (n: unknown) => void)(spNode);
    expect(cbRef).toHaveBeenCalledWith(spNode);
  });

  it('Vue TypefaceSpecimen forwards v0.2 props, default slots, and exposes imperative methods', () => {
    stubRegistry();
    const spNode = Object.assign(createFakeElement('type-specimen'), {
      getState: vi.fn(() => ({ text: 'Hi' })),
      setState: vi.fn(),
      setText: vi.fn(),
      setAxis: vi.fn(),
      toggleFeature: vi.fn(),
      setSwatch: vi.fn(),
      setInstance: vi.fn(() => true),
      setTextCase: vi.fn(),
      setKerning: vi.fn(),
      setAutoOpsz: vi.fn(),
      toggleAxisAnimation: vi.fn(),
      stopAllAnimations: vi.fn(),
      reset: vi.fn(),
      getCss: vi.fn(() => 'font-weight: 500;'),
    });
    let exposed: Record<string, unknown> | null = null;
    let mountedCb: (() => void) | null = null;
    const hCalls: unknown[][] = [];

    const { TypefaceSpecimen } = createVueAdapters({
      defineComponent: (opts) => opts,
      h: (...args: unknown[]) => {
        hCalls.push(args);
        return { type: args[0], props: args[1], children: args[2] };
      },
      ref: (initial) => ({ value: initial }),
      onMounted: (fn) => {
        mountedCb = fn;
      },
      onBeforeUnmount: () => {},
      watch: () => {},
    }) as {
      TypefaceSpecimen: {
        props: string[];
        setup: (
          props: Record<string, unknown>,
          ctx: {
            emit: (e: string, p: unknown) => void;
            slots?: { default?: () => unknown };
            expose?: (e: Record<string, unknown>) => void;
          },
        ) => () => { props: { ref: { value: unknown } } };
      };
    };

    expect(TypefaceSpecimen.props).toEqual(
      expect.arrayContaining([
        'chrome',
        'density',
        'syncGroup',
        'syncFields',
        'syncUrl',
        'syncUrlPrefix',
        'namedInstances',
        'waterfallSizes',
        'textCase',
        'kerning',
        'autoOpsz',
      ]),
    );

    const slotVnode = { slot: 'toolbar-end' };
    const render = TypefaceSpecimen.setup(
      { fontFamily: 'Demo', chrome: 'shy', density: 'compact', syncGroup: 'g1', syncUrl: 'hash' },
      {
        emit: vi.fn(),
        slots: { default: () => [slotVnode] },
        expose: (api) => {
          exposed = api;
        },
      },
    );
    const vnode = render();
    vnode.props.ref.value = spNode;
    mountedCb!();

    expect(hCalls.at(-1)?.[2]).toEqual([slotVnode]);
    expect(spNode._propsApplied.at(-1)).toMatchObject({
      chrome: 'shy',
      density: 'compact',
      syncGroup: 'g1',
      syncUrl: 'hash',
    });

    expect((exposed!.getState as () => unknown)()).toEqual({ text: 'Hi' });
    (exposed!.setText as (t: string) => void)('Updated');
    (exposed!.setAxis as (tag: string, v: number) => void)('wght', 700);
    expect((exposed!.getCss as () => string)()).toBe('font-weight: 500;');
    expect((exposed!.setInstance as (n: string) => boolean)('Bold')).toBe(true);
    (exposed!.setTextCase as (c: string) => void)('uppercase');
    (exposed!.setKerning as (k: boolean) => void)(false);
    (exposed!.setAutoOpsz as (a: boolean) => void)(true);
    (exposed!.toggleAxisAnimation as (t: string, p?: boolean) => void)('wght', true);
    (exposed!.stopAllAnimations as () => void)();
    expect(spNode.setText).toHaveBeenCalledWith('Updated');
    expect(spNode.setAxis).toHaveBeenCalledWith('wght', 700);
    expect(spNode.setInstance).toHaveBeenCalledWith('Bold');
    expect(spNode.setTextCase).toHaveBeenCalledWith('uppercase');
    expect(spNode.setKerning).toHaveBeenCalledWith(false);
    expect(spNode.setAutoOpsz).toHaveBeenCalledWith(true);
    expect(spNode.toggleAxisAnimation).toHaveBeenCalledWith('wght', true);
    expect(spNode.stopAllAnimations).toHaveBeenCalled();
  });

  it('TypefaceSpecimenElement reconciles relocated Light DOM slot nodes safely', async () => {
    class FakeNode {
      parentNode: FakeNode | null = null;
      children: FakeNode[] = [];
      appendChild<T extends FakeNode>(node: T): T {
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        this.children.push(node);
        return node;
      }
      insertBefore<T extends FakeNode>(node: T, ref: FakeNode | null): T {
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        if (!ref) {
          this.children.push(node);
          return node;
        }
        const idx = this.children.indexOf(ref);
        if (idx === -1) throw new Error('NotFoundError');
        this.children.splice(idx, 0, node);
        return node;
      }
      removeChild<T extends FakeNode>(node: T): T {
        const idx = this.children.indexOf(node);
        if (idx === -1) throw new Error('NotFoundError');
        this.children.splice(idx, 1);
        node.parentNode = null;
        return node;
      }
      contains(target: FakeNode | null): boolean {
        if (!target) return false;
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      }
    }

    vi.resetModules();
    vi.stubGlobal('HTMLElement', FakeNode);
    const { TypefaceSpecimenElement } = await import('../scripts/specimen/element-class');
    const host = new TypefaceSpecimenElement() as unknown as FakeNode & {
      removeChild: (c: FakeNode) => FakeNode;
      insertBefore: (n: FakeNode, ref: FakeNode | null) => FakeNode;
    };
    const slotTarget = new FakeNode();
    const relocated = new FakeNode();
    const sibling = new FakeNode();
    slotTarget.appendChild(relocated);
    host.appendChild(slotTarget);

    // Must not throw NotFoundError even though `relocated.parentNode` is `slotTarget`, not `host`.
    expect(() => host.insertBefore(sibling, relocated)).not.toThrow();
    expect(slotTarget.children).toEqual([sibling, relocated]);
    expect(() => host.removeChild(relocated)).not.toThrow();
    expect(slotTarget.children).toEqual([sibling]);
  });

  it('Vue GlyphsInspector accepts layout/density props and exposes imperative methods', () => {
    stubRegistry();
    const giNode = Object.assign(createFakeElement('glyph-inspector'), {
      getState: vi.fn(() => ({ glyph: 'A', showOutlines: false })),
      selectGlyph: vi.fn(() => true),
      setWeight: vi.fn(),
      setAxis: vi.fn(),
      setAxes: vi.fn(),
      toggleOutlines: vi.fn(),
      setSearch: vi.fn(),
      setZoom: vi.fn(),
      resetView: vi.fn(),
      setOverlays: vi.fn(),
      setInstance: vi.fn(() => true),
      setCategory: vi.fn(),
      copyGlyph: vi.fn(async () => 'U+0041'),
      getGlyphSvg: vi.fn(() => '<svg></svg>'),
    });
    let exposed: Record<string, unknown> | null = null;
    let mountedCb: (() => void) | null = null;

    const { GlyphsInspector } = createVueAdapters({
      defineComponent: (opts) => opts,
      h: (type, props, children) => ({ type, props, children }),
      ref: (initial) => ({ value: initial }),
      onMounted: (fn) => {
        mountedCb = fn;
      },
      onBeforeUnmount: () => {},
      watch: () => {},
    }) as {
      GlyphsInspector: {
        props: string[];
        setup: (
          props: Record<string, unknown>,
          ctx: {
            emit: (e: string, p: unknown) => void;
            expose?: (e: Record<string, unknown>) => void;
          },
        ) => () => { props: { ref: { value: unknown } } };
      };
    };

    expect(GlyphsInspector.props).toEqual(
      expect.arrayContaining(['layout', 'density', 'namedInstances', 'categoryTabs', 'showBbox', 'showDirection']),
    );
    const render = GlyphsInspector.setup(
      { fontFamily: 'Demo', layout: 'split-reverse', density: 'compact', categoryTabs: true, showBbox: true },
      {
        emit: vi.fn(),
        expose: (api) => {
          exposed = api;
        },
      },
    );
    render().props.ref.value = giNode;
    mountedCb!();

    expect(giNode._propsApplied.at(-1)).toMatchObject({
      layout: 'split-reverse',
      density: 'compact',
      categoryTabs: true,
      showBbox: true,
    });
    expect((exposed!.getState as () => unknown)()).toEqual({ glyph: 'A', showOutlines: false });
    expect((exposed!.selectGlyph as (c: string) => boolean)('g')).toBe(true);
    (exposed!.setWeight as (w: string) => void)('700');
    (exposed!.setAxis as (t: string, v: number) => void)('wght', 700);
    (exposed!.setAxes as (c: Record<string, number>) => void)({ wght: 600, wdth: 90 });
    (exposed!.toggleOutlines as (on?: boolean) => void)(true);
    (exposed!.setSearch as (q: string) => void)('0041');
    (exposed!.setZoom as (z: number) => void)(2);
    (exposed!.resetView as () => void)();
    (exposed!.setOverlays as (p: { bbox?: boolean; direction?: boolean }) => void)({ bbox: true, direction: true });
    expect((exposed!.setInstance as (n: string) => boolean)('Bold')).toBe(true);
    (exposed!.setCategory as (c: string | null) => void)('Uppercase');
    expect((exposed!.getGlyphSvg as () => string | null)()).toBe('<svg></svg>');
    expect(giNode.selectGlyph).toHaveBeenCalledWith('g', undefined);
    expect(giNode.setWeight).toHaveBeenCalledWith('700');
    expect(giNode.setAxis).toHaveBeenCalledWith('wght', 700);
    expect(giNode.setAxes).toHaveBeenCalledWith({ wght: 600, wdth: 90 });
    expect(giNode.toggleOutlines).toHaveBeenCalledWith(true);
    expect(giNode.setSearch).toHaveBeenCalledWith('0041');
    expect(giNode.setZoom).toHaveBeenCalledWith(2);
    expect(giNode.resetView).toHaveBeenCalled();
    expect(giNode.setOverlays).toHaveBeenCalledWith({ bbox: true, direction: true });
    expect(giNode.setInstance).toHaveBeenCalledWith('Bold');
    expect(giNode.setCategory).toHaveBeenCalledWith('Uppercase');
    expect(giNode.getGlyphSvg).toHaveBeenCalled();
  });

  it('GlyphInspectorElement reconciles relocated Light DOM slots and patches layout/density non-destructively', async () => {
    class FakeNode {
      parentNode: FakeNode | null = null;
      children: FakeNode[] = [];
      dataset: Record<string, string> = {};
      isConnected = true;
      appendChild<T extends FakeNode>(node: T): T {
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        this.children.push(node);
        return node;
      }
      insertBefore<T extends FakeNode>(node: T, ref: FakeNode | null): T {
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        if (!ref) {
          this.children.push(node);
          return node;
        }
        const idx = this.children.indexOf(ref);
        if (idx === -1) throw new Error('NotFoundError');
        this.children.splice(idx, 0, node);
        return node;
      }
      removeChild<T extends FakeNode>(node: T): T {
        const idx = this.children.indexOf(node);
        if (idx === -1) throw new Error('NotFoundError');
        this.children.splice(idx, 1);
        node.parentNode = null;
        return node;
      }
      contains(target: FakeNode | null): boolean {
        if (!target) return false;
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      }
      querySelector() {
        return row;
      }
    }
    const row = new FakeNode();

    vi.resetModules();
    vi.stubGlobal('HTMLElement', FakeNode);
    const { GlyphInspectorElement } = await import('../scripts/glyph-inspector/element-class');
    const host = new GlyphInspectorElement() as unknown as FakeNode & {
      layout?: string;
      density?: string;
      removeChild: (c: FakeNode) => FakeNode;
      insertBefore: (n: FakeNode, ref: FakeNode | null) => FakeNode;
    };
    const slotTarget = new FakeNode();
    const relocated = new FakeNode();
    const sibling = new FakeNode();
    slotTarget.appendChild(relocated);
    host.appendChild(slotTarget);

    host.layout = 'stacked';
    host.density = 'compact';
    expect(host.dataset.layout).toBe('stacked');
    expect(row.dataset.layout).toBe('stacked');
    expect(host.dataset.density).toBe('compact');

    expect(() => host.insertBefore(sibling, relocated)).not.toThrow();
    expect(slotTarget.children).toEqual([sibling, relocated]);
    expect(() => host.removeChild(relocated)).not.toThrow();
    expect(slotTarget.children).toEqual([sibling]);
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
