import fs from 'node:fs';
import path from 'node:path';
import { ParseError, ValidationErrorCode } from '../errors/index.mjs';
import { assertSafeRelativePath } from '../../paths.mjs';

export const DEFAULT_VALIDATION_RULES_PATH = 'config/validation-rules.json';

export const DEFAULT_VALIDATION_RULES = Object.freeze({
  version: 1,
  maxFilenameLength: 200,
  maxFilenameBytes: 600,
  maxPathDepth: 8,
  forbiddenFilenamePattern: '[<>:"\\/\\\\|?*\\x00-\\x1f]',
  forbiddenPathSegments: ['.git', 'node_modules', '__MACOSX'],
  reservedFilenames: [
    'CON', 'PRN', 'AUX', 'NUL',
    'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
    'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
  ],
  maxSlugLength: 120,
  maxTitleLength: 200,
  minBodyLength: 1,
  allowRelativeLinks: false,
  allowedLinkProtocols: ['http', 'https', 'mailto', 'data'],
  ignoreCodeBlocksForLinks: true,
});

function rulesError(message, details = {}) {
  return new ParseError(ValidationErrorCode.VALIDATION_RULES_INVALID, message, {
    filePath: DEFAULT_VALIDATION_RULES_PATH,
    details,
  });
}

