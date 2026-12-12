import fs from 'node:fs';
import path from 'node:path';
import { inspectBytes } from './encoding.mjs';
import { sha256Hex, verifyChecksum } from './checksum.mjs';
import { assertSafeRelativePath, projectRelative, rootLevelMarkdownFiles, toPosix } from './paths.mjs';
import { assertConfigVersion, readVersionedConfig } from './core/config/index.mjs';
import { compareCodePoints } from './core/sorting/index.mjs';

export const MIGRATION_SCHEMA_VERSION = 1;

export class MigrationError extends Error {
  constructor(message, code = 'MIGRATION_ERROR') {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
  }
}

export function loadConfig(root, configRelativePath = 'config/migration.config.json') {
  const { config: parsed } = readVersionedConfig(root, configRelativePath, { kind: 'migration' });
  const config = {
    version: 1,
    sourceDirectory: '.',
    articlesDirectory: 'content/articles',
    mapFile: 'content/migration-map.json',
    rollbackDirectory: 'content/rollback',
    rollbackManifest: 'content/rollback/manifest.json',
    extension: '.md',
    hashAlgorithm: 'sha256',
    conflictPolicy: 'error',
    strictValidation: true,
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
  for (const pathField of ['articlesDirectory', 'mapFile', 'rollbackDirectory', 'rollbackManifest']) {
    assertSafeRelativePath(config[pathField], root);
  }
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
  const sourceDir = assertSafeRelativePath(config.sourceDirectory, root, { allowRoot: true });
  const articlesDir = toPosix(config.articlesDirectory).replace(/\/+$/, '');
  const names = rootLevelMarkdownFiles(sourceDir, config.extension, { comparator: compareCodePoints });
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

export function migrate(root = process.cwd(), options = {}) {
  const config = options.config || loadConfig(root);
  const existingMap = readMigrationMap(root, config);
  const sourceDir = assertSafeRelativePath(config.sourceDirectory, root, { allowRoot: true });
  const remaining = rootLevelMarkdownFiles(sourceDir, config.extension);

  if (remaining.length === 0) {
    if (!existingMap) {
      throw new MigrationError('No root Markdown files to migrate and no migration map exists', 'NOTHING_TO_MIGRATE');
    }
    return { status: 'already-migrated', migratedCount: 0, totalFiles: existingMap.totalFiles };
  }

  if (existingMap) {
    throw new MigrationError(
      'Root Markdown files coexist with an existing migration map; verify or roll back first',
      'PARTIAL_MIGRATION',
    );
  }

  const map = buildMigrationMap(root, config);
  const targetDir = assertSafeRelativePath(config.articlesDirectory, root);
  fs.mkdirSync(targetDir, { recursive: true });

  const migrated = [];
  for (const entry of map.entries) {
    const sourceAbsolute = assertSafeRelativePath(entry.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(entry.targetPath, root);
    const buffer = fs.readFileSync(sourceAbsolute);
    if (!verifyChecksum(buffer, entry.sha256)) {
      throw new MigrationError(`Source changed during migration: ${entry.sourcePath}`, 'CHECKSUM_MISMATCH');
    }
    if (fs.existsSync(targetAbsolute)) {
      const existing = fs.readFileSync(targetAbsolute);
      if (config.conflictPolicy === 'error' && sha256Hex(existing) !== entry.sha256) {
        throw new MigrationError(`Target already exists with different content: ${entry.targetPath}`, 'TARGET_CONFLICT');
      }
    }
    fs.writeFileSync(targetAbsolute, buffer);
    if (sha256Hex(fs.readFileSync(targetAbsolute)) !== entry.sha256) {
      throw new MigrationError(`Target verification failed: ${entry.targetPath}`, 'CHECKSUM_MISMATCH');
    }
    migrated.push(entry);
  }

  // Delete originals only after every copy has been byte-verified.
  for (const entry of migrated) {
    fs.unlinkSync(assertSafeRelativePath(entry.sourcePath, root));
  }
  writeJsonAtomic(assertSafeRelativePath(config.mapFile, root), map);
  return { status: 'migrated', migratedCount: migrated.length, totalFiles: map.totalFiles };
}

export function verifyMigration(root = process.cwd(), options = {}) {
  const config = options.config || loadConfig(root);
  const map = readMigrationMap(root, config);
  if (!map) {
    throw new MigrationError('Migration map not found; run migrate first', 'MAP_MISSING');
  }
  const errors = [];
  if (map.totalFiles !== map.entries.length) {
    errors.push(`totalFiles (${map.totalFiles}) does not match entries length (${map.entries.length})`);
  }
  const seenSources = new Set();
  const seenTargets = new Set();

  for (const entry of map.entries) {
    try {
      const sourceAbs = assertSafeRelativePath(entry.sourcePath, root);
      const targetAbs = assertSafeRelativePath(entry.targetPath, root);
      if (seenSources.has(entry.sourcePath)) errors.push(`Duplicate sourcePath: ${entry.sourcePath}`);
      if (seenTargets.has(entry.targetPath)) errors.push(`Duplicate targetPath: ${entry.targetPath}`);
      seenSources.add(entry.sourcePath);
      seenTargets.add(entry.targetPath);
      if (fs.existsSync(sourceAbs)) errors.push(`Root original still present: ${entry.sourcePath}`);
      if (!fs.existsSync(targetAbs)) {
        errors.push(`Missing migrated file: ${entry.targetPath}`);
        continue;
      }
      const buffer = fs.readFileSync(targetAbs);
      if (!verifyChecksum(buffer, entry.sha256, map.hashAlgorithm)) {
        errors.push(`Checksum mismatch: ${entry.targetPath}`);
      }
      const info = inspectBytes(buffer, config.encodingCandidates);
      if (info.encoding !== entry.encoding) errors.push(`Encoding mismatch: ${entry.targetPath}`);
      if (info.lineEndings !== entry.lineEndings) errors.push(`Line ending mismatch: ${entry.targetPath}`);
      if (buffer.length !== entry.byteSize) errors.push(`Size mismatch: ${entry.targetPath}`);
    } catch (error) {
      errors.push(error.message);
    }
  }

  const sourceDir = assertSafeRelativePath(config.sourceDirectory, root, { allowRoot: true });
  const leftoverRoot = rootLevelMarkdownFiles(sourceDir, config.extension, { comparator: compareCodePoints });
  if (leftoverRoot.length > 0) errors.push(`Unmigrated root Markdown files: ${leftoverRoot.join(', ')}`);

  const targetDir = assertSafeRelativePath(config.articlesDirectory, root);
  const actualTargets = fs.existsSync(targetDir)
    ? fs.readdirSync(targetDir, { withFileTypes: true })
      .filter((item) => item.isFile() && item.name.toLowerCase().endsWith(config.extension))
      .map((item) => `${toPosix(config.articlesDirectory).replace(/\/+$/, '')}/${item.name}`)
      .sort(compareCodePoints)
    : [];
  for (const file of actualTargets) {
    if (!seenTargets.has(file)) errors.push(`Unexpected file in articles directory: ${file}`);
  }

  return { ok: errors.length === 0, totalFiles: map.entries.length, errors: [...new Set(errors)].sort(compareCodePoints) };
}

export function rollbackMigration(root = process.cwd(), options = {}) {
  const config = options.config || loadConfig(root);
  const map = readMigrationMap(root, config);
  if (!map) {
    throw new MigrationError('Migration map not found; nothing to roll back', 'MAP_MISSING');
  }
  const verification = verifyMigration(root, { config });
  if (!verification.ok) {
    throw new MigrationError(
      `Cannot roll back: migrated files are not intact (${verification.errors.join('; ')})`,
      'ROLLBACK_UNSAFE',
    );
  }
  const restored = [];
  for (const entry of map.entries) {
    const sourceAbs = assertSafeRelativePath(entry.sourcePath, root);
    const targetAbs = assertSafeRelativePath(entry.targetPath, root);
    const buffer = fs.readFileSync(targetAbs);
    fs.writeFileSync(sourceAbs, buffer);
    if (!verifyChecksum(fs.readFileSync(sourceAbs), entry.sha256)) {
      fs.unlinkSync(sourceAbs);
      throw new MigrationError(`Rollback verification failed: ${entry.sourcePath}`, 'CHECKSUM_MISMATCH');
    }
    restored.push(entry);
  }
  for (const entry of restored) {
    fs.unlinkSync(assertSafeRelativePath(entry.targetPath, root));
  }
  const articlesDir = assertSafeRelativePath(config.articlesDirectory, root);
  if (fs.existsSync(articlesDir) && fs.readdirSync(articlesDir).length === 0) {
    fs.rmdirSync(articlesDir);
  }
  fs.unlinkSync(assertSafeRelativePath(config.mapFile, root));
  return { status: 'rolled-back', restoredCount: restored.length };
}

export function migrationStatus(root = process.cwd(), options = {}) {
  const config = options.config || loadConfig(root);
  const map = readMigrationMap(root, config);
  const rootFiles = rootLevelMarkdownFiles(assertSafeRelativePath(config.sourceDirectory, root, { allowRoot: true }), config.extension);
  const articlesDir = assertSafeRelativePath(config.articlesDirectory, root);
  const articleFiles = fs.existsSync(articlesDir)
    ? fs.readdirSync(articlesDir).filter((name) => name.toLowerCase().endsWith(config.extension))
    : [];
  return {
    mapExists: Boolean(map),
    mappedCount: map ? map.entries.length : 0,
    rootMarkdownCount: rootFiles.length,
    articleMarkdownCount: articleFiles.length,
    verified: map ? verifyMigration(root, { config }) : null,
  };
}
