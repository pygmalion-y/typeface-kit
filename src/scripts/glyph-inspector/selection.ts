import type { GlyphResolveMode } from '../../lib/glyph-inspector-model';

export interface SelectedGlyphIds {
  gids: [number, number];
  variants: Partial<Record<0 | 1, [number, number][]>> | null;
}

export interface GlyphSelection {
  char: string;
  features: string;
  resolve: GlyphResolveMode;
  lang: string;
  ids: SelectedGlyphIds | null;
}

export type GlyphVariantsTable = Record<string, Record<string, [number, number][]>>;

export function parseGlyphVariants(json: string | undefined): GlyphVariantsTable | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as unknown;
    return o && typeof o === 'object' ? (o as GlyphVariantsTable) : null;
  } catch {
    return null;
  }
}

const gidListCache = new WeakMap<HTMLElement, { roman?: number[]; italic?: number[] }>();
const rootGridsCache = new WeakMap<
  HTMLElement,
  { grids: HTMLElement[]; indexByGrid: WeakMap<HTMLElement, number> }
>();

export function getInspectorGrids(root: HTMLElement): HTMLElement[] {
  let entry = rootGridsCache.get(root);
  if (!entry) {
    const grids = Array.from(root.querySelectorAll<HTMLElement>('.tf-gi-grid'));
    const indexByGrid = new WeakMap<HTMLElement, number>();
    grids.forEach((grid, idx) => indexByGrid.set(grid, idx));
    entry = { grids, indexByGrid };
    rootGridsCache.set(root, entry);
  }
  return entry.grids;
}

function categoryIndexOf(root: HTMLElement, grid: HTMLElement): number {
  const grids = getInspectorGrids(root);
  const cached = rootGridsCache.get(root)?.indexByGrid.get(grid);
  return cached !== undefined ? cached : grids.indexOf(grid);
}

function gidListOf(grid: HTMLElement, face: 0 | 1): number[] | undefined {
  let entry = gidListCache.get(grid);
  if (!entry) {
    entry = {
      roman: grid.dataset.gids ? grid.dataset.gids.split(',').map(Number) : undefined,
      italic: grid.dataset.gidsItalic ? grid.dataset.gidsItalic.split(',').map(Number) : undefined,
    };
    gidListCache.set(grid, entry);
  }
  return face === 0 ? entry.roman : entry.italic;
}

export function readSelectedGlyphIds(
  item: HTMLElement,
  root: HTMLElement,
  variants: GlyphVariantsTable | null,
): SelectedGlyphIds | null {
  const grid = item.closest<HTMLElement>('.tf-gi-grid');
  if (!grid || (!grid.dataset.gids && !grid.dataset.gidsItalic)) return null;
  const cellIndex = Array.prototype.indexOf.call(grid.children, item) as number;
  if (cellIndex < 0) return null;
  const roman = gidListOf(grid, 0)?.[cellIndex];
  const italic = gidListOf(grid, 1)?.[cellIndex];
  const categoryIndex = categoryIndexOf(root, grid);
  const v = variants?.[`${String(categoryIndex)}:${String(cellIndex)}`];
  return {
    gids: [Number.isFinite(roman) ? (roman as number) : -1, Number.isFinite(italic) ? (italic as number) : -1],
    variants: v ? { 0: v['0'], 1: v['1'] } : null,
  };
}

export function readGlyphSelection(
  item: HTMLElement,
  root: HTMLElement,
  variants: GlyphVariantsTable | null,
): GlyphSelection {
  const grid = item.closest<HTMLElement>('.tf-gi-grid');
  return {
    char: item.dataset.char ?? 'a',
    features: item.dataset.features ?? grid?.dataset.features ?? '',
    resolve: (item.dataset.glyphResolve ?? grid?.dataset.glyphResolve) === 'name' ? 'name' : 'char',
    lang: item.dataset.lang ?? grid?.dataset.lang ?? '',
    ids: readSelectedGlyphIds(item, root, variants),
  };
}

export function initialGlyphSelection(
  root: HTMLElement,
  activeCell: HTMLElement | null,
  variants: GlyphVariantsTable | null,
): GlyphSelection {
  return {
    char: root.dataset.initialGlyphChar || 'a',
    features: root.dataset.initialGlyphFeatures || '',
    resolve: root.dataset.initialGlyphResolve === 'name' ? 'name' : 'char',
    lang: root.dataset.initialGlyphLang || '',
    ids: activeCell ? readSelectedGlyphIds(activeCell, root, variants) : null,
  };
}
