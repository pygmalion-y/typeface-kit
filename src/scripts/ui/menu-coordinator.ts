/**
 * Single active floating-menu coordinator shared by kit dropdown selects and OpenType panels.
 */

export interface CoordinatedMenu {
  close(): void;
  contains(node: Node): boolean;
  focusTrigger(): void;
  getPanel?(): HTMLElement | null;
}

const SCROLL_EPSILON = 2;

export function updatePanelScrollCues(panel: HTMLElement | null | undefined): void {
  if (!panel || !panel.dataset) return;
  const maxScroll = panel.scrollHeight - panel.clientHeight;
  const scrollable = maxScroll > SCROLL_EPSILON;
  panel.dataset.scrollable = scrollable ? 'true' : 'false';
  if (!scrollable) {
    panel.dataset.scrollTop = 'false';
    panel.dataset.scrollBottom = 'false';
    return;
  }
  panel.dataset.scrollTop = panel.scrollTop > SCROLL_EPSILON ? 'true' : 'false';
  panel.dataset.scrollBottom = panel.scrollTop < maxScroll - SCROLL_EPSILON ? 'true' : 'false';
}

let activeMenu: CoordinatedMenu | null = null;
let docListenersAc: AbortController | null = null;
let panelListenersAc: AbortController | null = null;

function onDocInteract(event: Event): void {
  const target = event.target;
  if (!target || typeof target !== 'object') return;
  if (typeof Node !== 'undefined' && !(target instanceof Node)) return;
  const path = typeof event.composedPath === 'function' ? event.composedPath() : undefined;
  closeActiveMenuOutside(target as Node, path);
}

function onDocKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && !event.defaultPrevented && closeActiveMenuFromKeyboard()) {
    event.preventDefault();
  }
}

function syncPanelListeners(): void {
  panelListenersAc?.abort();
  panelListenersAc = null;
  const panel = activeMenu?.getPanel?.() ?? null;
  if (!panel) return;
  updatePanelScrollCues(panel);
  const ac = new AbortController();
  const { signal } = ac;
  const sync = () => updatePanelScrollCues(panel);
  panel.addEventListener?.('scroll', sync, { passive: true, signal });
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', sync, { passive: true, signal });
  }
  panelListenersAc = ac;
}

function syncDocumentListeners(): void {
  if (typeof document === 'undefined') return;
  if (activeMenu !== null) {
    if (docListenersAc) return;
    const ac = new AbortController();
    const { signal } = ac;
    const options = { capture: true, signal } as const;
    document.addEventListener('pointerdown', onDocInteract, options);
    document.addEventListener('focusin', onDocInteract, options);
    document.addEventListener('keydown', onDocKeydown, { signal });
    docListenersAc = ac;
  } else if (docListenersAc) {
    docListenersAc.abort();
    docListenersAc = null;
  }
}

export function activateMenu(menu: CoordinatedMenu): void {
  if (activeMenu === menu) return;
  const previous = activeMenu;
  activeMenu = null;
  previous?.close();
  activeMenu = menu;
  syncDocumentListeners();
  syncPanelListeners();
}

export function deactivateMenu(menu: CoordinatedMenu): void {
  if (activeMenu === menu) activeMenu = null;
  syncDocumentListeners();
  syncPanelListeners();
}

export function getActiveMenu(): CoordinatedMenu | null {
  return activeMenu;
}

export function closeActiveMenuOutside(target: Node, composedPath?: readonly EventTarget[]): void {
  if (activeMenu) {
    const inside =
      (composedPath &&
        composedPath.some((node) => typeof Node !== 'undefined' && node instanceof Node && activeMenu!.contains(node))) ||
      activeMenu.contains(target);
    if (!inside) activeMenu.close();
  }
  syncDocumentListeners();
  syncPanelListeners();
}

export function closeActiveMenuFromKeyboard(): boolean {
  const menu = activeMenu;
  if (!menu) return false;
  menu.close();
  menu.focusTrigger();
  syncDocumentListeners();
  syncPanelListeners();
  return true;
}

export function scrollOptionIntoPanel(panel: HTMLElement, option: HTMLElement | null): void {
  if (!option || panel.scrollHeight <= panel.clientHeight) {
    updatePanelScrollCues(panel);
    return;
  }
  const top = option.offsetParent === panel ? option.offsetTop : option.offsetTop - panel.offsetTop;
  const bottom = top + option.offsetHeight;
  if (top < panel.scrollTop) {
    panel.scrollTop = top;
  } else if (bottom > panel.scrollTop + panel.clientHeight) {
    panel.scrollTop = bottom - panel.clientHeight;
  }
  updatePanelScrollCues(panel);
}
