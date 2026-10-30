import { ParseErrorCode, ValidationErrorCode } from '../errors/index.mjs';
import { DEFAULT_VALIDATION_RULES } from './rules.mjs';

function issue(code, message, filePath, details = {}) {
  return { code, message, filePath, line: null, details };
}

export function validateTitle(title, filePath = '', rules = DEFAULT_VALIDATION_RULES) {
  const value = typeof title === 'string' ? title.trim() : '';
  if (value.length === 0) {
    return [issue(ParseErrorCode.MISSING_TITLE, 'Document has no title', filePath)];
  }
  const length = [...value].length;
  if (length > rules.maxTitleLength) {
    return [issue(
      ValidationErrorCode.TITLE_TOO_LONG,
      `Title is too long (${length} characters; limit ${rules.maxTitleLength})`,
      filePath,
      { length, maxTitleLength: rules.maxTitleLength },
    )];
  }
  return [];
}
