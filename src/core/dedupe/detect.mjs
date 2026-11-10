import { DedupeErrorCode, ValidationErrorCode } from '../errors/index.mjs';
import { DEFAULT_TAXONOMY, normalizeTaxonomy } from '../taxonomy/config.mjs';
import { normalizeTitle, titleSimilarity } from './similarity.mjs';

function normalizeSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null;
}

function issue(code, message, filePath, details = {}) {
  return { code, message, filePath, line: null, details };
}

/**
 * Detects exact duplicate documents (by SHA-256) and near-duplicate titles
 * (by normalized similarity above `dedupe.threshold`) among parsed records.
 *
 * Pure and deterministic: never deletes or modifies documents; returns pairs,
 * clusters, per-file issues and a summary for reporting.
 */
