/**
 * Optional Astro integration for `@pygmalion-y/typeface-kit`.
 * Configures Vite chunk splitting for `opentype.js` and optionally attaches font-protection build rules.
 */
import type { AstroIntegration } from 'astro';
import { createFontProtectionVitePlugin, type FontProtectionVitePluginOptions } from './protection/vite-plugin';

export interface TypefaceKitIntegrationOptions {
  /** Split `opentype.js` into a dedicated client chunk loaded only in direct protection-off mode. */
  splitOpentypeChunk?: boolean;
  /** Optional Vite plugin rules blocking draft/master font assets from `dist/_astro/`. */
  protection?: FontProtectionVitePluginOptions;
}

export function typefaceKit(options: TypefaceKitIntegrationOptions = {}): AstroIntegration {
  return {
    name: '@pygmalion-y/typeface-kit',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        const plugins = options.protection ? [createFontProtectionVitePlugin(options.protection)] : [];
        const splitOpentype = options.splitOpentypeChunk !== false;

        updateConfig({
          vite: {
            plugins,
            ssr: {
              noExternal: ['@pygmalion-y/typeface-kit'],
            },
            ...(splitOpentype
              ? {
                  optimizeDeps: {
                    include: ['opentype.js'],
                  },
                  environments: {
                    client: {
                      build: {
                        rolldownOptions: {
                          output: {
                            codeSplitting: {
                              groups: [
                                {
                                  name: 'opentype',
                                  test: /[\\/]node_modules[\\/]opentype\.js[\\/]/,
                                },
                              ],
                            },
                          },
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        });
      },
    },
  };
}

export default typefaceKit;
