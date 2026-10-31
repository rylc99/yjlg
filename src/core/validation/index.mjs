import { ParseError, ParseErrorCode, ValidationErrorCode, normalizeParseError } from '../errors/index.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { loadValidationRules, DEFAULT_VALIDATION_RULES, DEFAULT_VALIDATION_RULES_PATH, normalizeValidationRules } from './rules.mjs';
import { validateFileIdentity, validateFilename, validatePathSafety } from './path-and-name.mjs';
import { validateBody, validateSlugFormat, validateTitle, detectDuplicates } from './document-rules.mjs';
import { validateLinks } from './links.mjs';

export {
  DEFAULT_VALIDATION_RULES,
  DEFAULT_VALIDATION_RULES_PATH,
  loadValidationRules,
  normalizeValidationRules,
  validateFileIdentity,
  validateFilename,
  validatePathSafety,
  validateBody,
  validateSlugFormat,
  validateTitle,
  detectDuplicates,
  validateLinks,
};

/**
 * Validates one file's identity and (when provided) its parsed document.
 * Returns an array of structured error objects; never throws for content issues.
 */
