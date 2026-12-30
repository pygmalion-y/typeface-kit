export type GridNavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

export interface GridPosition {
  group: number;
  index: number;
}

export const GRID_NAV_KEYS: readonly GridNavKey[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
];

export function isGridNavKey(key: string): key is GridNavKey {
  return (GRID_NAV_KEYS as readonly string[]).includes(key);
}

export function nextGridPosition(
  key: GridNavKey,
  pos: GridPosition,
  groupSizes: readonly number[],
  columns: number,
): GridPosition | null {
  const size = groupSizes[pos.group] ?? 0;
  if (size === 0) return null;
  const cols = Math.max(1, Math.floor(columns));
  const lastRowStart = (n: number) => Math.floor((n - 1) / cols) * cols;
  const prevGroup = pos.group - 1;
  const nextGroup = pos.group + 1;

  switch (key) {
    case 'Home':
      return { group: pos.group, index: 0 };
    case 'End':
      return { group: pos.group, index: size - 1 };
    case 'ArrowLeft':
      if (pos.index > 0) return { group: pos.group, index: pos.index - 1 };
      return prevGroup >= 0 && groupSizes[prevGroup]! > 0 ? { group: prevGroup, index: groupSizes[prevGroup]! - 1 } : null;
    case 'ArrowRight':
      if (pos.index < size - 1) return { group: pos.group, index: pos.index + 1 };
      return nextGroup < groupSizes.length && groupSizes[nextGroup]! > 0 ? { group: nextGroup, index: 0 } : null;
    case 'ArrowDown': {
      if (pos.index + cols < size) return { group: pos.group, index: pos.index + cols };
      if (pos.index < lastRowStart(size)) return { group: pos.group, index: size - 1 };
      if (nextGroup >= groupSizes.length || groupSizes[nextGroup]! === 0) return null;
      return { group: nextGroup, index: Math.min(pos.index % cols, groupSizes[nextGroup]! - 1) };
    }
    case 'ArrowUp': {
      if (pos.index - cols >= 0) return { group: pos.group, index: pos.index - cols };
      if (prevGroup < 0 || groupSizes[prevGroup]! === 0) return null;
      const n = groupSizes[prevGroup]!;
      return { group: prevGroup, index: Math.min(lastRowStart(n) + (pos.index % cols), n - 1) };
    }
    case 'PageDown':
      if (nextGroup < groupSizes.length && groupSizes[nextGroup]! > 0) return { group: nextGroup, index: 0 };
      return { group: pos.group, index: size - 1 };
    case 'PageUp':
      if (prevGroup >= 0 && groupSizes[prevGroup]! > 0) return { group: prevGroup, index: 0 };
      return { group: pos.group, index: 0 };
  }
}
