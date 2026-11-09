import fs from 'node:fs';
import { ParseError, TaxonomyErrorCode } from '../errors/index.mjs';
import { assertSafeRelativePath } from '../../paths.mjs';

export const DEFAULT_TAXONOMY_PATH = 'config/taxonomy.json';

export const DEFAULT_TAXONOMY = Object.freeze({
  version: 1,
  defaultCategory: 'uncategorized',
  fallbackCategory: 'review',
  minScore: 1,
  normalize: {
    lowercase: true,
    trim: true,
    collapseWhitespace: true,
    stripPrefixes: ['#', 'tag:'],
    aliases: {},
  },
  categories: [],
  dedupe: {
    threshold: 0.86,
    exactThreshold: 1,
    minTitleLength: 4,
    maxPairs: 500,
    removeStopwords: true,
    stopwords: [],
    ignorePunctuation: true,
  },
  qualityGates: {
    maxDuplicateCandidates: 500,
    maxPendingItems: 500,
    requireCategories: true,
    failOnBrokenLinks: false,
  },
});

function taxonomyError(message, details = {}) {
  return new ParseError(TaxonomyErrorCode.TAXONOMY_INVALID, message, {
    filePath: DEFAULT_TAXONOMY_PATH,
    details,
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringSet(value, field) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
    throw taxonomyError(`${field} must be an array of non-empty strings`);
  }
  return value.map((item) => item.trim());
}

function stringMap(value, field) {
  if (!isPlainObject(value)) throw taxonomyError(`${field} must be an object`);
  const result = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof key !== 'string' || key.trim().length === 0 || typeof val !== 'string' || val.trim().length === 0) {
      throw taxonomyError(`${field} contains an invalid alias entry`);
    }
    result[key.trim()] = val.trim();
  }
  return result;
}

/**
 * Validates and normalizes a taxonomy config object. Fails closed on bad
 * versions, malformed categories, invalid thresholds or duplicate category ids.
 */
export function normalizeTaxonomy(input) {
  if (!isPlainObject(input)) throw taxonomyError('Taxonomy config must be a JSON object');
  if (input.version !== 1) throw taxonomyError(`Unsupported taxonomy version: ${input.version}`);

  const merged = {
    ...DEFAULT_TAXONOMY,
    ...input,
    normalize: { ...DEFAULT_TAXONOMY.normalize, ...(isPlainObject(input.normalize) ? input.normalize : {}) },
    dedupe: { ...DEFAULT_TAXONOMY.dedupe, ...(isPlainObject(input.dedupe) ? input.dedupe : {}) },
    qualityGates: { ...DEFAULT_TAXONOMY.qualityGates, ...(isPlainObject(input.qualityGates) ? input.qualityGates : {}) },
  };

  for (const field of ['defaultCategory', 'fallbackCategory']) {
    if (typeof merged[field] !== 'string' || merged[field].trim().length === 0) {
      throw taxonomyError(`${field} must be a non-empty string`);
    }
  }
  if (!Number.isInteger(merged.minScore) || merged.minScore < 1) {
    throw taxonomyError('minScore must be a positive integer');
  }
  if (!Array.isArray(merged.categories)) throw taxonomyError('categories must be an array');

  const seen = new Set();
  const categories = merged.categories.map((category, index) => {
    if (!isPlainObject(category)) throw taxonomyError(`categories[${index}] must be an object`);
    if (typeof category.id !== 'string' || category.id.trim().length === 0) {
      throw taxonomyError(`categories[${index}].id must be a non-empty string`);
    }
    const id = category.id.trim();
    if (seen.has(id)) throw taxonomyError(`Duplicate category id: ${id}`);
    seen.add(id);
    if (typeof category.label !== 'string' || category.label.trim().length === 0) {
      throw taxonomyError(`categories[${index}].label must be a non-empty string`);
    }
    const keywords = stringSet(Array.isArray(category.keywords) ? category.keywords : [], `categories[${index}].keywords`);
    const tagHints = stringSet(Array.isArray(category.tagHints) ? category.tagHints : [], `categories[${index}].tagHints`);
    let titlePattern = null;
    if (category.titlePattern !== undefined && category.titlePattern !== null && category.titlePattern !== '') {
      if (typeof category.titlePattern !== 'string') {
        throw taxonomyError(`categories[${index}].titlePattern must be a string`);
      }
      try {
        titlePattern = new RegExp(category.titlePattern, 'iu');
      } catch (error) {
        throw taxonomyError(`Invalid categories[${index}].titlePattern: ${error.message}`);
      }
    }
    return {
      id,
      label: category.label.trim(),
      description: typeof category.description === 'string' ? category.description.trim() : '',
      keywords,
      tagHints,
      titlePattern,
      titlePatternSource: typeof category.titlePattern === 'string' ? category.titlePattern : null,
    };
  });

  const normalize = {
    lowercase: merged.normalize.lowercase !== false,
    trim: merged.normalize.trim !== false,
    collapseWhitespace: merged.normalize.collapseWhitespace !== false,
    stripPrefixes: stringSet(
      Array.isArray(merged.normalize.stripPrefixes) ? merged.normalize.stripPrefixes : [],
      'normalize.stripPrefixes',
    ),
    aliases: stringMap(merged.normalize.aliases || {}, 'normalize.aliases'),
  };

  const dedupe = {
    threshold: merged.dedupe.threshold,
    exactThreshold: merged.dedupe.exactThreshold,
    minTitleLength: merged.dedupe.minTitleLength,
    maxPairs: merged.dedupe.maxPairs,
    removeStopwords: merged.dedupe.removeStopwords !== false,
    ignorePunctuation: merged.dedupe.ignorePunctuation !== false,
    stopwords: stringSet(
      Array.isArray(merged.dedupe.stopwords) ? merged.dedupe.stopwords : [],
      'dedupe.stopwords',
    ),
  };
  for (const field of ['threshold', 'exactThreshold']) {
    if (typeof dedupe[field] !== 'number' || !Number.isFinite(dedupe[field]) || dedupe[field] <= 0 || dedupe[field] > 1) {
      throw taxonomyError(`dedupe.${field} must be a number in (0, 1]`);
    }
  }
  if (dedupe.threshold > dedupe.exactThreshold) {
    throw taxonomyError('dedupe.threshold cannot exceed dedupe.exactThreshold');
  }
  for (const field of ['minTitleLength', 'maxPairs']) {
    if (!Number.isInteger(dedupe[field]) || dedupe[field] < 1) {
      throw taxonomyError(`dedupe.${field} must be a positive integer`);
    }
  }

  const gates = {
    maxDuplicateCandidates: merged.qualityGates.maxDuplicateCandidates,
    maxPendingItems: merged.qualityGates.maxPendingItems,
    requireCategories: merged.qualityGates.requireCategories !== false,
    failOnBrokenLinks: merged.qualityGates.failOnBrokenLinks === true,
  };
  for (const field of ['maxDuplicateCandidates', 'maxPendingItems']) {
    if (!Number.isInteger(gates[field]) || gates[field] < 0) {
      throw taxonomyError(`qualityGates.${field} must be a non-negative integer`);
    }
  }

  return {
    version: 1,
    defaultCategory: merged.defaultCategory.trim(),
    fallbackCategory: merged.fallbackCategory.trim(),
    minScore: merged.minScore,
    normalize,
    categories,
    dedupe,
    qualityGates: gates,
  };
}

export function loadTaxonomy(root = process.cwd(), options = {}) {
  if (options.taxonomy) return normalizeTaxonomy(options.taxonomy);
  const relativePath = options.taxonomyPath || DEFAULT_TAXONOMY_PATH;
  const absolutePath = assertSafeRelativePath(relativePath, root);
  if (!fs.existsSync(absolutePath)) {
    if (options.optional === true) return normalizeTaxonomy(DEFAULT_TAXONOMY);
    throw taxonomyError(`Taxonomy config file not found: ${relativePath}`, { path: relativePath });
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    throw taxonomyError(`Invalid taxonomy JSON: ${error.message}`, { path: relativePath });
  }
  return normalizeTaxonomy(parsed);
}

export function serializeTaxonomy(taxonomy) {
  return {
    version: taxonomy.version,
    defaultCategory: taxonomy.defaultCategory,
    fallbackCategory: taxonomy.fallbackCategory,
    minScore: taxonomy.minScore,
    normalize: {
      ...taxonomy.normalize,
      aliases: taxonomy.normalize.aliases,
    },
    categories: taxonomy.categories.map(({ titlePattern, titlePatternSource, ...category }) => ({
      ...category,
      titlePattern: titlePatternSource,
    })),
    dedupe: taxonomy.dedupe,
    qualityGates: taxonomy.qualityGates,
  };
}
