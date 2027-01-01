# Security Policy

**English** · [简体中文](./SECURITY.zh-CN.md)

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.4.x` | Yes |
| `0.3.x` | Security fixes only |
| `< 0.3` | No |

## Reporting a Vulnerability

`@pygmalion-y/typeface-kit` includes optional font-protection utilities (`@pygmalion-y/typeface-kit/protection`), including HMAC URL signing, edge request guards, single-glyph outline handlers, and Vite build leak guards. In addition, `<glyph-inspector>` strictly disables SVG path and `<svg>` markup export whenever `protection.enabled` is true (`prebaked-json` or `endpoint` modes).

If you discover a security issue—such as a bypass in `createFontEdgeGuard`, `verifyProtectedUrl`, `createGlyphOutlineHandler`, `createFontProtectionVitePlugin`, or protected-mode outline export suppression—please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories on the repository:

- https://github.com/pygmalion-y/typeface-kit

Please include:
1. A clear description of the vulnerability and affected entrypoint.
2. Minimal reproduction steps or a proof-of-concept request/config.
3. Any suggested mitigation if known.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
