# `@pygmalion-y/typeface-kit`

Reusable Astro components (`<Specimen />` and `<GlyphsInspector />`), pure Web Components, and framework adapters (React, Vue, Svelte, Solid, CDN) for interactive typeface specimens and glyph inspection, with optional multi-axis variable font support, pluggable labels, `--tf-*` CSS tokens, optional WOFF2 client decoding, and toggleable font-protection infrastructure.

Repository: https://github.com/pygmalion-y/typeface-kit

## Install

```bash
npm install @pygmalion-y/typeface-kit fontkit opentype.js
```

Requires Node `>=22.0.0`. Framework and font-parsing peers (`astro`, `fontkit`, `opentype.js`, `react`, `vue`, `svelte`, `solid-js`) are all optional—install only what your target uses. Astro components require Astro `^6.0.0 || ^7.0.0`. Add the package to Vite's SSR bundle:

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import { typefaceKit } from '@pygmalion-y/typeface-kit/integration';

export default defineConfig({
  integrations: [typefaceKit()],
});
```

## Quickstart with Astro Fonts API

Use `fromAstroFontData()` to adapt `fontData` from `astro:assets` without duplicating font metadata:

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

When `categories` are omitted on `<GlyphsInspector />`, the kit inspects the font at build time (`buildAutoGlyphCategories` + `inspectFontCapabilities`) to auto-generate Unicode glyph groups, OpenType features, `locl` language pills, and all `fvar` variation axes.

## Pure Web Components (Zero Framework)

Use `<type-specimen>` and `<glyph-inspector>` directly in Vanilla HTML, React, Vue, Svelte, or Solid with zero Astro runtime:

```ts
import '@pygmalion-y/typeface-kit/styles/all.css'; // or styles/bundle.css for single-request CDN links
import { defineTypefaceElements } from '@pygmalion-y/typeface-kit/elements';

defineTypefaceElements();
```

```html
<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
<glyph-inspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable></glyph-inspector>
```

Both elements are **dual-mode**: pre-rendered Astro HTML is enhanced in place (zero CLS), while empty elements self-render with pure DOM APIs and react to attribute/property updates. Subscribe to bubbling, Shadow-DOM-composed events:

- `<type-specimen>`: `tf-ready`, `tf-change`, `tf-copy-css`
- `<glyph-inspector>`: `tf-ready`, `tf-glyph-select`, `tf-axis-change`, `tf-outline-toggle`, `tf-font-load`, `tf-font-error`

### Vanilla CDN & Imperative Mount

```html
<link rel="stylesheet" href="https://unpkg.com/@pygmalion-y/typeface-kit/dist/styles/bundle.css" />
<script type="module" src="https://unpkg.com/@pygmalion-y/typeface-kit/dist/cdn/typeface-kit.js"></script>
<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
```

```ts
import { mountSpecimen, mountGlyphInspector } from '@pygmalion-y/typeface-kit/elements';

const sp = mountSpecimen(document.getElementById('sp')!, {
  fontFamily: 'MyDisplay',
  text: 'Typography',
  onChange: (detail) => console.log(detail),
});
sp.update({ text: 'Updated' });
sp.destroy();
```

### React 18 / 19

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

### Vue 3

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

### Svelte 4 / 5

```svelte
<script>
  import '@pygmalion-y/typeface-kit/styles/all.css';
  import { typefaceSpecimen, glyphInspector } from '@pygmalion-y/typeface-kit/svelte';
</script>
<type-specimen use:typefaceSpecimen={{ fontFamily: 'MyDisplay', text: 'Hello' }}></type-specimen>
<glyph-inspector use:glyphInspector={{ fontFamily: 'MyDisplay', fontUrl: '/fonts/MyDisplay.otf', searchable: true }}></glyph-inspector>
```

### SolidJS

```tsx
import '@pygmalion-y/typeface-kit/styles/all.css';
import { createSpecimenBinder, createGlyphInspectorBinder } from '@pygmalion-y/typeface-kit/solid';
import { createEffect, onCleanup } from 'solid-js';

const sp = createSpecimenBinder(onCleanup);
// Attach via ref={(el) => sp.attach(el, { fontFamily: 'MyDisplay', text: 'Hello' })}
```

## Localization & Host Class Hooks

English defaults ship built-in alongside `ZH_CN_SPECIMEN_LABELS` and `ZH_CN_GLYPH_INSPECTOR_LABELS`. Override any label or formatter via `labels`:

```ts
import { ZH_CN_GLYPH_INSPECTOR_LABELS } from '@pygmalion-y/typeface-kit';
```

To map kit controls to your own design-system class names, pass `classNames?: KitControlClassNames`.

## Styling & CSS Layers

Styles live inside `@layer typeface-kit.tokens`, `@layer typeface-kit.base`, and `@layer typeface-kit.components`. Declare your layer order so your app tokens override the kit cleanly:

```css
@layer reset, tokens, base, components, typeface-kit.tokens, typeface-kit.base, typeface-kit.components, features, overrides;
```

Override `--tf-*` tokens (`--tf-bg`, `--tf-ink`, `--tf-accent`, `--tf-font-ui`, `--tf-border-40`, `--tf-node-corner`, `--tf-node-smooth`, `--tf-node-handle`, etc.) in a higher-priority layer such as `@layer features`. The default tokens follow a zero-dependency shadcn/ui-inspired Zinc palette (with `ToggleGroup`-style segmented Alignment and Columns buttons), and dark mode supports `prefers-color-scheme: dark`, `[data-theme='dark']`, and `.dark` out of the box.

For Tailwind v4 shadcn/ui projects, import the optional bridge to inherit your live shadcn CSS variables (`--background`, `--foreground`, `--muted-foreground`, `--primary`, `--accent`, `--border`, `--input`, `--radius`):

```ts
import '@pygmalion-y/typeface-kit/styles/shadcn.css';
```

## Optional WOFF2 Client Decompression

In direct mode (`protection={{ enabled: false }}`), `.otf` and `.ttf` files parse out of the box via `opentype.js`. To parse `.woff2` binaries directly in the browser without shipping `.otf` files, register a pluggable decoder once on the client (for example `wawoff2`):

```ts
import { registerWoff2Decoder } from '@pygmalion-y/typeface-kit';
import wawoff2 from 'wawoff2';

registerWoff2Decoder(async (bytes) => wawoff2.decompress(bytes));
```

`opentype.js` is dynamically imported only in `direct` mode, so protected modes never download it.

## Optional Protection Infrastructure

Protection is **disabled by default** (`{ enabled: false }`) for zero overhead on open-source typefaces. For proprietary or draft releases, enable one of two protected outline transports:

### 1. Pre-baked static outlines (`prebaked-json`)

At build time, `resolveGlyphInspector()` bakes glyph paths and strips raw font URLs from the rendered HTML:

```astro
<GlyphsInspector
  fontSource={fontSource}
  idPrefix="pro-gi"
  protection={{ enabled: true, glyphOutlines: 'prebaked-json' }}
/>
```

### 2. Single-glyph server/Worker endpoint (`endpoint`)

Serve one requested `(face, gid, axes)` glyph at a time with `createGlyphOutlineHandler` (runtime-agnostic, zero `node:*` imports):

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

### Edge guard, signed URLs, build leak guard, and showcase font prep

- `signProtectedUrl` / `verifyProtectedUrl`: Web Crypto HMAC-SHA256 query-token signing with expiry and scope binding.
- `createFontEdgeGuard` / `createAstroFontMiddleware`: checks `Sec-Fetch-Site`, `Origin`/`Referer`, `Sec-Fetch-Dest: font`, optional HMAC tokens, and sets `Cross-Origin-Resource-Policy: same-origin`, `X-Robots-Tag: noindex, noarchive`, `X-Content-Type-Options: nosniff`, and `Vary: Origin, Sec-Fetch-Site`.
- `createFontProtectionVitePlugin`: replaces blocked draft/master font asset modules at build time and can delete matching emitted assets from `dist/_astro/`.
- `prepareShowcaseFont` (`@pygmalion-y/typeface-kit/node`): SHA-256 cached build step for subsetting/watermarking showcase fonts outside `public/`.

## Astro 7.1+ CSP Compatibility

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
