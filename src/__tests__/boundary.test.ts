import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const KIT_SRC = path.resolve(import.meta.dirname, '..');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === '__tests__') continue;
      out.push(...walkFiles(full));
    } else if (/\.(ts|js|mjs|astro|css)$/u.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const ALL_SOURCE_FILES = walkFiles(KIT_SRC);

describe('@pygmalion-y/typeface-kit package boundaries', () => {
  it('contains no host path aliases', () => {
    const aliasRe = /@(i18n|data|components|lib|scripts|styles|assets|views|layouts)\//u;
    const hits = ALL_SOURCE_FILES.filter((file) => aliasRe.test(readFileSync(file, 'utf8'))).map((f) =>
      path.relative(KIT_SRC, f),
    );
    expect(hits).toEqual([]);
  });

  it('contains no host identifiers, font names, or host class/token prefixes', () => {
    const hostRe =
      /\b(hanabi|hibana)\b|pygmalion\.xyz|pygmalion-astro|rgb\(255,\s*255,\s*242\)|pyg-|--typeface-|--glyph-inspector-/iu;
    const hits: string[] = [];
    for (const file of ALL_SOURCE_FILES) {
      const content = readFileSync(file, 'utf8');
      const match = hostRe.exec(content);
      if (match) hits.push(`${path.relative(KIT_SRC, file)}: ${match[0]}`);
    }
    expect(hits).toEqual([]);
  });

  it('keeps client scripts free of unsafe HTML/eval sinks and Node-only imports', () => {
    const scriptFiles = ALL_SOURCE_FILES.filter((f) => f.includes(`${path.sep}scripts${path.sep}`));
    expect(scriptFiles.length).toBeGreaterThan(0);
    const sinkRe = /\b(innerHTML|outerHTML|insertAdjacentHTML|eval)\s*\(|\binnerHTML\s*=|\bouterHTML\s*=/u;
    const nodeRe = /from\s+['"](node:|fontkit['"])/u;
    const hits: string[] = [];
    for (const file of scriptFiles) {
      const content = readFileSync(file, 'utf8');
      if (sinkRe.test(content)) hits.push(`${path.relative(KIT_SRC, file)}: unsafe sink`);
      if (nodeRe.test(content)) hits.push(`${path.relative(KIT_SRC, file)}: node/fontkit import`);
    }
    expect(hits).toEqual([]);
  });

  it('keeps runtime-agnostic protection modules free of node:* and fontkit imports', () => {
    const files = ['signing.ts', 'edge-guard.ts', 'csp.ts', 'outline-handler.ts'].map((name) =>
      path.join(KIT_SRC, 'protection', name),
    );
    const nodeRe = /from\s+['"](node:|fontkit['"])/u;
    const hits = files
      .filter((file) => nodeRe.test(readFileSync(file, 'utf8')))
      .map((f) => path.relative(KIT_SRC, f));
    expect(hits).toEqual([]);
  });

  it('never writes explicit -webkit-backdrop-filter in source CSS (LightningCSS auto-prefix bug)', () => {
    const cssFiles = ALL_SOURCE_FILES.filter((f) => f.endsWith('.css'));
    expect(cssFiles.length).toBeGreaterThan(0);
    const hits = cssFiles
      .filter((file) => /-webkit-backdrop-filter/iu.test(readFileSync(file, 'utf8')))
      .map((f) => path.relative(KIT_SRC, f));
    expect(hits).toEqual([]);
  });
});
