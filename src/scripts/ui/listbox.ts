import {
  findTypeaheadOptionIndex,
  resolveFocusTarget,
  resolveOptionKey,
  resolveTriggerKey,
  type ListboxKeyPolicy,
} from '../../lib/listbox-keys';

export interface ListboxKeyBinding {
  trigger: HTMLElement;
  panel: HTMLElement;
  options: () => HTMLElement[];
  selectedIndex: () => number;
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  policy: ListboxKeyPolicy;
  signal?: AbortSignal;
}

const TYPEAHEAD_RESET_MS = 500;

export function bindListboxKeys(binding: ListboxKeyBinding): void {
  const { trigger, panel, options, selectedIndex, isOpen, open, close, policy, signal } = binding;
  let typeaheadQuery = '';
  let typeaheadTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTypeahead = () => {
    typeaheadQuery = '';
    if (typeaheadTimer !== null) {
      clearTimeout(typeaheadTimer);
      typeaheadTimer = null;
    }
  };
  signal?.addEventListener('abort', clearTypeahead, { once: true });

  trigger.addEventListener(
    'keydown',
    (event) => {
      const action = resolveTriggerKey(event.key, isOpen(), policy);
      if (!action) return;
      event.preventDefault();
      if (action.type === 'close') {
        close();
        return;
      }
      open();
      const list = options();
      list[resolveFocusTarget(action.focus, list.length, selectedIndex())]?.focus();
    },
    { signal },
  );

  panel.addEventListener(
    'keydown',
    (event) => {
      const list = options();
      const rootNode = panel.getRootNode?.();
      const active =
        rootNode instanceof Document || (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot)
          ? rootNode.activeElement
          : (panel.ownerDocument?.activeElement ?? null);
      const index = active instanceof HTMLElement ? list.indexOf(active) : -1;
      const action = resolveOptionKey(event.key, index, list.length, policy);
      if (action) {
        clearTypeahead();
        if (action.preventDefault) event.preventDefault();
        switch (action.type) {
          case 'focus':
            list[action.index]?.focus();
            break;
          case 'focus-trigger':
            trigger.focus();
            break;
          case 'close':
            close();
            if (action.refocusTrigger) trigger.focus();
            break;
          case 'activate':
            list[index]?.click();
            break;
        }
        return;
      }

      if (
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        index >= 0 &&
        (event.key === 'ArrowRight' || event.key === 'ArrowLeft')
      ) {
        const groups = Array.from(panel.querySelectorAll<HTMLElement>('[role="group"]'));
        if (groups.length >= 2) {
          const currentGroupIdx = groups.findIndex((g) => g.contains(active as Node));
          if (currentGroupIdx >= 0) {
            const nextGroupIdx = event.key === 'ArrowRight' ? currentGroupIdx + 1 : currentGroupIdx - 1;
            if (nextGroupIdx >= 0 && nextGroupIdx < groups.length) {
              const currentOptions = list.filter((el) => groups[currentGroupIdx]!.contains(el));
              const rowIdx = currentOptions.indexOf(active as HTMLElement);
              const targetOptions = list.filter((el) => groups[nextGroupIdx]!.contains(el));
              if (rowIdx >= 0 && targetOptions.length > 0) {
                event.preventDefault();
                clearTypeahead();
                targetOptions[Math.min(rowIdx, targetOptions.length - 1)]?.focus();
                return;
              }
            }
          }
        }
      }

      if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        typeaheadQuery += event.key;
        if (typeaheadTimer !== null) clearTimeout(typeaheadTimer);
        typeaheadTimer = setTimeout(clearTypeahead, TYPEAHEAD_RESET_MS);
        const matchIdx = findTypeaheadOptionIndex(
          list.map((el) => el.textContent ?? ''),
          typeaheadQuery,
          index,
        );
        if (matchIdx >= 0) {
          event.preventDefault();
          list[matchIdx]?.focus();
        }
      }
    },
    { signal },
  );
}
