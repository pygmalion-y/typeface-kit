export const TOUCH_INTENT = {
  thresholdPx: 6,
  horizontalBiasPx: 3,
  earlyHorizontalMinPx: 4,
} as const;

export const MIN_DRAG_WIDTH_PX = 160;

export type CanvasGestureState =
  | { phase: 'idle' }
  | { phase: 'pending'; pointerId: number; startX: number; startY: number }
  | { phase: 'dragging'; pointerId: number; startX: number; startValue: number };

export type CanvasGestureEvent =
  | { type: 'down'; pointerId: number; pointerType: string; x: number; y: number; value: number }
  | { type: 'move'; pointerId: number; x: number; y: number; value: number; canvasWidth: number; range: number }
  | { type: 'end'; pointerId?: number };

export type CanvasGestureEffect =
  | { type: 'begin'; pointerId: number }
  | { type: 'preview'; value: number }
  | { type: 'abandon' }
  | { type: 'finish'; wasDragging: boolean };

export interface CanvasGestureResult {
  state: CanvasGestureState;
  effects: CanvasGestureEffect[];
}

export const IDLE_GESTURE: CanvasGestureState = { phase: 'idle' };

const result = (state: CanvasGestureState, ...effects: CanvasGestureEffect[]): CanvasGestureResult => ({
  state,
  effects,
});

export function reduceCanvasGesture(state: CanvasGestureState, event: CanvasGestureEvent): CanvasGestureResult {
  switch (event.type) {
    case 'down':
      if (event.pointerType === 'touch') {
        return result({ phase: 'pending', pointerId: event.pointerId, startX: event.x, startY: event.y });
      }
      return result(
        { phase: 'dragging', pointerId: event.pointerId, startX: event.x, startValue: event.value },
        { type: 'begin', pointerId: event.pointerId },
      );

    case 'move': {
      if (state.phase === 'idle' || event.pointerId !== state.pointerId) return result(state);
      if (state.phase === 'dragging') return result(state, preview(state, event));

      const dx = event.x - state.startX;
      const dy = event.y - state.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const clearlyHorizontal =
        absDx >= TOUCH_INTENT.earlyHorizontalMinPx && absDx > absDy + TOUCH_INTENT.horizontalBiasPx;
      const pastJitter = absDx >= TOUCH_INTENT.thresholdPx || absDy >= TOUCH_INTENT.thresholdPx;
      if (!clearlyHorizontal && !pastJitter) return result(state);
      if (!clearlyHorizontal && absDy >= absDx - TOUCH_INTENT.horizontalBiasPx) {
        return result(IDLE_GESTURE, { type: 'abandon' });
      }
      const dragging: CanvasGestureState = {
        phase: 'dragging',
        pointerId: state.pointerId,
        startX: event.x,
        startValue: event.value,
      };
      return result(dragging, { type: 'begin', pointerId: state.pointerId }, preview(dragging, event));
    }

    case 'end':
      if (state.phase !== 'idle' && event.pointerId != null && event.pointerId !== state.pointerId) {
        return result(state);
      }
      return result(IDLE_GESTURE, { type: 'finish', wasDragging: state.phase === 'dragging' });
  }
}

function preview(
  state: Extract<CanvasGestureState, { phase: 'dragging' }>,
  event: Extract<CanvasGestureEvent, { type: 'move' }>,
): CanvasGestureEffect {
  const width = Math.max(MIN_DRAG_WIDTH_PX, event.canvasWidth);
  return { type: 'preview', value: state.startValue + ((event.x - state.startX) / width) * event.range };
}
