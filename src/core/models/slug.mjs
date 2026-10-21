import { createHash } from 'node:crypto';

const EXTENSION_PATTERN = /\.(md|markdown)$/i;

/**
 * Produces a stable, lowercase, URL-safe slug from a filename or title.
 * Unicode letters (including CJK) are preserved; punctuation and whitespace
 * become single hyphens. Inputs with no usable characters get a short hash
 * suffix derived from the original value to remain deterministic.
 */
export function normalizeSlug(input) {
  if (typeof input !== 'string') {
    throw new TypeError('normalizeSlug expects a string');
  }
  const stripped = input.trim().replace(EXTENSION_PATTERN, '');
  const normalized = stripped.normalize('NFKC').toLowerCase();
  const slug = normalized
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');

  if (slug.length === 0) {
    const digest = createHash('sha256').update(input).digest('hex').slice(0, 10);
    return `doc-${digest}`;
  }
  return slug.slice(0, 120);
}
