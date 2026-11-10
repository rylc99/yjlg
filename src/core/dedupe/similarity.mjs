const PUNCTUATION_PATTERN = /[\p{P}\p{S}\s]+/gu;
const CJK_PATTERN = /[\p{Script=Han}]/u;
const LATIN_WORD_PATTERN = /[a-z0-9]+/gi;

/**
 * Normalizes a title for similarity comparison: lowercases, removes punctuation
 * and configured stopwords, and deduplicates repeated tokens.
 */
