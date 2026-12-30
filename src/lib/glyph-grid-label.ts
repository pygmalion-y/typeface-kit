/**
 * Fallback grid label for a glyph key that is not a plain character: decodes `uni0063021B` -> `cț`.
 */
export function gridLabelForGlyphCell(cell: string): string {
  const uni = /^uni([0-9A-F]{4,})$/iu.exec(cell);
  if (uni) {
    const hex = uni[1];
    if (hex.length >= 4 && hex.length % 4 === 0) {
      let s = '';
      for (let i = 0; i < hex.length; i += 4) {
        s += String.fromCodePoint(parseInt(hex.slice(i, i + 4), 16));
      }
      if (s) return s;
    }
  }
  return cell;
}
