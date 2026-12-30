/**
 * Build-time prebaked glyph outline extractor for static `prebaked-json` protection mode (Node only).
 * Ships compact vector commands + metrics as JSON so the browser never downloads raw font binaries or `opentype.js`.
 */
import { existsSync } from 'node:fs';
import { fontkitCommandsToPathCmds } from '../lib/glyph-svg-path';
import type { GlyphCategory } from '../lib/glyph-inspector-model';
import { glyphIndexFromPostScriptName, type NamedGlyphFont } from '../lib/glyph-name-index';
import type {
  FontMetricsPayload,
  OutlinePathCmd,
  PrebakedGlyphEntry,
  PrebakedGlyphOutlinesPayload,
} from '../types/protection';
import { loadFontkitFont, loadFontkitVariation, loadOpentypeFont } from './fontkit-font';
import { shapeFirstGlyphId } from './glyph-ids';

interface FontkitMetricsView {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight?: number;
  xHeight?: number;
  'OS/2'?: {
    typoAscender?: number;
    typoDescender?: number;
    sCapHeight?: number;
    sxHeight?: number;
  };
}

function roundNum(n: number | undefined): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function extractMetrics(diskPath: string, variation?: Readonly<Record<string, number>>): FontMetricsPayload {
  const fk = variation ? loadFontkitVariation(diskPath, variation) : loadFontkitFont(diskPath);
  const m = fk as unknown as FontkitMetricsView;
  const os2 = m['OS/2'];
  const unitsPerEm = m.unitsPerEm || 1000;
  const ascender = os2?.typoAscender ?? m.ascent ?? Math.round(unitsPerEm * 0.8);
  const descender = os2?.typoDescender ?? m.descent ?? -Math.round(unitsPerEm * 0.2);
  const capHeight = m.capHeight ?? os2?.sCapHeight ?? Math.round(unitsPerEm * 0.7);
  const xHeight = m.xHeight ?? os2?.sxHeight ?? Math.round(unitsPerEm * 0.5);
  return { unitsPerEm, ascender, descender, capHeight, xHeight };
}

function quantizeCommand(cmd: OutlinePathCmd): OutlinePathCmd {
  const out: OutlinePathCmd = { type: cmd.type };
  if (cmd.x !== undefined) out.x = roundNum(cmd.x);
  if (cmd.y !== undefined) out.y = roundNum(cmd.y);
  if (cmd.x1 !== undefined) out.x1 = roundNum(cmd.x1);
  if (cmd.y1 !== undefined) out.y1 = roundNum(cmd.y1);
  if (cmd.x2 !== undefined) out.x2 = roundNum(cmd.x2);
  if (cmd.y2 !== undefined) out.y2 = roundNum(cmd.y2);
  return out;
}

export interface BakePrebakedOutlinesInput {
  categories: readonly GlyphCategory[];
  /** Map of `faceId` -> absolute or cwd-relative disk path. */
  faces: Readonly<Record<string, string>>;
  /** Optional variation coordinates to bake (e.g. default instance coords). */
  variation?: Readonly<Record<string, number>>;
}

export function bakePrebakedGlyphOutlines(input: BakePrebakedOutlinesInput): PrebakedGlyphOutlinesPayload {
  const metrics: Record<string, FontMetricsPayload> = {};
  const glyphs: Record<string, PrebakedGlyphEntry> = {};

  for (const [faceId, diskPath] of Object.entries(input.faces)) {
    if (!diskPath || !existsSync(diskPath)) continue;
    metrics[faceId] = extractMetrics(diskPath, input.variation);
    const fk = input.variation ? loadFontkitVariation(diskPath, input.variation) : loadFontkitFont(diskPath);
    const ot = loadOpentypeFont<NamedGlyphFont>(diskPath);

    for (const cat of input.categories) {
      for (const cell of cat.cells) {
        const gid =
          cell.mode === 'name'
            ? glyphIndexFromPostScriptName(ot, cell.key)
            : shapeFirstGlyphId(fk, cell.key, cat.features, cat.lang);
        if (gid <= 0) continue;

        let g;
        try {
          g = fk.getGlyph(gid);
        } catch {
          continue;
        }
        if (!g?.path?.commands) continue;

        const c = fontkitCommandsToPathCmds(g.path.commands).map(quantizeCommand);
        const bb = g.bbox;
        const entry: PrebakedGlyphEntry = {
          c,
          aw: roundNum(g.advanceWidth ?? 0),
          ...(bb && Number.isFinite(bb.minX) && Number.isFinite(bb.maxX)
            ? { bb: [roundNum(bb.minX), roundNum(bb.minY), roundNum(bb.maxX), roundNum(bb.maxY)] }
            : {}),
        };
        glyphs[`${faceId}::${cell.key}`] = entry;
      }
    }
  }

  return { version: 1, metrics, glyphs };
}
