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
export function classifyDocument(document = {}, taxonomy = DEFAULT_TAXONOMY) {
  const config = normalizeTaxonomy(taxonomy);
  const title = typeof document.title === 'string' ? document.title.trim() : '';
  const titleLower = title.toLocaleLowerCase('zh-Hans-CN');
  const rawTags = [
    ...(Array.isArray(document.tags) ? document.tags : []),
    ...(Array.isArray(document.tagClues) ? document.tagClues : []),
  ];
  const { tags, rejected } = normalizeTags(rawTags, config);
  const canonicalTags = new Set(tags);

  const scores = [];
  for (const [index, category] of config.categories.entries()) {
    let score = 0;
    const matchedKeywords = [];
    for (const keyword of category.keywords) {
      const normalized = canonicalizeTag(keyword, config) || keyword.toLocaleLowerCase('zh-Hans-CN');
      let matched = false;
      if (titleLower.includes(keyword.toLocaleLowerCase('zh-Hans-CN'))) matched = true;
      else if (canonicalTags.has(normalized) || canonicalTags.has(keyword.toLocaleLowerCase('zh-Hans-CN'))) matched = true;
      if (matched) {
        score += 2;
        matchedKeywords.push(keyword);
      }
    }
    for (const hint of category.tagHints) {
      const normalized = canonicalizeTag(hint, config) || hint.toLocaleLowerCase('zh-Hans-CN');
      if (canonicalTags.has(normalized)) {
        score += 3;
        matchedKeywords.push(`tag:${hint}`);
      }
    }
    if (category.titlePattern && category.titlePattern.test(title)) {
      score += 4;
      matchedKeywords.push('titlePattern');
    }
    scores.push({
      id: category.id,
      label: category.label,
      score,
      matchedKeywords: [...new Set(matchedKeywords)],
      order: index,
    });
  }

  scores.sort((a, b) => b.score - a.score || a.order - b.order);
  const best = scores[0];
  const fallback = !best || best.score < config.minScore;
  const chosen = fallback
    ? config.categories.find((category) => category.id === config.fallbackCategory)
      || { id: config.fallbackCategory, label: config.fallbackCategory }
    : best;

  return {
    category: chosen.id,
    categoryLabel: chosen.label,
    score: fallback ? 0 : best.score,
    scores: scores.map(({ order, ...rest }) => rest),
    tags,
    rejectedTags: rejected,
    matchedKeywords: fallback ? [] : best.matchedKeywords,
    fallback,
  };
}

/**
 * Applies taxonomy classification to a list of parsed document records,
 * returning a new array with `category`, `categoryLabel`, `tags`,
 * `classification` and `sourcePath` preserved.
 */
export function classifyCorpus(documents, taxonomy = DEFAULT_TAXONOMY) {
  const config = normalizeTaxonomy(taxonomy);
  const results = [];
  const categoryDistribution = {};
  for (const category of config.categories) categoryDistribution[category.id] = 0;
  categoryDistribution[config.fallbackCategory] ??= 0;
  categoryDistribution[config.defaultCategory] ??= 0;

  for (const document of Array.isArray(documents) ? documents : []) {
    const classified = classifyDocument(document, config);
    categoryDistribution[classified.category] = (categoryDistribution[classified.category] || 0) + 1;
    results.push({
      ...document,
      sourcePath: document?.sourcePath ?? document?.filePath ?? '',
      category: classified.category,
      categoryLabel: classified.categoryLabel,
      tags: classified.tags,
      classification: {
        score: classified.score,
        fallback: classified.fallback,
        matchedKeywords: classified.matchedKeywords,
        rejectedTags: classified.rejectedTags,
        scores: classified.scores,
      },
    });
  }
  return { documents: results, categoryDistribution };
}

export { uniqueLower };
