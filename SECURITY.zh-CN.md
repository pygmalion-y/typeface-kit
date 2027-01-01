# 安全策略

[English](./SECURITY.md) · **简体中文**

## 支持的版本

| 版本 | 是否支持 |
| --- | --- |
| `0.4.x` | 是 |
| `0.3.x` | 仅安全修复 |
| `< 0.3` | 否 |

## 报告安全漏洞

`@pygmalion-y/typeface-kit` 内置可选的字体防盗保护工具集（`@pygmalion-y/typeface-kit/protection`），包括 HMAC URL 签名、边缘请求防护、单字形轮廓端点处理器以及 Vite 构建泄漏守卫。此外，当启用 `protection.enabled`（`prebaked-json` 或 `endpoint` 模式）时，`<glyph-inspector>` 会严格禁用 SVG 路径及 `<svg>` 代码导出。

如果你发现了安全漏洞——例如 `createFontEdgeGuard`、`verifyProtectedUrl`、`createGlyphOutlineHandler`、`createFontProtectionVitePlugin` 或受保护模式 SVG 导出屏蔽的绕过方式——请**不要**提交公开的 GitHub Issue。

请通过本仓库的 GitHub Security Advisories 私下提交报告：

- https://github.com/pygmalion-y/typeface-kit

请在报告中提供：
1. 漏洞的清晰描述及受影响的入口路径。
2. 最小复现步骤或概念验证（PoC）请求与配置。
3. 已知的修复或缓解建议（如有）。

我们计划在 72 小时内确认收到报告，并在公开披露前协调发布修复版本。
