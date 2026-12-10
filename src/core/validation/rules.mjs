import fs from 'node:fs';
import path from 'node:path';
import { ParseError, ValidationErrorCode } from '../errors/index.mjs';
import { assertSafeRelativePath } from '../../paths.mjs';
import { assertConfigVersion, readVersionedConfig } from '../config/index.mjs';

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

export function normalizeValidationRules(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw rulesError('Validation rules must be a JSON object');
  }
  if (input.version !== 1) {
    throw rulesError(`Unsupported validation rules version: ${input.version}`);
  }
  const rules = { ...DEFAULT_VALIDATION_RULES, ...input };

  const positiveIntFields = ['maxFilenameLength', 'maxFilenameBytes', 'maxPathDepth', 'maxSlugLength', 'maxTitleLength', 'minBodyLength'];
  for (const field of positiveIntFields) {
    if (!Number.isInteger(rules[field]) || rules[field] < 1) {
      throw rulesError(`${field} must be a positive integer`);
    }
  }
  if (typeof rules.forbiddenFilenamePattern !== 'string') {
    throw rulesError('forbiddenFilenamePattern must be a string');
  }
  try {
    new RegExp(rules.forbiddenFilenamePattern, 'u');
  } catch (error) {
    throw rulesError(`Invalid forbiddenFilenamePattern: ${error.message}`);
  }
  for (const field of ['forbiddenPathSegments', 'reservedFilenames', 'allowedLinkProtocols']) {
    if (!Array.isArray(rules[field]) || rules[field].some((item) => typeof item !== 'string')) {
      throw rulesError(`${field} must be an array of strings`);
    }
  }
  if (typeof rules.allowRelativeLinks !== 'boolean') {
    throw rulesError('allowRelativeLinks must be a boolean');
  }
  if (typeof rules.ignoreCodeBlocksForLinks !== 'boolean') {
    throw rulesError('ignoreCodeBlocksForLinks must be a boolean');
  }
  return rules;
}

export function loadValidationRules(root = process.cwd(), options = {}) {
  if (options.rules) return normalizeValidationRules(options.rules);
  const relativePath = options.rulesPath || DEFAULT_VALIDATION_RULES_PATH;
  const absolutePath = assertSafeRelativePath(
    relativePath,
    root,
    { allowRoot: false },
  );
  if (!fs.existsSync(absolutePath)) {
    if (options.optional === true) return normalizeValidationRules(DEFAULT_VALIDATION_RULES);
    throw rulesError(`Validation rules file not found: ${relativePath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    throw rulesError(`Invalid validation rules JSON: ${error.message}`);
  }
  return normalizeValidationRules(parsed);
}
