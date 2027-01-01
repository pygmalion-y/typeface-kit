export const GLYPH_INSPECTOR_COMPACT_MAX_WIDTH = 767;

export const GLYPH_INSPECTOR_MOBILE_MQ = '(max-width: 767px)';

export const GLYPH_INSPECTOR_STACKED_MQ =
  '(max-width: 767px), ((min-width: 768px) and (max-width: 1024px) and (orientation: portrait))';

export function isGlyphInspectorCompactWidth(containerWidth: number, viewportMobileMatches: boolean): boolean {
  if (Number.isFinite(containerWidth) && containerWidth > 0) {
    return containerWidth <= GLYPH_INSPECTOR_COMPACT_MAX_WIDTH;
  }
  return viewportMobileMatches;
}

export function isGlyphInspectorStackedLayout(containerWidth: number, viewportStackedMatches: boolean): boolean {
  if (Number.isFinite(containerWidth) && containerWidth > 0 && containerWidth <= GLYPH_INSPECTOR_COMPACT_MAX_WIDTH) {
    return true;
  }
  return viewportStackedMatches;
}

export const GLYPH_INSPECTOR_SCROLL_FADE_LEEWAY_PX = 2;
export const GLYPH_INSPECTOR_SCROLL_OVERFLOW_EPSILON_PX = 1;
export const METRIC_GUIDE_DASH: readonly number[] = [2, 2];

export const GLYPH_INSPECTOR_TUNING = {
  verticalPaddingRatio: 0.2,
  verticalPaddingRatioCompact: 0.08,
  horizontalFitPaddingDesktop: 28,
  horizontalFitPaddingCompact: 18,
  horizontalReferenceEmRatio: 1.25,
  overflowEdgeFadeDesktop: 28,
  overflowEdgeFadeCompact: 18,
  metricBandAlpha: 0.65,
  metricBandConnectorAlpha: 0.25,
  metricValueFontPxMobileMin: 11,
  metricValueFontPxMobileMax: 13,
  metricValueMobileWidthFactor: 0.036,
  metricValueAlpha: 0.85,
  metricValueMinGap: 6,
  metricValueInnerPad: 3,
  metricValueOuterPad: 5,
  metricValueEdgePad: 6,
  staticGlyphBoundsCacheMax: 256,
  variablePathCacheMax: 512,
} as const;
