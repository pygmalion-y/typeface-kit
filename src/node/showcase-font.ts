/**
 * Opt-in build-time showcase / trial font preparation hook (Node only).
 * Validates that raw master binaries never live inside `public/`, records deterministic input checksums,
 * and invokes an optional custom transform (e.g. `fonttools` / `pyftsubset` watermarking and subsetting).
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export interface ShowcaseFontRequest {
  /** Absolute or cwd-relative path to the source master font (must NOT be inside `public/`). */
  inputPath: string;
  /** Destination path for the prepared showcase/trial webfont. */
  outputPath: string;
  /** Optional watermark text forwarded to a custom transform (e.g. `"Web Trial — Evaluation Only"`). */
  watermarkText?: string;
  /** Optional character subset string forwarded to a custom transform. */
  subsetChars?: string;
  /** Optional custom transformer writing the final showcase binary bytes. */
  transform?: (bytes: Uint8Array, meta: { watermarkText?: string; subsetChars?: string }) => Promise<Uint8Array> | Uint8Array;
  cwd?: string;
}

export interface ShowcaseFontResult {
  outputPath: string;
  checksum: string;
  cached: boolean;
  bytes: number;
}

function isInsidePublicDir(absPath: string, cwd: string): boolean {
  const pubDir = path.resolve(cwd, 'public');
  const rel = path.relative(pubDir, path.resolve(absPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Prepares a showcase/trial font artifact with checksum caching and `public/` master-leak protection.
 */
export async function prepareShowcaseFont(req: ShowcaseFontRequest): Promise<ShowcaseFontResult> {
  const cwd = req.cwd ?? process.cwd();
  const absIn = path.isAbsolute(req.inputPath) ? req.inputPath : path.resolve(cwd, req.inputPath);
  const absOut = path.isAbsolute(req.outputPath) ? req.outputPath : path.resolve(cwd, req.outputPath);

  if (isInsidePublicDir(absIn, cwd)) {
    throw new Error(
      `Refusing to read master font from public/ (${absIn}). Move master fonts outside public/ so raw files are never copied directly to dist/.`,
    );
  }
  if (!existsSync(absIn)) {
    throw new Error(`Master font not found: ${absIn}`);
  }

  const inputBytes = readFileSync(absIn);
  const hash = createHash('sha256');
  hash.update(inputBytes);
  hash.update(req.watermarkText ?? '');
  hash.update('\0');
  hash.update(req.subsetChars ?? '');
  const checksum = hash.digest('hex');

  const manifestPath = `${absOut}.meta.json`;
  if (existsSync(absOut) && existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(readFileSync(manifestPath, 'utf8')) as { checksum?: string; bytes?: number };
      if (prev.checksum === checksum && typeof prev.bytes === 'number') {
        return { outputPath: absOut, checksum, cached: true, bytes: prev.bytes };
      }
    } catch {
      /* Rebuild when manifest cannot be parsed. */
    }
  }

  mkdirSync(path.dirname(absOut), { recursive: true });
  let outBytesLen = inputBytes.byteLength;
  if (req.transform) {
    const transformed = await req.transform(new Uint8Array(inputBytes), {
      ...(req.watermarkText ? { watermarkText: req.watermarkText } : {}),
      ...(req.subsetChars ? { subsetChars: req.subsetChars } : {}),
    });
    writeFileSync(absOut, transformed);
    outBytesLen = transformed.byteLength;
  } else {
    copyFileSync(absIn, absOut);
  }

  writeFileSync(
    manifestPath,
    JSON.stringify({ checksum, bytes: outBytesLen, watermarkText: req.watermarkText ?? null }, null, 2),
  );
  return { outputPath: absOut, checksum, cached: false, bytes: outBytesLen };
}
