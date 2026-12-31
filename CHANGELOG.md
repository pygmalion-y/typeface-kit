# Changelog

All notable changes to `@pygmalion-y/typeface-kit` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.5] - 2026-12-30

### Fixed
- Replaced `opentype.js` 2.0.x's `gvar` variation transform in `<glyph-inspector>` (`variable-glyph.ts`) with a spec-compliant TrueType `gvar` tuple + IUP (Interpolation of Untouched Points) evaluator that interpolates every active tuple against the original un-varied contour points, accumulates floating-point deltas across all tuples (including composite glyphs, `avar` clamping, and intermediate regions), and rounds once at the end—fixing distorted outlines on multi-axis TrueType variable fonts such as Inter Variable (`wght` + `opsz`).

## [0.1.4] - 2026-12-30

### Changed
- Upgraded the zero-dependency default UI to a deeper **shadcn/ui (New York / Zinc)** aesthetic across `<type-specimen>` and `<glyph-inspector>`: custom filled-track `<Slider>` controls (synced via vanilla JS `--tf-range-progress`), `<Select>` triggers/popovers with right-aligned checkmarks, `<Toggle>` / `<Badge>` chips, `<Input>` glyph search, segmented `ToggleGroup` pills, `shadow-xs` surfaces, and `--tf-ring` focus rings.
- Added `--tf-muted`, `--tf-ring`, `--tf-shadow-xs`, `--tf-shadow-sm`, and `--tf-slider-*` (`track-h`, `thumb-size`, `track`, `range`, `thumb-bg`, `thumb-border`) tokens in `styles/tokens.css`, and mapped `--muted`, `--ring`, and slider tokens inside `styles/shadcn.css`.
- Redesigned README and social preview assets (`screenshots/social-preview.png`, `screenshots/specimen-demo.webp`, `screenshots/glyph-inspector-demo.webp`) captured live from the real default UI with zero mockups.

## [0.1.3] - 2026-12-30

### Added
- Added animated `<type-specimen>` preview (`screenshots/specimen-demo.webp`) to `README.md` and `README.zh-CN.md`.

### Fixed
- Locked `<glyph-inspector>` canvas scaling to constant font-wide metrics (`boundsTop`/`boundsBottom` and a `1.25 × unitsPerEm` horizontal reference width) instead of shrinking per-glyph bounds, preventing metric guides and glyphs from zooming out while scrubbing variable axes or switching between narrow and wide glyphs.
- Added theme-agnostic `destination-out` horizontal edge fades when unusually wide glyphs (such as multi-letter ligatures or extreme `wdth`/`wght` combinations) overflow the canvas, keeping vertical metric guides and advance-width labels crisp.

## [0.1.2] - 2026-12-30

### Changed
- Redesigned `README.md` and added Simplified Chinese `README.zh-CN.md` (included in npm package `files`) with visual specimens, live badges, comparison table, and FAQ.
- Added GitHub community health & citation metadata (`CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `CITATION.cff`) and expanded npm `keywords`.

## [0.1.1] - 2026-12-30

### Added
- Dual-mode Web Components (`<type-specimen>` and `<glyph-inspector>`) with zero-CLS Astro SSR enhancement and standalone client rendering.
- Native Astro 6 / 7 components (`<Specimen />`, `<GlyphsInspector />`), `fromAstroFontData()`, and `typefaceKit()` integration.
- Framework adapters for React 18/19, Vue 3, Svelte 4/5, SolidJS, imperative JS/TS mount API, and zero-build CDN bundle.
- Layered CSS (`@layer typeface-kit.*`), `--tf-*` design tokens, built-in dark mode, and Tailwind v4 / shadcn/ui variable bridge (`styles/shadcn.css`).
- Built-in English and Simplified Chinese (`ZH_CN_*`) localization presets.
- Optional WOFF2 client decoder hook (`registerWoff2Decoder`).
- Optional font-protection infrastructure (`prebaked-json`, `endpoint` single-glyph handler, HMAC URL signing, edge guards, Vite leak-guard plugin, `prepareShowcaseFont`, and Astro 7.1+ `buildAstroCspConfig`).
