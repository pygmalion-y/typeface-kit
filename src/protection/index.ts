/**
 * Runtime-agnostic protection & CSP entrypoint for `@pygmalion-y/typeface-kit`.
 * Safe for Cloudflare Workers, Astro Middleware, SSR API routes, and Vite configs.
 */
export * from './signing';
export * from './edge-guard';
export * from './outline-handler';
export * from './vite-plugin';
export * from './csp';
