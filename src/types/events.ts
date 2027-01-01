/**
 * Typed CustomEvent contract emitted by `<type-specimen>` and `<glyph-inspector>`.
 * All events bubble and cross Shadow DOM boundaries (`bubbles: true, composed: true`).
 */
import type { GlyphCopyFormat } from '../lib/glyph-copy';
import type { SpecimenTextCase } from '../lib/specimen-schema';
import type { FontMetricsPayload } from './protection';

export interface SpecimenReadyDetail {
  mode: string;
  fontWeight: string;
  fontStyle: 'normal' | 'italic';
  align: 'left' | 'center' | 'right';
  columns: number;
}

export type SpecimenChangeSource = 'user' | 'sync' | 'api';

export interface SpecimenSwatchValue {
  fg: string;
  bg: string;
}

export interface SpecimenChangeDetail {
  mode: string;
  text: string;
  size: number | null;
  fontWeight: string;
  fontStyle: 'normal' | 'italic';
  lineHeight: number;
  letterSpacing: number;
  align: 'left' | 'center' | 'right';
  columns: number;
  lang: string;
  dir: 'ltr' | 'rtl' | 'auto';
  writingMode: 'horizontal-tb' | 'vertical-rl';
  textCase: SpecimenTextCase;
  kerning: boolean;
  autoOpsz: boolean;
  inverted: boolean;
  swatch: SpecimenSwatchValue | null;
  axes: Record<string, number>;
  enabledFeatures: string[];
  disabledFeatures: string[];
  source: SpecimenChangeSource;
}

export type SpecimenStateSnapshot = Omit<SpecimenChangeDetail, 'source'>;

export interface SpecimenStatePatch {
  text?: string;
  size?: number | null;
  weight?: string;
  fontWeight?: string;
  fontStyle?: 'normal' | 'italic';
  lineHeight?: number;
  letterSpacing?: number;
  align?: 'left' | 'center' | 'right';
  columns?: number;
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  writingMode?: 'horizontal-tb' | 'vertical-rl';
  textCase?: SpecimenTextCase;
  kerning?: boolean;
  autoOpsz?: boolean;
  instance?: string;
  inverted?: boolean;
  swatch?: SpecimenSwatchValue | null;
  axes?: Readonly<Record<string, number>>;
  enabledFeatures?: readonly string[];
  disabledFeatures?: readonly string[];
}

export interface SpecimenCopyCssDetail {
  css: string;
}

export interface GlyphInspectorReadyDetail {
  weightToken: string;
  protectionMode: string;
  glyph: string;
}

export interface GlyphSelectDetail {
  char: string;
  label: string;
  resolve: 'char' | 'name';
  features: string;
  lang: string;
  unicode: string;
  gids?: readonly number[];
}

export interface GlyphAxisChangeDetail {
  coords: Record<string, number>;
  primaryValue: number;
  weightToken: string;
}

export interface GlyphOutlineToggleDetail {
  enabled: boolean;
}

export interface GlyphCopyDetail {
  format: GlyphCopyFormat;
  text: string;
  char: string;
  unicode: string;
}

export interface GlyphInspectorSelectOptions {
  category?: string;
  features?: string;
  lang?: string;
}

export interface GlyphInspectorStateSnapshot {
  weightToken: string;
  glyph: string;
  label: string;
  resolve: 'char' | 'name';
  features: string;
  lang: string;
  unicode: string;
  showOutlines: boolean;
  showBbox: boolean;
  showDirection: boolean;
  zoom: number;
  pan: { x: number; y: number };
  activeCategory: string | null;
  axes: Record<string, number>;
  searchQuery: string;
  protectionMode: string;
}

export interface GlyphFontLoadDetail {
  faceKey: string;
  faceIndex: 0 | 1;
  metrics: FontMetricsPayload;
}

export interface GlyphFontErrorDetail {
  faceKey: string;
  faceIndex: 0 | 1;
  message: string;
}

export interface TypefaceKitEventMap {
  'tf-ready': CustomEvent<SpecimenReadyDetail | GlyphInspectorReadyDetail>;
  'tf-change': CustomEvent<SpecimenChangeDetail>;
  'tf-copy-css': CustomEvent<SpecimenCopyCssDetail>;
  'tf-glyph-select': CustomEvent<GlyphSelectDetail>;
  'tf-axis-change': CustomEvent<GlyphAxisChangeDetail>;
  'tf-outline-toggle': CustomEvent<GlyphOutlineToggleDetail>;
  'tf-glyph-copy': CustomEvent<GlyphCopyDetail>;
  'tf-font-load': CustomEvent<GlyphFontLoadDetail>;
  'tf-font-error': CustomEvent<GlyphFontErrorDetail>;
}

/** Dispatches a bubbling, Shadow-DOM-composed `CustomEvent` from a kit element. */
export function emitKitEvent<T>(target: EventTarget, type: string, detail: T): void {
  target.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }));
}
