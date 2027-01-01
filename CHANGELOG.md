# Changelog

**English** · [简体中文](./CHANGELOG.zh-CN.md)

All notable changes to `@pygmalion-y/typeface-kit` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2027-01-01

### Added
- **`fvar`/`STAT` Named Instances**: lifted `FontNamedInstance` into `src/types/font-source.ts`, auto-wired `inspectFontCapabilities().namedInstances` into `<Specimen />`, and added `toolbar.instances` selector (`data-part="instances"`, `el.setInstance()`) plus `'instances'` support in `toolbar.order`.
- **Auto `opsz` optical size lock**: when an `opsz` axis is present, added an `Auto` toggle (`font-optical-sizing: auto` vs. explicit `"opsz"` in `font-variation-settings` and `getCss()`, omitting `"opsz"` from `font-variation-settings` whenever Auto is active) and live slider tracking (`el.setAutoOpsz()`).
- **Waterfall mode (`mode="waterfall"`)**: added linked multi-size ramp rendering (`waterfallSizes`, defaulting to `[72, 56, 42, 32, 24, 18, 14, 12]`) with CSS custom-property inheritance so edits, weight, axes, OpenType hover previews, casing, and kerning update every row simultaneously.
- **Text casing, kerning & variable-axis animation**: added `toolbar.textCase` (`none` / `uppercase` / `capitalize` / `lowercase`), `toolbar.kerning` (`font-kerning: normal | none`), `toolbar.animateAxes` (smooth cosine ping-pong Play/Pause toggles with zero-jump phase alignment and CSS-toggled icons), `textCase`/`kerning` sync fields, new EN/ZH-CN labels, `play`/`pause` icons, and imperative methods (`setInstance`, `setTextCase`, `setKerning`, `setAutoOpsz`, `toggleAxisAnimation`, `stopAllAnimations`).
- **Pro `<glyph-inspector>` canvas inspection (zoom, pan, node coords & overlays)**: added `100%`–`800%` zoom and drag-pan (`Ctrl`/`⌘` + wheel, double-click, zoom buttons; pan suppresses axis-scrub while zoomed), live hovered node `(x, y)` font-unit coordinate readout (`findNearestGlyphNode`), Bounding Box overlay (`showBbox`, dashed ink bounds + `W × H`), Contour Direction overlay (`showDirection`, start ring + winding chevron), and `fvar`/`STAT` `namedInstances` selector (`data-part="instances"`, `el.setInstance()`).
- **Protection-aware Copy/Export menu & multi-token glyph search**: added `src/lib/glyph-copy.ts` (`char`, `unicode`, `html`, `css`, plus `svg-path`/`svg` **strictly restricted to `direct` unprotected mode**), `src/lib/glyph-search.ts` (multi-token match across char, label, Unicode, category, OpenType tags, and `locl` language), opt-in `categoryTabs`, `tf-glyph-copy` event, imperative methods (`setZoom`, `resetView`, `setOverlays`, `setInstance`, `setCategory`, `copyGlyph`, `getGlyphSvg`), and 5 new `KitControlClassNames` hooks.
- **Full Simplified Chinese documentation parity**: added `CHANGELOG.zh-CN.md`, `CONTRIBUTING.zh-CN.md`, `SECURITY.zh-CN.md`, and `fixtures/fonts/README.zh-CN.md` with bidirectional language switchers across every Markdown doc.

## [0.3.0] - 2026-12-31

### Added
- **Theme presets & structural headless mode**: added `@pygmalion-y/typeface-kit/styles/themes/editorial.css` (warm paper, hairline borders, sharp radii, flat elevation), `@pygmalion-y/typeface-kit/styles/themes/brutalist.css` (stark polarity, zero radii, monospace chrome, offset hard shadows), and `@pygmalion-y/typeface-kit/styles/headless.css` (layout and functional state rules with zero opinionated colors, borders, or shadows).
- **Stable `data-part` hooks & expanded `KitControlClassNames`**: added `data-part` attributes across `<Specimen />` / `<type-specimen>` and `<GlyphsInspector />` / `<glyph-inspector>` (both Astro SSR and standalone DOM renderers), plus 21 new optional host class hooks covering toolbars, sliders, button groups, swatches, presets, editors, canvas wrappers, search inputs, grids, and glyph cells.
- **Toolbar group ordering**: added `toolbar.order` (`'metrics' | 'presets' | 'swatches' | 'layout' | 'openType'`) and `resolveSpecimenToolbarOrder()` so hosts can reorder toolbar chrome or move chrome groups ahead of metrics.
- **`<glyph-inspector>` customization parity**:
  - Added `layout` (`'split' | 'split-reverse' | 'stacked'`) and `density` (`'comfortable' | 'compact'`) props/attributes in Astro, Web Component, standalone renderer, and Vue adapter.
  - Added 5 Light DOM slots (`toolbar-start`, `toolbar-end`, `canvas-actions`, `before-grid`, `after-grid`) preserved across standalone re-renders and reconciled safely in React/Vue.
  - Added `GlyphInspectorControllerHandle` and imperative element methods (`getState()`, `selectGlyph()`, `setWeight()`, `setAxis()`, `setAxes()`, `toggleOutlines()`, `setSearch()`), multi-axis imperative setters in `axis-controls.ts`, and non-destructive `layout`/`density`/`fontFamily`/`selectedWeight` prop patching.
- **Container-query responsive `<glyph-inspector>`**: added `container-type: inline-size; container-name: tf-gi;` on `.tf-gi-root`, parameterized layout tokens (`--tf-gi-layout-columns`, `--tf-gi-grid-cols`, `--tf-gi-canvas-height` and `-md`/`-sm` variants), and container-width helpers observed via `ResizeObserver` in `bind.ts` and `scroll-fades.ts`.

### Changed
- **Breaking:** `bindGlyphInspector(root)` now returns a `GlyphInspectorControllerHandle` (with `.dispose()` and imperative state methods) instead of a bare `() => void` cleanup function.
- React adapter (`react-factory.ts` / `dist/react.js`) now supports `children`, object/callback `ref` and `elementRef`, and `React.forwardRef`, while Vue adapter (`vue-factory.ts`) forwards default slots and exposes imperative methods via `ctx.expose` on both `TypefaceSpecimen` and `GlyphsInspector`.

### Fixed
- Fixed Astro `<Specimen />` not forwarding `toolbar-start`, `toolbar-end`, and `after-editor` slots into `<SpecimenBlock />` (now supports shared slots and per-block indexed overrides such as `toolbar-end-0`, using `Astro.slots.render()` to prevent empty ghost slot divs).
- Fixed Vue `TypefaceSpecimen` omitting v0.2.0 props (`chrome`, `density`, `syncGroup`, `syncFields`, `syncUrl`, `syncUrlPrefix`).
- Fixed React/Vue Light DOM slot reconciliation errors on relocated `[data-slot]`/`[slot]` nodes by overriding `appendChild`, `insertBefore`, and `removeChild` on both `<type-specimen>` and `<glyph-inspector>`.
- Fixed server/edge `endpoint` protection mode (`createGlyphOutlineHandler`) using `opentype.js`'s raw `variation.getTransform` instead of the spec-compliant TrueType `gvar` + IUP evaluator in `variable-glyph.ts`.

## [0.2.0] - 2026-12-31

### Added
- **Chrome & density presets** on `<Specimen />` and `<type-specimen>`: `chrome` (`'visible' | 'shy' | 'floating' | 'none'`) and `density` (`'comfortable' | 'compact'`), configurable per section, per playground, or via HTML attributes.
- **Granular toolbar composition**: toggle individual controls via `toolbar` (`weight`, `size`, `lineHeight`, `letterSpacing`, `align`, `columns`, `openType`, `swatches`, `presets`, `syncToggle`, `mobileDrawer`).
- **Built-in foundry controls**: foreground/background color swatches (`toolbar.swatches`), text presets (`toolbar.presets`), inline click-to-edit numeric slider values, and a collapsible mobile toolbar drawer (`toolbar.mobileDrawer`).
- **Multi-specimen sync & URL persistence**: link multiple specimens with `syncGroup` / `syncFields` (plus optional `toolbar.syncToggle`) using loop-guarded broadcasting, and opt into shareable URL state via `syncUrl: 'hash' | 'query'` and `syncUrlPrefix`.
- **Light DOM extension slots**: inject custom buttons or captions via `toolbar-start`, `toolbar-end`, and `after-editor` slots in Astro `<Specimen />` and `<type-specimen>` (preserved across client re-renders).
- **Imperative controller API**: call `getState()`, `setState()`, `setText()`, `setAxis()`, `toggleFeature()`, `setSwatch()`, `reset()`, and `getCss()` directly on `<type-specimen>` or the handle returned by `bindSpecimen()`.
- **Scoped theme islands**: added `.tf-light` / `.tf-dark` and `[data-tf-theme='light'|'dark']` overrides in `styles/tokens.css`, alongside `:where(:root)` zero-specificity token defaults.
- Added EN and ZH-CN localization strings (`presetsLabel`, `swatchesLabel`, `swatchReset`, `syncAllLabel`, `mobileMoreLabel`, `editValueAria`) and `sliders` / `link` icons.

### Changed
- **Breaking:** `<Specimen />` and `<type-specimen>` now default to `chrome="visible"` instead of hover-reveal. Pass `chrome="shy"` to keep the minimal hover-reveal toolbar.
- **Breaking:** `bindSpecimen(host)` now returns a `SpecimenControllerHandle` (with `.dispose()` and imperative state methods) instead of a bare `() => void` cleanup function.
- Extended `tf-change` event details with `source: 'user' | 'sync' | 'api'` and `swatch: { fg: string; bg: string } | null`.
- Aligned OpenType selector mutual exclusivity with CSS Fonts Level 4 and OpenType best practices:
  - Removed `ordn` (Ordinals) from `vertical-position` so it behaves as an independent contextual numeric toggle alongside `zero` and `frac`, and moved `ordn` under `Figures` in default presets and `inspectFontCapabilities()`.
  - Added exclusive groups for `fraction-style` (`frac` / `afrc`), `glyph-width` (`fwid` / `pwid` / `hwid` / `twid` / `qwid`), and `east-asian-variant` (`jp78` / `jp83` / `jp90` / `jp04` / `smpl` / `trad` / `hojo` / `nlck`), plus pairwise caps exclusivity so `smcp`+`c2sc` and `pcap`+`c2pc` remain combinable while conflicting with each other, `unic`, and `titl`.
  - Updated `normalizeExclusiveFeatures()` to use last-wins conflict resolution matching CSS `font-feature-settings` cascade order.
  - Added subtle radio-dot indicators and hairline pair dividers in `styles/specimen-opentype-panel.css` for `[data-exclusive-group]` options.

### Fixed
- Fixed `<type-specimen>` weight picker getting stuck at the initial `wght` value when `toolbar.axes` is disabled: `SpecimenBlock.astro` no longer emits a bare `"wght"` inline `--tf-editor-font-variation-settings` declaration when axis sliders are off, and `SpecimenController` (`scripts/specimen/controller.ts`) now hydrates initial `--tf-editor-font-variation-settings` axes into `state.axes` on init.
- Fixed italic options in the paired `Roman | Italic` weight picker rendering upright by raising `.tf-dropdown-option--italic` specificity to `.tf-dropdown-panel .tf-select-option.tf-dropdown-option--italic` in `styles/ui-controls.css` so it is no longer overridden by `font: inherit`.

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
