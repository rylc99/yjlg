import fs from 'node:fs';
import { ParseError } from '../errors/index.mjs';
import { assertSafeRelativePath } from '../../paths.mjs';

export const SUPPORTED_CONFIG_VERSION = 1;

export const CONFIG_KINDS = Object.freeze({
  migration: Object.freeze({
    code: 'CONFIG_INVALID',
    path: 'config/migration.config.json',
  }),
  taxonomy: Object.freeze({
    code: 'TAXONOMY_INVALID',
    path: 'config/taxonomy.json',
  }),
  validation: Object.freeze({
    code: 'VALIDATION_RULES_INVALID',
    path: 'config/validation-rules.json',
  }),
});
