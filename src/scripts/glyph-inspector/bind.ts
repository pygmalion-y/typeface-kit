/**
 * Controller for one `<glyph-inspector>` custom element.
 * Supports three outline transports:
 * - `direct` (protection OFF): lazy-imports `opentype.js` via `createDirectFontTransport`.
 * - `prebaked-json` (protection ON, static): reads embedded/fetched outline JSON (zero font binary).
 * - `endpoint` (protection ON, dynamic): fetches single-glyph outlines from Worker/SSR endpoint.
 */
import { parseVariableFontStyleToken } from '../../lib/font-weight-token';
import { formatGlyphCopyValue, type GlyphCopyFormat } from '../../lib/glyph-copy';
import { matchesGlyphSearch } from '../../lib/glyph-search';
import { computeGlyphSvgBox, opentypeCommandsToSvgD } from '../../lib/glyph-svg-path';
import { formatGlyphMeta, unicodeTagText } from '../../lib/unicode-tag';
import type { FontNamedInstance } from '../../types/font-source';
import { DEFAULT_GLYPH_INSPECTOR_LABELS, formatTemplate } from '../../types/labels';
import { emitKitEvent, type GlyphInspectorSelectOptions, type GlyphInspectorStateSnapshot } from '../../types/events';
import { initKitSelect } from '../ui/select';
import type { PrebakedGlyphOutlinesPayload, ProtectionMode } from '../../types/protection';
import { bindVariableAxisControls, readPickerOptions } from './axis-controls';
import { clearMetricLabels, ensureMetricLabelCache, updateMetricLabels } from './canvas-draw';
import {
  GLYPH_INSPECTOR_MOBILE_MQ,
  GLYPH_INSPECTOR_STACKED_MQ,
  isGlyphInspectorCompactWidth,
  isGlyphInspectorStackedLayout,
} from './constants';
import {
  createDirectFontTransport,
  createEndpointOutlineTransport,
  createPrebakedJsonTransport,
  type GlyphDrawable,
  type GlyphOutlineTransport,
} from './glyph-source';
import { isGridNavKey, nextGridPosition } from './grid-nav';
import {
  clampCanvasViewport,
  findNearestGlyphNode,
  GLYPH_CANVAS_MAX_ZOOM,
  zoomViewportAroundPoint,
  type CanvasViewport,
  type HoveredGlyphNode,
} from './outline-geometry';
import {
  computeGlyphOriginX,
  renderGlyphCanvas,
  type CanvasLayout,
  type FontMetrics,
} from './renderer';
import { attachGlyphInspectorMobileScrollFades } from './scroll-fades';
import {
  getInspectorGrids,
  initialGlyphSelection,
  parseGlyphVariants,
  readGlyphSelection,
  type GlyphSelection,
} from './selection';
import type { MetricLabelEntry, VariableFontConfig, VariableOtFont } from './types';

const COPY_FEEDBACK_MS = 1200;
const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8] as const;

interface InspectorRuntimeLabels {
  loading: string;
  loadError: string;
  copied: string;
  variantJumpAction: string;
  canvasAriaTemplate: string;
  instanceCustom: string;
  nodeCorner: string;
  nodeSmooth: string;
  nodeHandle: string;
  metrics: {
    ascender: string;
    capHeight: string;
    xHeight: string;
    baseline: string;
    descender: string;
  };
}

function parseJsonObject<T>(raw: string | undefined | null): T | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function parseVariableConfigAttr(raw: string | undefined): VariableFontConfig | null {
  const parsed = parseJsonObject<Partial<VariableFontConfig>>(raw);
  if (
    !parsed ||
    typeof parsed.axis !== 'string' ||
    typeof parsed.min !== 'number' ||
    typeof parsed.max !== 'number' ||
    typeof parsed.default !== 'number' ||
    typeof parsed.step !== 'number'
  ) {
    return null;
  }
  return {
    ...(typeof parsed.url === 'string' ? { url: parsed.url } : {}),
    ...(typeof parsed.italicUrl === 'string' ? { italicUrl: parsed.italicUrl } : {}),
    ...(typeof parsed.faceId === 'string' ? { faceId: parsed.faceId } : {}),
    ...(typeof parsed.italicFaceId === 'string' ? { italicFaceId: parsed.italicFaceId } : {}),
    axis: parsed.axis,
    min: parsed.min,
    max: parsed.max,
    default: parsed.default,
    step: parsed.step,
    dragStep: typeof parsed.dragStep === 'number' && parsed.dragStep > 0 ? parsed.dragStep : 1,
    label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label : parsed.axis.toUpperCase(),
    ...(Array.isArray(parsed.axes) ? { axes: parsed.axes } : {}),
  };
}

function readRuntimeLabels(root: HTMLElement): InspectorRuntimeLabels {
  const json = parseJsonObject<Partial<InspectorRuntimeLabels>>(root.dataset.labels);
  const d = DEFAULT_GLYPH_INSPECTOR_LABELS;
  return {
    loading: json?.loading || root.dataset.labelLoading || d.loading,
    loadError: json?.loadError || root.dataset.labelLoadError || d.loadError,
    copied: json?.copied || root.dataset.labelCopied || d.copied,
    variantJumpAction: json?.variantJumpAction || root.dataset.labelVariantJumpAction || d.variantJumpAction,
    canvasAriaTemplate: json?.canvasAriaTemplate || d.canvasAriaTemplate,
    instanceCustom: json?.instanceCustom || d.instanceCustom,
    nodeCorner: json?.nodeCorner || d.nodeCorner,
    nodeSmooth: json?.nodeSmooth || d.nodeSmooth,
    nodeHandle: json?.nodeHandle || d.nodeHandle,
    metrics: {
      ascender: json?.metrics?.ascender || d.metrics.ascender,
      capHeight: json?.metrics?.capHeight || d.metrics.capHeight,
      xHeight: json?.metrics?.xHeight || d.metrics.xHeight,
      baseline: json?.metrics?.baseline || d.metrics.baseline,
      descender: json?.metrics?.descender || d.metrics.descender,
    },
  };
}

export interface GlyphInspectorControllerHandle {
  getState(): GlyphInspectorStateSnapshot;
  selectGlyph(charOrKey: string, options?: GlyphInspectorSelectOptions): boolean;
  setWeight(token: string): void;
  setAxis(tag: string, value: number): void;
  setAxes(coords: Readonly<Record<string, number>>): void;
  toggleOutlines(enabled?: boolean): void;
  setSearch(query: string): void;
  setZoom(zoom: number): void;
  resetView(): void;
  setOverlays(patch: { bbox?: boolean; direction?: boolean }): void;
  setInstance(name: string): boolean;
  setCategory(name: string | null): void;
  copyGlyph(format?: GlyphCopyFormat): Promise<string | null>;
  getGlyphSvg(): string | null;
  dispose(): void;
}

export function bindGlyphInspector(root: HTMLElement): GlyphInspectorControllerHandle {
  const doc = root.ownerDocument;
  const prefix = root.dataset.prefix?.trim() ?? '';
  const escapedPrefix = prefix ? (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(prefix) : prefix) : '';
  const queryRoleOrId = <T extends Element>(roleName: string, idSuffix: string): T | null =>
    root.querySelector<T>(`[data-role="${roleName}"]`) ??
    (escapedPrefix ? root.querySelector<T>(`#${escapedPrefix}-${idSuffix}`) : null);

  const protectionMode = (root.dataset.protectionMode as ProtectionMode | undefined) ?? 'direct';
  const fallbackFontUrl = root.dataset.fontUrl ?? '';
  const fontSourcesMap = parseJsonObject<Record<string, string>>(root.dataset.glyphFontSources);
  const variableFontConfig = parseVariableConfigAttr(root.dataset.glyphVariableFont);

  const ac = new AbortController();
  const { signal } = ac;

  const sidebar = root.querySelector<HTMLElement>('.tf-gi-sidebar');
  const canvas = queryRoleOrId<HTMLCanvasElement>('canvas', 'glyph-canvas');
  const weightEl = queryRoleOrId<HTMLElement>('weight-select', 'gi-weight');
  const instanceEl = queryRoleOrId<HTMLElement>('instance-select', 'gi-instances');
  const outlineBtn = queryRoleOrId<HTMLButtonElement>('outline-toggle', 'outline');
  const bboxBtn = root.querySelector<HTMLButtonElement>('[data-role="bbox-toggle"]');
  const directionBtn = root.querySelector<HTMLButtonElement>('[data-role="direction-toggle"]');
  const nodeReadoutEl = root.querySelector<HTMLElement>('[data-role="node-readout"]');
  const zoomOutBtn = root.querySelector<HTMLButtonElement>('[data-role="zoom-out"]');
  const zoomResetBtn = root.querySelector<HTMLButtonElement>('[data-role="zoom-reset"]');
  const zoomInBtn = root.querySelector<HTMLButtonElement>('[data-role="zoom-in"]');
  const copyMenuTrigger = root.querySelector<HTMLButtonElement>('[data-role="copy-menu-trigger"]');
  const copyMenuEl = root.querySelector<HTMLElement>('[data-role="copy-menu"]');
  const catTabButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-cat-tab]'));
  const axisSlider = queryRoleOrId<HTMLInputElement>('axis-slider', 'axis-slider');
  const axisValueEl = queryRoleOrId<HTMLElement>('axis-value', 'axis-value');
  const axisVariantBtn = queryRoleOrId<HTMLButtonElement>('axis-variant', 'axis-variant');
  const axisBreakpointsEl = queryRoleOrId<HTMLElement>('axis-breakpoints', 'axis-breakpoints');
  const extraAxisSliders = Array.from(root.querySelectorAll<HTMLInputElement>('[data-glyph-axis-slider]')).filter(
    (el) => el !== axisSlider,
  );
  const unicodeTagEl = queryRoleOrId<HTMLElement>('unicode-tag', 'inspector-unicode');
  const metaDetailEl = queryRoleOrId<HTMLElement>('meta-detail', 'inspector-meta');
  const copyStatusEl = queryRoleOrId<HTMLElement>('copy-status', 'copy-status');
  const statusEl = queryRoleOrId<HTMLElement>('canvas-status', 'canvas-status');
  const statusTextEl = statusEl?.querySelector<HTMLElement>('.tf-gi-status__text') ?? null;
  const statusRetryBtn = statusEl?.querySelector<HTMLButtonElement>('.tf-gi-status__retry') ?? null;
  const canvasDescEl = queryRoleOrId<HTMLElement>('canvas-desc', 'canvas-desc');
  const panelEl = root.querySelector<HTMLElement>('.tf-gi-panel');
  const searchInput = root.querySelector<HTMLInputElement>('[data-glyph-search]');
  const emptyEl = root.querySelector<HTMLElement>('[data-glyph-empty]');
  const disposeWeightSelect = weightEl && weightEl.dataset.ssInit !== '1' ? initKitSelect(weightEl) : null;
  const disposeInstanceSelect = instanceEl && instanceEl.dataset.ssInit !== '1' ? initKitSelect(instanceEl) : null;
  const parsedInstances = parseJsonObject<FontNamedInstance[]>(root.dataset.glyphNamedInstances);
  const namedInstances: FontNamedInstance[] = Array.isArray(parsedInstances) ? parsedInstances : [];

  const disposeAllEarly = (): void => {
    disposeWeightSelect?.();
    disposeInstanceSelect?.();
    ac.abort();
  };
  const makeNoopHandle = (): GlyphInspectorControllerHandle => ({
    getState: () => ({
      weightToken: root.dataset.initialGlyphWeight || '400',
      glyph: root.dataset.initialGlyphChar || '',
      label: root.dataset.initialGlyphChar || '',
      resolve: (root.dataset.initialGlyphResolve as 'char' | 'name' | undefined) ?? 'char',
      features: root.dataset.initialGlyphFeatures || '',
      lang: root.dataset.initialGlyphLang || '',
      unicode: unicodeTagText(root.dataset.initialGlyphChar || ''),
      showOutlines: false,
      showBbox: root.dataset.initialBbox === 'true',
      showDirection: root.dataset.initialDirection === 'true',
      zoom: 1,
      pan: { x: 0, y: 0 },
      activeCategory: null,
      axes: {},
      searchQuery: '',
      protectionMode,
    }),
    selectGlyph: () => false,
    setWeight: () => {},
    setAxis: () => {},
    setAxes: () => {},
    toggleOutlines: () => {},
    setSearch: () => {},
    setZoom: () => {},
    resetView: () => {},
    setOverlays: () => {},
    setInstance: () => false,
    setCategory: () => {},
    copyGlyph: async () => null,
    getGlyphSvg: () => null,
    dispose: disposeAllEarly,
  });
  if (!sidebar || !canvas) return makeNoopHandle();
  const sidebarEl: HTMLElement = sidebar;
  const canvasEl: HTMLCanvasElement = canvas;
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return makeNoopHandle();
  const ctx2: CanvasRenderingContext2D = ctx;

  const labels = readRuntimeLabels(root);
  const metricDisplayMap: Record<string, string> = {
    Ascender: labels.metrics.ascender,
    'Cap height': labels.metrics.capHeight,
    'X-height': labels.metrics.xHeight,
    Baseline: labels.metrics.baseline,
    Descender: labels.metrics.descender,
  };

  let transport: GlyphOutlineTransport;
  if (protectionMode === 'prebaked-json') {
    const inlineScript = root.querySelector<HTMLScriptElement>('script[data-glyph-prebaked]');
    const inlinePayload = parseJsonObject<PrebakedGlyphOutlinesPayload>(inlineScript?.textContent);
    transport = createPrebakedJsonTransport({
      inlinePayload,
      remoteUrl: root.dataset.glyphPrebakedUrl,
    });
  } else if (protectionMode === 'endpoint') {
    const endpointUrl = root.dataset.outlineEndpoint ?? '';
    if (!endpointUrl) return makeNoopHandle();
    transport = createEndpointOutlineTransport({
      endpointUrl,
      token: root.dataset.outlineToken,
      variable: variableFontConfig,
    });
  } else {
    transport = createDirectFontTransport(variableFontConfig);
  }
  const hasDirectBinary =
    Boolean(fallbackFontUrl) ||
    Boolean(fontSourcesMap && Object.keys(fontSourcesMap).length > 0) ||
    Boolean(variableFontConfig?.url);

  let copyTimer = 0;
  let lastMetaText = '';
  let lastDescText = '';
  let loadGeneration = 0;
  let outlineFetchGen = 0;
  let activeFaceKey = '';
  let activeFaceIndex: 0 | 1 = 0;
  let hasRenderedFont = false;
  let cachedFontMetrics: FontMetrics | null = null;
  let lastMetricFont: FontMetrics | null = null;
  let lastMetricHeight = -1;
  let lastMetricAscY = Number.NaN;
  let lastMetricDescY = Number.NaN;

  let cachedBgColor = '#ffffff';
  let cachedBodyColor = '#1f2328';
  let cachedCornerNodeColor = '#2563eb';
  let cachedSmoothNodeColor = '#16a34a';
  let cachedHandleColor = '#6b7280';
  let cachedSerifFamily = 'serif';

  function refreshComputedInspectorTheme(): boolean {
    const cs = getComputedStyle(root);
    const bg = cs.getPropertyValue('--tf-bg').trim() || cs.backgroundColor || '#ffffff';
    const body = cs.getPropertyValue('--tf-ink').trim() || cs.color || '#1f2328';
    const corner = cs.getPropertyValue('--tf-node-corner').trim() || '#2563eb';
    const smooth = cs.getPropertyValue('--tf-node-smooth').trim() || '#16a34a';
    const handle = cs.getPropertyValue('--tf-node-handle').trim() || '#6b7280';
    const serif = cs.getPropertyValue('--tf-font-ui').trim() || cs.fontFamily || 'serif';
    const changed =
      bg !== cachedBgColor ||
      body !== cachedBodyColor ||
      corner !== cachedCornerNodeColor ||
      smooth !== cachedSmoothNodeColor ||
      handle !== cachedHandleColor ||
      serif !== cachedSerifFamily;
    cachedBgColor = bg;
    cachedBodyColor = body;
    cachedCornerNodeColor = corner;
    cachedSmoothNodeColor = smooth;
    cachedHandleColor = handle;
    cachedSerifFamily = serif;
    return changed;
  }

  const initialActiveCell = root.querySelector<HTMLElement>('.tf-gi-item[aria-pressed="true"]');
  let activeGlyphItem: HTMLElement | null = initialActiveCell;
  const glyphVariants = parseGlyphVariants(root.dataset.glyphVariants);
  let selection: GlyphSelection = initialGlyphSelection(root, initialActiveCell, glyphVariants);
  let showOutlines = false;
  let showBbox = root.dataset.initialBbox === 'true';
  let showDirection = root.dataset.initialDirection === 'true';
  let viewport: CanvasViewport = { zoom: 1, panX: 0, panY: 0 };
  let hoveredNode: HoveredGlyphNode | null = null;
  let activeCategory: string | null = null;
  let lastDrawable: GlyphDrawable | null = null;
  let lastLayout: CanvasLayout | null = null;
  let isPanning = false;
  let panPointerId: number | null = null;
  let panStartX = 0;
  let panStartY = 0;
  let panOriginX = 0;
  let panOriginY = 0;
  let currentWeightToken = root.dataset.initialGlyphWeight || '400';
  let currentSearchQuery = '';
  let renderRaf = 0;
  let stableRaf1 = 0;
  let stableRaf2 = 0;
  const mobileInspectorMq = window.matchMedia(GLYPH_INSPECTOR_MOBILE_MQ);
  const stackedInspectorMq = window.matchMedia(GLYPH_INSPECTOR_STACKED_MQ);
  const computeCompact = () => isGlyphInspectorCompactWidth(root.clientWidth, mobileInspectorMq.matches);
  const computeStacked = () => isGlyphInspectorStackedLayout(root.clientWidth, stackedInspectorMq.matches);
  let isMobileInspector = computeCompact();
  let wasStackedLayout = computeStacked();

  const canvasWrapper = sidebarEl.querySelector<HTMLElement>('.tf-gi-canvas-wrapper');
  canvasWrapper?.querySelectorAll('.metric-label').forEach((el) => el.remove());

  const metricLabelCache = new Map<string, MetricLabelEntry>();
  const pickerOptions = readPickerOptions(weightEl);
  const fallbackGridCells = Array.from(root.querySelectorAll<HTMLElement>('.tf-gi-item[data-grid-fallback="1"]'))
    .map((el) => {
      const svg = el.querySelector<SVGSVGElement>('.tf-gi-item__svg');
      const path = svg?.querySelector<SVGPathElement>('path');
      if (!svg || !path) return null;
      return { svg, path, selection: readGlyphSelection(el, root, glyphVariants) };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry != null);
  let lastFallbackSyncKey = '';

  const setMetaText = (text: string): void => {
    if (!metaDetailEl) return;
    metaDetailEl.textContent = text;
    metaDetailEl.hidden = !text;
  };

  const updateIdentityHeader = (label: string): void => {
    if (unicodeTagEl) unicodeTagEl.textContent = unicodeTagText(label);
    if (copyTimer) {
      window.clearTimeout(copyTimer);
      copyTimer = 0;
    }
    if (copyStatusEl) copyStatusEl.textContent = '';
    lastMetaText = formatGlyphMeta(
      { key: selection.char, features: selection.features, resolve: selection.resolve, lang: selection.lang },
      label,
    );
    setMetaText(lastMetaText);
  };

  function resolveFaceForToken(weightToken: string): { faceKey: string; faceIndex: 0 | 1 } {
    const isItalic = parseVariableFontStyleToken(weightToken).italic;
    if (protectionMode !== 'direct') {
      const faceIndex: 0 | 1 = isItalic && variableFontConfig?.italicFaceId ? 1 : 0;
      const faceKey =
        faceIndex === 1
          ? (variableFontConfig?.italicFaceId ?? 'italic')
          : (variableFontConfig?.faceId ?? root.dataset.primaryFaceId ?? 'roman');
      return { faceKey, faceIndex };
    }
    if (variableFontConfig) {
      const useItalic = Boolean(isItalic && variableFontConfig.italicUrl);
      return {
        faceKey: useItalic ? variableFontConfig.italicUrl! : (variableFontConfig.url ?? fallbackFontUrl),
        faceIndex: useItalic ? 1 : 0,
      };
    }
    const url = fontSourcesMap?.[weightToken] ?? fallbackFontUrl;
    return { faceKey: url, faceIndex: isItalic ? 1 : 0 };
  }

  function syncFallbackGridSvgs(): void {
    if (fallbackGridCells.length === 0 || !cachedFontMetrics || protectionMode === 'endpoint') return;
    const coords = axisControls?.getCoords() ?? null;
    const axisKey = coords ? JSON.stringify(coords) : 'static';
    const syncKey = `${activeFaceKey}::${axisKey}`;
    if (syncKey === lastFallbackSyncKey) return;
    lastFallbackSyncKey = syncKey;
    for (const entry of fallbackGridCells) {
      const drawable = transport.resolveSync({
        faceKey: activeFaceKey,
        faceIndex: activeFaceIndex,
        selection: entry.selection,
        axisCoords: coords,
        needNodes: false,
      });
      if (!drawable) continue;
      const d = opentypeCommandsToSvgD(drawable.commands);
      if (!d) continue;
      const box = computeGlyphSvgBox(cachedFontMetrics, drawable);
      entry.path.setAttribute('d', d);
      entry.svg.setAttribute('viewBox', box.viewBox);
      entry.svg.style.height = `${box.heightEm}em`;
    }
  }

  function syncStatusUi(state: 'idle' | 'loading' | 'error'): void {
    if (state === 'idle') {
      delete root.dataset.fontLoading;
      if (statusEl) statusEl.hidden = true;
      if (statusRetryBtn) statusRetryBtn.hidden = true;
      return;
    }
    if (state === 'loading') {
      root.dataset.fontLoading = 'true';
      if (!hasRenderedFont && statusEl && statusTextEl) {
        statusEl.setAttribute('role', 'status');
        statusTextEl.textContent = labels.loading;
        if (statusRetryBtn) statusRetryBtn.hidden = true;
        statusEl.hidden = false;
      } else if (statusEl) {
        statusEl.hidden = true;
      }
      return;
    }
    root.dataset.fontLoading = 'error';
    if (statusEl && statusTextEl) {
      statusEl.setAttribute('role', 'alert');
      statusTextEl.textContent = labels.loadError;
      if (statusRetryBtn) statusRetryBtn.hidden = false;
      statusEl.hidden = false;
    }
  }

  function requestCanvasRender(): void {
    if (renderRaf || signal.aborted) return;
    renderRaf = window.requestAnimationFrame(() => {
      renderRaf = 0;
      if (!signal.aborted) updateCanvas();
    });
  }

  function syncWeightPickerUi(token: string): void {
    weightEl?.dispatchEvent(new CustomEvent('select-set', { detail: { value: token } }));
  }

  let canvasSizeDirty = true;
  let lastSyncedDpr = 0;
  let lastCssHeight = 0;
  let lastCssWidth = 0;

  function invalidateCanvasSize(): void {
    canvasSizeDirty = true;
  }

  function syncCanvasSize(force = false): void {
    const dpr = window.devicePixelRatio || 1;
    if (!force && !canvasSizeDirty && dpr === lastSyncedDpr) return;
    canvasSizeDirty = false;
    lastSyncedDpr = dpr;
    const wrap = canvasWrapper;
    let cssW = wrap?.clientWidth ?? 0;
    let cssH = wrap?.clientHeight ?? 0;
    const br = canvasEl.getBoundingClientRect();
    if (br.width > 0.5) cssW = Math.max(cssW, br.width);
    if (br.height > 0.5) cssH = Math.max(cssH, br.height);
    const w = Math.max(1, Math.round(cssW || sidebarEl.clientWidth || 1));
    const h = Math.max(1, Math.round(cssH || Math.round(window.innerHeight * 0.7)));
    const needW = Math.round(w * dpr);
    const needH = Math.round(h * dpr);
    lastCssHeight = h;
    lastCssWidth = w;
    if (canvasEl.width !== needW || canvasEl.height !== needH) {
      canvasEl.width = needW;
      canvasEl.height = needH;
    }
    if (canvasEl.style.width !== '100%') canvasEl.style.width = '100%';
    if (canvasEl.style.height !== '100%') canvasEl.style.height = '100%';
  }

  function scheduleLayoutStableRepaint(): void {
    stableRaf1 = requestAnimationFrame(() => {
      stableRaf1 = 0;
      if (signal.aborted) return;
      stableRaf2 = requestAnimationFrame(() => {
        stableRaf2 = 0;
        if (signal.aborted) return;
        syncCanvasSize(true);
        requestCanvasRender();
      });
    });
  }

  function applyGridTypography(weightToken: string): void {
    const { weight, italic } = parseVariableFontStyleToken(weightToken);
    root.style.setProperty('--tf-gi-weight', weight);
    root.style.setProperty('--tf-gi-style', italic ? 'italic' : 'normal');
  }

  let renderedStepsKey = '';
  let activeVariantSteps: readonly (readonly [number, number])[] | null = null;
  let tickEls: HTMLElement[] = [];

  function syncVariantUi(): void {
    if (!variableFontConfig || (!axisVariantBtn && !axisBreakpointsEl)) return;
    const steps = selection.ids?.variants?.[activeFaceIndex] ?? null;
    const hasBreakpoints = Boolean(steps && steps.length > 1);
    activeVariantSteps = hasBreakpoints ? steps : null;
    const currentAxis = axisControls?.getValue() ?? variableFontConfig.default;
    const span = Math.max(1, variableFontConfig.max - variableFontConfig.min);

    if (!hasBreakpoints || !steps) {
      if (renderedStepsKey !== '') {
        renderedStepsKey = '';
        tickEls = [];
        if (axisBreakpointsEl) axisBreakpointsEl.replaceChildren();
      }
      if (axisVariantBtn && !axisVariantBtn.hidden) axisVariantBtn.hidden = true;
      return;
    }

    const thresholds = steps.slice(1).map(([from]) => from);
    const key = thresholds.join(',');
    if (axisBreakpointsEl && key !== renderedStepsKey) {
      renderedStepsKey = key;
      const frag = doc.createDocumentFragment();
      tickEls = thresholds.map((from) => {
        const tick = doc.createElement('span');
        tick.className = 'tf-gi-breakpoint-tick';
        tick.dataset.from = String(from);
        const ratio = Math.min(1, Math.max(0, (from - variableFontConfig.min) / span));
        tick.style.left = `calc(var(--gi-thumb-r, 8px) + (100% - 2 * var(--gi-thumb-r, 8px)) * ${ratio.toFixed(4)})`;
        frag.appendChild(tick);
        return tick;
      });
      axisBreakpointsEl.replaceChildren(frag);
    }

    for (const tick of tickEls) {
      const from = Number(tick.dataset.from);
      if (currentAxis >= from) {
        if (tick.dataset.active !== 'true') tick.dataset.active = 'true';
      } else if (tick.dataset.active) {
        delete tick.dataset.active;
      }
    }

    if (axisVariantBtn) {
      const firstThreshold = thresholds[0]!;
      const label = `⇄ ${firstThreshold}`;
      if (axisVariantBtn.textContent !== label) axisVariantBtn.textContent = label;
      const actionLabel = formatTemplate(labels.variantJumpAction, { weight: firstThreshold });
      if (axisVariantBtn.getAttribute('aria-label') !== actionLabel) {
        axisVariantBtn.setAttribute('aria-label', actionLabel);
        axisVariantBtn.setAttribute('title', actionLabel);
      }
      axisVariantBtn.setAttribute('aria-pressed', currentAxis >= firstThreshold ? 'true' : 'false');
      if (axisVariantBtn.hidden) axisVariantBtn.hidden = false;
    }
  }

  function updateCanvasDescription(drawable: GlyphDrawable | null): void {
    if (!canvasDescEl) return;
    const label = activeGlyphItem?.textContent?.trim() || selection.char;
    const code = unicodeTagText(label);
    const axisVal = axisControls?.getValue();
    const weightText =
      variableFontConfig && axisVal != null
        ? `${variableFontConfig.axis} ${Math.round(axisVal)}`
        : currentWeightToken;
    const parts = [code];
    if (lastMetaText) parts.push(lastMetaText);
    parts.push(weightText);
    parts.push(showOutlines ? 'outline on' : 'outline off');
    if (showOutlines && drawable) {
      const lsb = Math.round(drawable.xMin ?? 0);
      const aw = Math.round(drawable.advanceWidth);
      const rsb = Math.round(drawable.advanceWidth - (drawable.xMax ?? drawable.advanceWidth));
      parts.push(`LSB ${lsb}, advance ${aw}, RSB ${rsb}`);
    }
    const next = parts.join(' · ');
    if (next !== lastDescText) {
      canvasDescEl.textContent = next;
      lastDescText = next;
    }
  }

  function syncInstancePickerFromCoords(): void {
    if (!instanceEl || namedInstances.length === 0) return;
    const coords = axisControls?.getCoords();
    if (!coords) return;
    const match = namedInstances.find((inst) =>
      Object.entries(inst.coordinates).every(([tag, val]) => {
        const cur = coords[tag];
        return cur != null ? Math.abs(cur - val) < 0.5 : true;
      }),
    );
    const valSpan = instanceEl.querySelector<HTMLElement>('.tf-select-value');
    if (match) {
      instanceEl.dispatchEvent(new CustomEvent('select-set', { detail: { value: match.name } }));
    } else if (valSpan) {
      valSpan.textContent = labels.instanceCustom;
    }
  }

  function applyNamedInstance(name: string): boolean {
    if (!axisControls || !name) return false;
    const inst = namedInstances.find((entry) => entry.name === name);
    if (!inst) return false;
    if (root.dataset.glyphScrubbed !== 'true') root.dataset.glyphScrubbed = 'true';
    axisControls.setCoords(inst.coordinates);
    instanceEl?.dispatchEvent(new CustomEvent('select-set', { detail: { value: inst.name } }));
    return true;
  }

  const axisControls =
    variableFontConfig != null
      ? bindVariableAxisControls({
          root,
          canvasEl,
          axisSlider,
          axisValueEl,
          extraAxisSliders,
          variableFontConfig,
          pickerOptions,
          getWeightToken: () => currentWeightToken,
          getCanvasWidth: () => lastCssWidth,
          onSyncWeightToken: (token) => {
            currentWeightToken = token;
            const { italic } = parseVariableFontStyleToken(token);
            root.style.setProperty('--tf-gi-style', italic ? 'italic' : 'normal');
            syncWeightPickerUi(token);
          },
          onAxisChange: () => {
            syncVariantUi();
            syncInstancePickerFromCoords();
            requestCanvasRender();
            emitKitEvent(root, 'tf-axis-change', {
              coords: axisControls?.getCoords() ?? {},
              primaryValue: axisControls?.getValue() ?? variableFontConfig.default,
              weightToken: currentWeightToken,
            });
          },
          onScrubStart: () => {
            if (root.dataset.glyphScrubbed !== 'true') root.dataset.glyphScrubbed = 'true';
          },
          shouldSuppressCanvasDrag: () => viewport.zoom > 1.001,
          signal,
        })
      : null;

  instanceEl?.addEventListener(
    'select-change',
    (e: Event) => {
      const val = (e as CustomEvent<{ value: string }>).detail?.value;
      if (val) applyNamedInstance(val);
    },
    { signal },
  );

  axisVariantBtn?.addEventListener(
    'click',
    () => {
      if (!variableFontConfig || !axisControls || !activeVariantSteps || activeVariantSteps.length < 2) return;
      const threshold = activeVariantSteps[1]![0];
      const current = axisControls.getValue() ?? variableFontConfig.default;
      const step = variableFontConfig.step > 0 ? variableFontConfig.step : 1;
      const below =
        variableFontConfig.default < threshold
          ? variableFontConfig.default
          : Math.max(variableFontConfig.min, Math.floor((threshold - 1) / step) * step);
      const target = current >= threshold ? below : threshold;
      if (root.dataset.glyphScrubbed !== 'true') root.dataset.glyphScrubbed = 'true';
      axisControls.setValue(target);
    },
    { signal },
  );

  function syncZoomUi(): void {
    const zoomed = viewport.zoom > 1.001;
    if (zoomed) root.dataset.zoomed = 'true';
    else delete root.dataset.zoomed;
    if (zoomResetBtn) zoomResetBtn.textContent = `${Math.round(viewport.zoom * 100)}%`;
    if (zoomOutBtn) zoomOutBtn.disabled = !zoomed;
    if (zoomInBtn) zoomInBtn.disabled = viewport.zoom >= GLYPH_CANVAS_MAX_ZOOM - 0.001;
  }

  function syncNodeReadout(): void {
    if (!nodeReadoutEl) return;
    if (hoveredNode && showOutlines) {
      const kindLabel =
        hoveredNode.kind === 'corner'
          ? labels.nodeCorner
          : hoveredNode.kind === 'smooth'
            ? labels.nodeSmooth
            : labels.nodeHandle;
      nodeReadoutEl.textContent = `${kindLabel} (${hoveredNode.x}, ${hoveredNode.y})`;
      return;
    }
    if (
      showOutlines &&
      showBbox &&
      lastDrawable &&
      lastDrawable.xMin != null &&
      lastDrawable.xMax != null &&
      lastDrawable.yMin != null &&
      lastDrawable.yMax != null
    ) {
      const bw = Math.round(lastDrawable.xMax - lastDrawable.xMin);
      const bh = Math.round(lastDrawable.yMax - lastDrawable.yMin);
      nodeReadoutEl.textContent = `${bw} × ${bh}`;
      return;
    }
    nodeReadoutEl.textContent = '';
  }

  function setViewport(next: CanvasViewport): void {
    viewport = clampCanvasViewport(next, lastCssWidth || 300, lastCssHeight || 300);
    if (viewport.zoom <= 1.001 && isPanning) {
      isPanning = false;
      panPointerId = null;
      delete root.dataset.canvasPanning;
    }
    syncZoomUi();
    requestCanvasRender();
  }

  function zoomTo(nextZoom: number, pivotX?: number, pivotY?: number): void {
    const w = lastCssWidth || 300;
    const h = lastCssHeight || 300;
    setViewport(zoomViewportAroundPoint(viewport, nextZoom, pivotX ?? w / 2, pivotY ?? h / 2, w, h));
  }

  function stepZoom(dir: 1 | -1): void {
    const cur = viewport.zoom;
    if (dir > 0) {
      const next = ZOOM_STEPS.find((s) => s > cur + 0.01) ?? GLYPH_CANVAS_MAX_ZOOM;
      zoomTo(next);
    } else {
      const rev = [...ZOOM_STEPS].reverse().find((s) => s < cur - 0.01) ?? 1;
      zoomTo(rev);
    }
  }

  function setOverlays(patch: { bbox?: boolean; direction?: boolean }): void {
    let changed = false;
    if (patch.bbox !== undefined && patch.bbox !== showBbox) {
      showBbox = patch.bbox;
      bboxBtn?.setAttribute('aria-pressed', showBbox ? 'true' : 'false');
      changed = true;
    }
    if (patch.direction !== undefined && patch.direction !== showDirection) {
      showDirection = patch.direction;
      directionBtn?.setAttribute('aria-pressed', showDirection ? 'true' : 'false');
      changed = true;
    }
    if (changed) {
      syncNodeReadout();
      requestCanvasRender();
    }
  }

  bboxBtn?.addEventListener('click', () => setOverlays({ bbox: !showBbox }), { signal });
  directionBtn?.addEventListener('click', () => setOverlays({ direction: !showDirection }), { signal });
  zoomOutBtn?.addEventListener('click', () => stepZoom(-1), { signal });
  zoomInBtn?.addEventListener('click', () => stepZoom(1), { signal });
  zoomResetBtn?.addEventListener('click', () => setViewport({ zoom: 1, panX: 0, panY: 0 }), { signal });

  canvasEl.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = canvasEl.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * 0.004);
      zoomTo(viewport.zoom * factor, px, py);
    },
    { passive: false, signal },
  );

  canvasEl.addEventListener(
    'dblclick',
    (e: MouseEvent) => {
      const rect = canvasEl.getBoundingClientRect();
      if (viewport.zoom > 1.001) {
        setViewport({ zoom: 1, panX: 0, panY: 0 });
      } else {
        zoomTo(2.5, e.clientX - rect.left, e.clientY - rect.top);
      }
    },
    { signal },
  );

  canvasEl.addEventListener(
    'pointerdown',
    (e: PointerEvent) => {
      if (viewport.zoom <= 1.001 || e.button !== 0) return;
      isPanning = true;
      panPointerId = e.pointerId;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panOriginX = viewport.panX;
      panOriginY = viewport.panY;
      root.dataset.canvasPanning = 'true';
      hoveredNode = null;
      canvasEl.setPointerCapture?.(e.pointerId);
    },
    { signal },
  );

  canvasEl.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      if (isPanning && (panPointerId == null || e.pointerId === panPointerId)) {
        setViewport({
          zoom: viewport.zoom,
          panX: panOriginX + (e.clientX - panStartX),
          panY: panOriginY + (e.clientY - panStartY),
        });
        return;
      }
      if (!showOutlines || (axisControls?.isDragging() ?? false) || !lastDrawable?.nodes || !lastLayout) {
        if (hoveredNode) {
          hoveredNode = null;
          syncNodeReadout();
          requestCanvasRender();
        }
        return;
      }
      const rect = canvasEl.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const originX = computeGlyphOriginX(lastDrawable, lastCssWidth, lastLayout, isMobileInspector);
      const nextNode = findNearestGlyphNode(
        lastDrawable.nodes,
        originX,
        lastLayout.yBaseline,
        lastLayout.scale,
        px,
        py,
      );
      const changed =
        nextNode?.kind !== hoveredNode?.kind ||
        nextNode?.x !== hoveredNode?.x ||
        nextNode?.y !== hoveredNode?.y;
      if (changed) {
        hoveredNode = nextNode;
        syncNodeReadout();
        requestCanvasRender();
      }
    },
    { passive: true, signal },
  );

  const endPan = (e: PointerEvent): void => {
    if (!isPanning || (panPointerId != null && e.pointerId !== panPointerId)) return;
    isPanning = false;
    panPointerId = null;
    delete root.dataset.canvasPanning;
  };
  canvasEl.addEventListener('pointerup', endPan, { signal });
  canvasEl.addEventListener('pointercancel', endPan, { signal });
  canvasEl.addEventListener(
    'pointerleave',
    () => {
      if (!hoveredNode) return;
      hoveredNode = null;
      syncNodeReadout();
      requestCanvasRender();
    },
    { signal },
  );

  function updateCanvas(): void {
    syncCanvasSize();
    const width = lastCssWidth;
    const height = lastCssHeight;
    const isDragging = axisControls?.isDragging() ?? false;
    const skipDragGuides = (axisControls?.isDragPreview() ?? false) && variableFontConfig != null;
    const req = {
      faceKey: activeFaceKey,
      faceIndex: activeFaceIndex,
      selection,
      axisCoords: axisControls?.getCoords() ?? null,
      needNodes: showOutlines && !isDragging,
    };

    const drawable = activeFaceKey ? transport.resolveSync(req) : null;
    lastDrawable = drawable;
    if (!drawable && activeFaceKey && protectionMode === 'endpoint' && !isDragging) {
      const fetchGen = (outlineFetchGen += 1);
      syncStatusUi('loading');
      void transport.resolveAsync(req).then(
        (fetched) => {
          if (signal.aborted || fetchGen !== outlineFetchGen) return;
          if (fetched) {
            cachedFontMetrics = transport.getCachedMetrics(activeFaceKey) ?? cachedFontMetrics;
            syncStatusUi('idle');
            requestCanvasRender();
          }
        },
        (err) => {
          if (signal.aborted || fetchGen !== outlineFetchGen) return;
          if ((err as Error)?.name === 'AbortError') return;
          // eslint-disable-next-line no-console
          console.error('[glyph-inspector] outline fetch error:', err);
          syncStatusUi('error');
        },
      );
    }

    const metrics = renderGlyphCanvas(ctx2, {
      width,
      height,
      dpr: lastSyncedDpr || window.devicePixelRatio || 1,
      font: cachedFontMetrics,
      glyph: drawable,
      theme: {
        bgColor: cachedBgColor,
        bodyColor: cachedBodyColor,
        cornerNodeColor: cachedCornerNodeColor,
        smoothNodeColor: cachedSmoothNodeColor,
        handleColor: cachedHandleColor,
        serifFamily: cachedSerifFamily,
      },
      flags: {
        showOutlines,
        showBbox,
        showDirection,
        draggingAxis: isDragging,
        skipDragGuides,
        compact: isMobileInspector,
      },
      viewport,
      hoveredNode: showOutlines && !isDragging && !isPanning ? hoveredNode : null,
    });
    lastLayout = {
      scale: 1,
      baseScale: 1,
      zoom: viewport.zoom,
      panX: viewport.panX,
      panY: viewport.panY,
      yBaseline: metrics[3]?.y ?? height / 2,
      yMetricsBand: 0,
      yMetricText: 0,
      metricTickHalfHeight: 0,
      metricFontPx: 12,
      metricLabelGap: 0,
      lines: metrics,
    };
    if (cachedFontMetrics) {
      const m = cachedFontMetrics;
      const ascY = metrics[0]?.y ?? 0;
      const descY = metrics[4]?.y ?? 0;
      const span = m.ascender - m.descender;
      if (span > 0) {
        const effScale = (descY - ascY) / span;
        lastLayout.scale = effScale;
        lastLayout.baseScale = effScale / Math.max(1, viewport.zoom);
      }
    }

    if (drawable && !hasRenderedFont) {
      hasRenderedFont = true;
      root.dataset.canvasReady = 'true';
    }
    if (drawable && !isDragging) {
      syncFallbackGridSvgs();
    }

    const ascY = metrics[0]?.y ?? Number.NaN;
    const descY = metrics[metrics.length - 1]?.y ?? Number.NaN;
    const clipHeight = viewport.zoom > 1.001 ? height : undefined;
    if (
      canvasWrapper &&
      (cachedFontMetrics !== lastMetricFont ||
        height !== lastMetricHeight ||
        ascY !== lastMetricAscY ||
        descY !== lastMetricDescY ||
        metricLabelCache.size === 0 ||
        clipHeight !== undefined)
    ) {
      lastMetricFont = cachedFontMetrics;
      lastMetricHeight = height;
      lastMetricAscY = ascY;
      lastMetricDescY = descY;
      ensureMetricLabelCache(metricLabelCache, metrics);
      updateMetricLabels(canvasWrapper, metrics, metricLabelCache, metricDisplayMap, clipHeight);
    }
    if (!isDragging) {
      updateCanvasDescription(drawable);
      syncNodeReadout();
    }
  }

  const scrollFades = attachGlyphInspectorMobileScrollFades(root, signal);

  function syncStackedDeckToActive(): void {
    if (!computeStacked() || !panelEl || !activeGlyphItem) return;
    const shell = activeGlyphItem.closest<HTMLElement>('.tf-gi-category-shell');
    if (!shell || !panelEl.contains(shell)) return;
    const targetLeft = Math.max(0, shell.offsetLeft - panelEl.offsetLeft);
    if (Math.abs(panelEl.scrollLeft - targetLeft) > 1) panelEl.scrollLeft = targetLeft;
  }

  let inView = true;
  let pendingViewportResize = false;

  function onViewportResize(): void {
    invalidateCanvasSize();
    if (!inView) {
      pendingViewportResize = true;
      return;
    }
    requestCanvasRender();
    scrollFades.sync();
  }

  let rovingStop: HTMLElement | null =
    initialActiveCell ?? root.querySelector<HTMLElement>('.tf-gi-item[tabindex="0"]');
  function setRovingStop(item: HTMLElement): void {
    if (rovingStop && rovingStop !== item) rovingStop.tabIndex = -1;
    item.tabIndex = 0;
    rovingStop = item;
  }

  function selectGlyphItem(item: HTMLElement): void {
    if (activeGlyphItem && activeGlyphItem !== item) {
      activeGlyphItem.setAttribute('aria-pressed', 'false');
    } else if (!activeGlyphItem) {
      root.querySelectorAll('.tf-gi-item[aria-pressed="true"]').forEach((el) => {
        el.setAttribute('aria-pressed', 'false');
      });
    }
    item.setAttribute('aria-pressed', 'true');
    activeGlyphItem = item;
    setRovingStop(item);
    selection = readGlyphSelection(item, root, glyphVariants);
    const label = item.textContent?.trim() || selection.char;
    updateIdentityHeader(label);
    syncVariantUi();
    updateCanvas();
    canvasEl.setAttribute('aria-label', formatTemplate(labels.canvasAriaTemplate, { glyph: label }));
    emitKitEvent(root, 'tf-glyph-select', {
      char: selection.char,
      label,
      resolve: selection.resolve,
      features: selection.features,
      lang: selection.lang,
      unicode: unicodeTagText(label),
      ...(selection.ids ? { gids: selection.ids.gids } : {}),
    });
  }

  function applySearchFilter(rawQuery: string): void {
    currentSearchQuery = rawQuery;
    if (searchInput && searchInput.value !== rawQuery) searchInput.value = rawQuery;
    const hasQuery = rawQuery.trim().length > 0;
    const wantedCat = activeCategory?.trim().toLowerCase() || '';
    const shells = Array.from(root.querySelectorAll<HTMLElement>('.tf-gi-category-shell'));
    let totalVisible = 0;
    for (const shell of shells) {
      const catTitle = shell.querySelector('.tf-gi-category-title')?.textContent?.trim() ?? '';
      const tabMatch =
        !wantedCat ||
        catTitle.toLowerCase() === wantedCat ||
        (shell.dataset.categoryName ?? '').toLowerCase() === wantedCat;
      if (!tabMatch) {
        shell.hidden = true;
        continue;
      }
      const grid = shell.querySelector<HTMLElement>('.tf-gi-grid');
      const features = grid?.dataset.features ?? '';
      const lang = grid?.dataset.lang ?? '';
      const items = Array.from(shell.querySelectorAll<HTMLElement>('.tf-gi-item'));
      let visibleInCat = 0;
      for (const item of items) {
        if (!hasQuery) {
          item.hidden = false;
          visibleInCat += 1;
          continue;
        }
        const text = (item.textContent ?? '').trim();
        const match = matchesGlyphSearch(
          {
            char: item.dataset.char ?? '',
            text,
            unicode: unicodeTagText(text || item.dataset.char || ''),
            category: catTitle,
            features,
            lang,
          },
          rawQuery,
        );
        item.hidden = !match;
        if (match) visibleInCat += 1;
      }
      shell.hidden = hasQuery && visibleInCat === 0;
      totalVisible += visibleInCat;
    }
    if (emptyEl) emptyEl.hidden = totalVisible > 0;
    scrollFades.sync();
  }

  function setCategory(name: string | null): void {
    activeCategory = name && name.trim() ? name.trim() : null;
    const wanted = activeCategory?.toLowerCase() ?? '';
    for (const btn of catTabButtons) {
      const tabVal = (btn.dataset.catTab ?? '').trim().toLowerCase();
      btn.setAttribute('aria-pressed', tabVal === wanted ? 'true' : 'false');
    }
    applySearchFilter(currentSearchQuery);
  }

  for (const btn of catTabButtons) {
    btn.addEventListener('click', () => setCategory(btn.dataset.catTab || null), { signal });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => applySearchFilter(searchInput.value), { signal });
  }

  function setCopyMenuOpen(open: boolean): void {
    if (!copyMenuEl || !copyMenuTrigger) return;
    copyMenuEl.hidden = !open;
    copyMenuTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function showCopyFeedback(): void {
    if (copyTimer) window.clearTimeout(copyTimer);
    setMetaText(labels.copied);
    if (copyStatusEl) copyStatusEl.textContent = labels.copied;
    copyTimer = window.setTimeout(() => {
      copyTimer = 0;
      if (!signal.aborted) {
        setMetaText(lastMetaText);
        if (copyStatusEl) copyStatusEl.textContent = '';
      }
    }, COPY_FEEDBACK_MS);
  }

  function buildCopyContext() {
    const label = activeGlyphItem?.textContent?.trim() || selection.char;
    return {
      label,
      key: selection.char,
      protectionMode,
      drawable: lastDrawable,
      metrics: cachedFontMetrics,
    };
  }

  async function copyGlyph(format: GlyphCopyFormat = 'char'): Promise<string | null> {
    const ctx = buildCopyContext();
    const value = formatGlyphCopyValue(format, ctx);
    if (!value) return null;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        /* Clipboard may be unavailable in headless or denied contexts; still emit event. */
      }
    }
    if (!signal.aborted) showCopyFeedback();
    emitKitEvent(root, 'tf-glyph-copy', {
      format,
      text: value,
      char: selection.char,
      unicode: unicodeTagText(ctx.label),
    });
    return value;
  }

  function getGlyphSvg(): string | null {
    return formatGlyphCopyValue('svg', buildCopyContext());
  }

  unicodeTagEl?.addEventListener('click', () => void copyGlyph('char'), { signal });

  copyMenuTrigger?.addEventListener(
    'click',
    (e) => {
      e.stopPropagation();
      setCopyMenuOpen(Boolean(copyMenuEl?.hidden));
    },
    { signal },
  );

  copyMenuEl?.addEventListener(
    'click',
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const item = target.closest<HTMLButtonElement>('[data-copy-format]');
      if (!item) return;
      const fmt = item.dataset.copyFormat as GlyphCopyFormat | undefined;
      setCopyMenuOpen(false);
      if (fmt) void copyGlyph(fmt);
    },
    { signal },
  );

  doc.addEventListener(
    'click',
    (e) => {
      if (!copyMenuEl || copyMenuEl.hidden) return;
      const target = e.target;
      if (target instanceof Node && (copyMenuEl.contains(target) || copyMenuTrigger?.contains(target))) return;
      setCopyMenuOpen(false);
    },
    { signal },
  );

  doc.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && copyMenuEl && !copyMenuEl.hidden) {
        setCopyMenuOpen(false);
        copyMenuTrigger?.focus();
      }
    },
    { signal },
  );

  root.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const item = target.closest<HTMLElement>('.tf-gi-item');
      if (!item || !root.contains(item)) return;
      selectGlyphItem(item);
    },
    { signal },
  );

  function focusEdgeCell(edge: 'first' | 'last'): void {
    const grids = getInspectorGrids(root);
    if (edge === 'first') {
      const target = grids.find((g) => g.childElementCount > 0)?.children[0] as HTMLElement | undefined;
      if (!target) return;
      setRovingStop(target);
      target.focus();
      return;
    }
    for (let i = grids.length - 1; i >= 0; i -= 1) {
      const g = grids[i]!;
      if (g.childElementCount > 0) {
        const target = g.children[g.childElementCount - 1] as HTMLElement | undefined;
        if (!target) return;
        setRovingStop(target);
        target.focus();
        return;
      }
    }
  }

  function focusAdjacentCell(item: HTMLElement, key: Parameters<typeof nextGridPosition>[0]): void {
    const grids = getInspectorGrids(root);
    const grid = item.closest<HTMLElement>('.tf-gi-grid');
    if (!grid) return;
    const group = grids.indexOf(grid);
    const index = Array.prototype.indexOf.call(grid.children, item) as number;
    if (group < 0 || index < 0) return;
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
    const next = nextGridPosition(
      key,
      { group, index },
      grids.map((g) => g.childElementCount),
      columns,
    );
    const target = next ? (grids[next.group]?.children[next.index] as HTMLElement | undefined) : undefined;
    if (!target) return;
    setRovingStop(target);
    target.focus();
  }

  root.addEventListener(
    'keydown',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const item = target.closest<HTMLElement>('.tf-gi-item');
      if (!item || !root.contains(item)) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectGlyphItem(item);
        return;
      }
      if (event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'Home' || event.key === 'End')) {
        event.preventDefault();
        focusEdgeCell(event.key === 'Home' ? 'first' : 'last');
        return;
      }
      if (isGridNavKey(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        focusAdjacentCell(item, event.key);
      }
    },
    { signal },
  );

  root.addEventListener(
    'focusin',
    (event) => {
      const item = event.target instanceof Element ? event.target.closest<HTMLElement>('.tf-gi-item') : null;
      if (item && root.contains(item)) setRovingStop(item);
    },
    { signal },
  );

  function ensureFaceForToken(weightToken: string): void {
    if (protectionMode === 'direct' && !hasDirectBinary) {
      syncStatusUi('idle');
      return;
    }
    const { faceKey, faceIndex } = resolveFaceForToken(weightToken);
    activeFaceKey = faceKey;
    activeFaceIndex = faceIndex;
    const cached = transport.getCachedMetrics(faceKey);
    if (cached) {
      loadGeneration += 1;
      cachedFontMetrics = cached;
      syncStatusUi('idle');
      const rawFont = transport.getFont?.(faceKey);
      if (rawFont) axisControls?.clampToFont(rawFont as VariableOtFont);
      syncVariantUi();
      requestCanvasRender();
      scrollFades.sync();
      emitKitEvent(root, 'tf-font-load', { faceKey, faceIndex, metrics: cached });
      return;
    }
    const gen = (loadGeneration += 1);
    syncStatusUi('loading');
    requestCanvasRender();
    void transport.ensureFace(faceKey).then(
      (metrics) => {
        if (signal.aborted || gen !== loadGeneration) return;
        cachedFontMetrics = metrics;
        syncStatusUi('idle');
        const rawFont = transport.getFont?.(faceKey);
        if (rawFont) axisControls?.clampToFont(rawFont as VariableOtFont);
        syncVariantUi();
        requestCanvasRender();
        scrollFades.sync();
        emitKitEvent(root, 'tf-font-load', { faceKey, faceIndex, metrics });
      },
      (err) => {
        if (signal.aborted || gen !== loadGeneration) return;
        // eslint-disable-next-line no-console
        console.error('[glyph-inspector] font load error:', err);
        syncStatusUi('error');
        requestCanvasRender();
        scrollFades.sync();
        emitKitEvent(root, 'tf-font-error', {
          faceKey,
          faceIndex,
          message: err instanceof Error ? err.message : String(err),
        });
      },
    );
  }

  statusRetryBtn?.addEventListener('click', () => ensureFaceForToken(currentWeightToken), { signal });

  function applyWeightSelection(val: string, syncPicker = false): void {
    currentWeightToken = val;
    if (syncPicker) syncWeightPickerUi(val);
    axisControls?.syncFromWeightToken(val);
    applyGridTypography(val);
    syncVariantUi();
    ensureFaceForToken(val);
    queueMicrotask(() => scrollFades.sync());
  }

  function setOutlines(enabled: boolean): void {
    if (showOutlines === enabled) return;
    showOutlines = enabled;
    if (!showOutlines) hoveredNode = null;
    outlineBtn?.setAttribute('aria-pressed', showOutlines ? 'true' : 'false');
    root.dataset.outline = showOutlines ? 'true' : 'false';
    syncNodeReadout();
    requestCanvasRender();
    emitKitEvent(root, 'tf-outline-toggle', { enabled: showOutlines });
  }

  weightEl?.addEventListener(
    'select-change',
    (e: Event) => {
      const val =
        (e as CustomEvent<{ value: string }>).detail?.value ?? root.dataset.initialGlyphWeight ?? '400';
      applyWeightSelection(val, false);
    },
    { signal },
  );

  outlineBtn?.addEventListener('click', () => setOutlines(!showOutlines), { signal });

  window.addEventListener('resize', onViewportResize, { signal });
  window.visualViewport?.addEventListener('resize', onViewportResize, { signal });

  const themeObserver = new MutationObserver(() => {
    if (refreshComputedInspectorTheme()) requestCanvasRender();
  });
  themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener(
    'change',
    () => {
      if (refreshComputedInspectorTheme()) requestCanvasRender();
    },
    { signal },
  );
  mobileInspectorMq.addEventListener(
    'change',
    () => {
      isMobileInspector = computeCompact();
      requestCanvasRender();
    },
    { signal },
  );
  stackedInspectorMq.addEventListener(
    'change',
    () => {
      const nowStacked = computeStacked();
      wasStackedLayout = nowStacked;
      if (nowStacked) {
        queueMicrotask(() => {
          syncStackedDeckToActive();
          scrollFades.sync();
        });
      }
    },
    { signal },
  );

  const resizeObserver = new ResizeObserver(() => {
    const nextCompact = computeCompact();
    const nowStacked = computeStacked();
    const enteredStacked = !wasStackedLayout && nowStacked;
    isMobileInspector = nextCompact;
    wasStackedLayout = nowStacked;
    invalidateCanvasSize();
    requestCanvasRender();
    if (enteredStacked) {
      queueMicrotask(() => {
        syncStackedDeckToActive();
        scrollFades.sync();
      });
    } else {
      scrollFades.sync();
    }
  });
  resizeObserver.observe(root);
  if (canvasWrapper) resizeObserver.observe(canvasWrapper);

  let viewObserver: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    viewObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          inView = entry.isIntersecting;
          if (inView && pendingViewportResize) {
            pendingViewportResize = false;
            requestCanvasRender();
            scrollFades.sync();
          }
        }
      },
      { rootMargin: '400px 0px' },
    );
    viewObserver.observe(root);
  }

  refreshComputedInspectorTheme();
  root.dataset.outline = showOutlines ? 'true' : 'false';

  if (typeof doc.fonts?.ready?.then === 'function') {
    void doc.fonts.ready.then(() => {
      if (!signal.aborted) requestCanvasRender();
    });
  }

  const initialToken = root.dataset.initialGlyphWeight || '400';
  currentWeightToken = initialToken;
  applyGridTypography(initialToken);
  axisControls?.syncFromWeightToken(initialToken);
  updateIdentityHeader(initialActiveCell?.textContent?.trim() || selection.char);
  syncZoomUi();
  syncVariantUi();
  syncInstancePickerFromCoords();
  ensureFaceForToken(initialToken);
  syncStackedDeckToActive();
  scrollFades.sync();
  scheduleLayoutStableRepaint();
  emitKitEvent(root, 'tf-ready', {
    weightToken: initialToken,
    protectionMode,
    glyph: initialActiveCell?.textContent?.trim() || selection.char,
  });

  const dispose = (): void => {
    disposeWeightSelect?.();
    disposeInstanceSelect?.();
    loadGeneration += 1;
    outlineFetchGen += 1;
    if (copyTimer) window.clearTimeout(copyTimer);
    if (copyStatusEl) copyStatusEl.textContent = '';
    delete root.dataset.outline;
    delete root.dataset.canvasReady;
    delete root.dataset.fontLoading;
    delete root.dataset.glyphScrubbed;
    delete root.dataset.zoomed;
    delete root.dataset.canvasPanning;
    hoveredNode = null;
    if (renderRaf) window.cancelAnimationFrame(renderRaf);
    if (stableRaf1) window.cancelAnimationFrame(stableRaf1);
    if (stableRaf2) window.cancelAnimationFrame(stableRaf2);
    clearMetricLabels(metricLabelCache);
    transport.clear();
    scrollFades.disconnect();
    viewObserver?.disconnect();
    resizeObserver.disconnect();
    themeObserver.disconnect();
    ac.abort();
  };

  return {
    getState(): GlyphInspectorStateSnapshot {
      const label = activeGlyphItem?.textContent?.trim() || selection.char;
      return {
        weightToken: currentWeightToken,
        glyph: selection.char,
        label,
        resolve: selection.resolve,
        features: selection.features,
        lang: selection.lang,
        unicode: unicodeTagText(label),
        showOutlines,
        showBbox,
        showDirection,
        zoom: viewport.zoom,
        pan: { x: viewport.panX, y: viewport.panY },
        activeCategory,
        axes: axisControls?.getCoords() ?? {},
        searchQuery: currentSearchQuery,
        protectionMode,
      };
    },
    selectGlyph(charOrKey: string, options?: GlyphInspectorSelectOptions): boolean {
      const wantedCategory = options?.category?.trim().toLowerCase();
      const wantedFeatures = options?.features?.trim();
      const wantedLang = options?.lang?.trim();
      const shells = Array.from(root.querySelectorAll<HTMLElement>('.tf-gi-category-shell'));
      for (const shell of shells) {
        if (wantedCategory) {
          const title = shell.querySelector('.tf-gi-category-title')?.textContent?.trim().toLowerCase() ?? '';
          if (title !== wantedCategory) continue;
        }
        const grid = shell.querySelector<HTMLElement>('.tf-gi-grid');
        if (wantedFeatures !== undefined && (grid?.dataset.features?.trim() ?? '') !== wantedFeatures) continue;
        if (wantedLang !== undefined && (grid?.dataset.lang?.trim() ?? '') !== wantedLang) continue;
        const items = Array.from(shell.querySelectorAll<HTMLElement>('.tf-gi-item'));
        const match = items.find(
          (item) => item.dataset.char === charOrKey || item.textContent?.trim() === charOrKey,
        );
        if (match) {
          selectGlyphItem(match);
          syncStackedDeckToActive();
          return true;
        }
      }
      return false;
    },
    setWeight(token: string): void {
      if (!token) return;
      applyWeightSelection(token, true);
    },
    setAxis(tag: string, value: number): void {
      if (!axisControls || !tag || !Number.isFinite(value)) return;
      axisControls.setAxis(tag, value);
    },
    setAxes(coords: Readonly<Record<string, number>>): void {
      if (!axisControls) return;
      axisControls.setCoords(coords);
    },
    toggleOutlines(enabled?: boolean): void {
      setOutlines(enabled !== undefined ? enabled : !showOutlines);
    },
    setSearch(query: string): void {
      applySearchFilter(query);
    },
    setZoom(zoom: number): void {
      zoomTo(zoom);
    },
    resetView(): void {
      setViewport({ zoom: 1, panX: 0, panY: 0 });
    },
    setOverlays,
    setInstance(name: string): boolean {
      return applyNamedInstance(name);
    },
    setCategory(name: string | null): void {
      setCategory(name);
    },
    copyGlyph,
    getGlyphSvg,
    dispose,
  };
}
