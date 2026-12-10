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

function configError(code, message, filePath, details = {}) {
  return new ParseError(code, message, { filePath, details });
}

/**
 * Fails closed when a config version is missing, non-integral or unsupported.
 * String values such as "1" are rejected so accidental stringified versions
 * cannot silently pass loose equality checks.
 */
export function assertConfigVersion(version, kind = 'migration', options = {}) {
  const spec = CONFIG_KINDS[kind];
  if (!spec) throw new TypeError(`Unknown config kind: ${kind}`);
  const supported = options.supportedVersion ?? SUPPORTED_CONFIG_VERSION;
  const code = options.code ?? spec.code;
  const filePath = options.filePath ?? spec.path;

  if (!Number.isInteger(version) || version < 1) {
    throw configError(
      code,
      `Invalid ${kind} config version: ${JSON.stringify(version)}; expected a positive integer`,
      filePath,
      { version, supportedVersion: supported },
    );
  }
  if (version !== supported) {
    throw configError(
      code,
      `Unsupported ${kind} config version: ${version}; supported version is ${supported}`,
      filePath,
      { version, supportedVersion: supported },
    );
  }
  return version;
}

/**
 * Reads a versioned JSON config from a safe project-relative path and checks
 * its `version` field before returning the parsed object.
 */
export function readVersionedConfig(root, relativePath, options = {}) {
  const kind = options.kind ?? 'migration';
  const spec = CONFIG_KINDS[kind];
  if (!spec) throw new TypeError(`Unknown config kind: ${kind}`);
  const code = options.code ?? spec.code;
  let absolutePath;
  try {
    absolutePath = assertSafeRelativePath(relativePath, root);
  } catch (error) {
    throw configError(code, error.message, relativePath);
  }
  if (!fs.existsSync(absolutePath)) {
    throw configError(code, `Config file not found: ${relativePath}`, relativePath, { reason: 'missing' });
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    throw configError(code, `Invalid config JSON: ${error.message}`, relativePath, { reason: 'invalid-json' });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw configError(code, 'Config must be a JSON object', relativePath, { reason: 'invalid-shape' });
  }
  assertConfigVersion(parsed.version, kind, {
    supportedVersion: options.supportedVersion,
    code,
    filePath: relativePath,
  });
  return { config: parsed, filePath: relativePath, version: parsed.version };
}
