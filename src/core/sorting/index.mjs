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

/**
 * Decorates items with their original index so equal keys retain input order
 * on every JavaScript engine (Array.prototype.sort stability is guaranteed in
 * modern engines, but the explicit tie-breaker makes intent unambiguous).
 */
export function stableSort(items, comparator, keyFn = (item) => item) {
  if (!Array.isArray(items)) return [];
  return items
    .map((value, index) => ({ value, index }))
    .sort((a, b) => {
      const result = comparator(keyFn(a.value), keyFn(b.value), a.value, b.value);
      return result !== 0 ? result : a.index - b.index;
    })
    .map(({ value }) => value);
}

export function sortByKey(items, keyFn) {
  return stableSort(items, (a, b) => compareCodePoints(a, b), keyFn);
}

export function sortIssueList(issues) {
  return stableSort(
    Array.isArray(issues) ? issues : [],
    (a, b) => (
      comparePaths(a?.filePath, b?.filePath)
      || compareCodePoints(a?.code, b?.code)
      || ((Number(a?.line) || 0) - (Number(b?.line) || 0))
      || compareCodePoints(a?.message, b?.message)
    ),
  );
}

export function sortReportByFile(byFile) {
  const entries = byFile && typeof byFile === 'object' ? Object.entries(byFile) : [];
  return Object.fromEntries(
    stableSort(entries, (a, b) => comparePaths(a[0], b[0]))
      .map(([filePath, issues]) => [toPosix(filePath), sortIssueList(issues)]),
  );
}

/**
 * Recursively sorts object keys (arrays keep their element order) so JSON
 * serialization is deterministic regardless of insertion order.
 */
export function sortObjectKeys(value, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map((item) => sortObjectKeys(item, seen));
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const sorted = {};
  for (const key of Object.keys(value).sort(compareCodePoints)) {
    sorted[key] = sortObjectKeys(value[key], seen);
  }
  seen.delete(value);
  return sorted;
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(sortObjectKeys(value), null, space);
}
