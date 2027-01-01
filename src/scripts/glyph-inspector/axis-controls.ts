/**
 * Multi-axis variable font controls + horizontal canvas drag gesture for Glyph Inspector.
 */
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import { normalizeVariableAxes } from '../../lib/glyph-inspector-model';
import type { VariableAxisConfig } from '../../types/font-source';
import { syncRangeProgress } from '../ui/range-progress';
import { createAxisDragPreviewScheduler } from './axis-drag-scheduler';
import {
  IDLE_GESTURE,
  reduceCanvasGesture,
  type CanvasGestureEvent,
  type CanvasGestureState,
} from './canvas-gesture';
import type { AxisUpdateOptions, PickerOption, VariableFontConfig, VariableOtFont } from './types';

export function readPickerOptions(weightEl: HTMLElement | null): PickerOption[] {
  if (!weightEl) return [];
  return Array.from(weightEl.querySelectorAll<HTMLElement>('.tf-select-option'))
    .map((el) => {
      const value = el.dataset.value ?? '';
      if (!value) return null;
      const parsed = parseVariableFontStyleToken(value);
      const label = el.textContent?.trim() ?? value;
      return {
        value,
        label,
        weight: Number.parseInt(parsed.weight, 10) || 400,
        italic: parsed.italic,
      } satisfies PickerOption;
    })
    .filter((v): v is PickerOption => v != null);
}

export function nearestWeightTokenForAxis(
  options: readonly PickerOption[],
  axisWeight: number,
  italic: boolean,
): string | null {
  if (!options.length) return null;
  const pool = options.filter((o) => o.italic === italic);
  const source = pool.length ? pool : options;
  let best = source[0]!;
  let bestDist = Math.abs(axisWeight - best.weight);
  for (let i = 1; i < source.length; i += 1) {
    const dist = Math.abs(axisWeight - source[i]!.weight);
    if (dist < bestDist) {
      best = source[i]!;
      bestDist = dist;
    }
  }
  return best.value;
}

export function quantizeAxisValue(
  value: number,
  config: Pick<VariableAxisConfig, 'min' | 'max' | 'step' | 'dragStep'>,
  dragPreview: boolean,
): number {
  const rawStep = dragPreview ? (config.dragStep ?? 1) : (config.step ?? 1);
  const stepSize = rawStep > 0 ? rawStep : 1;
  const snapped = Math.round(value / stepSize) * stepSize;
  return Math.min(config.max, Math.max(config.min, snapped));
}

export interface AxisControlsBindingOptions {
  root: HTMLElement;
  canvasEl: HTMLCanvasElement;
  axisSlider: HTMLInputElement | null;
  axisValueEl: HTMLElement | null;
  extraAxisSliders?: HTMLInputElement[];
  variableFontConfig: VariableFontConfig | null;
  pickerOptions: readonly PickerOption[];
  getWeightToken: () => string;
  getCanvasWidth: () => number;
  onSyncWeightToken: (token: string) => void;
  onAxisChange: () => void;
  onScrubStart?: () => void;
  shouldSuppressCanvasDrag?: () => boolean;
  signal: AbortSignal;
}

export interface AxisControlsHandle {
  getValue(): number | null;
  getCoords(): Record<string, number> | null;
  setValue(next: number): void;
  setAxis(tag: string, value: number): boolean;
  setCoords(patch: Readonly<Record<string, number>>): boolean;
  isDragging(): boolean;
  isDragPreview(): boolean;
  clampToFont(font: VariableOtFont): void;
  syncFromWeightToken(token: string): void;
}

export function bindVariableAxisControls(opts: AxisControlsBindingOptions): AxisControlsHandle {
  const {
    root,
    canvasEl,
    axisSlider,
    axisValueEl,
    extraAxisSliders = [],
    variableFontConfig,
    pickerOptions,
    getWeightToken,
    getCanvasWidth,
    onSyncWeightToken,
    onAxisChange,
    onScrubStart,
    signal,
  } = opts;

  const allAxes: VariableAxisConfig[] = variableFontConfig ? normalizeVariableAxes(variableFontConfig) : [];
  const axisByTag = new Map(allAxes.map((a) => [a.tag, a]));
  const coords: Record<string, number> = {};
  for (const a of allAxes) coords[a.tag] = a.default;

  let selectedVariationValue = variableFontConfig?.default ?? null;
  let isDraggingAxis = false;
  let isRenderingDragPreview = false;
  let lastAxisUiValue = axisValueEl ? Number(axisValueEl.textContent) : Number.NaN;
  let setAxisValueImpl: ((next: number) => void) | null = null;

  const syncAxisUi = (val: number): void => {
    const roundedDisplay = Math.round(val);
    const label = String(roundedDisplay);
    if (axisSlider) {
      const nextStr = String(val);
      if (axisSlider.value !== nextStr) axisSlider.value = nextStr;
      syncRangeProgress(axisSlider);
      if (axisSlider.getAttribute('aria-valuetext') !== label) axisSlider.setAttribute('aria-valuetext', label);
    }
    if (axisValueEl && roundedDisplay !== lastAxisUiValue) {
      if (axisValueEl.textContent !== label) axisValueEl.textContent = label;
      lastAxisUiValue = roundedDisplay;
    }
  };

  syncRangeProgress(axisSlider);

  const extraSliderByTag = new Map<string, HTMLInputElement>();
  const extraReadoutByTag = new Map<string, HTMLElement | null>();
  for (const slider of extraAxisSliders) {
    const tag = slider.dataset.axisTag?.trim();
    if (!tag) continue;
    const cfg = axisByTag.get(tag);
    if (!cfg) continue;
    extraSliderByTag.set(tag, slider);
    syncRangeProgress(slider);
    const readout = root.querySelector<HTMLElement>(`[data-axis-output="${tag}"]`);
    extraReadoutByTag.set(tag, readout);
    slider.addEventListener(
      'input',
      () => {
        const raw = Number.parseFloat(slider.value);
        if (!Number.isFinite(raw)) return;
        const clamped = quantizeAxisValue(raw, cfg, false);
        coords[tag] = clamped;
        syncRangeProgress(slider);
        const label = String(Number(clamped.toFixed(2)));
        slider.setAttribute('aria-valuetext', label);
        if (readout) readout.textContent = label;
        onScrubStart?.();
        onAxisChange();
      },
      { signal },
    );
  }

  const applyPrimaryAxis = (next: number): void => {
    if (setAxisValueImpl) {
      setAxisValueImpl(next);
      return;
    }
    if (!variableFontConfig) return;
    const clamped = quantizeAxisValue(next, variableFontConfig, false);
    selectedVariationValue = clamped;
    coords[variableFontConfig.axis] = clamped;
    syncAxisUi(clamped);
    if (variableFontConfig.axis === 'wght') {
      root.style.setProperty('--tf-gi-weight', String(Math.round(clamped)));
    }
    onAxisChange();
  };

  const applyExtraAxis = (tag: string, next: number, emit = true): boolean => {
    const cfg = axisByTag.get(tag);
    if (!cfg || !Number.isFinite(next)) return false;
    const clamped = quantizeAxisValue(next, cfg, false);
    coords[tag] = clamped;
    const slider = extraSliderByTag.get(tag);
    const label = String(Number(clamped.toFixed(2)));
    if (slider) {
      const nextStr = String(clamped);
      if (slider.value !== nextStr) slider.value = nextStr;
      syncRangeProgress(slider);
      slider.setAttribute('aria-valuetext', label);
    }
    const readout = extraReadoutByTag.get(tag);
    if (readout) readout.textContent = label;
    if (emit) onAxisChange();
    return true;
  };

  if (variableFontConfig && axisSlider && axisValueEl) {
    const primaryCfg: VariableAxisConfig = axisByTag.get(variableFontConfig.axis) ?? {
      tag: variableFontConfig.axis,
      label: variableFontConfig.label,
      min: variableFontConfig.min,
      max: variableFontConfig.max,
      default: variableFontConfig.default,
      step: variableFontConfig.step,
      dragStep: variableFontConfig.dragStep,
    };

    const updateAxis = (next: number, updateOpts?: AxisUpdateOptions): void => {
      const syncPicker = updateOpts?.syncPicker !== false;
      const dragPreview = updateOpts?.dragPreview === true;
      isRenderingDragPreview = dragPreview;
      const clamped = quantizeAxisValue(next, primaryCfg, dragPreview);
      const changed = selectedVariationValue == null || Math.abs(clamped - selectedVariationValue) >= 0.0001;
      if (changed) {
        selectedVariationValue = clamped;
        coords[primaryCfg.tag] = clamped;
        syncAxisUi(clamped);
      }
      if (primaryCfg.tag === 'wght' && !dragPreview) {
        const wghtStr = String(Math.round(clamped));
        if (root.style.getPropertyValue('--tf-gi-weight') !== wghtStr) {
          root.style.setProperty('--tf-gi-weight', wghtStr);
        }
      }
      if (syncPicker) {
        const currentToken = getWeightToken();
        const { italic } = parseVariableFontStyleToken(currentToken);
        const nearest = nearestWeightTokenForAxis(pickerOptions, clamped, italic);
        if (nearest && nearest !== currentToken) onSyncWeightToken(nearest);
      }
      if (changed || !dragPreview) onAxisChange();
    };
    setAxisValueImpl = (next: number) => updateAxis(next, { syncPicker: true, dragPreview: false });

    const axisDragPreview = createAxisDragPreviewScheduler(
      updateAxis,
      window.requestAnimationFrame.bind(window),
      window.cancelAnimationFrame.bind(window),
    );
    signal.addEventListener('abort', () => axisDragPreview.cancel(), { once: true });

    let sliderDragging = false;
    let sliderPointerId: number | null = null;
    const sliderValue = (): number | null => {
      const v = Number.parseFloat(axisSlider.value);
      return Number.isFinite(v) ? v : null;
    };
    const commitSliderDrag = (): void => {
      if (!sliderDragging) return;
      const finalValue = sliderValue();
      sliderDragging = false;
      sliderPointerId = null;
      isDraggingAxis = false;
      isRenderingDragPreview = false;
      if (finalValue != null) axisDragPreview.commit(finalValue);
      else axisDragPreview.commit();
    };

    axisSlider.addEventListener(
      'input',
      () => {
        syncRangeProgress(axisSlider);
        const v = sliderValue();
        if (v == null) return;
        if (sliderDragging) axisDragPreview.schedulePreview(v);
        else updateAxis(v);
      },
      { signal },
    );
    axisSlider.addEventListener(
      'change',
      () => {
        const v = sliderValue();
        if (sliderDragging) commitSliderDrag();
        else if (v != null) updateAxis(v, { syncPicker: true, dragPreview: false });
      },
      { signal },
    );
    axisSlider.addEventListener(
      'pointerdown',
      (event: PointerEvent) => {
        sliderDragging = true;
        sliderPointerId = event.pointerId;
        isDraggingAxis = true;
        onScrubStart?.();
      },
      { signal },
    );
    const onSliderPointerEnd = (event: PointerEvent): void => {
      if (sliderPointerId != null && event.pointerId !== sliderPointerId) return;
      commitSliderDrag();
    };
    window.addEventListener('pointerup', onSliderPointerEnd, { signal });
    window.addEventListener('pointercancel', onSliderPointerEnd, { signal });

    let gesture: CanvasGestureState = IDLE_GESTURE;
    const dragRange = primaryCfg.max - primaryCfg.min;
    const currentAxisValue = (): number => selectedVariationValue ?? primaryCfg.default;

    const finishCanvasGesture = (wasDragging: boolean): void => {
      if (wasDragging) {
        axisDragPreview.commit();
        const currentToken = getWeightToken();
        const { italic } = parseVariableFontStyleToken(currentToken);
        const nearest = nearestWeightTokenForAxis(pickerOptions, currentAxisValue(), italic);
        if (nearest && nearest !== currentToken) onSyncWeightToken(nearest);
      }
      isDraggingAxis = false;
      isRenderingDragPreview = false;
      if (primaryCfg.tag === 'wght' && selectedVariationValue != null) {
        root.style.setProperty('--tf-gi-weight', String(Math.round(selectedVariationValue)));
      }
      if (selectedVariationValue != null) syncAxisUi(selectedVariationValue);
      onAxisChange();
    };

    const dispatchGesture = (event: CanvasGestureEvent): void => {
      const next = reduceCanvasGesture(gesture, event);
      gesture = next.state;
      for (const effect of next.effects) {
        switch (effect.type) {
          case 'begin':
            isDraggingAxis = true;
            onScrubStart?.();
            canvasEl.setPointerCapture(effect.pointerId);
            break;
          case 'preview':
            axisDragPreview.schedulePreview(effect.value);
            break;
          case 'abandon':
            isDraggingAxis = false;
            break;
          case 'finish':
            finishCanvasGesture(effect.wasDragging);
            break;
        }
      }
    };

    canvasEl.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (opts.shouldSuppressCanvasDrag?.()) return;
        dispatchGesture({
          type: 'down',
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          x: e.clientX,
          y: e.clientY,
          value: currentAxisValue(),
        });
      },
      { signal },
    );
    canvasEl.addEventListener(
      'pointermove',
      (e: PointerEvent) =>
        dispatchGesture({
          type: 'move',
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          value: currentAxisValue(),
          canvasWidth: getCanvasWidth(),
          range: dragRange,
        }),
      { passive: true, signal },
    );
    const endGesture = (e: PointerEvent): void => dispatchGesture({ type: 'end', pointerId: e.pointerId });
    canvasEl.addEventListener('pointerup', endGesture, { signal });
    canvasEl.addEventListener('pointercancel', endGesture, { signal });
  }

  return {
    getValue: () => selectedVariationValue,
    getCoords: () => (variableFontConfig ? { ...coords } : null),
    setValue: applyPrimaryAxis,
    setAxis(tag: string, value: number): boolean {
      if (!variableFontConfig || !Number.isFinite(value)) return false;
      if (tag === variableFontConfig.axis) {
        applyPrimaryAxis(value);
        return true;
      }
      return applyExtraAxis(tag, value, true);
    },
    setCoords(patch: Readonly<Record<string, number>>): boolean {
      if (!variableFontConfig) return false;
      let changed = false;
      let primaryNext: number | null = null;
      for (const [tag, value] of Object.entries(patch)) {
        if (!Number.isFinite(value)) continue;
        if (tag === variableFontConfig.axis) {
          primaryNext = value;
          changed = true;
        } else if (applyExtraAxis(tag, value, false)) {
          changed = true;
        }
      }
      if (primaryNext !== null) {
        applyPrimaryAxis(primaryNext);
      } else if (changed) {
        onAxisChange();
      }
      return changed;
    },
    isDragging: () => isDraggingAxis,
    isDragPreview: () => isRenderingDragPreview,
    clampToFont(font: VariableOtFont): void {
      if (!variableFontConfig || selectedVariationValue == null) return;
      const fvarAxes = font.tables?.fvar?.axes;
      if (!fvarAxes) return;
      for (const fvarAxis of fvarAxes) {
        if (fvarAxis.tag in coords) {
          coords[fvarAxis.tag] = Math.min(fvarAxis.maxValue, Math.max(fvarAxis.minValue, coords[fvarAxis.tag]!));
        }
      }
      const primary = fvarAxes.find((a) => a.tag === variableFontConfig.axis);
      if (!primary) return;
      const clamped = Math.min(primary.maxValue, Math.max(primary.minValue, selectedVariationValue));
      if (Math.abs(clamped - selectedVariationValue) >= 0.0001) {
        selectedVariationValue = clamped;
        coords[primary.tag] = clamped;
        syncAxisUi(clamped);
        if (primary.tag === 'wght') root.style.setProperty('--tf-gi-weight', String(Math.round(clamped)));
      }
    },
    syncFromWeightToken(token: string): void {
      if (!variableFontConfig) return;
      const { weight } = parseVariableFontStyleToken(token);
      const parsedWeight = Number.parseInt(weight, 10);
      if (!Number.isFinite(parsedWeight)) return;
      const clamped = Math.min(variableFontConfig.max, Math.max(variableFontConfig.min, parsedWeight));
      selectedVariationValue = clamped;
      coords[variableFontConfig.axis] = clamped;
      syncAxisUi(clamped);
    },
  };
}
