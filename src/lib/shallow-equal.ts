/**
 * Lightweight bounded structural equality helper used by `setProps()` so React/Vue
 * re-renders passing fresh object/array literals with unchanged values do not trigger
 * unnecessary full DOM teardown (which would lose specimen caret position / edits).
 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

export function isShallowEqualValue(a: unknown, b: unknown, depth = 2): boolean {
  if (Object.is(a, b)) return true;
  if (depth <= 0 || !a || !b || typeof a !== 'object' || typeof b !== 'object') return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!isShallowEqualValue(a[i], b[i], depth - 1)) return false;
    }
    return true;
  }

  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
      if (!isShallowEqualValue(a[key], b[key], depth - 1)) return false;
    }
    return true;
  }

  return false;
}
