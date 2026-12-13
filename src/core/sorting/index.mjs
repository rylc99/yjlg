import { toPosix } from '../../paths.mjs';

/**
 * Platform-independent string comparison. `localeCompare` varies across
 * Node ICU builds and locales, so all persisted artifacts use code-point
 * ordering to guarantee byte-stable output on every machine.
 */
export function compareCodePoints(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  return left < right ? -1 : left > right ? 1 : 0;
}

export function comparePaths(a, b) {
  return compareCodePoints(toPosix(String(a ?? '')), toPosix(String(b ?? '')));
}
