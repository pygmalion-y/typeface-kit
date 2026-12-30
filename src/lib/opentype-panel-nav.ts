/**
 * Pure geometry helpers for OpenType panel 2D arrow-key navigation and viewport-aware placement.
 */

export interface RectLike {
  left: number;
  top: number;
  height: number;
}

const COLUMN_EPSILON_PX = 8;
const MIN_PANEL_HEIGHT_PX = 160;

export function findAdjacentColumnIndex(
  rects: readonly RectLike[],
  currentIndex: number,
  direction: 'left' | 'right',
): number {
  const current = rects[currentIndex];
  if (!current) return -1;
  const currentMidY = current.top + current.height / 2;

  let bestIndex = -1;
  let bestVerticalDist = Number.POSITIVE_INFINITY;
  let bestHorizontalDist = Number.POSITIVE_INFINITY;

  for (let i = 0; i < rects.length; i += 1) {
    if (i === currentIndex) continue;
    const candidate = rects[i]!;
    const horizontalDelta = candidate.left - current.left;
    const inDirection =
      direction === 'right' ? horizontalDelta > COLUMN_EPSILON_PX : horizontalDelta < -COLUMN_EPSILON_PX;
    if (!inDirection) continue;

    const candidateMidY = candidate.top + candidate.height / 2;
    const verticalDist = Math.abs(candidateMidY - currentMidY);
    const horizontalDist = Math.abs(horizontalDelta);
    if (
      verticalDist < bestVerticalDist ||
      (verticalDist === bestVerticalDist && horizontalDist < bestHorizontalDist)
    ) {
      bestIndex = i;
      bestVerticalDist = verticalDist;
      bestHorizontalDist = horizontalDist;
    }
  }

  return bestIndex;
}

export function computePanelPlacement(input: {
  triggerTop: number;
  triggerBottom: number;
  panelHeight: number;
  viewportHeight: number;
  offsetPx?: number;
  marginPx?: number;
}): { placement: 'top' | 'bottom'; maxHeightPx: number } {
  const offset = input.offsetPx ?? 6;
  const margin = input.marginPx ?? 12;
  const spaceBelow = input.viewportHeight - input.triggerBottom - offset - margin;
  const spaceAbove = input.triggerTop - offset - margin;
  const flipTop = spaceBelow < input.panelHeight && spaceAbove > spaceBelow;
  const available = flipTop ? spaceAbove : spaceBelow;
  return {
    placement: flipTop ? 'top' : 'bottom',
    maxHeightPx: Math.max(MIN_PANEL_HEIGHT_PX, Math.floor(available)),
  };
}
