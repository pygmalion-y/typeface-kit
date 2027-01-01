# Contributing to `@pygmalion-y/typeface-kit`

**English** · [简体中文](./CONTRIBUTING.zh-CN.md)

Thank you for your interest in contributing! Whether you are fixing a bug, improving accessibility, adding a framework adapter improvement, or refining documentation, contributions are welcome.

## Prerequisites

- **Node.js `>=22.0.0`**
- **npm**

## Local Setup

```bash
git clone https://github.com/pygmalion-y/typeface-kit.git
cd typeface-kit
npm install
```

## Development Commands

```bash
npm run build         # Build dist bundles, styles, and TypeScript declarations
npm run typecheck     # Run TypeScript type checks
npm run lint:css      # Lint CSS stylesheets with Stylelint
npm run format:check  # Check CSS formatting with Prettier
npm test              # Run the Vitest test suite
```

## Pull Request Checklist

1. Keep changes focused and scoped to a single feature or fix.
2. Ensure `npm run build && npm run typecheck && npm run lint:css && npm test` passes cleanly.
3. Preserve zero `node:*` imports in browser/runtime-agnostic entrypoints (`.`, `./elements`, `./protection`, framework adapters).
4. Update **both** English documentation files (`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, etc.) and their Simplified Chinese (`*.zh-CN.md`) counterparts whenever public APIs, CSS tokens, or events change.
