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
export function validateFile(file, root, rules = DEFAULT_VALIDATION_RULES, options = {}) {
  const relativePath = file?.relativePath ?? file?.sourcePath ?? '';
  const errors = validateFileIdentity(file, root, rules);

  const document = options.document ?? (file?.document || null);
  if (!document && options.skipDocument === true) return errors;

  if (document) {
    errors.push(...validateTitle(document.title, relativePath, rules));
    errors.push(...validateBody(
      typeof document.bodyLength === 'number' ? document.bodyLength : 0,
      relativePath,
      rules,
    ));
    errors.push(...validateSlugFormat(document.slug, relativePath, rules));

    if (typeof options.text === 'string') {
      errors.push(...validateLinks(options.text, relativePath, rules, {
        baseLine: options.baseLine,
        ignoreCodeBlocks: options.ignoreCodeBlocks,
      }));
    } else if (Array.isArray(document.links)) {
      errors.push(...validateLinks(document.links.join('\n'), relativePath, rules));
    }
  } else if (options.rawText !== undefined) {
    errors.push(...validateLinks(options.rawText, relativePath, rules));
  }
  return errors;
}

/**
 * Validates the entire corpus: paths, filenames, titles, bodies, slugs,
 * relative links and cross-file duplicates. Returns `{ ok, rules, errors,
 * byFile, counts }` and never writes to disk.
 */
