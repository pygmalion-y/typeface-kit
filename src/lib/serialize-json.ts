/**
 * Safely serializes arbitrary JSON payloads for embedding inside inline `<script type="application/json">`
 * blocks, neutralizing closing script tags, HTML entities, and JS line separators.
 */
export function serializeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}
