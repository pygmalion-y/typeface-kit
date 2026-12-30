# Changelog

All notable changes to `@pygmalion-y/typeface-kit` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.1] - 2026-12-30

### Added
- Dual-mode Web Components (`<type-specimen>` and `<glyph-inspector>`) with zero-CLS Astro SSR enhancement and standalone client rendering.
- Native Astro 6 / 7 components (`<Specimen />`, `<GlyphsInspector />`), `fromAstroFontData()`, and `typefaceKit()` integration.
- Framework adapters for React 18/19, Vue 3, Svelte 4/5, SolidJS, imperative JS/TS mount API, and zero-build CDN bundle.
- Layered CSS (`@layer typeface-kit.*`), `--tf-*` design tokens, built-in dark mode, and Tailwind v4 / shadcn/ui variable bridge (`styles/shadcn.css`).
- Built-in English and Simplified Chinese (`ZH_CN_*`) localization presets.
- Optional WOFF2 client decoder hook (`registerWoff2Decoder`).
- Optional font-protection infrastructure (`prebaked-json`, `endpoint` single-glyph handler, HMAC URL signing, edge guards, Vite leak-guard plugin, `prepareShowcaseFont`, and Astro 7.1+ `buildAstroCspConfig`).
