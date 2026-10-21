import { ParseError, ParseErrorCode } from './errors.mjs';

export const INDEX_SCHEMA_VERSION = 1;

/**
 * Validates and shapes a parsed Markdown document into an indexable record.
 * Throws ParseError when required invariants are violated.
 */
export function createDocument(input, filePath = input?.sourcePath ?? '') {
  if (!input || typeof input !== 'object') {
    throw new ParseError(ParseErrorCode.FILE_READ_ERROR, 'Document must be an object', { filePath });
  }
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length === 0) {
    throw new ParseError(ParseErrorCode.MISSING_TITLE, 'Document has no title', { filePath });
  }
  if (!Number.isInteger(input.bodyLength) || input.bodyLength < 0) {
    throw new ParseError(ParseErrorCode.EMPTY_BODY, 'Document body length must be a non-negative integer', { filePath });
  }
  if (input.bodyLength === 0) {
    throw new ParseError(ParseErrorCode.EMPTY_BODY, 'Document has no substantive body text', { filePath });
  }
  if (!Array.isArray(input.sections)) {
    throw new ParseError(ParseErrorCode.FILE_READ_ERROR, 'Document sections must be an array', { filePath });
  }
  const sections = input.sections.map((section, index) => {
    if (!section || typeof section !== 'object') {
      throw new ParseError(ParseErrorCode.FILE_READ_ERROR, `Invalid section at index ${index}`, { filePath });
    }
    const level = Number(section.level);
    if (!Number.isInteger(level) || level < 1 || level > 6) {
      throw new ParseError(ParseErrorCode.FILE_READ_ERROR, `Invalid heading level in section ${index}`, { filePath });
    }
    return {
      level,
      title: String(section.title ?? '').trim(),
      line: Number.isInteger(section.line) && section.line > 0 ? section.line : null,
      bodyLength: Number.isInteger(section.bodyLength) && section.bodyLength >= 0 ? section.bodyLength : 0,
    };
  });

  const uniqueStrings = (values) => [...new Set(
    (Array.isArray(values) ? values : [])
      .filter((value) => typeof value === 'string')
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
  )].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));

  return {
    sourcePath: String(input.sourcePath ?? filePath),
    filename: String(input.filename ?? ''),
    title,
    slug: String(input.slug ?? ''),
    encoding: String(input.encoding ?? 'UTF-8'),
    bom: input.bom ?? null,
    lineEndings: String(input.lineEndings ?? 'NONE'),
    byteSize: Number.isInteger(input.byteSize) ? input.byteSize : 0,
    bodyLength: input.bodyLength,
    sections,
    tags: uniqueStrings(input.tags),
    tagClues: uniqueStrings(input.tagClues),
    frontmatter: input.frontmatter && typeof input.frontmatter === 'object' ? input.frontmatter : null,
    sha256: String(input.sha256 ?? ''),
  };
}

export function createIndexPayload({ sourceDirectory, entries, errors, generatedAt = new Date().toISOString() }) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeErrors = Array.isArray(errors) ? errors : [];
  return {
    schemaVersion: INDEX_SCHEMA_VERSION,
    generatedAt,
    sourceDirectory,
    totalFiles: safeEntries.length + safeErrors.length,
    indexedCount: safeEntries.length,
    errorCount: safeErrors.length,
    entries: safeEntries,
    errors: safeErrors,
  };
}

export function validateIndexPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return ['Index payload must be an object'];
  }
  const errors = [];
  if (payload.schemaVersion !== INDEX_SCHEMA_VERSION) {
    errors.push(`Unsupported index schemaVersion: ${payload.schemaVersion}`);
  }
  if (!Array.isArray(payload.entries)) errors.push('Index entries must be an array');
  if (!Array.isArray(payload.errors)) errors.push('Index errors must be an array');
  if (typeof payload.sourceDirectory !== 'string' || payload.sourceDirectory.length === 0) {
    errors.push('Index sourceDirectory must be a non-empty string');
  }
  if (Array.isArray(payload.entries) && Array.isArray(payload.errors)) {
    if (payload.totalFiles !== payload.entries.length + payload.errors.length) {
      errors.push('totalFiles does not match entries + errors');
    }
    if (payload.indexedCount !== payload.entries.length) errors.push('indexedCount mismatch');
    if (payload.errorCount !== payload.errors.length) errors.push('errorCount mismatch');
    const seenSlugs = new Set();
    for (const entry of payload.entries) {
      if (!entry || typeof entry.slug !== 'string' || entry.slug.length === 0) {
        errors.push('Index entry is missing a slug');
      } else if (seenSlugs.has(entry.slug)) {
        errors.push(`Duplicate slug in index: ${entry.slug}`);
      } else {
        seenSlugs.add(entry.slug);
      }
    }
  }
  return errors;
}
