import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { writeJsonAtomic } from '../../migration.mjs';
import { assertFileChecksum, PipelineError, ROLLBACK_SCHEMA_VERSION } from './types.mjs';
import { DEFAULT_ROLLBACK_DIRECTORY, DEFAULT_ROLLBACK_MANIFEST } from './apply.mjs';

export function readRollbackManifest(root, options = {}) {
  const stage = 'rollback';
  const manifestRelative = toPosix(
    options.rollbackManifest || options.config?.rollbackManifest || DEFAULT_ROLLBACK_MANIFEST,
  );
  let manifestPath;
  try {
    manifestPath = assertSafeRelativePath(manifestRelative, root);
  } catch (error) {
    throw new PipelineError(MigrationErrorCode.MANIFEST_INVALID, error.message, { stage });
  }
  if (!fs.existsSync(manifestPath)) return null;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new PipelineError(
      MigrationErrorCode.MANIFEST_INVALID,
      `Invalid rollback manifest JSON: ${error.message}`,
      { stage, filePath: manifestRelative },
    );
  }
  if (!parsed || parsed.schemaVersion !== ROLLBACK_SCHEMA_VERSION || !Array.isArray(parsed.entries)) {
    throw new PipelineError(
      MigrationErrorCode.MANIFEST_INVALID,
      'Rollback manifest has an unsupported schema',
      { stage, filePath: manifestRelative },
    );
  }
  return { manifest: parsed, manifestPath, manifestRelative };
}

/**
 * Stage 4: verify and reverse an applied migration using the rollback manifest.
 *
 * Fails closed unless every target file matches its recorded SHA-256 and no
 * unexpected Markdown file remains in the articles directory. Restores each
 * source, checks its digest, then removes target files and the migration map.
 */
export function executeRollback(root, options = {}) {
  const stage = 'rollback';
  const config = options.config || {};
  const found = readRollbackManifest(root, { rollbackManifest: options.rollbackManifest, config });
  if (!found) {
    throw new PipelineError(
      MigrationErrorCode.MANIFEST_INVALID,
      'Rollback manifest not found; nothing to roll back',
      { stage },
    );
  }
  const { manifest, manifestPath, manifestRelative } = found;
  const articlesDirectory = toPosix(config.articlesDirectory || 'content/articles').replace(/\/+$/, '');
  const mapFile = toPosix(config.mapFile || 'content/migration-map.json');
  const seenTargets = new Set();
  const failures = [];
  const verified = [];

  for (const entry of manifest.entries) {
    const sourceAbsolute = assertSafeRelativePath(entry.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(entry.targetPath, root);
    if (seenTargets.has(entry.targetPath)) {
      failures.push(`Duplicate targetPath in manifest: ${entry.targetPath}`);
      continue;
    }
    seenTargets.add(entry.targetPath);
    if (fs.existsSync(sourceAbsolute)) {
      failures.push(`Source already exists, refusing to overwrite: ${entry.sourcePath}`);
    }
    try {
      const buffer = assertFileChecksum(targetAbsolute, entry.sha256, { stage, fsModule: options.fsModule });
      verified.push({ entry, sourceAbsolute, targetAbsolute, buffer });
    } catch (error) {
      failures.push(error.message);
    }
  }

  const articlesDir = assertSafeRelativePath(articlesDirectory, root);
  if (fs.existsSync(articlesDir)) {
    const actual = fs.readdirSync(articlesDir, { withFileTypes: true })
      .filter((item) => item.isFile() && item.name.toLowerCase().endsWith('.md'))
      .map((item) => `${articlesDirectory}/${item.name}`);
    for (const file of actual) {
      if (!seenTargets.has(file)) failures.push(`Unexpected file in articles directory: ${file}`);
    }
  }

  if (failures.length > 0) {
    throw new PipelineError(
      MigrationErrorCode.ROLLBACK_UNSAFE,
      `Cannot roll back: ${failures.join('; ')}`,
      { stage, details: { failures } },
    );
  }

  const restored = [];
  for (const { entry, sourceAbsolute, buffer } of verified) {
    fs.writeFileSync(sourceAbsolute, buffer);
    if (sha256Hex(fs.readFileSync(sourceAbsolute)) !== entry.sha256) {
      fs.unlinkSync(sourceAbsolute);
      throw new PipelineError(
        MigrationErrorCode.CHECKSUM_MISMATCH,
        `Rollback verification failed: ${entry.sourcePath}`,
        { stage, filePath: entry.sourcePath },
      );
    }
    restored.push(entry);
  }

  for (const { targetAbsolute } of verified) {
    fs.unlinkSync(targetAbsolute);
  }
  if (fs.existsSync(articlesDir) && fs.readdirSync(articlesDir).length === 0) {
    fs.rmdirSync(articlesDir);
  }
  const mapPath = assertSafeRelativePath(mapFile, root);
  if (fs.existsSync(mapPath)) fs.unlinkSync(mapPath);

  const finalManifest = {
    ...manifest,
    entries: manifest.entries.map((entry) => ({ ...entry, status: 'rolled-back' })),
  };
  writeJsonAtomic(manifestPath, finalManifest);

  return {
    status: 'rolled-back',
    restoredCount: restored.length,
    totalFiles: manifest.totalFiles,
    manifestRelative,
  };
}
