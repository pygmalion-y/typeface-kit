/**
 * Builds publish-ready `dist/` artifacts for `@pygmalion-y/typeface-kit`:
 *  - `.d.ts` declarations via `tsc -p tsconfig.build.json`
 *  - ESM `.js` modules via `esbuild` with rewritten relative `.js` specifiers
 *  - Published framework entrypoints (`dist/react.js`, `dist/vue.js`, `dist/svelte.js`, `dist/solid.js`) + `.d.ts`
 *  - Browser-ready minified, code-split CDN ESM bundle under `dist/cdn/`
 *  - `.astro` components & `.css` stylesheets copied verbatim + concatenated `dist/styles/bundle.css`
 *  - Automated boundary guards ensuring zero `node:*` / `fontkit` leaks into browser or CDN outputs
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(PKG_ROOT, 'src');
const DIST_DIR = path.join(PKG_ROOT, 'dist');
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const BUNDLE_CSS_ORDER = [
  'tokens.css',
  'ui-controls.css',
  'toolbar.css',
  'specimen-base.css',
  'specimen-toolbar.css',
  'specimen-opentype-panel.css',
  'glyph-inspector.css',
];

function walkFiles(dir, predicate) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === '__tests__') continue;
      out.push(...walkFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function resolveRelativeSpecifier(fromFile, spec) {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
  if (/\.(js|mjs|cjs|json|css|astro)$/u.test(spec)) return spec;
  const baseDir = path.dirname(fromFile);
  const abs = path.resolve(baseDir, spec);
  if (existsSync(`${abs}.ts`) || existsSync(`${abs}.js`)) return `${spec}.js`;
  if (existsSync(path.join(abs, 'index.ts')) || existsSync(path.join(abs, 'index.js'))) {
    return `${spec.replace(/\/+$/u, '')}/index.js`;
  }
  return `${spec}.js`;
}

function rewriteRelativeEsmImports(code, srcFile) {
  return code
    .replace(/(\b(?:from|import)\s+)(['"])(\.[^'"]+)\2/gu, (_m, prefix, q, spec) => {
      return `${prefix}${q}${resolveRelativeSpecifier(srcFile, spec)}${q}`;
    })
    .replace(/(\bimport\s*\(\s*)(['"])(\.[^'"]+)\2(\s*\))/gu, (_m, prefix, q, spec, suffix) => {
      return `${prefix}${q}${resolveRelativeSpecifier(srcFile, spec)}${q}${suffix}`;
    });
}

function findTscBinary() {
  const pkgLocal = path.join(PKG_ROOT, 'node_modules/.bin/tsc');
  if (existsSync(pkgLocal)) return pkgLocal;
  const parentLocal = path.resolve(PKG_ROOT, '../../node_modules/.bin/tsc');
  if (existsSync(parentLocal)) return parentLocal;
  return 'tsc';
}

rmSync(DIST_DIR, { recursive: true, force: true });
mkdirSync(DIST_DIR, { recursive: true });

// 1. Type declarations
execFileSync(findTscBinary(), ['-p', path.join(PKG_ROOT, 'tsconfig.build.json')], {
  cwd: PKG_ROOT,
  stdio: 'inherit',
});

// 2. Compile TS -> ESM JS with explicit `.js` relative import specifiers
const tsFiles = walkFiles(SRC_DIR, (f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.d.ts'));
for (const srcFile of tsFiles) {
  const rel = path.relative(SRC_DIR, srcFile);
  const outFile = path.join(DIST_DIR, rel.replace(/\.ts$/u, '.js'));
  mkdirSync(path.dirname(outFile), { recursive: true });
  const source = readFileSync(srcFile, 'utf8');
  const result = esbuild.transformSync(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    sourcefile: srcFile,
  });
  writeFileSync(outFile, rewriteRelativeEsmImports(result.code, srcFile), 'utf8');
}

// 3. Emit direct framework entrypoints bound to optional peers
writeFileSync(
  path.join(DIST_DIR, 'react.js'),
  `import { createElement, forwardRef, useEffect, useRef } from 'react';
import { createReactAdapters } from './adapters/react-factory.js';

export { createReactAdapters };
export const { TypefaceSpecimen, GlyphsInspector } = createReactAdapters({
  createElement,
  forwardRef,
  useEffect,
  useRef,
});
`,
  'utf8',
);
writeFileSync(
  path.join(DIST_DIR, 'react.d.ts'),
  `import type {
  GlyphInspectorAdapterProps,
  ReactGlyphInspectorAdapterProps,
  ReactRuntimeLike,
  ReactSpecimenAdapterProps,
  SpecimenAdapterProps,
} from './adapters/react-factory.js';

export { createReactAdapters } from './adapters/react-factory.js';
export type {
  GlyphInspectorAdapterProps,
  ReactGlyphInspectorAdapterProps,
  ReactRuntimeLike,
  ReactSpecimenAdapterProps,
  SpecimenAdapterProps,
};
export declare function TypefaceSpecimen(props: ReactSpecimenAdapterProps): unknown;
export declare function GlyphsInspector(props: ReactGlyphInspectorAdapterProps): unknown;
`,
  'utf8',
);

writeFileSync(
  path.join(DIST_DIR, 'vue.js'),
  `import { defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createVueAdapters } from './adapters/vue-factory.js';

export { createVueAdapters };
export const { TypefaceSpecimen, GlyphsInspector } = createVueAdapters({
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
});
`,
  'utf8',
);
writeFileSync(
  path.join(DIST_DIR, 'vue.d.ts'),
  `import type {
  GlyphInspectorAdapterProps,
  SpecimenAdapterProps,
  VueRuntimeLike,
} from './adapters/vue-factory.js';

export { createVueAdapters } from './adapters/vue-factory.js';
export type { GlyphInspectorAdapterProps, SpecimenAdapterProps, VueRuntimeLike };
export declare const TypefaceSpecimen: unknown;
export declare const GlyphsInspector: unknown;
`,
  'utf8',
);

writeFileSync(
  path.join(DIST_DIR, 'svelte.js'),
  `export * from './adapters/svelte.js';\n`,
  'utf8',
);
writeFileSync(
  path.join(DIST_DIR, 'svelte.d.ts'),
  `export * from './adapters/svelte.js';\n`,
  'utf8',
);

writeFileSync(
  path.join(DIST_DIR, 'solid.js'),
  `export * from './adapters/solid.js';\n`,
  'utf8',
);
writeFileSync(
  path.join(DIST_DIR, 'solid.d.ts'),
  `export * from './adapters/solid.js';\n`,
  'utf8',
);

// 4. Copy `.astro` components (rewriting extensionless relative imports to `.js`) and CSS stylesheets + build single-request `dist/styles/bundle.css`
const astroComponents = walkFiles(path.join(SRC_DIR, 'components'), (f) => f.endsWith('.astro'));
for (const srcFile of astroComponents) {
  const rel = path.relative(SRC_DIR, srcFile);
  const outFile = path.join(DIST_DIR, rel);
  mkdirSync(path.dirname(outFile), { recursive: true });
  const source = readFileSync(srcFile, 'utf8');
  writeFileSync(outFile, rewriteRelativeEsmImports(source, srcFile), 'utf8');
}
cpSync(path.join(SRC_DIR, 'styles'), path.join(DIST_DIR, 'styles'), { recursive: true });

const bundleCss = BUNDLE_CSS_ORDER.map((name) => readFileSync(path.join(SRC_DIR, 'styles', name), 'utf8')).join('\n\n');
writeFileSync(path.join(DIST_DIR, 'styles', 'bundle.css'), bundleCss, 'utf8');

// 5. Build code-split, minified browser CDN ESM bundle (`dist/cdn/typeface-kit.js`)
const cdnOut = path.join(DIST_DIR, 'cdn');
mkdirSync(cdnOut, { recursive: true });
await esbuild.build({
  entryPoints: { 'typeface-kit': path.join(SRC_DIR, 'cdn.ts') },
  outdir: cdnOut,
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  logLevel: 'silent',
});

// 6. Guard runtime-agnostic & CDN outputs against Node-only / fontkit leaks
const badRe = /from\s+['"](?:node:|fontkit['"])/u;
const guardedFiles = [
  'index.js',
  'elements.js',
  'cdn.js',
  'react.js',
  'vue.js',
  'svelte.js',
  'solid.js',
  'protection/signing.js',
  'protection/edge-guard.js',
  'protection/csp.js',
  'protection/outline-handler.js',
];
for (const rel of guardedFiles) {
  const content = readFileSync(path.join(DIST_DIR, rel), 'utf8');
  if (badRe.test(content)) {
    throw new Error(`Forbidden node:/fontkit import leaked into dist/${rel}`);
  }
}

const cdnJsFiles = walkFiles(cdnOut, (f) => f.endsWith('.js'));
for (const cdnFile of cdnJsFiles) {
  const content = readFileSync(cdnFile, 'utf8');
  if (badRe.test(content) || /\bfontkit\b/u.test(content)) {
    throw new Error(`Forbidden node:/fontkit reference leaked into ${path.relative(PKG_ROOT, cdnFile)}`);
  }
}

const rawTsInDist = walkFiles(DIST_DIR, (f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
if (rawTsInDist.length > 0) {
  throw new Error(
    `Raw .ts files leaked into dist/: ${rawTsInDist.map((f) => path.relative(DIST_DIR, f)).join(', ')}`,
  );
}

console.log(
  `Built ${tsFiles.length} JS modules + 4 framework entrypoints + ${cdnJsFiles.length} CDN chunks + declarations + styles + Astro components into dist/.`,
);
