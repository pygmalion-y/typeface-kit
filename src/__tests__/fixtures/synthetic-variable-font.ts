/**
 * Generates a minimal, spec-compliant TrueType variable font (~1.2 KB) with
 * two glyphs (`.notdef` gid 0 and `'A'` U+0041 gid 1) and a single `wght`
 * axis (100–900, default 400) whose `gvar` deltas widen/narrow the contour.
 */

function u16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, false);
}

function i16(view: DataView, offset: number, value: number): void {
  view.setInt16(offset, value, false);
}

function u32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, false);
}

function fixed16_16(view: DataView, offset: number, value: number): void {
  view.setInt32(offset, Math.round(value * 65536), false);
}

function f2dot14(value: number): number {
  return Math.round(value * 16384);
}

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

function utf16BeBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i * 2] = (code >> 8) & 0xff;
    out[i * 2 + 1] = code & 0xff;
  }
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function pad4(bytes: Uint8Array): Uint8Array {
  const rem = bytes.length % 4;
  if (rem === 0) return bytes;
  const out = new Uint8Array(bytes.length + (4 - rem));
  out.set(bytes);
  return out;
}

function tableChecksum(bytes: Uint8Array): number {
  const padded = pad4(bytes);
  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) {
    sum = (sum + view.getUint32(i, false)) >>> 0;
  }
  return sum;
}

function buildHead(): Uint8Array {
  const buf = new Uint8Array(54);
  const v = new DataView(buf.buffer);
  u16(v, 0, 1); // majorVersion
  u16(v, 2, 0); // minorVersion
  fixed16_16(v, 4, 1); // fontRevision
  u32(v, 8, 0); // checkSumAdjustment (patched after assembly)
  u32(v, 12, 0x5f0f3cf5); // magicNumber
  u16(v, 16, 0x000b); // flags
  u16(v, 18, 1000); // unitsPerEm
  // created & modified timestamps left as 0
  i16(v, 36, 100); // xMin
  i16(v, 38, 0); // yMin
  i16(v, 40, 500); // xMax
  i16(v, 42, 700); // yMax
  u16(v, 44, 0); // macStyle
  u16(v, 46, 8); // lowestRecPPEM
  i16(v, 48, 2); // fontDirectionHint
  i16(v, 50, 1); // indexToLocFormat (long 32-bit offsets)
  i16(v, 52, 0); // glyphDataFormat
  return buf;
}

function buildHhea(): Uint8Array {
  const buf = new Uint8Array(36);
  const v = new DataView(buf.buffer);
  u16(v, 0, 1); // majorVersion
  u16(v, 2, 0); // minorVersion
  i16(v, 4, 800); // ascender
  i16(v, 6, -200); // descender
  i16(v, 8, 0); // lineGap
  u16(v, 10, 600); // advanceWidthMax
  i16(v, 12, 0); // minLeftSideBearing
  i16(v, 14, 0); // minRightSideBearing
  i16(v, 16, 500); // xMaxExtent
  i16(v, 18, 1); // caretSlopeRise
  i16(v, 20, 0); // caretSlopeRun
  i16(v, 22, 0); // caretOffset
  i16(v, 32, 0); // metricDataFormat
  u16(v, 34, 2); // numberOfHMetrics
  return buf;
}

function buildMaxp(): Uint8Array {
  const buf = new Uint8Array(32);
  const v = new DataView(buf.buffer);
  u32(v, 0, 0x00010000); // version 1.0
  u16(v, 4, 2); // numGlyphs
  u16(v, 6, 4); // maxPoints
  u16(v, 8, 1); // maxContours
  u16(v, 14, 2); // maxZones
  return buf;
}

function buildHmtx(): Uint8Array {
  const buf = new Uint8Array(8);
  const v = new DataView(buf.buffer);
  u16(v, 0, 500); // gid 0 advanceWidth
  i16(v, 2, 0); // gid 0 lsb
  u16(v, 4, 600); // gid 1 advanceWidth
  i16(v, 6, 100); // gid 1 lsb
  return buf;
}

function buildOs2(): Uint8Array {
  const buf = new Uint8Array(96);
  const v = new DataView(buf.buffer);
  u16(v, 0, 4); // version
  i16(v, 2, 550); // xAvgCharWidth
  u16(v, 4, 400); // usWeightClass
  u16(v, 6, 5); // usWidthClass
  u16(v, 8, 0); // fsType
  i16(v, 10, 650);
  i16(v, 12, 600);
  i16(v, 14, 0);
  i16(v, 16, 75);
  i16(v, 18, 650);
  i16(v, 20, 600);
  i16(v, 22, 0);
  i16(v, 24, 350);
  i16(v, 26, 50);
  i16(v, 28, 300);
  u32(v, 42, 1); // ulUnicodeRange1: Basic Latin
  buf.set(asciiBytes('PYGM'), 58); // achVendID
  u16(v, 62, 0x0040); // fsSelection: REGULAR
  u16(v, 64, 0x0041); // usFirstCharIndex
  u16(v, 66, 0x0041); // usLastCharIndex
  i16(v, 68, 800); // sTypoAscender
  i16(v, 70, -200); // sTypoDescender
  i16(v, 72, 0); // sTypoLineGap
  u16(v, 74, 800); // usWinAscent
  u16(v, 76, 200); // usWinDescent
  u32(v, 78, 1); // ulCodePageRange1
  i16(v, 86, 500); // sxHeight
  i16(v, 88, 700); // sCapHeight
  u16(v, 90, 0); // usDefaultChar
  u16(v, 92, 32); // usBreakChar
  u16(v, 94, 1); // usMaxContext
  return buf;
}

function buildCmap(): Uint8Array {
  // Format 4 subtable mapping U+0041 ('A') -> gid 1
  const sub = new Uint8Array(32);
  const sv = new DataView(sub.buffer);
  u16(sv, 0, 4); // format
  u16(sv, 2, 32); // length
  u16(sv, 4, 0); // language
  u16(sv, 6, 4); // segCountX2 (2 segments)
  u16(sv, 8, 4); // searchRange
  u16(sv, 10, 1); // entrySelector
  u16(sv, 12, 0); // rangeShift
  u16(sv, 14, 0x0041); // endCode[0]
  u16(sv, 16, 0xffff); // endCode[1]
  u16(sv, 18, 0); // reservedPad
  u16(sv, 20, 0x0041); // startCode[0]
  u16(sv, 22, 0xffff); // startCode[1]
  i16(sv, 24, 1 - 0x0041); // idDelta[0]
  i16(sv, 26, 1); // idDelta[1]
  u16(sv, 28, 0); // idRangeOffset[0]
  u16(sv, 30, 0); // idRangeOffset[1]

  const header = new Uint8Array(12);
  const hv = new DataView(header.buffer);
  u16(hv, 0, 0); // version
  u16(hv, 2, 1); // numTables
  u16(hv, 4, 3); // platformID (Windows)
  u16(hv, 6, 1); // encodingID (Unicode BMP)
  u32(hv, 8, 12); // offset
  return concatBytes([header, sub]);
}

function buildName(): Uint8Array {
  const entries: readonly (readonly [number, string])[] = [
    [1, 'Synthetic VF'],
    [2, 'Regular'],
    [4, 'Synthetic VF Regular'],
    [6, 'SyntheticVF-Regular'],
    [256, 'Weight'],
  ];
  const encoded = entries.map(([id, text]) => ({ id, data: utf16BeBytes(text) }));
  const header = new Uint8Array(6 + encoded.length * 12);
  const v = new DataView(header.buffer);
  u16(v, 0, 0); // format
  u16(v, 2, encoded.length); // count
  u16(v, 4, header.length); // stringOffset
  let offset = 0;
  for (let i = 0; i < encoded.length; i++) {
    const entry = encoded[i]!;
    const base = 6 + i * 12;
    u16(v, base, 3); // platformID (Windows)
    u16(v, base + 2, 1); // encodingID (Unicode BMP)
    u16(v, base + 4, 0x0409); // languageID (en-US)
    u16(v, base + 6, entry.id);
    u16(v, base + 8, entry.data.length);
    u16(v, base + 10, offset);
    offset += entry.data.length;
  }
  return concatBytes([header, ...encoded.map((e) => e.data)]);
}

function buildPost(): Uint8Array {
  const buf = new Uint8Array(32);
  const v = new DataView(buf.buffer);
  u32(v, 0, 0x00030000); // format 3.0
  i16(v, 8, -100); // underlinePosition
  i16(v, 10, 50); // underlineThickness
  return buf;
}

function buildGlyfAndLoca(): { glyf: Uint8Array; loca: Uint8Array } {
  // gid 0 (.notdef): empty
  // gid 1 ('A'): 4-point rectangle (100,0) -> (100,700) -> (500,700) -> (500,0)
  const g1 = new Uint8Array(34);
  const v = new DataView(g1.buffer);
  i16(v, 0, 1); // numberOfContours
  i16(v, 2, 100); // xMin
  i16(v, 4, 0); // yMin
  i16(v, 6, 500); // xMax
  i16(v, 8, 700); // yMax
  u16(v, 10, 3); // endPtsOfContours[0]
  u16(v, 12, 0); // instructionLength
  // flags: 4 on-curve points with 16-bit signed dx/dy
  g1[14] = 0x01;
  g1[15] = 0x01;
  g1[16] = 0x01;
  g1[17] = 0x01;
  // x deltas: 100, 0, 400, 0
  i16(v, 18, 100);
  i16(v, 20, 0);
  i16(v, 22, 400);
  i16(v, 24, 0);
  // y deltas: 0, 700, 0, -700
  i16(v, 26, 0);
  i16(v, 28, 700);
  i16(v, 30, 0);
  i16(v, 32, -700);

  const glyf = pad4(g1);
  const loca = new Uint8Array(12); // 3 x uint32
  const lv = new DataView(loca.buffer);
  u32(lv, 0, 0);
  u32(lv, 4, 0);
  u32(lv, 8, glyf.length);
  return { glyf, loca };
}

function buildFvar(): Uint8Array {
  const buf = new Uint8Array(36); // 16-byte header + 20-byte axis record
  const v = new DataView(buf.buffer);
  u16(v, 0, 1); // majorVersion
  u16(v, 2, 0); // minorVersion
  u16(v, 4, 16); // axesArrayOffset
  u16(v, 6, 2); // reserved
  u16(v, 8, 1); // axisCount
  u16(v, 10, 20); // axisSize
  u16(v, 12, 0); // instanceCount
  u16(v, 14, 8); // instanceSize (4 + axisCount * 4)
  // Axis 0: wght (100..900, default 400)
  buf.set(asciiBytes('wght'), 16);
  fixed16_16(v, 20, 100);
  fixed16_16(v, 24, 400);
  fixed16_16(v, 28, 900);
  u16(v, 32, 0); // flags
  u16(v, 34, 256); // axisNameID ('Weight')
  return buf;
}

function buildTupleData(xDelta: number): Uint8Array {
  // Packed private point numbers: count=3, run header=0x02 (3 uint8 deltas), points [2, 3, 5] -> deltas [2, 1, 2]
  // X deltas: 3 signed int8 values; Y deltas: 3 zeros
  return new Uint8Array([0x03, 0x02, 2, 1, 2, 0x02, xDelta & 0xff, xDelta & 0xff, xDelta & 0xff, 0x82]);
}

function buildGvar(): Uint8Array {
  const boldData = buildTupleData(80);
  const lightData = buildTupleData(-60);

  // glyphVariationData header (4 bytes) + 2 TupleVariationHeaders (6 bytes each) = 16 bytes
  const gvHeader = new Uint8Array(16);
  const hv = new DataView(gvHeader.buffer);
  u16(hv, 0, 2); // tupleVariationCount = 2
  u16(hv, 2, 16); // dataOffset

  // Tuple 0: peak +1.0 (wght=900)
  u16(hv, 4, boldData.length);
  u16(hv, 6, 0xa000); // EMBEDDED_PEAK_TUPLE | PRIVATE_POINT_NUMBERS
  i16(hv, 8, f2dot14(1));

  // Tuple 1: peak -1.0 (wght=100)
  u16(hv, 10, lightData.length);
  u16(hv, 12, 0xa000); // EMBEDDED_PEAK_TUPLE | PRIVATE_POINT_NUMBERS
  i16(hv, 14, f2dot14(-1));

  const g1Var = concatBytes([gvHeader, boldData, lightData]);

  // gvar header (20 bytes) + 3 uint32 offsets (12 bytes) = 32 bytes
  const gvarHeader = new Uint8Array(32);
  const gv = new DataView(gvarHeader.buffer);
  u16(gv, 0, 1); // majorVersion
  u16(gv, 2, 0); // minorVersion
  u16(gv, 4, 1); // axisCount
  u16(gv, 6, 0); // sharedTupleCount
  u32(gv, 8, 32); // sharedTuplesOffset
  u16(gv, 12, 2); // glyphCount
  u16(gv, 14, 1); // flags: Offset32
  u32(gv, 16, 32); // glyphVariationDataArrayOffset
  u32(gv, 20, 0); // gid 0 start
  u32(gv, 24, 0); // gid 0 end / gid 1 start
  u32(gv, 28, g1Var.length); // gid 1 end

  return concatBytes([gvarHeader, g1Var]);
}

export function createSyntheticVariableTtf(): Uint8Array {
  const { glyf, loca } = buildGlyfAndLoca();
  const rawTables: Record<string, Uint8Array> = {
    'OS/2': buildOs2(),
    cmap: buildCmap(),
    fvar: buildFvar(),
    glyf,
    gvar: buildGvar(),
    head: buildHead(),
    hhea: buildHhea(),
    hmtx: buildHmtx(),
    loca,
    maxp: buildMaxp(),
    name: buildName(),
    post: buildPost(),
  };

  const tags = Object.keys(rawTables).sort();
  const numTables = tags.length;
  const maxPow2 = 1 << Math.floor(Math.log2(numTables));
  const searchRange = maxPow2 * 16;
  const entrySelector = Math.floor(Math.log2(numTables));
  const rangeShift = numTables * 16 - searchRange;

  const headerSize = 12 + numTables * 16;
  const offsetTable = new Uint8Array(headerSize);
  const ov = new DataView(offsetTable.buffer);
  u32(ov, 0, 0x00010000); // TrueType sfntVersion
  u16(ov, 4, numTables);
  u16(ov, 6, searchRange);
  u16(ov, 8, entrySelector);
  u16(ov, 10, rangeShift);

  let currentOffset = headerSize;
  let headOffset = 0;
  const paddedTables: Uint8Array[] = [];

  for (let i = 0; i < numTables; i++) {
    const tag = tags[i]!;
    const raw = rawTables[tag]!;
    const padded = pad4(raw);
    const recOffset = 12 + i * 16;
    offsetTable.set(asciiBytes(tag), recOffset);
    u32(ov, recOffset + 4, tableChecksum(raw));
    u32(ov, recOffset + 8, currentOffset);
    u32(ov, recOffset + 12, raw.length);
    if (tag === 'head') headOffset = currentOffset;
    paddedTables.push(padded);
    currentOffset += padded.length;
  }

  const font = concatBytes([offsetTable, ...paddedTables]);
  const wholeSum = tableChecksum(font);
  const fv = new DataView(font.buffer, font.byteOffset, font.byteLength);
  u32(fv, headOffset + 8, (0xb1b0afba - wholeSum) >>> 0);
  return font;
}
