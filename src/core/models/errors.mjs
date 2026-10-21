/**
 * Structured error codes emitted while reading and parsing Markdown documents.
 * Every failure is recorded per file so index generation can continue.
 */
export const ParseErrorCode = Object.freeze({
  ENCODING_INVALID: 'ENCODING_INVALID',
  EMPTY_BODY: 'EMPTY_BODY',
  FRONTMATTER_INVALID: 'FRONTMATTER_INVALID',
  MISSING_TITLE: 'MISSING_TITLE',
  FILE_READ_ERROR: 'FILE_READ_ERROR',
  INDEX_WRITE_ERROR: 'INDEX_WRITE_ERROR',
});

export const PARSE_ERROR_CODES = Object.freeze(Object.values(ParseErrorCode));

/**
 * Error carrying machine-readable context that can be serialized into
 * `content/index.json` without losing the failure location or reason.
 */
