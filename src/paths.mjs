import fs from 'node:fs';
import path from 'node:path';

export function toPosix(value) {
  return value.replace(/\\/g, '/');
}

/**
 * Validates that a recorded relative path stays inside `root` and contains no
 * traversal segments, absolute prefixes, or drive letters.
 */
export function assertSafeRelativePath(relativePath, root, options = {}) {
  const { allowRoot = false } = options;
  if (typeof relativePath !== 'string' || relativePath.length === 0) {
    throw new Error('Relative path must be a non-empty string');
  }
  const normalized = toPosix(relativePath);
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Absolute path is not allowed: ${relativePath}`);
  }
  if (allowRoot && normalized === '.') return path.resolve(root);
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.' || segment === '')) {
    throw new Error(`Unsafe path segment in: ${relativePath}`);
  }
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(resolvedRoot, normalized);
  const rel = toPosix(path.relative(resolvedRoot, resolvedTarget));
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes project root: ${relativePath}`);
  }
  return resolvedTarget;
}

export function projectRelative(root, absolutePath) {
  const rel = toPosix(path.relative(path.resolve(root), path.resolve(absolutePath)));
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path is outside project root: ${absolutePath}`);
  }
  return rel;
}

export function comparePaths(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  return left < right ? -1 : left > right ? 1 : 0;
}

export function rootLevelMarkdownFiles(root, extension = '.md', options = {}) {
  const comparator = options.comparator || comparePaths;
  const entries = fs.readdirSync(path.resolve(root), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(extension))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));
}
