import type { AxisUpdateOptions } from './types';

export function createAxisDragPreviewScheduler(
  updateAxis: (next: number, opts?: AxisUpdateOptions) => void,
  requestFrame: (callback: FrameRequestCallback) => number,
  cancelFrame?: (handle: number) => void,
): {
  schedulePreview: (next: number) => void;
  commit: (next?: number) => void;
  cancel: () => void;
} {
  let frame = 0;
  let pending: number | null = null;

  const clearFrame = (): void => {
    if (frame && cancelFrame) cancelFrame(frame);
    frame = 0;
  };

  const flushPreview = (): void => {
    frame = 0;
    if (pending == null) return;
    const next = pending;
    pending = null;
    updateAxis(next, { syncPicker: false, dragPreview: true });
  };

  return {
    schedulePreview(next: number): void {
      pending = next;
      if (frame) return;
      frame = requestFrame(flushPreview);
    },
    commit(next?: number): void {
      if (typeof next === 'number' && Number.isFinite(next)) pending = next;
      const finalValue = pending;
      pending = null;
      clearFrame();
      if (finalValue == null) return;
      updateAxis(finalValue, { syncPicker: true, dragPreview: false });
    },
    cancel(): void {
      pending = null;
      clearFrame();
    },
  };
}
