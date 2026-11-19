import { ContentError, normalizeContentError } from './content-error.mjs';
import {
  ErrorCode,
  ALL_ERROR_CODES,
  MigrationErrorCode,
  ParseErrorCode,
  ValidationErrorCode,
  TaxonomyErrorCode,
  DedupeErrorCode,
  ReportErrorCode,
} from './codes.mjs';
import { EXIT_CODES, USAGE_ERROR_CODES, exitCodeForError } from './exit-codes.mjs';

/**
 * Unified error class for parsing, validation and migration failures.
 * Keeps the historical `ParseError` name and `toJSON()` contract so existing
 * index consumers remain compatible.
 */
export class ParseError extends ContentError {
  constructor(code, message, context = {}) {
    super(code, message, context);
    this.name = 'ParseError';
  }
}

export function createParseError(code, message, context = {}) {
  return new ParseError(code, message, context);
}

export function normalizeParseError(error, filePath) {
  if (error instanceof ContentError) {
    return error.toJSON();
  }
  return new ParseError(ParseErrorCode.FILE_READ_ERROR, error?.message || String(error), {
    filePath,
  }).toJSON();
}

export {
  ContentError,
  normalizeContentError,
  ErrorCode,
  ALL_ERROR_CODES,
  MigrationErrorCode,
  ParseErrorCode,
  ValidationErrorCode,
  TaxonomyErrorCode,
  DedupeErrorCode,
  ReportErrorCode,
  EXIT_CODES,
  USAGE_ERROR_CODES,
  exitCodeForError,
};

export const PARSE_ERROR_CODES = Object.freeze(Object.values(ParseErrorCode));
