/**
 * Parse CSS variable-font menu tokens used across specimen and glyph inspector
 * (e.g. `450`, `400-italic`).
 */
export interface ParseVariableFontStyleTokenOptions {
  /** When the numeric segment is not digits (e.g. token `foo-italic`). Default `400`. */
  fallbackNumericWeight?: string;
}

export function parseVariableFontStyleToken(
  token: string,
  options?: ParseVariableFontStyleTokenOptions,
): { weight: string; italic: boolean } {
  const fallback = options?.fallbackNumericWeight ?? '400';
  const italic = token.endsWith('-italic');
  const numeric = token.replace(/-italic$/u, '');
  return {
    weight: /^\d+$/u.test(numeric) ? numeric : fallback,
    italic,
  };
}
