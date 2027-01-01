# 参与贡献 `@pygmalion-y/typeface-kit`

[English](./CONTRIBUTING.md) · **简体中文**

感谢你对本项目的关注与支持！无论是修复 bug、改善无障碍体验、完善框架适配器，还是优化文档，我们都欢迎你的贡献。

## 环境要求

- **Node.js `>=22.0.0`**
- **npm**

## 本地环境配置

```bash
git clone https://github.com/pygmalion-y/typeface-kit.git
cd typeface-kit
npm install
```

## 常用开发命令

```bash
npm run build         # 构建 dist 产物、样式表与 TypeScript 类型声明
npm run typecheck     # 运行 TypeScript 类型检查
npm run lint:css      # 使用 Stylelint 检查 CSS 样式表
npm run format:check  # 使用 Prettier 检查 CSS 格式
npm test              # 运行 Vitest 测试套件
```

## Pull Request 检查清单

1. 保持改动聚焦，每个 PR 只解决单个功能或修复单个问题。
2. 确保 `npm run build && npm run typecheck && npm run lint:css && npm test` 全部通过。
3. 保持浏览器及运行时无关入口（`.`、`./elements`、`./protection`、各框架适配器）不包含任何 `node:*` 或 `fontkit` 导入。
4. 若公共 API、CSS 令牌或事件发生变化，请**同时更新**英文文档（`README.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 等）及其对应的简体中文版本（`*.zh-CN.md`）。
