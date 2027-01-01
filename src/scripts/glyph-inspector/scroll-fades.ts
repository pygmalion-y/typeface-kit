import {
  GLYPH_INSPECTOR_SCROLL_FADE_LEEWAY_PX,
  GLYPH_INSPECTOR_SCROLL_OVERFLOW_EPSILON_PX,
  GLYPH_INSPECTOR_STACKED_MQ,
  isGlyphInspectorStackedLayout,
} from './constants';

interface CategoryFadeTarget {
  shell: HTMLElement;
  category: HTMLElement;
}

function setToggleAttr(el: HTMLElement, name: string, active: boolean): void {
  if (active) {
    if (el.getAttribute(name) !== '1') el.setAttribute(name, '1');
  } else if (el.hasAttribute(name)) {
    el.removeAttribute(name);
  }
}

function readHorizontalFade(panel: HTMLElement) {
  const { scrollLeft, clientWidth, scrollWidth } = panel;
  const edge = GLYPH_INSPECTOR_SCROLL_FADE_LEEWAY_PX;
  if (scrollWidth - clientWidth <= GLYPH_INSPECTOR_SCROLL_OVERFLOW_EPSILON_PX) {
    return { overflow: false, start: false, end: false };
  }
  return {
    overflow: true,
    start: scrollLeft > edge,
    end: scrollLeft + clientWidth < scrollWidth - edge,
  };
}

function readVerticalFade(category: HTMLElement) {
  const { scrollTop, clientHeight, scrollHeight } = category;
  const edge = GLYPH_INSPECTOR_SCROLL_FADE_LEEWAY_PX;
  if (scrollHeight - clientHeight <= GLYPH_INSPECTOR_SCROLL_OVERFLOW_EPSILON_PX) {
    return { overflow: false, top: false, bottom: false };
  }
  return {
    overflow: true,
    top: scrollTop > edge,
    bottom: scrollTop + clientHeight < scrollHeight - edge,
  };
}

export function attachGlyphInspectorMobileScrollFades(
  root: HTMLElement,
  signal: AbortSignal,
): { sync: () => void; disconnect: () => void } {
  const panelShell = root.querySelector<HTMLElement>('.tf-gi-panel-shell');
  const panel = root.querySelector<HTMLElement>('.tf-gi-panel');
  if (!panelShell || !panel) {
    const noop = (): void => {};
    return { sync: noop, disconnect: noop };
  }

  const targets: CategoryFadeTarget[] = [];
  panel.querySelectorAll<HTMLElement>('.tf-gi-category-shell').forEach((shell) => {
    const category = shell.querySelector<HTMLElement>('.tf-gi-category');
    if (category) targets.push({ shell, category });
  });

  const mm = window.matchMedia(GLYPH_INSPECTOR_STACKED_MQ);
  const isStacked = (): boolean => isGlyphInspectorStackedLayout(root.clientWidth, mm.matches);
  let observing = false;
  let appliedMobileState = false;
  let resizeObserverRaf = 0;

  const scheduleSyncFromResize = (): void => {
    if (resizeObserverRaf) return;
    resizeObserverRaf = window.requestAnimationFrame(() => {
      resizeObserverRaf = 0;
      sync();
    });
  };

  const ro = new ResizeObserver(scheduleSyncFromResize);
  const rootRo = new ResizeObserver(scheduleSyncFromResize);
  rootRo.observe(root);

  const startObserving = (): void => {
    if (observing) return;
    observing = true;
    ro.observe(panelShell);
    ro.observe(panel);
    for (const t of targets) ro.observe(t.category);
  };

  const stopObserving = (): void => {
    if (resizeObserverRaf) {
      window.cancelAnimationFrame(resizeObserverRaf);
      resizeObserverRaf = 0;
    }
    if (!observing) return;
    observing = false;
    ro.disconnect();
  };

  const disconnect = (): void => {
    stopObserving();
    rootRo.disconnect();
  };

  const sync = (): void => {
    if (!isStacked()) {
      stopObserving();
      if (!appliedMobileState) return;
      appliedMobileState = false;
      setToggleAttr(panelShell, 'data-fade-h-start', false);
      setToggleAttr(panelShell, 'data-fade-h-end', false);
      for (const t of targets) {
        setToggleAttr(t.shell, 'data-fade-top', false);
        setToggleAttr(t.shell, 'data-fade-bottom', false);
      }
      return;
    }
    startObserving();
    appliedMobileState = true;
    const h = readHorizontalFade(panel);
    const vList = targets.map((t) => ({ shell: t.shell, v: readVerticalFade(t.category) }));
    setToggleAttr(panelShell, 'data-fade-h-start', h.overflow && h.start);
    setToggleAttr(panelShell, 'data-fade-h-end', h.overflow && h.end);
    for (const snap of vList) {
      setToggleAttr(snap.shell, 'data-fade-top', snap.v.overflow && snap.v.top);
      setToggleAttr(snap.shell, 'data-fade-bottom', snap.v.overflow && snap.v.bottom);
    }
  };

  panel.addEventListener(
    'scroll',
    () => {
      if (isStacked()) {
        const h = readHorizontalFade(panel);
        setToggleAttr(panelShell, 'data-fade-h-start', h.overflow && h.start);
        setToggleAttr(panelShell, 'data-fade-h-end', h.overflow && h.end);
      }
    },
    { passive: true, signal },
  );

  for (const t of targets) {
    t.category.addEventListener(
      'scroll',
      () => {
        if (isStacked()) {
          const v = readVerticalFade(t.category);
          setToggleAttr(t.shell, 'data-fade-top', v.overflow && v.top);
          setToggleAttr(t.shell, 'data-fade-bottom', v.overflow && v.bottom);
        }
      },
      { passive: true, signal },
    );
  }

  mm.addEventListener('change', sync, { signal });
  if (isStacked()) queueMicrotask(sync);

  return { sync, disconnect };
}
