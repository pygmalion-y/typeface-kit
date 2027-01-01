<div align="center">

<img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/social-preview.png" alt="@pygmalion-y/typeface-kit — 交互式字体样本与贝塞尔字形检视器" width="100%" />

# `@pygmalion-y/typeface-kit`

**开箱即用的 Web 交互式字体样本编辑器、可变字体试打台与贝塞尔字形检视器。**

在 Astro、React、Vue、Svelte、Solid、Web Components 或原生 HTML 中快速构建字体厂级别的字体展示与字形检视体验——零布局偏移（CLS），并可选配商用字体防盗保护。

[![CI](https://github.com/pygmalion-y/typeface-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/pygmalion-y/typeface-kit/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40pygmalion-y%2Ftypeface-kit?style=flat&color=18181b)](https://www.npmjs.com/package/@pygmalion-y/typeface-kit)
[![npm downloads](https://img.shields.io/npm/dm/%40pygmalion-y%2Ftypeface-kit?style=flat&color=18181b)](https://www.npmjs.com/package/@pygmalion-y/typeface-kit)
[![License: MIT](https://img.shields.io/badge/License-MIT-18181b.svg)](./LICENSE)
[![Node >=22](https://img.shields.io/badge/node-%3E%3D22.0.0-18181b.svg)](./package.json)
[![GitHub stars](https://img.shields.io/github/stars/pygmalion-y/typeface-kit?style=flat&color=18181b)](https://github.com/pygmalion-y/typeface-kit/stargazers)


[English](./README.md) · **简体中文**

[效果演示](#效果演示) · [核心特性](#核心组件与特性) · [快速上手](#快速上手) · [定制与同步](#定制化插槽与多样本同步) · [框架适配](#框架适配与命令式挂载) · [样式与主题](#样式css-层级与暗色模式) · [字体保护](#字体保护基础设施可选) · [常见问题](#常见问题)

</div>

---

## 效果演示

<p align="center">
  <img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/specimen-demo.webp" alt="&lt;type-specimen&gt; 真实默认 UI 演示：展示 Hibana Regular 的字号滑块调节、对齐切换、OpenType 特性面板、复制 CSS 与暗色模式" width="100%" />
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/pygmalion-y/typeface-kit/main/screenshots/glyph-inspector-demo.webp" alt="&lt;glyph-inspector&gt; 真实默认 UI 演示：展示 Hibana Regular 的贝塞尔轮廓切换、字形检视、搜索筛选与暗色模式" width="100%" />
</p>

> **线上实际案例：** 已在 [pygmalion.xyz](https://pygmalion.xyz/zh/typefaces/hibana) 上线，用于驱动交互式字体样本展示与字形轮廓检视。

## 适用人群

- **独立字体厂商与字体设计师** — 展示可变字体交互样本、OpenType 特性与可搜索字形表，同时避免暴露商用或未发布草稿的 `.otf` / `.woff2` 母版文件。
- **设计工作室与个人作品集** — 以零布局偏移（CLS）、开箱即用的暗色模式和一行引入的 Tailwind v4 / shadcn/ui 主题桥接呈现定制字体。
- **设计系统与前端团队** — 用一套零框架绑定的组件库，在 Astro、React、Vue、Svelte、Solid 或纯静态 HTML 中统一维护品牌字体规范。

## 核心组件与特性

`@pygmalion-y/typeface-kit` 提供两个可组合、跨框架的 UI 核心组件，底层基于**双模式 Web Components**——在 Astro 中可对预渲染 HTML 进行原地渐进增强（零 CLS），在任意浏览器环境中也可独立自渲染。

| 组件 | Astro 组件 | Web Component | 核心能力 |
| --- | --- | --- | --- |
| **字体样本编辑器** | `<Specimen />` | `<type-specimen>` | 实时试打与预设场景、可变字体 `fvar` 轴调节、对齐与书写方向切换、一键复制 CSS |
| **字形检视器** | `<GlyphsInspector />` | `<glyph-inspector>` | 可搜索 Unicode 字形网格、自动识别 OpenType 特性与 `locl` 语言标签、可变轴滑块、贝塞尔轮廓与节点检视、锁定字体度量比例画布与超宽字形柔和边缘渐隐 |

- **零框架绑定** — 支持原生 Astro 组件、零依赖 Web Components、React / Vue / Svelte / Solid 轻量适配器，或单文件 CDN 引入。
- **构建时字体自动解析** — 在 Astro 中省略 `<GlyphsInspector />` 的 `categories` 属性时，构建期会自动提取 Unicode 分组、OpenType 特性、`locl` 语言标签与全部 `fvar` 变体轴。
- **设计系统友好** — 基于 CSS `@layer typeface-kit.*` 分层、完整的 `--tf-*` 设计令牌、开箱即用的暗色模式，以及一行引入的 Tailwind v4 / shadcn/ui 变量桥接。
- **可选字体保护** — 开源字体默认零开销（`protection: { enabled: false }`）；面向商用字体或未发布草稿，可按需开启构建期预烘焙轮廓或边缘防护的单字形接口。

## 为什么选择 `typeface-kit`？

| 能力维度 | 静态 PDF / 图片样张 | 从零自研字体试打台 | `@pygmalion-y/typeface-kit` |
| --- | --- | --- | --- |
| **实时试打与可变轴** | 不支持 | 需数周开发交互与滑块逻辑 | 开箱即用（`fvar`、OpenType、`locl`） |
| **贝塞尔轮廓与节点检视** | 不支持 | 需自行封装 `opentype.js` 与 SVG | 内置角点/平滑点/控制柄色标令牌 |
| **零 CLS 渲染与跨框架** | 仅静态 | 绑定单一技术栈 | 双模式 Astro SSR + 纯 Web Components |
| **商用字体版权保护** | 仅静态 | 需自建边缘校验与签名体系 | 按需启用 `prebaked-json` 或单字形 `endpoint` |
| **设计系统主题集成** | 无 | 需手动覆写样式 | `@layer` 级联层、`--tf-*` 令牌、shadcn/ui 桥接 |

## 按技术栈安装

所有框架和字体解析 peer 依赖均为**可选依赖**，仅安装当前场景所需即可。需要 **Node `>=22.0.0`**。

| 使用场景 | 安装命令 | 说明 |
| --- | --- | --- |
| **Astro 6 / 7**（SSR + 构建期解析） | `npm install @pygmalion-y/typeface-kit fontkit opentype.js` | 需在 `astro.config.mjs` 中注册 `typefaceKit()` |
| **React / Vue / Svelte / Solid / 原生 JS** | `npm install @pygmalion-y/typeface-kit opentype.js` | 仅在浏览器端直接解析轮廓时需要 `opentype.js` |
| **仅使用受保护轮廓模式**（无客户端解析） | `npm install @pygmalion-y/typeface-kit fontkit` | 浏览器端完全不会加载 `opentype.js` |
| **零构建 HTML（CDN）** | 无需安装 | 直接通过 `unpkg` 引入 CSS 与 ESM 脚本 |

## 快速上手

### 方式一：Astro（配合 Astro Fonts API）

1. 在 `astro.config.mjs` 中注册集成，将包纳入 Vite SSR 打包流程：

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import { typefaceKit } from '@pygmalion-y/typeface-kit/integration';

export default defineConfig({
  integrations: [typefaceKit()],
});
```

2. 使用 `fromAstroFontData()` 复用 `astro:assets` 的 `fontData`，避免重复维护字体元信息：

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

> **自动字形分组：** 当 `<GlyphsInspector />` 未传入 `categories` 时，组件库会在构建期通过 `buildAutoGlyphCategories` 与 `inspectFontCapabilities` 自动解析字体文件，生成 Unicode 字形分组、OpenType 特性、`locl` 语言切换与全部 `fvar` 变体轴。

### 方式二：纯 Web Components（零框架依赖）

注册 `<type-specimen>` 与 `<glyph-inspector>` 后，即可在原生 HTML 或任意前端框架中使用，无需 Astro 运行时：

```ts
import '@pygmalion-y/typeface-kit/styles/all.css'; // 单文件场景可使用 styles/bundle.css
import { defineTypefaceElements } from '@pygmalion-y/typeface-kit/elements';

defineTypefaceElements();
```

```html
<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
<glyph-inspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable></glyph-inspector>
```

### 方式三：零构建 CDN 引入

```html
<link rel="stylesheet" href="https://unpkg.com/@pygmalion-y/typeface-kit/dist/styles/bundle.css" />
<script type="module" src="https://unpkg.com/@pygmalion-y/typeface-kit/dist/cdn/typeface-kit.js"></script>

<type-specimen font-family="MyDisplay" text="Typography" mode="phrase"></type-specimen>
<glyph-inspector font-family="MyDisplay" font-url="/fonts/MyDisplay.otf" searchable></glyph-inspector>
```

## 框架适配与命令式挂载

各框架适配器均对底层自定义元素做了轻量封装，提供符合框架习惯的属性、响应式更新与类型化事件。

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
// 通过 ref 绑定：ref={(el) => sp.attach(el, { fontFamily: 'MyDisplay', text: 'Hello' })}
```

</details>

<details>
<summary><strong>命令式 JS / TypeScript 挂载</strong></summary>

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

## 定制化、插槽与多样本同步

`<Specimen />` 与 `<type-specimen>` 支持多种工具栏形态、细粒度控件开关、Light DOM 插槽、多样本联动、URL 状态同步与命令式 API：

- **工具栏形态与密度** — 通过 `chrome` 切换 `'visible'`（默认常显）、`'shy'`（悬停/聚焦显隐）、`'floating'`（底部悬浮栏）或 `'none'`（无头模式）；通过 `density` 切换 `'comfortable'` 或 `'compact'`。
- **细粒度控件开关与排序** — 在 `toolbar` 中按需独立开关任意控件（`weight`、`size`、`lineHeight`、`letterSpacing`、`align`、`columns`、`openType`、`instances`、`axes`、`animateAxes`、`textCase`、`kerning`、`swatches`、`presets`、`syncToggle`、`mobileDrawer`），并通过 `toolbar.order`（`['instances', 'openType', 'layout', 'metrics', 'swatches', 'presets']`）重排工具栏分组顺序；点击滑块数值可直接键入精确数字。
- **瀑布流模式与专业排版控制** — 使用 `mode="waterfall"`（可选 `waterfallSizes`，默认 `[72, 56, 42, 32, 24, 18, 14, 12]`）实现一处编辑、全字号同步更新；支持 `fvar`/`STAT` 命名实例选择器（`toolbar.instances`）、**自动 `opsz`** 光学字号锁定（`font-optical-sizing: auto` 与手动 `"opsz"` 切换）、大小写循环切换（`toolbar.textCase`：`Aa` / `AA` / `Ab` / `aa`）、光学字偶距开关（`toolbar.kerning`）以及平滑往复的可变轴动画（`toolbar.animateAxes`）。
- **Light DOM 扩展插槽** — 通过 `toolbar-start`、`toolbar-end` 与 `after-editor` 插槽注入自定义按钮或说明（Astro `<Specimen />` 支持全局共享或按块索引覆盖如 `toolbar-start-0`、`toolbar-end-1`、`after-editor-0`），同时支持 React `children`、Vue 默认插槽或 `<type-specimen>` 内的 `<div data-slot="toolbar-end">`。
- **多样本同步与可分享链接** — 为多个样本设置相同的 `syncGroup`（及可选 `syncFields`，含 `textCase` 与 `kerning`）即可实时联动编辑；开启 `syncUrl: 'hash' | 'query'` 可将当前样本状态同步到 URL 以便分享。
- **命令式 API** — 直接在 `<type-specimen>` 元素上、通过 React `ref` / `elementRef`（`forwardRef`）或通过 Vue 模板 `ref`（`expose`）调用 `getState()`、`setState(patch)`、`setText(text)`、`setAxis(tag, value)`、`setInstance(name)`、`setTextCase(mode)`、`setKerning(enabled)`、`setAutoOpsz(enabled)`、`toggleAxisAnimation(tag, playing?)`、`stopAllAnimations()`、`toggleFeature(tag)`、`setSwatch(swatch)`、`reset()` 与 `getCss()`。

`<GlyphsInspector />` 与 `<glyph-inspector>` 已具备同等级的定制能力，并新增专业级轮廓检视工具：

- **容器查询响应式布局与密度** — 基于容器宽度自动切换排版（`@container tf-gi`，不再受限于视口宽度），支持 `layout`（`'split' | 'split-reverse' | 'stacked'`）与 `density`（`'comfortable' | 'compact'`），并暴露 `--tf-gi-layout-columns`、`--tf-gi-grid-cols`、`--tf-gi-canvas-height`（含 `-md` / `-sm` / `-reverse` / `-stacked` 变体）布局令牌。
- **缩放、平移与轮廓叠加层** — 通过按钮、`Ctrl`/`⌘` + 滚轮或双击在 `100%`–`800%` 间平滑缩放（放大时拖动平移画布，`100%` 时保留水平拖动调轴）。开启轮廓模式后，可独立开关边界框（`showBbox`，虚线墨水边界与 `W × H`）和路径方向（`showDirection`，轮廓起点与绕向箭头），悬停任意节点即可查看实时 `(x, y)` 字体坐标。
- **受保护感知的复制与导出菜单** — 点击 Unicode 标签快速复制字符，或展开旁侧复制菜单选择 `char`、`unicode`（`U+XXXX`）、`html`（`&#x...;`）与 `css`（`\XXXX`）转义。`svg-path` 与独立 `<svg>` 代码导出**仅在**未启用保护（`direct` 模式）时显示和可用，在 `prebaked-json` / `endpoint` 模式下严格禁用。
- **多词搜索、分类筛选标签与命名实例** — 搜索支持同时匹配字符、显示文本、Unicode 码位（可省略 `U+`）、分类名、OpenType 特性标签与 `locl` 语言标签；开启 `categoryTabs` 可渲染分类筛选胶囊，传入 `namedInstances`（Astro 中自动从 `fvar`/`STAT` 提取）可快速切换变体坐标预设。
- **Light DOM 扩展插槽** — 提供 `toolbar-start`、`toolbar-end`、`canvas-actions`、`before-grid` 与 `after-grid` 五个插槽（独立模式重渲染自动保留，React/Vue 安全协调）。
- **命令式 API 与无损局部更新** — 直接在 `<glyph-inspector>` 或通过 Vue `expose` 调用 `getState()`、`selectGlyph(charOrKey, options?)`、`setWeight(token)`、`setAxis(tag, value)`、`setAxes(coords)`、`setInstance(name)`、`toggleOutlines(enabled?)`、`setOverlays({ bbox, direction })`、`setZoom(zoom)`、`resetView()`、`setSearch(query)`、`setCategory(name)`、`copyGlyph(format?)` 与 `getGlyphSvg()`（受保护模式下严格返回 `null`）；修改 `layout`、`density`、`fontFamily`、`selectedWeight` 时会原地局部更新而不重建 DOM 或重复拉取字体。

```html
<type-specimen
  font-family="MyDisplay"
  chrome="shy"
  density="compact"
  sync-group="hero"
  sync-url="hash"
  text="Typography"
>
  <a data-slot="toolbar-end" href="/license">购买授权</a>
</type-specimen>
```

## 自定义事件

两个元素均会派发可冒泡、可穿透 Shadow DOM（`composed: true`）的 `CustomEvent`（`tf-change` 额外包含 `source: 'user' | 'sync' | 'api'` 与当前 `swatch`）：

| 元素 | 事件列表 |
| --- | --- |
| `<type-specimen>` | `tf-ready`, `tf-change`, `tf-copy-css` |
| `<glyph-inspector>` | `tf-ready`, `tf-glyph-select`, `tf-axis-change`, `tf-outline-toggle`, `tf-glyph-copy`, `tf-font-load`, `tf-font-error` |

## 样式、CSS 层级与暗色模式

### CSS 级联层（`@layer`）

组件库样式全部封装在独立的 `@layer` 中，声明层顺序后即可在不写 `!important` 的情况下优雅覆写：

```css
@layer reset, tokens, base, components,
  typeface-kit.tokens, typeface-kit.base, typeface-kit.components,
  features, overrides;
```

### 设计令牌与暗色模式

默认主题内置零依赖的 **shadcn/ui（New York / Zinc）** 视觉风格与零优先级 `:where(:root)` 默认变量，覆盖全部交互控件：自定义填充轨道 `<Slider>`（由 `--tf-range-progress` 驱动）、带勾选标记的 `<Select>` 下拉菜单、`<Toggle>` / `<Badge>` 胶囊、`<Input>` 搜索框、`ToggleGroup` 分段控件、`shadow-xs` 微阴影以及 `--tf-ring` 焦点环。暗色模式开箱支持 `prefers-color-scheme: dark`、`[data-theme='dark']` 与 `.dark`，也可在任意容器上使用 `.tf-light`、`.tf-dark` 或 `data-tf-theme="light" | "dark"` 创建局部明暗主题岛。

在更高优先级的层（如 `@layer features`）中覆盖 `--tf-*` 令牌即可定制视觉风格：

| 类别 | 常用令牌 |
| --- | --- |
| **背景、前景与边框** | `--tf-bg`, `--tf-ink`, `--tf-accent`, `--tf-muted`, `--tf-border-40` |
| **滑块与层级** | `--tf-slider-track`, `--tf-slider-range`, `--tf-slider-thumb-bg`, `--tf-slider-thumb-border`, `--tf-ring`, `--tf-shadow-xs` |
| **界面字体** | `--tf-font-ui` |
| **贝塞尔轮廓与节点** | `--tf-node-corner`, `--tf-node-smooth`, `--tf-node-handle` |

### 主题预设、无头样式与 shadcn/ui 变量桥接

可在基础样式表之后按需叠加主题预设，或单独引入仅含结构布局的 `headless.css`：

```ts
// 暖纸编辑风格预设（细线边框、锐利圆角、扁平层级）
import '@pygmalion-y/typeface-kit/styles/all.css';
import '@pygmalion-y/typeface-kit/styles/themes/editorial.css';

// 粗野主义高对比预设（零圆角、等宽工具栏、硬边阴影）
import '@pygmalion-y/typeface-kit/styles/themes/brutalist.css';

// 仅结构布局与功能状态（无预设配色/边框/阴影，适合自建设计系统）
import '@pygmalion-y/typeface-kit/styles/headless.css';
```

如果项目使用 Tailwind v4 + shadcn/ui，引入桥接样式表即可直接继承 `--background`、`--foreground`、`--muted`、`--muted-foreground`、`--primary`、`--accent`、`--border`、`--input`、`--ring`、`--radius` 等实时变量：

```ts
import '@pygmalion-y/typeface-kit/styles/shadcn.css';
```

### `data-part` 选择器与宿主类名钩子

所有主要内部节点均提供稳定的 `data-part` 属性（如 `[data-part="toolbar"]`、`[data-part="toolbar-metrics"]`、`[data-part="editor"]`、`[data-part="instances"]`、`[data-part="canvas-wrapper"]`、`[data-part="canvas-bar"]`、`[data-part="zoom-controls"]`、`[data-part="copy-menu"]`、`[data-part="category-tabs"]`、`[data-part="grid"]`、`[data-part="cell"]` 与 `[data-part="slot-*"]`）。传入 `classNames?: KitControlClassNames`，即可将下拉、开关、工具栏、滑块、按钮组、色板、预设、命名实例、编辑器、瀑布流行、画布容器、画布栏、缩放控件、复制菜单、分类标签、搜索框、字形网格与单元格映射到你的设计系统类名。

## 本地化（i18n）

内置英文默认文案以及简体中文预设（`ZH_CN_SPECIMEN_LABELS`、`ZH_CN_GLYPH_INSPECTOR_LABELS`）。通过 `labels` 属性即可切换预设或覆写任意单个文案与格式化函数：

```ts
import {
  ZH_CN_SPECIMEN_LABELS,
  ZH_CN_GLYPH_INSPECTOR_LABELS,
} from '@pygmalion-y/typeface-kit';
```

## WOFF2 浏览器端解码（可选）

在直连模式（`protection={{ enabled: false }}`）下，`.otf`（CFF / CFF2）与 `.ttf`（TrueType / `gvar`）字体默认通过 `opentype.js` 开箱解析，并内置符合规范的 TrueType `gvar` + IUP 轮廓插值器，确保多轴 TrueType 可变字体（如 Inter Variable）不出现级联 IUP 畸变。如果希望直接在浏览器中解析 `.woff2` 文件而无需额外提供 `.otf`，可在客户端启动时注册一次解码器（例如 `wawoff2`）：

```ts
import { registerWoff2Decoder } from '@pygmalion-y/typeface-kit';
import wawoff2 from 'wawoff2';

registerWoff2Decoder(async (bytes) => wawoff2.decompress(bytes));
```

> `opentype.js` 仅在 `direct` 模式下动态加载，受保护模式不会向浏览器下发该依赖。

## 字体保护基础设施（可选）

保护功能默认**关闭**（`{ enabled: false }`），确保开源字体展示零额外开销。针对商用字体、定制字体或未发布草稿，可按部署架构选择对应的轮廓传输模式：

| 模式 | 暴露原始字体？ | 可变轴支持 | 需要服务端？ | 适用场景 |
| --- | --- | --- | --- | --- |
| `direct`（默认） | 是（客户端拉取字体） | 完整支持 | 否 | 开源与公开字体样本 |
| `prebaked-json` | 否（构建期剔除原链） | 静态烘焙 | 否（纯静态构建） | 展示商用字体的纯静态站点 |
| `endpoint` | 否（按需返回单字形） | 完整动态 | 边缘 / SSR 接口 | 商用可变字体与高强度版权防护 |

### 1. 构建期预烘焙静态轮廓（`prebaked-json`）

在构建期通过 `resolveGlyphInspector()` 将字形路径预烘焙为 JSON，并从渲染后的 HTML 中剥离原始字体 URL：

```astro
<GlyphsInspector
  fontSource={fontSource}
  idPrefix="pro-gi"
  protection={{ enabled: true, glyphOutlines: 'prebaked-json' }}
/>
```

### 2. 单字形服务端 / Worker 接口（`endpoint`）

使用 `createGlyphOutlineHandler` 按 `(face, gid, axes)` 每次仅返回一个请求字形的轮廓数据（与运行时无关、零 `node:*` 导入，可直接运行在 Cloudflare Workers、Vercel Edge 或 Astro SSR 中，并与直连模式共享符合规范的 TrueType `gvar` + IUP 轮廓插值器）：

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

### 边缘防护、签名 URL 与构建防泄漏工具

- **`signProtectedUrl` / `verifyProtectedUrl`** — 基于 Web Crypto HMAC-SHA256 的查询参数签名与校验，支持过期时间与作用域绑定。
- **`createFontEdgeGuard` / `createAstroFontMiddleware`** — 校验 `Sec-Fetch-Site`、`Origin`/`Referer`、`Sec-Fetch-Dest: font` 与可选 HMAC 令牌，并自动附加 `Cross-Origin-Resource-Policy: same-origin`、`X-Robots-Tag: noindex, noarchive`、`X-Content-Type-Options: nosniff` 与 `Vary: Origin, Sec-Fetch-Site` 响应头。
- **`createFontProtectionVitePlugin`** — 在构建期替换受保护的草稿/母版字体模块，并可自动清理 `dist/_astro/` 中匹配的产物文件。
- **`prepareShowcaseFont`**（`@pygmalion-y/typeface-kit/node`）— 带 SHA-256 缓存的 Node 构建步骤，用于在 `public/` 目录之外对展示用字体执行子集化与水印处理。

### Astro 7.1+ CSP 兼容配置

使用 `buildAstroCspConfig()` 允许样本编辑器生成的内联 `style="..."` 属性，同时保持 `<style>` 与 `<script>` 标签的哈希锁定：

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

## 子路径导出参考

| 导入路径 | 用途 |
| --- | --- |
| `@pygmalion-y/typeface-kit` | 同构工具函数、`fromAstroFontData`、本地化文案、类型、`registerWoff2Decoder` |
| `@pygmalion-y/typeface-kit/specimen` | Astro `<Specimen />` 组件 |
| `@pygmalion-y/typeface-kit/glyphs` | Astro `<GlyphsInspector />` 组件 |
| `@pygmalion-y/typeface-kit/integration` | Astro `typefaceKit()` 集成 |
| `@pygmalion-y/typeface-kit/elements` | `defineTypefaceElements`、`mountSpecimen`、`mountGlyphInspector` |
| `@pygmalion-y/typeface-kit/react` | React 18 / 19 封装组件 |
| `@pygmalion-y/typeface-kit/vue` | Vue 3 封装组件 |
| `@pygmalion-y/typeface-kit/svelte` | Svelte 4 / 5 Action 适配器 |
| `@pygmalion-y/typeface-kit/solid` | SolidJS Ref 绑定器 |
| `@pygmalion-y/typeface-kit/cdn` | 自动注册的浏览器单文件 ESM 包 |
| `@pygmalion-y/typeface-kit/protection` | 运行时无关的轮廓接口、边缘防护、HMAC 签名、Vite 插件与 CSP 辅助函数 |
| `@pygmalion-y/typeface-kit/node` | 仅限 Node 的构建工具（`prepareShowcaseFont` 等） |
| `@pygmalion-y/typeface-kit/styles/all.css` | 完整分层样式表（单文件 CDN 用 `bundle.css`，shadcn/ui 桥接用 `shadcn.css`） |
| `@pygmalion-y/typeface-kit/styles/headless.css` | 仅包含结构布局与功能状态样式（无预设视觉装饰） |
| `@pygmalion-y/typeface-kit/styles/themes/editorial.css` | 可选编辑风格主题预设（暖纸底色、细线边框、锐利圆角） |
| `@pygmalion-y/typeface-kit/styles/themes/brutalist.css` | 可选粗野主义主题预设（极强对比、零圆角、等宽界面） |

## 常见问题

**不使用 Astro 也能用 `@pygmalion-y/typeface-kit` 吗？**
可以。所有交互能力都基于零 Astro 运行时的纯 Web Components（`<type-specimen>` 与 `<glyph-inspector>`），可直接通过 `@pygmalion-y/typeface-kit/elements`、React/Vue/Svelte/Solid 适配器或零构建 CDN 脚本使用。

**支持可变字体与 OpenType 特性吗？**
支持。两个组件均原生支持多轴 `fvar` 可变字体、遵循 CSS Fonts Level 4 互斥规范的 OpenType 特性开关（如 `lnum`/`onum`、`pnum`/`tnum`、`frac`/`afrc`、`sups`/`subs`/`sinf`、字宽与东亚字形标准，以及保持 `smcp`+`c2sc` 与 `ordn` 可组合的成对大小写互斥）与 `locl` 语言切换；在 Astro 中省略 `<GlyphsInspector />` 的 `categories` 时，构建期会自动从字体文件解析 Unicode 分组、变体轴与特性。

**如何在不提供 `.otf` 文件的情况下检视 `.woff2` 字体？**
可以在客户端通过 `registerWoff2Decoder` 注册一次 WOFF2 解码器（如 `wawoff2`），或者直接启用 `prebaked-json` / `endpoint` 受保护模式，让客户端完全不下载原始字体文件。

**字体保护功能会给开源字体项目带来额外体积吗？**
不会。保护功能默认关闭（`{ enabled: false }`），且 `opentype.js` 仅在 `direct` 模式下按需动态加载。

**会与 Tailwind CSS v4 或 Astro 7 严格 CSP 冲突吗？**
不会。所有样式均隔离在 `@layer typeface-kit.*` 中避免优先级冲突，可选的 `styles/shadcn.css` 可直接桥接 shadcn 变量，`buildAstroCspConfig()` 则可在保持 `<script>` 与 `<style>` 哈希锁定的前提下兼容 Astro 7.1+ CSP。

## 本地开发

```bash
npm run build        # 构建产物与类型声明
npm run typecheck    # TypeScript 类型检查
npm run lint:css     # Stylelint CSS 检查
npm test             # 运行 Vitest 测试套件
```

## 社区与开源协议

- **仓库地址：** https://github.com/pygmalion-y/typeface-kit
- **参与贡献：** [CONTRIBUTING.zh-CN.md](./CONTRIBUTING.zh-CN.md) · **更新日志：** [CHANGELOG.zh-CN.md](./CHANGELOG.zh-CN.md) · **安全策略：** [SECURITY.zh-CN.md](./SECURITY.zh-CN.md)
- **开源协议：** [MIT](./LICENSE) © [Yang Shichao](https://pygmalion.xyz)
