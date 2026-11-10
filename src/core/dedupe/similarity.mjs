const PUNCTUATION_PATTERN = /[\p{P}\p{S}\s]+/gu;
const CJK_PATTERN = /[\p{Script=Han}]/u;
const LATIN_WORD_PATTERN = /[a-z0-9]+/gi;

/**
 * Normalizes a title for similarity comparison: lowercases, removes punctuation
 * and configured stopwords, and deduplicates repeated tokens.
 */
export function normalizeTitle(title, options = {}) {
  if (typeof title !== 'string') return { cleaned: '', tokens: [], bigrams: [] };
  const collapseWhitespace = options.collapseWhitespace !== false;
  const ignorePunctuation = options.ignorePunctuation !== false;
  const removeStopwords = options.removeStopwords !== false;
  const stopwords = new Set(
    (Array.isArray(options.stopwords) ? options.stopwords : [])
      .filter((word) => typeof word === 'string')
      .map((word) => word.toLocaleLowerCase('zh-Hans-CN').trim())
      .filter(Boolean),
  );

  let cleaned = title.toLocaleLowerCase('zh-Hans-CN').trim();
  if (collapseWhitespace) cleaned = cleaned.replace(/\s+/g, ' ');
  if (ignorePunctuation) cleaned = cleaned.replace(PUNCTUATION_PATTERN, '');
  else if (collapseWhitespace) cleaned = cleaned.replace(/\s+/g, '');

  const tokens = [];
  for (const raw of cleaned.match(LATIN_WORD_PATTERN) || []) {
    if (!removeStopwords || !stopwords.has(raw)) tokens.push(raw);
  }
  for (const char of cleaned) {
    if (CJK_PATTERN.test(char)) {
      if (!removeStopwords || !stopwords.has(char)) tokens.push(char);
    }
  }

  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i += 1) bigrams.push(`${tokens[i]}\u0000${tokens[i + 1]}`);
  return { cleaned, tokens, bigrams };
}

function multisetDice(left, right) {
  if (left.length === 0 && right.length === 0) return 1;
  if (left.length === 0 || right.length === 0) return 0;
  const counts = new Map();
  for (const item of left) counts.set(item, (counts.get(item) || 0) + 1);
  let overlap = 0;
  for (const item of right) {
    const remaining = counts.get(item) || 0;
    if (remaining > 0) {
      overlap += 1;
      counts.set(item, remaining - 1);
    }
  }
  return (2 * overlap) / (left.length + right.length);
}
