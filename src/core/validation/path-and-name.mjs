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
export function validatePathSafety(relativePath, root, rules = DEFAULT_VALIDATION_RULES) {
  const normalized = toPosix(String(relativePath ?? ''));
  if (!normalized || normalized === '.') {
    return [issue(ValidationErrorCode.UNSAFE_PATH, 'File path must be a non-empty relative path', relativePath)];
  }
  const errors = [];
  try {
    assertSafeRelativePath(normalized, root);
  } catch (error) {
    return [issue(ValidationErrorCode.UNSAFE_PATH, error.message, relativePath)];
  }
  const segments = normalized.split('/');
  if (segments.length > rules.maxPathDepth) {
    errors.push(issue(
      ValidationErrorCode.UNSAFE_PATH,
      `Path depth ${segments.length} exceeds maximum ${rules.maxPathDepth}`,
      relativePath,
      { depth: segments.length, maxPathDepth: rules.maxPathDepth },
    ));
  }
  const forbidden = segments.filter((segment) => rules.forbiddenPathSegments.includes(segment));
  if (forbidden.length > 0) {
    errors.push(issue(
      ValidationErrorCode.UNSAFE_PATH,
      `Forbidden path segment(s): ${forbidden.join(', ')}`,
      relativePath,
      { segments: forbidden },
    ));
  }
  return errors;
}
