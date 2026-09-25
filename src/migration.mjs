import fs from 'node:fs';
import path from 'node:path';
import { inspectBytes } from './encoding.mjs';
import { sha256Hex, verifyChecksum } from './checksum.mjs';
import { assertSafeRelativePath, projectRelative, rootLevelMarkdownFiles, toPosix } from './paths.mjs';

export const MIGRATION_SCHEMA_VERSION = 1;

export class MigrationError extends Error {
  constructor(message, code = 'MIGRATION_ERROR') {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
  }
}

export function loadConfig(root, configRelativePath = 'config/migration.config.json') {
  const configPath = assertSafeRelativePath(configRelativePath, root);
  if (!fs.existsSync(configPath)) {
    throw new MigrationError(`Config file not found: ${configRelativePath}`, 'CONFIG_MISSING');
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (error) {
    throw new MigrationError(`Invalid config JSON: ${error.message}`, 'CONFIG_INVALID');
  }
  const config = {
    version: 1,
    sourceDirectory: '.',
    articlesDirectory: 'content/articles',
    mapFile: 'content/migration-map.json',
    extension: '.md',
    hashAlgorithm: 'sha256',
    conflictPolicy: 'error',
    encodingCandidates: ['utf-8', 'gb18030', 'utf-16le', 'utf-16be'],
    ...parsed,
  };
  if (config.hashAlgorithm !== 'sha256') {
    throw new MigrationError(`Unsupported hash algorithm: ${config.hashAlgorithm}`, 'CONFIG_INVALID');
  }
  if (typeof config.extension !== 'string' || !config.extension.startsWith('.')) {
    throw new MigrationError('Config extension must start with a dot', 'CONFIG_INVALID');
  }
  if (!Array.isArray(config.encodingCandidates) || config.encodingCandidates.length === 0) {
    throw new MigrationError('Config encodingCandidates must be a non-empty array', 'CONFIG_INVALID');
  }
  assertSafeRelativePath(config.articlesDirectory, root);
  assertSafeRelativePath(config.mapFile, root);
  assertSafeRelativePath(config.sourceDirectory, root, { allowRoot: true });
  return config;
}

