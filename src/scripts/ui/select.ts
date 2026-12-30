/**
 * Self-contained single-select dropdown controller compatible with both MPA and Astro View Transitions.
 */
import { SELECT_KEYS } from '../../lib/listbox-keys';
import { bindListboxKeys } from './listbox';
import { activateMenu, deactivateMenu, scrollOptionIntoPanel, type CoordinatedMenu } from './menu-coordinator';

const SELECT_UNOWNED = '.tf-select:not([data-ss-skip="1"]):not([data-select-lazy="1"])';
const OPTION = '.tf-select-option';
const TRIGGER = 'button.tf-select-trigger';

export interface InitKitSelectOptions {
  prepare?: () => void;
  initialValue?: string;
}

export function initKitSelect(sel: HTMLElement, opts?: InitKitSelectOptions): () => void {
  const trigger = sel.querySelector<HTMLButtonElement>(TRIGGER);
  const dropdown = sel.querySelector<HTMLElement>('.tf-select-dropdown');
  const valueEl = sel.querySelector<HTMLElement>('.tf-select-value');
  if (!trigger || !dropdown || !valueEl) return () => {};

  const ac = new AbortController();
  const { signal } = ac;
  const purpose = sel.dataset.selectPurpose?.trim() ?? '';
  sel.dataset.ssInit = '1';
  dropdown.inert = true;

  let hydrated = !opts?.prepare;
  let currentValue = opts?.initialValue;

  const options = () => Array.from(dropdown.querySelectorAll<HTMLButtonElement>(OPTION));
  const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';

  const syncOptionTabIndex = (open: boolean, activeOption?: HTMLButtonElement | null) => {
    const list = options();
    if (!open) {
      for (const option of list) option.tabIndex = -1;
      return;
    }
    const target = activeOption ?? list.find((o) => o.getAttribute('aria-selected') === 'true') ?? list[0] ?? null;
    for (const option of list) option.tabIndex = option === target ? 0 : -1;
  };

  const updateAccessibleName = () => {
    if (!purpose) return;
    const sep =
      sel.ownerDocument?.documentElement?.lang?.toLowerCase().startsWith('zh') ? '：' : ': ';
    trigger.setAttribute('aria-label', `${purpose}${sep}${valueEl.textContent?.trim() ?? ''}`);
  };

  const ensureHydrated = () => {
    if (hydrated) return;
    hydrated = true;
    opts?.prepare?.();
    if (currentValue !== undefined) {
      const match = options().find((candidate) => candidate.dataset.value === currentValue);
      for (const other of options()) other.setAttribute('aria-selected', other === match ? 'true' : 'false');
    }
  };

  const menuHandle: CoordinatedMenu = {
    close: () => {
      deactivateMenu(menuHandle);
      syncOptionTabIndex(false);
      dropdown.inert = true;
      if (trigger.getAttribute('aria-expanded') !== 'false') {
        trigger.setAttribute('aria-expanded', 'false');
      }
    },
    contains: (node: Node) => sel.contains(node),
    focusTrigger: () => trigger.focus(),
    getPanel: () => dropdown,
  };

  const close = () => menuHandle.close();

  const open = () => {
    if (isOpen()) return;
    ensureHydrated();
    activateMenu(menuHandle);
    dropdown.inert = false;
    syncOptionTabIndex(true);
    trigger.setAttribute('aria-expanded', 'true');
    scrollOptionIntoPanel(dropdown, dropdown.querySelector<HTMLElement>(`${OPTION}[aria-selected="true"]`));
  };

  const applySelection = (option: HTMLButtonElement) => {
    currentValue = option.dataset.value;
    for (const other of options()) other.setAttribute('aria-selected', other === option ? 'true' : 'false');
    valueEl.textContent = option.textContent?.trim() ?? '';
    updateAccessibleName();
    if (isOpen()) syncOptionTabIndex(true, option);
  };

  sel.addEventListener(
    'select-set',
    (event) => {
      const value = (event as CustomEvent<{ value?: string }>).detail?.value;
      if (!hydrated) ensureHydrated();
      const option = options().find((candidate) => candidate.dataset.value === value);
      if (option) applySelection(option);
    },
    { signal },
  );

  syncOptionTabIndex(false);
  updateAccessibleName();

  trigger.addEventListener(
    'click',
    () => {
      if (isOpen()) close();
      else open();
    },
    { signal },
  );

  dropdown.addEventListener(
    'focusin',
    (event) => {
      if (!isOpen()) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const option = target.closest<HTMLButtonElement>(OPTION);
      if (option && dropdown.contains(option)) syncOptionTabIndex(true, option);
    },
    { signal },
  );

  bindListboxKeys({
    trigger,
    panel: dropdown,
    options,
    selectedIndex: () => options().findIndex((option) => option.getAttribute('aria-selected') === 'true'),
    isOpen,
    open,
    close,
    policy: SELECT_KEYS,
    signal,
  });

  dropdown.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const option = target.closest<HTMLButtonElement>(OPTION);
      if (!option || !dropdown.contains(option)) return;
      applySelection(option);
      close();
      trigger.focus();
      sel.dispatchEvent(
        new CustomEvent('select-change', { detail: { value: option.dataset.value }, bubbles: true, composed: true }),
      );
    },
    { signal },
  );

  return () => {
    ac.abort();
    close();
    delete sel.dataset.ssInit;
  };
}

let mountedLifecycle = false;
const cleanups = new Map<HTMLElement, () => void>();

function scanAndMount(): void {
  for (const [el, cleanup] of [...cleanups.entries()]) {
    if (!el.isConnected) {
      cleanup();
      cleanups.delete(el);
    }
  }
  for (const el of document.querySelectorAll<HTMLElement>(SELECT_UNOWNED)) {
    if (el.dataset.ssInit === '1' || cleanups.has(el)) continue;
    cleanups.set(el, initKitSelect(el));
  }
}

export function mountKitDropdownSelects(): void {
  if (typeof document === 'undefined') return;
  scanAndMount();
  if (mountedLifecycle) return;
  mountedLifecycle = true;
  document.addEventListener('astro:page-load', scanAndMount);
  document.addEventListener('DOMContentLoaded', scanAndMount, { once: true });
}
