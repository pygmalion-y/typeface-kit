# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

`@pygmalion-y/typeface-kit` includes optional font-protection utilities (`@pygmalion-y/typeface-kit/protection`), including HMAC URL signing, edge request guards, single-glyph outline handlers, and Vite build leak guards.

If you discover a security issue—such as a bypass in `createFontEdgeGuard`, `verifyProtectedUrl`, `createGlyphOutlineHandler`, or `createFontProtectionVitePlugin`—please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories on the repository:

- https://github.com/pygmalion-y/typeface-kit

Please include:
1. A clear description of the vulnerability and affected entrypoint.
2. Minimal reproduction steps or a proof-of-concept request/config.
3. Any suggested mitigation if known.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
