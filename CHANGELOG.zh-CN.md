# 更新日志

[English](./CHANGELOG.md) · **简体中文**

本文档记录 `@pygmalion-y/typeface-kit` 的所有重要变更。

格式遵循 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)，版本号遵循[语义化版本规范](https://semver.org/)。

## [0.4.0] - 2027-01-01

### 新增
- **`fvar`/`STAT` 命名实例**：将 `FontNamedInstance` 提升至 `src/types/font-source.ts`，自动对接 `inspectFontCapabilities().namedInstances` 到 `<Specimen />` 与 `<GlyphsInspector />`，新增 `toolbar.instances` / `data-part="instances"` 选择器及 `el.setInstance()`。
- **自动 `opsz` 光学字号锁定**：存在 `opsz` 轴时新增 `Auto` 开关（自动模式设置 `font-optical-sizing: auto` 并在 `font-variation-settings` 与 `getCss()` 中省略 `"opsz"`），支持滑块实时跟踪与 `el.setAutoOpsz()`。
- **瀑布流模式（`mode="waterfall"`）**：新增多字号联动梯级预览（默认 `waterfallSizes: [72, 56, 42, 32, 24, 18, 14, 12]`），借助 CSS 自定义属性继承让文本编辑、字重、可变轴、OpenType 悬停预览、大小写与字偶距在所有字号行同步更新。
- **大小写、光学字偶距与可变轴动画**：新增 `toolbar.textCase`（`none` / `uppercase` / `capitalize` / `lowercase`）、`toolbar.kerning`（`font-kerning: normal | none`）、`toolbar.animateAxes`（零跳变余弦往复播放/暂停循环及 CSS 切换图标）、`textCase`/`kerning` 同步字段、EN/ZH-CN 文案、`play`/`pause` 图标与命令式方法（`setInstance`、`setTextCase`、`setKerning`、`setAutoOpsz`、`toggleAxisAnimation`、`stopAllAnimations`）。
- **专业 `<glyph-inspector>` 画布检视（缩放、平移、节点坐标与叠加层）**：支持 `100%`–`800%` 缩放与拖动平移（按钮、`Ctrl`/`⌘` + 滚轮、双击；放大时暂停水平调轴），悬停节点实时显示 `(x, y)` 字体坐标（`findNearestGlyphNode`），支持边界框叠加层（`showBbox`，虚线墨水边界与 `W × H`）与路径方向叠加层（`showDirection`，轮廓起点与绕向箭头）。
- **受保护感知的复制/导出菜单与多词搜索**：新增 `src/lib/glyph-copy.ts`（`char`、`unicode`、`html`、`css`，以及**严格限定在 `direct` 非保护模式下**的 `svg-path`/`svg`）、`src/lib/glyph-search.ts`（多词匹配字符、标签、Unicode、分类、OpenType 特性与 `locl` 语言）、可选 `categoryTabs`、`tf-glyph-copy` 事件、命令式方法（`setZoom`、`resetView`、`setOverlays`、`setInstance`、`setCategory`、`copyGlyph`、`getGlyphSvg`）及 5 个新 `KitControlClassNames` 钩子。
- **全量简体中文文档对齐**：新增 `CHANGELOG.zh-CN.md`、`CONTRIBUTING.zh-CN.md`、`SECURITY.zh-CN.md` 与 `fixtures/fonts/README.zh-CN.md`，并在所有 Markdown 文档顶部添加双向语言切换链接。

## [0.3.0] - 2026-12-31

### 新增
- **主题预设与结构化无头样式**：新增 `@pygmalion-y/typeface-kit/styles/themes/editorial.css`（暖纸底色、细线边框、锐利圆角、扁平层级）、`@pygmalion-y/typeface-kit/styles/themes/brutalist.css`（极强明暗对比、零圆角、等宽界面、硬边阴影）与 `@pygmalion-y/typeface-kit/styles/headless.css`（仅包含布局与功能状态规则，不包含预设配色、边框或阴影）。
- **稳定的 `data-part` 钩子与扩展后的 `KitControlClassNames`**：在 `<Specimen />` / `<type-specimen>` 和 `<GlyphsInspector />` / `<glyph-inspector>`（含 Astro SSR 与独立 DOM 渲染器）中加入 `data-part` 属性，并新增 21 个可选宿主类名钩子，覆盖工具栏、滑块、按钮组、色板、预设、编辑器、画布容器、搜索框、字形网格与单元格。
- **工具栏分组排序**：新增 `toolbar.order`（`'metrics' | 'presets' | 'swatches' | 'layout' | 'openType'`）与 `resolveSpecimenToolbarOrder()`，支持宿主自定义工具栏分组顺序或将控制组移至度量滑块之前。
- **`<glyph-inspector>` 定制化能力对齐**：
  - 在 Astro、Web Component、独立渲染器与 Vue 适配器中新增 `layout`（`'split' | 'split-reverse' | 'stacked'`）和 `density`（`'comfortable' | 'compact'`）。
  - 新增 5 个 Light DOM 扩展插槽（`toolbar-start`、`toolbar-end`、`canvas-actions`、`before-grid`、`after-grid`），独立模式重渲染自动保留并在 React/Vue 中安全协调。
  - 新增 `GlyphInspectorControllerHandle` 与命令式方法（`getState()`、`selectGlyph()`、`setWeight()`、`setAxis()`、`setAxes()`、`toggleOutlines()`、`setSearch()`），支持多轴命令式更新与 `layout`/`density`/`fontFamily`/`selectedWeight` 无损原地补丁。
- **容器查询响应式 `<glyph-inspector>`**：在 `.tf-gi-root` 上启用 `container-type: inline-size; container-name: tf-gi;`，参数化布局令牌（`--tf-gi-layout-columns`、`--tf-gi-grid-cols`、`--tf-gi-canvas-height` 及 `-md`/`-sm` 变体），并在 `bind.ts` 与 `scroll-fades.ts` 中通过 `ResizeObserver` 监听容器宽度。

### 变更
- **破坏性变更：** `bindGlyphInspector(root)` 现在返回 `GlyphInspectorControllerHandle`（含 `.dispose()` 与命令式方法），不再是单一的 `() => void` 清理函数。
- React 适配器（`react-factory.ts` / `dist/react.js`）现已支持 `children`、对象/回调 `ref` 与 `elementRef` 及 `React.forwardRef`；Vue 适配器（`vue-factory.ts`）转发默认插槽并通过 `ctx.expose` 暴露 `TypefaceSpecimen` 与 `GlyphsInspector` 的全部命令式方法。

### 修复
- 修复 Astro `<Specimen />` 未将 `toolbar-start`、`toolbar-end` 与 `after-editor` 插槽透传至 `<SpecimenBlock />` 的问题（现同时支持全局共享与按块索引覆盖如 `toolbar-end-0`，并通过 `Astro.slots.render()` 避免产生空的幽灵插槽节点）。
- 修复 Vue `TypefaceSpecimen` 遗漏 v0.2.0 属性（`chrome`、`density`、`syncGroup`、`syncFields`、`syncUrl`、`syncUrlPrefix`）的问题。
- 修复 React/Vue 在 Light DOM 插槽节点迁移时的 DOM 协调错误（在 `<type-specimen>` 与 `<glyph-inspector>` 上重写 `appendChild`、`insertBefore` 与 `removeChild`）。
- 修复服务端/边缘 `endpoint` 保护模式（`createGlyphOutlineHandler`）误用 `opentype.js` 原始 `variation.getTransform` 而非 `variable-glyph.ts` 中符合规范的 TrueType `gvar` + IUP 求值器的问题。

## [0.2.0] - 2026-12-31

### 新增
- `<Specimen />` 与 `<type-specimen>` 新增 `chrome`（`'visible' | 'shy' | 'floating' | 'none'`）与 `density`（`'comfortable' | 'compact'`）预设。
- 新增细粒度 `toolbar` 开关（`weight`、`size`、`lineHeight`、`letterSpacing`、`align`、`columns`、`openType`、`swatches`、`presets`、`syncToggle`、`mobileDrawer`）。
- 内置配色色板（`toolbar.swatches`）、示例文本预设（`toolbar.presets`）、点击滑块数值原地编辑以及可折叠移动端工具栏抽屉（`toolbar.mobileDrawer`）。
- 新增多样本联动（`syncGroup` / `syncFields` / `toolbar.syncToggle`，带防循环广播）及可分享 URL 状态同步（`syncUrl: 'hash' | 'query'`、`syncUrlPrefix`）。
- 新增 Light DOM 扩展插槽（`toolbar-start`、`toolbar-end`、`after-editor`），重渲染自动保留。
- 新增命令式控制 API：`getState()`、`setState()`、`setText()`、`setAxis()`、`toggleFeature()`、`setSwatch()`、`reset()`、`getCss()`。
- 在 `styles/tokens.css` 中新增 `.tf-light` / `.tf-dark` 与 `[data-tf-theme='light'|'dark']` 局部主题岛与 `:where(:root)` 零优先级默认令牌。
- 新增 EN 与 ZH-CN 文案及 `sliders` / `link` 图标。

### 变更
- **破坏性变更：** `<Specimen />` 与 `<type-specimen>` 默认 `chrome` 调整为 `'visible'`（如需原有悬停显隐效果请传 `chrome="shy"`）。
- **破坏性变更：** `bindSpecimen(host)` 现在返回 `SpecimenControllerHandle` 而非裸清理函数。
- `tf-change` 事件详情扩展 `source: 'user' | 'sync' | 'api'` 与 `swatch`。
- 对齐 CSS Fonts Level 4 与 OpenType 互斥规范：将 `ordn` 从 `vertical-position` 移除并归入 `Figures`；新增 `fraction-style`、`glyph-width`、`east-asian-variant` 互斥组及成对大小写互斥规则（保持 `smcp`+`c2sc` 与 `pcap`+`c2pc` 可组合）；`normalizeExclusiveFeatures()` 改为后写覆盖策略并在 `specimen-opentype-panel.css` 中为互斥项添加单选圆点与分隔线。

### 修复
- 修复禁用 `toolbar.axes` 时字重选择器卡在初始 `wght` 的问题。
- 修复 `Roman | Italic` 双栏字重菜单中斜体选项被 `font: inherit` 覆盖而显示为正体的问题。

## [0.1.5] - 2026-12-30

### 修复
- 在 `<glyph-inspector>`（`variable-glyph.ts`）中以符合规范的 TrueType `gvar` 元组 + IUP（未触碰点插值）求值器替换 `opentype.js` 2.0.x 的 `gvar` 变换，解决 Inter Variable 等多轴 TrueType 可变字体轮廓畸变问题。

## [0.1.4] - 2026-12-30

### 变更
- 将零依赖默认 UI 全面升级为 **shadcn/ui（New York / Zinc）** 风格：自定义填充轨道 `<Slider>`（`--tf-range-progress`）、带勾选标记的 `<Select>`、`<Toggle>` / `<Badge>` 胶囊、`<Input>` 搜索、`ToggleGroup` 分段按钮、`shadow-xs` 表面与 `--tf-ring` 焦点环。
- 新增 `--tf-muted`、`--tf-ring`、`--tf-shadow-xs`、`--tf-shadow-sm` 与 `--tf-slider-*` 令牌并在 `styles/shadcn.css` 中完成桥接。
- 使用真实默认 UI 重新录制 README 与社交预览素材。

## [0.1.3] - 2026-12-30

### 新增
- 在 `README.md` 与 `README.zh-CN.md` 中新增 `<type-specimen>` 动态预览图。

### 修复
- 将 `<glyph-inspector>` 画布缩放锁定到字体全局常量度量（`boundsTop`/`boundsBottom` 与 `1.25 × unitsPerEm` 参考宽度），避免拖动可变轴或切换宽窄字形时画布反复缩放。
- 为超出画布宽度的超宽字形添加主题无关的 `destination-out` 水平边缘渐变淡出。

## [0.1.2] - 2026-12-30

### 变更
- 重构 `README.md` 并新增 `README.zh-CN.md`（纳入 npm 包 `files`），补充效果演示、徽章、对比表与 FAQ。
- 新增社区健康与引用元数据文件（`CONTRIBUTING.md`、`SECURITY.md`、`CHANGELOG.md`、`CITATION.cff`）并扩充 npm `keywords`。

## [0.1.1] - 2026-12-30

### 新增
- 推出双模式 Web Components（`<type-specimen>` 与 `<glyph-inspector>`），兼顾零 CLS Astro SSR 渐进增强与独立客户端渲染。
- 提供原生 Astro 6 / 7 组件（`<Specimen />`、`<GlyphsInspector />`）、`fromAstroFontData()` 与 `typefaceKit()` 集成。
- 提供 React 18/19、Vue 3、Svelte 4/5、SolidJS 适配器、命令式 JS/TS API 与零构建 CDN 包。
- 提供分层 CSS（`@layer typeface-kit.*`）、`--tf-*` 设计令牌、暗色模式与 Tailwind v4 / shadcn/ui 桥接（`styles/shadcn.css`）。
- 内置英文与简体中文（`ZH_CN_*`）文案预设。
- 提供可选 WOFF2 客户端解码钩子（`registerWoff2Decoder`）与完整可选字体防盗基础设施。
