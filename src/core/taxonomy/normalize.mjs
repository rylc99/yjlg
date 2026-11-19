import { DEFAULT_TAXONOMY, normalizeTaxonomy } from './config.mjs';

const DEFAULT_NORMALIZE = DEFAULT_TAXONOMY.normalize;

/**
 * Lowercase, trim, collapse whitespace and strip configured prefixes from a
 * single tag. Returns null for empty or non-string inputs.
 */
