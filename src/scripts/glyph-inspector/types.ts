import type { GlyphVariableFont } from '../../lib/glyph-inspector-model';
import type { ClassifiedGlyphNodes } from './outline-geometry';

export type OtFont = {
  ascender: number;
  descender: number;
  unitsPerEm: number;
  numGlyphs: number;
  tables: {
    os2?: {
      sCapHeight?: number;
      sxHeight?: number;
      sTypoAscender?: number;
      sTypoDescender?: number;
      usWinAscent?: number;
      usWinDescent?: number;
    };
    head?: {
      yMin?: number;
      yMax?: number;
    };
  };
  glyphs: { get: (i: number) => OtGlyph | undefined };
  charToGlyph: (c: string) => OtGlyph;
  nameToGlyphIndex?: (name: string) => number;
  stringToGlyphs: (s: string, options?: Record<string, unknown>) => OtGlyph[];
  substitute?: (glyphs: OtGlyph[], featureString: string) => OtGlyph[];
};

export type OtGlyph = {
  name?: string;
  advanceWidth: number;
  index: number;
  path: { commands: PathCmd[]; unitsPerEm?: number };
  getPath: (x: number, y: number, fontSize: number, options?: unknown, font?: unknown) => OtPath;
  getBoundingBox?: () => { x1: number; x2: number; y1?: number; y2?: number };
};

export type OtPath = {
  commands: PathCmd[];
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
};

export type PathCmd = {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
};

export type VariableFontConfig = GlyphVariableFont;

export type VariableOtFont = OtFont & {
  variation?: {
    set?: (coords: Record<string, number>) => void;
    getTransform?: (glyph: OtGlyph, coords: Record<string, number>) => OtGlyph;
  };
  tables?: { fvar?: { axes?: { tag: string; minValue: number; maxValue: number; defaultValue: number }[] } };
};

export type PickerOption = {
  value: string;
  label: string;
  weight: number;
  italic: boolean;
};

export type StaticGlyphBoundsCacheEntry = {
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number } | null;
  nodes?: ClassifiedGlyphNodes;
};

export type VariablePathCacheEntry = {
  commands: PathCmd[];
  advanceWidth: number;
  bbox?: { minX: number; minY: number; maxX: number; maxY: number };
  nodes?: ClassifiedGlyphNodes;
};

export type AxisUpdateOptions = { syncPicker?: boolean; dragPreview?: boolean };

export type MetricLine = { name: string; val: number; y: number };

export interface MetricLabelEntry {
  name: HTMLElement;
  value: HTMLElement;
  nameText: string;
  valueText: string;
  top: string;
}
