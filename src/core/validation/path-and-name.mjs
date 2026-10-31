import path from 'node:path';
import { ParseError, ValidationErrorCode } from '../errors/index.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { DEFAULT_VALIDATION_RULES } from './rules.mjs';

function issue(code, message, filePath, details = {}) {
  return new ParseError(code, message, { filePath, details }).toJSON();
}

/**
 * Checks that a project-relative path never escapes root, has no traversal or
 * forbidden segments, and respects the configured depth limit.
 */
