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
