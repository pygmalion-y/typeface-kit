/**
 * Generalized Vite build plugin preventing draft or protected master font binaries
 * from being emitted into production build output (`dist/_astro/`).
 */

export interface BlockedModuleRule {
  /** Substring or RegExp matched against normalized Vite module id (query string stripped). */
  match: string | RegExp;
  /** Evaluated at build time; returns `true` when the module should be replaced with stub exports. */
  isBlocked: () => boolean;
  /** Named exports emitted in place of the blocked asset imports. */
  stubExports: Readonly<Record<string, string>>;
}

export interface BlockedAssetRule {
  /** RegExp matched against emitted asset fileName or originalFileNames. */
  pattern: RegExp;
  isBlocked: () => boolean;
}

export interface FontProtectionVitePluginOptions {
  name?: string;
  blockedModules?: readonly BlockedModuleRule[];
  blockAssetPatterns?: readonly BlockedAssetRule[];
}

interface RollupAssetLike {
  type: 'asset' | 'chunk';
  fileName: string;
  originalFileNames?: string[];
}

export function createFontProtectionVitePlugin(options: FontProtectionVitePluginOptions = {}) {
  const blockedModules = options.blockedModules ?? [];
  const blockAssetPatterns = options.blockAssetPatterns ?? [];

  return {
    name: options.name ?? 'typeface-kit-font-protection',
    apply: 'build' as const,
    load(id: string) {
      const cleanId = id.split('?')[0] ?? id;
      for (const rule of blockedModules) {
        const matched =
          typeof rule.match === 'string' ? cleanId.endsWith(rule.match) : rule.match.test(cleanId);
        if (matched && rule.isBlocked()) {
          return (
            Object.entries(rule.stubExports)
              .map(([exportName, value]) => `export const ${exportName} = ${JSON.stringify(value)};`)
              .join('\n') + '\n'
          );
        }
      }
      return null;
    },
    generateBundle(_outputOptions: unknown, bundle: Record<string, RollupAssetLike>) {
      if (blockAssetPatterns.length === 0) return;
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (asset.type !== 'asset') continue;
        const candidates = [fileName, ...(asset.originalFileNames ?? [])];
        const shouldDelete = blockAssetPatterns.some(
          (rule) => rule.isBlocked() && candidates.some((c) => rule.pattern.test(c)),
        );
        if (shouldDelete) {
          delete bundle[fileName];
        }
      }
    },
  };
}
