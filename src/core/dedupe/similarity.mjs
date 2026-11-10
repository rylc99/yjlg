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

/**
 * Computes a deterministic similarity score in [0, 1] between two titles.
 * Blends character/token Dice overlap with bigram Dice overlap so that
 * reordered or lightly edited Chinese titles score high while unrelated
 * titles stay low.
 */
export function titleSimilarity(left, right, options = {}) {
  const a = normalizeTitle(left, options);
  const b = normalizeTitle(right, options);
  if (a.cleaned.length === 0 || b.cleaned.length === 0) return 0;
  if (a.cleaned === b.cleaned) return 1;
  if (a.bigrams.length === 0 || b.bigrams.length === 0) {
    return multisetDice(a.tokens, b.tokens);
  }
  const tokenScore = multisetDice(a.tokens, b.tokens);
  const bigramScore = multisetDice(a.bigrams, b.bigrams);
  return Number((0.4 * tokenScore + 0.6 * bigramScore).toFixed(6));
}

/**
 * Computes Jaccard similarity over normalized token sets for a quick
 * containment check used when comparing body signatures.
 */
export function tokenJaccard(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}
