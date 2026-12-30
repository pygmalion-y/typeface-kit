/**
 * Pluggable WOFF2 decompression hook for direct (protection-OFF) Glyph Inspector mode.
 * `opentype.js` parses raw SFNT (`.otf` / `.ttf`), so consumers serving `.woff2` only can register
 * a decoder such as `wawoff2.decompress` once before the inspector boots.
 */

export type Woff2DecoderFn = (bytes: Uint8Array) => Promise<Uint8Array> | Uint8Array;

/** Big-endian `wOF2` magic signature (`0x774F4632`). */
const WOFF2_MAGIC = 0x774f4632;

let registeredDecoder: Woff2DecoderFn | null = null;

export function registerWoff2Decoder(decoder: Woff2DecoderFn): void {
  registeredDecoder = decoder;
}

export function clearWoff2Decoder(): void {
  registeredDecoder = null;
}

export function getRegisteredWoff2Decoder(): Woff2DecoderFn | null {
  return registeredDecoder;
}

export function isWoff2Bytes(bytes: ArrayBuffer | Uint8Array): boolean {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (view.byteLength < 4) return false;
  const sig =
    ((view[0]! << 24) | (view[1]! << 16) | (view[2]! << 8) | view[3]!) >>> 0;
  return sig === WOFF2_MAGIC;
}

export async function decodeFontBytesIfWoff2(
  raw: ArrayBuffer,
  decoder?: Woff2DecoderFn,
): Promise<ArrayBuffer> {
  if (!isWoff2Bytes(raw)) return raw;
  const activeDecoder = decoder ?? registeredDecoder;
  if (!activeDecoder) {
    throw new Error(
      'Received a WOFF2 font in direct Glyph Inspector mode, but no WOFF2 decoder is registered. Call registerWoff2Decoder(decompress) (e.g. from wawoff2), pass an .otf/.ttf servedUrl, or enable protection mode.',
    );
  }
  const decoded = await activeDecoder(new Uint8Array(raw));
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer;
}
