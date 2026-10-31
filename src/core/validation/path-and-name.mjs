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

/**
 * Validates filename length (characters and UTF-8 bytes), illegal characters,
 * trailing dots/spaces and Windows reserved device names.
 */
export function validateFilename(filename, relativePath = filename, rules = DEFAULT_VALIDATION_RULES) {
  const name = String(filename ?? '');
  const errors = [];
  const charLength = [...name].length;
  const byteLength = Buffer.byteLength(name, 'utf8');

  if (charLength > rules.maxFilenameLength || byteLength > rules.maxFilenameBytes) {
    errors.push(issue(
      ValidationErrorCode.FILENAME_TOO_LONG,
      `Filename is too long (${charLength} characters, ${byteLength} bytes; limits ${rules.maxFilenameLength}/${rules.maxFilenameBytes})`,
      relativePath,
      { charLength, byteLength, maxFilenameLength: rules.maxFilenameLength, maxFilenameBytes: rules.maxFilenameBytes },
    ));
  }

  const illegalPattern = new RegExp(rules.forbiddenFilenamePattern, 'u');
  const illegalMatches = [...new Set([...name].filter((char) => illegalPattern.test(char)))];
  if (illegalMatches.length > 0 || name.startsWith('.') || /[. ]$/.test(name)) {
    const reasons = [];
    if (illegalMatches.length > 0) reasons.push(`illegal characters: ${illegalMatches.map((c) => JSON.stringify(c)).join(', ')}`);
    if (name.startsWith('.')) reasons.push('leading dot');
    if (/[. ]$/.test(name)) reasons.push('trailing dot or space');
    errors.push(issue(
      ValidationErrorCode.ILLEGAL_CHARACTER,
      `Filename contains ${reasons.join('; ')}`,
      relativePath,
      { characters: illegalMatches, reasons },
    ));
  }

  const stem = path.posix.basename(name, path.posix.extname(name));
  const reservedBase = stem.split('.')[0].toUpperCase();
  if (rules.reservedFilenames.includes(reservedBase)) {
    errors.push(issue(
      ValidationErrorCode.RESERVED_FILENAME,
      `Filename uses reserved device name: ${reservedBase}`,
      relativePath,
      { reservedName: reservedBase },
    ));
  }
  return errors;
}

export function validateFileIdentity(file, root, rules = DEFAULT_VALIDATION_RULES) {
  const relativePath = file?.relativePath ?? file?.sourcePath ?? '';
  const filename = file?.filename ?? path.posix.basename(toPosix(relativePath));
  return [
    ...validatePathSafety(relativePath, root, rules),
    ...validateFilename(filename, relativePath, rules),
  ];
}
