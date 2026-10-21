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
export class ParseError extends Error {
  constructor(code, message, context = {}) {
    super(message);
    this.name = 'ParseError';
    this.code = PARSE_ERROR_CODES.includes(code) ? code : ParseErrorCode.FILE_READ_ERROR;
    this.filePath = context.filePath ?? null;
    this.line = Number.isInteger(context.line) && context.line > 0 ? context.line : null;
    this.details = context.details && typeof context.details === 'object' ? { ...context.details } : {};
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      filePath: this.filePath,
      line: this.line,
      details: this.details,
    };
  }
}

export function createParseError(code, message, context = {}) {
  return new ParseError(code, message, context);
}

export function normalizeParseError(error, filePath) {
  if (error instanceof ParseError) {
    return error.toJSON();
  }
  return new ParseError(ParseErrorCode.FILE_READ_ERROR, error?.message || String(error), {
    filePath,
  }).toJSON();
}
