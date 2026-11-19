import { DEFAULT_TAXONOMY, normalizeTaxonomy } from './config.mjs';

const DEFAULT_NORMALIZE = DEFAULT_TAXONOMY.normalize;

/**
 * Lowercase, trim, collapse whitespace and strip configured prefixes from a
 * single tag. Returns null for empty or non-string inputs.
 */
export function normalizeTag(raw, config = DEFAULT_NORMALIZE) {
  if (typeof raw !== 'string') return null;
  let value = raw;
  if (config.trim !== false) value = value.trim();
  if (config.lowercase !== false) value = value.toLocaleLowerCase('zh-Hans-CN');
  if (config.collapseWhitespace !== false) value = value.replace(/\s+/g, ' ');
  for (const prefix of config.stripPrefixes || []) {
    if (!prefix) continue;
    const lowerPrefix = config.lowercase !== false ? prefix.toLocaleLowerCase('zh-Hans-CN') : prefix;
    if (value.startsWith(lowerPrefix)) value = value.slice(lowerPrefix.length).trim();
  }
  return value.length > 0 ? value : null;
}

/**
 * Applies alias mapping (longest alias first) to a normalized tag.
 */
