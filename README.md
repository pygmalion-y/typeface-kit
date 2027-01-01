<div align="center">

<img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/social-preview.png" alt="@pygmalion-y/typeface-kit — Interactive typeface specimens and Bézier glyph inspectors" width="100%" />

# `@pygmalion-y/typeface-kit`

**Drop-in interactive typeface specimens, variable-font playgrounds, and Bézier glyph inspectors for the web.**

Ship a foundry-grade font tester and glyph viewer in Astro, React, Vue, Svelte, Solid, Web Components, or plain HTML—with zero layout shift and optional commercial font protection.

[![CI](https://github.com/pygmalion-y/typeface-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/pygmalion-y/typeface-kit/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40pygmalion-y%2Ftypeface-kit?style=flat&color=18181b)](https://www.npmjs.com/package/@pygmalion-y/typeface-kit)
[![npm downloads](https://img.shields.io/npm/dm/%40pygmalion-y%2Ftypeface-kit?style=flat&color=18181b)](https://www.npmjs.com/package/@pygmalion-y/typeface-kit)
[![License: MIT](https://img.shields.io/badge/License-MIT-18181b.svg)](./LICENSE)
[![Node >=22](https://img.shields.io/badge/node-%3E%3D22.0.0-18181b.svg)](./package.json)
[![GitHub stars](https://img.shields.io/github/stars/pygmalion-y/typeface-kit?style=flat&color=18181b)](https://github.com/pygmalion-y/typeface-kit/stargazers)


**English** · [简体中文](./README.zh-CN.md)

[Demo](#see-it-in-action) · [Features](#whats-included) · [Quick Start](#quick-start) · [Customization](#customization-slots--multi-specimen-sync) · [Frameworks](#framework-adapters--imperative-api) · [Styling](#styling-css-layers--dark-mode) · [Protection](#font-protection-optional) · [FAQ](#faq)

</div>

---

## See It in Action

<p align="center">
  <img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/specimen-demo.webp" alt="Live default UI of &lt;type-specimen&gt; scrubbing font size, toggling alignment, OpenType features, Copy CSS, and dark mode in Hibana Regular" width="100%" />
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/glyph-inspector-demo.webp" alt="Live default UI of &lt;glyph-inspector&gt; toggling Bézier outlines, inspecting glyphs, filtering search, and switching to dark mode in Hibana Regular" width="100%" />
</p>

> **Live production showcase:** Used on [pygmalion.xyz](https://pygmalion.xyz/typefaces/hibana) to power interactive typeface specimens and glyph inspection.

## Built For

- **Independent type foundries** publishing interactive variable-font specimens, OpenType feature demos, and searchable glyph sets—without exposing unreleased or commercial `.otf`/`.woff2` masters.
- **Design studios & portfolio sites** showcasing custom typefaces with zero Cumulative Layout Shift (CLS), automatic dark mode, and one-line Tailwind v4 / shadcn/ui theming.
- **Design-system & web teams** documenting brand typography across Astro, React, Vue, Svelte, Solid, or static HTML from a single zero-lock-in component kit.

## What's Included

`@pygmalion-y/typeface-kit` ships two composable, framework-agnostic UI primitives powered by **dual-mode Web Components**—enhancing pre-rendered Astro HTML in place (zero CLS) or self-rendering in any browser environment.

| Component | Astro | Web Component | Highlights |
| --- | --- | --- | --- |
| **Specimen** | `<Specimen />` | `<type-specimen>` | Live type tester, preset playgrounds, variable-font `fvar` axes, alignment & text direction toggles, one-click Copy CSS |
| **Glyphs Inspector** | `<GlyphsInspector />` | `<glyph-inspector>` | Searchable Unicode glyph grid, auto-detected OpenType features & `locl` language pills, variable-axis sliders, Bézier outline & node inspection, locked font-metric canvas scale with soft edge fades on wide glyphs |

- **Zero-lock-in architecture** — Use native Astro components, pure Web Components, thin React/Vue/Svelte/Solid adapters, or a single-file CDN script.
- **Build-time font introspection** — Omit `categories` on `<GlyphsInspector />` in Astro and the kit automatically extracts Unicode blocks, OpenType features, `locl` scripts, and `fvar` axes.
- **Design-system friendly** — Layered CSS (`@layer typeface-kit.*`), `--tf-*` tokens, built-in dark mode, and a one-line Tailwind v4 / shadcn/ui variable bridge.
- **Optional font protection** — Zero overhead for open-source fonts (`protection: { enabled: false }` by default); opt into pre-baked outlines or edge-guarded single-glyph endpoints for commercial or draft releases.

## Why `typeface-kit`?

| Capability | Static PDF / Image Specimens | Custom DIY Font Tester | `@pygmalion-y/typeface-kit` |
| --- | --- | --- | --- |
| **Live typing & variable axes** | No | Weeks of custom UI & canvas code | Out of the box (`fvar`, OpenType, `locl`) |
| **Bézier outline & node view** | No | Manual `opentype.js` / SVG plumbing | Built-in with corner/smooth/handle tokens |
| **Zero-CLS SSR + any framework** | Static only | Tied to one framework | Dual-mode Astro SSR + Web Components |
| **Commercial font protection** | Static only | Roll your own edge guards & signing | Opt-in `prebaked-json` or single-glyph `endpoint` |
| **Design-system theming** | None | Manual CSS overrides | `@layer` cascade, `--tf-*` tokens, shadcn/ui bridge |

## Choose Your Setup

All framework and font-parsing peer dependencies are optional—install only what your target uses. Requires **Node `>=22.0.0`**.

| Your Stack | Install Command | Notes |
| --- | --- | --- |
| **Astro 6 / 7** (SSR + build-time inspection) | `npm install @pygmalion-y/typeface-kit fontkit opentype.js` | Also register `typefaceKit()` in `astro.config.mjs` |
| **React / Vue / Svelte / Solid / Vanilla** | `npm install @pygmalion-y/typeface-kit opentype.js` | `opentype.js` is only needed for client-side glyph outlines |
| **Protected outlines only** (no client parsing) | `npm install @pygmalion-y/typeface-kit fontkit` | Never ships `opentype.js` to the browser |
| **Zero-build HTML (CDN)** | No install required | Load CSS + ESM bundle from `unpkg` |

## Quick Start

### Option A: Astro (with Astro Fonts API)

1. Add the Vite/SSR integration in `astro.config.mjs`:

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import { typefaceKit } from '@pygmalion-y/typeface-kit/integration';

export default defineConfig({
  integrations: [typefaceKit()],
});
```

2. Adapt `fontData` from `astro:assets` with `fromAstroFontData()` so you never duplicate font metadata:

```astro
---
import { fontData } from 'astro:assets';
import { fromAstroFontData } from '@pygmalion-y/typeface-kit';
import Specimen from '@pygmalion-y/typeface-kit/specimen';
import GlyphsInspector from '@pygmalion-y/typeface-kit/glyphs';

const fontSource = fromAstroFontData(fontData['--font-my-typeface'], {
  fontFamily: 'var(--font-my-typeface)',
  diskPathByStyle: {
    normal: 'src/assets/fonts/MyTypefaceVF.woff2',
    italic: 'src/assets/fonts/MyTypeface-ItalicVF.woff2',
  },
});
---

<Specimen
  fontSource={fontSource}
  idPrefix="demo-sp"
  section={{
    placeholder: 'Sphinx of black quartz, judge my vow.',
    playgrounds: [{ mode: 'word', text: 'Typography' }],
  }}
  toolbar={{ axes: true, rightAlign: true, direction: true, copyCss: true }}
/>

<GlyphsInspector
  fontSource={fontSource}
  idPrefix="demo-gi"
  searchable
  protection={{ enabled: false }}
/>
```

> **Automatic glyph discovery:** When `categories` are omitted on `<GlyphsInspector />`, the kit inspects the font at build time (`buildAutoGlyphCategories` + `inspectFontCapabilities`) to generate Unicode glyph groups, OpenType features, `locl` language pills, and all `fvar` variation axes.

### Option B: Pure Web Components (Zero Framework)

Register `<type-specimen>` and `<glyph-inspector>` once and use them anywhere with zero Astro runtime:

```ts
import '@pygmalion-y/typeface-kit/styles/all.css'; // or styles/bundle.css for single-file CSS
import { defineTypefaceElements } from '@pygmalion-y/typeface-kit/elements';

defineTypefaceElements();
```

```html
<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
<glyph-inspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable></glyph-inspector>
```

### Option C: Zero-Build CDN

```html
<link rel="stylesheet" href="https://unpkg.com/@pygmalion-y/typeface-kit/dist/styles/bundle.css" />
<script type="module" src="https://unpkg.com/@pygmalion-y/typeface-kit/dist/cdn/typeface-kit.js"></script>

<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
<glyph-inspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable></glyph-inspector>
```

## Framework Adapters & Imperative API

All adapters wrap the underlying custom elements with idiomatic props, reactivity, and typed events.

<details>
<summary><strong>React 18 / 19</strong></summary>

```tsx
import '@pygmalion-y/typeface-kit/styles/all.css';
import { TypefaceSpecimen, GlyphsInspector } from '@pygmalion-y/typeface-kit/react';

export function Showcase() {
  return (
    <>
      <TypefaceSpecimen fontFamily="MyDisplay" text="Hello" toolbar={{ copyCss: true }} />
      <GlyphsInspector fontFamily="MyDisplay" fontUrl="/fonts/MyDisplay.otf" searchable />
    </>
  );
}
```

</details>

<details>
<summary><strong>Vue 3</strong></summary>

```vue
<script setup lang="ts">
import '@pygmalion-y/typeface-kit/styles/all.css';
import { TypefaceSpecimen, GlyphsInspector } from '@pygmalion-y/typeface-kit/vue';
</script>

<template>
  <TypefaceSpecimen font-family="MyDisplay" text="Hello" @change="console.log" />
  <GlyphsInspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable />
</template>
```

</details>

<details>
<summary><strong>Svelte 4 / 5</strong></summary>

```svelte
<script>
  import '@pygmalion-y/typeface-kit/styles/all.css';
  import { typefaceSpecimen, glyphInspector } from '@pygmalion-y/typeface-kit/svelte';
</script>

<type-specimen use:typefaceSpecimen={{ fontFamily: 'MyDisplay', text: 'Hello' }}></type-specimen>
<glyph-inspector
  use:glyphInspector={{ fontFamily: 'MyDisplay', fontUrl: '/fonts/MyDisplay.otf', searchable: true }}
></glyph-inspector>
```

</details>

<details>
<summary><strong>SolidJS</strong></summary>

```tsx
import '@pygmalion-y/typeface-kit/styles/all.css';
import { createSpecimenBinder, createGlyphInspectorBinder } from '@pygmalion-y/typeface-kit/solid';
import { onCleanup } from 'solid-js';

const sp = createSpecimenBinder(onCleanup);
// Attach via: ref={(el) => sp.attach(el, { fontFamily: 'MyDisplay', text: 'Hello' })}
```

</details>

<details>
<summary><strong>Imperative JS / TypeScript Mount</strong></summary>

```ts
import '@pygmalion-y/typeface-kit/styles/all.css';
import { mountSpecimen, mountGlyphInspector } from '@pygmalion-y/typeface-kit/elements';

const sp = mountSpecimen(document.getElementById('sp')!, {
  fontFamily: 'MyDisplay',
  text: 'Typography',
  onChange: (detail) => console.log(detail),
});

sp.update({ text: 'Updated' });
sp.destroy();
```

</details>

## Customization, Slots & Multi-Specimen Sync

`<Specimen />` and `<type-specimen>` support layout presets, granular toolbar composition, Light DOM slots, multi-specimen sync, URL state persistence, and an imperative API:

- **Chrome & density** — Set `chrome` to `'visible'` (default), `'shy'` (hover/focus reveal), `'floating'` (sticky bottom bar), or `'none'` (headless), and `density` to `'comfortable'` or `'compact'`.
- **Granular toolbar controls & ordering** — Toggle any built-in control independently via `toolbar` (`weight`, `size`, `lineHeight`, `letterSpacing`, `align`, `columns`, `openType`, `instances`, `axes`, `animateAxes`, `textCase`, `kerning`, `swatches`, `presets`, `syncToggle`, `mobileDrawer`), and reorder toolbar groups via `toolbar.order` (`['instances', 'openType', 'layout', 'metrics', 'swatches', 'presets']`). Click any numeric slider readout to type an exact value.
- **Waterfall mode & pro typography controls** — Use `mode="waterfall"` (with optional `waterfallSizes`, default `[72, 56, 42, 32, 24, 18, 14, 12]`) to edit once and update every size row in lockstep; pick `fvar`/`STAT` `namedInstances` (`toolbar.instances`), toggle **Auto `opsz`** (`font-optical-sizing: auto` vs. manual `"opsz"`), cycle text case (`toolbar.textCase`: `Aa` / `AA` / `Ab` / `aa`), toggle optical kerning (`toolbar.kerning`), and play/pause smooth ping-pong variable-axis animations (`toolbar.animateAxes`).
- **Light DOM slots** — Inject custom buttons, badges, or captions via `toolbar-start`, `toolbar-end`, and `after-editor` slots in Astro `<Specimen />` (shared across blocks or overridden per block with `toolbar-start-0`, `toolbar-end-1`, `after-editor-0`, etc.), React `children`, Vue default slots, or `<div data-slot="toolbar-end">` inside `<type-specimen>`.
- **Multi-specimen sync & shareable URLs** — Give multiple specimens the same `syncGroup` (and optional `syncFields`, including `textCase` and `kerning`) to broadcast live edits across testers, or enable `syncUrl: 'hash' | 'query'` for shareable specimen links.
- **Imperative API** — Call `el.getState()`, `el.setState(patch)`, `el.setText(text)`, `el.setAxis(tag, value)`, `el.setInstance(name)`, `el.setTextCase(mode)`, `el.setKerning(enabled)`, `el.setAutoOpsz(enabled)`, `el.toggleAxisAnimation(tag, playing?)`, `el.stopAllAnimations()`, `el.toggleFeature(tag)`, `el.setSwatch(swatch)`, `el.reset()`, and `el.getCss()` directly on `<type-specimen>`, via React `ref` / `elementRef` (`forwardRef`), or via Vue template `ref` (`expose`).

`<GlyphsInspector />` and `<glyph-inspector>` now match the same customization ergonomics and add pro outline inspection tools:

- **Container-query responsive layouts & density** — Responds automatically to container width (`@container tf-gi`, not just viewport width), supports `layout` (`'split' | 'split-reverse' | 'stacked'`) and `density` (`'comfortable' | 'compact'`), and exposes layout tokens (`--tf-gi-layout-columns`, `--tf-gi-grid-cols`, `--tf-gi-canvas-height`, plus `-md` / `-sm` / `-reverse` / `-stacked` variants).
- **Zoom, pan & contour inspection overlays** — Zoom from `100%` to `800%` via buttons, `Ctrl`/`⌘` + scroll wheel, or double-click (drag to pan smoothly while zoomed; horizontal axis-scrub stays active at `100%`). When outlines are enabled, toggle Bounding Box (`showBbox`, `W × H` dashed ink bounds) and Contour Direction (`showDirection`, winding chevron at contour start), and hover any node for live `(x, y)` font-unit coordinates.
- **Protection-aware Copy / Export menu** — Click the Unicode tag to copy the character, or open the copy menu next to it for `char`, `unicode` (`U+XXXX`), `html` (`&#x...;`), and `css` (`\XXXX`) escapes. `svg-path` and standalone `<svg>` markup exports are included **only** when `protection.enabled` is false (`direct` mode) and strictly suppressed in `prebaked-json` / `endpoint` modes.
- **Multi-token search, category tabs & named instances** — Search matches character, label, Unicode code point (with or without `U+`), category name, OpenType feature tags, and `locl` language tags. Pass `categoryTabs` for quick-filter category chips and `namedInstances` (auto-extracted from `fvar`/`STAT` in Astro) for preset coordinate switching.
- **Light DOM slots** — Inject custom UI into `toolbar-start`, `toolbar-end`, `canvas-actions`, `before-grid`, and `after-grid` slots (preserved across standalone re-renders and reconciled safely in React/Vue).
- **Imperative API & non-destructive patching** — Call `getState()`, `selectGlyph(charOrKey, options?)`, `setWeight(token)`, `setAxis(tag, value)`, `setAxes(coords)`, `setInstance(name)`, `toggleOutlines(enabled?)`, `setOverlays({ bbox, direction })`, `setZoom(zoom)`, `resetView()`, `setSearch(query)`, `setCategory(name)`, `copyGlyph(format?)`, and `getGlyphSvg()` (returns `null` when protected) directly on `<glyph-inspector>` or via Vue `expose`. Updates to `layout`, `density`, `fontFamily`, and `selectedWeight` patch live state without tearing down the DOM or re-fetching fonts.

```html
<type-specimen
  font-family="MyDisplay"
  chrome="shy"
  density="compact"
  sync-group="hero"
  sync-url="hash"
  text="Typography"
>
  <a data-slot="toolbar-end" href="/license">Buy License</a>
</type-specimen>
```

## Custom Events

Both elements emit bubbling, Shadow-DOM-composed `CustomEvent`s (`tf-change` includes `source: 'user' | 'sync' | 'api'` and active `swatch`):

| Element | Events |
| --- | --- |
| `<type-specimen>` | `tf-ready`, `tf-change`, `tf-copy-css` |
| `<glyph-inspector>` | `tf-ready`, `tf-glyph-select`, `tf-axis-change`, `tf-outline-toggle`, `tf-glyph-copy`, `tf-font-load`, `tf-font-error` |

## Styling, CSS Layers & Dark Mode

### Cascade Layers

Kit styles live inside three dedicated CSS layers so your application styles override them predictably without `!important`:

```css
@layer reset, tokens, base, components,
  typeface-kit.tokens, typeface-kit.base, typeface-kit.components,
  features, overrides;
```

### Design Tokens & Dark Mode

The default theme ships a zero-dependency **shadcn/ui (New York / Zinc)** aesthetic across every control with zero-specificity `:where(:root)` defaults: custom filled-track `<Slider>` inputs (driven by `--tf-range-progress`), `<Select>` menus with checkmarks, `<Toggle>` / `<Badge>` chips, `<Input>` search, segmented `ToggleGroup` controls, `shadow-xs` surfaces, and `--tf-ring` focus rings. Dark mode responds automatically to `prefers-color-scheme: dark`, `[data-theme='dark']`, and `.dark`, and you can force scoped light/dark theme islands on any container with `.tf-light`, `.tf-dark`, or `data-tf-theme="light" | "dark"`.

Override any `--tf-*` token in a higher-priority layer (e.g., `@layer features`):

| Category | Example Tokens |
| --- | --- |
| **Surface & Ink** | `--tf-bg`, `--tf-ink`, `--tf-accent`, `--tf-muted`, `--tf-border-40` |
| **Sliders & Elevation** | `--tf-slider-track`, `--tf-slider-range`, `--tf-slider-thumb-bg`, `--tf-slider-thumb-border`, `--tf-ring`, `--tf-shadow-xs` |
| **Typography** | `--tf-font-ui` |
| **Bézier Outlines** | `--tf-node-corner`, `--tf-node-smooth`, `--tf-node-handle` |

### Theme Presets, Headless Mode & shadcn/ui Bridge

Load an optional theme skin after the core stylesheet (or import `headless.css` alone for structural layout with zero opinionated colors, borders, or shadows):

```ts
// Warm editorial skin (hairline rules, sharp radii, flat elevation)
import '@pygmalion-y/typeface-kit/styles/all.css';
import '@pygmalion-y/typeface-kit/styles/themes/editorial.css';

// Stark brutalist skin (high contrast, zero radii, monospace chrome)
import '@pygmalion-y/typeface-kit/styles/themes/brutalist.css';

// Structural layout only (bring your own Tailwind / UnoCSS / custom design system)
import '@pygmalion-y/typeface-kit/styles/headless.css';
```

For Tailwind v4 + shadcn/ui projects, import the variable bridge to map `--tf-*` tokens directly onto your live shadcn CSS variables (`--background`, `--foreground`, `--muted`, `--muted-foreground`, `--primary`, `--accent`, `--border`, `--input`, `--ring`, `--radius`):

```ts
import '@pygmalion-y/typeface-kit/styles/shadcn.css';
```

### `data-part` Selectors & Host Class Hooks

Every major internal element emits a stable `data-part` attribute (e.g., `[data-part="toolbar"]`, `[data-part="toolbar-metrics"]`, `[data-part="editor"]`, `[data-part="instances"]`, `[data-part="canvas-wrapper"]`, `[data-part="canvas-bar"]`, `[data-part="zoom-controls"]`, `[data-part="copy-menu"]`, `[data-part="category-tabs"]`, `[data-part="grid"]`, `[data-part="cell"]`, and `[data-part="slot-*"]`). Pass `classNames?: KitControlClassNames` to map dropdowns, toggles, toolbars, sliders, button groups, swatches, presets, instances, editors, waterfall rows, canvas wrappers, canvas bars, zoom controls, copy menus, category tabs, search inputs, grids, and glyph cells directly onto your own design-system classes.

## Localization (i18n)

English defaults ship built-in alongside Simplified Chinese presets (`ZH_CN_SPECIMEN_LABELS` and `ZH_CN_GLYPH_INSPECTOR_LABELS`). Pass `labels` to swap presets or override individual strings and formatters:

```ts
import {
  ZH_CN_SPECIMEN_LABELS,
  ZH_CN_GLYPH_INSPECTOR_LABELS,
} from '@pygmalion-y/typeface-kit';
```

## WOFF2 Client Decoding

In direct mode (`protection={{ enabled: false }}`), `.otf` (CFF / CFF2) and `.ttf` (TrueType / `gvar`) fonts parse out of the box via `opentype.js`, with a built-in spec-compliant TrueType `gvar` + IUP evaluator so multi-axis variable `.ttf` fonts (such as Inter Variable) render without cascading IUP distortion. To parse `.woff2` binaries directly in the browser without shipping uncompressed `.otf` files, register a pluggable decoder once on the client (e.g., `wawoff2`):

```ts
import { registerWoff2Decoder } from '@pygmalion-y/typeface-kit';
import wawoff2 from 'wawoff2';

registerWoff2Decoder(async (bytes) => wawoff2.decompress(bytes));
```

> `opentype.js` is dynamically imported only in `direct` mode—protected modes never download it to the client.

## Font Protection (Optional)

Protection is **disabled by default** (`{ enabled: false }`) for zero overhead on open-source typefaces. For commercial, proprietary, or unreleased draft fonts, choose the transport that fits your deployment:

| Mode | Raw Font Exposed? | Variable Axes | Backend Needed? | Best For |
| --- | --- | --- | --- | --- |
| `direct` (default) | Yes (client fetches font) | Full | No | Open-source & public specimens |
| `prebaked-json` | No (stripped at build time) | Baked static | No (static build) | Static sites showcasing proprietary fonts |
| `endpoint` | No (1 glyph per request) | Full dynamic | Edge / SSR route | Commercial variable fonts & strict IP control |

### 1. Pre-baked Static Outlines (`prebaked-json`)

At build time, `resolveGlyphInspector()` bakes glyph paths into JSON and strips raw font URLs from the rendered HTML:

```astro
<GlyphsInspector
  fontSource={fontSource}
  idPrefix="pro-gi"
  protection={{ enabled: true, glyphOutlines: 'prebaked-json' }}
/>
```

### 2. Single-Glyph Server / Worker Endpoint (`endpoint`)

Serve one requested `(face, gid, axes)` glyph at a time with `createGlyphOutlineHandler` (runtime-agnostic, zero `node:*` imports—ready for Cloudflare Workers, Vercel Edge, or Astro SSR; uses the same spec-compliant TrueType `gvar` + IUP evaluator as direct mode):

```ts
import { createGlyphOutlineHandler } from '@pygmalion-y/typeface-kit/protection';

export const handleOutline = createGlyphOutlineHandler({
  allowedFaces: ['roman', 'italic'],
  loadFontBytes: async (faceId) => {
    const obj = await env.PRIVATE_FONTS.get(`${faceId}.otf`);
    return obj ? obj.arrayBuffer() : null;
  },
  edgeGuard: {
    requireSameOriginFetch: true,
    signedTokens: { secret: () => env.FONT_SIGNING_SECRET },
  },
});
```

### Security, Edge Guard & Build Helpers

- **`signProtectedUrl` / `verifyProtectedUrl`** — Web Crypto HMAC-SHA256 query-token signing with expiry and scope binding.
- **`createFontEdgeGuard` / `createAstroFontMiddleware`** — Validates `Sec-Fetch-Site`, `Origin`/`Referer`, `Sec-Fetch-Dest: font`, and optional HMAC tokens; sets `Cross-Origin-Resource-Policy: same-origin`, `X-Robots-Tag: noindex, noarchive`, `X-Content-Type-Options: nosniff`, and `Vary: Origin, Sec-Fetch-Site`.
- **`createFontProtectionVitePlugin`** — Replaces blocked draft/master font modules at build time and can delete matching emitted assets from `dist/_astro/`.
- **`prepareShowcaseFont`** (`@pygmalion-y/typeface-kit/node`) — SHA-256 cached Node build step for subsetting/watermarking showcase fonts outside `public/`.

### Astro 7.1+ CSP Compatibility

Use `buildAstroCspConfig()` to allow inline `style="..."` attributes emitted by specimen editors while keeping `<style>` and `<script>` tags hash-locked:

```ts
import { defineConfig } from 'astro/config';
import { buildAstroCspConfig } from '@pygmalion-y/typeface-kit/protection';

export default defineConfig({
  security: {
    csp: buildAstroCspConfig({
      connectOrigins: ['https://fonts-api.example.com'],
    }),
  },
});
```

## Package Entrypoints

| Import Path | Purpose |
| --- | --- |
| `@pygmalion-y/typeface-kit` | Isomorphic helpers, `fromAstroFontData`, labels, types, `registerWoff2Decoder` |
| `@pygmalion-y/typeface-kit/specimen` | Astro `<Specimen />` component |
| `@pygmalion-y/typeface-kit/glyphs` | Astro `<GlyphsInspector />` component |
| `@pygmalion-y/typeface-kit/integration` | Astro `typefaceKit()` integration |
| `@pygmalion-y/typeface-kit/elements` | `defineTypefaceElements`, `mountSpecimen`, `mountGlyphInspector` |
| `@pygmalion-y/typeface-kit/react` | React 18 / 19 wrapper components |
| `@pygmalion-y/typeface-kit/vue` | Vue 3 wrapper components |
| `@pygmalion-y/typeface-kit/svelte` | Svelte 4 / 5 actions |
| `@pygmalion-y/typeface-kit/solid` | SolidJS ref binders |
| `@pygmalion-y/typeface-kit/cdn` | Self-registering browser bundle for `<script type="module">` |
| `@pygmalion-y/typeface-kit/protection` | Runtime-agnostic outline handler, edge guard, HMAC signing, Vite plugin, CSP helper |
| `@pygmalion-y/typeface-kit/node` | Node-only build helpers (`prepareShowcaseFont`, etc.) |
| `@pygmalion-y/typeface-kit/styles/all.css` | Full layered stylesheet (`bundle.css` for single-file CDN, `shadcn.css` for shadcn/ui bridge) |
| `@pygmalion-y/typeface-kit/styles/headless.css` | Structural layout & functional state styles only (zero opinionated visual chrome) |
| `@pygmalion-y/typeface-kit/styles/themes/editorial.css` | Optional editorial theme preset (warm paper, hairline borders, sharp radii) |
| `@pygmalion-y/typeface-kit/styles/themes/brutalist.css` | Optional brutalist theme preset (stark polarity, zero radii, monospace chrome) |

## FAQ

**Can I use `@pygmalion-y/typeface-kit` without Astro?**
Yes. Every interactive feature runs as pure Web Components (`<type-specimen>` and `<glyph-inspector>`) with zero Astro runtime. Use `@pygmalion-y/typeface-kit/elements`, the React/Vue/Svelte/Solid adapters, or the zero-build CDN script.

**Does it work with variable fonts and OpenType features?**
Yes. Both components support multi-axis `fvar` variable fonts, OpenType feature toggles with CSS Fonts Level 4 mutual-exclusivity rules (e.g., `lnum`/`onum`, `pnum`/`tnum`, `frac`/`afrc`, `sups`/`subs`/`sinf`, width and East Asian glyph variants, and pairwise caps while keeping `smcp`+`c2sc` and `ordn` combinable), and `locl` language pills. In Astro, omitting `categories` on `<GlyphsInspector />` auto-discovers Unicode blocks, axes, and features from the font binary at build time.

**How do I inspect `.woff2` fonts without hosting `.otf` files?**
Register a WOFF2 decoder once on the client via `registerWoff2Decoder` (e.g., `wawoff2`), or enable `prebaked-json` / `endpoint` protection so raw font files are never downloaded by the inspector.

**Does font protection add overhead to open-source typeface sites?**
No. Protection defaults to `{ enabled: false }`, and `opentype.js` is dynamically imported only when `direct` mode is used.

**Does it conflict with Tailwind CSS v4 or strict Astro 7 CSP?**
No. All kit styles are scoped inside `@layer typeface-kit.*` for predictable cascade control, an optional `styles/shadcn.css` bridge maps live shadcn variables, and `buildAstroCspConfig()` configures Astro 7.1+ CSP without weakening `<script>` or `<style>` hashes.

## Development

```bash
npm run build        # Build dist bundles & types
npm run typecheck    # Run TypeScript checks
npm run lint:css     # Lint CSS with Stylelint
npm test             # Run Vitest suite
```

## Community & License

- **Repository:** https://github.com/pygmalion-y/typeface-kit
- **Contributing:** [CONTRIBUTING.md](./CONTRIBUTING.md) · **Changelog:** [CHANGELOG.md](./CHANGELOG.md) · **Security:** [SECURITY.md](./SECURITY.md)
- **License:** [MIT](./LICENSE) © [Yang Shichao](https://pygmalion.xyz)
