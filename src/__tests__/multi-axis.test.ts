import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as opentype from 'opentype.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizeVariableAxes } from '../lib/glyph-inspector-model';
import { buildAutoGlyphCategories } from '../node/auto-glyph-categories';
import { inspectFontCapabilities } from '../node/font-capabilities';
import { variableGlyphOutline } from '../scripts/glyph-inspector/variable-glyph';
import type { VariableOtFont } from '../scripts/glyph-inspector/types';
import { fromAstroFontData } from '../types/font-source';
import { createSyntheticVariableTtf } from './fixtures/synthetic-variable-font';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', '..', 'fixtures', 'fonts');
const HIBANA_WOFF2 = path.join(FIXTURES_DIR, 'Hibana-Regular.woff2');
const SYNTHETIC_VF_BYTES = createSyntheticVariableTtf();
let tmpDir = '';
let syntheticVfPath = '';

beforeAll(() => {
  tmpDir = mkdtempSync(path.join(tmpdir(), 'typeface-kit-vf-'));
  syntheticVfPath = path.join(tmpDir, 'SyntheticVF.ttf');
  writeFileSync(syntheticVfPath, SYNTHETIC_VF_BYTES);
});

afterAll(() => {
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
});

describe('font capabilities, auto categories, multi-axis normalization, and Astro Fonts adapter', () => {
  it('inspects variable and static font capabilities', () => {
    const vf = inspectFontCapabilities([syntheticVfPath]);
    expect(vf.isVariable).toBe(true);
    expect(vf.variationAxes.length).toBeGreaterThan(0);
    expect(vf.variationAxes.some((a) => a.tag === 'wght' && a.min === 100 && a.max === 900 && a.default === 400)).toBe(
      true,
    );

    const hibana = inspectFontCapabilities([HIBANA_WOFF2]);
    expect(hibana.isVariable).toBe(false);
    expect(hibana.variationAxes).toEqual([]);
    expect(hibana.featureGroups?.length).toBeGreaterThan(0);
    expect(hibana.loclLanguages.map((l) => l.code)).toContain('BG');
  });

  it('auto-generates Unicode glyph categories from a font file', () => {
    const cats = buildAutoGlyphCategories(HIBANA_WOFF2, { maxPerBlock: 64, includeGsub: false });
    expect(cats.length).toBeGreaterThan(0);
    const allLabels = cats.flatMap((c) => c.cells.map((cell) => cell.label));
    expect(allLabels).toContain('A');
    expect(allLabels).toContain('a');
    expect(allLabels).toContain('0');
  });

  it('normalizes multi-axis configs and preserves single-axis backward compatibility', () => {
    const single = normalizeVariableAxes({
      axis: 'wght',
      min: 100,
      max: 900,
      default: 400,
      step: 1,
      dragStep: 1,
      label: 'Weight',
    });
    expect(single).toEqual([
      { tag: 'wght', label: 'Weight', min: 100, max: 900, default: 400, step: 1, dragStep: 1 },
    ]);

    const multi = normalizeVariableAxes({
      axis: 'wght',
      min: 100,
      max: 900,
      default: 400,
      step: 1,
      dragStep: 1,
      label: 'Weight',
      axes: [
        { tag: 'wght', label: 'Weight', min: 100, max: 900, default: 400, step: 1 },
        { tag: 'opsz', label: 'Optical Size', min: 12, max: 96, default: 36, step: 1 },
      ],
    });
    expect(multi.map((a) => a.tag)).toEqual(['wght', 'opsz']);
  });

  it('renders distinct outlines via variableGlyphOutline with multi-axis coords object', () => {
    const buffer = SYNTHETIC_VF_BYTES.buffer.slice(
      SYNTHETIC_VF_BYTES.byteOffset,
      SYNTHETIC_VF_BYTES.byteOffset + SYNTHETIC_VF_BYTES.byteLength,
    ) as ArrayBuffer;
    const parseFn =
      (opentype as { parse?: typeof opentype.parse; default?: { parse?: typeof opentype.parse } }).parse ??
      (opentype as { default?: { parse?: typeof opentype.parse } }).default?.parse;
    expect(typeof parseFn).toBe('function');
    const font = parseFn!(buffer) as unknown as VariableOtFont;
    const light = variableGlyphOutline(font, 1, { wght: 200 });
    const bold = variableGlyphOutline(font, 1, { wght: 800 });
    expect(light).not.toBeNull();
    expect(bold).not.toBeNull();
    expect(light!.commands.length).toBeGreaterThan(0);
    expect(JSON.stringify(bold!.commands)).not.toBe(JSON.stringify(light!.commands));
  });

  it('adapts Astro 6/7 fontData entries via fromAstroFontData()', () => {
    const source = fromAstroFontData(
      [
        {
          weight: '100 900',
          style: 'normal',
          src: [
            { url: '/_astro/demo.woff2', format: 'woff2' },
            { url: '/_astro/demo.otf', format: 'opentype' },
          ],
        },
        {
          weight: '400',
          style: 'italic',
          src: [{ url: '/_astro/demo-italic.woff2', format: 'woff2' }],
        },
      ],
      {
        fontFamily: 'var(--font-demo)',
        diskPathByStyle: { normal: 'src/assets/fonts/demo.woff2', italic: 'src/assets/fonts/demo-italic.woff2' },
      },
    );

    expect(source.fontFamily).toBe('var(--font-demo)');
    expect(source.faces).toHaveLength(2);
    expect(source.faces[0]).toMatchObject({
      id: 'roman',
      style: 'normal',
      weight: [100, 900],
      servedUrl: '/_astro/demo.woff2',
      format: 'woff2',
      diskPath: 'src/assets/fonts/demo.woff2',
    });
    expect(source.faces[1]).toMatchObject({
      id: 'italic-1',
      style: 'italic',
      weight: 400,
      servedUrl: '/_astro/demo-italic.woff2',
      format: 'woff2',
      diskPath: 'src/assets/fonts/demo-italic.woff2',
    });
  });
});
