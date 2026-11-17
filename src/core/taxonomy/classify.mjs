import { DEFAULT_TAXONOMY, normalizeTaxonomy } from './config.mjs';
import { canonicalizeTag, normalizeTags } from './normalize.mjs';

function uniqueLower(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .filter((value) => typeof value === 'string')
      .map((value) => value.toLocaleLowerCase('zh-Hans-CN').replace(/\s+/g, ' ').trim())
      .filter(Boolean),
  )];
}

/**
 * Scores every configured category against the normalized title, canonical
 * tags and metadata tag clues. Ties are broken by configured order.
 * Returns `{ category, categoryId, label, score, scores, tags, rejectedTags,
 * matchedKeywords, fallback }` without ever throwing on content inputs.
 */
