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

export function validateBody(bodyLength, filePath = '', rules = DEFAULT_VALIDATION_RULES) {
  if (!Number.isInteger(bodyLength) || bodyLength < rules.minBodyLength) {
    return [issue(
      ParseErrorCode.EMPTY_BODY,
      `Document body is empty (length ${bodyLength}; minimum ${rules.minBodyLength})`,
      filePath,
      { bodyLength, minBodyLength: rules.minBodyLength },
    )];
  }
  return [];
}

export function validateSlugFormat(slug, filePath = '', rules = DEFAULT_VALIDATION_RULES) {
  const value = typeof slug === 'string' ? slug.trim() : '';
  const errors = [];
  if (value.length === 0) {
    errors.push(issue(ValidationErrorCode.DUPLICATE_SLUG, 'Document has no usable slug', filePath));
  } else {
    if ([...value].length > rules.maxSlugLength) {
      errors.push(issue(
        ValidationErrorCode.UNSAFE_PATH,
        `Slug is too long (${[...value].length} characters; limit ${rules.maxSlugLength})`,
        filePath,
        { slug: value, maxSlugLength: rules.maxSlugLength },
      ));
    }
    if (value.startsWith('.') || value.includes('/') || value.includes('\\') || value.includes('..')) {
      errors.push(issue(
        ValidationErrorCode.UNSAFE_PATH,
        `Slug contains unsafe path characters: ${value}`,
        filePath,
        { slug: value },
      ));
    }
  }
  return errors;
}

/**
 * Detects duplicate slug and normalized title across the corpus.
 * Returns a map of filePath -> issue array plus a flat list for reporting.
 */
