import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { writeJsonAtomic } from '../../migration.mjs';
import { assertFileChecksum, PipelineError, ROLLBACK_SCHEMA_VERSION } from './types.mjs';

export const DEFAULT_ROLLBACK_DIRECTORY = 'content/rollback';
export const DEFAULT_ROLLBACK_MANIFEST = 'content/rollback/manifest.json';

/**
 * Builds the rollback manifest describing exactly how to reverse an apply.
 * Includes SHA-256 digests for both source and target sides so rollback can
 * verify integrity before touching any file.
 */
export function buildRollbackManifest(root, plan, options = {}) {
  const stage = 'apply';
  const rollbackDirectory = toPosix(options.rollbackDirectory || DEFAULT_ROLLBACK_DIRECTORY).replace(/\/+$/, '');
  const manifestRelative = toPosix(options.rollbackManifest || `${rollbackDirectory}/manifest.json`);
  assertSafeRelativePath(rollbackDirectory, root);
  assertSafeRelativePath(manifestRelative, root);

  const entries = plan.operations.map((op) => {
    const sourceAbsolute = assertSafeRelativePath(op.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(op.targetPath, root);
    const sourceBuffer = assertFileChecksum(sourceAbsolute, op.sha256, { stage });
    let targetSha256 = null;
    if (fs.existsSync(targetAbsolute)) {
      targetSha256 = sha256Hex(fs.readFileSync(targetAbsolute));
    }
    return {
      sourcePath: op.sourcePath,
      targetPath: op.targetPath,
      originalFilename: path.basename(op.sourcePath),
      sha256: sha256Hex(sourceBuffer),
      byteSize: sourceBuffer.length,
      sourceExisted: true,
      targetExistedBefore: op.targetExists,
      targetSha256Before: targetSha256,
      status: 'pending',
    };
  });

  return {
    schemaVersion: ROLLBACK_SCHEMA_VERSION,
    generatedAt: plan.generatedAt || new Date().toISOString(),
    hashAlgorithm: 'sha256',
    planMode: plan.mode,
    rollbackDirectory,
    totalFiles: entries.length,
    entries,
  };
}

/**
 * Stage 3: execute a verified change plan.
 *
 * Every source is checked against its SHA-256 before any write; the rollback
 * manifest is written to `content/rollback/` before any mutation, so an
 * interrupted apply can still be reversed. The migration map is written last.
 */
export function applyPlan(root, options = {}) {
  const stage = 'apply';
  const config = options.config || {};
  const plan = options.plan;
  if (!plan || !Array.isArray(plan.operations)) {
    throw new PipelineError(MigrationErrorCode.MIGRATION_ERROR, 'Apply requires a change plan', { stage });
  }
  const rollbackDirectory = toPosix(
    config.rollbackDirectory || options.rollbackDirectory || DEFAULT_ROLLBACK_DIRECTORY,
  ).replace(/\/+$/, '');
  const rollbackManifest = toPosix(
    config.rollbackManifest || options.rollbackManifest || `${rollbackDirectory}/manifest.json`,
  );
  const mapFile = toPosix(config.mapFile || 'content/migration-map.json');
  const articlesDirectory = toPosix(config.articlesDirectory || 'content/articles').replace(/\/+$/, '');

  // Pre-flight SHA-256 validation for every source before any write occurs.
  const verified = [];
  for (const op of plan.operations) {
    const sourceAbsolute = assertSafeRelativePath(op.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(op.targetPath, root);
    const buffer = assertFileChecksum(sourceAbsolute, op.sha256, { stage });
    if (fs.existsSync(targetAbsolute) && !op.targetIdentical && config.conflictPolicy !== 'error') {
      const existing = fs.readFileSync(targetAbsolute);
      if (sha256Hex(existing) !== op.sha256) {
        throw new PipelineError(
          MigrationErrorCode.TARGET_CONFLICT,
          `Target exists with different content: ${op.targetPath}`,
          { stage, filePath: op.targetPath },
        );
      }
    }
    verified.push({ op, sourceAbsolute, targetAbsolute, buffer });
  }

  const manifest = buildRollbackManifest(root, plan, { rollbackDirectory, rollbackManifest });
  writeJsonAtomic(assertSafeRelativePath(rollbackManifest, root), manifest);

  const targetDir = assertSafeRelativePath(articlesDirectory, root);
  fs.mkdirSync(targetDir, { recursive: true });

  const applied = [];
  for (const { op, targetAbsolute, buffer } of verified) {
    fs.writeFileSync(targetAbsolute, buffer);
    if (sha256Hex(fs.readFileSync(targetAbsolute)) !== op.sha256) {
      throw new PipelineError(
        MigrationErrorCode.CHECKSUM_MISMATCH,
        `Target verification failed: ${op.targetPath}`,
        { stage, filePath: op.targetPath },
      );
    }
    applied.push(op);
  }

  // Delete root originals only after every copy has been byte-verified.
  const restoredOnFailure = [];
  try {
    for (const { op, sourceAbsolute } of verified) {
      fs.unlinkSync(sourceAbsolute);
    }
  } catch (error) {
    for (const { op, buffer } of verified) {
      if (!fs.existsSync(assertSafeRelativePath(op.sourcePath, root))) {
        fs.writeFileSync(assertSafeRelativePath(op.sourcePath, root), buffer);
        restoredOnFailure.push(op);
      }
    }
    throw new PipelineError(
      MigrationErrorCode.MIGRATION_ERROR,
      `Failed to remove source after verified copy; sources restored (${restoredOnFailure.length}): ${error.message}`,
      { stage },
    );
  }

  const map = options.map || {
    schemaVersion: 1,
    generatedAt: plan.generatedAt || new Date().toISOString(),
    hashAlgorithm: 'sha256',
    totalFiles: applied.length,
    entries: applied.map((op) => ({
      sourcePath: op.sourcePath,
      targetPath: op.targetPath,
      originalFilename: path.basename(op.sourcePath),
      sha256: op.sha256,
      byteSize: op.byteSize,
      metadataUpdates: op.metadataUpdates,
    })),
  };
  writeJsonAtomic(assertSafeRelativePath(mapFile, root), map);

  const finalManifest = {
    ...manifest,
    entries: manifest.entries.map((entry) => ({ ...entry, status: 'applied' })),
  };
  writeJsonAtomic(assertSafeRelativePath(rollbackManifest, root), finalManifest);

  return {
    status: 'applied',
    appliedCount: applied.length,
    totalFiles: applied.length,
    rollbackManifest,
    mapFile,
    manifest: finalManifest,
  };
}
