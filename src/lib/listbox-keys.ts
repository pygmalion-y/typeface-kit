/**
 * Pure keyboard policy for single-select listbox menus.
 */

export interface ListboxKeyPolicy {
  wrap: boolean;
  triggerActivates: boolean;
  arrowUpFromTrigger: 'last' | 'before-selected';
  optionActivates: boolean;
  tabCloses: boolean;
  escapeCloses: boolean;
}

export const SELECT_KEYS: ListboxKeyPolicy = {
  wrap: false,
  triggerActivates: true,
  arrowUpFromTrigger: 'before-selected',
  optionActivates: false,
  tabCloses: false,
  escapeCloses: true,
};

export type FocusTarget = 'selected' | 'before-selected' | 'last';

export type TriggerAction =
  | { type: 'open'; focus: FocusTarget; preventDefault: true }
  | { type: 'close'; preventDefault: true }
  | null;

export type OptionAction =
  | { type: 'focus'; index: number; preventDefault: true }
  | { type: 'focus-trigger'; preventDefault: true }
  | { type: 'close'; refocusTrigger: boolean; preventDefault: boolean }
  | { type: 'activate'; preventDefault: true }
  | null;

export function resolveTriggerKey(key: string, open: boolean, policy: ListboxKeyPolicy): TriggerAction {
  switch (key) {
    case 'ArrowDown':
      return { type: 'open', focus: 'selected', preventDefault: true };
    case 'ArrowUp':
      return { type: 'open', focus: policy.arrowUpFromTrigger, preventDefault: true };
    case 'Enter':
    case ' ':
      if (!policy.triggerActivates) return null;
      return open
        ? { type: 'close', preventDefault: true }
        : { type: 'open', focus: 'selected', preventDefault: true };
    case 'Escape':
      return open && policy.escapeCloses ? { type: 'close', preventDefault: true } : null;
    default:
      return null;
  }
}

export function resolveFocusTarget(target: FocusTarget, count: number, selectedIndex: number): number {
  if (count <= 0) return -1;
  switch (target) {
    case 'last':
      return count - 1;
    case 'before-selected':
      return selectedIndex >= 1 ? selectedIndex - 1 : count - 1;
    case 'selected':
      return selectedIndex >= 0 ? selectedIndex : 0;
  }
}

export function resolveOptionKey(key: string, index: number, count: number, policy: ListboxKeyPolicy): OptionAction {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case 'ArrowDown':
      if (index < 0) return { type: 'focus', index: 0, preventDefault: true };
      if (index < last) return { type: 'focus', index: index + 1, preventDefault: true };
      return { type: 'focus', index: policy.wrap ? 0 : last, preventDefault: true };
    case 'ArrowUp':
      if (index < 0) return null;
      if (index > 0) return { type: 'focus', index: index - 1, preventDefault: true };
      return policy.wrap
        ? { type: 'focus', index: last, preventDefault: true }
        : { type: 'focus-trigger', preventDefault: true };
    case 'Home':
      return { type: 'focus', index: 0, preventDefault: true };
    case 'End':
      return { type: 'focus', index: last, preventDefault: true };
    case 'Escape':
      return policy.escapeCloses ? { type: 'close', refocusTrigger: true, preventDefault: true } : null;
    case 'Enter':
    case ' ':
      return policy.optionActivates ? { type: 'activate', preventDefault: true } : null;
    case 'Tab':
      return policy.tabCloses ? { type: 'close', refocusTrigger: false, preventDefault: false } : null;
    default:
      return null;
  }
}

export function findTypeaheadOptionIndex(
  labels: readonly string[],
  query: string,
  startIndex: number,
): number {
  const q = query.trim().toLowerCase();
  if (!q || labels.length === 0) return -1;
  const n = labels.length;
  const start = startIndex >= 0 ? (startIndex + 1) % n : 0;
  for (let offset = 0; offset < n; offset += 1) {
    const idx = (start + offset) % n;
    if (labels[idx]!.trim().toLowerCase().startsWith(q)) return idx;
  }
  if (q.length > 1 && startIndex >= 0 && startIndex < n && labels[startIndex]!.trim().toLowerCase().startsWith(q)) {
    return startIndex;
  }
  return -1;
}
