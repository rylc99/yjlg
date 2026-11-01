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
export function validateCorpus(files, root, options = {}) {
  const rules = loadValidationRules(root, options);
  const byFile = new Map();
  const errors = [];

  const add = (filePath, issue) => {
    const key = filePath || '(unknown)';
    if (!byFile.has(key)) byFile.set(key, []);
    byFile.get(key).push(issue);
    errors.push(issue);
  };

  for (const file of files) {
    const relativePath = file?.relativePath ?? file?.sourcePath ?? '';
    let result;
    try {
      result = validateFile(file, root, rules, options);
    } catch (error) {
      result = [normalizeParseError(error, relativePath)];
    }
    for (const issue of result) add(relativePath, issue);
  }

  const duplicateResult = detectDuplicates(
    (Array.isArray(files) ? files : []).map((file) => file?.document).filter(Boolean),
  );
  for (const [filePath, issues] of duplicateResult.perFile) {
    for (const issue of issues) add(filePath, issue);
  }

  const counts = {};
  for (const issue of errors) {
    counts[issue.code] = (counts[issue.code] || 0) + 1;
  }
  return {
    ok: errors.length === 0,
    rules,
    errors,
    byFile: Object.fromEntries([...byFile.entries()].sort((a, b) => a[0].localeCompare(b[0], 'en'))),
    counts,
    totalFiles: Array.isArray(files) ? files.length : 0,
  };
}

/**
 * Formats a per-file issue list for CLI output without truncating any failure.
 */
export function formatValidationReport(report) {
  const lines = [];
  lines.push(`Validation ${report.ok ? 'passed' : 'failed'}: ${report.totalFiles} file(s), ${report.errors.length} issue(s)`);
  for (const [filePath, issues] of Object.entries(report.byFile)) {
    lines.push(`  ${filePath}`);
    for (const issue of issues) {
      const location = issue.line ? `:${issue.line}` : '';
      lines.push(`    - [${issue.code}]${location} ${issue.message}`);
    }
  }
  return lines.join('\n');
}

export function assertNoValidationErrors(report) {
  if (!report.ok) {
    throw new ParseError(
      ValidationErrorCode.VALIDATION_FAILED,
      `Validation failed with ${report.errors.length} issue(s)`,
      { details: { counts: report.counts, byFile: report.byFile } },
    );
  }
  return report;
}

export { ParseError, ParseErrorCode, ValidationErrorCode, assertSafeRelativePath, toPosix };
