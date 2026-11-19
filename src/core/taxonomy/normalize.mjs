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
export function canonicalizeTag(raw, taxonomy = DEFAULT_TAXONOMY) {
  const config = normalizeTaxonomy(taxonomy).normalize;
  const tag = normalizeTag(raw, config);
  if (!tag) return null;
  const entries = Object.entries(config.aliases)
    .map(([alias, canonical]) => [normalizeTag(alias, { ...config, stripPrefixes: [] }) || alias, canonical])
    .sort((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0], 'en'));
  for (const [alias, canonical] of entries) {
    if (tag === alias || tag.startsWith(`${alias} `)) {
      return normalizeTag(canonical, config) || canonical;
    }
  }
  return tag;
}

/**
 * Normalizes a list of tags, deduplicates via canonical aliases, keeps a
 * deterministic sorted order and reports dropped invalid entries.
 */
export function normalizeTags(tags, taxonomy = DEFAULT_TAXONOMY) {
  const config = normalizeTaxonomy(taxonomy).normalize;
  const canonical = new Set();
  const rejected = [];
  const input = Array.isArray(tags) ? tags : [];
  for (const raw of input) {
    const value = canonicalizeTag(raw, { ...taxonomy, normalize: config });
    if (!value) {
      rejected.push(raw);
      continue;
    }
    canonical.add(value);
  }
  return {
    tags: [...canonical].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
    rejected,
  };
}
