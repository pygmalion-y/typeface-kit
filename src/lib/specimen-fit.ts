/**
 * Pure solver for auto-scaling word-mode specimens to fill their inline container.
 */

export interface FitParams {
  target: number;
  minScale: number;
  maxScale: number;
  tolerance: number;
  maxIterations: number;
}

export interface FitState {
  scale: number;
  best: number | null;
  iteration: number;
}

export const DEFAULT_FIT_TOLERANCE = 0.35;
export const DEFAULT_FIT_MAX_ITERATIONS = 5;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function initialFitState(naturalWidth: number, params: FitParams): FitState | null {
  if (!(naturalWidth > 0) || !(params.target > 0)) return null;
  return {
    scale: clamp(params.target / naturalWidth, params.minScale, params.maxScale),
    best: null,
    iteration: 0,
  };
}

export function fitStateFromScale(scale: number, params: FitParams): FitState {
  return { scale: clamp(scale, params.minScale, params.maxScale), best: null, iteration: 0 };
}

export function stepFit(state: FitState, measuredWidth: number, params: FitParams): { done: boolean; state: FitState } {
  const iteration = state.iteration + 1;
  const fits = measuredWidth <= params.target + params.tolerance;
  const best = fits && (state.best === null || state.scale > state.best) ? state.scale : state.best;
  const tight = Math.abs(measuredWidth - params.target) <= params.tolerance;
  const pinned = (fits && state.scale >= params.maxScale) || (!fits && state.scale <= params.minScale);

  if (!(measuredWidth > 0) || tight || pinned) {
    return { done: true, state: { scale: state.scale, best, iteration } };
  }

  const next = clamp(state.scale * (params.target / measuredWidth), params.minScale, params.maxScale);
  if (iteration >= params.maxIterations || next === state.scale) {
    return { done: true, state: { scale: best ?? next, best, iteration } };
  }
  return { done: false, state: { scale: next, best, iteration } };
}

export function solveFitScale(
  naturalWidth: number,
  measureWidthAt: (scale: number) => number,
  params: FitParams,
): number {
  let state = initialFitState(naturalWidth, params);
  if (!state) return 1;
  for (;;) {
    const step = stepFit(state, measureWidthAt(state.scale), params);
    state = step.state;
    if (step.done) return state.scale;
  }
}
