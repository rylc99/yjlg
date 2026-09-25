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

export function readMigrationMap(root, config) {
  const mapPath = assertSafeRelativePath(config.mapFile, root);
  if (!fs.existsSync(mapPath)) return null;
  let map;
  try {
    map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  } catch (error) {
    throw new MigrationError(`Invalid migration map JSON: ${error.message}`, 'MAP_INVALID');
  }
  if (!map || map.schemaVersion !== MIGRATION_SCHEMA_VERSION || !Array.isArray(map.entries)) {
    throw new MigrationError('Migration map has an unsupported schema', 'MAP_INVALID');
  }
  return map;
}

export function buildMigrationMap(root, config) {
  const sourceDir = assertSafeRelativePath(config.sourceDirectory, root);
  const articlesDir = toPosix(config.articlesDirectory).replace(/\/+$/, '');
  const names = rootLevelMarkdownFiles(sourceDir, config.extension);
  const seenTargets = new Set();
  const entries = names.map((name) => {
    const sourceAbsolute = path.join(sourceDir, name);
    const buffer = fs.readFileSync(sourceAbsolute);
    const targetRelative = `${articlesDir}/${name}`;
    const targetAbsolute = assertSafeRelativePath(targetRelative, root);
    if (seenTargets.has(targetRelative)) {
      throw new MigrationError(`Duplicate target path: ${targetRelative}`, 'TARGET_COLLISION');
    }
    seenTargets.add(targetRelative);
    const info = inspectBytes(buffer, config.encodingCandidates);
    return {
      sourcePath: projectRelative(root, sourceAbsolute),
      targetPath: targetRelative,
      originalFilename: name,
      encoding: info.encoding,
      bom: info.bom,
      lineEndings: info.lineEndings,
      byteSize: buffer.length,
      sha256: sha256Hex(buffer),
    };
  });
  return {
    schemaVersion: MIGRATION_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    hashAlgorithm: config.hashAlgorithm,
    totalFiles: entries.length,
    entries,
  };
}

export function writeJsonAtomic(filePath, value) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempFile = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tempFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    fs.renameSync(tempFile, filePath);
  } finally {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  }
}
