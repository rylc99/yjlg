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
