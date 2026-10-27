/**
 * Unified CLI exit codes:
 *   0 - success, no validation errors
 *   1 - execution or validation failure (per-file issue list printed)
 *   2 - usage error, unknown command/option or invalid configuration/rules
 */
export const EXIT_CODES = Object.freeze({
  SUCCESS: 0,
  FAILURE: 1,
  USAGE: 2,
});

export const USAGE_ERROR_CODES = Object.freeze([
  'USAGE_ERROR',
  'UNKNOWN_COMMAND',
  'INVALID_OPTION',
  'CONFIG_MISSING',
  'CONFIG_INVALID',
  'VALIDATION_RULES_INVALID',
  'MAP_INVALID',
]);

export function exitCodeForError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  return USAGE_ERROR_CODES.includes(code) ? EXIT_CODES.USAGE : EXIT_CODES.FAILURE;
}
