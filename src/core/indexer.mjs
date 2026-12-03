import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, readMigrationMap, writeJsonAtomic } from '../migration.mjs';
import { assertSafeRelativePath, projectRelative, toPosix } from '../paths.mjs';
import { ParseError, ParseErrorCode, normalizeParseError, ValidationErrorCode } from './errors/index.mjs';
import {
  ParseError,
  ParseErrorCode,
  ValidationErrorCode,
  allocateSlug,
  createDocument,
  createIndexPayload,
  normalizeParseError,
  validateIndexPayload,
} from './models/index.mjs';
import { safeParseMarkdownBuffer } from './parser/index.mjs';
import {
  detectDuplicates,
  loadValidationRules,
  validateFileIdentity,
  validateLinks,
  validateTitle,
  validateBody,
  validateSlugFormat,
} from './validation/index.mjs';

export const DEFAULT_INDEX_FILE = 'content/index.json';

/**
 * Resolves which directory holds the Markdown corpus. If a migration map
 * exists, articles live in `config.articlesDirectory`; otherwise the root
 * source directory is used so the indexer works before and after migration.
 */
export function resolveCorpusDirectory(root, config, map = readMigrationMap(root, config)) {
  const relativeDir = map ? config.articlesDirectory : config.sourceDirectory;
  return {
    relativeDirectory: toPosix(relativeDir).replace(/\/+$/, '') || '.',
    absoluteDirectory: assertSafeRelativePath(relativeDir, root, { allowRoot: true }),
    map,
  };
}

export function collectMarkdownPaths(root, config) {
  const corpus = resolveCorpusDirectory(root, config);
  const dir = corpus.absoluteDirectory;
  if (!fs.existsSync(dir)) return { ...corpus, files: [] };
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(config.extension))
    .map((entry) => ({
      filename: entry.name,
      absolutePath: path.join(dir, entry.name),
      relativePath: projectRelative(root, path.join(dir, entry.name)),
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'en'));
  return { ...corpus, files };
}

/**
 * Builds `content/index.json` from all Markdown files in the corpus.
 *
 * Validation is fail-closed: path safety, filename limits, illegal characters,
 * duplicate slugs/titles, empty bodies and relative links are reported per file
 * in `validationReport`. When `strictValidation` is enabled (the default) or
 * `write !== false`, any validation failure prevents any file from being
 * written — including source Markdown files and the index itself.
 */
export function buildContentIndex(root = process.cwd(), options = {}) {
  const config = options.config || loadConfig(root);
  const indexPath = assertSafeRelativePath(options.indexFile || DEFAULT_INDEX_FILE, root);
  const rules = loadValidationRules(root, options);
  const corpus = collectMarkdownPaths(root, config);
  const entries = [];
  const errors = [];
  const usedSlugs = new Set();
  const candidates = [];
  const validationIssues = [];
  const byFile = new Map();

  const addValidationIssues = (filePath, issues) => {
    if (!issues.length) return;
    const key = filePath || '(unknown)';
    if (!byFile.has(key)) byFile.set(key, []);
    byFile.get(key).push(...issues);
    validationIssues.push(...issues);
  };

  for (const file of corpus.files) {
    addValidationIssues(file.relativePath, validateFileIdentity(file, root, rules));

    let buffer;
    try {
      buffer = fs.readFileSync(file.absolutePath);
    } catch (error) {
      errors.push(normalizeParseError(error, file.relativePath));
      continue;
    }

    const result = safeParseMarkdownBuffer(buffer, {
      sourcePath: file.relativePath,
      filename: file.filename,
    });
    if (!result.ok) {
      errors.push({
        ...result.error,
        filePath: file.relativePath,
        details: { ...result.error.details, filename: file.filename },
      });
      continue;
    }

    try {
      const document = createDocument(result.document, file.relativePath);
      document.slug = allocateSlug(result.document.slug || file.filename, usedSlugs, file.relativePath);
      addValidationIssues(file.relativePath, [
        ...validateTitle(document.title, file.relativePath, rules),
        ...validateBody(document.bodyLength, file.relativePath, rules),
        ...validateSlugFormat(document.slug, file.relativePath, rules),
        ...validateLinks(
          buffer.toString('utf8').replace(/^\uFEFF/, ''),
          file.relativePath,
          rules,
          { baseLine: result.document.frontmatter ? 1 : 1 },
        ),
      ]);
      entries.push(document);
      candidates.push(document);
    } catch (error) {
      errors.push(normalizeParseError(error, file.relativePath));
    }
  }

  const duplicates = detectDuplicates(candidates);
  for (const [filePath, issues] of duplicates.perFile) addValidationIssues(filePath, issues);

  const counts = {};
  for (const issue of validationIssues) {
    counts[issue.code] = (counts[issue.code] || 0) + 1;
  }
  const validationReport = {
    ok: validationIssues.length === 0,
    rules,
    errors: validationIssues,
    byFile: Object.fromEntries([...byFile.entries()].sort((a, b) => a[0].localeCompare(b[0], 'en'))),
    counts,
    totalFiles: corpus.files.length,
  };

  const payload = createIndexPayload({
    sourceDirectory: corpus.relativeDirectory,
    entries,
    errors,
    generatedAt: options.generatedAt,
  });
  payload.validation = {
    ok: validationReport.ok,
    errorCount: validationIssues.length,
    counts,
    byFile: validationReport.byFile,
  };

  const strict = options.strictValidation !== false;
  if (!validationReport.ok && (strict || options.write !== false)) {
    throw new ParseError(
      ValidationErrorCode.VALIDATION_FAILED,
      `Validation failed with ${validationIssues.length} issue(s) across ${Object.keys(validationReport.byFile).length} file(s); no files were written`,
      { details: { counts, byFile: validationReport.byFile } },
    );
  }

  const validationErrors = validateIndexPayload(payload);
  if (validationErrors.length > 0) {
    throw new ParseError(
      ParseErrorCode.INDEX_WRITE_ERROR,
      `Generated index failed validation: ${validationErrors.join('; ')}`,
      { filePath: DEFAULT_INDEX_FILE, details: { validationErrors } },
    );
  }

  if (options.write !== false) {
    try {
      writeJsonAtomic(indexPath, payload);
    } catch (error) {
      throw new ParseError(
        ParseErrorCode.INDEX_WRITE_ERROR,
        `Failed to write index: ${error.message}`,
        { filePath: DEFAULT_INDEX_FILE },
      );
    }
  }

  return payload;
}

export function readContentIndex(root = process.cwd(), options = {}) {
  const indexPath = assertSafeRelativePath(options.indexFile || DEFAULT_INDEX_FILE, root);
  if (!fs.existsSync(indexPath)) return null;
  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } catch (error) {
    throw new ParseError(
      ParseErrorCode.INDEX_WRITE_ERROR,
      `Invalid index JSON: ${error.message}`,
      { filePath: DEFAULT_INDEX_FILE },
    );
  }
  const errors = validateIndexPayload(payload);
  if (errors.length > 0) {
    throw new ParseError(
      ParseErrorCode.INDEX_WRITE_ERROR,
      `Invalid index schema: ${errors.join('; ')}`,
      { filePath: DEFAULT_INDEX_FILE, details: { validationErrors: errors } },
    );
  }
  return payload;
}
