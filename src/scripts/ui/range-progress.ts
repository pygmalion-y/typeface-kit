/**
 * Keeps `--tf-range-progress` (0%–100%) synced on `<input type="range">` elements
 * so the CSS slider track renders a filled active range with zero dependencies.
 */
export function syncRangeProgress(input: HTMLInputElement | null | undefined): void {
  if (!input) return;
  const min = Number.parseFloat(input.min);
  const max = Number.parseFloat(input.max);
  const val = Number.parseFloat(input.value);
  const lo = Number.isFinite(min) ? min : 0;
  const hi = Number.isFinite(max) ? max : 100;
  const cur = Number.isFinite(val) ? val : lo;
  const pct = hi > lo ? Math.min(100, Math.max(0, ((cur - lo) / (hi - lo)) * 100)) : 0;
  const next = `${Number(pct.toFixed(2))}%`;
  if (input.style.getPropertyValue('--tf-range-progress') !== next) {
    input.style.setProperty('--tf-range-progress', next);
  }
}
