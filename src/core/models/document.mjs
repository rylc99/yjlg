import { ParseError, ParseErrorCode } from './errors.mjs';

export const INDEX_SCHEMA_VERSION = 1;

/**
 * Validates and shapes a parsed Markdown document into an indexable record.
 * Throws ParseError when required invariants are violated.
 */
